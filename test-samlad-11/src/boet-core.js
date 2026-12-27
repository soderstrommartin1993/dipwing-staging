/* ============================================================
   DIPWING — src/boet-core.js · Ägg, kläckning i Boet, DNA-avel och försäljning till spelet (fas 1, Martin t352u, D1–D13).
   BAKOM FLAGGA ?eggs=1. Utan flaggan definierar modulen bara window.DWEggs (enabled=false); inget läses/skrivs, inga sidoeffekter.
   Spec: /workspace/stor-eggs-design/EGGS_BREEDING.md (godkänd i sin helhet). Ingen DOM här (UI = src/game/47-boet-ui.js).
   - Bara utseende: inget här läses av fysik, kollision, poäng, stjärnor, hinder eller rekord. sim-core orörd, r = 11.
   - Egen versionerad sparnyckel pfb_eggs_v1 (+ backup + migrering). Huvudsparfilen rörs bara via SaveV2:s egna
     idempotenta plånboksanrop (bird_sale / boet_breed) och bara med flaggan på.
   - Öppna, deterministiska odds: allt slumpas med en egen seedad PRNG (aldrig spelets RNG). DNA låses när ägget GES.
   - Tid: verifierad tid (vt) som bara växer: bakåtsteg ger 0, framåtsteg kläms (max 48 h per lucka), och en klocka som
     ställts tillbaka fryser alla timers tills verkligheten hunnit ikapp högvattenmärket.
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_eggs_v1", BACKUP = "pfb_eggs_v1_backup", FLAG_KEY = "pfb_eggs_flag";
const CURRENT_V = 1, H = 3600e3, MIN = 60e3;

function flagOn() {
  try {
    const q = new URLSearchParams(location.search).get("eggs");
    if (q === "1") return true;
    if (q === "0") return false;
    const get = k => window.SafeStorage ? SafeStorage.get(k) : localStorage.getItem(k);
    if (get(FLAG_KEY) === "1" || get("pfb_show_all_menus") === "1") return true;
    const unl = Number(get("pfb_unlocked_v1") || 1) | 0;
    if (unl >= 8) return true;
    const v2raw = get("pfb_save_v2");
    if (v2raw) {
      const d = JSON.parse(v2raw);
      const cl = d && d.cleared ? Object.keys(d.cleared).length : 0;
      if (cl >= 7 || ((d && d.unlocked) | 0) >= 8) return true;
    }
    return false;
  } catch (e) { return false; }
}
const ENABLED = flagOn();

/* ---------- content (testvärden enligt designen, D12/D13) ---------- */
const RARITIES = Object.freeze(["common", "uncommon", "rare", "epic", "mythic", "legendary"]);
const RARITY_SV = Object.freeze(["Vanlig", "Ovanlig", "Sällsynt", "Episk", "Mytisk", "Legendarisk"]);
const RARITY_EN = Object.freeze(["Common", "Uncommon", "Rare", "Epic", "Mythic", "Legendary"]);
/* same colour language as the chest stage / shop cards (review/stor-chests r3d-chest-stage.js RCOL) */
const RARITY_COL = Object.freeze(["#E4D6B4", "#5FD67F", "#4F9CFF", "#B07CFF", "#FF8636", "#FFD23F"]);
const EGGS = Object.freeze([
  { id: "redes", sv: "Redesägg", en: "Nest egg", r: 0, hatchH: 2, odds: [55, 30, 12, 3, 0, 0] },
  { id: "moss", sv: "Mossägg", en: "Moss egg", r: 1, hatchH: 4, odds: [20, 45, 25, 8, 2, 0] },
  { id: "himmel", sv: "Himmelägg", en: "Sky egg", r: 2, hatchH: 8, odds: [0, 20, 45, 25, 8, 2] },
  { id: "storm", sv: "Stormägg", en: "Storm egg", r: 3, hatchH: 16, odds: [0, 0, 20, 50, 22, 8] },
  { id: "sol", sv: "Solägg", en: "Sun egg", r: 4, hatchH: 24, odds: [0, 0, 0, 30, 50, 20] },
  { id: "mastar", sv: "Mästarägg", en: "Master egg", r: 5, hatchH: 48, odds: [0, 0, 0, 0, 40, 60] }
].map(Object.freeze));
const EGG_BY_ID = Object.freeze(Object.fromEntries(EGGS.map(e => [e.id, e])));
const SELL_C = Object.freeze([40, 80, 160, 280, 450, null]);      // legendariska säljs inte (D7)
const BREED_FEE_C = Object.freeze([20, 40, 80, 140, 220, 350]);   // efter den högsta föräldrarariteten
const CAPS = Object.freeze({ sellDay: 4, sellWeek: 20, sellCoinsWeek: 1000, inventory: 10, display: 20, displayMid: 40, displayMax: 60,
  decorPlaces: 3, slotsStart: 2, slotsMax: 4, renameFee: 50,
  restH: 8, breedMinH: 12, pairH: 24, offlineMaxH: 48, backTolMin: 10 });
/* Approved Coin sinks from EGGS_BREEDING.md (Martin t352u, whole document). In-game Coins only; no F, no kronor. */
const DISPLAY_PRICE = Object.freeze({ 40: 500, 60: 1000 });
const DECOR_PRICE = Object.freeze({ 0: 300, 1: 700, 2: 1500, 3: 3000 });
/* First set = year-1 shop rows (Coins). Remaining catalog (more shop rows, F-legendary, collection/level/season earn) is later. */
const DECOR = Object.freeze([
  { id: "mossbadd", sv: "Mossbädd", en: "Moss bed", r: 0, price: 300, src: "shop" },
  { id: "tallkotte", sv: "Tallkotte", en: "Pine cone", r: 0, price: 300, src: "shop" },
  { id: "vildblomma", sv: "Vildblomma", en: "Wildflower", r: 0, price: 300, src: "shop" },
  { id: "kvistkrans", sv: "Kvist-krans", en: "Twig wreath", r: 0, price: 300, src: "shop" },
  { id: "fjaderkudde", sv: "Fjäderkudde", en: "Feather cushion", r: 0, price: 300, src: "shop" },
  { id: "ljusslinga", sv: "Ljusslinga", en: "String lights", r: 0, price: 300, src: "shop" },
  { id: "sjoglas", sv: "Sjöglas", en: "Sea glass", r: 1, price: 700, src: "shop" },
  { id: "lykta2", sv: "Lykta 2", en: "Lantern 2", r: 2, price: 1500, src: "shop" },
  { id: "svampstol3", sv: "Svampstol 3", en: "Mushroom stool 3", r: 3, price: 3000, src: "shop" },
  { id: "prestige_statue_1", sv: "Guldvinge-staty I", en: "Goldwing Statue I", r: 4, price: 0, src: "prestige" },
  { id: "prestige_banner_1", sv: "Ateljé-banner I", en: "Atelier Banner I", r: 4, price: 0, src: "prestige" },
  { id: "prestige_statue_2", sv: "Guldvinge-staty II", en: "Goldwing Statue II", r: 5, price: 0, src: "prestige" },
  { id: "prestige_banner_2", sv: "Ateljé-banner II", en: "Atelier Banner II", r: 5, price: 0, src: "prestige" },
  { id: "boet_grundartrofe", sv: "3D-Grundartrofé", en: "3D Founder Trophy", r: 5, price: 0, src: "supporter" }
].map(Object.freeze));
const DECOR_BY_ID = Object.freeze(Object.fromEntries(DECOR.map(x => [x.id, x])));

