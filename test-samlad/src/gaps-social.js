/* ============================================================
   DIPWING — src/gaps-social.js
   Local-first competition: personal bests, own-best ghost
   runs (compact 6-tick Y-curve, max 600 samples), friend
   challenge ghosts (?level=X&ghost=...), and DW1 codes.
   No accounts, no network, no prizes.
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_gaps_social_v1";
const GHOST_CAP = 600;
const SAMPLE_STEP = 6; // 1 sample every 6 sim-ticks (~0.1 s at 60 Hz)
const Y_MAX_PX = 820;

const Backend = {
  available() { return false; },
  async submit(/* record */) { return { ok: false, reason: "no-backend" }; },
  async fetchFriends(/* boardId */) { return { ok: false, reason: "no-backend", rows: [] }; },
  async fetchGlobal(/* boardId */) { return { ok: false, reason: "no-backend", rows: [] }; }
};

function empty() { return { v: 1, ghosts: {}, challenges: [] }; }
function load() {
  try {
    const d = JSON.parse((window.SafeStorage && SafeStorage.get(KEY)) || "null");
    if (!d || d.v !== 1 || typeof d !== "object") return empty();
    if (!d.ghosts || typeof d.ghosts !== "object") d.ghosts = {};
    if (!Array.isArray(d.challenges)) d.challenges = [];
    return d;
  } catch (e) { return empty(); }
}
function save(d) {
  try {
    const ids = Object.keys(d.ghosts);
    if (ids.length > 50) {
      ids.sort((a, b) => ((d.ghosts[a] && d.ghosts[a].at) || 0) - ((d.ghosts[b] && d.ghosts[b].at) || 0));
      while (ids.length > 40) { delete d.ghosts[ids.shift()]; }
    }
    while (d.challenges.length > 20) d.challenges.shift();
    if (window.SafeStorage) SafeStorage.set(KEY, JSON.stringify(d));
  } catch (e) {}
}

function ghostKey(run) {
  if (!run) return "";
  if (run.mode === "daily") return "daily:" + (run.date || "");
  if (run.mode === "endless") return "endless:" + (run.world || "classic");
  return "lv:" + (run.level | 0) + ":" + (run.tier | 0 || 1);
}

const _rec = { key: "", ys: [], score: 0, coins: 0, dist: 0, ticks: 0, meta: {} };
let _lastRunRec = null;

function beginRecord(run) {
  _rec.key = ghostKey(run);
  _rec.ys = [];
  _rec.score = 0;
  _rec.coins = 0;
  _rec.dist = 0;
  _rec.ticks = 0;
  _rec.meta = run || {};
}
function sample(y, score, coins, dist) {
  if (!_rec.key) return;
  const tick = _rec.ticks++;
  _rec.score = score | 0;
  if (coins != null) _rec.coins = coins | 0;
  if (dist != null) _rec.dist = Math.max(_rec.dist, dist | 0);
  if (tick % SAMPLE_STEP !== 0) return;
  if (_rec.ys.length >= GHOST_CAP) return;
  const yi = Math.max(0, Math.min(4095, Math.round(y * 10)));
  _rec.ys.push(yi);
}
function commitIfBest() {
  if (!_rec.key || _rec.ys.length < 3) { _rec.key = ""; return false; }
  const snap = {
    score: _rec.score | 0,
    coins: _rec.coins | 0,
    dist: _rec.dist | 0,
    step: SAMPLE_STEP,
    at: Date.now(),
    ys: _rec.ys.slice(),
    mode: _rec.meta.mode || "adventure",
    level: _rec.meta.level | 0,
    tier: _rec.meta.tier | 0 || 1,
    date: _rec.meta.date || null,
    seed: _rec.meta.seed >>> 0,
    world: _rec.meta.world || "meadow"
  };
  _lastRunRec = snap;
  const d = load();
  const prev = d.ghosts[_rec.key];
  const better = !prev || (snap.score > (prev.score | 0)) || (snap.score === (prev.score | 0) && snap.ys.length > ((prev.ys && prev.ys.length) || 0));
  if (!better) { _rec.key = ""; return false; }
  d.ghosts[_rec.key] = snap;
  save(d);
  _rec.key = "";
  return true;
}
function lastRunRecord() { return _lastRunRec; }

function activeGhost(run) {
  const k = ghostKey(run);
  if (!k) return null;
  const g = load().ghosts[k];
  if (!g || !g.ys || g.ys.length < 3) return null;
  return g;
}

let _draw = null, _drawKey = "", _friendGhost = null;

function setFriendGhost(g) {
  _friendGhost = g && Array.isArray(g.ys) && g.ys.length >= 2 ? Object.assign({ isFriend: true }, g) : null;
  return _friendGhost;
}
function friendGhost() { return _friendGhost; }
function clearFriendGhost() { _friendGhost = null; }

