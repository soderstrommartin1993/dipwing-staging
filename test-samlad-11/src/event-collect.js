/* ============================================================
   DIPWING — src/event-collect.js (Martin t367u/t368u: "paket man samlar till eventet … passande saker att samla och få belöningar för",
   "cosmetics, och coola effekter osv"). Pure DATA + small pure functions, loaded in every build, INERT unless the feature flag is on
   (?collect=1, or ?samlad=1 which adds it). No DOM, no sim access, no game RNG, no network. Node-testable (tests/event-collect-unit.mjs runs it in a vm).
   - Event collectibles: Jul = paket, Vår = blommor, Midsommar = jordgubbar, Halloween = pumpor, Storm = blixtkristaller,
     Spegel = spegelskärvor, Mörker = eldflugor. 2–5 per level, seeded, deterministic (same run seed => same gates), soft daily cap.
   - Reward ladder per event (8–12 tiers): mostly cosmetics (scarf, costume, wing trail, pickup/eat effect, frame, badge) + a SMALL Coins bonus.
     Coins are capped per tier and per event (BUDGET) and are granted idempotently through SaveV2.earnCoins (tx id per tier).
   - Everything is data: the embedded DEFAULT_EVENTS below equal config/remote-config.json "eventCollect" (a unit test proves it);
     DWRemote can replace dates, collectible kind, tiers and rewards (sanitizeConfig keeps the doctrine/budget limits; anything off-limit falls back).
   - Save: ONE new key pfb_evcollect_v1 (normalize() gives migration-safe defaults for a missing/garbled/future value; no existing key is touched).
   Doctrine: no purchase, no ad, no random reward, no hidden odds: the ladder is public and linear. Never touches physics, hitboxes, speeds or layouts.
   ============================================================ */