/* DNA palette: 20 colours, Ateljé-compatible. Pure Guld-Tornis gold is deliberately absent (earn-only exclusive, K4). */
const COLORS = Object.freeze([
  { id: "midnatt", sv: "Midnattsblå", en: "Midnight blue", hex: "#3B4CC0", min: 0 }, { id: "korall", sv: "Korall", en: "Coral", hex: "#FF6B4A", min: 0 },
  { id: "ang", sv: "Ängsgrön", en: "Meadow green", hex: "#4FB06A", min: 0 }, { id: "moss", sv: "Mossgrön", en: "Moss green", hex: "#2F7A4A", min: 0 },
  { id: "himmel", sv: "Himmelsblå", en: "Sky blue", hex: "#4FA8FF", min: 0 }, { id: "is", sv: "Isblå", en: "Ice blue", hex: "#9FD8F0", min: 0 },
  { id: "krita", sv: "Krita", en: "Chalk", hex: "#F4EEDF", min: 0 }, { id: "skiffer", sv: "Skiffer", en: "Slate", hex: "#5A6378", min: 0 },
  { id: "natt", sv: "Natt", en: "Night", hex: "#1E2550", min: 0 }, { id: "rost", sv: "Rost", en: "Rust", hex: "#C2552E", min: 0 },
  { id: "kanel", sv: "Kanel", en: "Cinnamon", hex: "#A0643A", min: 0 }, { id: "fjall", sv: "Fjällgrå", en: "Mountain grey", hex: "#B8C0CC", min: 0 },
  { id: "solgul", sv: "Solgul", en: "Sun yellow", hex: "#FFD45A", min: 0 }, { id: "barnsten", sv: "Bärnsten", en: "Amber", hex: "#E8A23A", min: 0 },
  { id: "rosa", sv: "Rosa", en: "Pink", hex: "#FF8FB3", min: 1 }, { id: "lavendel", sv: "Lavendel", en: "Lavender", hex: "#A58BE8", min: 1 },
  { id: "turkos", sv: "Turkos", en: "Turquoise", hex: "#2FC2B0", min: 2 }, { id: "plommon", sv: "Plommon", en: "Plum", hex: "#7A3E9A", min: 2 },
  { id: "hallon", sv: "Hallon", en: "Raspberry", hex: "#D8325A", min: 3 }, { id: "parlemor", sv: "Pärlemor", en: "Mother-of-pearl", hex: "#E6E0FF", min: 3 }
].map(Object.freeze));
const PATTERNS = Object.freeze([
  { id: "slat", sv: "Slät", en: "Smooth", min: 0 }, { id: "band", sv: "Band", en: "Band", min: 0 }, { id: "prick", sv: "Prickig", en: "Speckled", min: 0 },
  { id: "over", sv: "Övertoning", en: "Gradient", min: 1 }, { id: "sjal", sv: "Sjalrand", en: "Shawl stripe", min: 1 }, { id: "spets", sv: "Vingspetsar", en: "Wing tips", min: 2 },
  { id: "mask", sv: "Ansiktsmask", en: "Face mask", min: 2 }, { id: "stjarn", sv: "Stjärnstänk", en: "Star dust", min: 3 }, { id: "marmor", sv: "Marmor", en: "Marble", min: 4 },
  { id: "flamma", sv: "Solflammor", en: "Sun flares", min: 5 }
].map(Object.freeze));
const WINGS = Object.freeze([ // silhouette only; same r = 11 hitbox. Phase 1 renders the Tornis swift body (D10).
  { id: "svala", sv: "Svala", en: "Swift", min: 0 }, { id: "bred", sv: "Bred", en: "Broad", min: 0 }, { id: "spetsig", sv: "Spetsig", en: "Pointed", min: 1 },
  { id: "rund", sv: "Rund", en: "Rounded", min: 1 }, { id: "kluven", sv: "Kluven stjärt", en: "Forked tail", min: 2 }
].map(Object.freeze));
const SCARVES = Object.freeze([ // aura only Mythic+ and never a light that hides gaps
  { id: "ingen", sv: "Ingen halsduk", en: "No scarf", hex: null, min: 0 }, { id: "korall", sv: "Korall", en: "Coral", hex: "#FF6B4A", min: 0 },
  { id: "sol", sv: "Solgul", en: "Sun yellow", hex: "#FFB830", min: 0 }, { id: "himmel", sv: "Himmelsblå", en: "Sky blue", hex: "#4FA8FF", min: 1 },
  { id: "ang", sv: "Ängsgrön", en: "Meadow green", hex: "#4FB06A", min: 1 }, { id: "plommon", sv: "Plommon", en: "Plum", hex: "#9A4FD0", min: 2 },
  { id: "glod", sv: "Glödaura", en: "Ember aura", hex: "#FF8636", aura: true, min: 4 }, { id: "gnistor", sv: "Gnistaura", en: "Spark aura", hex: "#FFD23F", aura: true, min: 4 }
].map(Object.freeze));
const GENES = Object.freeze({ c1: COLORS, c2: COLORS, pat: PATTERNS, wing: WINGS, scarf: SCARVES });
const GENE_SV = Object.freeze({ c1: "Färg", c2: "Andrafärg", pat: "Mönster", wing: "Vingform", scarf: "Halsduk/aura" });
const GENE_EN = Object.freeze({ c1: "Color", c2: "Second color", pat: "Pattern", wing: "Wing shape", scarf: "Scarf/aura" });
const GENE_ODDS = Object.freeze({ a: 40, b: 40, mix: 15, mut: 5 }); // per gene, shown before confirming (§3.2)
/* earn-only exclusives (K4/regel 8): may never come out of an egg, breeding or sale; also no catalog SKU (K11) */
const EARN_ONLY = Object.freeze(["fenix", "isfagel", "stjarnfagel", "guld", "guldtornis", "krona", "regnbage", "mastarspar", "first_legendary"]);

