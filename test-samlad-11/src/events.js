/* ============================================================
   DIPWING — src/events.js (säsongsevent, Martin t272u/t273u: "musiken till julevent, halloween ska vara passande",
   "och julbanor osv, samt menyn kanske")
   Pure DATA + small pure functions, loaded in every build (2D + 3D). No sim access, no RNG, no network.
   - EVENTS: table-driven seasonal events. Jul (1 dec–24 dec, julafton) and Halloween (20 okt–3 nov) are on;
     sommar/påsk are placeholders (on:false) so a new event = one table row + its courses.
   - Activation: local calendar date (inclusive, may wrap the new year). Debug override ?event=jul|halloween|none.
   - Settings toggle "Säsongsteman" (pfb_season_theme = "0") turns OFF all seasonal theming (menu decor, hat, music id).
     Event courses stay playable while their event is active – they are content, not decoration.
   - Hook for other streams: DW_EVENTS.activeId() / musicId() – the fx stream (SPE-48) keys event music by the same ids
     ("jul", "halloween"); monet seasons can read activeId() / eventForDate().
   - Course visuals (sky, props, gate skin) are PRESENTATION only. Hitboxes, physics and the Director are the normal
     ones: a course is an existing world level config with its own fixed seed and a shorter target.
   Node-testable (tests/events-unit.mjs runs this file in a vm).
   ============================================================ */
(function () {
"use strict";
const md = d => (d.getMonth() + 1) * 100 + d.getDate();
const parseMD = s => { const [m, d] = String(s).split("-").map(Number); return m * 100 + d; };
function inRange(d, from, to) { const x = md(d), a = parseMD(from), b = parseMD(to); return a <= b ? x >= a && x <= b : x >= a || x <= b; }
function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const F = Object.freeze;

/* Course rows: world + local level + tier pick the (Director-validated) level config; target is shorter than the
   campaign level; sky/fog/props/wx/gate are visual only. props = kinds r3d-events.js knows. */
const C = (o) => F(Object.assign({ tier: 1 }, o, { props: F(o.props), sky: F(o.sky), gate: F(o.gate), wx: F(o.wx) }));
const EVENTS = F([
  F({ id: "jul", on: true, from: "12-01", to: "12-24", nameKey: "ev_jul", icon: "🎄", accent: "#E8434B", ink: "#14324A",
    menuTheme: "christmas", menuWorld: "winter", treeSeason: "winter", menuWeather: "snow", music: "jul",
    decor: F(["lights", "santahat", "snowcap", "baubles", "stars"]),
    courses: F([
      C({ id: "jul_snonatt", nameKey: "evc_jul_snonatt", descKey: "evd_jul_snonatt", icon: "🌙", world: "winter", lv: 8, target: 24,
        sky: ["#0E1B3D", "#3D5A8C"], fog: "#2C4470", tint: 0.0, props: ["pinelit", "snowdrift"], stars: true, moon: "#F4F1DE",
        wx: { kind: "snow", n: 170, col: "#FFFFFF" }, gate: { gate: "#FFFFFF", band: "#2F8F5B", lamp: "#FFE27A", skin: "candy" } }),
      C({ id: "jul_granskog", nameKey: "evc_jul_granskog", descKey: "evd_jul_granskog", icon: "🌲", world: "winter", lv: 16, target: 28, salt: 1, /* merge: re-salted for obst content (bot 3/3) */
        sky: ["#13284A", "#6E8FBE"], fog: "#5C7BA6", props: ["pinelit", "pinelit2"], stars: true, moon: null,
        wx: { kind: "snow", n: 120, col: "#FFFFFF" }, gate: { gate: "#FFFFFF", band: "#C8202F", lamp: "#7CFF6B", skin: "candy" } }),
      C({ id: "jul_pepparkaka", nameKey: "evc_jul_pepparkaka", descKey: "evd_jul_pepparkaka", icon: "🏠", world: "winter", lv: 24, tier: 2, target: 32,
        sky: ["#2A1E4A", "#E39A7A"], fog: "#9C7A9A", props: ["ginger", "candycane"], stars: true, moon: null,
        wx: { kind: "snow", n: 90, col: "#FFF6EA" }, gate: { gate: "#FFFFFF", band: "#8A4B22", lamp: "#FFD84A", skin: "candy" } })
    ]) }),
  F({ id: "halloween", on: true, from: "10-20", to: "11-03", nameKey: "ev_halloween", icon: "🎃", accent: "#FF8A2A", ink: "#2A1438",
    menuTheme: "halloween", menuWorld: "sunset", treeSeason: "autumn", menuWeather: "wind", music: "halloween",
    decor: F(["pumpkin", "bats", "lantern", "witchhat", "fog", "moon"]),
    courses: F([
      C({ id: "hw_pumpafalt", nameKey: "evc_hw_pumpafalt", descKey: "evd_hw_pumpafalt", icon: "🎃", world: "sunset", lv: 8, target: 24,
        sky: ["#2A1240", "#E0703A"], fog: "#7A3A55", props: ["pumpkin", "fence"], stars: true, moon: "#FFE9B0",
        wx: { kind: "leaves", n: 60, col: "#D9692B" }, gate: { gate: "#FFFFFF", band: "#3A2A3E", lamp: "#FFB04A", skin: "wood", rim: "#FFB04A" } }),
      C({ id: "hw_spokskog", nameKey: "evc_hw_spokskog", descKey: "evd_hw_spokskog", icon: "🌳", world: "sunset", lv: 16, target: 28, salt: 3, /* merge: re-salted for obst content (bot 3/3) */
        sky: ["#0F0A22", "#4B2E6E"], fog: "#3A2C5A", props: ["deadtree", "lanternpost"], stars: true, moon: "#DCE6FF", fogBank: true,
        wx: { kind: "fireflies", n: 50, col: "#B6FF7A" }, gate: { gate: "#FFFFFF", band: "#2A1E36", lamp: "#B6FF7A", skin: "wood", rim: "#C8FF9A" } }),
      C({ id: "hw_dimmigmane", nameKey: "evc_hw_dimmigmane", descKey: "evd_hw_dimmigmane", icon: "🌕", world: "sunset", lv: 24, tier: 2, target: 32,
        sky: ["#151A33", "#6A6E9A"], fog: "#8A8CB0", props: ["deadtree", "pumpkin"], stars: false, moon: "#FFF4CC", bigMoon: true, fogBank: true,
        wx: { kind: "glints", n: 40, col: "#E3E6FF" }, gate: { gate: "#FFFFFF", band: "#3A2A3E", lamp: "#FF8A2A", skin: "wood", rim: "#FFC07A" } })
    ]) }),
  // placeholders (off): a future event only needs its row + courses + i18n keys + music id in the fx stream
  F({ id: "sommar", on: false, from: "06-18", to: "08-15", nameKey: "ev_sommar", icon: "☀️", accent: "#FFD94A", ink: "#2A3A14", menuTheme: "midsummer", music: "sommar", decor: F([]), courses: F([]) }),
  F({ id: "pask", on: false, from: "03-20", to: "04-25", nameKey: "ev_pask", icon: "🐣", accent: "#F2D94A", ink: "#3A3414", menuTheme: null, music: "pask", decor: F([]), courses: F([]) })
]);

const OVERRIDE_IDS = EVENTS.map(e => e.id);
function query(k) { try { return new URLSearchParams(location.search).get(k); } catch (e) { return null; } }
function store() { return (typeof window !== "undefined" && window.SafeStorage) || null; }
const PREF_KEY = "pfb_season_theme";

function eventForDate(date, opts) {
  const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date); if (isNaN(d)) return null;
  const includeOff = opts && opts.includeOff;
  for (const e of EVENTS) if ((e.on || includeOff) && inRange(d, e.from, e.to)) return e;
  return null;
}
/* override: ?event=jul|halloween forces that event (even an "off" placeholder, for previews); ?event=none = no event */
function overrideId() { const q = query("event"); if (q == null || q === "") return undefined; if (q === "none" || q === "0") return null; return OVERRIDE_IDS.includes(q) ? q : undefined; }
function active(date) {
  const ov = overrideId();
  if (ov === null) return null;
  if (ov) return EVENTS.find(e => e.id === ov) || null;
  return eventForDate(date || new Date());
}
function themingEnabled() { try { const s = store(); return !s || s.get(PREF_KEY) !== "0"; } catch (e) { return true; } }
function setThemingEnabled(on) { try { const s = store(); if (s) s.set(PREF_KEY, on ? "1" : "0"); } catch (e) {} }
function byCourse(id) { for (const e of EVENTS) for (const c of e.courses) if (c.id === id) return { event: e, course: c }; return null; }
function courseSeed(id, salt) { return hash("dipwing-event-v1-" + id + (salt ? ":" + salt : "")) >>> 0; } // salt: merge re-salt after obst content
function daysLeft(e, date) { // inclusive days left of the window (for the banner)
  const d = date instanceof Date ? date : new Date(); if (!e) return 0;
  for (let k = 0; k < 400; k++) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); if (!inRange(x, e.from, e.to)) return k; }
  return 0;
}