(function () {
"use strict";
const F = Object.freeze;
const KEY = "pfb_evcollect_v1";
/* Limits. Coins stay a small side bonus: a full 10-tier ladder pays 95 C (about 7 levels' worth, 13.04 C per level), a mode ladder 30 C. */
const BUDGET = F({ maxCoinsPerEvent: 120, maxCoinsPerTier: 25, minTiers: 8, maxTiers: 12, softDailyCap: 24, afterCapEvery: 3, perLevelMin: 2, perLevelMax: 5, firstGate: 4, lastGateMargin: 4, minGateGap: 3 });

/* ---------- collectible kinds ---------- */
const KINDS = F({
  present:    F({ id: "present",    ico: "🎁", glow: "#FF7A7A", cols: ["#E8434B", "#FFD84A", "#2F8F5B"], sv: ["paket", "paket"], en: ["present", "presents"] }),
  flower:     F({ id: "flower",     ico: "🌸", glow: "#FFB3D1", cols: ["#FF8FBF", "#FFE27A", "#6DBE45"], sv: ["blomma", "blommor"], en: ["flower", "flowers"] }),
  strawberry: F({ id: "strawberry", ico: "🍓", glow: "#FF6B7A", cols: ["#E5334B", "#FFE27A", "#4C9A2A"], sv: ["jordgubbe", "jordgubbar"], en: ["strawberry", "strawberries"] }),
  pumpkin:    F({ id: "pumpkin",    ico: "🎃", glow: "#FFB04A", cols: ["#F58A2A", "#FFD24A", "#4C7A2A"], sv: ["pumpa", "pumpor"], en: ["pumpkin", "pumpkins"] }),
  crystal:    F({ id: "crystal",    ico: "⚡", glow: "#7FE7FF", cols: ["#6FD3FF", "#FFFFFF", "#2E4BD6"], sv: ["blixtkristall", "blixtkristaller"], en: ["lightning crystal", "lightning crystals"] }),
  shard:      F({ id: "shard",      ico: "🪞", glow: "#C9D6FF", cols: ["#DCE6FF", "#9FB2F0", "#FFFFFF"], sv: ["spegelskärva", "spegelskärvor"], en: ["mirror shard", "mirror shards"] }),
  firefly:    F({ id: "firefly",    ico: "✨", glow: "#D6FF6A", cols: ["#C8FF6A", "#FFE27A", "#2A201C"], sv: ["eldfluga", "eldflugor"], en: ["firefly", "fireflies"] })
});

/* ---------- per-event look (palette + cosmetic names). Item ids are derived: scarf_ev_<id>, hat_ev_<id>, trail_ev_<id>, fx_ev_<id>, fr_ev_<id>, em_ev_<id> ---------- */
const LOOK = F({
  jul:       F({ accent: "#E8434B", ink: "#14324A", scarf: ["#C8202F", "#FFFFFF"], trail: ["#DDF1FF", "#FFFFFF", "snow"],   fx: ["232,67,75", "255,255,255", "snow"],   frame: "#E8434B", badge: "#2F8F5B",
    sv: ["Julscarf", "Snöglitter", "Snöflingespår", "Paketram", "Paketjägare", "Tomtedräkt"], en: ["Yule scarf", "Snow glitter", "Snowflake trail", "Present frame", "Present hunter", "Santa outfit"] }),
  var:       F({ accent: "#F59AC0", ink: "#3A2A4A", scarf: ["#FF9EC4", "#9BE08A"], trail: ["#FFC1DA", "#FFFFFF", "petal"],  fx: ["255,170,205", "170,235,140", "petal"], frame: "#F59AC0", badge: "#6DBE45",
    sv: ["Vårscarf", "Blomregn", "Kronbladsspår", "Blomram", "Blomplockare", "Blomsterkrona"], en: ["Spring scarf", "Blossom rain", "Petal trail", "Flower frame", "Flower picker", "Flower crown"] }),
  midsommar: F({ accent: "#E5334B", ink: "#2A3A14", scarf: ["#FFF6E0", "#E5334B"], trail: ["#FFE27A", "#FFFFFF", "glitter"], fx: ["255,226,122", "255,255,255", "glitter"], frame: "#E5334B", badge: "#4C9A2A",
    sv: ["Midsommarscarf", "Sommarglitter", "Glittersvep", "Jordgubbsram", "Jordgubbsplockare", "Midsommarkrans"], en: ["Midsummer scarf", "Summer glitter", "Glitter sweep", "Strawberry frame", "Strawberry picker", "Midsummer wreath"] }),
  halloween: F({ accent: "#FF8A2A", ink: "#2A1438", scarf: ["#2A1438", "#FF8A2A"], trail: ["#FF8A2A", "#FFD24A", "ember"],  fx: ["255,138,42", "182,255,122", "ember"],  frame: "#FF8A2A", badge: "#7A3B8F",
    sv: ["Spökscarf", "Pumpagnistor", "Glödspår", "Pumparam", "Pumpajägare", "Häxdräkt"], en: ["Ghost scarf", "Pumpkin sparks", "Ember trail", "Pumpkin frame", "Pumpkin hunter", "Witch outfit"] }),
  storm:     F({ accent: "#6FD3FF", ink: "#0C1B3A", scarf: ["#1E2A5A", "#7FE7FF"], trail: ["#7FE7FF", "#FFFFFF", "spark"],  fx: ["127,231,255", "255,255,255", "spark"],  frame: "#6FD3FF", badge: "#2E4BD6",
    sv: ["Stormscarf", "Blixtpuff", "Gnistspår", "Stormram", "Kristalljägare", "Stormkappa"], en: ["Storm scarf", "Lightning puff", "Spark trail", "Storm frame", "Crystal hunter", "Storm cape"] }),
  mirror:    F({ accent: "#B7C7FF", ink: "#1E2450", scarf: ["#DCE6FF", "#7C8CC8"], trail: ["#C9D6FF", "#FFFFFF", "shard"],  fx: ["201,214,255", "255,255,255", "shard"], frame: "#B7C7FF", badge: "#7C8CC8",
    sv: ["Spegelscarf", "Skärvregn", "Skärvspår", "Spegelram", "Skärvsamlare", "Spegeldiadem"], en: ["Mirror scarf", "Shard rain", "Shard trail", "Mirror frame", "Shard collector", "Mirror diadem"] }),
  dark:      F({ accent: "#C8FF6A", ink: "#12142E", scarf: ["#1A1B3A", "#C8FF6A"], trail: ["#C8FF6A", "#FFFFFF", "glow"],   fx: ["200,255,106", "255,226,122", "glow"],  frame: "#C8FF6A", badge: "#5B6BD6",
    sv: ["Skymningsscarf", "Eldflugsdimma", "Ljusspår", "Lyktram", "Eldflugsvän", "Lyktmössa"], en: ["Dusk scarf", "Firefly haze", "Glow trail", "Lantern frame", "Firefly friend", "Lantern cap"] })
});
const SLOT_IDX = F({ scarf: 0, effect: 1, trail: 2, frame: 3, badge: 4, costume: 5 });
const ID = (type, ev) => ({ scarf: "scarf_ev_", costume: "hat_ev_", trail: "trail_ev_", effect: "fx_ev_", frame: "fr_ev_", badge: "em_ev_" })[type] + ev;

/* ---------- ladders: 10 tiers (dated events) or 8 tiers (daily-rotating mode events). Rewards are cosmetics first; Coins only on a few tiers. ---------- */
const C = n => ({ t: "coins", n }), I = (type, ev) => ({ t: "item", id: ID(type, ev) });
/* R = the five Coin amounts of the ladder in tier order (default 10/15/20/25/25 = 95 C); Halloween uses 8/12/16/22/22 = 80 C (decision 1, 80 / 150 pickups ≈ 0.53 C per pickup). */
function ladder10(ev, needs, c) {
  c = c || [10, 15, 20, 25, 25];
  const R = [[C(c[0])], [I("scarf", ev)], [I("effect", ev)], [C(c[1])], [I("trail", ev)], [I("frame", ev)], [C(c[2])], [I("badge", ev)], [C(c[3])], [I("costume", ev), C(c[4])]];
  return needs.map((need, i) => ({ need, rewards: R[i] }));
}
function ladder8(ev, needs) {
  const R = [[C(5)], [I("scarf", ev)], [I("effect", ev)], [C(10)], [I("trail", ev)], [I("frame", ev)], [C(15), I("badge", ev)], [I("costume", ev)]];
  return needs.map((need, i) => ({ need, rewards: R[i] }));
}
/* Dated events: from/to are MM-DD (may wrap the new year). Mode events: mode = DWModesCore event id, cycleDays = ladder reset period. */
const DEFAULT_EVENTS = F([
  { id: "jul", kind: "present", from: "12-01", to: "12-24", ladder: ladder10("jul", [8, 24, 48, 80, 120, 170, 230, 290, 340, 400]) },
  { id: "var", kind: "flower", from: "03-20", to: "04-25", ladder: ladder10("var", [8, 24, 48, 80, 120, 170, 230, 290, 340, 400]) },
  { id: "midsommar", kind: "strawberry", from: "06-12", to: "07-01", ladder: ladder10("midsommar", [5, 14, 28, 46, 68, 92, 118, 148, 176, 200]) },
  { id: "halloween", kind: "pumpkin", from: "10-20", to: "11-03", ladder: ladder10("halloween", [4, 10, 20, 34, 50, 70, 90, 110, 130, 150], [8, 12, 16, 22, 22]) },
  { id: "storm", kind: "crystal", mode: "storm", cycleDays: 28, ladder: ladder8("storm", [6, 14, 24, 36, 50, 64, 78, 90]) },
  { id: "mirror", kind: "shard", mode: "mirror", cycleDays: 28, ladder: ladder8("mirror", [6, 14, 24, 36, 50, 64, 78, 90]) },
  { id: "dark", kind: "firefly", mode: "dark", cycleDays: 28, ladder: ladder8("dark", [6, 14, 24, 36, 50, 64, 78, 90]) }
].map(e => F(Object.assign({}, e, { ladder: F(e.ladder.map(t => F({ need: t.need, rewards: F(t.rewards.map(r => F(r))) }))) }))));

/* ---------- catalog of the cosmetics the ladders hand out (render defs read by the existing scarf/trail/effect/hat/profile code) ---------- */
function buildCatalog() {
  const cat = { scarf: [], hat: [], trail: [], effect: [], frame: [], emblem: [] }, byId = {};
  for (const ev of Object.keys(LOOK)) {
    const L = LOOK[ev], nm = i => L.sv[i], nmEn = i => L.en[i];
    const add = (list, slot, type, def) => { const d = F(Object.assign({ source: "event", event: ev, type, id: ID(type, ev), sv: nm(SLOT_IDX[type]), en: nmEn(SLOT_IDX[type]), rarity: "event" }, def)); list.push(d); byId[d.id] = d; };
    add(cat.scarf, "scarf", "scarf", { col: L.scarf[0], col2: L.scarf[1], long: true });
    add(cat.effect, "effect", "effect", { puff: L.fx[0], feather: L.fx[1], shape: L.fx[2], particleAlpha: 0.66 });
    add(cat.trail, "trail", "trail", { col: L.trail[0], dots: L.trail[1], shape: L.trail[2] });
    add(cat.frame, "frame", "frame", { col: L.frame });
    add(cat.emblem, "emblem", "badge", { col: L.badge });
    add(cat.hat, "hat", "costume", { col: L.accent, costume: true });
  }
  return { cat, byId };
}
const CATALOG = buildCatalog();
const SLOT_OF = F({ scarf: "scarf", costume: "hat", trail: "trail", effect: "effect", frame: "frame", badge: "emblem" });
function itemDef(id) { return CATALOG.byId[id] || null; }
function defFor(slot, id) { const d = CATALOG.byId[id]; return d && SLOT_OF[d.type] === slot ? d : null; }
function eventOfItem(id) { const d = CATALOG.byId[id]; return d ? d.event : null; }

/* ---------- dates ---------- */
const parseMD = s => { const m = /^(\d\d)-(\d\d)$/.exec(String(s || "")); if (!m) return null; const a = +m[1], b = +m[2]; return a >= 1 && a <= 12 && b >= 1 && b <= 31 ? a * 100 + b : null; };
const md = d => (d.getMonth() + 1) * 100 + d.getDate();
function inWindow(d, from, to) { const x = md(d), a = parseMD(from), b = parseMD(to); if (a == null || b == null) return false; return a <= b ? x >= a && x <= b : x >= a || x <= b; }
const pad = n => (n < 10 ? "0" : "") + n;
const dayStr = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const epochDay = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
/* ladder key: dated events reset every year (a wrapping window belongs to the year it STARTED in), mode events every cycleDays days */
function cycleKey(ev, date) {
  const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
  if (ev.cycleDays) return ev.id + "@c" + Math.floor(epochDay(d) / ev.cycleDays);
  const a = parseMD(ev.from), b = parseMD(ev.to); let y = d.getFullYear();
  if (a != null && b != null && a > b && md(d) <= b) y -= 1; // 1–6 jan belongs to the Dec start year
  return ev.id + "@" + y;
}
function daysLeft(ev, date) {
  const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
  if (ev.cycleDays) { const e = epochDay(d), end = (Math.floor(e / ev.cycleDays) + 1) * ev.cycleDays; return end - e; }
  for (let k = 0; k < 400; k++) { if (!inWindow(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k), ev.from, ev.to)) return k; }
  return 0;
}

/* ---------- config: sanitize a remote/embedded event list; anything outside the limits falls back to the embedded default of the same id ---------- */
function coinsOf(ladder) { let s = 0; for (const t of ladder) for (const r of t.rewards) if (r.t === "coins") s += r.n; return s; }
function validLadder(l) {
  if (!Array.isArray(l) || l.length < BUDGET.minTiers || l.length > BUDGET.maxTiers) return false;
  let prev = 0;
  for (const t of l) {
    if (!t || !Number.isInteger(t.need) || t.need <= prev || t.need > 5000 || !Array.isArray(t.rewards) || !t.rewards.length || t.rewards.length > 3) return false;
    prev = t.need; let tc = 0;
    for (const r of t.rewards) {
      if (!r) return false;
      if (r.t === "coins") { if (!Number.isInteger(r.n) || r.n <= 0) return false; tc += r.n; }
      else if (r.t === "item") { if (!itemDef(r.id)) return false; }
      else return false;
    }
    if (tc > BUDGET.maxCoinsPerTier) return false;
  }
  return coinsOf(l) <= BUDGET.maxCoinsPerEvent;
}
function cleanEvent(raw, base) {
  if (!raw || typeof raw !== "object" || !/^[a-z0-9_]{2,20}$/.test(String(raw.id || ""))) return null;
  const id = raw.id, b = base || DEFAULT_EVENTS.find(e => e.id === id) || null;
  if (!LOOK[id]) return null;
  const kind = KINDS[raw.kind] ? raw.kind : (b && b.kind);
  if (!kind) return null;
  const out = { id, kind, enabled: raw.enabled !== false };
  if (raw.mode != null) { if (!["mirror", "dark", "storm"].includes(raw.mode)) return null; out.mode = raw.mode; const cd = Number(raw.cycleDays); out.cycleDays = cd >= 7 && cd <= 120 ? Math.floor(cd) : 28; }
  else if (parseMD(raw.from) != null && parseMD(raw.to) != null) { out.from = raw.from; out.to = raw.to; }
  else if (b && !b.mode) { out.from = b.from; out.to = b.to; }
  else return null;
  out.ladder = validLadder(raw.ladder) ? raw.ladder.map(t => ({ need: t.need, rewards: t.rewards.map(r => r.t === "coins" ? { t: "coins", n: r.n } : { t: "item", id: r.id }) })) : (b ? b.ladder.map(t => ({ need: t.need, rewards: t.rewards.map(r => Object.assign({}, r)) })) : null);
  if (!out.ladder) return null;
  return F(Object.assign(out, { ladder: F(out.ladder.map(t => F({ need: t.need, rewards: F(t.rewards.map(r => F(r))) }))) }));
}
function sanitizeConfig(raw) {
  const list = raw && Array.isArray(raw.events) ? raw.events.slice(0, 20) : null;
  if (!list) return F({ events: F(DEFAULT_EVENTS.map(e => cleanEvent(e, e))), softDailyCap: BUDGET.softDailyCap });
  const seen = {}, out = [];
  for (const r of list) { const e = cleanEvent(r); if (e && !seen[e.id]) { seen[e.id] = 1; out.push(e); } }
  for (const d of DEFAULT_EVENTS) if (!seen[d.id] && !(list.some(r => r && r.id === d.id))) out.push(cleanEvent(d, d)); // an event the config does not mention keeps its default
  const cap = Number(raw.softDailyCap); // the cap can only be tightened/loosened inside 6..40
  return F({ events: F(out), softDailyCap: cap >= 6 && cap <= 40 ? Math.floor(cap) : BUDGET.softDailyCap });
}
let CFG = sanitizeConfig(null);
function ingestRemote(c) { CFG = sanitizeConfig(c && c.eventCollect ? c.eventCollect : null); return CFG; }
function events() { return CFG.events; }
function eventById(id) { return CFG.events.find(e => e.id === id) || null; }

/* ---------- which event is active ---------- */
function query(k, search) { try { return new URLSearchParams(search != null ? search : (typeof location !== "undefined" ? location.search : "")).get(k); } catch (e) { return null; } }
function flagOn(search) { try { const s = search != null ? search : (typeof location !== "undefined" ? location.search : ""); return /[?&]collect=1\b/.test(s) || /[?&]samlad=1\b/.test(s) && !/[?&]collect=0\b/.test(s); } catch (e) { return false; } }
/* date -> the dated event whose window contains it (enabled only). */
function datedActive(date) { const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date); for (const e of CFG.events) if (e.enabled && !e.mode && inWindow(d, e.from, e.to)) return e; return null; }
/* preview override ?event=jul|var|midsommar|halloween|storm|mirror|dark (works for every event, even outside its dates); ?event=none = no event.
   ?samlad=1 does NOT keep Jul active outside its dates (Martin t736u/t737u: ended events disappear). Preview stays ?event=<id>. */