/* ---------- seeded PRNG (own, never the game RNG) ---------- */
function hash32(str) { let h = 2166136261 >>> 0; str = String(str); for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; return h >>> 0; }
function rng(seed) { let a = hash32(seed) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function pickW(weights, u) { const tot = weights.reduce((a, b) => a + b, 0); let x = u * tot; for (let i = 0; i < weights.length; i++) { if ((x -= weights[i]) < 0 && weights[i] > 0) return i; } for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i; return 0; }
const allowed = (list, r) => list.filter(x => x.min <= r);
function pickFrom(list, r, u, pool) { let l = allowed(list, r); if (pool && pool.length) { const p = l.filter(x => pool.includes(x.id)); if (p.length) l = p; } return l[Math.min(l.length - 1, Math.floor(u * l.length))].id; }

/* ---------- DNA ---------- */
function rollDNA(r, R, pool) { // pool: optional event colour ids
  const c1 = pickFrom(COLORS, r, R(), pool); let c2 = pickFrom(COLORS, r, R(), pool); if (c2 === c1) c2 = pickFrom(COLORS, r, R(), null);
  return { r, c1, c2, pat: pickFrom(PATTERNS, r, R()), wing: pickFrom(WINGS, r, R()), scarf: pickFrom(SCARVES, r, R()) };
}
function validDNA(d) {
  if (!d || typeof d !== "object") return false;
  const r = d.r; if (!(Number.isInteger(r) && r >= 0 && r <= 5)) return false;
  for (const g of Object.keys(GENES)) { const it = GENES[g].find(x => x.id === d[g]); if (!it || it.min > r) return false; }
  return true;
}
function fingerprint(d) { return "fp" + hash32([d.r, d.c1, d.c2, d.pat, d.wing, d.scarf].join("|")).toString(36); }
const hexOf = id => (COLORS.find(c => c.id === id) || COLORS[0]).hex;
function rgb(h) { const n = parseInt(String(h).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function hex(c) { return "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase(); }
function shade(h, k) { const c = rgb(h); return hex(c.map(v => k < 0 ? v * (1 + k) : v + (255 - v) * k)); }
function mixHex(a, b, t) { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); }
function nearestColor(h, r) { const c = rgb(h); let best = null, bd = 1e9; for (const k of allowed(COLORS, r)) { const d = rgb(k.hex).reduce((s, v, i) => s + (v - c[i]) ** 2, 0); if (d < bd) { bd = d; best = k.id; } } return best; }
/* look for the Tornis swift body: [body, dark, wing, far, belly, scarf, iris] (IDENTITY.BIRD_PAL format). Pattern = which slots take the 2nd colour. */
function paletteOf(d) {
  const a = hexOf(d.c1), b = hexOf(d.c2), cream = "#FFF1DC", sc = (SCARVES.find(s => s.id === d.scarf) || SCARVES[1]);
  let wing = shade(a, 0.16), belly = cream, far = shade(a, -0.42);
  switch (d.pat) {
    case "band": wing = b; break;
    case "prick": belly = mixHex(cream, b, 0.35); break;
    case "over": belly = mixHex(cream, b, 0.55); wing = mixHex(a, b, 0.5); break;
    case "sjal": far = shade(b, -0.25); break;
    case "spets": wing = b; far = shade(b, -0.35); break;
    case "mask": belly = mixHex(cream, b, 0.7); break;
    case "stjarn": wing = mixHex(b, "#FFFFFF", 0.25); break;
    case "marmor": wing = mixHex(a, b, 0.65); belly = mixHex(cream, b, 0.25); break;
    case "flamma": wing = b; belly = mixHex(cream, b, 0.45); far = shade(b, -0.3); break;
  }
  return [a, shade(a, -0.36), wing, far, belly, sc.hex || shade(a, -0.36), "#FFB830"];
}
function uiLang() { try { return (window.I18N && I18N.lang === "en") ? "en" : "sv"; } catch (e) { return "sv"; } }
function lab(it) { if (!it) return ""; return (uiLang() === "en" && it.en) ? it.en : (it.sv || it.en || ""); }
function rarityName(r) { return (uiLang() === "en" ? RARITY_EN : RARITY_SV)[r] || ""; }
function geneName(g) { return (uiLang() === "en" ? GENE_EN : GENE_SV)[g] || g; }
function eggName(type) { const ev = EVENTS[type]; if (ev) return lab(ev); return lab(EGG_BY_ID[type]) || type; }
function dnaLines(d) { // human-readable DNA card (follows I18N.lang)
  const n = (l, id) => lab(l.find(x => x.id === id) || { sv: id });
  return [[uiLang() === "en" ? "Rarity" : "Raritet", rarityName(d.r)], [geneName("c1"), n(COLORS, d.c1) + " / " + n(COLORS, d.c2)], [geneName("pat"), n(PATTERNS, d.pat)], [geneName("wing"), n(WINGS, d.wing)], [geneName("scarf"), n(SCARVES, d.scarf)]];
}
function birdName(d, id) {
  const en = uiLang() === "en";
  const adj = en ? ["Perky", "Swift", "Soft", "Brave", "Happy", "Calm", "Quick", "Bright"] : ["Pigg", "Snabb", "Mjuk", "Modig", "Glad", "Lugn", "Kvick", "Ljus"];
  const col = COLORS.find(c => c.id === d.c1);
  const n = (col ? (en ? col.en : col.sv) : "Tornis") || "Tornis";
  return adj[hash32(id) % adj.length] + " " + n.toLowerCase() + (en ? " swift" : "svala");
}
function birdLabel(b) { return (b && b.renamed && b.name) ? b.name : (b ? birdName(b.dna, b.id) : ""); }

/* hatch odds for an egg type (the visible table; locked when the egg is given) */
function eggOdds(type) { const e = EGG_BY_ID[type]; return e ? e.odds.slice() : null; }
function oddsTable() { return EGGS.map(e => ({ id: e.id, sv: e.sv, en: e.en, name: lab(e), rarity: e.r, hatchH: e.hatchH, odds: e.odds.slice() })); }
/* make a locked egg: rarity from the egg table, DNA from the rarity (all seeded by salt + grantId) */
function makeEgg(type, grantId, salt, src, pool) {
  const e = EGG_BY_ID[type]; if (!e) return null;
  const R = rng(salt + "|egg|" + grantId), r = pickW(e.odds, R()), dna = rollDNA(r, R, pool);
  return { id: "e_" + hash32(salt + "|" + grantId).toString(36) + "_" + hash32(grantId).toString(36), type, src: src || "", grant: String(grantId), dna, fp: fingerprint(dna) };
}

/* ---------- clock (injectable) + Europe/Stockholm day / ISO week ---------- */
let _now = null, _perf = null;
const wallNow = () => (_now == null ? Date.now() : _now);
const perfNow = () => (_perf === false ? null : _perf != null ? _perf : (typeof performance !== "undefined" ? performance.now() : null));
const _fmt = (() => { try { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }); } catch (e) { return null; } })();
function dayKey(t) { try { if (_fmt) return _fmt.format(new Date(t)); } catch (e) {} return new Date(t + H).toISOString().slice(0, 10); }
function weekKey(t) { const [y, m, d] = dayKey(t).split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d)); const wd = (dt.getUTCDay() + 6) % 7; dt.setUTCDate(dt.getUTCDate() - wd + 3); const fy = dt.getUTCFullYear(), j4 = new Date(Date.UTC(fy, 0, 4)); const wk = 1 + Math.round(((dt - j4) / 864e5 - 3 + ((j4.getUTCDay() + 6) % 7)) / 7); return fy + "-W" + String(wk).padStart(2, "0"); }

/* ---------- storage ---------- */
const st = {
  get(k) { try { return window.SafeStorage ? SafeStorage.get(k) : localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { if (window.SafeStorage && SafeStorage.set) return SafeStorage.set(k, v) !== false; localStorage.setItem(k, v); return true; } catch (e) { return false; } }
};
function randSalt() { try { const a = new Uint32Array(2); crypto.getRandomValues(a); return a[0].toString(36) + a[1].toString(36); } catch (e) { return (Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36)); } }
function fresh() {
  const t = wallNow();
  return { v: CURRENT_V, salt: randSalt(), created: t,
    clock: { vt: 0, hw: t, back: 0, clamped: 0 },
    inv: [], waiting: [], slots: [null, null, null, null], unlocked: CAPS.slotsStart, slotSrc: {},
    birds: [], equipped: null, breed: null, pairs: {},
    displayCap: CAPS.display, displaySrc: {}, decorOwned: {}, decorPlaced: [],
    sales: [], saleBank: 0, saleTotal: 0,
    granted: {}, consumed: {}, hatched: {},
    stats: { hatched: 0, bred: 0, sold: 0, released: 0, days: 0, lastDay: "" } };
}
let _doc = null, _readOnly = false, _how = "";
function parse(raw) { if (raw == null || raw === "") return { empty: true }; try { return { d: JSON.parse(raw) }; } catch (e) { return { corrupt: true }; } }
function migrate(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  if (d.v == null) { // v0 = early prototype shape: { eggs:[{type,id}], birds:[{id,dna}] }
    const n = fresh();
    if (Array.isArray(d.eggs)) for (const e of d.eggs) if (e && EGG_BY_ID[e.type] && e.id) { const k = "v0:" + e.id; if (!n.granted[k]) { const eg = makeEgg(e.type, k, n.salt, "migrated"); n.granted[k] = 1; n.inv.push(eg); } }
    if (Array.isArray(d.birds)) for (const b of d.birds) if (b && b.id && validDNA(b.dna) && !n.birds.some(x => x.id === b.id)) n.birds.push({ id: String(b.id).slice(0, 40), dna: b.dna, fp: fingerprint(b.dna), born: 0, src: "migrated", rest: 0, name: birdName(b.dna, b.id) });
    n.inv = n.inv.slice(0, CAPS.inventory); n.migratedFrom = 0; return n;
  }
  if (typeof d.v !== "number") return null;
  if (d.v > CURRENT_V) { _readOnly = true; return d; } // newer app wrote this: keep it untouched (read-only)
  const n = fresh();
  for (const k of Object.keys(d)) n[k] = d[k]; // keep unknown fields
  n.v = CURRENT_V;
  n.clock = Object.assign(fresh().clock, d.clock || {});
  for (const k of ["inv", "waiting", "birds", "sales"]) if (!Array.isArray(n[k])) n[k] = [];
  for (const k of ["granted", "consumed", "hatched", "pairs", "slotSrc"]) if (!n[k] || typeof n[k] !== "object") n[k] = {};
  if (!Array.isArray(n.slots) || n.slots.length !== 4) n.slots = [null, null, null, null];
  n.unlocked = Math.max(CAPS.slotsStart, Math.min(CAPS.slotsMax, n.unlocked | 0));
  n.birds = n.birds.filter(b => b && b.id && validDNA(b.dna));
  n.inv = n.inv.filter(e => e && e.id && EGG_BY_ID[e.type] && validDNA(e.dna));
  n.saleBank = Math.max(0, Number(n.saleBank) || 0);
  n.stats = Object.assign(fresh().stats, d.stats || {});
  const dc = n.displayCap | 0; n.displayCap = (dc === 40 || dc === 60) ? dc : CAPS.display;
  if (!n.displaySrc || typeof n.displaySrc !== "object") n.displaySrc = {};
  if (!n.decorOwned || typeof n.decorOwned !== "object") n.decorOwned = {};
  if (!Array.isArray(n.decorPlaced)) n.decorPlaced = [];
  n.decorPlaced = n.decorPlaced.filter(id => DECOR_BY_ID[id]).slice(0, CAPS.decorPlaces);
  for (const b of n.birds) { if (b && b.renamed) { b.renamed = true; b.renameCount = Math.max(1, b.renameCount | 0); } }
  return n;
}
function load(force) {
  if (!ENABLED) return null;
  if (_doc && !force) return _doc;
  _readOnly = false;
  let r = parse(st.get(KEY)), d = r.d !== undefined ? migrate(r.d) : null;
  if (d) _how = d.migratedFrom === 0 ? "migrated" : _readOnly ? "future" : "ok";
  else if (!r.empty) { const b = parse(st.get(BACKUP)); d = b.d !== undefined ? migrate(b.d) : null; _how = d ? "backup" : "reset"; }
  else _how = "fresh";
  if (!d) d = fresh();
  _doc = d;
  if (_how !== "ok" && _how !== "future") save();
  return _doc;
}
function save() {
  if (!ENABLED || !_doc || _readOnly) return false;
  try { const prev = st.get(KEY); if (prev) { const p = parse(prev); if (p.d !== undefined) st.set(BACKUP, prev); } } catch (e) {}
  delete _doc.migratedFrom;
  return st.set(KEY, JSON.stringify(_doc));
}
/* every mutation re-reads storage first (another tab may have hatched/sold meanwhile) */
function mutate(fn) { if (!ENABLED) return { ok: false, reason: "off" }; if (_readOnly) return { ok: false, reason: "read-only" }; load(true); tick(true); autoUnlock(_doc); const r = fn(_doc); save(); return r; }