function loadGhostFor(run) {
  _drawKey = ghostKey(run);
  if (_friendGhost && (!_friendGhost.level || !run || (_friendGhost.level | 0) === (run.level | 0))) {
    _draw = _friendGhost;
    return _draw;
  }
  const g = activeGhost(run);
  _draw = g ? Object.assign({ isFriend: false }, g) : null;
  return _draw;
}

function ghostEnabled() {
  try { return !(window.GapsPrefs && typeof GapsPrefs.ghostOn === "function") || GapsPrefs.ghostOn(); }
  catch (e) { return true; }
}

/* Interpolated ghost pose at current sim tick index (presentation only, zero physics). */
function ghostSample(stepIdx) {
  if (!_draw || !_draw.ys || !_draw.ys.length || !ghostEnabled()) return null;
  const step = Math.max(1, _draw.step | 0 || 1);
  const f = Math.max(0, (stepIdx | 0)) / step;
  const i0 = Math.floor(f);
  if (i0 >= _draw.ys.length) return null;
  const i1 = Math.min(_draw.ys.length - 1, i0 + 1);
  const t = f - i0;
  const y0 = _draw.ys[i0] / 10;
  const y1 = _draw.ys[i1] / 10;
  const y = y0 + (y1 - y0) * t;
  const vy = (y1 - y0) * (60 / step);
  return {
    y,
    vy,
    isFriend: !!_draw.isFriend,
    score: _draw.score | 0,
    level: _draw.level | 0,
    active: true
  };
}

function draw(ctx, S) {
  if (!ctx || !S || !S.bird) return;
  if (S.state !== "playing" && S.state !== "countdown") return;
  const gs = ghostSample(S.__stepIdx | 0);
  if (!gs) return;
  const x = S.bird.x - 6, y = gs.y;
  try {
    ctx.save();
    ctx.globalAlpha = gs.isFriend ? 0.44 : 0.34;
    ctx.fillStyle = gs.isFriend ? "rgba(103,232,249,0.85)" : "rgba(224,242,254,0.85)";
    ctx.strokeStyle = gs.isFriend ? "rgba(14,116,144,0.75)" : "rgba(26,20,51,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 14, 10, Math.max(-0.5, Math.min(0.6, gs.vy * 0.002)), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 8, y - 2, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(26,20,51,0.45)";
    ctx.fill();
    ctx.restore();
  } catch (e) { try { ctx.restore(); } catch (e2) {} }
}

