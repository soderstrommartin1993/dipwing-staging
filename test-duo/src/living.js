/* ============================================================
   DIPWING — src/living.js (3D cosmetics + living-menu pass, Martin t235u–t239u)
   Pure DATA + pure functions, loaded in every build. No storage, no DOM, no sim access.
   - THEMES: date-based menu themes (Halloween, Christmas, New Year, Midsummer …) applied automatically.
   - Menu weather: rotates on a fixed wall-clock slot, weighted by the real season of the year (snow only in winter).
   - World weather/season: deterministic per (world, run seed); VISUAL ONLY – never physics, RNG, difficulty or obstacles.
   - EVENT_REWARDS: framework present but DISABLED (economy is phase 4). claim() always refuses while disabled.
   - MASTERY: data-driven skill unlocks per bird (Gold / Diamond). Never Coins/Feathers, never purchasable.
   Node-testable: tests/living-unit.mjs runs this file in a vm.
   ============================================================ */
(function () {
"use strict";
const md = d => (d.getMonth() + 1) * 100 + d.getDate(); // MMDD as a number (local date)
const parseMD = s => { const [m, d] = String(s).split("-").map(Number); return m * 100 + d; };
function inRange(d, from, to) { const x = md(d), a = parseMD(from), b = parseMD(to); return a <= b ? x >= a && x <= b : x >= a || x <= b; }
function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* Date themes – first match wins (order = priority). Ranges are inclusive local dates, MM-DD, may wrap the new year.
   decor = keys the 3D menu understands (r3d-showcase.js); weather = optional bias towards a weather; key = i18n label. */
const THEMES = Object.freeze([
  Object.freeze({ id: "newyear",   from: "12-30", to: "01-02", key: "theme_newyear",   decor: ["fireworks", "lights"], weather: "snow", sky: "#2B2F6B", accent: "#FFD86B" }),
  Object.freeze({ id: "christmas", from: "12-01", to: "12-26", key: "theme_christmas", decor: ["lights", "santahat", "snowcap"], weather: "snow", sky: "#BFD6EA", accent: "#E8434B" }),
  Object.freeze({ id: "halloween", from: "10-20", to: "11-01", key: "theme_halloween", decor: ["pumpkin", "bats", "lantern"], weather: "wind", sky: "#5A3C78", accent: "#FF8A2A" }),
  Object.freeze({ id: "midsummer", from: "06-18", to: "06-26", key: "theme_midsummer", decor: ["wreath", "flowers"], weather: "sun", sky: "#9ED8FF", accent: "#FFD94A" }),
  Object.freeze({ id: "valentine", from: "02-12", to: "02-14", key: "theme_valentine", decor: ["hearts"], weather: null, sky: "#FFC9D9", accent: "#FF5C8A" })
]);
function themeForDate(date) { const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date); if (isNaN(d)) return null;
  for (const t of THEMES) if (inRange(d, t.from, t.to)) return t; return null; }

/* Menu weather: sun · rain · thunder · snow · wind. Weights by meteorological season (northern hemisphere, like Sweden). */
const WEATHERS = Object.freeze(["sun", "rain", "thunder", "snow", "wind"]);
const SEASON_WEIGHTS = Object.freeze({
  winter: Object.freeze({ sun: 22, rain: 8, thunder: 0, snow: 48, wind: 22 }),
  spring: Object.freeze({ sun: 38, rain: 26, thunder: 4, snow: 4, wind: 28 }),
  summer: Object.freeze({ sun: 50, rain: 18, thunder: 14, snow: 0, wind: 18 }),
  autumn: Object.freeze({ sun: 22, rain: 34, thunder: 6, snow: 4, wind: 34 })
});
const WEATHER_SLOT_MS = 75000; // a new weather every 75 s of wall-clock time (crossfaded in 3D)
function seasonOf(d) { const m = d.getMonth() + 1; return m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn"; }
function menuWeather(date, opts) {
  opts = opts || {}; const d = date instanceof Date ? date : new Date(date == null ? Date.now() : date);
  const slotMs = opts.slotMs || WEATHER_SLOT_MS, slot = Math.floor(d.getTime() / slotMs), theme = opts.theme === undefined ? themeForDate(d) : opts.theme;
  const w = Object.assign({}, SEASON_WEIGHTS[seasonOf(d)]);
  if (theme && theme.weather) w[theme.weather] = (w[theme.weather] || 0) + 40; // themes lean towards their weather
  if (theme && theme.id === "midsummer") w.snow = 0;
  let tot = 0; for (const k of WEATHERS) tot += w[k] || 0;
  let r = hash("wx:" + slot) % Math.max(1, tot);
  for (const k of WEATHERS) { r -= w[k] || 0; if (r < 0) return { id: k, slot, season: seasonOf(d), next: (slot + 1) * slotMs }; }
  return { id: "sun", slot, season: seasonOf(d), next: (slot + 1) * slotMs };
}

/* World weather / season variants (visual only). kind = particle family in r3d-showcase.js; n = particle budget (high tier);
   tint = light multiplier applied to the background scene only; never to gates or the bird. */
const WORLD_SEASONS = Object.freeze({
  meadow: Object.freeze([
    { id: "summer", kind: "pollen", n: 70, col: "#FFF6C2", tint: [1, 1, 1] },
    { id: "spring", kind: "petals", n: 60, col: "#FFC4DA", tint: [1.02, 1, 1.02] },
    { id: "autumn", kind: "leaves", n: 60, col: "#E8892E", tint: [1.06, 0.98, 0.9] },
    { id: "rain",   kind: "rain",   n: 160, col: "#CFE3F5", tint: [0.88, 0.92, 1.0] }]),
  tropic: Object.freeze([
    { id: "clear",  kind: "pollen", n: 50, col: "#FFFDE0", tint: [1, 1, 1] },
    { id: "shower", kind: "rain",   n: 150, col: "#D8F2FF", tint: [0.9, 0.96, 1] },
    { id: "breeze", kind: "petals", n: 55, col: "#FF7FA8", tint: [1.03, 1, 0.98] }]),
  sunset: Object.freeze([
    { id: "dusk",   kind: "pollen", n: 60, col: "#FFD9A0", tint: [1.04, 0.98, 0.94] },
    { id: "leaves", kind: "leaves", n: 55, col: "#D9692B", tint: [1.05, 0.96, 0.9] },
    { id: "drizzle",kind: "rain",   n: 120, col: "#F2D9C8", tint: [0.92, 0.9, 0.95] }]),
  winter: Object.freeze([
    { id: "snow",   kind: "snow",   n: 150, col: "#FFFFFF", tint: [0.97, 0.99, 1.03] },
    { id: "flurry", kind: "snow",   n: 220, col: "#FFFFFF", tint: [0.93, 0.96, 1.04] },
    { id: "frost",  kind: "glints", n: 60, col: "#DDF4FF", tint: [1, 1, 1.04] }]),
  magic: Object.freeze([
    { id: "fireflies", kind: "fireflies", n: 60, col: "#F6FF8A", tint: [1, 1, 1] },
    { id: "starfall",  kind: "glints",    n: 80, col: "#E3D2FF", tint: [0.98, 0.97, 1.04] },
    { id: "aurora",    kind: "fireflies", n: 50, col: "#8DF2DC", tint: [0.96, 1.02, 1.02] }])
});
function worldWeather(worldKey, seed, date) {
  const list = WORLD_SEASONS[worldKey] || WORLD_SEASONS.meadow;
  let pick = list[hash("ww:" + worldKey + ":" + (seed >>> 0)) % list.length];
  const th = themeForDate(date instanceof Date ? date : new Date(date == null ? Date.now() : date));
  if (th && th.id === "christmas" && worldKey === "winter") pick = list[1]; // Christmas: proper snowfall in Vinter
  return pick;
}

/* Event rewards: DISABLED until the phase-4 economy decision. The table only describes WHAT an event could give. */
const EVENT_REWARDS = Object.freeze({
  enabled: false, reason: "economy phase 4 (Martin t236u): framework only, no rewards are granted",
  byTheme: Object.freeze({ halloween: Object.freeze({ kind: "cosmetic", id: null }), christmas: Object.freeze({ kind: "cosmetic", id: null }),
    newyear: Object.freeze({ kind: "cosmetic", id: null }), midsummer: Object.freeze({ kind: "cosmetic", id: null }) }),
  available(themeId) { return this.enabled === true && !!this.byTheme[themeId]; },
  claim() { return { ok: false, reason: "disabled" }; }
});

/* Mastery skins: earned ONLY by skill with that bird. Thresholds are data (tune after Martin's playtest). */
const MASTERY = Object.freeze({
  skins: Object.freeze(["base", "gold", "diamond"]),
  thresholds: Object.freeze({ gold: Object.freeze({ clears: 20 }), diamond: Object.freeze({ threeStar: 15, needs: "gold" }) }),
  progress(stat, th) { th = th || this.thresholds; const c = stat && Array.isArray(stat.c) ? new Set(stat.c).size : 0, s3 = stat && Array.isArray(stat.s3) ? new Set(stat.s3).size : 0;
    const gold = c >= th.gold.clears, diamond = s3 >= th.diamond.threeStar && (th.diamond.needs !== "gold" || gold);
    return { clears: c, threeStar: s3, gold, diamond, goldNeed: th.gold.clears, diamondNeed: th.diamond.threeStar }; },
  tierFor(stat, th) { const p = this.progress(stat, th); return p.diamond ? "diamond" : p.gold ? "gold" : "base"; }
});

/* ---------- in-level time of day + weather (visual only, Martin t245u/t246u) ----------
   Deterministic per (world, level, seed). Never reads the sim RNG, never writes S, never changes difficulty.
   Early levels stay readable (day or occasional dawn, clear weather). Query overrides: ?tod=dawn|day|dusk|night & ?wx=. */
const TIMES = Object.freeze(["dawn", "day", "dusk", "night"]);
const LEVEL_WEATHER = Object.freeze({
  meadow: Object.freeze(["clear", "clear", "wind", "rain", "mist", "thunder"]),
  tropic: Object.freeze(["clear", "clear", "breeze", "shower"]),
  sunset: Object.freeze(["clear", "haze", "drizzle"]),
  winter: Object.freeze(["snow", "flurry", "frost", "clear"]),
  magic:  Object.freeze(["clear", "starfall", "aurora"])
});
/* Lighting recipes applied to the BACKGROUND scene only (fg bird/gates stay readable).
   sky = 4-stop gradient [top → horizon]; null = keep the world's default sky.
   sunPos = [nx, ny] in view, sunR/lightI multipliers, window = 0..1 glow, stars = 0..1 visibility. */
const TOD_MOD = Object.freeze({
  dawn: Object.freeze({ sky: ["#6A8EC8", "#F7B48A", "#FFE2C4", "#F6E8D4"], fog: "#E8D2C4", fogNear: 0.88, fogFar: 0.92,
    sun: "#FFD9A0", sunPos: [0.16, 0.30], sunR: 0.9, light: "#FFD8C0", hemi: ["#FFE8D8", "#7A8A6A"], lightI: 1.55, stars: 0, window: 0.32, ground: 0.96 }),
  day:  Object.freeze({ sky: null, fog: null, fogNear: 1, fogFar: 1,
    sun: null, sunPos: null, sunR: 1, light: null, hemi: null, lightI: 1, stars: 0, window: 0.08, ground: 1 }),
  dusk: Object.freeze({ sky: ["#2A1B4F", "#C45A6A", "#FF9A5A", "#FFD0A0"], fog: "#C4867A", fogNear: 0.82, fogFar: 0.88,
    sun: "#FFB35A", sunPos: [0.84, 0.40], sunR: 1.25, light: "#FFC8A0", hemi: ["#FFD0B0", "#4A3A48"], lightI: 1.35, stars: 0.35, window: 0.82, ground: 0.88 }),
  night: Object.freeze({ sky: ["#070B1C", "#141C3A", "#24305A", "#1A2440"], fog: "#1A2840", fogNear: 0.7, fogFar: 0.78,
    sun: "#E8EEFF", sunPos: [0.78, 0.16], sunR: 0.52, light: "#C8D4F0", hemi: ["#A8B8E0", "#1C2438"], lightI: 0.52, stars: 1, window: 1, ground: 0.72 })
});
const WX_MOD = Object.freeze({
  clear:   Object.freeze({ skyDim: 1, fogNear: 1, fogFar: 1, lightI: 1, cloudSpeed: 1, sway: 1, wet: 0, flash: 0, kind: "none" }),
  wind:    Object.freeze({ skyDim: 1, fogNear: 1, fogFar: 1, lightI: 1, cloudSpeed: 2.3, sway: 1.85, wet: 0, flash: 0, kind: "none" }),
  breeze:  Object.freeze({ skyDim: 1, fogNear: 1, fogFar: 1, lightI: 1, cloudSpeed: 1.6, sway: 1.4, wet: 0, flash: 0, kind: "petals" }),
  rain:    Object.freeze({ skyDim: 0.72, fogNear: 0.68, fogFar: 0.74, lightI: 0.72, cloudSpeed: 1.5, sway: 1.2, wet: 1, flash: 0, kind: "rain" }),
  shower:  Object.freeze({ skyDim: 0.78, fogNear: 0.72, fogFar: 0.78, lightI: 0.78, cloudSpeed: 1.4, sway: 1.15, wet: 1, flash: 0, kind: "rain" }),
  drizzle: Object.freeze({ skyDim: 0.82, fogNear: 0.78, fogFar: 0.84, lightI: 0.82, cloudSpeed: 1.2, sway: 1.1, wet: 0.6, flash: 0, kind: "rain" }),
  thunder: Object.freeze({ skyDim: 0.62, fogNear: 0.62, fogFar: 0.7, lightI: 0.64, cloudSpeed: 1.8, sway: 1.5, wet: 1, flash: 1, kind: "rain" }),
  mist:    Object.freeze({ skyDim: 0.9, fogNear: 0.42, fogFar: 0.5, lightI: 0.85, cloudSpeed: 0.7, sway: 0.8, wet: 0.3, flash: 0, kind: "none" }),
  haze:    Object.freeze({ skyDim: 0.92, fogNear: 0.6, fogFar: 0.65, lightI: 0.9, cloudSpeed: 0.8, sway: 0.9, wet: 0, flash: 0, kind: "none" }),
  snow:    Object.freeze({ skyDim: 0.9, fogNear: 0.75, fogFar: 0.8, lightI: 0.9, cloudSpeed: 0.9, sway: 0.9, wet: 0, flash: 0, kind: "snow" }),
  flurry:  Object.freeze({ skyDim: 0.82, fogNear: 0.65, fogFar: 0.72, lightI: 0.82, cloudSpeed: 1.4, sway: 1.2, wet: 0, flash: 0, kind: "snow" }),
  frost:   Object.freeze({ skyDim: 1.02, fogNear: 0.85, fogFar: 0.9, lightI: 1, cloudSpeed: 0.6, sway: 0.7, wet: 0, flash: 0, kind: "glints" }),
  starfall:Object.freeze({ skyDim: 1, fogNear: 1, fogFar: 1, lightI: 1, cloudSpeed: 0.8, sway: 0.8, wet: 0, flash: 0, kind: "glints" }),
  aurora:  Object.freeze({ skyDim: 1, fogNear: 0.9, fogFar: 0.92, lightI: 1.05, cloudSpeed: 0.7, sway: 0.8, wet: 0, flash: 0, kind: "fireflies" })
});
function queryAmb() {
  try {
    if (typeof location === "undefined" || !location.search) return { tod: null, weather: null };
    const q = new URLSearchParams(location.search);
    const tod = q.get("tod"), wx = q.get("wx");
    const list = [];
    for (const k in LEVEL_WEATHER) for (const x of LEVEL_WEATHER[k]) if (list.indexOf(x) < 0) list.push(x);
    return { tod: TIMES.indexOf(tod) >= 0 ? tod : null, weather: list.indexOf(wx) >= 0 ? wx : null };
  } catch (e) { return { tod: null, weather: null }; }
}
function levelAmbience(worldKey, level, seed, opts) {
  opts = opts || {};
  const w = worldKey && LEVEL_WEATHER[worldKey] ? worldKey : "meadow";
  const lv = level | 0;
  const h = hash("amb:" + w + ":" + lv + ":" + ((seed || 0) >>> 0));
  let tod, weather;
  const list = LEVEL_WEATHER[w];
  if (lv <= 5) { tod = (h % 5) === 0 ? "dawn" : "day"; weather = "clear"; }
  else if (lv <= 10) {
    tod = ["day", "day", "dawn", "dusk"][h % 4];
    const mild = list.filter(x => x === "clear" || x === "wind" || x === "breeze" || x === "haze" || x === "mist" || x === "frost" || x === "snow");
    const pick = mild.length ? mild : ["clear"];
    weather = pick[(h >>> 8) % pick.length];
  } else {
    tod = TIMES[h % 4];
    weather = list[(h >>> 8) % list.length];
  }
  const q = opts.skipQuery ? { tod: null, weather: null } : queryAmb();
  if (opts.tod && TIMES.indexOf(opts.tod) >= 0) tod = opts.tod; else if (q.tod) tod = q.tod;
  if (opts.weather && WX_MOD[opts.weather]) weather = opts.weather; else if (q.weather) weather = q.weather;
  return Object.freeze({ world: w, level: lv, tod, weather, key: w + ":" + lv + ":" + tod + ":" + weather, hash: h,
    todMod: TOD_MOD[tod], wxMod: WX_MOD[weather] || WX_MOD.clear });
}

window.DW_LIVING = Object.freeze({ THEMES, themeForDate, WEATHERS, SEASON_WEIGHTS, WEATHER_SLOT_MS, seasonOf, menuWeather, WORLD_SEASONS, worldWeather, EVENT_REWARDS, MASTERY, hash,
  TIMES, LEVEL_WEATHER, TOD_MOD, WX_MOD, levelAmbience, queryAmb });
})();