/* menu theme for the 3D showcase: the living.js date theme, extended by the active event.
   Old decision kept: during living's own window (e.g. New Year 30 dec–2 jan) that theme wins. */
const _mt = { key: null, v: null };
function menuTheme(date) {
  if (!themingEnabled()) return null;
  const L = (typeof window !== "undefined" && window.DW_LIVING) || null;
  const d = date || new Date();
  const ov = overrideId(), ev = active(d);
  const living = L && ov === undefined ? L.themeForDate(d) : null;
  if (ev && ev.menuTheme && L && (!living || living.id === ev.menuTheme)) {
    const base = L.THEMES.find(t => t.id === ev.menuTheme);
    if (base) { const key = ev.id + ":" + base.id; if (_mt.key !== key) { _mt.key = key; _mt.v = F(Object.assign({}, base, { decor: F(Array.from(new Set(base.decor.concat(ev.decor)))), event: ev.id, weather: ev.menuWeather || base.weather })); } return _mt.v; }
  }
  if (ov === null) return null;
  return living;
}

window.DW_EVENTS_DATA = F({ EVENTS, inRange, eventForDate, courseSeed, hash });
/* public hook object (the game part 39-events.js adds startCourse/openList) */
const API = window.DW_EVENTS = window.DW_EVENTS || {};
Object.assign(API, {
  EVENTS, eventForDate, active, menuTheme, byCourse, courseSeed, daysLeft, themingEnabled, setThemingEnabled, PREF_KEY,
  activeId(date) { const e = active(date); return e ? e.id : null; },
  /* music hook for the fx stream: null when theming is off or no event */
  musicId(date) { if (!themingEnabled()) return null; const e = active(date); return e ? (e.music || e.id) : null; },
  coursesFor(id) { const e = EVENTS.find(x => x.id === id); return e ? e.courses : []; }
});
})();