function active(opts) {
  opts = opts || {}; const search = opts.search; const d = opts.date || new Date();
  const q = query("event", search);
  if (q === "none" || q === "0") return null;
  if (q) { const e = eventById(q); if (e) return e; }
  return datedActive(d);
}
/* Ladder tabs: a dated event is listed only while its window contains today, or when ?event=<id> previews it.
   Mode events (storm/mirror/dark) cycle all year and stay listed. Saved progress and owned items are not touched. */
function listed(ev, opts) {
  if (!ev || !ev.enabled) return false;
  if (ev.mode) return true;
  opts = opts || {};
  const q = query("event", opts.search);
  if (q && q === ev.id) return true;
  const d = opts.date || new Date();
  return inWindow(d instanceof Date ? d : new Date(d), ev.from, ev.to);
}
/* the event a given RUN collects for: a modes event run (S.modesRun.kind==="event") collects its own kind; every other run uses the dated/preview event.
   A forced preview (?event=<mode id>) applies to every run. */
function forRun(run, opts) {
  opts = opts || {}; const q = query("event", opts.search);
  if (q && q !== "none" && q !== "0" && eventById(q)) return eventById(q);
  if (run && run.kind === "event" && run.event) { const m = CFG.events.find(e => e.enabled && e.mode === run.event); return m || null; }
  const a = active(opts); return a && !a.mode ? a : (a && a.mode && q ? a : null);
}