/* verified time: grows only by credited real time. credit = clamp(wall − highWater, 0, 48 h); in-session also ≤ perf delta + 2 min. */
let _lastPerf = null;
function tick(noSave) {
  if (!ENABLED) return 0;
  const d = _doc || load(); const c = d.clock, w = wallNow(), p = perfNow();
  let credit = Math.max(0, w - c.hw);
  if (w < c.hw - CAPS.backTolMin * MIN) { if (!c.inBack) { c.back = (c.back | 0) + 1; c.backAt = w; c.inBack = true; } } else c.inBack = false; // count episodes, not ticks
  if (credit > CAPS.offlineMaxH * H) { c.clamped = (c.clamped | 0) + 1; credit = CAPS.offlineMaxH * H; }
  if (_lastPerf != null && p != null && p >= _lastPerf) { const dp = p - _lastPerf; if (credit > dp + 2 * MIN) { credit = dp + 2 * MIN; c.clamped = (c.clamped | 0) + 1; } }
  _lastPerf = p;
  c.hw = Math.max(c.hw, w); c.vt += credit;
  const dk = dayKey(c.hw); if (d.stats.lastDay !== dk) { d.stats.lastDay = dk; d.stats.days = (d.stats.days | 0) + 1; }
  if (!noSave && credit > 0) save();
  return c.vt;
}
function resetSession() { _lastPerf = null; } // tab became visible again: the next tick may credit the background gap (still ≤ 48 h, ≥ high-water)
try { if (ENABLED) document.addEventListener("visibilitychange", () => { if (!document.hidden) resetSession(); }); } catch (e) {}

