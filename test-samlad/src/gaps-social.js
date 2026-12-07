/* ============================================================
   DIPWING — src/gaps-social.js
   Local-first competition: personal bests, own-best ghost
   runs, and a share-a-challenge code (same seed + target score).
   No accounts, no network, no prizes. A backend-agnostic
   interface is exposed for a later server; every method that
   would need one returns { ok:false, reason:"no-backend" }.
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_gaps_social_v1";
const GHOST_CAP = 4000;
/* TODO(backend): replace LocalBoard with a receipt-validating server
   and keep this facade so the UI does not care which one is wired. */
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
    if (ids.length > 40) {
      ids.sort((a, b) => ((d.ghosts[a] && d.ghosts[a].at) || 0) - ((d.ghosts[b] && d.ghosts[b].at) || 0));
      while (ids.length > 30) { delete d.ghosts[ids.shift()]; }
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

const _rec = { key: "", ys: [], score: 0 };
function beginRecord(run) {
  _rec.key = ghostKey(run);
  _rec.ys = [];
  _rec.score = 0;
  _rec.meta = run || {};
}
function sample(y, score) {
  if (!_rec.key) return;
  if (_rec.ys.length >= GHOST_CAP) return;
  const yi = Math.max(0, Math.min(4095, (y * 10) | 0));
  _rec.ys.push(yi);
  _rec.score = score | 0;
}
function commitIfBest() {
  if (!_rec.key || _rec.ys.length < 8) { _rec.key = ""; return false; }
  const d = load();
  const prev = d.ghosts[_rec.key];
  if (prev && (prev.score | 0) >= (_rec.score | 0)) { _rec.key = ""; return false; }
  d.ghosts[_rec.key] = {
    score: _rec.score | 0,
    at: Date.now(),
    ys: _rec.ys.slice(),
    mode: _rec.meta.mode || "adventure",
    level: _rec.meta.level | 0,
    tier: _rec.meta.tier | 0,
    date: _rec.meta.date || null,
    seed: _rec.meta.seed >>> 0
  };
  save(d);
  _rec.key = "";
  return true;
}
function activeGhost(run) {
  const k = ghostKey(run);
  if (!k) return null;
  const g = load().ghosts[k];
  if (!g || !g.ys || g.ys.length < 8) return null;
  return g;
}

let _draw = null, _drawKey = "";
function loadGhostFor(run) {
  const g = activeGhost(run);
  _draw = g;
  _drawKey = ghostKey(run);
  return g;
}
function draw(ctx, S) {
  if (!_draw || !_draw.ys || !ctx || !S || !S.bird) return;
  if (S.state !== "playing" && S.state !== "countdown") return;
  const idx = Math.max(0, (S.__stepIdx | 0));
  if (idx >= _draw.ys.length) return;
  const y = _draw.ys[idx] / 10;
  const x = S.bird.x;
  try {
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.strokeStyle = "rgba(26,20,51,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, y, 14, 10, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 8, y - 2, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(26,20,51,0.45)";
    ctx.fill();
    ctx.restore();
  } catch (e) { try { ctx.restore(); } catch (e2) {} }
}

/* --- challenge codes: compact, spoiler-light, no account ---
   DW1.<base64url JSON>. Payload never includes a layout dump. */
function b64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return b64;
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
      mode: o.m,
      level: o.l | 0,
      tier: o.t | 0 || 1,
      seed: o.s >>> 0,
      score: o.sc | 0,
      world: o.w || null,
      date: o.d || null,
      code: s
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
    if (window.store && store.bestFor && window.DipwingLevelData) {
      const worlds = DipwingLevelData.worlds || DipwingLevelData.order || [];
      /* bests live on the existing store; we only read them */
    }
  } catch (e) {}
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
  KEY, GHOST_CAP, Backend,
  beginRecord, sample, commitIfBest, loadGhostFor, draw, activeGhost,
  encodeChallenge, decodeChallenge, challengeLink, currentRun,
  localBoards, load,
  /* TODO(backend): friends / global lists go through Backend.* only. */
  listFriends() { return Backend.fetchFriends("personal"); },
  listGlobal() { return Backend.fetchGlobal("personal"); }
};
})();