/* ---------- seeded, deterministic spawn plan ---------- */
function mix(a, b) { let x = (a ^ Math.imul(b | 0, 0x9e3779b1)) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); return (x ^ (x >>> 16)) >>> 0; }
function strHash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
/* gates (S.spawnCount values) at which a collectible becomes due: k = 2..5 spread over equal segments of [firstGate, target - margin], >= minGateGap apart.
   dayCount >= softCap => k = 1 (the soft daily cap thins the spawns). Pure: same (runSeed, evId, target, dayCount) => same array. */
function plan(runSeed, evId, target, dayCount, softCap) {
  const T = Math.max(12, Math.floor(Number(target) || 20)), seed = mix(runSeed >>> 0, strHash("evc:" + evId));
  let k = BUDGET.perLevelMin + (mix(seed, 1) % (BUDGET.perLevelMax - BUDGET.perLevelMin + 1));
  if ((dayCount | 0) >= (softCap || BUDGET.softDailyCap)) k = 1;
  const lo0 = BUDGET.firstGate, hi0 = Math.max(lo0 + k, T - BUDGET.lastGateMargin), seg = (hi0 - lo0 + 1) / k, out = [];
  for (let i = 0; i < k; i++) {
    const lo = Math.floor(lo0 + i * seg), hi = Math.max(lo, Math.floor(lo0 + (i + 1) * seg) - 1);
    let n = lo + (mix(seed, 10 + i) % (hi - lo + 1));
    if (out.length && n < out[out.length - 1] + BUDGET.minGateGap) n = out[out.length - 1] + BUDGET.minGateGap;
    if (n > hi0) break; out.push(n);
  }
  return out;
}
/* vertical offset of the item inside the gap (px, seeded, small: readable and always on the natural line between two gap centres) */
function offsetOf(runSeed, evId, idx, room) { const h = mix(mix(runSeed >>> 0, strHash(evId)), 100 + idx), s = (h & 1) ? 1 : -1; return s * Math.min(12, Math.max(0, room) * 0.2) * (0.4 + ((h >>> 1) % 60) / 100); }