/* ---------- M2: egg sources (hooks for quests, Seglarpasset, kistor, veckoägg, event). Aldrig köp (D5). ---------- */
/* Each grant is idempotent by grantId; the egg's DNA is locked the moment it is given. Full inventory → "waiting" (never expires). */
const SOURCES = Object.freeze({ quest_weekly: 1, pass_free: 1, pass_premium: 1, chest: 1, event: 1, breed: 1 });
/* chest share of ITEM draws (replaces the catalog item in that draw, never an extra slot) – visible in the odds table */
const CHEST_SHARE = Object.freeze({
  feather: Object.freeze({ pct: 5, eggs: Object.freeze({ redes: 100 }) }),
  silver: Object.freeze({ pct: 5, eggs: Object.freeze({ moss: 80, himmel: 20 }) }),
  gold: Object.freeze({ pct: 15, eggs: Object.freeze({ himmel: 40, storm: 50, sol: 10 }) }),
  master: Object.freeze({ pct: 25, eggs: Object.freeze({ storm: 30, sol: 50, mastar: 20 }) })
});
const PASS_FREE_STEPS = Object.freeze({ 20: "moss", 45: "himmel" }); // 2 shown eggs per 70-day season, fixed steps
const EVENTS = Object.freeze({ // approved events only; limited, shown DNA colour pool
  jul: Object.freeze({ sv: "Julägg", en: "Yule egg", egg: "storm", pool: Object.freeze(["hallon", "krita", "moss", "is"]) }),
  halloween: Object.freeze({ sv: "Skymningsägg", en: "Dusk egg", egg: "storm", pool: Object.freeze(["barnsten", "natt", "plommon", "rost"]) }),
  midsommar: Object.freeze({ sv: "Midsommarägg", en: "Midsummer egg", egg: "storm", pool: Object.freeze(["solgul", "ang", "rosa", "himmel"]) })
});
function grant(d, source, grantId, type, pool) {
  if (!Object.prototype.hasOwnProperty.call(SOURCES, source)) return { ok: false, reason: "source" };
  if (!EGG_BY_ID[type]) return { ok: false, reason: "type" };
  const gid = source + ":" + String(grantId).slice(0, 80);
  if (d.granted[gid]) return { ok: false, reason: "duplicate", grantId: gid };
  const egg = makeEgg(type, gid, d.salt, source, pool); egg.got = d.clock.vt;
  d.granted[gid] = 1;
  if (d.inv.length < CAPS.inventory) d.inv.push(egg); else d.waiting.push(egg);
  return { ok: true, egg, waiting: d.inv.indexOf(egg) < 0, grantId: gid };
}
function refill(d) { while (d.inv.length < CAPS.inventory && d.waiting.length) d.inv.push(d.waiting.shift()); }
function rejectEarnOnly(payload) { // guard: a hook may never smuggle an earn-only exclusive or a catalog SKU into an egg
  if (!payload) return false;
  const ids = [payload.catalogId, payload.bird, payload.item, payload.sku].filter(Boolean).map(x => String(x).toLowerCase().replace(/[^a-z_]/g, ""));
  return ids.length > 0; // any catalog id (incl. every EARN_ONLY id) is refused; eggs only ever carry DNA
}
/* Weekly quest egg: 1 per ISO week, Redes or Moss, shown on the weekly quest (deterministic, no hidden roll) */
function weeklyEggType(d, wk) { return (hash32(d.salt + "|wk|" + wk) & 1) ? "moss" : "redes"; }
const sources = {
  weeklyQuestPreview(wk) { const d = load(); wk = wk || weekKey(d.clock.hw); return { week: wk, type: weeklyEggType(d, wk), claimed: !!d.granted["quest_weekly:" + wk] }; },
  weeklyQuestEgg(wk, payload) { if (rejectEarnOnly(payload)) return { ok: false, reason: "earn-only" }; return mutate(d => { wk = wk || weekKey(d.clock.hw); if (wk > weekKey(d.clock.hw)) return { ok: false, reason: "future" }; return grant(d, "quest_weekly", wk, weeklyEggType(d, wk)); }); },
  passFreeStep(season, step, payload) {
    if (rejectEarnOnly(payload)) return { ok: false, reason: "earn-only" };
    const type = PASS_FREE_STEPS[step | 0]; if (!type) return { ok: false, reason: "no-egg-step" };
    return mutate(d => grant(d, "pass_free", season + ":" + (step | 0), type));
  },
  /* D6: premium track = choose 1 of 3 birds that are SHOWN before purchase (no egg, no roll at claim) */
  passPremiumChoices(season) { const d = load(), R = rng(d.salt + "|pp|" + season); return [0, 1, 2].map(i => { const dna = rollDNA(3, R); return { idx: i, dna, fp: fingerprint(dna), name: birdName(dna, season + i) }; }); },
  passPremiumPick(season, idx, hasPremiumTrack) {
    if (!hasPremiumTrack) return { ok: false, reason: "locked" };
    return mutate(d => {
      const gid = "pass_premium:" + season; if (d.granted[gid]) return { ok: false, reason: "duplicate" };
      const ch = sources.passPremiumChoices(season)[idx | 0]; if (!ch) return { ok: false, reason: "idx" };
      if (d.birds.length >= displayCapOf(d)) return { ok: false, reason: "full" };
      const id = "b_" + hash32(d.salt + gid).toString(36);
      d.granted[gid] = 1; const b = { id, dna: ch.dna, fp: ch.fp, born: d.clock.vt, src: "pass_premium", rest: 0, name: ch.name };
      d.birds.push(b); return { ok: true, bird: b };
    });
  },
  /* Chest item draw: call once per ITEM draw with a stable drawId. Returns {egg} when the draw is an egg (granted), else {egg:null} → give the catalog item. */
  chestDraw(tier, drawId) {
    const t = CHEST_SHARE[tier]; if (!t) return { ok: false, reason: "tier" };
    return mutate(d => {
      const R = rng(d.salt + "|chest|" + tier + "|" + drawId);
      if (R() * 100 >= t.pct) return { ok: true, egg: null };
      const keys = Object.keys(t.eggs), type = keys[pickW(keys.map(k => t.eggs[k]), R())];
      const g = grant(d, "chest", tier + ":" + drawId, type); return g.ok ? { ok: true, egg: g.egg, waiting: g.waiting } : g;
    });
  },
  eventEgg(eventId, year, payload) {
    if (rejectEarnOnly(payload)) return { ok: false, reason: "earn-only" };
    const ev = EVENTS[eventId]; if (!ev) return { ok: false, reason: "event" };
    return mutate(d => grant(d, "event", eventId + ":" + (year | 0), ev.egg, ev.pool));
  },
  chestShare: () => CHEST_SHARE, passFreeSteps: () => PASS_FREE_STEPS, events: () => EVENTS
};
/* ---------- M3: Boet – kläckplatser (2 från start, plats 3–4 bara intjänade), timers 2/4/8/16/24/48 h, ingen F-genväg (D2) ---------- */
function slotView(d, i) {
  const s = d.slots[i], vt = d.clock.vt;
  return { i, locked: i >= d.unlocked, egg: s ? s.egg : null, start: s ? s.start : 0, end: s ? s.end : 0, left: s ? Math.max(0, s.end - vt) : 0, ready: !!(s && vt >= s.end) };
}
function autoUnlock(d) {
  if (d.unlocked < 3 && ((d.stats.days | 0) >= 7 || (d.stats.hatched | 0) >= 10)) { d.unlocked = 3; d.slotSrc[3] = (d.stats.days | 0) >= 7 ? "days7" : "hatched10"; }
  if (d.unlocked === 3 && (d.stats.days | 0) >= 45) { d.unlocked = 4; d.slotSrc[4] = "days45"; }
}
function findBird(d, id) { return d.birds.find(b => b.id === id) || null; }
function busy(d, b) { // resting / in the breeding slot
  if (!b) return "missing";
  if (d.breed && (d.breed.a === b.id || d.breed.b === b.id)) return "breeding";
  if ((b.rest || 0) > d.clock.vt) return "resting";
  return "";
}
const boet = {
  state() {
    if (!ENABLED) return null; const d = load(); tick(); autoUnlock(d);
    return { vt: d.clock.vt, unlocked: d.unlocked, slots: [0, 1, 2, 3].map(i => slotView(d, i)), inv: d.inv.slice(), waiting: d.waiting.length,
      birds: d.birds.slice(), equipped: d.equipped, days: d.stats.days | 0, hatched: d.stats.hatched | 0,
      displayCap: displayCapOf(d), displayNext: displayNext(d), decor: decorView(d) };
  },
  startHatch(eggId, slotIdx) {
    return mutate(d => {
      autoUnlock(d); const i = slotIdx == null ? d.slots.findIndex((s, k) => !s && k < d.unlocked) : slotIdx | 0;
      if (i < 0 || i >= d.unlocked) return { ok: false, reason: i < 0 ? "no-slot" : "locked" };
      if (d.slots[i]) return { ok: false, reason: "occupied" };
      const k = d.inv.findIndex(e => e.id === eggId); if (k < 0) return { ok: false, reason: "no-egg" };
      const egg = d.inv[k]; if (d.consumed[egg.id] || d.slots.some(s => s && s.egg.id === egg.id)) { d.inv.splice(k, 1); return { ok: false, reason: "duplicate" }; }
      d.inv.splice(k, 1); refill(d);
      const dur = EGG_BY_ID[egg.type].hatchH * H; d.slots[i] = { egg, start: d.clock.vt, end: d.clock.vt + dur };
      return { ok: true, slot: i, end: d.slots[i].end, dur };
    });
  },
  /* cancel gives back the SAME egg (same locked DNA, §2.2) */
  cancelHatch(slotIdx) {
    return mutate(d => {
      const s = d.slots[slotIdx | 0]; if (!s) return { ok: false, reason: "empty" };
      if (d.clock.vt >= s.end) return { ok: false, reason: "ready" };
      d.slots[slotIdx | 0] = null;
      if (d.inv.length < CAPS.inventory) d.inv.unshift(s.egg); else d.waiting.unshift(s.egg);
      return { ok: true, egg: s.egg };
    });
  },
  claim(slotIdx) {
    return mutate(d => {
      const i = slotIdx | 0, s = d.slots[i]; if (!s) return { ok: false, reason: "empty" };
      if (d.clock.vt < s.end) return { ok: false, reason: "not-ready", left: s.end - d.clock.vt };
      const egg = s.egg;
      if (d.consumed[egg.id]) { d.slots[i] = null; return { ok: false, reason: "duplicate" }; }
      if (d.birds.length >= displayCapOf(d)) return { ok: false, reason: "full" };
      const id = "b_" + egg.id.slice(2);
      if (findBird(d, id)) { d.consumed[egg.id] = 1; d.slots[i] = null; return { ok: false, reason: "duplicate" }; }
      const bird = { id, dna: egg.dna, fp: egg.fp, born: d.clock.vt, src: egg.src, egg: egg.type, rest: 0, gen: egg.gen || 0, name: birdName(egg.dna, id) };
      d.birds.push(bird); d.consumed[egg.id] = 1; d.hatched[egg.id] = id; d.slots[i] = null;
      d.stats.hatched = (d.stats.hatched | 0) + 1; autoUnlock(d);
      return { ok: true, bird, egg };
    });
  },
  /* plats 4 earn-only: Mästarspår-steg (hook) or 45 active days. Never bought; never shortcuts the first legendary gift. */
  unlockSlot(n, reason) {
    return mutate(d => {
      autoUnlock(d); if (n !== d.unlocked + 1 || n > CAPS.slotsMax) return { ok: false, reason: "order" };
      const okR = n === 3 ? ((d.stats.days | 0) >= 7 || (d.stats.hatched | 0) >= 10) : (reason === "mastarspar" || (d.stats.days | 0) >= 45);
      if (!okR) return { ok: false, reason: "not-earned" };
      d.unlocked = n; d.slotSrc[n] = reason || "earned"; return { ok: true, unlocked: n };
    });
  },
  /* free release (0 C) – also the way out when the weekly sell cap is reached or the display is full */
  release(birdId) {
    return mutate(d => {
      const b = findBird(d, birdId); if (!b) return { ok: false, reason: "missing" };
      if (d.breed && (d.breed.a === b.id || d.breed.b === b.id)) return { ok: false, reason: "breeding" };
      d.birds = d.birds.filter(x => x.id !== b.id); if (d.equipped === b.id) d.equipped = null;
      d.stats.released = (d.stats.released | 0) + 1; return { ok: true };
    });
  },
  /* first name is free; later renames cost 50 C (EGGS_BREEDING §5.3). Same name filter as the profile. */
  rename(birdId, raw) {
    return mutate(d => {
      const b = findBird(d, birdId); if (!b) return { ok: false, reason: "missing" };
      const v = validateName(raw); if (!v.ok) return v;
      const first = !b.renamed, fee = first ? 0 : CAPS.renameFee;
      if (fee) {
        const w = spendBoetCoins(d, fee, "boet_rename:" + b.id + ":" + ((b.renameCount | 0) + 1), "boet_rename");
        if (!w.ok) return w;
        b.name = v.name; b.renamed = true; b.renameCount = (b.renameCount | 0) + 1;
        return { ok: true, name: v.name, first, paid: w.paid, fee };
      }
      b.name = v.name; b.renamed = true; b.renameCount = (b.renameCount | 0) + 1;
      return { ok: true, name: v.name, first, paid: 0, fee: 0 };
    });
  },
  /* 20 free; one-time upgrade to 40 for 500 C, then to 60 for 1 000 C. Coins only, no F. */
  unlockDisplay(n) {
    return mutate(d => {
      n = n | 0;
      if (n === displayCapOf(d)) return { ok: true, cap: n, already: true, paid: 0 };
      const price = DISPLAY_PRICE[n];
      if (!price) return { ok: false, reason: "order" };
      if (n === 40 && displayCapOf(d) !== CAPS.display) return { ok: false, reason: "order" };
      if (n === 60 && displayCapOf(d) !== 40) return { ok: false, reason: "order" };
      const w = spendBoetCoins(d, price, "boet_display:" + n, "boet_display");
      if (!w.ok && !w.duplicate) return w;
      d.displayCap = n; d.displaySrc = d.displaySrc || {}; d.displaySrc[n] = "coins";
      return { ok: true, cap: n, paid: w.ok ? w.paid : 0, fee: price, replay: !!w.duplicate };
    });
  },
  eggTime(type) { const e = EGG_BY_ID[type]; return e ? e.hatchH * H : 0; }
};
/* ---------- M4: utrusta en bo-fågel som Tornis-utseende (bara kosmetik, D9/D10). Butiksfågeln i huvudsparfilen rörs inte. ---------- */
const look = {
  equip(birdId) { return mutate(d => { const b = findBird(d, birdId); if (!b) return { ok: false, reason: "missing" }; d.equipped = b.id; return { ok: true, bird: b, pal: paletteOf(b.dna) }; }); },
  unequip() { return mutate(d => { const had = d.equipped; d.equipped = null; return { ok: true, had }; }); },
  current() { if (!ENABLED) return null; const d = load(), b = d.equipped ? findBird(d, d.equipped) : null; return b ? { bird: b, pal: paletteOf(b.dna) } : null; }
};
/* ---------- M5: sälj till spelet (D3/D4/D7). 40/80/160/280/450 C, legendariska säljs inte, 4/dygn, 20 och 1 000 C per vecka. ---------- */
/* Basen saknar uppdelad plånbok (köpt/intjänat). Därför: Coins krediteras med SaveV2.earnCoins(kind "bird_sale", tx "bird_sale:<id>",
   idempotent i huvudledgern) och en egen räknare saleBank i pfb_eggs_v1 håller reda på sälj-Coins som ännu finns i plånboken.
   saleBank kläms alltid mot saldot och förbrukas först av avel, namnbyte, visningsutökning och Bo-dekor; fortsättning kräver saldo − saleBank ≥ priset. */