/* --- base64url helpers --- */
function b64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function unb64url(s) {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function utf8(str) { return new TextEncoder().encode(str); }
function fromUtf8(u8) { return new TextDecoder().decode(u8); }

/* --- compact binary ghost URL param (?level=X&ghost=<b64url>) ---
   Format v2: [2, lvLo, lvHi, tier, scLo, scHi, step, ...quantizedY (0..255)] */
function encodeGhostParam(rec) {
  if (!rec || !Array.isArray(rec.ys) || !rec.ys.length) return "";
  const step = Math.max(1, Math.min(30, rec.step | 0 || SAMPLE_STEP));
  const maxPts = 360; // keep URL short & safe on all mobile messengers
  const stride = rec.ys.length > maxPts ? Math.ceil(rec.ys.length / maxPts) : 1;
  const effStep = Math.min(60, step * stride);
  const pts = [];
  for (let i = 0; i < rec.ys.length; i += stride) {
    const px = rec.ys[i] / 10;
    pts.push(Math.max(0, Math.min(255, Math.round((px / Y_MAX_PX) * 255))));
  }
  const lv = Math.max(1, Math.min(65535, rec.level | 0 || 1));
  const sc = Math.max(0, Math.min(65535, rec.score | 0));
  const tier = Math.max(1, Math.min(3, rec.tier | 0 || 1));
  const buf = new Uint8Array(7 + pts.length);
  buf[0] = 2;
  buf[1] = lv & 255; buf[2] = (lv >> 8) & 255;
  buf[3] = tier;
  buf[4] = sc & 255; buf[5] = (sc >> 8) & 255;
  buf[6] = effStep;
  for (let i = 0; i < pts.length; i++) buf[7 + i] = pts[i];
  return b64url(buf);
}

function decodeGhostParam(param, levelFallback) {
  if (!param) return null;
  try {
    const buf = unb64url(String(param).trim());
    if (!buf || buf.length < 9 || buf[0] !== 2) return null;
    const lv = (buf[1] | (buf[2] << 8)) || (levelFallback | 0) || 1;
    const tier = Math.max(1, Math.min(3, buf[3] || 1));
    const sc = buf[4] | (buf[5] << 8);
    const step = Math.max(1, buf[6] || SAMPLE_STEP);
    const ys = [];
    for (let i = 7; i < buf.length; i++) {
      const px = (buf[i] / 255) * Y_MAX_PX;
      ys.push(Math.round(px * 10));
    }
    return { v: 2, mode: "adventure", level: lv, tier, score: sc, step, ys, isFriend: true };
  } catch (e) { return null; }
}

function ghostChallengeLink(rec) {
  const r = rec || _lastRunRec || activeGhost(currentRun());
  const lv = (r && r.level) || (currentRun() && currentRun().level) || 1;
  const gp = r ? encodeGhostParam(r) : "";
  try {
    const u = new URL(location.href);
    u.searchParams.delete("c");
    u.searchParams.set("level", String(lv));
    if (gp) u.searchParams.set("ghost", gp);
    u.hash = "";
    return u.toString();
  } catch (e) {
    return "?level=" + lv + (gp ? "&ghost=" + gp : "");
  }
}

/* --- legacy DW1 challenge codes --- */
function encodeChallenge(p) {
  const o = {
    v: 1,
    m: p.mode || "adventure",
    l: p.level | 0,
    t: p.tier | 0 || 1,
    s: (p.seed >>> 0),
    sc: p.score | 0,
    w: p.world || null,
    d: p.date || null
  };
  return "DW1." + b64url(utf8(JSON.stringify(o)));
}
function decodeChallenge(code) {
  if (!code) return null;
  let s = String(code).trim();
  try {
    if (/^https?:/i.test(s) || s.charAt(0) === "?" || s.charAt(0) === "#") {
      const u = s.charAt(0) === "?" || s.charAt(0) === "#" ? s : (function () {
        try { return new URL(s).search + new URL(s).hash; } catch (e) { return s; }
      })();
      const m = /[?&#]c=([^&#]+)/.exec(u) || /[?&#]c=([^&#]+)/.exec(s);
      if (m) s = decodeURIComponent(m[1]);
    }
  } catch (e) {}
  if (s.indexOf("DW1.") !== 0) return null;
  try {
    const o = JSON.parse(fromUtf8(unb64url(s.slice(4))));
    if (!o || o.v !== 1) return null;
    if (o.m !== "adventure" && o.m !== "endless" && o.m !== "daily") return null;
    return {
      mode: o.m, level: o.l | 0, tier: o.t | 0 || 1, seed: o.s >>> 0,
      score: o.sc | 0, world: o.w || null, date: o.d || null, code: s
    };
  } catch (e) { return null; }
}
function challengeLink(code) {
  try {
    const u = new URL(location.href);
    u.searchParams.set("c", code);
    u.hash = "";
    return u.toString();
  } catch (e) { return code; }
}

function currentRun() {
  try {
    const S = window.S || (window.__dipwing && __dipwing.S);
    if (!S) return null;
    return {
      mode: S.runMode === "daily" ? "daily" : (S.runMode === "endless" ? "endless" : "adventure"),
      level: S.level | 0,
      tier: S.currentTier || (window.ACTIVE_LEVEL_TIER) || 1,
      seed: S.runSeed >>> 0,
      score: S.score | 0,
      world: (S.worldKey || S.mode || "meadow"),
      date: (S.dailyInfo && S.dailyInfo.date) || null
    };
  } catch (e) { return null; }
}

function localBoards() {
  const rows = [];
  try {
    if (window.store && typeof store.endlessBest === "function") {
      const b = store.endlessBest("classic") | 0;
      if (b) rows.push({ id: "endless", label: "endless", score: b });
    }
  } catch (e) {}
  try {
    if (window.Daily) {
      const d = Daily.forDate(Daily.today());
      if (d && d.best) rows.push({ id: "daily:" + d.date, label: "daily", score: d.best.score, extra: d.best.cleared ? "clear" : "" });
    }
  } catch (e) {}
  const ghosts = load().ghosts;
  for (const k of Object.keys(ghosts)) {
    const g = ghosts[k];
    rows.push({ id: k, label: k, score: g.score | 0, at: g.at, seed: g.seed });
  }
  return rows;
}

window.GapsSocial = {
  KEY, GHOST_CAP, SAMPLE_STEP, Backend,
  beginRecord, sample, commitIfBest, lastRunRecord,
  loadGhostFor, activeGhost, ghostSample, ghostEnabled,
  setFriendGhost, friendGhost, clearFriendGhost,
  encodeGhostParam, decodeGhostParam, ghostChallengeLink,
  draw,
  encodeChallenge, decodeChallenge, challengeLink, currentRun,
  localBoards, load,
  listFriends() { return Backend.fetchFriends("personal"); },
  listGlobal() { return Backend.fetchGlobal("personal"); }
};
})();