/* ---------- save document ---------- */
const nInt = (v, max) => { v = Math.floor(Number(v)); return Number.isFinite(v) && v >= 0 ? Math.min(v, max || 1e9) : 0; };
function normalize(raw) {
  const out = { v: 1, ev: {}, daily: { day: "", n: 0, over: 0 }, owned: [], seen: {} };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  if (raw.ev && typeof raw.ev === "object" && !Array.isArray(raw.ev)) {
    for (const k of Object.keys(raw.ev).slice(0, 60)) {
      if (!/^[a-z0-9_]{2,20}@c?\d{1,6}$/.test(k)) continue;
      const r = raw.ev[k] || {}; const claimed = Array.isArray(r.claimed) ? Array.from(new Set(r.claimed.map(x => nInt(x, 99)).filter(x => x >= 1))).sort((a, b) => a - b) : [];
      out.ev[k] = { n: nInt(r.n, 99999), claimed, tot: nInt(r.tot, 999999) };
    }
  }
  const d = raw.daily; if (d && typeof d === "object") out.daily = { day: /^\d{4}-\d\d-\d\d$/.test(String(d.day)) ? String(d.day) : "", n: nInt(d.n, 9999), over: nInt(d.over, 9999) };
  if (Array.isArray(raw.owned)) out.owned = Array.from(new Set(raw.owned.filter(x => typeof x === "string" && itemDef(x)))).slice(0, 200);
  if (raw.seen && typeof raw.seen === "object" && !Array.isArray(raw.seen)) for (const k of Object.keys(raw.seen).slice(0, 200)) if (/^[a-z0-9_@]{2,40}:\d{1,2}$/.test(k)) out.seen[k] = 1;
  return out;
}
function load(storage) { try { const s = storage || (typeof window !== "undefined" && window.SafeStorage); const v = s && s.get(KEY); return normalize(v ? JSON.parse(v) : null); } catch (e) { return normalize(null); } }
function save(doc, storage) { try { const s = storage || (typeof window !== "undefined" && window.SafeStorage); if (s) s.set(KEY, JSON.stringify(doc)); return true; } catch (e) { return false; } }
function slotOf(doc, key) { return doc.ev[key] || (doc.ev[key] = { n: 0, claimed: [], tot: 0 }); }