function saleCaps(d) {
  const day = dayKey(d.clock.hw), wk = weekKey(d.clock.hw), vt = d.clock.vt;
  const calDay = d.sales.filter(s => s.day === day), calWk = d.sales.filter(s => s.week === wk);
  const roll24 = d.sales.filter(s => s.vt > vt - 24 * H), roll7 = d.sales.filter(s => s.vt > vt - 168 * H);
  const dayN = Math.max(calDay.length, roll24.length), weekN = Math.max(calWk.length, roll7.length);
  const weekC = Math.max(calWk.reduce((a, s) => a + s.c, 0), roll7.reduce((a, s) => a + s.c, 0));
  return { dayN, weekN, weekC, dayLeft: Math.max(0, CAPS.sellDay - dayN), weekLeft: Math.max(0, CAPS.sellWeek - weekN), coinsLeft: Math.max(0, CAPS.sellCoinsWeek - weekC) };
}
function sellCheck(d, b) {
  if (!b) return { ok: false, reason: "missing" };
  const price = SELL_C[b.dna.r];
  if (price == null) return { ok: false, reason: "legendary" };
  if (d.equipped === b.id) return { ok: false, reason: "equipped", price };
  const bz = busy(d, b); if (bz) return { ok: false, reason: bz, price };
  const c = saleCaps(d);
  if (c.dayLeft <= 0) return { ok: false, reason: "day-cap", price, caps: c };
  if (c.weekLeft <= 0) return { ok: false, reason: "week-cap", price, caps: c };
  if (price > c.coinsLeft) return { ok: false, reason: "week-coins", price, caps: c };
  return { ok: true, price, caps: c };
}
function clampBank(d) { let bal = null; try { bal = window.SaveV2 ? SaveV2.getCoins() : null; } catch (e) {} if (bal != null) d.saleBank = Math.max(0, Math.min(d.saleBank, bal)); return d.saleBank; }
function spendBoetCoins(d, amount, tx, kind) {
  amount = amount | 0; if (amount <= 0) return { ok: true, paid: 0 };
  if (!window.SaveV2 || !SaveV2.spendCoins) return { ok: false, reason: "wallet" };
  const w = SaveV2.spendCoins(amount, tx, kind);
  if (!w.ok) return { ok: false, reason: w.reason === "funds" ? "funds" : (w.duplicate ? "duplicate" : (w.reason || "wallet")), duplicate: !!w.duplicate, paid: 0 };
  d.saleBank = Math.max(0, d.saleBank - amount); clampBank(d);
  return { ok: true, paid: amount, tx: w.tx };
}
const sell = {
  caps() { if (!ENABLED) return null; const d = load(); tick(); return saleCaps(d); },
  quote(birdId) { if (!ENABLED) return { ok: false, reason: "off" }; const d = load(); tick(); return sellCheck(d, findBird(d, birdId)); },
  confirm(birdId) {
    return mutate(d => {
      const b = findBird(d, birdId), q = sellCheck(d, b); if (!q.ok) return q;
      if (!window.SaveV2 || !SaveV2.earnCoins) return { ok: false, reason: "wallet" };
      const w = SaveV2.earnCoins(q.price, "bird_sale:" + b.id, "bird_sale");
      if (!w.ok && !w.duplicate) return { ok: false, reason: w.reason || "wallet" };
      d.birds = d.birds.filter(x => x.id !== b.id);
      const paid = w.duplicate ? 0 : (w.delta || q.price);
      d.sales.unshift({ bid: b.id, c: paid, vt: d.clock.vt, day: dayKey(d.clock.hw), week: weekKey(d.clock.hw) }); d.sales = d.sales.slice(0, 200);
      d.saleBank += paid; d.saleTotal = (d.saleTotal || 0) + paid; clampBank(d);
      d.stats.sold = (d.stats.sold | 0) + 1;
      return { ok: true, price: paid, duplicate: !!w.duplicate, balance: w.balance };
    });
  },
  bank() { if (!ENABLED) return 0; const d = load(); return clampBank(d); },
  /* D3: Coins from selling birds never pay a continue */
  continueAllowed(price) {
    if (!ENABLED) return true;
    let bal = 0; try { bal = SaveV2.getCoins(); } catch (e) { return true; }
    const bank = clampBank(load()); return bal - bank >= price;
  }
};
/* ---------- M6: DNA-avel (D1/D2/D10). Avgift 20–350 C (intjänade Coins, sälj-Coins förbrukas först), odds visas före bekräftelse. ---------- */
function childOdds(ra, rb) { // §3.3: cap r_max+1, Legendary only with a Mythic/Legendary parent (automatic: cap), shown exactly
  const o = [0, 0, 0, 0, 0, 0], lo = Math.min(ra, rb), hi = Math.max(ra, rb), cap = Math.min(5, hi + 1);
  if (lo === hi) { if (lo === 5) { o[4] += 15; o[5] += 85; } else { o[lo] += 70; o[lo > 0 ? lo - 1 : lo] += 20; o[Math.min(lo + 1, cap)] += 10; } }
  else { o[lo] += 50; o[hi] += 35; o[Math.min(hi + 1, cap)] += 10; o[lo > 0 ? lo - 1 : lo] += 5; }
  return o;
}
/* Kryp som DNA-material (Martin t759u-t764u): bara kosmetiska gener, aldrig raritet, fysik eller Coins.
   Vanliga arter (96 % i sin värld) ger 8 %, ovanliga Sommarängsarter (32 %) 12 %, gyllene (4 %) höjer arv från förälder till 92 %. */
const KRYP_MAT_CHANCE = Object.freeze({ vanlig: 8, ovanlig: 12, gyllene: 0 });
const KRYP_GOLD_ODDS = Object.freeze({ a: 46, b: 46, mix: 6, mut: 2 });
function krypMaterialDef(id) {
  try { const m = window.Creeps && Creeps.material ? Creeps.material() : null; return m && id && m[id] ? m[id] : null; } catch (e) { return null; }
}
function geneOddsFor(g, mat) {
  const base = GENE_ODDS;
  if (!mat) return Object.assign({}, base);
  if (mat.id === "golden") return Object.assign({}, KRYP_GOLD_ODDS);
  if (mat.gene !== g) return Object.assign({}, base);
  const k = KRYP_MAT_CHANCE[mat.tier] || 0, f = (100 - k) / 100;
  return { a: base.a * f, b: base.b * f, mix: base.mix * f, mut: base.mut * f, kryp: k };
}
function inheritGene(g, A, B, r, R, mat) {
  const list = GENES[g]; let v, how;
  const odds = geneOddsFor(g, mat);
  if (odds.kryp) {
    if (R() * 100 < odds.kryp) {
      const it = list.find(x => x.id === mat.target);
      if (it && it.min <= r) return { v: it.id, how: "kryp" };
    }
  }
  const u = R() * 100, sc = 100 / (odds.a + odds.b + odds.mix + odds.mut);
  const uu = u * sc;
  if (uu < odds.a) { v = A[g]; how = "a"; }
  else if (uu < odds.a + odds.b) { v = B[g]; how = "b"; }
  else if (uu < odds.a + odds.b + odds.mix) { how = "mix"; v = (g === "c1" || g === "c2") ? nearestColor(mixHex(hexOf(A[g]), hexOf(B[g]), 0.5), r) : (R() < 0.5 ? A[g] : B[g]); }
  else { how = "mut"; v = pickFrom(list, r, R()); } // mutation pool follows the CHILD's rarity (rolled first)
  const it = list.find(x => x.id === v);
  if (!it || it.min > r) { const alt = how === "b" ? A[g] : B[g], ai = list.find(x => x.id === alt); v = ai && ai.min <= r ? alt : (g === "scarf" ? "korall" : list[0].id); how += "-fb"; }
  return { v, how };
}
function breedDurH(a, b) { return Math.max(CAPS.breedMinH, EGGS[a.dna.r].hatchH, EGGS[b.dna.r].hatchH); }
const pairKey = (a, b) => [a, b].sort().join("+");
function breedCheck(d, a, b) {
  if (!a || !b) return { ok: false, reason: "missing" };
  if (a.id === b.id) return { ok: false, reason: "same" };
  if (d.breed) return { ok: false, reason: "breed-busy" };
  for (const x of [a, b]) { const bz = busy(d, x); if (bz) return { ok: false, reason: bz }; }
  const last = d.pairs[pairKey(a.id, b.id)]; if (last != null && d.clock.vt - last < CAPS.pairH * H) return { ok: false, reason: "pair-cooldown", left: CAPS.pairH * H - (d.clock.vt - last) };
  return { ok: true };
}
const breed = {
  quote(aId, bId, matId) {
    if (!ENABLED) return { ok: false, reason: "off" }; const d = load(); tick();
    const a = findBird(d, aId), b = findBird(d, bId), c = breedCheck(d, a, b);
    if (!a || !b || a.id === b.id) return c;
    const mat = krypMaterialDef(matId);
    const fee = BREED_FEE_C[Math.max(a.dna.r, b.dna.r)], odds = childOdds(a.dna.r, b.dna.r);
    const genes = ["c1", "c2", "pat", "wing", "scarf"].map(g => ({ gene: g, sv: GENE_SV[g], en: GENE_EN[g], name: geneName(g), a: a.dna[g], b: b.dna[g], odds: geneOddsFor(g, mat) }));
    const material = mat ? { id: mat.id, sv: mat.sv, en: mat.en, tier: mat.tier, cost: mat.cost, stock: mat.stock, gene: mat.gene, target: mat.target, enough: mat.stock >= mat.cost } : null;
    return Object.assign({}, c, { fee, odds, genes, material, durH: breedDurH(a, b), restH: CAPS.restH });
  },
  start(aId, bId, matId) {
    return mutate(d => {
      const a = findBird(d, aId), b = findBird(d, bId), c = breedCheck(d, a, b); if (!c.ok) return c;
      const mat = matId ? krypMaterialDef(matId) : null;
      if (matId && !mat) return { ok: false, reason: "material" };
      if (mat && mat.stock < mat.cost) return { ok: false, reason: "material", stock: mat.stock };
      const fee = BREED_FEE_C[Math.max(a.dna.r, b.dna.r)], pk = pairKey(a.id, b.id);
      const bid = "br_" + hash32(d.salt + "|" + pk + "|" + (d.stats.bred | 0) + "|" + d.clock.vt).toString(36) + (d.stats.bred | 0);
      if (!window.SaveV2 || !SaveV2.spendCoins) return { ok: false, reason: "wallet" };
      const w = SaveV2.spendCoins(fee, "boet_breed:" + bid, "boet_breed");
      if (!w.ok) return { ok: false, reason: w.reason === "funds" ? "funds" : (w.duplicate ? "duplicate" : (w.reason || "wallet")), fee };
      if (mat) { const used = window.Creeps && Creeps.useMaterial ? Creeps.useMaterial(mat.id, mat.cost) : { ok: false }; if (!used.ok) return { ok: false, reason: "material" }; }
      const R = rng(d.salt + "|breed|" + bid), odds = childOdds(a.dna.r, b.dna.r), r = pickW(odds, R());
      const dna = { r }, how = {}; for (const g of ["c1", "c2", "pat", "wing", "scarf"]) { const x = inheritGene(g, a.dna, b.dna, r, R, mat); dna[g] = x.v; how[g] = x.how; }
      if (dna.c2 === dna.c1) dna.c2 = (dna.c1 === a.dna.c2 ? b.dna.c2 : a.dna.c2); if (!validDNA(dna)) dna.c2 = allowed(COLORS, r).find(x => x.id !== dna.c1).id;
      const egg = { id: "e_" + hash32(bid).toString(36) + "_" + hash32(d.salt + bid).toString(36), type: EGGS[r].id, src: "breed", grant: bid, dna, fp: fingerprint(dna), how, gen: Math.max(a.gen | 0, b.gen | 0) + 1, parents: [a.id, b.id] };
      const dur = breedDurH(a, b) * H;
      if (mat) egg.kryp = { id: mat.id, n: mat.cost };
      d.breed = { id: bid, a: a.id, b: b.id, egg, start: d.clock.vt, end: d.clock.vt + dur, fee };
      a.rest = b.rest = d.breed.end + CAPS.restH * H; d.pairs[pk] = d.clock.vt;
      d.saleBank = Math.max(0, d.saleBank - fee); clampBank(d); d.stats.bred = (d.stats.bred | 0) + 1;
      return { ok: true, id: bid, end: d.breed.end, dur, fee };
    });
  },
  state() { if (!ENABLED) return null; const d = load(); tick(); const x = d.breed; return x ? { id: x.id, a: x.a, b: x.b, eggType: x.egg.type, start: x.start, end: x.end, left: Math.max(0, x.end - d.clock.vt), ready: d.clock.vt >= x.end } : null; },
  claim() {
    return mutate(d => {
      const x = d.breed; if (!x) return { ok: false, reason: "empty" };
      if (d.clock.vt < x.end) return { ok: false, reason: "not-ready", left: x.end - d.clock.vt };
      const gid = "breed:" + x.id; d.breed = null;
      if (d.granted[gid]) return { ok: false, reason: "duplicate" };
      d.granted[gid] = 1; x.egg.got = d.clock.vt;
      if (d.inv.length < CAPS.inventory) d.inv.push(x.egg); else d.waiting.push(x.egg);
      return { ok: true, egg: x.egg };
    });
  },
  childOdds
};