/* ---------- progress: +1 per collectible; past the soft daily cap only every afterCapEvery-th pickup counts ---------- */
function addPickup(doc, key, day, softCap) {
  softCap = softCap || CFG.softDailyCap;
  if (doc.daily.day !== day) doc.daily = { day, n: 0, over: 0 };
  doc.daily.n++;
  let gain = 1;
  if (doc.daily.n > softCap) { doc.daily.over++; gain = doc.daily.over % BUDGET.afterCapEvery === 0 ? 1 : 0; }
  const s = slotOf(doc, key); s.tot++; s.n += gain;
  return { gain, n: s.n, dayN: doc.daily.n, capped: doc.daily.n > softCap };
}
function dayCount(doc, day) { return doc.daily.day === day ? doc.daily.n : 0; }
function tierReached(ev, n) { let t = 0; for (let i = 0; i < ev.ladder.length; i++) if (n >= ev.ladder[i].need) t = i + 1; return t; }
function view(doc, ev, key) {
  const s = doc.ev[key] || { n: 0, claimed: [], tot: 0 }, reached = tierReached(ev, s.n), next = ev.ladder[reached] || null, prevNeed = reached ? ev.ladder[reached - 1].need : 0;
  return { key, n: s.n, reached, claimedCount: s.claimed.length, ready: ev.ladder.map((t, i) => i + 1).filter(i => i <= reached && s.claimed.indexOf(i) < 0),
    next: next ? { need: next.need, tier: reached + 1, into: s.n - prevNeed, span: next.need - prevNeed } : null, done: reached >= ev.ladder.length, total: ev.ladder.length };
}
/* adapters: { earnCoins(amount, tx, kind) -> {ok}, own(slot, id) -> bool, grantProfile(slot, id) -> bool }. Idempotent: coins by tx id, items by ownership; the tier is marked claimed last. */
function claim(doc, ev, key, tier, ad) {
  const s = slotOf(doc, key), t = ev.ladder[tier - 1];
  if (!t) return { ok: false, reason: "tier" };
  if (s.n < t.need) return { ok: false, reason: "locked" };
  if (s.claimed.indexOf(tier) >= 0) return { ok: false, reason: "claimed" };
  const got = [];
  for (const r of t.rewards) {
    if (r.t === "coins") { const x = ad.earnCoins(r.n, "evc:" + key + ":" + tier, "event-collect"); if (!x || x.ok === false && !x.duplicate) return { ok: false, reason: "coins" }; got.push({ t: "coins", n: r.n }); }
    else { const d = itemDef(r.id); if (!d) return { ok: false, reason: "item" }; const slot = SLOT_OF[d.type]; const ok = slot === "frame" || slot === "emblem" ? ad.grantProfile(slot, d.id) : ad.own(slot, d.id); if (ok === false) return { ok: false, reason: "grant" }; if (doc.owned.indexOf(d.id) < 0) doc.owned.push(d.id); got.push({ t: "item", id: d.id, slot, type: d.type }); }
  }
  s.claimed.push(tier); s.claimed.sort((a, b) => a - b);
  return { ok: true, tier, rewards: got };
}
function budget() { // for docs/tests: Coins per event + the yearly maximum if every ladder is finished once
  const per = {}; let sum = 0; for (const e of CFG.events) { per[e.id] = coinsOf(e.ladder); }
  return { per, perEventMax: BUDGET.maxCoinsPerEvent, perTierMax: BUDGET.maxCoinsPerTier };
}
function t(sv, en, lang) { return lang === "en" ? en : sv; }

const API = {
  KEY, BUDGET, KINDS, LOOK, DEFAULT_EVENTS, CATALOG, SLOT_OF,
  itemDef, defFor, eventOfItem, inWindow, cycleKey, daysLeft, dayStr, epochDay, sanitizeConfig, ingestRemote, events, eventById, coinsOf, validLadder,
  flagOn, datedActive, active, listed, forRun, plan, offsetOf, mix, strHash, normalize, load, save, addPickup, dayCount, tierReached, view, claim, budget, t,
  get config() { return CFG; }
};
if (typeof window !== "undefined") { window.DW_COLLECT = Object.assign(window.DW_COLLECT || {}, API); Object.defineProperty(window.DW_COLLECT, "config", { get: () => CFG, enumerable: true, configurable: true }); }
if (typeof module !== "undefined" && module.exports) module.exports = API;
})();