function displayCapOf(d) { const n = d.displayCap | 0; return (n === 40 || n === 60) ? n : CAPS.display; }
function displayNext(d) {
  const cap = displayCapOf(d);
  if (cap < 40) return { cap: 40, price: DISPLAY_PRICE[40] };
  if (cap < 60) return { cap: 60, price: DISPLAY_PRICE[60] };
  return null;
}
function decorView(d) {
  if (!d.decorOwned || typeof d.decorOwned !== "object") d.decorOwned = {};
  if (!Array.isArray(d.decorPlaced)) d.decorPlaced = [];
  return { places: CAPS.decorPlaces, placed: d.decorPlaced.slice(),
    items: DECOR.map(it => ({ id: it.id, sv: it.sv, en: it.en, name: lab(it), r: it.r, price: it.price, src: it.src,
      owned: !!d.decorOwned[it.id], placed: d.decorPlaced.includes(it.id) })) };
}
/* Same player-name filter as the profile stream (svordomar / PII). Free text is the bird name only. */
const BAD = ["fan", "javla", "jaevla", "helvete", "fitta", "kuk", "hora", "horunge", "knull", "bog", "neger", "nigg", "fuck", "shit", "bitch", "cunt", "dick",
  "cock", "pussy", "whore", "slut", "nazi", "hitler", "rape", "porn", "porr", "sex", "anal", "piss", "fag", "retard", "mongo", "cp", "kys", "satan", "idiot", "hore", "jävla"];
const BAD_EXACT = new Set(["fan", "bog", "cp", "kys", "sex", "anal", "kuk", "hora", "hore", "fag", "rape", "slut"]);
function normName(s) {
  return String(s).toLowerCase().replace(/[0@4]/g, m => ({ "0": "o", "@": "a", "4": "a" })[m]).replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
    .replace(/å/g, "a").replace(/[äæ]/g, "a").replace(/[öø]/g, "o").replace(/é/g, "e");
}
function validateName(raw) {
  const s = String(raw == null ? "" : raw).normalize("NFC").replace(/\s+/g, " ").trim();
  if (s.length < 3 || s.length > 16) return { ok: false, reason: "length" };
  if (!/^[A-Za-zÅÄÖåäöÉéÜüÆæØø0-9 _-]+$/.test(s)) return { ok: false, reason: "chars" };
  if ((s.match(/\d/g) || []).length >= 5) return { ok: false, reason: "pii" };
  if (/(https?|www|\.com|\.se|@)/i.test(s)) return { ok: false, reason: "pii" };
  const n = normName(s), squash = n.replace(/[^a-z]/g, ""), toks = n.split(/[^a-z]+/).filter(Boolean);
  for (const w of BAD) {
    const wn = normName(w).replace(/[^a-z]/g, "");
    if (BAD_EXACT.has(wn) ? toks.includes(wn) : squash.includes(wn)) return { ok: false, reason: "word" };
  }
  return { ok: true, name: s };
}


const api = {
  enabled: ENABLED, KEY, BACKUP, FLAG_KEY, CURRENT_V, RARITIES, RARITY_SV, RARITY_COL, EGGS, EGG_BY_ID, SELL_C, BREED_FEE_C, CAPS,
  COLORS, PATTERNS, WINGS, SCARVES, GENES, GENE_SV, GENE_ODDS, EARN_ONLY,
  hash32, rng, pickW, rollDNA, validDNA, fingerprint, paletteOf, dnaLines, birdName, birdLabel, eggOdds, oddsTable, makeEgg, nearestColor,
  lab, eggName, rarityName, geneName, uiLang, validateName, DECOR, RARITY_EN, GENE_EN,
  dayKey, weekKey, load, save, migrate, tick, resetSession,
  reset() { _doc = null; _readOnly = false; _lastPerf = null; },
  setNow(t) { _now = t == null ? null : +t; }, setPerf(p) { _perf = p; },
  isReadOnly: () => _readOnly, loadedHow: () => _how
};
Object.assign(api, { SOURCES, CHEST_SHARE, PASS_FREE_STEPS, EVENTS, sources, _grant: (src, gid, type) => (window.GAME_BUILD && GAME_BUILD.testHooks === true) ? mutate(d => grant(d, src, gid, type)) : { ok: false, reason: "test-only" } });
Object.assign(api, { boet, findBird: id => ENABLED ? findBird(load(), id) : null });
Object.assign(api, { look });
Object.assign(api, { sell });
Object.assign(api, { breed });

const decor = {
  catalog: () => DECOR,
  state() { if (!ENABLED) return null; const d = load(); tick(); return decorView(d); },
  unlockGrant(id) {
    return mutate(d => {
      const it = DECOR_BY_ID[id]; if (!it || (it.src !== "prestige" && it.src !== "supporter")) return { ok: false, reason: "missing" };
      if (!d.decorOwned || typeof d.decorOwned !== "object") d.decorOwned = {};
      if (d.decorOwned[id]) return { ok: true, already: true };
      d.decorOwned[id] = 1;
      return { ok: true, id };
    });
  },
  unlock(id) {
    return mutate(d => {
      const it = DECOR_BY_ID[id]; if (!it) return { ok: false, reason: "missing" };
      if (d.decorOwned[id]) return { ok: true, already: true, paid: 0 };
      if (it.src !== "shop" || !(it.price > 0)) return { ok: false, reason: "not-earned" };
      const w = spendBoetCoins(d, it.price, "boet_decor:" + id, "boet_decor");
      if (!w.ok && !w.duplicate) return w;
      d.decorOwned[id] = 1;
      return { ok: true, id, paid: w.ok ? w.paid : 0, fee: it.price, replay: !!w.duplicate };
    });
  },
  place(id) {
    return mutate(d => {
      if (!DECOR_BY_ID[id]) return { ok: false, reason: "missing" };
      if (!d.decorOwned[id]) return { ok: false, reason: "not-owned" };
      if (d.decorPlaced.includes(id)) return { ok: true, already: true, placed: d.decorPlaced.slice() };
      if (d.decorPlaced.length >= CAPS.decorPlaces) return { ok: false, reason: "placed-full" };
      d.decorPlaced.push(id); return { ok: true, placed: d.decorPlaced.slice() };
    });
  },
  remove(id) {
    return mutate(d => {
      const i = d.decorPlaced.indexOf(id); if (i < 0) return { ok: false, reason: "empty" };
      d.decorPlaced.splice(i, 1); return { ok: true, placed: d.decorPlaced.slice() };
    });
  }
};
/* Synk av intjänad bo-dekor när Boet startar: prestige-/supporterbelöningar som gavs medan Boet var av
   (DWEggs.decor fanns inte då) sparades bara i monet-läget. Läser bara pfb_monet_v1; skriver aldrig dit.
   Idempotent: redan ägd dekor rörs inte. Ger aldrig butiksdekor (bara src prestige/supporter). */
function syncEarnedDecor() {
  if (!ENABLED || _readOnly) return { ok: false, granted: [] };
  const ids = [];
  try {
    const raw = st.get("pfb_monet_v1");
    const m = raw ? JSON.parse(raw) : null;
    const ub = m && m.atelierPrestige && Array.isArray(m.atelierPrestige.unlockedBoet) ? m.atelierPrestige.unlockedBoet : [];
    for (const id of ub) if (typeof id === "string") ids.push(id);
    if (m && m.entitlements && typeof m.entitlements === "object" && m.entitlements.pack_supporter) ids.push("boet_grundartrofe");
  } catch (e) { return { ok: false, granted: [] }; }
  const want = ids.filter(id => { const it = DECOR_BY_ID[id]; return it && (it.src === "prestige" || it.src === "supporter"); });
  if (!want.length) return { ok: true, granted: [] };
  const d = load();
  if (_readOnly) return { ok: false, granted: [] };
  if (!d.decorOwned || typeof d.decorOwned !== "object") d.decorOwned = {};
  const granted = [];
  for (const id of want) if (!d.decorOwned[id]) { d.decorOwned[id] = 1; granted.push(id); }
  if (granted.length) save();
  return { ok: true, granted };
}
try { syncEarnedDecor(); } catch (e) {}
Object.assign(api, { decor, validateName, birdLabel, lab, eggName, rarityName, geneName, uiLang, DECOR, DECOR_BY_ID, RARITY_EN, GENE_EN, DISPLAY_PRICE, DECOR_PRICE });

window.DWEggs = ENABLED ? api : Object.freeze({ enabled: false, KEY, onRunEnd() { return { ok: false, reason: "off" }; } });
})();
