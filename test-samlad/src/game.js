/* ============================================================
   DIPWING — src/game.js
   Nivå 1 (Sommaräng) fullt spelbar + skalbar grund för 21+ nivåer.

   Arkitektur:
   - LOGIK: state machine MENU/READY/PLAYING/DYING/GAMEOVER/CLEAR/PAUSED
   - NIVÅER: levelConfig(n) — hastighet, gap, spacing, mål, rörliga hinder
   - VÄRLDAR: WORLDS{} — palett + dekoration + ambient per miljö
   - FYSIK: delta-tid, responsiv flap, rättvis (förlåtande) kollision
   ============================================================ */
(function () {
"use strict";

/* ---------- helpers ---------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function rand(a, b) { return a + Math.random() * (b - a); }

/* ---------- tuning (från main.pjs, med fallback) ----------
   B-10: gravitation/flax/maxfall + fast steg, ackumulator, kollision och fysikhash bor i den GEMENSAMMA
   simmodulen src/sim-core.js (window.DipwingSim) som både 2D-renderaren och 3D-adaptern använder.
   readTuning() är flyttad ordagrant dit (samma fallback-regler, Gate C: 0 är giltigt). */
const SIMC = window.DipwingSim;
const TUNE = SIMC.readTuning();

/* ============================================================
   NIVÅSYSTEM — varje nivå har egna inställningar.
   L1–3: lugn bas. 4–5: smalare + snabbare. 6–10: varierat
   avstånd + ramp. 11–20: rörliga hinder. 21+: puls + vindkänsla.
   ============================================================ */
/* A5: sekunder mellan hinder vid basfart. L1 = TUNE.spacing/TUNE.speed (350/155 ≈ 2,26 s).
   L2 2,15 s → L20 1,16 s (−0,055 s/nivå) → L40 1,00 s (−0,008 s/nivå), golv 1,0 s.
   Minsta fönster vid maxfart garanteras separat av Director (MIN_REACT / MIN_REACT_TIMING). */
function spacingSeconds(level) {
  if (level <= 20) return 2.15 - 0.055 * (level - 2);
  return Math.max(1.0, 1.16 - 0.008 * (level - 20));
}
/* Round 3 idea 4 – LATE_CURVE (L21–40 rhythm), flag default ON: ?late=0 or localStorage pfb_late_curve="0"
   restores the v0.7 curve exactly (same numbers ⇒ same RNG calls ⇒ same fingerprint). Never touches L1–20,
   endless or the daily course. No tighter gaps, no faster speed – only rhythm:
   - breath levels L21 (entry to magic), L25, L30, L35: +0.14 s between gates, gap +12 px, twin chance 0.05,
     timing families ×0.6, drifting-pipe amplitude ×0.7
   - build levels: spacing stops tightening after L28; twin chance capped at 0.15
   - every 6th gate (after the 6th) is a "breath gate": classic, gap +18 px, never a twin
   cfg.pulse stays unused (activating it needs its own warning cue – audio package not approved). */
function flagOn(q, lsKey) {
  try { const v = new URLSearchParams(location.search).get(q); if (v === "0") return false; if (v === "1") return true;
    return !(window.SafeStorage && SafeStorage.get(lsKey) === "0"); } catch (e) { return true; }
}
const LATE_ON = flagOn("late", "pfb_late_curve");
/* v0.9 proposal (OFF by default – it would change the approved idea-4 contract "spacing frozen after L28, twins ≤ 15 %"):
   ?late40=1 or localStorage pfb_late40="1" turns on a gentle L31–40 ramp. Sweep (20 seeds, L30–40): D12 92.0 → 91.5 %,
   0 impossible either way (tests/results/late40-sweep.json). Awaiting Martin's decision. */
let ACTIVE_LEVEL_TIER = 1;
function setLevelTier(tier) { ACTIVE_LEVEL_TIER = clamp(Math.floor(Number(tier) || 1), 1, 3); return ACTIVE_LEVEL_TIER; }
function tierBadgeHTML(tier, locked, compact) {
  const t = clamp(Math.floor(Number(tier) || 1), 1, 3);
  const labels = { 1: "Normal", 2: "Svår", 3: "Svårast" };
  let word = labels[t], lockWord = "låst";
  try { if (window.I18N) { word = I18N.t("tier_name_" + t); lockWord = I18N.t("tier_locked_suffix"); } } catch (e) {}
  if (locked) return '<span class="dw-tier-badge tier-locked" data-tier="' + t + '" aria-label="' + word + ' — ' + lockWord + '"><span class="dw-tier-lock" aria-hidden="true">🔒</span><span class="dw-tier-word">' + word + '</span></span>';
  const symbol = t === 1 ? '<span class="dw-tier-star">★</span>' : t === 2 ? '<span class="dw-tier-double">★★</span>' :
    '<span class="dw-tier-skullstar"><span class="dw-tier-star">★</span><svg class="dw-tier-skull" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2a5.6 5.6 0 0 0-3.8 9.7v2.2h7.6v-2.2A5.6 5.6 0 0 0 8 1.2Z" fill="currentColor"/><path d="M5.3 13.1h5.4v1.7H5.3z" fill="currentColor"/><circle cx="6.2" cy="7" r="1.05" fill="#fff"/><circle cx="9.8" cy="7" r="1.05" fill="#fff"/><path d="m8 8.2-.8 1.2h1.6z" fill="#fff"/></svg></span>';
  return '<span class="dw-tier-badge tier-' + t + (compact ? ' compact' : '') + '" data-tier="' + t + '" aria-label="' + word + '">' + symbol + '<span class="dw-tier-word">' + word + '</span></span>';
}
const LATE40_ON = (function () { try { const v = new URLSearchParams(location.search).get("late40"); if (v === "1") return true; if (v === "0") return false;
  return !!(window.SafeStorage && SafeStorage.get("pfb_late40") === "1"); } catch (e) { return false; } })();
const LATE_BREATH = { 21: 1, 25: 1, 30: 1, 35: 1 };
function lateRole(level) { return level < 21 ? null : LATE_BREATH[level] ? "breath" : "build"; }
function levelConfig(level, opts) {
  level = Math.max(1, Math.floor(Number(level) || 1));
  // Campaign levels are fully data-authored and fixed-seed. Endless keeps its legacy curve.
  if (!(opts && opts.endless) && window.DipwingLevelData && window.DipwingLevelData.byId[level]) {
    const ref = window.DipwingLevelData.byId[level];
    const world = window.DipwingLevelData.worlds.find(w => level >= w.start && level <= w.end);
    const tier = clamp(Math.floor(Number((opts && opts.tier) || ACTIVE_LEVEL_TIER) || 1), 1, 3);
    const t = ref.tiers[tier - 1];
    return Object.assign({}, t, { level, localLevel: ref.level, tier, world: world.id,
      worldStart: world.start, worldEnd: world.end, seed: t.seed >>> 0,
      familyPlan: t.familyPlan.slice(), obstacleCount: t.obstacleCount, creep: t.creep });
  }
  const c = levelConfigBase(level);
  if (!LATE_ON || (opts && opts.endless) || c.level < 21) return c;
  const L = c.level, role = lateRole(L);
  c.role = role;
  c.breathEvery = 6; // Director: every 6th gate a wider classic
  c.spacing = Math.round(c.speed * (spacingSeconds(Math.min(L, 28)) + (role === "breath" ? 0.14 : 0)));
  if (role === "breath") {
    c.gap += 12; c.twinCh = 0.05; c.timingW = 0.6; c.driftMul = 0.7;
  } else {
    c.twinCh = Math.min(c.twinCh, 0.15);
    // L31–40 build levels are identical under the approved freeze (speed/gap at cap, spacing frozen at L28).
    // Optional ramp (flag late40, default off): −0.005 s spacing and +0.006 twin chance per level after L30
    // (L40: 1.014 s ≥ v0.7's 1.000 s; twin 0.20 = the v0.7 cap). No tighter gap, no faster speed.
    if (L > 30 && LATE40_ON) {
      c.spacing = Math.round(c.speed * (spacingSeconds(28) - 0.005 * (L - 30)));
      c.twinCh = Math.min(0.20, 0.15 + 0.006 * (L - 30));
    }
  }
  // B-20: independent v2final proposal flag. OFF by default; never aliases LATE_CURVE.
  if (window.DipwingFlags && window.DipwingFlags.v2final && window.DipwingV2FinalData && c.level >= 11 && c.level <= 40) {
    const v2 = window.DipwingV2FinalData.levels[String(c.level)];
    if (v2) {
      if (Number.isFinite(v2.gap)) c.gap = v2.gap;
      if (Number.isFinite(v2.ramp)) c.ramp = v2.ramp;
      if (Number.isFinite(v2.breathEvery)) c.breathEvery = v2.breathEvery;
      if (Number.isFinite(v2.diveMax)) c.diveMax = v2.diveMax;
      if (Number.isFinite(v2.driftMul)) c.driftMul = v2.driftMul;
      c.v2final = true;
    }
  }
  return c;
}
function levelConfigBase(level) {
  level = Math.max(1, Math.floor(level));
  if (level === 1) {
    return { level, speed: TUNE.speed, gap: TUNE.gap, spacing: TUNE.spacing,
      target: TUNE.target, maxJump: 165, oscAmp: 0, oscSpeed: 0, pulse: 0,
      ramp: 0, spacingVar: 0, twinCh: 0, world: worldForLevel(1) };
  }
  const post = Math.max(0, level - 21); // Gate D: mjuk fortsättning efter 21 (ingen platå)
  const speed = Math.min(380, 158 + level * 7 + (level > 10 ? (level - 10) * 5 : 0) + post * 3);
  const gap = Math.max(105, 208 - (level - 1) * 5 - post * 1.5);
  // A5 (P1-1): avståndet definieras som TID mellan hinder vid nivåns basfart (sekunder) och
  // gäller nu på riktigt (tidigare spawnade spelet först vid maxSpacing ⇒ 2–3 s glest överallt).
  const spacing = Math.round(speed * spacingSeconds(level));
  const target = Math.min(30, 10 + Math.floor((level - 1) * 1.5));
  const maxJump = Math.min(330, 175 + level * 6 + post * 2);
  const oscAmp = level >= 11 ? Math.min(110, 30 + (level - 11) * 9) : 0;
  const oscSpeed = level >= 11 ? 1.1 + Math.min(1.6, (level - 11) * 0.12) : 0;
  const pulse = level >= 21 ? Math.min(26, 10 + (level - 21) * 2) : 0;
  const ramp = level >= 6 ? 0.15 : 0;                       // fartökning inom nivån
  const spacingVar = level >= 6 ? Math.min(90, 20 + (level - 6) * 6) : 0; // varierat avstånd
  // A7 (P1-4): tvillingchansen används nu på alla nivåer ≥2 (förut död kod efter L10) och växer
  // efter L21 (0,10 → 0,195 vid L40, tak 0,20) så L23–40 inte blir en platå.
  const twinCh = (level >= 2 && level <= 10) ? 0.22 : (level >= 21 ? Math.min(0.20, 0.10 + (level - 21) * 0.005) : 0.08);
  return { level, speed, gap, spacing, target, maxJump, oscAmp, oscSpeed, pulse, ramp, spacingVar, twinCh, world: worldForLevel(level) };
}

function worldForLevel(level) {
  if (level <= 40) return "meadow";
  if (level <= 80) return "tropic";
  if (level <= 120) return "sunset";
  if (level <= 160) return "winter";
  return "magic";
}

/* Världsinfo — namn/taggar via I18N (sv identiska med tidigare strängar).
   Getters: all befintlig kod (wi.name/wi.tag) blir lokaliserad utan ändring. */
const WORLD_INFO = {
  meadow: { get name() { return I18N.worldName("meadow"); }, icon: "🌿", get tag() { return I18N.worldTag("meadow"); } },
  tropic: { get name() { return I18N.worldName("tropic"); }, icon: "🌺", get tag() { return I18N.worldTag("tropic"); } },
  sunset: { get name() { return I18N.worldName("sunset"); }, icon: "🌅", get tag() { return I18N.worldTag("sunset"); } },
  winter: { get name() { return I18N.worldName("winter"); }, icon: "❄️", get tag() { return I18N.worldTag("winter"); } },
  magic:  { get name() { return I18N.worldName("magic"); }, icon: "✨", get tag() { return I18N.worldTag("magic"); } }
};

/* ============================================================
   PROGRESSION — äventyrsresa över världar (enbart UI/sparande).
   Sanningen förblir worldForLevel() ovan: WORLD_ORDER är en VY
   över den (start/slut per värld), ingen konkurrerande regel.
   Rör ALDRIG fysik/RNG/hinder/svårighet.
   Framtidskrokar (EJ implementerat): SPECIAL_WORLDS (daily,
   bonus, secret, tidsbegränsade) + world-specifika belöningar
   kan läggas till här utan att röra kärnlogiken.
   ============================================================ */
const WORLD_ORDER = [
  { id: "meadow", start: 1, end: 40 },
  { id: "tropic", start: 41, end: 80 },
  { id: "sunset", start: 81, end: 120 },
  { id: "winter", start: 121, end: 160 },
  { id: "magic",  start: 161, end: 200 }
];
// const SPECIAL_WORLDS = []; // framtid: {id, type:'daily'|'bonus'|'secret', ...} (ej implementerat)
const Progress = {
  order: WORLD_ORDER,
  worldDefForLevel(level) {
    for (const d of WORLD_ORDER) if (level >= d.start && level <= d.end) return d;
    return WORLD_ORDER[WORLD_ORDER.length - 1];
  },
  worldIndexForId(id) { return WORLD_ORDER.findIndex(d => d.id === id); },
  isWorldFinal(level) {
    const d = this.worldDefForLevel(level);
    return Number.isFinite(d.end) && level === d.end;
  },
  nextWorldAfter(level) {
    const i = this.worldIndexForId(this.worldDefForLevel(level).id);
    return WORLD_ORDER[i + 1] || null;
  },
  // 'done' | 'current' (+isNew vid färsk upplåsning) | 'next' | 'locked' (endless magic blir aldrig done)
  worldStatus(def, mode) {
    const un = store.unlocked;
    if (Number.isFinite(def.end) && un > def.end) return { key: "done" };
    if (un >= def.start) return { key: "current", isNew: un === def.start && def.start > 1 };
    const prevIdx = this.worldIndexForId(def.id) - 1;
    const prev = WORLD_ORDER[prevIdx];
    const isNext = prev && Number.isFinite(prev.end) && un > prev.end && un < def.start;
    void mode;
    return { key: isNext ? "next" : "locked" };
  },
  worldProgress(def, mode) {
    let done = 0;
    for (let l = def.start; l <= def.end; l++) {
      if (store.isCleared(mode, l) || store.bestFor(mode, l) >= levelConfig(l).target) done++;
    }
    return { done, total: def.end - def.start + 1, endless: false };
  },
  levelState(level, mode) {
    if (level > store.unlocked) return "locked";
    if (store.isCleared(mode, level) || store.bestFor(mode, level) >= levelConfig(level).target) return "done";
    return "open";
  },
  /* Världens sista nivå är den enda kampanjmilstolpen i denna struktur. */
  isMilestone(level) { return false; }
};
function worldArtStyle(worldKey) {
  try {
    const sky = WORLDS[worldKey].sky;
    return "background:linear-gradient(180deg," + sky.join(",") + ");";
  } catch (e) { return "background:linear-gradient(180deg,#5fb4ef,#e8f9e8);"; }
}
function validateProgressMapping() {
  // varnar (kraschar aldrig) om WORLD_ORDER glider isär från worldForLevel
  for (const d of WORLD_ORDER) {
    if (worldForLevel(d.start) !== d.id) console.warn("[progress] start mismatch", d.id, d.start);
    if (Number.isFinite(d.end) && worldForLevel(d.end) !== d.id) console.warn("[progress] end mismatch", d.id, d.end);
  }
}

/* Världspaletter — allt som ritas läser härifrån (skalbart per nivå) */
const WORLDS = {
  meadow: {
    sky: ["#5fb4ef", "#a5ddf9", "#e8f9e8", "#fef9e2"],
    sun: { x: 0.78, y: 0.18, r: 42, core: "#fffbe8", glow: "rgba(255,244,180,0.55)" },
    farMount: "#a9c3e2", nearMount: "#7fa3cf", mountSnow: null,
    hillBack: "#8fd45e", hillFront: "#5da93c", hillShade: "#4a8f31",
    tree: "round", ground: "#7ed957", groundDark: "#5cab3e", dirt: "#d9a066", dirtDark: "#b57e48",
    cloud: "#ffffff", cloudShade: "#dceefb",
    pipe: ["#3f9e4d", "#6fce7e", "#b8f0c0"], pipeEdge: "#2b6b35", capLight: "rgba(255,255,255,0.35)",
    ambient: "pollen", night: 0
  },
  tropic: {
    sky: ["#2fb9e6", "#7fe7d2", "#d8f7c9", "#fff6c9"],
    sun: { x: 0.22, y: 0.16, r: 46, core: "#ffffff", glow: "rgba(255,255,220,0.6)" },
    farMount: "#7cc4b2", nearMount: "#4da88f", mountSnow: null,
    hillBack: "#4fd18a", hillFront: "#2fa36b", hillShade: "#25855a",
    tree: "palm", ground: "#f2df9e", groundDark: "#dcc176", dirt: "#e8b96f", dirtDark: "#c08a45",
    cloud: "#ffffff", cloudShade: "#d8f4ec",
    pipe: ["#2f9e8f", "#54d1b8", "#b5f2e2"], pipeEdge: "#1f6b60", capLight: "rgba(255,255,255,0.4)",
    ambient: "petals", night: 0
  },
  sunset: {
    sky: ["#3b2d5e", "#8a3f6e", "#e86a5a", "#ff9a5a", "#ffd97a"],
    sun: { x: 0.5, y: 0.52, r: 58, core: "#ffe9a8", glow: "rgba(255,150,60,0.55)" },
    farMount: "#5c4470", nearMount: "#46325c", mountSnow: null,
    hillBack: "#6b4a68", hillFront: "#4a3350", hillShade: "#3a2740",
    tree: "silhouette", ground: "#6b4a3a", groundDark: "#4f3428", dirt: "#7a5642", dirtDark: "#54382a",
    cloud: "#ffc9a8", cloudShade: "#b06a8a",
    pipe: ["#8a4a8a", "#c47fc4", "#f2c4f2"], pipeEdge: "#5e2f5e", capLight: "rgba(255,220,170,0.5)",
    ambient: "fireflies", night: 0.25
  },
  winter: {
    sky: ["#8fb4dd", "#c4d9ef", "#eaf3fb", "#ffffff"],
    sun: { x: 0.76, y: 0.16, r: 38, core: "#ffffff", glow: "rgba(220,235,255,0.6)" },
    farMount: "#b9cde6", nearMount: "#93aecb", mountSnow: "#ffffff",
    hillBack: "#dfeaf5", hillFront: "#c2d6ea", hillShade: "#a9c2da",
    tree: "pine", ground: "#f4f8fc", groundDark: "#d4e3f2", dirt: "#b9c9dc", dirtDark: "#93a9c2",
    cloud: "#ffffff", cloudShade: "#d8e6f5",
    pipe: ["#4a90c4", "#7cc0ee", "#cfeaff"], pipeEdge: "#2f6085", capLight: "rgba(255,255,255,0.55)",
    ambient: "snow", night: 0
  },
  magic: {
    sky: ["#12082e", "#3a1a63", "#7a2f8f", "#c44f9e"],
    sun: { x: 0.5, y: 0.2, r: 40, core: "#e8fbff", glow: "rgba(125,249,255,0.4)" }, // måne
    farMount: "#3a2560", nearMount: "#2a1a4a", mountSnow: "#9df2ff",
    hillBack: "#4a3a8a", hillFront: "#352a6b", hillShade: "#241c4e",
    tree: "crystal", ground: "#5a4ab0", groundDark: "#423488", dirt: "#3a2c72", dirtDark: "#2a2056",
    cloud: "#8a7fd0", cloudShade: "#4a3f8a",
    pipe: ["#7a3fb0", "#b47fe8", "#ecd4ff"], pipeEdge: "#4e2472", capLight: "rgba(180,255,255,0.5)",
    ambient: "sparkle", night: 0.55
  }
};

/* ============================================================
   TESTVERSION: allt upplåst (Martin t226u) — ENDAST ett minnesöverlägg.
   På: staging-bygget för /3d-core/ (GAME_BUILD.testUnlockAll === true; ?unlockall=0 stänger av), eller ?unlockall=1 i
   test-/3d-bygget. Av: alla andra byggen (2D-root, /3d/, produktion).
   Regler: överlägget ÄNDRAR BARA LÄSNINGAR (världar, nivåer, ★★/★★★, Hardcore, fåglar, spår/effekter visas som upplåsta).
   Det skriver aldrig upplåsningar, köp eller valutor till sparfilen. Utrustade fåglar/kosmetika som spelaren inte riktigt
   äger sparas bara i sessionStorage ("dw_testunlock_eq"), aldrig i spelets sparfil. Riktig progression (★-klarningar,
   nästa nivå) skrivs bara när den hade skrivits utan överlägget, så sparfilen är giltig när flaggan stängs av.
   ============================================================ */
const TEST_UNLOCK = (function () {
  try {
    const q = new URLSearchParams(location.search).get("unlockall");
    const b = window.GAME_BUILD || {};
    if (b.testUnlockAll === true) return q !== "0";
    if (b.testHooks === true || b.channel === "3d") return q === "1";
  } catch (e) {}
  return false;
})();
window.DW_TEST_UNLOCK = TEST_UNLOCK;
const TestUnlock = {
  on: TEST_UNLOCK,
  KEY: "dw_testunlock_eq",
  _eq: null,
  eq() {
    if (this._eq) return this._eq;
    let v = null; try { v = JSON.parse(sessionStorage.getItem(this.KEY) || "null"); } catch (e) {}
    this._eq = v && typeof v === "object" ? { bird: v.bird || null, cos: v.cos && typeof v.cos === "object" ? v.cos : {} } : { bird: null, cos: {} };
    return this._eq;
  },
  saveEq() { try { sessionStorage.setItem(this.KEY, JSON.stringify(this._eq)); } catch (e) {} },
  setBird(id) { this.eq().bird = id; this.saveEq(); },
  setCos(slot, id) { const e = this.eq(); if (id == null) delete e.cos[slot]; else e.cos[slot] = id; this.saveEq(); }
};
/* Läshjälpare: verklig sparfil + testöverlägg (överlägget vinner bara när TEST_UNLOCK är på). */
function tuEquippedBird() { if (TEST_UNLOCK && TestUnlock.eq().bird) return TestUnlock.eq().bird; try { return SaveV2.equippedBird(); } catch (e) { return "tornis"; } }
function tuCosmetics() {
  let c = { owned: {}, equipped: {} };
  try { c = SaveV2.cosmetics() || c; } catch (e) {}
  if (!TEST_UNLOCK) return c;
  const owned = {};
  try { for (const slot of ["scarf", "trail", "hat", "effect", "theme"]) owned[slot] = Econ.cosmeticDefs(slot).map(d => d.id); } catch (e) {}
  return { owned: Object.assign({}, c.owned, owned), equipped: Object.assign({}, c.equipped, TestUnlock.eq().cos) };
}
function tuOwnedBirds() { try { return TEST_UNLOCK ? Econ.birdDefs().map(d => d.id) : SaveV2.ownedBirds(); } catch (e) { return []; } }
function tuIsOwned(kind, slot, id) {
  if (TEST_UNLOCK) return true;
  try { return kind === "bird" ? SaveV2.isOwned(id) : SaveV2.isCosOwned(slot, id); } catch (e) { return false; }
}

/* Sandbox run: the test overlay opened something the REAL save has not unlocked (level, tier or Hardcore).
   Such runs are playable but write nothing real: no Coins, missions, first-clear, records, medals, clears or tiers. */
function tuSandboxRun() {
  if (!TEST_UNLOCK || typeof S === "undefined") return false;
  try {
    if (S.runMode === "hardcore") return !(window.DipwingStars && DipwingStars.isCleared(S.hcWorld, 40, 1));
    if (S.runMode !== "adventure" && S.runMode !== "scout") return false;
    const real = store.realUnlocked, tier = S.currentTier || ACTIVE_LEVEL_TIER || 1;
    if (S.level > real) return true;
    const def = Progress.worldDefForLevel(S.level);
    return !(window.DipwingStars && DipwingStars.realCanSelect(def.id, S.level - def.start + 1, tier));
  } catch (e) { return true; }
}
/* ---------- lagring (A3: all åtkomst via SafeStorage — kastar aldrig) ---------- */
const store = {
  get unlocked() { return TEST_UNLOCK ? 201 : this.realUnlocked; }, // testversion: läsöverlägg, skrivs aldrig
  get realUnlocked() { return Number(SafeStorage.get("pfb_unlocked_v1") || 1) || 1; },
  set unlocked(v) { SafeStorage.set("pfb_unlocked_v1", String(v)); if (window.SaveV2) SaveV2.mirror(); },
  best(level) { try { const o = JSON.parse(SafeStorage.get("pfb_best_v1") || "{}"); return o[level] || 0; } catch (e) { return 0; } },
  setBest(level, s) {
    if (typeof S !== "undefined" && S.simMode) return false; // tester skriver aldrig till lagring
    try {
      const o = JSON.parse(SafeStorage.get("pfb_best_v1") || "{}");
      if (s > (o[level] || 0)) { o[level] = s; SafeStorage.set("pfb_best_v1", JSON.stringify(o)); if (window.SaveV2) SaveV2.mirror(); return true; }
    } catch (e) {}
    return false;
  },
  skyBest(level) { try { const o = JSON.parse(SafeStorage.get("pfb_best_sky_v1") || "{}"); return o[level] || 0; } catch (e) { return 0; } },
  skySetBest(level, s) {
    if (S.simMode) return false; // tester skriver aldrig till lagring
    try {
      const o = JSON.parse(SafeStorage.get("pfb_best_sky_v1") || "{}");
      if (s > (o[level] || 0)) { o[level] = s; SafeStorage.set("pfb_best_sky_v1", JSON.stringify(o)); if (window.SaveV2) SaveV2.mirror(); return true; }
    } catch (e) {}
    return false;
  },
  bestFor(mode, level) { return mode === "sky" ? this.skyBest(level) : this.best(level); },
  setBestFor(mode, level, s) { return mode === "sky" ? this.skySetBest(level, s) : this.setBest(level, s); },
  /* --- Gate D: endless-rekord + medaljer (SaveV2 är sanning, v1 är spegel) --- */
  endlessBest(mode) { try { return window.SaveV2 ? SaveV2.getEndlessBest(mode) : 0; } catch (e) { return 0; } },
  setEndlessBest(mode, s) {
    if (typeof S !== "undefined" && S.simMode) return false;
    try { return window.SaveV2 ? SaveV2.setEndlessBest(mode, s) : false; } catch (e) { return false; }
  },
  medal(mode, level) { try { return window.SaveV2 ? SaveV2.getMedal(mode, level) : 0; } catch (e) { return 0; } },
  setMedal(mode, level, stars) {
    if (typeof S !== "undefined" && S.simMode) return 0;
    try {
      if (!window.SaveV2) return 0;
      const before = SaveV2.getCoins();
      const result = SaveV2.setMedal(mode, level, stars);
      const paid = Math.max(0, Math.round((SaveV2.getCoins() - before) * 100) / 100);
      if (paid > 0 && typeof Econ !== "undefined") Econ.noteInstantCoins(paid);
      try { if (window.SPECIES && SPECIES.syncFeats) SPECIES.syncFeats(); } catch (e) {}
      return result;
    } catch (e) { return 0; }
  },
  /* --- progression: avklarade nivåer per läge (NYCKLAR TILLAGDA, gamla orörda) ---
     pfb_cleared_v1 (classic) / pfb_cleared_sky_v1 (sky): {level:1}.
     Unlock (pfb_unlocked_v1) förblir delad och enda sanningen för lås.
     Replay sänker aldrig unlock (levelClear höjer endast). */
  _clearedKey(mode) { return mode === "sky" ? "pfb_cleared_sky_v1" : "pfb_cleared_v1"; },
  _readCleared(mode) { try { return JSON.parse(SafeStorage.get(this._clearedKey(mode)) || "{}") || {}; } catch (e) { return {}; } },
  isCleared(mode, level) { try { return !!this._readCleared(mode)[level]; } catch (e) { return false; } },
  setCleared(mode, level) {
    if (typeof S !== "undefined" && S.simMode) return false; // tester skriver aldrig till lagring
    try {
      const k = this._clearedKey(mode), o = this._readCleared(mode);
      if (!o[level]) { o[level] = 1; SafeStorage.set(k, JSON.stringify(o)); if (window.SaveV2) SaveV2.mirror(); return true; }
    } catch (e) {}
    return false;
  },
  /* One-time migration from the old 3/2/5/10/endless layout into the five 40-level acts.
     Legacy clears grant only the normal difficulty tier. Old keys are retained untouched. */
  migrateProgress() {
    const marker = "pfb_stor_40level_migration_v1";
    const mapLegacyLevel = old => {
      const n = Math.max(1, Math.floor(Number(old) || 1));
      if (n <= 3) return n;
      if (n <= 5) return 41 + (n - 4);
      if (n <= 10) return 81 + (n - 6);
      if (n <= 20) return 121 + (n - 11);
      return Math.min(200, 161 + (n - 21));
    };
    const mapLegacyUnlock = old => {
      const n = Math.max(1, Math.floor(Number(old) || 1));
      if (n <= 3) return n;
      if (n <= 5) return 41 + (n - 4);
      if (n <= 10) return 81 + (n - 6);
      if (n <= 20) return 121 + (n - 11);
      return Math.min(201, 161 + (n - 21));
    };
    try {
      let unlock = Number(SafeStorage.get("pfb_unlocked_v1") || 1) || 1;
      if (SafeStorage.get(marker) !== "done") {
        const oldUnlock = Math.max(1, Math.floor(unlock));
        const rawBest = SafeStorage.get("pfb_best_v1") || "{}";
        const rawBestSky = SafeStorage.get("pfb_best_sky_v1") || "{}";
        const rawClear = SafeStorage.get("pfb_cleared_v1") || "{}";
        const rawClearSky = SafeStorage.get("pfb_cleared_sky_v1") || "{}";
        const rawWorldStars = SafeStorage.get("pfb_world_stars_v1") || "{}";
        const bestClassic = JSON.parse(rawBest) || {};
        const bestSky = JSON.parse(rawBestSky) || {};
        const clearClassic = JSON.parse(rawClear) || {};
        const clearSky = JSON.parse(rawClearSky) || {};
        const legacyWorldStars = JSON.parse(rawWorldStars) || {};
        // Keep a compact rollback snapshot before reusing the legacy numeric keys for the new ID mapping.
        SafeStorage.set("pfb_stor_legacy_backup_v1", JSON.stringify({ unlocked: oldUnlock, best: rawBest, bestSky: rawBestSky, cleared: rawClear, clearedSky: rawClearSky, worldStars: rawWorldStars }));
        const bestOut = {}, clearOut = {};
        const mergeBest = (src) => {
          for (const [k, val] of Object.entries(src)) {
            const oldId = Number(k); if (!Number.isFinite(oldId) || oldId < 1) continue;
            const id = mapLegacyLevel(oldId); bestOut[id] = Math.max(Number(bestOut[id]) || 0, Number(val) || 0);
          }
        };
        mergeBest(bestClassic); mergeBest(bestSky);
        const mergeClears = (src) => {
          for (const [k, val] of Object.entries(src)) {
            if (!val) continue;
            const oldId = Number(k); if (!Number.isFinite(oldId) || oldId < 1) continue;
            clearOut[mapLegacyLevel(oldId)] = 1;
          }
        };
        mergeClears(clearClassic); mergeClears(clearSky);
        // Every level below the old shared unlock had been cleared in that legacy progression.
        for (let oldId = 1; oldId < oldUnlock && oldId <= 200; oldId++) clearOut[mapLegacyLevel(oldId)] = 1;
        SafeStorage.set("pfb_best_v1", JSON.stringify(bestOut));
        SafeStorage.set("pfb_cleared_v1", JSON.stringify(clearOut));
        unlock = Math.max(unlock, mapLegacyUnlock(oldUnlock));
        SafeStorage.set("pfb_unlocked_v1", String(Math.min(201, unlock)));
        // Tier-1 migration only. No old world-star or medal record grants a harder tier.
        if (window.DipwingStars && DipwingStars.migrateLegacyLevelClear) {
          for (const id of Object.keys(clearOut)) {
            const n = Number(id);
            const worldId = n <= 40 ? "meadow" : n <= 80 ? "tropic" : n <= 120 ? "sunset" : n <= 160 ? "winter" : "magic";
            const start = n <= 40 ? 1 : n <= 80 ? 41 : n <= 120 ? 81 : n <= 160 ? 121 : 161;
            DipwingStars.migrateLegacyLevelClear(worldId, n - start + 1);
          }
          // Legacy world-star records are read as normal-tier clears only; old world tiers
          // must never unlock the new per-level ★★/★★★ difficulty tiers.
          if (DipwingStars.migrateLegacyWorldStars) DipwingStars.migrateLegacyWorldStars(legacyWorldStars);
        }
        SafeStorage.set(marker, "done");
      }
      unlock = Math.max(1, Math.min(201, Math.floor(Number(SafeStorage.get("pfb_unlocked_v1") || unlock) || 1)));
      SafeStorage.set("pfb_unlocked_v1", String(unlock));
      // Repair clear flags from valid new-format records without ever inventing tier 2/3.
      for (let lvl = 1; lvl < unlock; lvl++) {
        const cfg = levelConfig(lvl, { tier: 1 });
        if (!this.isCleared("classic", lvl) && (this.best(lvl) || 0) >= cfg.target) this.setCleared("classic", lvl);
      }
    } catch (e) { console.warn("[progress] migration retained original save; repair can retry", e); }
    if (window.SaveV2) SaveV2.mirror();
  },
  get muted() { return SafeStorage.get("pfb_muted_v1") === "1"; },
  set muted(v) { SafeStorage.set("pfb_muted_v1", v ? "1" : "0"); if (window.SaveV2) SaveV2.mirror(); }
};

/* ============================================================
   Phase 1A — EKONOMI (fjädrar, dagbelöning, fågelsamling).
   Regler (hårda):
   - Enda intjäningen: +perPipe per passerat hinder (exakt en gång per
     hinder — vid ob.passed-flanken i stepPlaying) samt +firstClear en
     gång per (läge, nivå) via bonus-ledgern i SaveV2.
   - ALDRIG i simMode: simuleringar/tester ger noll valuta och rör
     aldrig sparfilen.
   - Ekonomin läser bara spelet — fysik, hinder, svårighet, poäng och
     Classic/Sky-regler är orörda. Kosmetik påverkar aldrig gameplay.
   ============================================================ */
function econV2() { // idea 3 flag (default on): ?econ=0 or localStorage pfb_econ_v2="0" ⇒ v0.3 rules
  try { const q = new URLSearchParams(location.search).get("econ"); if (q === "0") return false; if (q === "1") return true;
    return SafeStorage.get("pfb_econ_v2") !== "0"; } catch (e) { return true; }
}
const ECON_V2 = econV2();
const ADS_MODE = (() => {
  try { const q = new URLSearchParams(location.search).get("ads");
    return window.GAME_BUILD && GAME_BUILD.testHooks === true && q === "stub" ? "stub" : "off";
  } catch (e) { return "off"; }
})();
window.ADS_MODE = ADS_MODE; // local simulation only; no SDK, fetch, XHR, external script or network
window.IAP_ENABLED = false;
window.SUPPORTER_ENABLED = false;
function econR() { try { return ECON_V2 ? window.ECON.rewards : window.ECON.legacy.rewards; } catch (e) { return { perPipe: 0, firstClear: 0, dayTiers: [] }; } }
const Econ = {
  V2: ECON_V2,
  runEarned: 0,  // Coins intjänade under pågående försök
  runPipes: 0, runId: null, runContinued: false, runContinueUsed: false,
  unflushed: 0, // Coins buffras och skrivs via den atomära wallet-ledgern
  unflushedObs: 0, _q: 0, _day: null, _dayBase: 0, _since: 0, _milePaid: null,
  _missionPass: 0, _missionCollect: 0, _missionClear: 0, _flushSeq: 0, _lastDailyReward: 0,
  get perPipe() { try { return Number(econR().perPipe) || 0; } catch (e) { return 0; } },
  get firstClear() { try { return Number(econR().firstClear) || 0; } catch (e) { return 0; } },
  get bal() { try { return (window.SaveV2 ? SaveV2.getCoins() : 0) + this.unflushed; } catch (e) { return this.unflushed; } },
  live() { return !(window.__DW_SIM === true || (typeof S !== "undefined" && S.simMode) || (typeof tuSandboxRun === "function" && tuSandboxRun())); },
  /* daily obstacle bonus: day + count at run start. Within ONE session the day only rolls over after
     real monotonic time reached the next UTC midnight (clock forward without reload gives nothing). */
  _sessT0: null, _sessDay: null, _sessMsToMidnight: 0,
  econDay() {
    if (!window.SaveV2) return { day: null, n: 0 };
    const now = new Date(), today = SaveV2.utcDateStr(now);
    if (this._sessT0 == null) {
      this._sessT0 = performance.now(); this._sessDay = today;
      const mid = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      this._sessMsToMidnight = mid - now.getTime();
    }
    let t = today;
    if (t !== this._sessDay && performance.now() - this._sessT0 < this._sessMsToMidnight) t = this._sessDay;
    return SaveV2.dayObstacles(t);
  },
  resetRun() {
    this.flush();
    try { if (window.SaveV2 && SaveV2.cancelContinue) SaveV2.cancelContinue(this.runId); } catch (e) {}
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && this.runId) SaveV2.finishRunWalletKeys(this.runId); } catch (e) {}
    this.unflushed = 0; this.unflushedObs = 0; this.runEarned = 0; this.runPipes = 0; this._since = 0; this._milePaid = {};
    this._missionPass = 0; this._missionCollect = 0; this._missionClear = 0; this._flushSeq = 0;
    this.runContinued = false; this.runContinueUsed = false;
    this.runId = (this.V2 && this.live() && window.SaveV2 && SaveV2.allocateRunId)
      ? (SaveV2.allocateRunId(S.runMode || "adventure", S.runSeed >>> 0) ||
        [S.runMode || "adventure", S.runSeed >>> 0, "fallback", Date.now(), Math.random().toString(36).slice(2, 8)].join(":"))
      : [S.runMode || "adventure", S.runSeed >>> 0, "sim", S.attempt | 0].join(":");
    S.runContinued = false; S.continueUsed = false;
    if (window.PlacedCoins) PlacedCoins.reset();
    if (this.V2 && this.live()) { try { const e = this.econDay(); this._day = e.day; this._dayBase = e.n | 0; } catch (e) { this._day = null; this._dayBase = 0; } }
  },
  /* rate for the k-th obstacle of the day (0-based): 2 / 1 / one per four (quarter accumulator) */
  rateFor(k) {
    if (!this.V2) return this.perPipe;
    const tiers = econR().dayTiers || [];
    for (const [cap, r] of tiers) if (k < cap) {
      if (r >= 1) return r | 0;
      this._q += r; if (this._q >= 1 - 1e-9) { this._q -= 1; return 1; } return 0;
    }
    return 0;
  },
  /* +rate för ett passerat hinder. Buffras i minnet (Gate C) och skrivs
     till lagring i klump via flush() — aldrig en localStorage-skrivning per hinder. */
  awardPipe() {
    if (!this.live()) return 0;
    if (this._day == null && this.V2) { try { const e = this.econDay(); this._day = e.day; this._dayBase = e.n | 0; } catch (e) {} }
    let a = this.rateFor((this._dayBase | 0) + this._since);
    // endless milestones (per run, once each)
    try {
      if (this.V2 && S.runMode === "endless") {
        const ms = econR().endlessMilestones || {}, sc = S.score | 0;
        if (ms[sc] && !(this._milePaid || {})[sc]) { (this._milePaid = this._milePaid || {})[sc] = 1; a += ms[sc] | 0;
          if (window.Analytics) Analytics.emit("endless_milestone", { n: sc, amount: ms[sc] | 0 }); }
      }
    } catch (e) {}
    this.unflushed += a; this.unflushedObs++; this._since++; // ingen lagring här
    this.runEarned += a; this.runPipes++; this._missionPass++;
    if (a > 0) try {
      if (window.FeedbackFX) FeedbackFX.coins(a, S.bird.x - 10, S.bird.y - 28);
      else { S.popups.push({ x: S.bird.x + 44, y: S.bird.y - 34, t: 0, txt: "+" + a + " C", feather: false }); AudioFX.feather(); }
      Econ.refreshFeatherUI();
    } catch (e) {}
    return a;
  },
  /* Skriv buffrade fjädrar till lagring. Idempotent — anropas vid
     clear/krasch/paus/meny/flikbyte. Returnerar sparat belopp. */
  flush() {
    if (!this.live()) return 0;
    const obs = this.unflushedObs | 0;
    if (obs > 0 && this.V2 && this._day && window.SaveV2) {
      try { SaveV2.addDayObstacles(obs, this._day); this._dayBase += obs; this._since -= obs; this.unflushedObs = 0; } catch (e) {}
    }
    const n = this.unflushed;
    if (n > 0) {
      this._flushSeq++;
      const r = window.SaveV2 && SaveV2.earnCoins ? SaveV2.earnCoins(n, "run:" + this.runId + ":flush:" + this._flushSeq, "round-earn") : { ok: false };
      if (r && r.ok) this.unflushed = 0;
      else return 0;
      this.refreshFeatherUI();
    }
    if (this._missionPass || this._missionCollect || this._missionClear) {
      try {
        if (this._missionPass) { SaveV2.missionProgress("pass", this._missionPass); if (window.MONET && MONET.onPlayEvent) MONET.onPlayEvent("pass", this._missionPass); }
        if (this._missionCollect) { SaveV2.missionProgress("collect", this._missionCollect); if (window.MONET && MONET.onPlayEvent) MONET.onPlayEvent("collect", this._missionCollect); }
        if (this._missionClear) { SaveV2.missionProgress("clear", this._missionClear); if (window.MONET && MONET.onPlayEvent) MONET.onPlayEvent("clear", this._missionClear); }
        this._missionPass = this._missionCollect = this._missionClear = 0;
      } catch (e) {}
    }
    return n;
  },
  noteInstantCoins(amount) {
    const n = Number(amount) || 0; if (n <= 0) return;
    this.runEarned = Math.round((this.runEarned + n) * 100) / 100;
    this.refreshFeatherUI();
  },
  mission(event, count) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (event === "pass") this._missionPass += n;
    else if (event === "collect") this._missionCollect += n;
    else if (event === "clear") this._missionClear += n;
    try { if (window.QP && QP.enabled) QP.acc(event, n, this.runId); } catch (e) {} // quests (?qp=1 only)
  },
  missionState() { try { return SaveV2.missionState(); } catch (e) { return { day: null, list: [] }; } },
  claimMission(id) {
    try { const r = SaveV2.claimMission(id); if (r.ok) { this.noteInstantCoins(r.reward); this.refreshFeatherUI(); } return r; } catch (e) { return { ok: false }; }
  },
  adsStubEnabled() { return ADS_MODE === "stub"; },
  claimDoubleRun() {
    if (!this.adsStubEnabled() || !this.runId || this.runEarned <= 0 || (typeof S !== "undefined" && (S.state === "playing" || S.state === "dying")) || S.hardcore || S.runMode === "hardcore") return { ok: false, reason: "off" };
    const r = SaveV2.markRunDoubleClaim(this.runId, this.runEarned);
    if (r.ok) {
      try { const k = "pfb_ads_stub_log"; const rows = JSON.parse(SafeStorage.get(k) || "[]"); rows.push({ type: "double-run", runId: this.runId, amount: this.runEarned, at: Date.now() }); SafeStorage.set(k, JSON.stringify(rows.slice(-100))); } catch (e) {}
      this.refreshFeatherUI();
    }
    return r;
  },
  claimDoubleDaily() {
    if (!this.adsStubEnabled()) return { ok: false, reason: "off" };
    const d = SaveV2.dailyAdState();
    const r = SaveV2.claimDailyAdBonus(d.day, d.reward);
    if (r.ok) { try { const k = "pfb_ads_stub_log"; const rows = JSON.parse(SafeStorage.get(k) || "[]"); rows.push({ type: "double-daily", day: d.day, amount: d.reward, at: Date.now() }); SafeStorage.set(k, JSON.stringify(rows.slice(-100))); } catch (e) {} this.refreshFeatherUI(); }
    return r;
  },
  /* Förstaclear-bonus. V2: once per LEVEL across modes (E5). Returnerar beloppet (0 om redan tagen eller sim). */
  awardFirstClear() {
    if (!this.live()) return 0;
    try {
      const amount = this.V2 ? SaveV2.claimFirstClearLevel(S.mode, S.level) : (SaveV2.claimBonus(S.mode, S.level) ? this.firstClear : 0);
      if (window.SaveV2 && amount > 0) {
        this.noteInstantCoins(amount);
        if (window.Analytics) Analytics.emit("firstclear_bonus", { level: S.level, mode: S.mode, amount });
        this.refreshFeatherUI();
        return amount;
      }
    } catch (e) {}
    return 0;
  },
  clockSkew() { try { return !!(window.SaveV2 && SaveV2.dailyState().clockSkew); } catch (e) { return false; } },
  dailyTrack() { try { return (ECON_V2 ? window.ECON.dailyTrack : window.ECON.legacy.dailyTrack).slice(); } catch (e) { return []; } },
  dailyRewardFor(claimIndex) {
    const t = this.dailyTrack();
    return t[((Math.max(1, claimIndex | 0) - 1) % t.length + t.length) % t.length];
  },
  /* A10 (P2-1): klockhopp framåt. Offline kan inget helt förhindras (spelaren äger klockan), men inom
     EN session krävs ≥ CLAIM_GAP_H timmar verklig (monoton) tid mellan två hämtningar — att vrida
     fram klockan utan omladdning ger alltså inget. Bakåtvriden klocka spärras redan (Gate C). */
  CLAIM_GAP_H: 20,
  _sessClaimAt: null,
  sessionAllowsClaim() { return this._sessClaimAt == null || (performance.now() - this._sessClaimAt) >= this.CLAIM_GAP_H * 3600e3; },
  canClaimDaily() {
    try { return window.SaveV2 ? (SaveV2.dailyState().canClaim && this.sessionAllowsClaim()) : false; }
    catch (e) { return false; }
  },
  nextDailyReward() { try { return this.dailyRewardFor((SaveV2.dailyState().claimedTotal | 0) + 1); } catch (e) { return 0; } },
  /* Daglig claim. Idempotent per datum — samma dag twice ⇒ {ok:false}. */
  claimDaily() {
    if (!this.live()) return { ok: false, sim: true };
    try {
      if (!this.sessionAllowsClaim()) return { ok: false, reason: "session" };
      const st = SaveV2.dailyState(), index = (st.claimedTotal | 0) + 1;
      const reward = this.dailyRewardFor(index);
      const r = SaveV2.claimDaily(undefined, reward);
      if (!r.ok) return r;
      this._sessClaimAt = performance.now(); this._lastDailyReward = reward;
      this.noteInstantCoins(reward);
      this.refreshFeatherUI();
      if (window.Analytics) Analytics.emit("daily_claim", { reward, claimIndex: r.claimIndex });
      try { if (window.SPECIES && SPECIES.syncFeats) SPECIES.syncFeats(); } catch (e) {}
      return { ok: true, reward, claimIndex: r.claimIndex, prestige: r.prestige || 0 };
    } catch (e) { return { ok: false }; }
  },
  birdDefs() { try { const base = window.ECON.BIRDS.slice(); const extra = (window.MONET && MONET.birdDefs) ? MONET.birdDefs() : []; const more = (window.SPECIES && SPECIES.birdDefs) ? SPECIES.birdDefs() : []; const all = base.concat(extra).concat(more); return (window.SPECIES && SPECIES.tag) ? all.map(d => SPECIES.tag(d)) : all; } catch (e) { return [{ id: "sunny", cost: 0 }]; } },
  birdDef(id) { const ds = this.birdDefs(); for (const d of ds) if (d.id === id) return d; return ds[0]; },
  /* Upplåsning med tvåstegsbekräftelse i UI; här: atomisk spend+own (v4: one write). Prestige birds
     cannot be bought — they unlock when the visible requirement is met (claimPrestige). */
  unlockBird(id) {
    if (!this.live()) return { ok: false, sim: true };
    try {
      const def = this.birdDef(id);
      if (!def || def.id !== id) return { ok: false, reason: "unknown" };
      if (def.prestige) return { ok: false, reason: "prestige" };
      if (def.secret || def.unlockCondition) return { ok: false, reason: "secret" };
      if (SaveV2.isOwned(id)) return { ok: false, reason: "owned" };
      const r = SaveV2.buyBird ? SaveV2.buyBird(id, def.cost) : (SaveV2.spendFeathers(def.cost) && SaveV2.ownBird(id) ? { ok: true } : { ok: false, reason: "funds" });
      if (!r.ok) return r;
      this.refreshFeatherUI();
      if (window.Analytics) { Analytics.emit("feather_spend", { what: "bird", id, cost: def.cost }); Analytics.emit("bird_unlock", { id }); }
      return { ok: true, cost: def.cost };
    } catch (e) { return { ok: false }; }
  },
  /* ---- Courier Closet (v4) ---- */
  cosmeticDefs(slot) { try { const base = (window.ECON.COSMETICS[slot] || []).slice(); const extra = (window.MONET && MONET.cosmeticDefs) ? MONET.cosmeticDefs(slot) : []; return base.concat(extra); } catch (e) { return []; } },
  cosmeticDef(slot, id) { for (const d of this.cosmeticDefs(slot)) if (d.id === id) return d; try { return (window.DW_COLLECT && DW_COLLECT.flagOn() && DW_COLLECT.defFor(slot, id)) || null; } catch (e) { return null; } }, // event-collect: ladder cosmetics resolve here (not listed in the shop)
  prestigeMet(p) {
    if (!p) return false;
    try {
      if (p.type === "clear") return store.isCleared("classic", p.level);
      if (p.type === "endless") return Math.max(store.endlessBest("classic"), store.endlessBest("sky")) >= (p.n | 0);
    } catch (e) {}
    return false;
  },
  /* unlock a prestige item when its requirement is met (0 feathers, never for sale) */
  claimPrestige(slot, id) {
    if (!this.live()) return { ok: false, sim: true };
    const def = slot === "bird" ? this.birdDef(id) : this.cosmeticDef(slot, id);
    if (!def || def.id !== id || !def.prestige) return { ok: false, reason: "unknown" };
    if (!this.prestigeMet(def.prestige)) return { ok: false, reason: "locked" };
    const ok = slot === "bird" ? SaveV2.ownBird(id) : SaveV2.ownCosmetic(slot, id);
    if (ok && window.Analytics) Analytics.emit("prestige_unlock", { slot, id });
    return { ok: true, fresh: !!ok };
  },
  buyCosmetic(slot, id) {
    if (!this.live()) return { ok: false, sim: true };
    const def = this.cosmeticDef(slot, id);
    if (!def) return { ok: false, reason: "unknown" };
    if (def.prestige) return { ok: false, reason: "prestige" };
    if (def.source === "event") return { ok: false, reason: "event" }; // event-collect: ladder cosmetics are earned in the event, never bought
    if (!(def.cost > 0)) return { ok: false, reason: "free" };
    const r = SaveV2.buyCosmetic(slot, id, def.cost);
    if (r.ok) { this.refreshFeatherUI(); if (window.Analytics) Analytics.emit("feather_spend", { what: slot, id, cost: def.cost }); }
    return r.ok ? { ok: true, cost: def.cost } : r;
  },
  purchaseShopItem(kind, slot, id, price, purchaseId) {
    if (!this.live()) return { ok: false, sim: true };
    const defs = kind === "bird" ? this.birdDefs() : this.cosmeticDefs(slot);
    const def = defs.find(x => x && x.id === id);
    if (!def || def.prestige || def.secret || def.unlockCondition || !(Number(price) > 0)) return { ok: false, reason: "not-for-sale" };
    const currency = def.currency === "F" ? "F" : "C";
    const r = SaveV2.purchaseShopItem(kind, slot, id, currency, Number(price), purchaseId);
    if (r.ok) { this._cosEq = null; if (kind === "bird") { try { S.birdSkin = id; } catch (e) {} } this.refreshFeatherUI(); }
    return r;
  },
  undoShopPurchase(purchaseId) {
    if (!this.live()) return { ok: false, sim: true };
    const r = SaveV2.undoShopPurchase(purchaseId, Date.now());
    if (r.ok) { this._cosEq = null; this.refreshFeatherUI(); }
    return r;
  },
  equipCosmetic(slot, id) {
    if (!this.live()) return false;
    if (TEST_UNLOCK) { TestUnlock.setCos(slot, id); this._cosEq = null; return true; } // testversion: bara sessionStorage
    try { const ok = SaveV2.equipCosmetic(slot, id); this._cosEq = null; return ok; } catch (e) { return false; }
  },
  _cosEq: null,
  cosEquipped() { // cached; read from the save at most once per change (never per frame)
    if (this._cosEq) return this._cosEq;
    try { this._cosEq = (window.SaveV2 && SaveV2.cosmetics) ? SaveV2.cosmetics().equipped : {}; } catch (e) { this._cosEq = {}; }
    if (TEST_UNLOCK) { const o = TestUnlock.eq().cos; if (Object.keys(o).length) this._cosEq = Object.assign({}, this._cosEq, o); }
    return this._cosEq;
  },
  equipBird(id) {
    if (!this.live()) return false;
    if (TEST_UNLOCK) { TestUnlock.setBird(id); try { S.birdSkin = id; } catch (e) {} return true; } // testversion: bara sessionStorage
    try {
      const ok = SaveV2.equipBird(id);
      if (ok) {
        try { S.birdSkin = id; } catch (e) {}
        if (window.Analytics) Analytics.emit("bird_equip", { id });
      }
      return ok;
    } catch (e) { return false; }
  },
  skin() { if (TEST_UNLOCK && TestUnlock.eq().bird) return TestUnlock.eq().bird; try { return (window.SaveV2 && SaveV2.equippedBird()) || "sunny"; } catch (e) { return "sunny"; } },
  /* Uppdatera alla balansvisningar (billig — textContent-sättning). */
  refreshFeatherUI() {
    try {
      const b = this.bal;
      const fp = $("featherPill"); if (fp) fp.textContent = "🪙 " + b + " C";
      const mb = $("menuFeathers"); if (mb) mb.textContent = b + " C";
      const pf = $("menuPrestige"); if (pf) pf.textContent = (SaveV2.getPrestigeFeathers() | 0) + " F";
      const cn = $("clockNotice"); if (cn) cn.hidden = !this.clockSkew();
      const db = $("dailyBtn");
      if (db && db.dataset && db.dataset.dwv2) { try { if (typeof MenuV2 !== "undefined") MenuV2.syncDaily(); } catch (e) {} } // Menu v2 daily tile
      else if (db) {
        // A10: tydlig belöning i klartext när den kan hämtas (förut bara en röd prick)
        const can = this.canClaimDaily();
        const html = can ? I18N.t("daily_btn_ready", { n: this.nextDailyReward() }) : I18N.t("daily_btn");
        if (db.innerHTML !== html) db.innerHTML = html;
        db.classList.toggle("green", !!can);
        db.classList.toggle("secondary", !can);
        db.classList.toggle("pulse", !!can);
      }
    } catch (e) {}
  }
 };
/* Omgång 5: visual-only placed Coins. This layer never writes into S, Sim, score, RNG or Daily hashes. */
const PlacedCoins = {
  list: [], lastGroup: [], seenSpawn: 0, desired: 0, scheduled: [], placed: 0, runId: null,
  scheduleCursor: 0, pendingRegular: 0, riskScheduled: 0, riskQueued: false, pendingRisk: false, riskPlaced: false,
  _hash(n) { let x = (Number(n) >>> 0) || 0x9e3779b9; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d); x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); return (x ^ (x >>> 16)) >>> 0; },
  reset() {
    this.list = []; this.lastGroup = []; this.seenSpawn = 0; this.placed = 0;
    this.scheduleCursor = 0; this.pendingRegular = 0; this.riskQueued = false; this.pendingRisk = false; this.riskPlaced = false;
    this.runId = String(Econ.runId || "run");
    const cfg = window.ECON && ECON.placedCoins || {};
    if (S.runMode === "scout" || S.runMode === "endless") { this.desired = 0; this.scheduled = []; this.riskScheduled = 0; return; }
    const seed = this._hash(S.runSeed ^ 0x51ed270b);
    // `desired` is the count of ordinary 1-C Coins. The 5-C risk Coin is additional.
    this.desired = (cfg.fixedMin | 0) + (seed % Math.max(1, (cfg.fixedMax | 0) - (cfg.fixedMin | 0) + 1));
    const target = Math.max(8, (S.cfg && S.cfg.target) || (S.dailyInfo && S.dailyInfo.target) || 20);
    const plan = typeof cfg.schedule === "function" ? cfg.schedule(target, this.desired) : null;
    this.scheduled = plan ? plan.ordinaryGroups.slice() : Array.from({length:this.desired}, (_,i)=>Math.max(2, Math.min(target, Math.ceil((i+1)*target/(this.desired+1))))).sort((a,b)=>a-b);
    this.riskScheduled = plan ? plan.riskGroup : Math.max(2, Math.min(target, Math.ceil(target * 0.7)));
  },
  clearForContinue() { this.list = []; this.lastGroup = []; this.seenSpawn = 0; },
  onSpawn(S, group) {
    if (S.simMode || S.runMode === "scout" || !group || !group.length) return;
    const n = S.spawnCount | 0;
    const prev = this.lastGroup;
    this.lastGroup = group.slice(); this.seenSpawn = n;
    let slots = [];
    if (S.runMode === "endless") {
      const cfg = window.ECON.placedCoins || {}, every = Math.max(4, cfg.endlessEvery | 0 || 9);
      const h = this._hash((S.runSeed >>> 0) ^ Math.imul(n, 0x9e3779b1));
      const should = n > 1 && n % every === 0 && (h % 3 === 0);
      if (!should) return;
      slots = [{ risk: ((h >>> 4) % 7 === 0) }];
    } else {
      while (this.scheduleCursor < this.scheduled.length && this.scheduled[this.scheduleCursor] <= n) {
        this.pendingRegular++; this.scheduleCursor++;
      }
      if (!this.riskQueued && n >= this.riskScheduled) { this.pendingRisk = true; this.riskQueued = true; }
      // At most two visual pickups per gap; any excess remains queued for the next safe gap.
      const count = Math.min(2, this.pendingRegular + (this.pendingRisk ? 1 : 0));
      if (!count) return;
      if (this.pendingRisk) { slots.push({ risk: true }); this.pendingRisk = false; }
      while (slots.length < count && this.pendingRegular > 0) { slots.push({ risk: false }); this.pendingRegular--; }
    }
    if (!prev.length) {
      if (S.runMode !== "endless") {
        for (const slot of slots) { if (slot.risk) this.pendingRisk = true; else this.pendingRegular++; }
      }
      return;
    }
    const left = prev[prev.length - 1], right = group[0];
    if (!left || !right || left.fam === "weave" || right.fam === "weave") {
      if (S.runMode !== "endless") for (const slot of slots) { if (slot.risk) this.pendingRisk = true; else this.pendingRegular++; }
      return;
    }
    const cfg = window.ECON.placedCoins || {}, radius = Number(cfg.coinRadius || 9), edge = Number(cfg.minEdgeClearance || 18);
    const gapLeft = left.x + left.w, gapRight = right.x, gapWidth = gapRight - gapLeft;
    const minWidth = radius * 2 + edge * 2 + Math.max(0, slots.length - 1) * (radius * 2 + edge);
    const topL = left.gapY - left.gap / 2 + radius + 10, botL = left.gapY + left.gap / 2 - radius - 10;
    const topR = right.gapY - right.gap / 2 + radius + 10, botR = right.gapY + right.gap / 2 - radius - 10;
    const top = Math.max(topL, topR), bottom = Math.min(botL, botR);
    if (gapWidth < minWidth || bottom <= top) {
      if (S.runMode !== "endless") for (const slot of slots) { if (slot.risk) this.pendingRisk = true; else this.pendingRegular++; }
      return;
    }
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i], fx = (i + 1) / (slots.length + 1);
      const id = "spawn-" + n + "-" + (slot.risk ? "risk" : "regular") + "-" + (this.placed + i + 1);
      const sign = slot.risk ? (this._hash((S.runSeed >>> 0) ^ Math.imul(n, 0x85ebca6b)) & 1 ? 1 : -1) : 0;
      const center = left.gapY + (right.gapY - left.gapY) * fx;
      const span = Math.min((bottom - top) * Number(cfg.riskSafeFraction || 0.24), radius * Number(cfg.riskMaxOffsetRadius || 2.8));
      const y = center + sign * span;
      // feedback1: seeded rarity roll for ordinary slots on fixed levels (same seed + same slot -> same coin, like level generation)
      let tier = "normal", value = slot.risk ? Number(cfg.riskValue || 0) : Number(cfg.fixedValue || 0);
      if (!slot.risk && S.runMode !== "endless" && cfg.rare) {
        const roll = this._hash((S.runSeed >>> 0) ^ Math.imul(this.placed + i + 1, 0x2c1b3c6d) ^ 0xC01D) % 10000;
        const pg = Math.round((cfg.rare.gold.p || 0) * 10000), ps = Math.round((cfg.rare.silver.p || 0) * 10000);
        if (roll < pg) { tier = "gold"; value = Number(cfg.rare.gold.value); } else if (roll < pg + ps) { tier = "silver"; value = Number(cfg.rare.silver.value); }
      }
      this.list.push({ id: tier === "normal" ? id : id + "-" + tier, x: gapLeft + gapWidth * fx, fx, y, radius: tier === "normal" ? radius : radius + 1.5,
        value, tier, age: 0, ph: (this._hash(n * 977 + i) % 628) / 100,
        risk: slot.risk, riskOffsetSign: sign, left, right, collected: false, missed: false });
      if (S.runMode !== "endless") {
        if (slot.risk) this.riskPlaced = true;
        else this.placed++;
      }
    }
  },
  update() {
    if (S.simMode || S.state !== "playing" || !this.list.length) return;
    const br = 11, bx = S.bird.x, by = S.bird.y;
    for (const c of this.list) {
      if (c.collected || c.missed) continue;
      const lx = c.left.x + c.left.w, rx = c.right.x;
      c.x = lx + (rx - lx) * (Number.isFinite(c.fx) ? c.fx : 0.5);
      const frac = Number.isFinite(c.fx) ? c.fx : 0.5;
      const gl = c.left.gapY, gr = c.right.gapY, center = gl + (gr - gl) * frac;
      if (c.riskOffsetSign) {
        const cfg = window.ECON.placedCoins || {}, radius = c.radius;
        const top = Math.max(c.left.gapY - c.left.gap / 2 + radius + 10, c.right.gapY - c.right.gap / 2 + radius + 10);
        const bottom = Math.min(c.left.gapY + c.left.gap / 2 - radius - 10, c.right.gapY + c.right.gap / 2 - radius - 10);
        c.y = center + c.riskOffsetSign * Math.min(Math.max(0, bottom - top) * Number(cfg.riskSafeFraction || 0.24), radius * Number(cfg.riskMaxOffsetRadius || 2.8));
      } else c.y = center;
      c.age = (c.age || 0) + 1 / 60;
      if (c.tier === "silver" || c.tier === "gold") { // feedback1: rare coins drift in a small arc (pickup follows the drawn coin; stays inside the gap)
        const amp = Math.max(0, Math.min(7, (Math.min(c.left.gapY + c.left.gap / 2, c.right.gapY + c.right.gap / 2) - Math.max(c.left.gapY - c.left.gap / 2, c.right.gapY - c.right.gap / 2)) / 2 - c.radius - 14));
        c.y += Math.sin(c.ph + c.age * 1.7) * amp; c.x += Math.cos(c.ph + c.age * 1.7) * 4;
      }
      const dx = bx - c.x, dy = by - c.y;
      if (dx * dx + dy * dy <= (br + c.radius) * (br + c.radius)) {
        const day = (Econ.econDay && Econ.econDay().day) || SaveV2.utcDateStr(new Date());
        const r = SaveV2.claimPlacedCoin(day, this.runId, c.id, c.value);
        c.collected = true;
        if (r.ok) {
          Econ.noteInstantCoins(r.delta);
          Econ.mission("collect", 1);
          if (window.FeedbackFX) FeedbackFX.coins(r.delta, c.x, c.y);
          if (c.tier === "gold" || c.tier === "silver") this.rareFx(c);
          else { S.popups.push({ x: c.x, y: c.y - 18, t: 0, txt: "+" + r.delta + " C", feather: false }); AudioFX.score(); }
        }
      } else if (c.x < bx - 48) c.missed = true;
    }
    this.list = this.list.filter(c => !c.collected && !c.missed);
  },
  /* feedback1: distinct pickup for rare coins (gold: rising 3-note chime, sparkle burst, "Guldmynt!" popup; silver: 2 notes) */
  rareFx(c) {
    try { const g = c.tier === "gold"; AudioFX.tone(g ? 1568 : 1318, 0.09, "triangle", g ? 0.12 : 0.09); AudioFX.tone(g ? 2093 : 1760, 0.12, "sine", g ? 0.1 : 0.07, null, 0.07); if (g) AudioFX.tone(2637, 0.2, "sine", 0.09, null, 0.15); } catch (e) {}
    try { if (window.FeedbackFX && FeedbackFX.smallSparkle) { FeedbackFX.smallSparkle(c.x - 8, c.y - 6); if (c.tier === "gold") { FeedbackFX.smallSparkle(c.x + 9, c.y + 4); FeedbackFX.smallSparkle(c.x, c.y - 14); } } } catch (e) {}
    if (c.tier === "gold") try { S.popups.push({ x: c.x, y: c.y - 34, t: 0, txt: document.documentElement.lang === "en" ? "Gold coin!" : "Guldmynt!", feather: false }); } catch (e) {}
  },
  /* feedback1 (t364u "coins ska se mer exklusiva ut"): minted coin — metallic radial shading, raised rim with notches,
     embossed swift on the face, slow spin (x-squash) + gentle bob in place. Silver shimmers softly; gold shimmers strongly
     with orbiting sparkles. Pure drawing: the pickup circle (c.radius) is unchanged. */
  _MET: { normal: ["#FFF3B0", "#F4C443", "#B07A12", "#7A4E0A"], risk: ["#FFE0A8", "#F29A2E", "#A85A10", "#6E3A08"], silver: ["#FFFFFF", "#D5DDE8", "#8D99AE", "#4E596E"], gold: ["#FFFBE0", "#FFD84A", "#D9921A", "#8A5208"] },
  draw(c) {
    if (S.simMode || S.state !== "playing") return;
    const now = (performance.now ? performance.now() : Date.now()) / 1000, rm = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    for (const p of this.list) {
      if (p.collected || p.missed) continue;
      const tier = p.risk ? "risk" : (p.tier || "normal"), M = this._MET[tier], R = p.radius, ph = p.ph || 0;
      const spin = rm ? 1 : Math.cos(now * (tier === "gold" ? 2.6 : 2.0) + ph), sx = Math.max(0.18, Math.abs(spin)), bob = rm ? 0 : Math.sin(now * 2.4 + ph) * 1.8;
      c.save(); c.translate(p.x, p.y + bob);
      if (tier === "gold" || tier === "silver") { // halo glow
        const gl = c.createRadialGradient(0, 0, R * 0.6, 0, 0, R * (tier === "gold" ? 2.6 : 2.0));
        gl.addColorStop(0, tier === "gold" ? "rgba(255,214,90,.55)" : "rgba(220,235,255,.42)"); gl.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = gl; c.beginPath(); c.arc(0, 0, R * (tier === "gold" ? 2.6 : 2.0), 0, Math.PI * 2); c.fill();
      }
      c.save(); c.scale(sx, 1);
      // edge (coin thickness shows while turning)
      c.fillStyle = M[3]; c.beginPath(); c.arc(spin >= 0 ? 1.4 : -1.4, 1.2, R, 0, Math.PI * 2); c.fill();
      const body = c.createRadialGradient(-R * 0.35, -R * 0.4, R * 0.1, 0, 0, R * 1.05);
      body.addColorStop(0, M[0]); body.addColorStop(0.45, M[1]); body.addColorStop(1, M[2]);
      c.fillStyle = body; c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fill();
      c.lineWidth = 1.6; c.strokeStyle = "rgba(40,24,8,.85)"; c.stroke();
      // raised rim + notches
      c.lineWidth = 1.5; c.strokeStyle = M[0]; c.globalAlpha = 0.9; c.beginPath(); c.arc(0, 0, R - 2.4, Math.PI * 0.9, Math.PI * 1.9); c.stroke();
      c.strokeStyle = M[3]; c.globalAlpha = 0.55; c.beginPath(); c.arc(0, 0, R - 2.4, -Math.PI * 0.1, Math.PI * 0.9); c.stroke(); c.globalAlpha = 1;
      if (sx > 0.5) { c.strokeStyle = M[2]; c.lineWidth = 0.8; for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; c.beginPath(); c.moveTo(Math.cos(a) * (R - 0.6), Math.sin(a) * (R - 0.6)); c.lineTo(Math.cos(a) * (R - 1.6), Math.sin(a) * (R - 1.6)); c.stroke(); } }
      // embossed swift (dark offset + light highlight)
      if (sx > 0.35) {
        const swift = (dx, dy) => { c.beginPath(); c.moveTo(-R * 0.55 + dx, -R * 0.05 + dy); c.quadraticCurveTo(-R * 0.15 + dx, -R * 0.42 + dy, R * 0.05 + dx, -R * 0.08 + dy);
          c.quadraticCurveTo(R * 0.25 + dx, -R * 0.42 + dy, R * 0.6 + dx, -R * 0.1 + dy); c.quadraticCurveTo(R * 0.2 + dx, R * 0.02 + dy, R * 0.05 + dx, R * 0.28 + dy);
          c.quadraticCurveTo(-R * 0.15 + dx, R * 0.02 + dy, -R * 0.55 + dx, -R * 0.05 + dy); c.fill(); };
        c.fillStyle = M[3]; c.globalAlpha = 0.75; swift(0.6, 0.8); c.fillStyle = M[0]; c.globalAlpha = 0.9; swift(-0.4, -0.5); c.fillStyle = M[1]; c.globalAlpha = 1; swift(0, 0);
        if (tier === "risk") { c.fillStyle = M[3]; c.font = "bold 7px system-ui"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("5", 0, R * 0.55); }
      }
      // shimmer sweep (silver soft, gold strong)
      if ((tier === "silver" || tier === "gold") && !rm) {
        const sw = ((now * (tier === "gold" ? 0.9 : 0.6) + ph) % 1.6) / 1.6 * 2 - 0.5;
        c.save(); c.beginPath(); c.arc(0, 0, R - 0.8, 0, Math.PI * 2); c.clip();
        const lg = c.createLinearGradient(-R + sw * 2 * R - R * 0.5, -R, -R + sw * 2 * R + R * 0.5, R);
        lg.addColorStop(0, "rgba(255,255,255,0)"); lg.addColorStop(0.5, tier === "gold" ? "rgba(255,255,240,.85)" : "rgba(255,255,255,.55)"); lg.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = lg; c.fillRect(-R, -R, 2 * R, 2 * R); c.restore();
      }
      c.restore();
      if (tier === "gold" && !rm) { // orbiting sparkles
        c.fillStyle = "#FFF8D0";
        for (let k = 0; k < 3; k++) { const a = now * 1.8 + ph + k * 2.094, rr = R + 5 + Math.sin(now * 3 + k) * 2, s2 = 1.6 + 1.4 * Math.abs(Math.sin(now * 4 + k * 1.3));
          const x = Math.cos(a) * rr, y = Math.sin(a) * rr; c.beginPath(); c.moveTo(x, y - s2 * 1.8); c.lineTo(x + s2 * 0.5, y - s2 * 0.5); c.lineTo(x + s2 * 1.8, y); c.lineTo(x + s2 * 0.5, y + s2 * 0.5);
          c.lineTo(x, y + s2 * 1.8); c.lineTo(x - s2 * 0.5, y + s2 * 0.5); c.lineTo(x - s2 * 1.8, y); c.lineTo(x - s2 * 0.5, y - s2 * 0.5); c.closePath(); c.fill(); }
      }
      c.restore();
    }
  }
};
window.PlacedCoins = PlacedCoins;
/* ============================================================
   LJUD — Audio engine v2 (phase 1) + sound packs.
   ENGINE: master → (glide: limiter) → out; sfx + music(duck) buses; master/SFX/music volumes;
   mute; pause reasons {game, hidden} (a visible tab never auto-resumes a paused game); resume
   countdown lets only countdown ticks through; music returns when play resumes; iOS unlock on the
   first gesture (resume + 1-sample silent buffer; "interrupted" handled); silent in Sim/tests.
   PACKS: "legacy" = exact v0.2 sounds — DEFAULT in prod/dev/Perchance (unchanged until Martin
   approves after a phone test). "glide-v1" = Glidmotivet (src/audio-glide.js): per-world/menu/
   Endless/boss music themes + full SFX set — DEFAULT ONLY on the staging channel. "v1-draft" kept
   for reference. Override: ?audio=<id> or localStorage pfb_audio_pack. NOT verified on a real phone.
   ============================================================ */
const AUDIO_CUES = ["flap", "score", "near", "hit", "fall", "swoosh", "click", "chirp", "fanfare", "medal",
  "worldComplete", "milestone", "feather", "unlock", "coin",
  /* v2 cues (glide-v1 only; legacy/v1-draft stay silent for these) */
  "clickDeny", "countdown", "levelStart", "warnRock", "warnLaser", "warnSaw", "wind", "record", "victory",
  "gameOver", "dailyStart", "levelUp", "motif", "bossAttack", "bossProjectile", "bossHit", "bossDefeat",
  "ambWind", "ambBirds", "ambWater", "wxRain", "wxThunder"];
const SOUND_PACKS = {
  /* v0.2 sounds, byte-for-byte same parameters (gain now goes through the SFX bus, master 1.0 for this pack) */
  legacy: {
    master: 1.0, music: null,
    flap(A) { A.tone(420, 0.14, "triangle", 0.22, 140); },
    score(A) { A.tone(880, 0.12, "sine", 0.22); A.tone(1318, 0.18, "sine", 0.2, null, 0.09); },
    near() {}, chirp() {}, medal(A) { this.milestone(A); },
    hit(A) { A.tone(160, 0.25, "square", 0.25, 50); A.tone(90, 0.3, "sawtooth", 0.18, 40, 0.02); },
    fall(A) { A.tone(700, 0.5, "sine", 0.12, 180); },
    swoosh(A) { A.tone(300, 0.18, "sine", 0.12, 700); },
    click(A) { A.tone(650, 0.07, "square", 0.1, 500); },
    fanfare(A) { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => A.tone(f, 0.22, "triangle", 0.2, null, i * 0.13)); },
    worldComplete(A) { [392, 494, 587, 784, 988, 1175].forEach((f, i) => A.tone(f, 0.3, "triangle", 0.22, null, i * 0.12)); A.tone(1568, 0.6, "sine", 0.18, null, 0.75); },
    milestone(A) { A.tone(1318, 0.4, "sine", 0.2); A.tone(1760, 0.5, "sine", 0.18, null, 0.12); A.tone(2093, 0.6, "sine", 0.15, null, 0.24); },
    feather(A) { A.tone(1568, 0.09, "sine", 0.12, 2093); },
    coin(A) { A.tone(1046, 0.09, "sine", 0.16); A.tone(1568, 0.12, "sine", 0.12, null, 0.06); },
    unlock(A) { [659, 784, 988, 1318].forEach((f, i) => A.tone(f, 0.22, "triangle", 0.2, null, i * 0.1)); }
  },
  /* DRAFT — not approved. Identity spec §9 proposal, kept for reference. */
  "v1-draft": {
    master: 0.8,
    music: { bpm: 100, root: 523, lead: [0, null, 7, 4, null, 9, 7, null, 2, null, 9, 7, null, 4, 2, null],
      bass: [-12, null, null, null, -5, null, null, null, -8, null, null, null, -5, null, null, null] },
    flap(A) { A.noise(40, "bandpass", 1800, 0.18); A.tone(A.semis(880, (Math.random() * 4 - 2)), 0.05, "triangle", 0.06); },
    score(A) { const sc = [0, 2, 4, 7, 9]; let n = 0; try { n = Math.max(0, (S.score | 0) - 1); } catch (e) {}
      A.tone(A.semis(523, sc[n % 5] + 12 * (Math.floor(n / 5) % 2)), 0.25, "sine", 0.22); },
    near(A) { A.noise(120, "highpass", 3000, 0.12); },
    hit(A) { A.tone(110, 0.22, "sine", 0.3, 55); A.noise(90, "lowpass", 600, 0.22); },
    fall(A) { A.tone(700, 0.5, "sine", 0.1, 180); },
    swoosh(A) { A.noise(160, "bandpass", 900, 0.1); },
    click(A) { A.tone(660, 0.05, "triangle", 0.1); },
    chirp(A) { A.tone(3200, 0.09, "sine", 0.08, 4200); },
    fanfare(A) { [0, 4, 7, 12].forEach((s, i) => A.tone(A.semis(659, s), 0.3, "triangle", 0.18, null, i * 0.11)); this.chirp(A); },
    medal(A) { [0, 4, 7].forEach(s => A.tone(A.semis(659, s), 0.6, "sine", 0.14)); },
    worldComplete(A) { [0, 4, 7, 12, 16, 19].forEach((s, i) => A.tone(A.semis(392, s), 0.3, "triangle", 0.2, null, i * 0.12)); A.tone(1568, 0.6, "sine", 0.16, null, 0.75); },
    milestone(A) { this.medal(A); },
    feather(A) { A.tone(1568, 0.07, "sine", 0.08, 2093); },
    unlock(A) { [0, 4, 7, 12].forEach((s, i) => A.tone(A.semis(659, s), 0.22, "triangle", 0.18, null, i * 0.1)); }
  }
};
/* glide-v1: synthesis lives in src/audio-glide.js; the engine below routes it (limiter, voices, music). */
if (window.GlideAudio) SOUND_PACKS["glide-v1"] = { master: 0.9, glide: true, music: "themes" };
// stor omgång fb (t286u "musiken var inte med"): the 3D test channel ("3d", e.g. /test-stor-omgang/) had the legacy pack,
// which has NO music. Martin approved the Glidmotivet audio (t276u), so the 3D channel now uses glide-v1 like staging.
// Production / Perchance (root) keep legacy until that build is touched separately.
const DEFAULT_PACK = (window.GAME_BUILD && (GAME_BUILD.channel === "staging" || GAME_BUILD.channel === "3d") && SOUND_PACKS["glide-v1"]) ? "glide-v1" : "legacy";
function pickSoundPack() {
  let id = DEFAULT_PACK;
  try { const q = new URLSearchParams(location.search).get("audio"); if (q && SOUND_PACKS[q]) id = q;
    else { const ls = window.SafeStorage ? SafeStorage.get("pfb_audio_pack") : localStorage.getItem("pfb_audio_pack"); if (ls && SOUND_PACKS[ls]) id = ls; } } catch (e) {}
  return id;
}
/* voice policy (glide): per-cue cooldown (ms) + max simultaneous; global cap for non-stingers */
const GLIDE_VOICE = { flap: [30, 3], score: [25, 3], feather: [30, 3], coin: [30, 3], near: [150, 1], click: [40, 2], clickDeny: [80, 1],
  swoosh: [120, 1], countdown: [150, 1], warnRock: [250, 1], warnLaser: [250, 1], warnSaw: [250, 1], wind: [300, 1],
  chirp: [200, 1], hit: [200, 1], fall: [200, 1], levelStart: [200, 1] };
const GLIDE_MAX_VOICES = 12, MUSIC_XF = 1.2, NEAR_PX = 8;
const AudioFX = {
  ctx: null, muted: store.muted, volume: 1, musicVol: 0.5, masterVol: 1, packId: pickSoundPack(), defaultPack: DEFAULT_PACK, paused: false,
  _why: { game: false, hidden: false },
  _master: null, _sfx: null, _mus: null, _duck: null, _lim: null, _noise: null, _musTimer: null, _musNext: 0, _musStep: 0, _gesture: false, _unlocked: false,
  _voices: [], _last: {}, _stg: null, stats: { played: 0, dropped: 0, stolen: 0 },
  _mx: { want: null, cur: null, node: null, cache: new Map(), pending: {}, intensity: 0.4, boss: false, gate: 1, holdUntil: 0, preview: null, renderMs: [] },
  get pack() { return SOUND_PACKS[this.packId] || SOUND_PACKS.legacy; },
  isGlide() { return !!this.pack.glide; },
  hasMusic() { return !!this.pack.music; },
  setPack(id) {
    if (!SOUND_PACKS[id]) return false;
    this.packId = id; this._route();
    if (!this.isGlide()) this._stopTheme(0.2);
    this.syncMusic(); return true;
  },
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v)));
    if (!(this.volume > 0)) this.volume = 0;
    if (this._sfx) this._sfx.gain.value = this.volume;
  },
  setMasterVolume(v) {
    this.masterVol = Math.max(0, Math.min(1, Number(v))); if (!(this.masterVol > 0)) this.masterVol = 0;
    if (this._master) this._master.gain.value = this.pack.master * this.masterVol;
  },
  _musGain() { return this.musicVol * (this.isGlide() ? 0.55 : 0.25); }, // legacy/v1-draft: ≈ −12 dB under SFX (unchanged)
  setMusicVolume(v) {
    this.musicVol = Math.max(0, Math.min(1, Number(v))); if (!(this.musicVol > 0)) this.musicVol = 0;
    if (this._mus) this._mus.gain.value = this._musGain();
    this.syncMusic();
  },
  setMuted(m) { this.muted = !!m; this.syncMusic(); },
  silent() { return this.muted || window.__DW_SIM === true; },
  ensure() {
    this._gesture = true;
    if (window.__DW_SIM) return;
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      try {
        const c = this.ctx;
        this._master = c.createGain(); this._master.gain.value = this.pack.master * this.masterVol;
        // glide limiter (≈ −1 dBTP ceiling; transparent below −6 dBFS). Legacy bypasses it (bit-identical path).
        this._lim = c.createDynamicsCompressor();
        this._lim.threshold.value = -4; this._lim.knee.value = 6; this._lim.ratio.value = 12; this._lim.attack.value = 0.003; this._lim.release.value = 0.25; // feedback1: 0.12 s release pumped/distorted bass under SFX peaks
        this._lim.connect(c.destination);
        this._sfx = c.createGain(); this._sfx.gain.value = this.volume; this._sfx.connect(this._master);
        this._duck = c.createGain(); this._duck.gain.value = 1; this._duck.connect(this._master);
        this._mus = c.createGain(); this._mus.gain.value = this._musGain(); this._mus.connect(this._duck);
        this._amb = c.createGain(); this._amb.gain.value = 0.09; // feedback1: ambience beds −5 dB (they read as hiss under the music) this._amb.connect(this._duck);
        this._ambLayers = {}; this._ambWant = null; this._ambWx = null; this._ambNextChirp = 0; this._ambNextThunder = 0;
        this._route();
        const len = Math.floor(c.sampleRate * 0.25), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
        let seed = 12345; for (let i = 0; i < len; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x3fffffff - 1; }
        this._noise = buf;
        c.onstatechange = () => { if (this.paused && c.state === "running") { try { c.suspend(); } catch (e) {} } };
      } catch (e) {}
    }
    if (!this._unlocked && this.ctx) { // iOS unlock: play one silent sample inside the gesture
      try { const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0); this._unlocked = true; } catch (e) {}
    }
    // iOS Safari can report "interrupted" (call, Siri) as well as "suspended"
    if (!this.paused && this.ctx && (this.ctx.state === "suspended" || this.ctx.state === "interrupted")) { try { this.ctx.resume(); } catch (e) {} }
    this.syncMusic();
  },
  _route() {
    if (!this._master || !this.ctx) return;
    try { this._master.disconnect(); } catch (e) {}
    this._master.connect(this.isGlide() ? this._lim : this.ctx.destination);
    this._master.gain.value = this.pack.master * this.masterVol;
    if (this._mus) this._mus.gain.value = this._musGain();
  },
  /* pause reasons: "game" (pause menu) and "hidden" (tab/app). Context stays suspended while ANY is set. */
  pause(why) { this._why[why || "hidden"] = true; this._applyPause(); },
  resume(why) { this._why[why || "hidden"] = false; this._applyPause(); },
  gamePause() { this.pause("game"); },
  gameResume() { this.resume("game"); this._mx.gate = 0; }, // music held until the resume countdown ends
  _applyPause() {
    const p = this._why.game || this._why.hidden;
    this.paused = p;
    if (p) { this._killVoices(); if (this.ctx && this.ctx.state === "running") { try { this.ctx.suspend(); } catch (e) {} } }
    else if (this._gesture && this.ctx && this.ctx.state !== "running") { try { this.ctx.resume(); } catch (e) {} }
    this.syncMusic();
  },
  out() { return this._sfx || (this.ctx && this.ctx.destination); },
  play(cue, opts) {
    if (this.silent() || this.volume <= 0 || this.paused) return;
    try { if (S.state === "countdown" && cue !== "countdown") return; } catch (e) {} // resume countdown: ticks only
    if (this.isGlide()) return this._glide(cue, opts);
    const f = this.pack[cue]; if (typeof f === "function") try { f.call(this.pack, this); } catch (e) {}
  },
  _glide(cue, opts, force) {
    const G = window.GlideAudio; if (!G || !G.CUES[cue]) return;
    this.ensure(); const c = this.ctx; if (!c || !this._sfx) return;
    const now = c.currentTime, info = G.CUE_INFO[cue] || {}, pol = GLIDE_VOICE[cue] || [60, 2];
    this._voices = this._voices.filter(v => v.end > now);
    if (!force) {
      const last = this._last[cue] || -9;
      if ((now - last) * 1000 < pol[0] || this._voices.filter(v => v.cue === cue).length >= pol[1]) { this.stats.dropped++; return; }
      if (!info.stinger && this._voices.length >= GLIDE_MAX_VOICES) { this.stats.dropped++; return; }
    }
    const g = c.createGain(); g.gain.value = 1; g.connect(this._sfx);
    if (info.stinger) { // one stinger at a time: higher/equal priority replaces, lower is dropped
      const st = this._stg;
      if (st && st.end > now) {
        if (info.stinger < st.pri && !force) { this.stats.dropped++; try { g.disconnect(); } catch (e) {} return; }
        try { st.g.gain.setTargetAtTime(0.0001, now, 0.03); } catch (e) {} this.stats.stolen++;
      }
    }
    let end = now;
    try { end = G.play(c, g, cue, now + 0.005, opts || {}); } catch (e) { return; }
    const v = { cue, end: end + 0.1, g }; this._voices.push(v); this._last[cue] = now; this.stats.played++;
    if (info.stinger) { this._stg = { pri: info.stinger, end: end, g }; this._duckFor(Math.max(0.4, end - now)); }
    if (cue === "hit") this._duckFor(0.85);
    setTimeout(() => { try { g.disconnect(); } catch (e) {} }, Math.max(200, (end - now + 0.4) * 1000));
  },
  _duckFor(secs) {
    if (!this._duck || !this.ctx) return; const t = this.ctx.currentTime, d = this._duck.gain;
    d.cancelScheduledValues(t); d.setTargetAtTime(0.45, t, 0.03); d.setTargetAtTime(1, t + secs, 0.35); // −7 dB duck
  },
  _killVoices() {
    const t = this.ctx ? this.ctx.currentTime : 0;
    for (const v of this._voices) { try { v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(0, t); } catch (e) {} }
    this._voices = []; this._stg = null;
  },
  tone(freq, dur, type, vol, slideTo, delay) {
    if (this.silent() || this.volume <= 0) return;
    this.ensure();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.2), t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.out());
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  noise(ms, filterType, hz, vol, delay) {
    if (this.silent() || this.volume <= 0) return;
    this.ensure();
    if (!this.ctx || !this._noise) return;
    const t0 = this.ctx.currentTime + (delay || 0), dur = ms / 1000;
    const src = this.ctx.createBufferSource(); src.buffer = this._noise;
    const f = this.ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = hz; f.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(this.out());
    src.start(t0); src.stop(t0 + dur + 0.02);
  },
  semis(base, n) { return base * Math.pow(2, n / 12); },
  /* ---- music ---- */
  _musicOk() { return this._gesture && !!this.ctx && !this.silent() && !this.paused && this.musicVol > 0 && !(typeof document !== "undefined" && document.hidden); },
  syncMusic() {
    if (this.isGlide()) { if (this._musTimer) { clearInterval(this._musTimer); this._musTimer = null; } return this._applyTheme(); }
    const m = this.pack.music;
    const want = !!m && this._musicOk();
    if (want && !this._musTimer) {
      this._musNext = this.ctx.currentTime + 0.1;
      this._musTimer = setInterval(() => this._schedule(), 120);
    } else if (!want && this._musTimer) { clearInterval(this._musTimer); this._musTimer = null; }
  },
  _schedule() {
    const m = this.pack.music;
    if (!m || typeof m !== "object" || !this.ctx || this.silent() || this.paused || this.musicVol <= 0) return this.syncMusic();
    const eighth = 60 / m.bpm / 2;
    while (this._musNext < this.ctx.currentTime + 0.3) {
      const i = this._musStep % m.lead.length, a = m.lead[i], b = m.bass[i % m.bass.length], t = this._musNext - this.ctx.currentTime;
      if (a != null) this._musNote(this.semis(m.root, a), 0.22, "triangle", 0.16, t);
      if (b != null) this._musNote(this.semis(m.root, b), 0.5, "sine", 0.2, t);
      this._musNext += eighth; this._musStep++;
    }
  },
  _musNote(f, dur, type, vol, delay) {
    const t0 = this.ctx.currentTime + Math.max(0, delay);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this._mus); o.start(t0); o.stop(t0 + dur + 0.05);
  },
  /* glide themes: offline-rendered seamless loops (base + drive layers), crossfaded */
  setTheme(id) { this._mx.want = id || null; this._applyTheme(); },
  setIntensity(x) {
    const mx = this._mx; mx.intensity = Math.max(0, Math.min(1, Number(x) || 0));
    if (mx.node && this.ctx) mx.node.dg.gain.setTargetAtTime(0.3 + 0.7 * mx.intensity, this.ctx.currentTime, 0.5);
  },
  setBossMode(on) { this._mx.boss = !!on; }, // hook for the future boss fights (phase 3); frame() then plays "boss"
  preloadTheme(id) { if (this.isGlide() && this.ctx && id) this._renderTheme(id); },
  _renderTheme(id) {
    const mx = this._mx, G = window.GlideAudio;
    if (mx.cache.has(id)) return Promise.resolve(mx.cache.get(id));
    if (mx.pending[id]) return mx.pending[id];
    const c = this.ctx, mk = (n, l, sr) => c.createBuffer(n, l, sr), t0 = performance.now();
    const SR = Math.min(48000, Math.max(22050, c.sampleRate || 48000)); // feedback1 (t364u "brus i musiken"): render at the context rate; 32 kHz loops were resampled live (linear) and left aliasing hiss
    mx.pending[id] = Promise.all([G.renderTheme(id, "base", SR, mk), G.renderTheme(id, "drive", SR, mk)]).then(([base, drive]) => {
      delete mx.pending[id];
      mx.renderMs.push(Math.round(performance.now() - t0)); if (mx.renderMs.length > 20) mx.renderMs.shift();
      mx.cache.set(id, { base, drive });
      for (const k of Array.from(mx.cache.keys())) { if (mx.cache.size <= 4) break; if (k !== mx.cur && k !== mx.want) mx.cache.delete(k); } // ≤ 4 themes in memory
      return mx.cache.get(id);
    }).catch(() => { delete mx.pending[id]; return null; });
    return mx.pending[id];
  },
  _applyTheme() {
    const mx = this._mx;
    if (!this.isGlide() || !this._musicOk() || !mx.want) { if (mx.node) this._stopTheme(this.paused ? 0.02 : 0.6); return; }
    if (mx.want === mx.cur && mx.node) return;
    const id = mx.want;
    if (mx.cache.has(id)) return this._startTheme(id, mx.cache.get(id));
    this._renderTheme(id).then(b => { if (b && mx.want === id && mx.cur !== id) this._applyTheme(); });
  },
  _startTheme(id, b) {
    const c = this.ctx, mx = this._mx, t = c.currentTime + 0.03, old = mx.node;
    const g = c.createGain(), dg = c.createGain(), bs = c.createBufferSource(), ds = c.createBufferSource();
    bs.buffer = b.base; ds.buffer = b.drive; bs.loop = ds.loop = true;
    dg.gain.value = 0.3 + 0.7 * mx.intensity;
    bs.connect(g); ds.connect(dg); dg.connect(g); g.connect(this._mus);
    const xf = old ? MUSIC_XF : 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + xf);
    bs.start(t); ds.start(t);
    if (old) this._fadeNode(old, MUSIC_XF);
    mx.node = { id, g, dg, bs, ds }; mx.cur = id;
  },
  _fadeNode(n, secs) {
    const t = this.ctx.currentTime;
    try { n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(Math.max(0.0001, n.g.gain.value), t); n.g.gain.exponentialRampToValueAtTime(0.0001, t + secs); n.bs.stop(t + secs + 0.05); n.ds.stop(t + secs + 0.05); } catch (e) {}
  },
  _stopTheme(secs) { const mx = this._mx; if (mx.node && this.ctx) this._fadeNode(mx.node, secs || 0.6); mx.node = null; mx.cur = null; },
  /* per render frame (live only): music state from the game state + warning/wind cues. */
  frame() {
    if (!this.ctx || !this.isGlide() || window.__DW_SIM || S.simMode) return;
    const mx = this._mx, st = S.state, now = this.ctx.currentTime;
    let want = mx.preview ? (mx.preview === "__none__" ? null : mx.preview) : "menu", inten = 0.35;
    if (!mx.preview) {
      const inRun = st === "playing" || st === "countdown" || st === "ready" || st === "paused";
      const ev = window.GlideAudio && GlideAudio.eventThemeId && GlideAudio.eventThemeId();
      if (mx.boss) want = "boss";
      else if (inRun || st === "dying") want = S.runMode === "endless" ? "endless" : window.GlideAudio.themeForEnv(S.envId);
      else if (ev) want = ev;
      if (st === "playing") inten = S.runMode === "endless" ? 0.45 + 0.55 * Math.min(1, S.score / 60) : 0.4 + 0.6 * Math.min(1, S.score / Math.max(1, (S.cfg && S.cfg.target) || 10));
      else if (st === "ready" || st === "countdown") inten = 0.15;
      if (st === "dying" || st === "gameover" || st === "clear" || st === "scoutdone") { // stinger owns the moment, then the menu theme
        if (!mx.endEp) { mx.endEp = 1; mx.holdUntil = now + 2.4; }
        want = now < mx.holdUntil ? null : (ev || "menu");
      } else mx.endEp = 0;
    }
    if (want !== mx.want) this.setTheme(want);
    if (!mx.preview && Math.abs(inten - mx.intensity) > 0.04) this.setIntensity(inten);
    // resume countdown: music held (gate 0) until play continues
    const gate = (st === "countdown" && mx.gate === 0) ? 0 : 1;
    if (gate === 1) mx.gate = 1;
    if (this._mus) { const tg = this._musGain() * gate; if (Math.abs(this._mus.gain.value - tg) > 0.002) this._mus.gain.setTargetAtTime(tg, now, gate ? 0.25 : 0.02); }
    if (st !== "playing") return;
    // rising-edge warnings for obstacles ahead (one cue per edge, never repeated per frame)
    const bx = S.bird.x;
    let laserDone = false;
    for (const ob of S.pipes) {
      if (ob.passed || ob.x + ob.w < bx) continue;
      if (ob.fam === "rock" && ob.warnOn && !ob._aw) { ob._aw = 1; this.play("warnRock"); }
      else if (ob.fam === "blade" && !ob._aw && ob.x < S.W - 10) { ob._aw = 1; this.play("warnSaw"); }
      else if (ob.fam === "laser" && !laserDone && ob.x < S.W) {
        laserDone = true; // only the next laser ahead
        const ph = window.OBSTACLES.laser.phase(ob);
        if (ph === "warn" && ob._aph !== "warn") this.play("warnLaser");
        ob._aph = ph;
      } else if (ob.fam === "wind" && !ob._aw && bx > ob.x) { ob._aw = 1; this.play("wind"); }
    }
    this._ambTick(now, st);
  },
  /* per physics step, live only (called after collisions ⇒ never on the death frame): near-miss */
  nearStep(br) {
    if (S.simMode || !this.isGlide()) return;
    for (const ob of S.pipes) {
      if (ob._anear) continue;
      if (ob.passed) { ob._anear = 1; if (ob._aclr != null && ob._aclr > 0 && ob._aclr < NEAR_PX) this.play("near"); continue; }
      if (S.bird.x + br <= ob.x + 4 || S.bird.x - br >= ob.x + ob.w - 4) continue;
      const mod = window.OBSTACLES[ob.fam];
      const g = mod.gapNow ? mod.gapNow(ob) : { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 };
      const clr = Math.min(S.bird.y - br - (g.top + 3), (g.bot - 3) - (S.bird.y + br));
      ob._aclr = ob._aclr == null ? clr : Math.min(ob._aclr, clr);
    }
  },
  /* Quiet looping ambience (wind/birds/water + weather). Few nodes, started once, cheap in frame(). */
  _ambTick(now, st) {
    if (!this.isGlide() || !this._amb || this.silent() || this.paused || this.musicVol <= 0) { this._ambStop(0.3); return; }
    const inGame = st === "playing" || st === "ready" || st === "countdown" || st === "dying";
    let world = "meadow";
    try { world = String((S && (S.worldKey || (S.world && (S.world.key || S.world.id)) || (S.cfg && S.cfg.worldKey))) || "meadow").split("-")[0]; } catch (e) {}
    let wx = null;
    try { wx = (S && (S.weather || S.wx || (S.world && S.world.weather))) || null; } catch (e) {}
    if (wx) wx = String(wx).toLowerCase();
    if (wx && /rain|storm/.test(wx)) wx = /thunder|storm/.test(wx) ? "storm" : "rain";
    else if (wx && /thunder/.test(wx)) wx = "storm";
    else wx = null;
    const want = inGame ? world : "menu";
    if (want !== this._ambWant || wx !== this._ambWx) this._ambApply(want, wx, now);
    /* occasional bird chirp / thunder — one-shots, not every frame */
    if (inGame && (world === "meadow" || world === "tropic" || world === "sunset") && now >= (this._ambNextChirp || 0)) {
      this._ambNextChirp = now + 2.8 + Math.random() * 3.5;
      try { window.GlideAudio.play(this.ctx, this._amb, "ambBirds", now + 0.01, { soft: 1 }); } catch (e) {}
    }
    if (inGame && wx === "storm" && now >= (this._ambNextThunder || 0)) {
      this._ambNextThunder = now + 8 + Math.random() * 10;
      try { window.GlideAudio.play(this.ctx, this._amb, "wxThunder", now + 0.01, {}); } catch (e) {}
    }
  },
  _ambApply(world, wx, now) {
    const c = this.ctx, G = window.GlideAudio; if (!c || !G) return;
    const wantWind = true;
    const wantWater = world === "tropic";
    const wantRain = wx === "rain" || wx === "storm";
    const start = (name, cue) => {
      if (this._ambLayers[name]) return;
      /* short looped noise beds rendered once from the cue, then looped */
      try {
      } catch (e) {}
      const g = c.createGain(); g.gain.value = 0.0001; g.connect(this._amb);
      /* live: repeat a quiet one-shot as a slow pulse would be CPU-heavy; use looping noise via Glide primitives? 
         We schedule a looping BufferSource from a pre-made quiet bed if present, else a filtered noise loop. */
      const buf = this._ambBuf(name, cue);
      if (!buf) return;
      const bs = c.createBufferSource(); bs.buffer = buf; bs.loop = true;
      bs.connect(g); bs.start(now);
      g.gain.exponentialRampToValueAtTime(name === "rain" ? 0.7 : name === "water" ? 0.55 : 0.45, now + 0.6);
      this._ambLayers[name] = { g, bs };
    };
    const stop = (name) => {
      const L = this._ambLayers[name]; if (!L) return;
      try { L.g.gain.setTargetAtTime(0.0001, now, 0.2); L.bs.stop(now + 0.6); } catch (e) {}
      delete this._ambLayers[name];
    };
    if (wantWind) start("wind", "ambWind"); else stop("wind");
    if (wantWater) start("water", "ambWater"); else stop("water");
    if (wantRain) start("rain", "wxRain"); else stop("rain");
    this._ambWant = world; this._ambWx = wx;
  },
  _ambBuf(name, cue) {
    if (this._ambCache && this._ambCache[name]) return this._ambCache[name];
    this._ambCache = this._ambCache || {};
    try {
      const c = this.ctx, sr = c.sampleRate, N = Math.floor(sr * 2);
      const buf = c.createBuffer(1, N, sr), d = buf.getChannelData(0);
      let s = (name === "rain" ? 0x51ed : name === "water" ? 0xC0DE : 0xA5A5) >>> 0;
      for (let i = 0; i < N; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; d[i] = (s / 4294967296) * 2 - 1; }
      /* very light one-pole shade so beds aren't raw white noise; mid-rich for phones */
      let prev = 0, prev2 = 0, hp = 0, x1 = 0;
      const a = name === "rain" ? 0.12 : name === "water" ? 0.2 : 0.28, a2 = name === "rain" ? 0.5 : 0.22; // feedback1: second pole darkens the bed (no white-noise fizz)
      for (let i = 0; i < N; i++) { prev = prev + a * (d[i] - prev); const x = name === "rain" ? d[i] - prev : prev; hp = x - x1 + 0.995 * hp; x1 = x; prev2 = prev2 + a2 * (hp - prev2); d[i] = prev2 * (name === "rain" ? 0.45 : 1.1); }
      /* fade edges for a seamless loop */
      const fade = Math.floor(sr * 0.04);
      for (let i = 0; i < fade; i++) { const k = i / fade; d[i] *= k; d[N - 1 - i] *= k; }
      for (let i = 0; i < fade; i++) d[i] += d[N - fade + i] * (1 - (i / fade));
      this._ambCache[name] = buf; return buf;
    } catch (e) { return null; }
  },
  _ambStop(secs) {
    const now = this.ctx ? this.ctx.currentTime : 0;
    for (const k of Object.keys(this._ambLayers || {})) {
      const L = this._ambLayers[k];
      try { L.g.gain.setTargetAtTime(0.0001, now, 0.15); L.bs.stop(now + (secs || 0.4)); } catch (e) {}
    }
    this._ambLayers = {}; this._ambWant = null;
  },
  /* sound test (staging Ljudtest): audition any theme/cue regardless of pack */
  previewTheme(id) { this.ensure(); this._mx.preview = id || null; if (!this.isGlide()) return false; this.setTheme(id && id !== "__none__" ? id : null); return true; },
  previewCue(name, opts) { this.ensure(); if (this.silent() || this.paused) return false; this._glide(name, opts, true); return true; }
};
for (const cue of AUDIO_CUES) AudioFX[cue] = function (opts) { this.play(cue, opts); };
/* stor omgång fb: unlock audio on the FIRST interaction anywhere (not only on buttons that call ensure()). Android Chrome
   grants user activation on pointerup/touchend/click (not touchstart), iOS on touchend — listen to all, capture phase,
   passive; keep listening until the context is really "running", then remove. Music then starts via syncMusic/frame. */
(function audioUnlock() {
  const evs = ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "click", "keydown"];
  const h = () => { try { AudioFX.ensure(); const c = AudioFX.ctx; if (c && c.state !== "running" && !AudioFX.paused) { const p = c.resume(); if (p && p.then) p.then(() => { AudioFX.syncMusic(); if (c.state === "running") off(); }).catch(() => {}); } else if (c && c.state === "running") { AudioFX.syncMusic(); off(); } } catch (e) {} };
  const off = () => { for (const e of evs) { try { window.removeEventListener(e, h, true); } catch (er) {} } AudioFX._unlockedAt = Date.now(); };
  try { if (!window.__DW_SIM) for (const e of evs) window.addEventListener(e, h, { capture: true, passive: true }); } catch (e) {}
})();
try {
  document.addEventListener("visibilitychange", () => { if (document.hidden) AudioFX.pause("hidden"); else AudioFX.resume("hidden"); });
  window.addEventListener("pagehide", () => AudioFX.pause("hidden"));
  window.addEventListener("pageshow", () => { if (!document.hidden) AudioFX.resume("hidden"); });
} catch (e) {}
/* ---------- DOM ---------- */
const $ = id => document.getElementById(id);
const canvas = $("gameCanvas"), ctx = canvas.getContext("2d");
const stage = $("stage");
const hud = $("hud"), scoreBig = $("scoreBig"), levelPill = $("levelPill"), progressFill = $("progressFill");
const tutorial = $("tutorial"), tutorialText = $("tutorialText");
const menuOv = $("menuOv"), levelsOv = $("levelsOv"), readyOv = $("readyOv"),
      pauseOv = $("pauseOv"), overOv = $("overOv"), clearOv = $("clearOv"),
      worldsOv = $("worldsOv"), settingsOv = $("settingsOv"),
      dailyOv = $("dailyOv"), birdsOv = $("birdsOv"); // Phase 1A-overlays (kan saknas i äldre tester — guardas)
const flashEl = $("flash"), fadeBlack = $("fadeBlack"), muteBtn = $("muteBtn");

/* ---------- spelstatus ---------- */
const S = {
  state: "menu",       // menu | ready | playing | dying | gameover | clear | paused
  pausedFrom: null,
  level: 1, cfg: levelConfig(1), world: WORLDS.meadow, worldKey: "meadow",
  selectedLevel: 1,
  currentTier: 1,
  levelLocal: 1,
  levelFilterWorld: null,      // vilken värld nivåväljaren visar (null = följ selectedLevel)
  clearIsNewBest: false,       // sätts i levelClear (enbart UI)
  clearIsWorldFinal: false,    // sätts i levelClear (enbart UI)
  clearWorldId: null,          // avklarad värld (för replay-world, enbart UI)
  clearIsMilestone: false,     // endless-milstolpe (enbart UI)
  W: 480, H: 800, dpr: 1, scale: 1, groundH: 92,
  viewH: 800, camY: 0, // Gate B: H=800 är den LOGISKA spelytan (alltid).
  // viewH/camY är endast kamera: bottenankrad (marken alltid synlig),
  // extra himmel ovanför på höga skärmar. All gameplay (band, fysik,
  // spawn, kollision) använder H — aldrig viewH.
  camX: 0, time: 0, ptime: 0, // time = visuell klocka (aldrig i hash); ptime = fysiktid (hashad)
  bird: { x: 150, y: 340, vy: 0, rot: 0, wing: 0, alive: true },
  pipes: [], particles: [], popups: [], clouds: [], trees: [], ambient: [],
  score: 0, best: 0, shake: 0, shakeT: 0, deathT: 0, clearT: 0,
  prevGapY: null, flapLock: 0, playStartT: 0,
  mode: "classic",            // classic = ren skillnad (Phase 0), sky = framtida progression
  runMode: "adventure",       // Gate D: 'adventure' (målbaserad) | 'endless' (oändlig)
  runContinued: false, continueUsed: false, continueReady: false, hardcore: false,
  diff: null,                 // Gate D: endless svårighets-pseudonivå (null = följ S.level)
  overdrive: false,           // Gate D: fortsatt runda efter clear (medaljjakt)
  runSeed: 1, attempt: 0,     // deterministisk sekvens per försök (samma seed ⇒ samma hinder)
  spawnLastFam: null, spawnCount: 0,
  envId: null, prevEnvId: null, envBlend: 1, // premiumsceneri (visual only)
  birdSkin: "sunny", // Phase 1A: utrustad fågel (kosmetik — fysik/hitbox identisk)
  simMode: false, simResult: null // testsele: Sim.run sätter dessa (inga sidoeffekter då)
};
S.bird.x = S.W * TUNE.birdXfrac;

function setLevel(n) {
  S.level = n;
  S.cfg = levelConfig(n, { tier: ACTIVE_LEVEL_TIER });
  S.currentTier = ACTIVE_LEVEL_TIER;
  S.levelLocal = S.cfg.localLevel || n;
  S.worldKey = S.cfg.world;
  S.world = WORLDS[S.worldKey];
  S.best = store.bestFor(S.mode, n);
  S.bird.x = S.W * TUNE.birdXfrac;
  buildDecor();
  // premiumsceneri (visual only — deterministiskt per nivå, ingen RNG)
  if (window.Worlds) {
    const eid = Worlds.selectEnv(S.levelLocal, S.worldKey);
    if (S.envId && eid !== S.envId) { S.prevEnvId = S.envId; S.envBlend = 0; }
    else if (!S.envId) { S.prevEnvId = null; S.envBlend = 1; }
    S.envId = eid;
  }
}

/* ---------- dekorationer ---------- */
function buildDecor() {
  S.clouds = [];
  for (let i = 0; i < 8; i++) {
    S.clouds.push({ x: hash(i * 3 + S.level) * 900 - 200, y: 40 + hash(i * 7 + 1) * 260,
      s: 0.6 + hash(i * 13) * 0.9, v: 6 + hash(i * 29) * 14 });
  }
  // främre molnlager (närmast kameran — 2.5D-djup, enbart dekor)
  S.cloudsFront = [];
  for (let i = 0; i < 4; i++) {
    S.cloudsFront.push({ x: hash(i * 7 + S.level * 3 + 99) * 900 - 200, y: 150 + hash(i * 17 + 5) * 300,
      s: 1.1 + hash(i * 23) * 1.1, v: 14 + hash(i * 41) * 18 });
  }
  S.trees = [];
  const span = 2600;
  for (let i = 0; i < 14; i++) {
    S.trees.push({ x: (i / 14) * span + hash(i * 5 + S.level * 11) * 90,
      s: 0.75 + hash(i * 17) * 0.6, v: hash(i * 31) });
  }
  S.ambient = [];
  const n = 42;
  for (let i = 0; i < n; i++) {
    S.ambient.push({ x: Math.random() * S.W, y: rand(S.camY, S.H), // Gate B: täck hela kameraremsan
      s: rand(1, 3.2), ph: rand(0, TAU), sp: rand(12, 55) });
  }
}

/* ---------- canvas-storlek (Gate B: logisk spelplan + kamera) ---------- */
function resize() {
  const r = stage.getBoundingClientRect();
  // A2 (P0-2): använd elementets verkliga mått (tidigare min 280×420 ⇒ förvrängd canvas på korta skärmar)
  const cssW = Math.max(1, r.width), cssH = Math.max(1, r.height);
  // A9: DPR-tak 2, sänks adaptivt (2 → 1.5 → 1) om bildrutorna är för långsamma (se perfGovernor)
  S.dpr = Math.min(S.dprCap || 2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(cssW * S.dpr));
  canvas.height = Math.max(1, Math.round(cssH * S.dpr));
  S.H = 800; // logisk spelplan — ändras ALDRIG med skärm (samma seed ⇒ samma sekvens)
  // A2: "contain" — hela den logiska planen 480×800 syns ALLTID (förut skalades efter bredd och toppen
  // klipptes på datorer/liggande). Överskott i höjd = extra himmel ovanför (bottenankrad kamera),
  // överskott i bredd = centrerad plan med maskade sidomarginaler (offX).
  S.scale = Math.min(canvas.width / S.W, canvas.height / S.H);
  S.viewW = canvas.width / S.scale;
  S.offX = (S.viewW - S.W) / 2;
  S.viewH = canvas.height / S.scale;
  S.camY = S.H - S.viewH; // alltid <= 0 (negativ = extra himmel)
  S.bird.x = S.W * TUNE.birdXfrac;
  // Gate C: pausa säkert vid väsentlig vyändring mitt i en runda (aldrig instant death).
  try {
    const cw = Math.round(cssW), chh = Math.round(cssH);
    if (S.state === "playing" && window.__lastView &&
        (Math.abs(cw - window.__lastView.w) > 40 || Math.abs(chh - window.__lastView.h) > 40)) {
      doPause();
    }
    window.__lastView = { w: cw, h: chh };
  } catch (e) {}
  syncRotateVeil();
  try { if (typeof R3D !== "undefined" && R3D.active) r3dResize(); } catch (e) {} // B-11 3D path (no-op in 2D)
}
/* A2: rotationsspärr. Telefon (touch) i liggande läge med låg höjd ⇒ blockerande ruta, rundan pausas
   och kan inte startas förrän enheten är stående igen. Ingen "Fortsätt ändå" (gav halv skärm).
   Datorer/surfplattor blockeras aldrig — där syns hela planen tack vare "contain"-skalningen. */
let _veilDismiss = false; // behålls för bakåtkompatibilitet (ingen knapp sätter den längre)
function isTouchDevice() {
  try { return (window.matchMedia && matchMedia("(pointer: coarse)").matches) || (navigator.maxTouchPoints | 0) > 0; } catch (e) { return false; }
}
function rotateBlocked() {
  try { return isTouchDevice() && window.innerWidth > window.innerHeight && window.innerHeight < 520; } catch (e) { return false; }
}
function syncRotateVeil() {
  try {
    const el = document.getElementById("rotateVeil");
    const blocked = rotateBlocked();
    S.rotateBlocked = blocked;
    if (blocked && (S.state === "playing" || S.state === "countdown")) doPause();
    if (!el) return;
    el.hidden = !blocked;
  } catch (e) {}
}
window.addEventListener("resize", resize);
/* A8 (P1-7): pausa vid flikbyte, fönsterfokus-tapp (notis, kontrollcenter, klick utanför iframe)
   och pagehide (bfcache/stängning). Flikbyte dödar aldrig. */
function autoPause() { if (S.state === "playing" || S.state === "countdown") doPause(); }
document.addEventListener("visibilitychange", () => { if (document.hidden) autoPause(); });
window.addEventListener("blur", autoPause);
window.addEventListener("pagehide", () => {
  // Persist a started Daily attempt before the page is hidden/unloaded. The run id makes this idempotent.
  try { if (typeof Daily !== "undefined" && Daily && Daily.markInterrupted) Daily.markInterrupted("pagehide"); } catch (e) {}
  try { if (window.Econ && Econ.flush) Econ.flush(); } catch (e) {}
  autoPause();
});

/* ---------- UI-hjälp ---------- */
function hideAll() {
  [menuOv, levelsOv, worldsOv, readyOv, pauseOv, overOv, clearOv, settingsOv, dailyOv, birdsOv, document.getElementById("courseOv"), document.getElementById("scoutOv"), document.getElementById("hardcoreOv"), document.getElementById("tierOv"), document.getElementById("recordsOv"), document.getElementById("challengeOv"), document.getElementById("eventOv")].forEach(o => { if (o) o.hidden = true; });
  tutorial.hidden = true;
}
function showMenu() {
  if (S.runMode === "hardcore") Hardcore.exit();
  if (S.runMode === "event") Events.exit(); // säsongsevent: one-life flag never leaks
  resetCrashMarks();
  // Leaving the continuation-ready card cancels the reservation without charging Coins.
  try { if (window.SaveV2 && SaveV2.cancelContinue) SaveV2.cancelContinue(Econ.runId); } catch (e) {}
  if (S.continueReady) {
    S.continueReady = false; S.continueUsed = false; S.runContinued = false;
    Econ.runContinued = false; Econ.runContinueUsed = false;
  }
  Econ.flush(); // Gate C: spara ev. buffrade Coins innan vyn byts
  try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
  S.state = "menu";
  hideAll(); menuOv.hidden = false; hud.hidden = true;
  try { if (typeof MenuV2 !== "undefined") MenuV2.closeSheet(true); } catch (e) {}
  refreshMenu();
  try { if (window.MenuSplash) MenuSplash.roll(); } catch (e) {}
}
function refreshMenu() {
  const sel = S.selectedLevel;
  $("menuBest").textContent = store.bestFor(S.mode, sel);
  if ($("menuUnlocked")) $("menuUnlocked").textContent = store.unlocked;
  const b = store.bestFor(S.mode, sel), t = levelConfig(sel).target;
  if ($("menuMedal")) $("menuMedal").textContent = medalFor(b, t);
  const selDef = Progress.worldDefForLevel(sel), selLocal = sel - selDef.start + 1;
  $("playBtn").innerHTML = I18N.t("play_level", { n: (selDef.start > 1 ? WORLD_INFO[selDef.id].icon + " " : "") + selLocal });
  $("menuPill").textContent = I18N.t("menu_pill", { n: selLocal });
  const tuChip = $("menuTestUnlock"); if (tuChip) { tuChip.hidden = !TEST_UNLOCK; tuChip.textContent = I18N.t("test_unlock_badge"); }
  try {
    if ($("endlessBtn")) $("endlessBtn").innerHTML = I18N.t("endless_btn");
    if ($("endlessBestLine")) $("endlessBestLine").innerHTML =
      I18N.t("endless_best_line", { m: "Classic", n: store.endlessBest("classic") });
  } catch (e) {}
  Econ.refreshFeatherUI(); // Phase 1A: balans + dagbelöningsprick
  try { Events.refreshMenu(); } catch (e) {} // säsongsevent: banderoll ovanför SPELA
  try { Daily.menuButton(); } catch (e) {} // idea 5: today's course entry
  try {
    const wsel = WORLD_INFO[worldForLevel(sel)];
    if (wsel && $("menuSubtitle")) $("menuSubtitle").textContent = I18N.t("menu_subtitle", { name: wsel.name, icon: wsel.icon, tag: wsel.tag });
  } catch (e) {}
  syncModeBtns();
  try { applyShopTheme(); } catch (e) {}
  try { dwRefreshMenuChrome(); } catch (e) {} // premium pass: icon set + short labels (presentation only)
  try { if (typeof MenuV2 !== "undefined") MenuV2.refresh(); } catch (e) {} // Menu v2 (mockup): top bar, SPELA, tiles, nav
  try { if (window.MenuSplash) MenuSplash.sync(); } catch (e) {}
}
function medalFor(score, target) {
  if (score >= target) return "🏆";
  const r = target ? score / target : 0;
  if (r >= 0.7) return "🥇";
  if (r >= 0.4) return "🥈";
  if (r >= 0.2) return "🥉";
  return "—";
}
function medalEmoji(score, target) {
  const m = medalFor(score, target);
  return m === "—" ? "🐣" : m;
}

/* Tips-pool — via I18N (sv identiska med tidigare strängar). */
function tipsPool() { return I18N.tips(); }
const TIPS = [
  "Tips: flaxa lite tidigare än du tror!",
  "Tips: håll fågeln i mitten av öppningen.",
  "Tips: korta, lugna tryck är bäst.",
  "Tips: andas ut — nivå 1 är gjord för att lyckas!",
  "Tips: sikta på öppningens mitt, inte kanten."
];

function showReady(level, seedOverride, tierOverride, forceTier) {
  let want = tierOverride != null ? tierOverride : (S.currentTier || 1);
  // stor polish t309u: ★★ after ★, ★★★ after ★★ — also for retries, playBtn and challenge links.
  // DipwingStars.canSelect is already true in the test-unlock overlay; records still use realCanSelect.
  try {
    if (forceTier) throw 0; // ?modes=1: Hardcore-resans varv bestämmer ★-nivån (inte kampanjens upplåsning); utan flagga oförändrat
    const def = Progress.worldDefForLevel(level);
    const local = level - def.start + 1;
    if (window.DipwingStars && !DipwingStars.canSelect(def.id, local, want)) want = DipwingStars.canSelect(def.id, local, 2) ? 2 : 1;
  } catch (e) {}
  setLevelTier(want);
  setLevel(level);
  S.runMode = "adventure"; S.diff = (S.cfg && S.cfg.dlv) || S.levelLocal || level; S.overdrive = false; S.odBaseTarget = null; // Gate D
  syncCrashMarksLevel(level); // after runMode: the stain key is level + tier
  resetCrashMarkDistance(); // ny attempt: tidigare märken placeras om från banstart
  S.continueReady = false; S.state = "ready"; S.hardcore = false; // Hardcore Expedition never leaks into the campaign
  if ($("continueReadyCostNote")) $("continueReadyCostNote").hidden = true;
  S.score = 0; S.pipes = []; S.particles = []; S.popups = [];
  S.camX = 0; S.shake = 0; S.prevGapY = null; // Gate A: null = mittenstart (0 kläms mot taket)
  S.ptime = 0; S.__stepIdx = 0; LIVE_ACC.acc = 0; // Gate B: fryst fysikklocka per försök
  S.spawnLastFam = null; S.spawnCount = 0; S.simResult = null;
  // nytt försök ⇒ ny deterministisk sekvens (loggas för replay/daglig utmaning)
  S.attempt++;
  const forcedSeed = window.GAME_BUILD && GAME_BUILD.testHooks === true && seedOverride != null ? Number(seedOverride) : NaN;
  S.runSeed = Number.isFinite(forcedSeed) ? (forcedSeed >>> 0) : (S.runMode === "adventure" && Number.isFinite(S.cfg.seed)
    ? (S.cfg.seed >>> 0)
    : ((((Math.random() * 0xFFFFFFFF) >>> 0) ^ (S.attempt * 2654435761) ^ (S.level * 40503)) >>> 0));
  S.lastOfficialSeed = S.runSeed; // E9: the scout run can replay exactly this course
  window.RNG.reset(S.runSeed);
  if (window.Creeps) Creeps.reset(S.runSeed, S.cfg);
  try {
    if (window.GapsSocial) {
      const run = { mode: S.runMode === "daily" ? "daily" : (S.runMode === "endless" ? "endless" : "adventure"),
        level: S.level | 0, tier: S.currentTier || window.ACTIVE_LEVEL_TIER || 1, seed: S.runSeed >>> 0,
        date: (S.dailyInfo && S.dailyInfo.date) || null, world: S.worldKey || S.mode };
      GapsSocial.beginRecord(run);
      GapsSocial.loadGhostFor(run);
    }
  } catch (e) {}
  resetBird();
  Econ.resetRun(); // Phase 1A: nollställ försöksräknare för fjädrar
  hideAll(); readyOv.hidden = false; hud.hidden = false;
  updateHUD();
  const wi = WORLD_INFO[S.worldKey];
  $("readyPill").innerHTML = I18N.t("ready_pill", { icon: wi.icon, n: S.levelLocal || level, name: wi.name }) + " · " + tierBadgeHTML(S.currentTier, false, true);
  if ((S.levelLocal || level) === 1) {
    $("readyTitle").textContent = I18N.t("ready_l1_title");
    $("readyDesc").innerHTML = I18N.t("ready_l1_desc");
  } else {
    const c = S.cfg;
    const mov = c.oscAmp > 0 ? I18N.t("ready_mov") : "";
    $("readyTitle").textContent = I18N.t("ready_title", { n: S.levelLocal || level, name: wi.name, icon: wi.icon });
    $("readyDesc").innerHTML = I18N.t("ready_desc", { t: c.target, g: Math.round(c.gap), mov });
  }
  const intro = window.Director.describe(S.levelLocal || level, S);
  if (intro) $("readyDesc").innerHTML += "<br><b>" + intro + "</b>";
  if (window.thermalsActive && thermalsActive(S)) $("readyDesc").innerHTML += "<br>" + I18N.t("ready_thermals"); // round 3 idea 1
  $("readyDesc").innerHTML += I18N.t("ready_mode_line", {
    m: I18N.t(S.mode === "sky" ? (window.THERMALS_ON ? "mode_sky_th" : "mode_sky") : "mode_classic"), s: S.runSeed });
  $("readyBtn").innerHTML = I18N.t("ready_btn", { n: S.levelLocal || level });
  const sb = $("scoutBtn"); if (sb) { sb.hidden = !Scout.offered(level); sb.innerHTML = I18N.t("scout_btn"); }
  tutorial.hidden = true; // visas först under flygning (nivå 1), så det inte krockar med kortet
  showCoachTip(S.levelLocal || level); // endast introduktionsnivåerna får ett kort, icke-skymmande familjetips
  syncAirLegend();
}
/* windRules legend (L8–10 / Endless diff 8–10 while the flag is on): one visual language for air. */
function syncAirLegend() {
  const on = !!(window.Director && Director.windRulesActive && Director.windRulesActive(S));
  for (const id of ["airLegendReady", "airLegendPause"]) {
    const el = document.getElementById(id); if (!el) continue;
    el.hidden = !on; if (!on) continue;
    el.innerHTML = '<b>' + I18N.t("air_legend_title") + '</b><br><span style="color:#13a57c;font-weight:800">▲</span> ' + I18N.t("air_legend_lift") +
      '<br><span style="color:#d9831a;font-weight:800">▼</span> ' + I18N.t("air_legend_push") + '<br>' + I18N.t("air_legend_rule");
  }
}

/* ============================================================
   Gate D: ENDLESS — separat oändligt läge (egen rekordtabell).
   Samma fysik, samma Director, samma grindar. Ingen mållinje:
   rundan slutar vid krasch. Svårighet (S.diff) och värld växer med poäng.
   ============================================================ */
function endlessCfg(score) {
  const dl = Math.min(1 + Math.floor(Math.max(0, score) / 10), 50);
  const c = levelConfig(dl, { endless: true }); // round 3: the late-curve rhythm is for the campaign only
  c.target = Infinity; c.endless = true; c.dl = dl;
  return c;
}
function setEndless() {
  S.runMode = "endless"; S.overdrive = false;
  S.level = 0; S.diff = 1;
  S.cfg = endlessCfg(0);
  S.worldKey = worldForLevel(1); S.world = WORLDS[S.worldKey];
  S.best = store.endlessBest(S.mode);
  S.bird.x = S.W * TUNE.birdXfrac;
  buildDecor();
  if (window.Worlds) {
    const eid = Worlds.selectEnv(1, S.worldKey);
    if (S.envId && eid !== S.envId) { S.prevEnvId = S.envId; S.envBlend = 0; }
    else if (!S.envId) { S.prevEnvId = null; S.envBlend = 1; }
    S.envId = eid;
  }
}
function showEndless(seedOverride) {
  setEndless(); S.hardcore = false;
  resetCrashMarks();
  S.state = "ready"; S.continueReady = false;
  S.score = 0; S.pipes = []; S.particles = []; S.popups = [];
  S.camX = 0; S.shake = 0; S.prevGapY = null;
  S.ptime = 0; S.__stepIdx = 0; LIVE_ACC.acc = 0;
  S.spawnLastFam = null; S.spawnCount = 0; S.simResult = null;
  S.attempt++;
  S.runSeed = (seedOverride != null && seedOverride !== "")
    ? (seedOverride >>> 0)
    : (((Math.random() * 0xFFFFFFFF) >>> 0) ^ (S.attempt * 2654435761) ^ 0xE1414) >>> 0;
  window.RNG.reset(S.runSeed); if (window.Creeps) Creeps.reset(S.runSeed, S.cfg);
  resetBird();
  Econ.resetRun();
  try {
    if (window.GapsSocial) {
      const run = { mode: "endless", seed: S.runSeed >>> 0, world: S.mode || "classic" };
      GapsSocial.beginRecord(run);
      GapsSocial.loadGhostFor(run);
    }
  } catch (e) {}
  hideAll(); readyOv.hidden = false; hud.hidden = false;
  updateHUD();
  const eb = store.endlessBest(S.mode);
  $("readyPill").textContent = I18N.t("endless_pill");
  $("readyTitle").textContent = I18N.t("endless_ready_title");
  $("readyDesc").innerHTML = I18N.t("endless_ready_desc", { b: eb, m: S.mode === "sky" ? "SKY" : "Classic" });
  $("readyDesc").innerHTML += I18N.t("ready_mode_line", {
    m: I18N.t(S.mode === "sky" ? (window.THERMALS_ON ? "mode_sky_th" : "mode_sky") : "mode_classic"), s: S.runSeed });
  $("readyBtn").innerHTML = I18N.t("endless_start_btn");
  if ($("scoutBtn")) $("scoutBtn").hidden = true;
  hideCoachTip(false);
  syncAirLegend();
}
/* Växer med poängen: svårighet var 10:e, ny värld var 12:e hinder. */
function refreshEndless() {
  const dl = Math.min(1 + Math.floor(S.score / 10), 50);
  S.diff = dl;
  S.cfg = endlessCfg(S.score);
  const wk = worldForLevel(1 + Math.floor(S.score / 12));
  if (wk !== S.worldKey) {
    S.worldKey = wk; S.world = WORLDS[wk];
    if (window.Worlds) {
      const eid = Worlds.selectEnv(dl, wk);
      if (S.envId && eid !== S.envId) { S.prevEnvId = S.envId; S.envBlend = 0; }
      S.envId = eid;
    }
    if (window.Analytics) Analytics.emit("endless_world", { score: S.score, world: wk, mode: S.mode });
  }
}
/* Overdrive: fortsätt samma adventure-runda efter clear för medaljjakt.
   Ingen andra clear — krasch avslutar med marginal. */
function resumeOverdrive() {
  if (S.state !== "clear" || S.runMode !== "adventure") return;
  Econ.flush();
  hideAll(); hud.hidden = false;
  S.state = "playing"; S.overdrive = true;
  // A1 (P0-1): målet behålls (S.odBaseTarget) — tidigare sattes target = Infinity,
  // vilket gav 0 stjärnor, "Infinity (+0)", inget rekord och tappad ramp-fart.
  // Ingen andra clear: stepPlaying hoppar över levelClear när S.overdrive är sant.
  S.odBaseTarget = S.cfg.target;
  AudioFX.ensure(); AudioFX.click();
  hideCoachTip(true);
  S.popups.push({ x: S.W / 2, y: S.H * 0.3, t: 0, txt: "🔥 OVERDRIVE" });
  if (window.Analytics) Analytics.emit("overdrive", { level: S.level, mode: S.mode });
}

function startPlaying() {
  if (S.state !== "ready") return;
  clearCrashImpact();
  if (S.rotateBlocked) return; // A2: rotationsspärr
  const resumedCalmly = !!S.continueReady;
  if (resumedCalmly) {
    // Keep pendingCont until this explicit start tap. A menu choice or reload cancels it for free.
    const committed = window.SaveV2 && SaveV2.commitContinue ? SaveV2.commitContinue(Econ.runId) : { ok: false, reason: "save-unavailable" };
    if (!committed.ok) {
      try { Econ.refreshFeatherUI(); } catch (e) {}
      try { if (window.SaveV2 && SaveV2.cancelContinue) SaveV2.cancelContinue(Econ.runId); } catch (e) {}
      S.continueReady = false; S.continueUsed = false; S.runContinued = false;
      Econ.runContinued = false; Econ.runContinueUsed = false;
      syncModeBtns(); showGameOver(); return;
    }
    S.runContinued = true; S.continueUsed = true;
    Econ.runContinued = true; Econ.runContinueUsed = true;
    if (S.runMode === "daily") S.dailyEnded = false; // allow the resumed attempt to record continued-complete
    Econ.refreshFeatherUI();
  }
  S.continueReady = false;
  if ($("continueReadyCostNote")) $("continueReadyCostNote").hidden = true;
  try { if (window.SaveV2 && SaveV2.markShopPurchasesUsed) SaveV2.markShopPurchasesUsed(); } catch (e) {}
  S.state = "playing";
  S.playStartT = S.time;
  AudioFX.levelStart(); // v2 (glide only)
  if (S.runMode === "daily") Daily.onStart(); // fixed start state ⇒ receipt replays exactly in Sim; seed not logged
  else console.log("[dipwing] run seed " + S.runSeed + " level " + S.level + " mode " + S.mode);
  hideAll(); hud.hidden = false;
  // instruktion under flygning på nivå 1 (försvinner efter 3 poäng / 8 sek)
  if (S.level === 1 && S.runMode !== "daily") {
    tutorialText.innerHTML = I18N.t("tutorial_l1");
    tutorial.hidden = false;
  }
  hideCoachTip(true); // coachen har gjort sitt när spelet startar
  if (window.Analytics && S.runMode !== "daily" && S.runMode !== "scout") Analytics.emit("level_start", { level: S.level, mode: S.mode, seed: S.runSeed });
  if (!resumedCalmly) flap();
}

function updateHUD() {
  if (scoreBig.textContent !== String(S.score)) {
    scoreBig.textContent = S.score;
    /* Subtle pulse is owned by FeedbackFX.pass; the old scale-1.3 pop blocked the view. */
  }
  if (S.runMode === "daily") { // idea 5
    levelPill.textContent = I18N.t("course_hud", { s: S.score, n: S.cfg.target });
    progressFill.style.width = clamp(S.score / S.cfg.target * 100, 0, 100) + "%";
    return;
  }
  if (S.runMode === "event") { Events.hud(); return; } // säsongsevent
  if (S.runMode === "hardcore") {
    levelPill.innerHTML = '<span class="hc-mark" aria-hidden="true">⚡</span> ' + I18N.t("hc_hud", { s: Hardcore.section(S.score), n: Hardcore.SECTIONS, p: S.score, t: S.cfg.target });
    progressFill.style.width = clamp(S.score / S.cfg.target * 100, 0, 100) + "%";
    return;
  }
  if (S.runMode === "scout") { // E9: practice is always labelled
    levelPill.textContent = I18N.t("scout_hud", { s: S.score, n: S.cfg.target });
    progressFill.style.width = clamp(S.score / S.cfg.target * 100, 0, 100) + "%";
    return;
  }
  if (S.runMode === "endless") { // Gate D: visa världsfärd, inget mål
    levelPill.textContent = I18N.t("endless_hud", { s: S.score });
    progressFill.style.width = ((S.score % 12) / 12 * 100) + "%";
    return;
  }
  if (S.overdrive) { // A1: visa marginal i stället för "mål" under overdrive
    levelPill.textContent = I18N.t("hud_overdrive", { n: S.level, m: Math.max(0, S.score - S.cfg.target) });
    progressFill.style.width = clamp(Math.max(0, S.score - S.cfg.target) / 12 * 100, 0, 100) + "%";
    return;
  }
  levelPill.innerHTML = I18N.t("hud_level", { n: S.levelLocal || S.level, t: S.cfg.target, sky: "" }) + " " + tierBadgeHTML(S.currentTier || ACTIVE_LEVEL_TIER, false, true).replace(' compact"', ' compact icon-only"');
  progressFill.style.width = clamp(S.score / S.cfg.target * 100, 0, 100) + "%";
}

/* Sky är borttaget ur produktens menyer. Tidigare Sky-sparningar lämnas orörda,
   men alla nya rundor använder Classic. */
function setMode(m) {
  const changed = S.mode !== "classic";
  S.mode = "classic";
  S.best = store.bestFor("classic", S.level);
  syncModeBtns();
  if (changed && window.Analytics) Analytics.emit("mode_change", { mode: "classic" });
  if (S.state === "menu") refreshMenu();
  try { if (levelsOv && !levelsOv.hidden) renderLevelGrid(); } catch (e) {}
}
function syncModeBtns() {
  for (const id of ["modeClassicBtn", "modeClassicBtn2"]) {
    const el = $(id); if (!el) continue;
    el.hidden = !!S.continueReady && id === "modeClassicBtn2";
    el.classList.add("active-mode");
    el.setAttribute("aria-pressed", "true");
  }
}

function doPause() {
  if (S.state !== "playing" && S.state !== "ready" && S.state !== "countdown") return;
  Econ.flush(); // Gate C: spara buffert vid paus
  S.pausedFrom = S.state === "countdown" ? "playing" : S.state;
  S.state = "paused";
  AudioFX.gamePause(); // v2: hard silence while paused (no auto-resume on a visible tab)
  syncAirLegend();
  hideCountdown();
  hideAll(); pauseOv.hidden = false;
}
/* A8 (P1-7): 3-2-1 innan spelet fortsätter. Världen står still; tryck ignoreras. */
const COUNTDOWN_S = 3;
function showCountdownNum(n) {
  const el = document.getElementById("countdown"); if (!el) return;
  if (el.textContent !== String(n)) {
    el.textContent = String(n);
    AudioFX.countdown({ n }); // v2 (glide only): motif tick per number
    if (!reducedMotion()) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }
  }
  el.hidden = false;
}
function hideCountdown() { const el = document.getElementById("countdown"); if (el) el.hidden = true; }
function doResume() {
  if (S.state !== "paused") return;
  const to = S.pausedFrom || "playing";
  hideAll();
  hud.hidden = false;
  if (to === "ready") { S.state = "ready"; readyOv.hidden = false; AudioFX.gameResume(); return; }
  if (S.rotateBlocked) { S.state = "paused"; pauseOv.hidden = false; return; }
  AudioFX.gameResume(); // countdown ticks only; music returns when play continues
  S.state = "countdown"; S.countdownT = COUNTDOWN_S;
  showCountdownNum(COUNTDOWN_S);
}

function gameOver(hitGround) {
  if (S.state !== "playing") return;
  if (S.simMode) { S.simResult = S.simResult || (hitGround ? "crash-ground" : "crash"); return; }
  S.state = "dying";
  S.deathT = 0;
  if (S.runMode === "daily") S.dailyDeathHash = Sim.hash(); // receipt hash is taken at the crash moment, before the fall animation (Daily.end runs later, at game over)
  AudioFX.hit();
  try { if (window.GapsHaptics) GapsHaptics.play("crash"); } catch (e) {}
  flash(0.7);
  if (!reducedMotion()) { S.shake = 14; S.shakeT = 0.45; } // a11y: ingen skakning i reducerat läge
  burst(S.bird.x, S.bird.y, 14, true);
  S.lastKiller = crashKiller(hitGround); // live only (Sim returned above)
  addCrashMark(S.bird.x, S.bird.y, hitGround); // camera-anchored visual trace; never enters sim-core
  try { setCrashImpact(S.bird.x, S.bird.y, hitGround); } catch (e) {} // stor omgång fb: impact splat + flying feathers (presentation)
  if (!hitGround) AudioFX.fall();
  tutorial.hidden = true;
}

function showGameOver() {
  settleCrashMarks(); // avsluta eventuella visuella fall när game-over-vyn visas
  S.state = "gameover";
  AudioFX.gameOver(); // v2 (glide only): game-over stinger; a new record replaces it below
  Econ.flush(); // Gate C: krasch sparar intjänade Coins (ingen bonus vid krasch)
  qpRunEnd(false); // quests/profil (?qp=1 only; no-op otherwise)
  socRunEnd(false); // klubb/vänner (?social=1 only; räknas bara slutförda rundor)
  if (modesRunEnd(false)) return; // spellägen (?modes=1 only; always false otherwise)
  if (S.runMode === "hardcore") { // Hardcore Expedition: ett liv, aldrig fortsättning
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
    return Hardcore.over(false);
  }
  if (S.runMode === "event") { // säsongsevent: ett liv, egen resultatvy
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
    return Events.over(false);
  }
  if (S.runMode === "daily" && !S.dailyEnded) Daily.end(false);
  if (S.runMode === "endless") return showEndlessOver();
  if (S.overdrive) return showOverdriveOver(); // Overdrive flow intentionally unchanged
  if (S.runContinued || S.continueUsed || S.hardcore || S.runMode === "hardcore" || S.runMode === "scout") {
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
  }
  const isBest = (S.runContinued || S.runMode === "daily" || tuSandboxRun()) ? false : store.setBestFor(S.mode, S.level, S.score);
  hideAll(); overOv.hidden = false; hud.hidden = true;
  $("overScore").textContent = S.score;
  $("overBest").textContent = (S.runMode === "daily" ? ((Daily.load().best && Daily.load().best.score) || 0) : store.bestFor(S.mode, S.level)) + (isBest ? I18N.t("new_best") : "") + (S.runContinued ? " ⟲" : "");
  $("overTarget").textContent = S.runMode === "daily" ? S.dailyInfo.target : S.cfg.target;
  if ($("overScoutBtn")) $("overScoutBtn").hidden = !Scout.offered(S.level); // E9: optional, never pushed
  $("medal").textContent = medalEmoji(S.score, S.cfg.target);
  $("overKicker").textContent = S.score >= S.cfg.target * 0.7 ? I18N.t("over_kicker_close") : I18N.t("over_kicker_over");
  $("overTitle").textContent = S.score === 0 ? I18N.t("over_title_0") : S.score >= 7 && S.level === 1 ? I18N.t("over_title_good") : I18N.t("over_title_bad");
  showCrashQuote($("overQuote"));
  const overTier = $("overTierBadge");
  if (overTier) {
    const showTier = S.runMode === "adventure";
    overTier.hidden = !showTier;
    overTier.innerHTML = showTier ? tierBadgeHTML(S.currentTier || ACTIVE_LEVEL_TIER, false, false) : "";
  }
  const _tips = tipsPool();
  $("overTip").textContent = _tips[Math.floor(Math.random() * _tips.length)];
  $("overTip").hidden = !introTipsAllowed(); // tips only in the intro levels (stor omgång)
  /* Phase 1A: visa sparade fjädrar från försöket (ingen bonus vid krasch). */
  S.overEarned = Econ.runEarned;
  try {
    const oe = $("overEarned");
    if (oe) {
      if (S.overEarned > 0) { oe.hidden = false; oe.textContent = I18N.t("over_earned", { n: S.overEarned }); }
      else oe.hidden = true;
    }
  } catch (e) {}
  syncContinueUI();
  try { if (window.GapsSocial) GapsSocial.commitIfBest(); } catch (e) {}
  try { if (window.GapsUI) GapsUI.showNextGoal("overNextGoal"); } catch (e) {}
  if (window.Analytics) Analytics.emit("crash", { level: S.level, score: S.score, mode: S.mode, continued: !!S.runContinued });
  if (window.Analytics && S.overEarned > 0) Analytics.emit("feather_run", { level: S.level, mode: S.mode,
    result: "crash", pipes: Econ.runPipes, pipeFeathers: S.overEarned, bonus: 0, earned: S.overEarned });
}
function syncContinueUI() {
  const film = $("continueFilmBtn"), coin = $("continueCoinBtn"), bal = $("continueBalance"), status = $("continueStatus"), dbl = $("doubleRunBtn");
  const doubleClaimed = !!(window.SaveV2 && SaveV2.hasRunDoubleClaim && SaveV2.hasRunDoubleClaim(Econ.runId));
  const blocked = !!(S.hardcore || S.runMode === "hardcore" || S.runMode === "scout" || S.continueUsed || doubleClaimed);
  const canStub = window.ADS_MODE === "stub" && window.GAME_BUILD && GAME_BUILD.testHooks === true;
  if (film) { film.hidden = !canStub || blocked; film.textContent = canStub ? I18N.t("continue_watch_film") + " · " + I18N.t("test_mode_no_real_ad") : ""; }
  const price = Number(ECON.currency && ECON.currency.continueCost) || 0;
  const balance = window.SaveV2 ? SaveV2.getCoins() : 0;
  if (coin) { coin.hidden = blocked; coin.disabled = balance < price; coin.textContent = (document.documentElement.lang === "en" ? "Continue · " : "Fortsätt · ") + price + " C"; }
  if (bal) bal.textContent = (document.documentElement.lang === "en" ? "Balance: " : "Saldo: ") + balance + " C" + (S.runContinued ? " · ⟲" : "");
  if (status) status.textContent = blocked ? (doubleClaimed ? (document.documentElement.lang === "en" ? "Round doubled · restart to fly again" : "Rundans Coins dubblerade · starta om för att flyga igen") : S.runContinued ? (document.documentElement.lang === "en" ? "Continued run ⟲ · another continue is unavailable" : "Fortsatt runda ⟲ · ingen andra fortsättning") : "") : "";
  eggsContinueGate(coin, status, blocked); // Boet (?eggs=1 only): Coins från sålda fåglar betalar aldrig fortsättning (D3)
  if (dbl) { dbl.hidden = !canStub || !(Econ.runEarned > 0) || S.state === "playing" || S.state === "dying" || S.hardcore || S.runMode === "hardcore" || S.runMode === "scout" || doubleClaimed; dbl.textContent = I18N.t("double_run_coins"); }
}
function continueAfterCrash(method) {
  if (S.hardcore || S.runMode === "hardcore" || S.runMode === "scout" || S.continueUsed || !Econ.runId || (SaveV2.hasRunDoubleClaim && SaveV2.hasRunDoubleClaim(Econ.runId))) return { ok: false, reason: "blocked" };
  if (method === "coins" && eggsContinueBlocked()) { syncContinueUI(); return { ok: false, reason: "sale-coins" }; } // Boet (?eggs=1 only, D3)
  const prep = SaveV2.prepareContinue(Econ.runId, method);
  if (!prep.ok) { const st = $("continueStatus"); if (st) st.textContent = prep.reason === "funds" ? (document.documentElement.lang === "en" ? "Not enough Coins" : "Du har inte tillräckligt med Coins") : "Fortsättning kunde inte startas"; syncContinueUI(); return prep; }
  // Reserve only. The 150 C debit is committed in startPlaying() after the player taps START.
  S.continueReady = true; S.continueUsed = true; clearCrashImpact();
  S.pipes = []; S.particles = []; S.popups = []; S.prevGapY = null; S.spawnLastFam = null;
  if (window.PlacedCoins) PlacedCoins.clearForContinue();
  S.bird.x = S.W * TUNE.birdXfrac; S.bird.y = clamp(S.H * 0.44, 120, S.H - S.groundH - 50);
  S.bird.vy = 0; S.bird.rot = 0; S.bird.alive = true; S.deathT = 0;
  S.state = "ready";
  hideAll(); readyOv.hidden = false; hud.hidden = false; tutorial.hidden = true;
  readyPill.textContent = I18N.t("continue_ready_pill");
  readyTitle.textContent = I18N.t("continue_ready_title");
  readyDesc.textContent = I18N.t("continue_ready_desc");
  if ($("continueReadyCostNote")) $("continueReadyCostNote").hidden = false;
  readyBtn.innerHTML = I18N.t("continue_ready_btn");
  syncModeBtns(); updateHUD(); AudioFX.click();
  return { ok: true, balance: SaveV2.getCoins(), method, ready: true, pending: true };
}
function finishRunAndRestart() {
  if (S.runMode === "daily" && !S.dailyEnded) Daily.end(false);
  if (S.runMode === "daily") return Daily.showReady();
  if (S.runMode === "endless") return showEndless();
  return showReady(S.level);
}
function finishDailyBeforeLeave() { if (S.runMode === "daily" && !S.dailyEnded) Daily.end(false); }

/* Gate D: endless-krasch — egen rekordtabell, omedelbar omstart. */
function endlessMedal(score) {
  if (score >= 100) return "🏆";
  if (score >= 50) return "🥇";
  if (score >= 25) return "🥈";
  if (score >= 10) return "🥉";
  return "🐣";
}
function showEndlessOver() {
  const isBest = S.runContinued ? false : store.setEndlessBest(S.mode, S.score);
  if (S.runContinued && window.SaveV2) SaveV2.setEndlessContBest(S.mode, S.score);
  // First crash may still be continued; the final continued crash closes this run's wallet scope.
  if (S.runContinued || S.continueUsed || S.hardcore) {
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
  }
  S.endlessIsBest = !!isBest;
  if (isBest) AudioFX.record();
  hideAll(); overOv.hidden = false; hud.hidden = true;
  $("overScore").textContent = S.score;
  $("overBest").textContent = store.endlessBest(S.mode) + (isBest ? I18N.t("new_best") : "") + (S.runContinued ? " ⟲" : "");
  $("overTarget").textContent = "∞";
  $("medal").textContent = endlessMedal(S.score);
  $("overKicker").textContent = isBest ? I18N.t("endless_newbest") : I18N.t("endless_over");
  $("overTitle").textContent = I18N.t("endless_over_title", { s: S.score });
  if ($("overTierBadge")) { $("overTierBadge").hidden = true; $("overTierBadge").innerHTML = ""; }
  const _tips = tipsPool();
  $("overTip").textContent = _tips[Math.floor(Math.random() * _tips.length)];
  $("overTip").hidden = !introTipsAllowed(); // tips only in the intro levels (stor omgång)
  S.overEarned = Econ.runEarned;
  try {
    const oe = $("overEarned");
    if (oe) {
      if (S.overEarned > 0) { oe.hidden = false; oe.textContent = I18N.t("over_earned", { n: S.overEarned }); }
      else oe.hidden = true;
    }
  } catch (e) {}
  showCrashQuote($("overQuote"));
  syncContinueUI();
  try { if (window.GapsSocial) GapsSocial.commitIfBest(); } catch (e) {}
  try { if (window.GapsUI) GapsUI.showNextGoal("overNextGoal"); } catch (e) {}
  if (window.Analytics) Analytics.emit("endless_crash", { score: S.score, mode: S.mode, best: isBest, continued: !!S.runContinued });
}
/* Gate D: overdrive-krasch — marginalen avgör medaljen (1–3★, höjer endast). */
function showOverdriveOver() {
  const base = Number.isFinite(S.odBaseTarget) ? S.odBaseTarget : S.cfg.target; // A1: aldrig Infinity
  const margin = Math.max(0, S.score - base);
  const stars = starCount(S.score, base);
  const sandbox = tuSandboxRun(); // test overlay on a level the real save has not opened: write nothing real
  const saved = (S.runContinued || sandbox) ? store.medal(S.mode, S.level) : store.setMedal(S.mode, S.level, Math.max(1, stars));
  const isBest = (S.runContinued || sandbox) ? false : store.setBestFor(S.mode, S.level, S.score); // fortsatta runs skriver inte rena rekord
  if (stars >= 2) AudioFX.medal(); else if (isBest) AudioFX.record();
  S.best = store.bestFor(S.mode, S.level);
  hideAll(); overOv.hidden = false; hud.hidden = true;
  $("overScore").textContent = S.score;
  $("overBest").textContent = S.best + (isBest ? I18N.t("new_best") : "");
  $("overTarget").textContent = base + " (+" + margin + ")";
  $("medal").textContent = medalEmoji(S.score, base);
  $("overKicker").textContent = I18N.t("over_od_kicker");
  $("overTitle").textContent = stars >= 3 ? I18N.t("over_od_3") : stars === 2 ? I18N.t("over_od_2") : I18N.t("over_od_1");
  if ($("overTierBadge")) { $("overTierBadge").hidden = false; $("overTierBadge").innerHTML = tierBadgeHTML(S.currentTier || ACTIVE_LEVEL_TIER, false, false); }
  $("overTip").textContent = I18N.t("over_od_tip", { m: Math.max(0, margin), s: starStr(saved) });
  S.overEarned = Econ.runEarned;
  try {
    const oe = $("overEarned");
    if (oe) {
      if (S.overEarned > 0) { oe.hidden = false; oe.textContent = I18N.t("over_earned", { n: S.overEarned }); }
      else oe.hidden = true;
    }
  } catch (e) {}
  showCrashQuote($("overQuote"));
  syncContinueUI();
  try { if (window.GapsSocial) GapsSocial.commitIfBest(); } catch (e) {}
  try { if (window.GapsUI) GapsUI.showNextGoal("overNextGoal"); } catch (e) {}
  if (window.Analytics) Analytics.emit("overdrive_crash", { level: S.level, score: S.score, margin, stars: saved, mode: S.mode, continued: !!S.runContinued });
}

function levelClear() {
  if (S.state !== "playing") return;
  try { if (window.Flavor) Flavor.noteCrashStreak(true); } catch (e) {}
  // stor omgång (t224u): crash stains stay on the course after a clear too (persisted by CrashStains)
  if (S.simMode) { S.simResult = "clear"; return; }
  qpRunEnd(true); // quests/profil (?qp=1 only; no-op otherwise)
  socRunEnd(true); // klubb/vänner (?social=1 only; no-op otherwise)
  if (modesRunEnd(true)) return; // spellägen (?modes=1 only; always false otherwise)
  if (S.runMode === "hardcore") { // egen resultatvy, inga kampanjposter/missioner/förstaclear-bonusar
    Econ.flush();
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
    S.state = "clear"; S.clearT = 0; AudioFX.fanfare(); confetti(); tutorial.hidden = true; return;
  }
  if (S.runMode === "event") return Events.onClear(); // säsongsevent: inga kampanjposter/missioner/förstaclear-bonusar
  Econ.mission("clear", 1);
  Econ.flush();
  try { if (window.GapsHaptics) GapsHaptics.play("clear"); } catch (e) {}
  try { if (window.GapsSocial) GapsSocial.commitIfBest(); } catch (e) {}
  if (S.runMode === "daily") { Daily.end(true); S.state = "clear"; S.clearT = 0; AudioFX.fanfare(); confetti(); tutorial.hidden = true; return; }
  // The run has a final clear; a post-clear double-Coin claim uses its own permanent grant key.
  try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
  S.state = "clear";
  S.clearT = 0;
  AudioFX.play(AudioFX.isGlide() ? "victory" : "fanfare"); // legacy keeps its fanfare
  confetti();
  const sandbox = tuSandboxRun(); // test overlay on a level the real save has not opened: write nothing real
  const isBest = (S.runContinued || sandbox) ? false : store.setBestFor(S.mode, S.level, S.score);
  S.clearIsNewBest = !!isBest;
  if (!sandbox) store.setCleared("classic", S.level); // replay avklarar utan att röra unlock
  if (!S.runContinued && !sandbox && window.DipwingStars && DipwingStars.recordLevel) {
    DipwingStars.recordLevel(S.worldKey, S.levelLocal || 1, S.currentTier || ACTIVE_LEVEL_TIER);
  }
  // mastery skins (t239u): per-bird skill stats only – no Coins/Feathers, separate save key (src/game/38-mastery.js)
  if (!S.runContinued && !sandbox) { try { Mastery.recordClear(tuEquippedBird(), S.level, S.currentTier || ACTIVE_LEVEL_TIER); } catch (e) {} }
  if (!S.runContinued && !sandbox) { try { if (window.MONET && MONET.onLevelClear) MONET.onLevelClear({ tier: S.currentTier || ACTIVE_LEVEL_TIER, level: S.level, mode: S.runMode, sandbox: false, continued: false }); } catch (e) {} }
  if (!S.runContinued && !sandbox) store.setMedal(S.mode, S.level, 1); // continued-runs hålls utanför rena medalj-/rekordlistor
  // höj endast — sänk aldrig. Testversionens överlägg (store.unlocked = 201) skriver aldrig: bara en riktigt upplåst nivå höjer.
  if (S.level <= store.realUnlocked && store.realUnlocked < S.level + 1) store.unlocked = S.level + 1;
  /* Phase 1A: förstaclear-bonus (exakt en gång per läge+nivå) + run-summering. */
  S.clearPipesEarned = Econ.runEarned;
  S.clearBonus = Econ.awardFirstClear();
  S.clearTotalEarned = S.clearPipesEarned + S.clearBonus;
  S.clearIsWorldFinal = Progress.isWorldFinal(S.level);
  S.clearWorldId = Progress.worldDefForLevel(S.level).id;
  S.clearIsMilestone = !S.clearIsWorldFinal && Progress.isMilestone(S.level);
  if (S.clearIsWorldFinal && S.clearT === 0) { confetti(); AudioFX.worldComplete(); } // större firande vid world-final
  if (S.clearIsMilestone && S.clearT === 0) { confetti(); AudioFX.milestone(); } // milstolpe: extra erkännande, samma progression
  tutorial.hidden = true;
  if (window.Analytics) Analytics.emit("clear", { level: S.level, score: S.score, mode: S.mode,
    worldFinal: S.clearIsWorldFinal, milestone: S.clearIsMilestone });
  if (window.Analytics) Analytics.emit("feather_run", { level: S.level, mode: S.mode, result: "clear",
    pipes: Econ.runPipes, pipeFeathers: S.clearPipesEarned, bonus: S.clearBonus, earned: S.clearTotalEarned });
  if (S.clearIsWorldFinal && window.Analytics) Analytics.emit("world_unlock", { world: S.level + 1 });
}

/* Gate D: medaljer mäter MÄSTERSKAP, inte bara avklarad nivå.
   ★ = clear (mål nått). ★★ = overdrive +5. ★★★ = overdrive +12.
   En vanlig clear ger alltid exakt 1 stjärna — för fler måste spelaren
   fortsätta samma runda via OVERDRIVE och riskera allt. */
function starCount(score, target) {
  if (!(score >= target)) return 0;
  const m = score - target;
  if (m >= 12) return 3;
  if (m >= 5) return 2;
  return 1;
}
function starStr(n) { return n > 0 ? "★".repeat(n) + "☆".repeat(3 - n) : "☆☆☆"; }

function medalForScore(score, target) { return medalFor(score, target); }

function showClearPanel() {
  hideAll(); clearOv.hidden = false; hud.hidden = true;
  const doubleBtn = $("clearDoubleRunBtn");
  if (doubleBtn) { doubleBtn.hidden = !(Econ.adsStubEnabled() && Econ.runEarned > 0 && S.runMode !== "hardcore" && !S.hardcore); doubleBtn.textContent = I18N.t("double_run_coins"); }
  const wi = WORLD_INFO[S.worldKey];
  const isFinal = !!S.clearIsWorldFinal;
  const nextDef = Progress.nextWorldAfter(S.level);
  const card = $("clearCard");
  if (card) card.classList.toggle("world-complete", isFinal);
  if ($("clearPill")) $("clearPill").textContent = isFinal ? I18N.t("clear_pill_world", { w: wi.name.toUpperCase() }) :
    (S.clearIsMilestone ? I18N.t("clear_pill_milestone", { n: S.levelLocal || S.level }) : I18N.t("clear_pill"));
  $("clearTitle").textContent = isFinal ? (I18N.t("clear_title_world", { i: wi.icon })) :
    (S.clearIsMilestone ? I18N.t("clear_title_milestone") : I18N.t("clear_title"));
  if ($("clearWorldTag")) $("clearWorldTag").textContent = I18N.t("clear_tag", { i: wi.icon, n: S.levelLocal || S.level, name: wi.name });
  // stjärnor (animerade — trigga om animationen varje gång)
  const stars = $("clearStars");
  if (stars) {
    stars.innerHTML = tierBadgeHTML(S.currentTier || ACTIVE_LEVEL_TIER, false, false) +
      '<span class="tier-result-caption">' + (S.currentTier === 3 ? "SVÅRAST" : S.currentTier === 2 ? "SVÅR" : "NORMAL") + '</span>';
  }
  if ($("clearNewBest")) $("clearNewBest").hidden = !S.clearIsNewBest;
  $("medalClear").textContent = medalEmoji(S.score, S.cfg.target);
  $("clearScore").textContent = S.score + (S.runContinued ? " ⟲" : "");
  if ($("clearObstacles")) $("clearObstacles").textContent = S.score; // 1 poäng = 1 passerat hinder
  $("clearBest").textContent = store.bestFor(S.mode, S.level) + (S.clearIsNewBest ? I18N.t("new_best") : "");
  // nästa destination (aldrig autostart — spelaren väljer)
  const nxt = S.level + 1;
  if ($("nextBtn")) $("nextBtn").hidden = S.level >= 200;
  const nwi = nxt <= 200 ? WORLD_INFO[worldForLevel(nxt)] : null;
  const nextLocal = nwi ? (nxt - (WORLD_ORDER.find(d => d.id === worldForLevel(nxt)).start) + 1) : null;
  $("clearNext").textContent = nwi ? I18N.t("clear_next_level", { n: nextLocal, w: nwi.name, i: nwi.icon }) : "—";
  // world-final: presentera den nyss upplåsta världen
  const nwCard = $("nextWorldCard");
  if (nwCard) {
    if (isFinal && nextDef) {
      const ninfo = WORLD_INFO[nextDef.id];
      nwCard.hidden = false;
      if ($("nextWorldArt")) {
        let nstyle = worldArtStyle(nextDef.id);
        try {
          const W = window.Worlds;
          if (W && W.showcaseFor) {
            const env = W.showcaseFor(nextDef.id);
            if (env) { const t = W.thumbnail(env, W.showcaseLevel(nextDef.id), 360, 120); if (t) nstyle += "background-image:url('" + t + "');"; }
          }
        } catch (e) {}
        $("nextWorldArt").setAttribute("style", nstyle);
        $("nextWorldArt").textContent = ninfo.icon;
      }
      if ($("nextWorldName")) $("nextWorldName").textContent = I18N.t("next_world_name", { w: ninfo.name, i: ninfo.icon });
      if ($("nextWorldTag")) $("nextWorldTag").textContent = I18N.t("next_world_tag", { tag: ninfo.tag, n: nextDef.start });
      const nb = $("nextBtn");
      if (nb) nb.innerHTML = I18N.t("next_explore", { w: ninfo.name.toUpperCase(), i: ninfo.icon });
    } else {
      nwCard.hidden = true;
      const nb = $("nextBtn");
      if (nb) nb.innerHTML = I18N.t("next_continue", { n: nxt });
    }
  } else {
    const nb = $("nextBtn");
    if (nb) nb.innerHTML = I18N.t("next_continue", { n: nxt });
  }
  if ($("clearRetryBtn")) $("clearRetryBtn").innerHTML = I18N.t("play_again", { n: S.level });
  // Gate D: OVERDRIVE — fortsätt rundan för medaljjakt (+5 ⇒ ★★, +12 ⇒ ★★★)
  const odb = $("overdriveBtn");
  if (odb) {
    odb.innerHTML = I18N.t("overdrive_btn");
    odb.title = I18N.t("overdrive_hint");
    odb.onclick = () => { resumeOverdrive(); };
  }
  // world-final: replay-knappen för HELA den avklarade världen (nivåväljare);
  // annars: genväg till världskartan. (Play again = alltid samma nivå.)
  const cwb = $("clearWorldsBtn");
  if (cwb) {
    if (isFinal && S.clearWorldId) {
      const cdone = WORLD_INFO[S.clearWorldId];
      cwb.innerHTML = I18N.t("replay_world", { w: cdone ? cdone.name : "" });
      cwb.onclick = () => { AudioFX.ensure(); AudioFX.click(); openLevels(S.clearWorldId); };
    } else {
      cwb.innerHTML = I18N.t("worlds_btn");
      cwb.onclick = () => { AudioFX.ensure(); AudioFX.click(); openWorlds(); };
    }
  }
  // Phase 1A: verkliga belöningar (aldrig fejkade köp/knappar).
  const rslot = $("clearRewardSlot");
  if (rslot) {
    const parts = [];
    if ((S.clearPipesEarned | 0) > 0) parts.push(I18N.t("clear_earned", { n: S.clearPipesEarned }));
    if ((S.clearBonus | 0) > 0) parts.push("<b>" + I18N.t("clear_bonus", { n: S.clearBonus }) + "</b>");
    if (parts.length) {
      rslot.hidden = false;
      rslot.innerHTML = "🪙 " + parts.join(" &nbsp;•&nbsp; ") + ' &nbsp;<span style="opacity:.7">(Σ ' + Econ.bal + " C)</span>";
    } else rslot.hidden = true;
  }
}


/* stor omgång: tips only in intro levels (local 1–5 of the first world, adventure mode) */
function introTipsAllowed() { return S.runMode === "adventure" && (S.cfg && (S.cfg.localLevel || S.level)) <= 5 && S.level <= 5; }
/* Crash quote on the results card: placed above the score lines, never over Retry. Empty when the killer is unknown. */
function showCrashQuote(el) {
  if (!el) return;
  let q = ""; try { q = crashQuoteFor(S.lastKiller); } catch (e) {}
  el.textContent = q ? "“" + q + "”" : ""; el.hidden = !q;
}
/* ============================================================
   Idea 5 – TODAY'S COURSE (Dagens bana) + spoiler-free share card + E2 run receipt.
   - Same UTC-date seed for everyone: RNG.dailySeed(date [+ "#salt"]) (prefix "dipwing-daily-v1-").
   - stor omgång (Martin t262u): 80–100 obstacles (aim ~80), a world THEME of the day (from the date seed, same for everyone)
     and three acts (8 warm-up gates → the theme world's late-level plan → a hard finale mixing the new obstacle types).
     Base difficulty: local level 20–30 ★★ (Saturday "sharp": 30–36 ★★★) with a speed ramp. Receipt, reward-once and
     Hardcore are unchanged.
   - The date is locked when the run is set up; a run past midnight counts for the day it started.
   - Unlimited attempts; today's BEST counts. Own records (pfb_daily_v1): never touches level/endless records,
     medals, unlocks or first-clear.
   - Daily-course first clear pays the configured Coins amount once per UTC day (session-guarded; no pay on clock skew).
     The 7th daily-track claim grants separate prestige-F via the ECON source allowlist. Sharing never pays anything.
   - No revive, no ads. Seed never shown. Result labelled UNVERIFIED everywhere.
   - E2 receipt (pfb_receipt_v1): flap physics-step indices + score + Sim hash of the best run; replays locally with Sim.
   - Days the fine planner could not clear are re-salted from the pre-checked calendar below
     (tools/daily/check-days.mjs). Days outside the calendar are playable but labelled "not pre-checked".
   Flag: ?daily=0 or localStorage pfb_daily_course="0" hides the mode (nothing else changes).
   ============================================================ */
const DAILY_CAL = /* @daily-calendar:begin */ {"from":"2026-11-09","to":"2028-01-22","salt":{"2026-11-24":1,"2026-11-27":1,"2026-12-19":1,"2027-01-11":1,"2027-01-22":1,"2027-02-04":1,"2027-02-20":1,"2027-03-07":1,"2027-03-16":1,"2027-04-08":1,"2027-04-11":1,"2027-04-16":1,"2027-04-28":1,"2027-05-12":1,"2027-06-20":1,"2027-06-26":1,"2027-06-30":1,"2027-07-08":1,"2027-07-09":1,"2027-07-10":1,"2027-07-16":1,"2027-07-27":1,"2027-08-02":1,"2027-08-11":1,"2027-08-14":1,"2027-08-22":1,"2027-09-04":1,"2027-09-05":1,"2027-09-17":1,"2027-09-21":1,"2027-09-22":1,"2027-10-02":1,"2027-10-13":1,"2027-10-16":1,"2027-10-20":1,"2027-10-30":1,"2027-11-05":1,"2027-11-12":1,"2027-11-24":1,"2027-12-29":1,"2027-12-30":1,"2028-01-06":1},"hard":{"2026-11-10":1,"2026-11-11":1,"2026-11-12":1,"2026-11-13":1,"2026-11-14":1,"2026-11-15":1,"2026-11-16":1,"2026-11-19":1,"2026-11-20":1,"2026-11-21":1,"2026-11-22":1,"2026-11-23":1,"2026-11-24":1,"2026-11-25":1,"2026-11-26":1,"2026-11-27":1,"2026-11-28":1,"2026-12-01":1,"2026-12-05":1,"2026-12-06":1,"2026-12-07":1,"2026-12-08":1,"2026-12-10":1,"2026-12-12":1,"2026-12-16":1,"2026-12-17":1,"2026-12-18":1,"2026-12-19":1,"2026-12-20":1,"2026-12-21":1,"2026-12-22":1,"2026-12-23":1,"2026-12-24":1,"2026-12-25":1,"2026-12-26":1,"2026-12-28":1,"2026-12-30":1,"2026-12-31":1,"2027-01-01":1,"2027-01-02":1,"2027-01-03":1,"2027-01-04":1,"2027-01-05":1,"2027-01-07":1,"2027-01-09":1,"2027-01-11":1,"2027-01-12":1,"2027-01-13":1,"2027-01-14":1,"2027-01-15":1,"2027-01-17":1,"2027-01-18":1,"2027-01-19":1,"2027-01-20":1,"2027-01-21":1,"2027-01-22":1,"2027-01-23":1,"2027-01-24":1,"2027-01-26":1,"2027-01-27":1,"2027-01-29":1,"2027-01-30":1,"2027-01-31":1,"2027-02-01":1,"2027-02-02":1,"2027-02-03":1,"2027-02-04":1,"2027-02-05":1,"2027-02-06":1,"2027-02-08":1,"2027-02-09":1,"2027-02-12":1,"2027-02-13":1,"2027-02-14":1,"2027-02-15":1,"2027-02-16":1,"2027-02-17":1,"2027-02-18":1,"2027-02-19":1,"2027-02-20":1,"2027-02-21":1,"2027-02-24":1,"2027-02-25":1,"2027-02-27":1,"2027-02-28":1,"2027-03-02":1,"2027-03-03":1,"2027-03-04":1,"2027-03-05":1,"2027-03-06":1,"2027-03-07":1,"2027-03-08":1,"2027-03-09":1,"2027-03-10":1,"2027-03-11":1,"2027-03-13":1,"2027-03-14":1,"2027-03-15":1,"2027-03-16":1,"2027-03-17":1,"2027-03-18":1,"2027-03-19":1,"2027-03-20":1,"2027-03-22":1,"2027-03-23":1,"2027-03-26":1,"2027-03-27":1,"2027-03-29":1,"2027-03-30":1,"2027-03-31":1,"2027-04-01":1,"2027-04-03":1,"2027-04-04":1,"2027-04-05":1,"2027-04-06":1,"2027-04-07":1,"2027-04-08":1,"2027-04-09":1,"2027-04-10":1,"2027-04-12":1,"2027-04-14":1,"2027-04-15":1,"2027-04-16":1,"2027-04-17":1,"2027-04-18":1,"2027-04-19":1,"2027-04-20":1,"2027-04-21":1,"2027-04-22":1,"2027-04-23":1,"2027-04-24":1,"2027-04-25":1,"2027-04-26":1,"2027-04-28":1,"2027-04-29":1,"2027-04-30":1,"2027-05-01":1,"2027-05-02":1,"2027-05-03":1,"2027-05-06":1,"2027-05-07":1,"2027-05-08":1,"2027-05-09":1,"2027-05-11":1,"2027-05-13":1,"2027-05-14":1,"2027-05-15":1,"2027-05-17":1,"2027-05-18":1,"2027-05-19":1,"2027-05-20":1,"2027-05-22":1,"2027-05-25":1,"2027-05-26":1,"2027-05-29":1,"2027-05-30":1,"2027-05-31":1,"2027-06-01":1,"2027-06-02":1,"2027-06-03":1,"2027-06-05":1,"2027-06-06":1,"2027-06-08":1,"2027-06-10":1,"2027-06-11":1,"2027-06-12":1,"2027-06-15":1,"2027-06-16":1,"2027-06-18":1,"2027-06-19":1,"2027-06-20":1,"2027-06-21":1,"2027-06-22":1,"2027-06-23":1,"2027-06-26":1,"2027-06-27":1,"2027-06-28":1,"2027-06-29":1,"2027-06-30":1,"2027-07-01":1,"2027-07-02":1,"2027-07-03":1,"2027-07-04":1,"2027-07-06":1,"2027-07-07":1,"2027-07-08":1,"2027-07-10":1,"2027-07-11":1,"2027-07-12":1,"2027-07-13":1,"2027-07-14":1,"2027-07-15":1,"2027-07-16":1,"2027-07-17":1,"2027-07-19":1,"2027-07-20":1,"2027-07-21":1,"2027-07-22":1,"2027-07-24":1,"2027-07-25":1,"2027-07-26":1,"2027-07-27":1,"2027-07-28":1,"2027-07-29":1,"2027-07-30":1,"2027-07-31":1,"2027-08-01":1,"2027-08-04":1,"2027-08-05":1,"2027-08-06":1,"2027-08-07":1,"2027-08-08":1,"2027-08-09":1,"2027-08-10":1,"2027-08-11":1,"2027-08-12":1,"2027-08-13":1,"2027-08-14":1,"2027-08-15":1,"2027-08-17":1,"2027-08-18":1,"2027-08-19":1,"2027-08-20":1,"2027-08-21":1,"2027-08-22":1,"2027-08-23":1,"2027-08-24":1,"2027-08-25":1,"2027-08-27":1,"2027-08-28":1,"2027-08-30":1,"2027-08-31":1,"2027-09-02":1,"2027-09-03":1,"2027-09-04":1,"2027-09-05":1,"2027-09-06":1,"2027-09-07":1,"2027-09-09":1,"2027-09-10":1,"2027-09-11":1,"2027-09-12":1,"2027-09-13":1,"2027-09-14":1,"2027-09-16":1,"2027-09-17":1,"2027-09-18":1,"2027-09-19":1,"2027-09-20":1,"2027-09-21":1,"2027-09-22":1,"2027-09-23":1,"2027-09-25":1,"2027-09-28":1,"2027-10-02":1,"2027-10-03":1,"2027-10-04":1,"2027-10-06":1,"2027-10-07":1,"2027-10-09":1,"2027-10-10":1,"2027-10-11":1,"2027-10-12":1,"2027-10-15":1,"2027-10-16":1,"2027-10-17":1,"2027-10-18":1,"2027-10-19":1,"2027-10-20":1,"2027-10-21":1,"2027-10-22":1,"2027-10-23":1,"2027-10-24":1,"2027-10-25":1,"2027-10-26":1,"2027-10-27":1,"2027-10-28":1,"2027-10-29":1,"2027-10-30":1,"2027-10-31":1,"2027-11-01":1,"2027-11-02":1,"2027-11-03":1,"2027-11-04":1,"2027-11-05":1,"2027-11-06":1,"2027-11-07":1,"2027-11-09":1,"2027-11-10":1,"2027-11-11":1,"2027-11-13":1,"2027-11-14":1,"2027-11-15":1,"2027-11-16":1,"2027-11-17":1,"2027-11-20":1,"2027-11-22":1,"2027-11-23":1,"2027-11-25":1,"2027-11-26":1,"2027-11-27":1,"2027-11-28":1,"2027-11-29":1,"2027-11-30":1,"2027-12-01":1,"2027-12-02":1,"2027-12-03":1,"2027-12-04":1,"2027-12-06":1,"2027-12-08":1,"2027-12-09":1,"2027-12-10":1,"2027-12-11":1,"2027-12-12":1,"2027-12-13":1,"2027-12-14":1,"2027-12-17":1,"2027-12-18":1,"2027-12-19":1,"2027-12-20":1,"2027-12-22":1,"2027-12-24":1,"2027-12-25":1,"2027-12-26":1,"2027-12-27":1,"2027-12-28":1,"2027-12-29":1,"2027-12-30":1,"2028-01-01":1,"2028-01-02":1,"2028-01-03":1,"2028-01-04":1,"2028-01-05":1,"2028-01-07":1,"2028-01-08":1,"2028-01-09":1,"2028-01-10":1,"2028-01-11":1,"2028-01-12":1,"2028-01-13":1,"2028-01-15":1,"2028-01-18":1,"2028-01-19":1,"2028-01-21":1,"2028-01-22":1}} /* @daily-calendar:end */;
const DAILY_ON = (function () {
  try { const q = new URLSearchParams(location.search).get("daily"); if (q === "0") return false; if (q === "1") return true;
    return SafeStorage.get("pfb_daily_course") !== "0"; } catch (e) { return true; }
})();
const courseOv = document.getElementById("courseOv");
const Daily = {
  ON: DAILY_ON, KEY: "pfb_daily_v1", RKEY: "pfb_receipt_v1", SQUARES: 12, NEAR_PX: 8, SLOW_RATIO: 0.9,
  cal: DAILY_CAL,
  today() { return new Date().toISOString().slice(0, 10); },
  mix(h) { h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); return (h ^ (h >>> 16)) >>> 0; },
  info(date, saltOverride) {
    const salt = saltOverride != null ? saltOverride | 0 : (DAILY_CAL.salt[date] | 0);
    const seed = window.RNG.dailySeed(date + (salt ? "#" + salt : ""));
    const wd = new Date(date + "T12:00:00Z").getUTCDay();
    const h = this.mix(seed);
    // stor omgång t262u: world theme of the day, three acts, 80–100 obstacles (quadratic bias toward 80).
    const kind = wd === 6 ? "sharp" : "normal";
    const dl = kind === "sharp" ? 30 + (h % 7) : 20 + (h % 11);
    const u = ((h >>> 8) & 0xffff) / 0x10000;
    const target = 80 + Math.floor(21 * u * u); // 80–100, more days near 80
    const theme = ["meadow", "tropic", "sunset", "winter", "magic"][(h >>> 4) % 5];
    const checked = !!(DAILY_CAL.from && date >= DAILY_CAL.from && date <= DAILY_CAL.to);
    return { date, salt, seed, kind, dl, theme, target, checked, hard: !!DAILY_CAL.hard[date] };
  },
  FINALE: 18, WARM: 8,
  globalLevel(info) { const W = window.DipwingLevelData && DipwingLevelData.byWorld[info.theme || "meadow"]; return (W ? W.start : 1) + info.dl - 1; },
  cfg(info) {
    const tier = info.kind === "sharp" ? 3 : 2;
    const c = levelConfig(this.globalLevel(info), { tier });
    c.worldKey = info.theme || c.worldKey;
    const R = window.mulberry32((info.seed ^ 0xDA11C0DE) >>> 0), pick = a => a[Math.floor(R() * a.length) % a.length];
    const themeS = { worldKey: info.theme };
    const known = window.Director.unlocked(c.dlv || info.dl, themeS);
    const has = f => known.indexOf(f) >= 0 || (f === "weave" && (c.familyPlan || []).indexOf("weave") >= 0);
    const warmPool = ["classic", "drift", "pulse", "weave"].filter(has);
    const breathers = ["drift", "pulse", "classic", "narrow"].filter(has);
    const hard = ["swinglog", "gust", "narrow", "pendulum", "rock", "laser", "blade"].filter(has);
    if (info.theme === "tropic") hard.push(...["coconut"].filter(has));
    if (info.theme === "winter") hard.push(...["icicle"].filter(has));
    if (info.theme === "magic") hard.push(...["crystal"].filter(has));
    if (info.theme === "meadow") hard.push(...["bumble"].filter(has));  // BANOR P1-5
    if (info.theme === "sunset") hard.push(...["lantern"].filter(has)); // BANOR P1-5
    const warm = Array.from({ length: this.WARM - 1 }, () => pick(warmPool.length ? warmPool : ["classic"]));
    const middleLen = Math.max(0, info.target - this.WARM - this.FINALE);
    const src = (c.familyPlan || []).slice(1);
    const middle = Array.from({ length: middleLen }, (_, i) => (src.length ? src[i % src.length] : "classic"));
    const finalePool = hard.length ? hard : (breathers.length ? breathers : ["classic"]);
    const finale = Array.from({ length: this.FINALE + 6 }, (_, i) => (i % 3 === 2 && breathers.length) ? pick(breathers) : pick(finalePool));
    c.familyPlan = ["classic"].concat(warm, middle, finale);
    c.phrases = null; // BANOR P1-1: Daily keeps its own three acts (the level's phrase arc does not fit this plan)
    c.ramp = Math.max(c.ramp || 0, 0.1); // the course speeds up towards the finale
    c.target = info.target; c.obstacleCount = info.target;
    c.creep = Object.assign({}, c.creep || {}, { swarmGates: Array.from({ length: Math.min(10, Math.floor(info.target / 4)) }, (_, i) => 4 + i * 4), dotsPerSwarm: 3 });
    c.daily = true; c.dailyIdentity = "DAGENS BANA · " + info.date; c.seed = info.seed >>> 0;
    return c;
  },
  /* put the (live or Sim) state into daily mode — identical in both, so receipts replay exactly */
  apply(info) { S.runMode = "daily"; S.overdrive = false; S.odBaseTarget = null; S.cfg = this.cfg(info); S.diff = S.cfg.dlv || info.dl; S.dailyInfo = info; },
  /* ---------- storage (own key; old builds ignore it ⇒ rollback-safe) ---------- */
  load() {
    let d = null; try { d = JSON.parse(SafeStorage.get(this.KEY) || "null"); } catch (e) { d = null; }
    if (!d || typeof d !== "object" || d.v !== 1) d = { v: 1, date: null, attempts: 0, best: null, last: null, paid: null, days: {} };
    if (!d.days || typeof d.days !== "object") d.days = {};
    if (!d.runAttempts || typeof d.runAttempts !== "object" || Array.isArray(d.runAttempts)) d.runAttempts = {};
    return d;
  },
  save(d) {
    const keys = Object.keys(d.days).sort(); while (keys.length > 60) delete d.days[keys.shift()]; // keep 60 days of own history
    const runs = Object.keys(d.runAttempts || {}).sort((a, b) => (d.runAttempts[a].startedAt || 0) - (d.runAttempts[b].startedAt || 0));
    while (runs.length > 128) delete d.runAttempts[runs.shift()]; // keep recent per-attempt receipts; total count remains monotonic
    try { SafeStorage.set(this.KEY, JSON.stringify(d)); } catch (e) {}
  },
  forDate(date) {
    const d = this.load();
    if (d.date !== date) { d.date = date; d.attempts = 0; d.best = null; d.last = null; d.runAttempts = {}; d.activeRunId = null; }
    return d;
  },
  registerAttempt(date, runId) {
    if (!date || !runId) return { ok: false, reason: "run-id" };
    const d = this.forDate(date), id = String(runId).slice(0, 180);
    const fresh = !Object.prototype.hasOwnProperty.call(d.runAttempts, id);
    if (fresh) {
      d.attempts = Math.max(0, d.attempts | 0) + 1;
      d.runAttempts[id] = { status: "started", startedAt: Date.now(), continued: false };
    }
    d.activeRunId = id;
    if (d.best) d.days[date] = { best: d.best.score, target: d.best.target, cleared: !!d.best.cleared, attempts: d.attempts };
    this.save(d);
    return { ok: true, fresh, attempts: d.attempts, runId: id };
  },
  markInterrupted(reason) {
    if (S.runMode !== "daily" || !S.dailyInfo || S.dailyEnded || !Econ.runId) return false;
    const date = S.dailyInfo.date, id = String(Econ.runId), d = this.forDate(date);
    const known = Object.prototype.hasOwnProperty.call(d.runAttempts, id);
    if (!known && S.state !== "playing" && S.state !== "dying" && S.state !== "paused" && !S.runContinued) return false;
    if (!known) d.attempts = Math.max(0, d.attempts | 0) + 1;
    d.runAttempts[id] = Object.assign({}, d.runAttempts[id] || {}, {
      status: "interrupted", startedAt: (d.runAttempts[id] && d.runAttempts[id].startedAt) || Date.now(),
      interruptedAt: Date.now(), reason: String(reason || "pagehide"), score: S.score | 0, continued: !!S.runContinued
    });
    d.activeRunId = id;
    if (d.best) d.days[date] = { best: d.best.score, target: d.best.target, cleared: !!d.best.cleared, attempts: d.attempts };
    this.save(d);
    return true;
  },
  better(a, b) { // a better than b?
    if (!b) return true;
    if (!!a.cleared !== !!b.cleared) return !!a.cleared;
    if (a.score !== b.score) return a.score > b.score;
    return a.cleared && a.ticks < b.ticks;
  },
  squares(r) {
    const N = r.target, out = [];
    for (let i = 0; i < this.SQUARES; i++) {
      const a = Math.floor(i * N / this.SQUARES), b = Math.max(a + 1, Math.floor((i + 1) * N / this.SQUARES));
      let st = "ok";
      if (!r.cleared && r.score >= a && r.score < b) st = "crash";
      else if (!r.cleared && r.score < a) st = "none";
      else for (let k = a; k < b; k++) if ((r.marks || "")[k] === "w") st = "warn";
      out.push(st);
    }
    return out;
  },
  /* ---------- live run ---------- */
  showReady() {
    if (!this.ON) return showMenu();
    const info = this.info(this.today());
    setLevel(this.globalLevel(info)); // the theme world of the day
    this.apply(info); S.hardcore = false;
    syncCrashMarksLevel("d:" + info.date); resetCrashMarkDistance(); // stor omgång: dagens fläckar ligger kvar hela dagen
    S.state = "ready"; S.continueReady = false;
    S.score = 0; S.pipes = []; S.particles = []; S.popups = [];
    S.camX = 0; S.shake = 0; S.prevGapY = null;
    S.ptime = 0; S.__stepIdx = 0; LIVE_ACC.acc = 0; S.liveStep = 0;
    S.spawnLastFam = null; S.spawnCount = 0; S.simResult = null;
    S.attempt++;
    S.runSeed = info.seed; window.RNG.reset(S.runSeed); if (window.Creeps) Creeps.reset(S.runSeed, S.cfg);
    S.dailyFlaps = []; S.dailyMarks = []; S.dailyWall = 0; S.dailyEnded = false; S.dailyDeathHash = null;
    resetBird();
    Econ.resetRun();
    hideAll(); readyOv.hidden = false; hud.hidden = false; syncModeBtns(); syncAirLegend();
    updateHUD();
    const d = this.forDate(info.date);
    $("readyPill").textContent = I18N.t("course_pill");
    const twi = WORLD_INFO[info.theme] || WORLD_INFO.meadow;
    $("readyPill").textContent = I18N.t("course_pill") + " · " + I18N.t("course_kind_" + info.kind);
    $("readyTitle").textContent = I18N.t("course_ready_title", { date: info.date });
    $("readyDesc").innerHTML = "";
    $("readyDesc").innerHTML = I18N.t("course_theme", { icon: twi.icon, name: twi.name }) + "<br>" +
      I18N.t("course_ready_desc", { n: info.target, kind: I18N.t("course_kind_" + info.kind) }) +
      "<br>" + I18N.t("course_best_line", { b: d.best ? d.best.score : 0, n: info.target, t: d.attempts }) +
      "<br><span class='tiny'>" + I18N.t("course_midnight") + "</span>"; // no seed line (E: hide seed in daily UI)
    $("readyBtn").innerHTML = I18N.t("course_play");
    if ($("scoutBtn")) $("scoutBtn").hidden = true; // E9: never on the daily course
    tutorial.hidden = true;
    hideCoachTip(false);
  },
  /* called from startPlaying for daily runs: fixed start state so the receipt replays in Sim */
  onStart() {
    S.bird.y = S.H * 0.44; S.bird.vy = 0; S.bird.rot = 0; S.camX = 0;
    if (!S.runContinued) S.dailyWall = 0; // preserve active-attempt wall time after its one allowed continuation
    this.registerAttempt(S.dailyInfo && S.dailyInfo.date, Econ.runId);
  },
  onFlap() { if (S.runMode === "daily" && S.state === "playing" && S.dailyFlaps) S.dailyFlaps.push(S.liveStep | 0); },
  /* per physics step (live + Sim): closest approach to an opening edge while inside an obstacle */
  track(br) {
    for (const ob of S.pipes) {
      if (ob.passed || S.bird.x + br <= ob.x + 4 || S.bird.x - br >= ob.x + ob.w - 4) continue;
      const mod = window.OBSTACLES[ob.fam];
      const g = mod.gapNow ? mod.gapNow(ob) : { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 };
      const clr = Math.min(S.bird.y - br - (g.top + 3), (g.bot - 3) - (S.bird.y + br));
      ob._clr = ob._clr == null ? clr : Math.min(ob._clr, clr);
    }
  },
  onPassed(ob) {
    if (S.simMode) return;
    if (S.dailyMarks) S.dailyMarks.push(ob._clr != null && ob._clr < this.NEAR_PX ? "w" : "o");
    if (S.score === S.cfg.target - this.FINALE) { if (window.FeedbackFX) FeedbackFX.notice(I18N.t("course_finale"), S.W / 2, (S.camY || 0) + 100);
    else S.popups.push({ x: S.W / 2, y: S.H * 0.28, t: 0, txt: I18N.t("course_finale") }); try { AudioFX.milestone(); } catch (e) {} }
  },
  /* run end (live only). cleared = reached the target. Called BEFORE any post-run animation touches the state. */
  end(cleared) {
    if (S.dailyEnded || S.simMode || S.runMode !== "daily") return;
    S.dailyEnded = true;
    const info = S.dailyInfo;
    const ratio = S.dailyWall > 0.5 ? Math.min(1.5, S.ptime / S.dailyWall) : 1;
    const r = { date: info.date, salt: info.salt, target: info.target, score: S.score, cleared: !!cleared,
      continued: !!S.runContinued, ticks: S.liveStep | 0, marks: (S.dailyMarks || []).join(""), slow: ratio < this.SLOW_RATIO, ratio: +ratio.toFixed(3) };
    const receipt = { v: 1, fmt: "dipwing-daily-receipt", build: window.GAME_VERSION || "?", date: info.date, salt: info.salt,
      dl: info.dl, target: info.target, steps: (S.dailyFlaps || []).slice(0, 20000), score: S.score, cleared: !!cleared,
      ticks: S.liveStep | 0, hash: (!cleared && S.dailyDeathHash) || Sim.hash() };
    S.dailyDeathHash = null;
    Econ.flush();
    const d = this.forDate(info.date), runId = String(Econ.runId || "daily-run-unknown");
    if (!Object.prototype.hasOwnProperty.call(d.runAttempts, runId)) d.attempts = Math.max(0, d.attempts | 0) + 1;
    d.runAttempts[runId] = Object.assign({}, d.runAttempts[runId] || {}, {
      status: S.runContinued ? "continued-complete" : (cleared ? "complete" : "crashed"),
      startedAt: (d.runAttempts[runId] && d.runAttempts[runId].startedAt) || Date.now(),
      endedAt: Date.now(), score: S.score | 0, cleared: !!cleared, continued: !!S.runContinued
    });
    if (d.activeRunId === runId) d.activeRunId = null;
    d.last = r;
    const prevBestScore = (d.best && d.best.score) | 0;
    let isBest = false;
    if (S.runContinued) {
      try { SaveV2.setDailyContBest(info.date, S.score); } catch (e) {}
    } else {
      try { SaveV2.setDailyBest(info.date, S.score); } catch (e) {}
      if (this.better(r, d.best)) {
        d.best = r; isBest = true;
        try { SafeStorage.set(this.RKEY, JSON.stringify(receipt)); } catch (e) {}
      }
    }
    if (d.best) d.days[info.date] = { best: d.best.score, target: info.target, cleared: !!d.best.cleared, attempts: d.attempts };
    // first clear of the day pays once. Keyed on the session-guarded economy day; nothing on clock skew.
    let paid = 0;
    if (cleared) { try { if (window.MONET && MONET.onDailyClear) MONET.onDailyClear({ continued: !!S.runContinued }); } catch (e) {} }
    if (cleared && d.paid !== info.date) {
      let day = null; try { day = Econ.econDay().day; } catch (e) {}
      if (day === info.date && !Econ.clockSkew() && (!d.paid || info.date > d.paid)) {
        const amt = Number((window.ECON && ECON.rewards && ECON.rewards.dailyCourse) || 0);
        if (amt > 0 && window.SaveV2) {
          const claim = SaveV2.claimDailyCourse(info.date, amt);
          if (claim.ok || claim.duplicate) { d.paid = info.date; paid = claim.ok ? claim.delta : 0; this.save(d); if (paid) { Econ.noteInstantCoins(paid); Econ.refreshFeatherUI(); } }
        }
      }
    }
    this.save(d);
    try {
      const nears = (r.marks || "").split("").filter(c => c === "w").length;
      if (window.GapsMandates) GapsMandates.onCourseEnd({ date: info.date, score: S.score, cleared: !!cleared, prevBest: prevBestScore, nears, info });
      if (window.GapsSocial && !S.runContinued) GapsSocial.commitIfBest();
    } catch (e) {}
    // Keep run-scoped wallet idempotency keys while a first crash may still be continued.
    // A clear or the final continued result closes the attempt and can now compact them.
    if (cleared || S.runContinued) {
      try { if (window.SaveV2 && SaveV2.finishRunWalletKeys) SaveV2.finishRunWalletKeys(runId); } catch (e) {}
    }
    S.dailyResult = { r, isBest, paid };
    if (window.Analytics) Analytics.emit("daily_course_end", { cleared: !!cleared, score: S.score, target: info.target, attempts: d.attempts });
  },
  /* ---------- receipt replay (E2): local only, proves nothing to anyone else ---------- */
  receipt() { try { return JSON.parse(SafeStorage.get(this.RKEY) || "null"); } catch (e) { return null; } },
  verify(rc) {
    if (!rc || rc.v !== 1 || !Array.isArray(rc.steps)) return { ok: false, why: "format" };
    const info = this.info(rc.date, rc.salt);
    if (info.dl !== rc.dl || info.target !== rc.target) return { ok: false, why: "course" };
    const set = new Set(rc.steps);
    Sim.begin(info.seed, info.dl, 800); this.apply(info);
    let t = 0, out;
    try { for (; t < 120 * 600 && !S.simResult && S.state === "playing"; t++) Sim.tick(set.has(t));
      out = { score: S.score, result: S.simResult, ticks: t, hash: Sim.hash() }; }
    finally { Sim.end(); }
    out.ok = out.score === rc.score && out.hash === rc.hash && (out.result === "clear") === !!rc.cleared;
    return out;
  },
  /* ---------- share (spoiler-free; never rewarded) ---------- */
  EMOJI: { ok: "🟩", warn: "🟨", crash: "🟧", none: "⬜" },
  shareText(r, attempts) {
    const sq = this.squares(r).map(s => this.EMOJI[s]).join("");
    return [I18N.t("share_head", { date: r.date }), sq, I18N.t(attempts === 1 ? "share_score_one" : "share_score", { s: r.score, n: r.target, t: attempts }) + (r.slow ? " · " + I18N.t("share_slow") : ""),
      I18N.t("share_unverified")].join("\n");
  },
  card(r, attempts) { // 1080×1350 PNG canvas, Dipwing palette. No seed, layout, name or device id.
    const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const c = cv.getContext("2d"), C = (window.IDENTITY && IDENTITY.C) || {};
    const ink = C.ink || "#1A1433", cream = "#FFF8EC", col = { ok: "#2FB59A", warn: "#FFC23D", crash: C.coral || "#FF6B4A", none: "#D9D3E6" };
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, C.tornis || "#3B4CC0"); g.addColorStop(1, C.tornisDeep || "#232B7A");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    c.fillStyle = cream; c.strokeStyle = ink; c.lineWidth = 10; rr(70, 150, W - 140, H - 300, 56); c.fill(); c.stroke();
    c.textAlign = "center"; c.fillStyle = cream; c.font = "800 92px 'Baloo 2', system-ui, sans-serif"; c.fillText("dipwing", W / 2, 118);
    c.fillStyle = ink; c.font = "800 58px 'Baloo 2', system-ui, sans-serif"; c.fillText(I18N.t("card_title"), W / 2, 260);
    c.font = "600 40px Nunito, system-ui, sans-serif"; c.fillText(r.date + " (UTC)", W / 2, 320);
    const sq = this.squares(r), S0 = 170, gap = 28, gx = (W - (4 * S0 + 3 * gap)) / 2;
    sq.forEach((s, i) => { const x = gx + (i % 4) * (S0 + gap), y = 380 + Math.floor(i / 4) * (S0 + gap);
      c.fillStyle = col[s]; c.lineWidth = 8; c.strokeStyle = ink; rr(x, y, S0, S0, 30); c.fill(); c.stroke(); });
    c.fillStyle = ink; c.font = "800 120px 'Baloo 2', system-ui, sans-serif"; c.fillText(r.score + "/" + r.target, W / 2, 1060);
    c.font = "600 42px Nunito, system-ui, sans-serif";
    c.fillText(I18N.t(attempts === 1 ? "card_tries_one" : "card_tries", { t: attempts }) + (r.cleared ? " · ✓" : "") + (r.slow ? " · " + I18N.t("share_slow") : ""), W / 2, 1125);
    c.fillStyle = C.coral || "#FF6B4A"; rr(W / 2 - 330, 1158, 660, 70, 35); c.fill();
    c.fillStyle = "#fff"; c.font = "800 34px Nunito, system-ui, sans-serif"; c.fillText(I18N.t("card_unverified"), W / 2, 1205);
    c.fillStyle = cream; c.font = "600 30px Nunito, system-ui, sans-serif"; c.fillText(I18N.t("card_foot"), W / 2, 1300);
    return cv;
  },
  /* ---------- course panel (menu entry + after every run) ---------- */
  open() {
    if (!this.ON || !courseOv) return;
    AudioFX.ensure(); hideAll(); hud.hidden = true;
    this.render(); courseOv.hidden = false;
  },
  render() {
    const info = this.info(this.today()), d = this.forDate(info.date), res = S.dailyResult;
    const showRes = res && res.r.date === info.date && S.runMode === "daily" && S.dailyEnded;
    const doubleBtn = $("courseDoubleRunBtn");
    const runAlreadyDoubled = !!(window.SaveV2 && SaveV2.hasRunDoubleClaim && SaveV2.hasRunDoubleClaim(Econ.runId));
    if (doubleBtn) {
      doubleBtn.hidden = !(showRes && Econ.adsStubEnabled() && Econ.runEarned > 0 && !S.hardcore && !runAlreadyDoubled);
      doubleBtn.textContent = I18N.t("double_run_coins");
    }
    $("courseSub").textContent = I18N.t("course_sub", { date: info.date, kind: I18N.t("course_kind_" + info.kind), n: info.target });
    $("courseCheck").textContent = !info.checked ? I18N.t("course_unchecked") : info.hard ? I18N.t("course_hard") : "";
    $("courseCheck").hidden = !$("courseCheck").textContent;
    $("courseResult").hidden = !showRes;
    if (showRes) $("courseResult").textContent = (res.r.cleared ? I18N.t("course_result_clear", { s: res.r.score, n: res.r.target }) : I18N.t("course_result_crash", { s: res.r.score, n: res.r.target })) +
      (res.isBest && d.attempts > 1 ? " · " + I18N.t("course_newbest") : "") + (res.paid ? " · +" + res.paid + " C" : "") + (res.r.continued ? " · ⟲" : "");
    const show = showRes ? res.r : d.best;
    const sqEl = $("courseSquares"); sqEl.innerHTML = "";
    if (show) for (const s of this.squares(show)) { const b = document.createElement("span"); b.className = "csq " + s; sqEl.appendChild(b); }
    sqEl.setAttribute("aria-label", show ? this.shareText(show, d.attempts).split("\n")[2] : I18N.t("course_none"));
    $("courseBest").textContent = d.best ? d.best.score + "/" + d.best.target + (d.best.cleared ? " ✓" : "") : "—";
    $("courseTries").textContent = d.attempts;
    const amt = (window.ECON && ECON.rewards && ECON.rewards.dailyCourse) | 0;
    $("courseReward").textContent = d.paid === info.date ? I18N.t("course_reward_done", { n: amt }) : I18N.t("course_reward", { n: amt });
    $("courseSlow").hidden = !(show && show.slow);
    $("coursePlayBtn").innerHTML = I18N.t(d.attempts ? "course_again" : "course_play");
    const shareClean = !!d.best && !(showRes && res.r.continued);
    for (const id of ["courseShareBtn", "courseCopyBtn", "courseDlBtn"]) $(id).disabled = !shareClean;
    $("courseShareText").value = shareClean ? this.shareText(d.best, d.attempts) : "";
    $("courseShareText").hidden = true; $("courseStatus").textContent = "";
    try { if (window.GapsUI) GapsUI.fillMandates(); } catch (e) {}
  },
  menuButton() {
    const slot = $("dailyCourseSlot"); if (!slot) return;
    if (!this.ON) { slot.innerHTML = ""; return; }
    const info = this.info(this.today()), d = this.forDate(info.date);
    let b = $("dailyCourseBtn");
    if (!b) { b = document.createElement("button"); b.id = "dailyCourseBtn"; b.className = "btn secondary"; b.type = "button";
      b.onclick = () => { AudioFX.click(); this.open(); }; slot.appendChild(b); }
    b.innerHTML = I18N.t("course_btn", { n: info.target }) + (d.best ? " · " + d.best.score + "/" + info.target + (d.best.cleared ? " ✓" : "") : "");
  },
  async share() {
    const d = this.forDate(this.today()); if (!d.best) return;
    const text = this.shareText(d.best, d.attempts);
    try {
      if (navigator.share) {
        let files = null;
        try { const blob = await new Promise(res => this.card(d.best, d.attempts).toBlob(res, "image/png"));
          const f = new File([blob], "dipwing-daily-" + d.best.date + ".png", { type: "image/png" });
          if (navigator.canShare && navigator.canShare({ files: [f] })) files = [f]; } catch (e) {}
        await navigator.share(files ? { text, files } : { text });
        $("courseStatus").textContent = I18N.t("course_shared"); return;
      }
    } catch (e) { if (e && e.name === "AbortError") return; }
    return this.copy();
  },
  async copy() {
    const d = this.forDate(this.today()); if (!d.best) return;
    const text = this.shareText(d.best, d.attempts), ta = $("courseShareText");
    ta.value = text;
    try { await navigator.clipboard.writeText(text); $("courseStatus").textContent = I18N.t("course_copied"); return true; }
    catch (e) { ta.hidden = false; ta.focus(); ta.select(); $("courseStatus").textContent = I18N.t("course_copy_fail"); return false; }
  },
  download() {
    const d = this.forDate(this.today()); if (!d.best) return;
    const cv = this.card(d.best, d.attempts);
    cv.toBlob(blob => { if (!blob) return; const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = "dipwing-daily-" + d.best.date + ".png"; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }, "image/png");
    $("courseStatus").textContent = I18N.t("course_downloaded");
  }
};
if ($("coursePlayBtn")) {
  $("coursePlayBtn").onclick = () => { AudioFX.click(); Daily.showReady(); };
  $("courseShareBtn").onclick = () => { AudioFX.click(); Daily.share(); };
  $("courseCopyBtn").onclick = () => { AudioFX.click(); Daily.copy(); };
  $("courseDlBtn").onclick = () => { AudioFX.click(); Daily.download(); };
  $("courseMenuBtn").onclick = () => { AudioFX.click(); showMenu(); };
}
/* ============================================================
   Round 3 · idea 4 · E9: SCOUT RUN (spejarrunda) — optional practice.
   - Same level, same seed as the attempt you just died on (or a fresh one from the ready card).
   - You cannot crash: a hit is counted once per obstacle and you fly on; the ground bounces you up.
   - Telegraph: a dashed line through the centre of the next two gaps.
   - NEVER calls Econ.awardPipe / awardFirstClear, store.setBestFor / setCleared / setMedal, unlocked++,
     Daily or Analytics level events. No fanfare, no confetti. Sim never runs in scout mode (Sim.begin
     forces runMode "adventure"), so solvability/physics tooling is unaffected.
   - Flag: ?scout=0 or SafeStorage "pfb_scout"="0" hides every entry point. Offered from level SCOUT_FROM.
   ============================================================ */
const SCOUT_ON = (function () {
  try {
    if (!(window.GAME_BUILD && window.GAME_BUILD.testHooks === true)) return false;
    const q = new URLSearchParams(location.search).get("scout");
    if (q === "0") return false;
    if (q === "1") return true;
    return window.SafeStorage ? SafeStorage.get("pfb_scout") === "1" : false;
  } catch (e) { return false; }
})();
const SCOUT_FROM = 18; // where D24 starts to drop sharply (difficulty sweep v0.6)
const Scout = {
  offered(level) { return SCOUT_ON && S.runMode === "adventure" && !S.overdrive && (S.levelLocal || level) >= SCOUT_FROM; },
  show(level, seed) {
    if (!SCOUT_ON) return;
    setLevel(level);
    resetCrashMarkDistance(); // ny visuell genomflygning av samma bana
    S.runMode = "scout"; S.diff = (S.cfg && S.cfg.dlv) || S.levelLocal || level; S.overdrive = false; S.odBaseTarget = null;
    S.state = "ready";
    S.score = 0; S.pipes = []; S.particles = []; S.popups = [];
    S.camX = 0; S.shake = 0; S.prevGapY = null;
    S.ptime = 0; S.__stepIdx = 0; LIVE_ACC.acc = 0;
    S.spawnLastFam = null; S.spawnCount = 0; S.simResult = null;
    S.runSeed = (seed >>> 0) || ((((Math.random() * 0xFFFFFFFF) >>> 0) ^ (level * 40503) ^ 0x5C0) >>> 0);
    S.scoutSeed = S.runSeed; S.scoutHits = 0; S.scoutGroundT = 0;
    window.RNG.reset(S.runSeed);
    resetBird();
    Econ.resetRun();
    hideAll(); readyOv.hidden = false; hud.hidden = false; syncAirLegend();
    updateHUD();
    const wi = WORLD_INFO[S.worldKey];
    $("readyPill").textContent = I18N.t("scout_pill", { n: level });
    $("readyTitle").textContent = I18N.t("scout_title", { n: level });
    $("readyDesc").innerHTML = I18N.t("scout_desc") + I18N.t("ready_mode_line", {
      m: I18N.t(S.mode === "sky" ? (window.THERMALS_ON ? "mode_sky_th" : "mode_sky") : "mode_classic"), s: S.runSeed });
    $("readyBtn").innerHTML = I18N.t("scout_start_btn");
    const sb = $("scoutBtn"); if (sb) { sb.hidden = false; sb.innerHTML = I18N.t("scout_official_btn"); }
    tutorial.hidden = true;
    if (typeof hideCoachTip === "function") hideCoachTip(true);
    void wi;
  },
  // called from stepPlaying instead of the lethal collision block
  collide(br, groundY) {
    if (S.bird.y + br >= groundY) {
      S.bird.y = groundY - br; S.bird.vy = TUNE.flapVelocity * 0.7;
      if (S.ptime - S.scoutGroundT > 0.6) { S.scoutGroundT = S.ptime; this.mark(S.bird.x, groundY - 24); }
    }
    for (const ob of S.pipes) {
      if (ob.scoutHit) continue;
      if (window.OBSTACLES[ob.fam].collide(ob, S.bird.x, S.bird.y, br, S)) { ob.scoutHit = true; this.mark(S.bird.x, S.bird.y - 26); }
    }
  },
  mark(x, y) {
    S.scoutHits++;
    if (S.simMode) return;
    if (window.FeedbackFX) FeedbackFX.notice("✕ " + I18N.t("scout_hit"), x, y);
    else S.popups.push({ x, y, t: 0, txt: "✕ " + I18N.t("scout_hit") });
    if (!reducedMotion()) burst(x, y, 6, true);
    AudioFX.click(); // soft existing tick — no crash sound, no new SFX
  },
  finish() {
    if (S.state !== "playing") return;
    S.state = "scoutdone";
    tutorial.hidden = true;
    hideAll(); hud.hidden = true;
    const n = S.score, h = S.scoutHits;
    $("scoutLine").textContent = h === 0 ? I18N.t("scout_done_clean") : I18N.t("scout_done_line", { h, n });
    $("scoutRealBtn").innerHTML = I18N.t("scout_real_btn", { n: S.level });
    $("scoutOv").hidden = false;
  },
  // telegraph: dashed line from the bird through the centre of the next two gaps (render only)
  draw(c) {
    const next = S.pipes.filter(o => !o.passed && o.x + o.w > S.bird.x - 12).slice(0, 2);
    if (!next.length) return;
    c.save();
    c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 3; c.setLineDash([10, 9]);
    if (!reducedMotion()) c.lineDashOffset = -((S.time * 40) % 19);
    c.beginPath(); c.moveTo(S.bird.x + 14, S.bird.y);
    for (const o of next) {
      const fam = window.OBSTACLES[o.fam];
      const g = fam.gapNow ? fam.gapNow(o) : { top: o.gapY - o.gap / 2, bot: o.gapY + o.gap / 2 };
      const cy = (g.top + g.bot) / 2;
      c.lineTo(o.x + 4, cy); c.lineTo(o.x + o.w - 4, cy);
    }
    c.stroke(); c.setLineDash([]);
    c.restore();
  }
};
if ($("scoutBtn")) $("scoutBtn").onclick = () => {
  AudioFX.click();
  if (S.runMode === "scout") showReady(S.level); else Scout.show(S.level, S.runSeed);
};
if ($("overScoutBtn")) $("overScoutBtn").onclick = () => { AudioFX.click(); Scout.show(S.level, S.lastOfficialSeed); };
if ($("scoutRealBtn")) $("scoutRealBtn").onclick = () => { AudioFX.click(); showReady(S.level); };
if ($("scoutAgainBtn")) $("scoutAgainBtn").onclick = () => { AudioFX.click(); Scout.show(S.level, S.scoutSeed); };
if ($("scoutMenuBtn")) $("scoutMenuBtn").onclick = () => { AudioFX.click(); showMenu(); };
/* ============================================================
   HARDCORE EXPEDITION (Martin t228u: bygg; design t66u p13 / DIPWING_UTVECKLINGSPLAN_2027 §Hardcore)
   - En expedition per värld: 3 sektioner × 16 hinder i följd = 48 hinder, ETT liv.
   - Ingen fortsättning, ingen checkpoint, ingen omstart mitt i, ingen reklam, ingen dubbling — aldrig.
   - Fast bana (fast frö) byggd av världens egna sena banor: sektion 1 = nivå 30 ★★, sektion 2 = nivå 35 ★★★,
     sektion 3 = nivå 40 ★★★, med +1 fartsteg (+4 %) och fartökning genom sektionerna. Samma Director och
     rättvisevalidator som kampanjen; tests/level-exploit.mjs kör samma exploitregler på alla fem.
   - Upplåsning: bossarna är pausade, så expeditionen öppnas när världens nivå 40 är klarad på ★ (testversionen: allt öppet).
   - Belöning: bara ett lokalt rekord och "Storm-märket" som status på kortet. Inga nya Coins/Fjädrar, inga nya
     belöningstyper (ekonomin är fas 4). Hinder ger samma Coins per rör som alla andra lägen (oförändrad regel).
   ============================================================ */
const Hardcore = {
  KEY: "pfb_hardcore_v1", PER: 16, SECTIONS: 3,
  SALT: { meadow: 3, tropic: 0, sunset: 0, winter: 0, magic: 0 }, // stor polish: meadow salt 3 (planner+reaktiv klarar 48; salt 0 dog på laser vid 43). Reglerna oförändrade.
  seedFor(worldId) {
    let h = 2166136261; const s = "dipwing-hardcore-v1-" + worldId + "#" + (this.SALT[worldId] || 0);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  },
  cfgFor(worldId) {
    const W = window.DipwingLevelData.byWorld[worldId];
    const t = (lv, tier) => W.levels[lv - 1].tiers[tier - 1];
    const base = t(40, 2), s1 = t(30, 2).familyPlan, s2 = t(35, 3).familyPlan, s3 = t(40, 3).familyPlan;
    const plan = ["classic"].concat(s1.slice(1, 1 + this.PER), s2.slice(1, 1 + this.PER), s3.slice(1, 1 + this.PER), s3.slice(17, 25));
    const target = this.PER * this.SECTIONS;
    return Object.assign({}, base, {
      level: W.start + 39, localLevel: 40, tier: 3, world: worldId, worldStart: W.start, worldEnd: W.start + 39,
      seed: this.seedFor(worldId), dlv: 40, speed: Math.round(base.speed * 1.04), ramp: 0.09, breathEvery: 8,
      target, obstacleCount: target, familyPlan: plan, phrases: null, hardcore: true, // BANOR P1-1: no level arc in the expedition
      creep: Object.assign({}, base.creep, { swarmGates: Array.from({ length: 10 }, (_, i) => 4 + i * 4) })
    });
  },
  catalog() { return WORLD_ORDER.map(d => ({ world: d.id, section: 0, level: d.end, seed: this.seedFor(d.id) })); },
  /* Sim/test: put an isolated Sim run into Hardcore mode (same as live). */
  applySim(worldId) { S.cfg = this.cfgFor(worldId); S.runMode = "hardcore"; S.diff = 40; S.overdrive = false; },
  load() { try { const v = JSON.parse(SafeStorage.get(this.KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } },
  rec(worldId) { const r = this.load()[worldId] || {}; return { best: r.best | 0, cleared: !!r.cleared, attempts: r.attempts | 0 }; },
  save(worldId, patch) { if (tuSandboxRun()) return; const v = this.load(); v[worldId] = Object.assign({}, v[worldId] || {}, patch); try { SafeStorage.set(this.KEY, JSON.stringify(v)); } catch (e) {} },
  unlocked(worldId) {
    if (TEST_UNLOCK) return true;
    try { return !!(window.DipwingStars && DipwingStars.isCleared(worldId, 40, 1)); } catch (e) { return false; }
  },
  section(score) { return Math.min(this.SECTIONS, 1 + Math.floor(Math.max(0, score) / this.PER)); },
  start(worldId) {
    if (!this.unlocked(worldId)) return;
    const def = WORLD_ORDER.find(d => d.id === worldId); if (!def) return;
    AudioFX.ensure();
    setLevelTier(3);
    setLevel(def.end); // world look of the final stretch
    S.cfg = this.cfgFor(worldId);
    S.runMode = "hardcore"; S.hardcore = true; S.diff = 40; S.overdrive = false; S.odBaseTarget = null;
    S.hcWorld = worldId; S.hcSection = 1;
    syncCrashMarksLevel("hc:" + worldId);
    resetCrashMarkDistance();
    S.continueReady = false; S.continueUsed = false; S.runContinued = false;
    if ($("continueReadyCostNote")) $("continueReadyCostNote").hidden = true;
    S.state = "ready";
    S.score = 0; S.pipes = []; S.particles = []; S.popups = [];
    S.camX = 0; S.shake = 0; S.prevGapY = null;
    S.ptime = 0; S.__stepIdx = 0; LIVE_ACC.acc = 0;
    S.spawnLastFam = null; S.spawnCount = 0; S.simResult = null;
    S.attempt++;
    S.runSeed = S.cfg.seed >>> 0; window.RNG.reset(S.runSeed);
    if (window.Creeps) Creeps.reset(S.runSeed, S.cfg);
    resetBird(); Econ.resetRun();
    this.save(worldId, { attempts: this.rec(worldId).attempts + 1 });
    hideAll(); readyOv.hidden = false; hud.hidden = false;
    updateHUD();
    const wi = WORLD_INFO[worldId];
    $("readyPill").innerHTML = '<span class="hc-mark" aria-hidden="true">⚡</span> ' + I18N.t("hc_pill", { icon: wi.icon, name: wi.name });
    $("readyTitle").textContent = I18N.t("hc_title", { name: wi.name });
    $("readyDesc").innerHTML = I18N.t("hc_desc", { n: this.PER, t: S.cfg.target }) + "<br><span class='tiny'>" + I18N.t("hc_best", { b: this.rec(worldId).best, t: S.cfg.target }) + "</span>";
    $("readyBtn").innerHTML = I18N.t("hc_btn");
    const sb = $("scoutBtn"); if (sb) sb.hidden = true;
    tutorial.hidden = true; hideCoachTip(true); syncAirLegend();
  },
  onPassed() { // live HUD: section banner (visual only, no checkpoint)
    const sec = this.section(S.score);
    if (sec !== S.hcSection && S.score < S.cfg.target) {
      S.hcSection = sec;
      if (window.FeedbackFX) FeedbackFX.milestone("⚡ " + I18N.t("hc_section", { s: sec, n: this.SECTIONS }));
      else S.popups.push({ x: S.W / 2, y: S.H * 0.28, t: 0, txt: "⚡ " + I18N.t("hc_section", { s: sec, n: this.SECTIONS }) });
      try { AudioFX.milestone(); } catch (e) {}
    }
  },
  over(win) {
    const w = S.hcWorld, r = this.rec(w), best = Math.max(r.best, S.score);
    this.save(w, { best, cleared: r.cleared || !!win });
    try { if (win && window.SPECIES && SPECIES.syncFeats) SPECIES.syncFeats(); } catch (e) {}
    hideAll(); hud.hidden = true;
    const ov = $("hardcoreOv"); if (!ov) { showMenu(); return; }
    const wi = WORLD_INFO[w];
    $("hcOvKicker").textContent = win ? I18N.t("hc_win_kicker") : I18N.t("hc_over_kicker");
    $("hcOvTitle").textContent = win ? I18N.t("hc_win_title", { name: wi.name }) : I18N.t("hc_over_title", { s: this.section(S.score), n: this.SECTIONS });
    $("hcOvScore").textContent = S.score + " / " + S.cfg.target;
    $("hcOvBest").textContent = best + (S.score > r.best && S.score > 0 ? I18N.t("new_best") : "");
    $("hcOvBadge").hidden = !(win || r.cleared);
    const q = $("hcOvQuote"); if (q) { if (win) { q.textContent = ""; q.hidden = true; } else showCrashQuote(q); }
    ov.hidden = false;
    if (win) { try { AudioFX.worldComplete(); } catch (e) {} }
  },
  retry() { this.start(S.hcWorld); },
  exit() { S.hardcore = false; S.runMode = "adventure"; }
};
/* ============================================================
   Mastery skins (Martin t239u): per-bird Gold / Diamond variants, unlocked ONLY by skill with that bird.
   Thresholds are data (DW_LIVING.MASTERY.thresholds). Own save key pfb_bird_mastery_v1 with safe defaults:
     { v: 1, b: { <birdId>: { c: [levels cleared], s3: [levels cleared on ★★★] } }, eq: { <birdId>: "base"|"gold"|"diamond" } }
   No Coins, no Feathers, never purchasable, no economy writes. Not part of the save migration (a missing/broken key = empty).
   Test-unlock overlay (TEST_UNLOCK): every skin reads as unlocked; a chosen skin the real save has not earned is kept in
   sessionStorage only (like TestUnlock.eq), never in the save.
   ============================================================ */
const MASTERY_KEY = "pfb_bird_mastery_v1", MASTERY_TU_KEY = "dw_testunlock_mastery";
const Mastery = {
  _c: null,
  load() {
    if (this._c) return this._c;
    let v = null; try { v = JSON.parse(SafeStorage.get(MASTERY_KEY) || "null"); } catch (e) { v = null; }
    const ok = v && typeof v === "object" && v.v === 1;
    this._c = { v: 1, b: ok && v.b && typeof v.b === "object" ? v.b : {}, eq: ok && v.eq && typeof v.eq === "object" ? v.eq : {} };
    return this._c;
  },
  save() { try { SafeStorage.set(MASTERY_KEY, JSON.stringify(this._c)); } catch (e) {} },
  stat(id) { const s = this.load().b[id]; return { c: s && Array.isArray(s.c) ? s.c : [], s3: s && Array.isArray(s.s3) ? s.s3 : [] }; },
  /* called from levelClear() for real (non-sandbox, non-continued) adventure clears only */
  recordClear(id, level, tier) {
    if (!id || !(level > 0)) return false;
    const c = this.load(), s = c.b[id] || (c.b[id] = { c: [], s3: [] });
    if (!Array.isArray(s.c)) s.c = []; if (!Array.isArray(s.s3)) s.s3 = [];
    let changed = false;
    if (!s.c.includes(level)) { s.c.push(level); changed = true; }
    if (tier >= 3 && !s.s3.includes(level)) { s.s3.push(level); changed = true; }
    if (changed) this.save();
    return changed;
  },
  progress(id) { return DW_LIVING.MASTERY.progress(this.stat(id)); },
  unlocked(id, skin) {
    if (skin === "base") return true;
    if (TEST_UNLOCK) return true;
    const p = this.progress(id); return skin === "gold" ? p.gold : skin === "diamond" ? p.diamond : false;
  },
  realUnlocked(id, skin) { if (skin === "base") return true; const p = this.progress(id); return skin === "gold" ? p.gold : skin === "diamond" ? p.diamond : false; },
  _tuc: null,
  _tu() { if (this._tuc) return this._tuc; let v = {}; try { v = JSON.parse(sessionStorage.getItem(MASTERY_TU_KEY) || "{}") || {}; } catch (e) { v = {}; } return (this._tuc = v); },
  equipped(id) {
    if (TEST_UNLOCK) { const t = this._tu(); if (t[id] && this.unlocked(id, t[id])) return t[id]; }
    const s = this.load().eq[id]; return s && DW_LIVING.MASTERY.skins.includes(s) && this.realUnlocked(id, s) ? s : "base";
  },
  equip(id, skin) {
    if (!DW_LIVING.MASTERY.skins.includes(skin) || !this.unlocked(id, skin)) return false;
    if (TEST_UNLOCK && !this.realUnlocked(id, skin)) { const t = this._tu(); t[id] = skin; try { sessionStorage.setItem(MASTERY_TU_KEY, JSON.stringify(t)); } catch (e) {} return true; }
    if (TEST_UNLOCK) { const t = this._tu(); delete t[id]; try { sessionStorage.setItem(MASTERY_TU_KEY, JSON.stringify(t)); } catch (e) {} }
    const c = this.load(); if (skin === "base") delete c.eq[id]; else c.eq[id] = skin; this.save(); return true;
  }
};
window.DW_MASTERY = Mastery;
/* shop: the three skin chips under a bird card (Standard · Guld · Diamant) */
function masteryRow(birdId, onChange) {
  const row = document.createElement("div"); row.className = "mastery-row"; row.setAttribute("role", "group"); row.setAttribute("aria-label", I18N.t("mastery_title"));
  const p = Mastery.progress(birdId), cur = Mastery.equipped(birdId);
  for (const skin of DW_LIVING.MASTERY.skins) {
    const open = Mastery.unlocked(birdId, skin), b = document.createElement("button");
    b.type = "button"; b.className = "mchip mchip-" + skin + (cur === skin ? " on" : "") + (open ? "" : " locked"); b.dataset.skin = skin;
    b.setAttribute("aria-pressed", cur === skin ? "true" : "false");
    const req = skin === "gold" ? I18N.t("mastery_req_gold", { n: p.goldNeed, c: Math.min(p.clears, p.goldNeed) })
      : skin === "diamond" ? I18N.t("mastery_req_diamond", { n: p.diamondNeed, c: Math.min(p.threeStar, p.diamondNeed) }) : "";
    b.title = I18N.t("mastery_" + skin) + (req ? " · " + req : "");
    b.innerHTML = '<span class="mchip-art" data-s3d="' + escAttr(JSON.stringify({ kind: "bird", bird: birdId, skin, size: 40 })) + '"><i class="mgem"></i></span><span class="mchip-name">' +
      I18N.t("mastery_" + skin) + "</span>" + (open ? "" : '<small class="mchip-req">' + dwIcon("lock", "mchip-lock") + (skin === "gold" ? Math.min(p.clears, p.goldNeed) + "/" + p.goldNeed : Math.min(p.threeStar, p.diamondNeed) + "/" + p.diamondNeed) + "</small>");
    b.disabled = !open;
    b.addEventListener("click", e => { e.stopPropagation(); if (Mastery.equip(birdId, skin)) { try { AudioFX.click(); } catch (er) {} onChange && onChange(); } });
    row.appendChild(b);
  }
  return row;
}
function escAttr(s) { return String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]); }
/* ============================================================
   SÄSONGSEVENT – banor + meny (Martin t272u/t273u). Data och datum: src/events.js (window.DW_EVENTS).
   - Eventbanor ("Julbanor", "Halloweenbanor"): 3 per event, bara medan eventet pågår (eller ?event=jul|halloween).
     En bana = en befintlig världsnivå (samma Director, samma hinder, samma hitboxar) med eget fast frö och kortare mål.
     Inget i sim-core ändras; utseendet (himmel, rekvisita, randiga/knotiga rör) är bara presentation (r3d-events.js).
   - Ett liv per försök (som Hardcore): ingen fortsättning, ingen dubbling. Coins per rör som i alla lägen (oförändrad regel).
     Belöning: lokalt rekord + "klarad"-märke. Inga nya valutor/belöningar här – monet-grenen kan läsa DW_EVENTS.onClear.
   - Meny: liten eventbanderoll ovanför SPELA → eventkortet med banorna. Inställningar: "Säsongsteman" på/av.
   ============================================================ */
const Events = {
  KEY: "pfb_events_v1", ONE_LIFE: true,
  ev() { return DW_EVENTS.active(new Date()); },
  load() { try { const v = JSON.parse(SafeStorage.get(this.KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } },
  rec(id) { const r = this.load()[id] || {}; return { best: r.best | 0, cleared: !!r.cleared, attempts: r.attempts | 0 }; },
  save(id, patch) { if (tuSandboxRun()) return; const v = this.load(); v[id] = Object.assign({}, v[id] || {}, patch); try { SafeStorage.set(this.KEY, JSON.stringify(v)); } catch (e) {} },
  globalLevel(c) { const d = WORLD_ORDER.find(w => w.id === c.world) || WORLD_ORDER[0]; return d.start + c.lv - 1; },
  /* the course config: the world level's own (validated) tier config + own seed + shorter target. Pure – used live and in Sim. */
  cfgFor(courseId) {
    const hit = DW_EVENTS.byCourse(courseId); if (!hit) return null;
    const c = hit.course, g = this.globalLevel(c), base = levelConfig(g, { tier: c.tier || 1 });
    const plan = base.familyPlan.slice(0, Math.max(c.target + 8, Math.min(base.familyPlan.length, c.target + 12)));
    return Object.assign({}, base, { seed: DW_EVENTS.courseSeed(c.id, c.salt), target: c.target, obstacleCount: c.target, familyPlan: plan, phrases: null, // BANOR P1-1: event courses keep their own rhythm (P2-6 later)
      eventCourse: c.id, eventId: hit.event.id });
  },
  applySim(courseId) { const cfg = this.cfgFor(courseId); if (!cfg) return false; S.cfg = cfg; S.runMode = "event"; S.diff = cfg.dlv || cfg.localLevel || 1; S.overdrive = false; S.evCourse = courseId; return true; },
  available(courseId) { const hit = DW_EVENTS.byCourse(courseId), e = this.ev(); return !!(hit && e && hit.event.id === e.id); },
  start(courseId) {
    if (!this.available(courseId)) return false;
    const hit = DW_EVENTS.byCourse(courseId), c = hit.course;
    AudioFX.ensure();
    setLevelTier(c.tier || 1);
    setLevel(this.globalLevel(c)); // world look + palette of the base level
    S.cfg = this.cfgFor(courseId);
    S.runMode = "event"; S.evCourse = courseId; S.evId = hit.event.id;
    S.hardcore = true; // one-life flag: blocks continue + double everywhere (same rule set as Hardcore), not the Hardcore UI
    S.diff = S.cfg.dlv || c.lv; S.overdrive = false; S.odBaseTarget = null;
    syncCrashMarksLevel("ev:" + courseId); resetCrashMarkDistance();
    S.continueReady = false; S.continueUsed = false; S.runContinued = false;
    if ($("continueReadyCostNote")) $("continueReadyCostNote").hidden = true;
    S.state = "ready";
    S.score = 0; S.pipes = []; S.particles = []; S.popups = [];
    S.camX = 0; S.shake = 0; S.prevGapY = null;
    S.ptime = 0; S.__stepIdx = 0; LIVE_ACC.acc = 0;
    S.spawnLastFam = null; S.spawnCount = 0; S.simResult = null;
    S.attempt++;
    S.runSeed = S.cfg.seed >>> 0; window.RNG.reset(S.runSeed);
    if (window.Creeps) Creeps.reset(S.runSeed, S.cfg);
    resetBird(); Econ.resetRun();
    this.save(courseId, { attempts: this.rec(courseId).attempts + 1 });
    hideAll(); readyOv.hidden = false; hud.hidden = false;
    updateHUD();
    const e = hit.event;
    $("readyPill").innerHTML = '<span aria-hidden="true">' + e.icon + "</span> " + I18N.t("ev_pill", { name: I18N.t(e.nameKey) });
    $("readyTitle").textContent = c.icon + " " + I18N.t(c.nameKey);
    $("readyDesc").innerHTML = I18N.t(c.descKey) + "<br>" + I18N.t("ev_ready_desc", { t: c.target }) + "<br><span class='tiny'>" +
      I18N.t("ev_best", { b: this.rec(courseId).best, t: c.target }) + "</span>";
    $("readyBtn").innerHTML = I18N.t("ev_play");
    const sb = $("scoutBtn"); if (sb) sb.hidden = true;
    tutorial.hidden = true; hideCoachTip(true); syncAirLegend();
    if (window.Analytics) Analytics.emit("event_course_start", { event: e.id, course: courseId });
    return true;
  },
  hud() { levelPill.innerHTML = '<span aria-hidden="true">' + ((DW_EVENTS.byCourse(S.evCourse) || { course: { icon: "" } }).course.icon) + "</span> " + I18N.t("ev_hud", { p: S.score, t: S.cfg.target }); progressFill.style.width = clamp(S.score / S.cfg.target * 100, 0, 100) + "%"; },
  onClear() { // live clear (levelClear): own result card, no campaign records/missions/first-clear bonus
    Econ.flush();
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
    S.state = "clear"; S.clearT = 0; AudioFX.fanfare(); confetti(); tutorial.hidden = true;
  },
  over(win) {
    const id = S.evCourse, hit = DW_EVENTS.byCourse(id); if (!hit) { showMenu(); return; }
    const r = this.rec(id), best = Math.max(r.best, S.score);
    this.save(id, { best, cleared: r.cleared || !!win });
    if (win && typeof DW_EVENTS.onClear === "function") { try { DW_EVENTS.onClear(hit.event.id, id); } catch (e) {} } // hook for monet (rewards live there)
    hideAll(); hud.hidden = true;
    const ov = $("eventOv"); if (!ov) { showMenu(); return; }
    this.view("result");
    $("evResKicker").textContent = win ? I18N.t("ev_win_kicker") : I18N.t("ev_over_kicker");
    $("evResTitle").textContent = hit.course.icon + " " + I18N.t(hit.course.nameKey);
    $("evResScore").textContent = S.score + " / " + S.cfg.target;
    $("evResBest").textContent = best + (S.score > r.best && S.score > 0 ? I18N.t("new_best") : "");
    $("evResBadge").hidden = !(win || r.cleared);
    const q = $("evResQuote"); if (q) { q.textContent = win ? "" : crashQuoteFor(S.lastKiller); q.hidden = win; }
    ov.hidden = false;
    if (win) { try { AudioFX.worldComplete(); } catch (e) {} }
    if (window.Analytics) Analytics.emit("event_course_end", { course: id, score: S.score, cleared: !!win });
  },
  retry() { this.start(S.evCourse); },
  exit() { if (S.runMode === "event") { S.hardcore = false; S.runMode = "adventure"; } },
  /* ---------- UI ---------- */
  css: `#evBanner{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;margin:0 0 8px;padding:6px 12px;border-radius:14px;border:2px solid var(--ev-ink,#1A1433);
      background:linear-gradient(90deg,var(--ev-a,#E8434B),var(--ev-b,#B71C2C));color:#fff;font-family:inherit;font-weight:800;font-size:14px;line-height:1.15;cursor:pointer;box-shadow:0 3px 0 rgba(26,20,51,.55);text-align:left}
    #evBanner .ev-ico{font-size:20px}#evBanner .ev-txt{flex:1;min-width:0}#evBanner .ev-sub{display:block;font-weight:700;font-size:11.5px;opacity:.92}
    #evBanner .ev-go{font-size:18px;opacity:.9}#evBanner[hidden]{display:none !important}
    #eventOv .card.ev-card{background:linear-gradient(180deg,var(--ev-c1,#14324A),var(--ev-c2,#24527A)) !important;color:#fff;border-color:var(--ev-a,#E8434B)}
    #eventOv .card.ev-card h1,#eventOv .card.ev-card .scoreline,#eventOv .card.ev-card .scoreline b,#eventOv .card.ev-card .scoreline span{color:#fff !important}
    #eventOv .ev-list{display:flex;flex-direction:column;gap:8px;margin:10px 0}
    #eventOv .ev-course{display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 10px;border-radius:14px;border:2px solid rgba(255,255,255,.35);background:rgba(255,255,255,.1);color:#fff;text-align:left;font:inherit;cursor:pointer}
    #eventOv .ev-course .ev-ci{font-size:24px}#eventOv .ev-course .ev-cn{font-weight:800;font-size:15px;display:block}#eventOv .ev-course .ev-cd{font-size:11.5px;opacity:.88;display:block}
    #eventOv .ev-course .ev-cb{margin-left:auto;font-weight:800;font-size:13px;white-space:nowrap}
    #eventOv .ev-note{font-size:11.5px;opacity:.85;margin-top:4px}#eventOv .ev-badge{display:inline-block;margin:4px 0;padding:3px 10px;border-radius:99px;background:var(--ev-a,#E8434B);font-weight:800;font-size:12px}`,
  html: `<div class="overlay" id="eventOv" hidden><div class="card ev-card" role="dialog" aria-labelledby="evTitle">
      <div id="evListView"><div class="neon" id="evKicker"></div><h1 style="font-size:24px;" id="evTitle"></h1><p class="desc" id="evDesc" style="color:#fff"></p>
        <div class="ev-list" id="evList"></div><div class="ev-note" id="evNote"></div>
        <button class="btn secondary" id="evBackBtn" style="margin-top:8px"></button></div>
      <div id="evResView" hidden><div class="neon" id="evResKicker"></div><h1 style="font-size:24px;" id="evResTitle"></h1>
        <div class="ev-badge" id="evResBadge" hidden></div>
        <div class="scoreline"><span id="evResScoreL"></span><b id="evResScore">0</b></div>
        <div class="scoreline"><span id="evResBestL"></span><b id="evResBest">0</b></div>
        <p class="crash-quote" id="evResQuote" hidden></p>
        <button class="btn green" id="evRetryBtn"></button>
        <div class="btnrow"><button class="btn secondary" id="evCoursesBtn"></button><button class="btn secondary" id="evMenuBtn"></button></div></div>
    </div></div>`,
  mount() {
    if (this._mounted) return; this._mounted = true;
    try { const st = document.createElement("style"); st.id = "evStyle"; st.textContent = this.css; document.head.appendChild(st); } catch (e) {}
    document.body.insertAdjacentHTML("beforeend", this.html);
    const pb = $("playBtn"); if (pb && pb.parentNode) { const b = document.createElement("button"); b.id = "evBanner"; b.type = "button"; b.hidden = true; pb.parentNode.insertBefore(b, pb); b.onclick = () => { AudioFX.click(); this.openList(); }; }
    const mb = $("motionBtn"); if (mb && mb.parentNode) {
      mb.insertAdjacentHTML("afterend", '<div class="neon" id="seasonThemeLabel" style="margin-top:10px;"></div><button class="btn secondary" id="seasonThemeBtn"></button>');
      $("seasonThemeBtn").onclick = () => { AudioFX.click(); DW_EVENTS.setThemingEnabled(!DW_EVENTS.themingEnabled()); this.syncSettings(); };
    }
    $("evBackBtn").onclick = () => { AudioFX.click(); showMenu(); };
    $("evRetryBtn").onclick = () => { AudioFX.click(); this.retry(); };
    $("evCoursesBtn").onclick = () => { AudioFX.click(); this.exit(); this.openList(); };
    $("evMenuBtn").onclick = () => { AudioFX.click(); this.exit(); showMenu(); };
  },
  paint(e) { const ov = $("eventOv"), bn = $("evBanner"); const set = el => { if (!el || !e) return; el.style.setProperty("--ev-a", e.accent); el.style.setProperty("--ev-b", e.id === "halloween" ? "#8A3FC0" : "#B71C2C"); el.style.setProperty("--ev-ink", e.ink);
      el.style.setProperty("--ev-c1", e.id === "halloween" ? "#1E0F2E" : "#10283F"); el.style.setProperty("--ev-c2", e.id === "halloween" ? "#4A2160" : "#24527A"); }; set(ov); set(bn); },
  refreshMenu() {
    this.mount();
    const bn = $("evBanner"); if (!bn) return;
    const e = this.ev(); bn.hidden = !e || !e.courses.length; if (bn.hidden) return;
    this.paint(e);
    const done = e.courses.filter(c => this.rec(c.id).cleared).length, left = DW_EVENTS.daysLeft(e, new Date());
    const out = '<span class="ev-ico" aria-hidden="true">' + e.icon + '</span><span class="ev-txt">' + I18N.t("ev_banner", { name: I18N.t(e.nameKey) }) +
      '<span class="ev-sub">' + I18N.t(left > 0 ? "ev_banner_sub" : "ev_banner_sub_nod", { n: e.courses.length, c: done, d: left }) + '</span></span><span class="ev-go" aria-hidden="true">›</span>';
    if (bn.innerHTML !== out) bn.innerHTML = out;
    bn.setAttribute("aria-label", I18N.t("ev_banner", { name: I18N.t(e.nameKey) }));
  },
  view(which) { $("evListView").hidden = which !== "list"; $("evResView").hidden = which !== "result";
    $("evResScoreL").textContent = I18N.t("over_score"); $("evResBestL").textContent = I18N.t("hc_record");
    $("evRetryBtn").textContent = I18N.t("ev_retry"); $("evCoursesBtn").textContent = I18N.t("ev_courses_btn"); $("evMenuBtn").textContent = I18N.t("menu_btn");
    $("evResBadge").textContent = I18N.t("ev_badge"); $("evBackBtn").textContent = I18N.t("worlds_back"); },
  openList() {
    this.mount(); const e = this.ev(); if (!e) return showMenu();
    S.state = "menu"; hideAll(); hud.hidden = true; this.paint(e); this.view("list");
    $("evKicker").textContent = e.icon + " " + I18N.t("ev_kicker", { name: I18N.t(e.nameKey) });
    $("evTitle").textContent = I18N.t("ev_courses_" + e.id);
    $("evDesc").textContent = I18N.t("ev_desc_" + e.id);
    const L = $("evList"); L.innerHTML = "";
    for (const c of e.courses) {
      const r = this.rec(c.id), b = document.createElement("button"); b.type = "button"; b.className = "ev-course"; b.id = "evc_" + c.id;
      b.innerHTML = '<span class="ev-ci" aria-hidden="true">' + c.icon + '</span><span><span class="ev-cn">' + I18N.t(c.nameKey) + '</span><span class="ev-cd">' + I18N.t(c.descKey) + "</span></span>" +
        '<span class="ev-cb">' + (r.cleared ? "✓ " : "") + r.best + "/" + c.target + "</span>";
      b.onclick = () => { AudioFX.click(); this.start(c.id); };
      L.appendChild(b);
    }
    const dl = DW_EVENTS.daysLeft(e, new Date()); $("evNote").textContent = I18N.t(dl > 0 ? "ev_note" : "ev_note_nod", { d: dl });
    $("eventOv").hidden = false;
  },
  syncSettings() { const l = $("seasonThemeLabel"), b = $("seasonThemeBtn"); if (!l || !b) return; l.textContent = I18N.t("settings_season");
    b.textContent = "🎄 " + I18N.t(DW_EVENTS.themingEnabled() ? "season_on" : "season_off"); b.setAttribute("aria-pressed", DW_EVENTS.themingEnabled() ? "true" : "false"); }
};
DW_EVENTS.startCourse = id => Events.start(id);
DW_EVENTS.openList = () => Events.openList();
DW_EVENTS.cfgFor = id => Events.cfgFor(id);
DW_EVENTS.record = id => Events.rec(id);
/* visual gate palette for the 3D renderer (72-render3d.js): only during an event run */
DW_EVENTS.gatePal = st => { if (!st || st.runMode !== "event" || !st.evCourse) return null; const h = DW_EVENTS.byCourse(st.evCourse); return h ? h.course.gate : null; };
/* the course the 3D add-on should dress (state "ready"/"playing"/"dying"/"clear" of an event run) */
DW_EVENTS.courseNow = () => (S.runMode === "event" && S.evCourse && S.state !== "menu") ? (DW_EVENTS.byCourse(S.evCourse) || {}).course || null : null;
/* menu world swap (jul: snowy Vinter kit behind the menu tree, halloween: dusk) – presentation only */
DW_EVENTS.menuWorld = st => { if (!st || st.state !== "menu" || !DW_EVENTS.themingEnabled()) return null; const th = DW_EVENTS.menuTheme(new Date()); if (!th || !th.event) return null; const e = DW_EVENTS.EVENTS.find(x => x.id === th.event); return e && e.menuWorld || null; };
/* Gaps pass UI: settings extras, next-goal card, challenge entry, records,
   export hint, trailer button. Presentation only; no physics, no economy. */
const GapsUI = {
  _challenge: null,
  activeChallenge() { return this._challenge; },
  setChallenge(ch) { this._challenge = ch || null; return this._challenge; },
  parseIncoming() {
    try {
      const q = new URLSearchParams(location.search).get("c") || (location.hash && /[?&#]c=/.test(location.hash) ? decodeURIComponent((location.hash.match(/c=([^&]+)/) || [])[1] || "") : "");
      const ch = window.GapsSocial && q ? GapsSocial.decodeChallenge(q) : null;
      if (ch) this._challenge = ch;
      return ch;
    } catch (e) { return null; }
  },
  showNextGoal(where) {
    const el = $(where || "overNextGoal");
    if (!el) return;
    let g = null;
    try { g = window.GapsGoals && GapsGoals.next(); } catch (e) {}
    if (!g || !g.text) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = g.meta ? (g.text + " · " + g.meta) : g.text;
    const chBtn = $("overChallengeBtn");
    if (chBtn) chBtn.hidden = !((window.S && S.score) | 0);
  },
  syncSettingsExtras() {
    try {
      const hp = $("hapticsBtn");
      if (hp) {
        const on = window.GapsPrefs && GapsPrefs.hapticsOn();
        const supp = window.GapsHaptics && GapsHaptics.supported();
        hp.hidden = !supp;
        if (supp) hp.textContent = I18N.t(on ? "settings_haptics_on" : "settings_haptics_off");
      }
      const cb = $("contrastBtn");
      if (cb) cb.textContent = I18N.t((window.GapsPrefs && GapsPrefs.get("contrast")) ? "settings_contrast_on" : "settings_contrast_off");
      const gb = $("guidesBtn");
      if (gb) gb.textContent = I18N.t((window.GapsPrefs && GapsPrefs.get("guides")) ? "settings_guides_on" : "settings_guides_off");
      const an = $("analyticsConsentBtn");
      if (an) an.textContent = I18N.t((window.Analytics && Analytics.consented && Analytics.consented()) ? "settings_analytics_on" : "settings_analytics_off");
      const pv = $("privacyText");
      if (pv) pv.textContent = I18N.t("privacy_body");
      const age = $("privacyAge");
      if (age) age.textContent = I18N.t("privacy_age");
      this.refreshExportHint();
      this.refreshMirrorBtn();
    } catch (e) {}
  },
  refreshExportHint() {
    const el = $("saveExportHint");
    if (!el) return;
    let show = false;
    try {
      const prefs = GapsPrefs.load();
      const coins = (window.SaveV2 && SaveV2.getCoins && SaveV2.getCoins()) | 0;
      const hasProgress = coins > 0 || (window.store && store.unlocked && store.unlocked("classic") > 1);
      const safari = /Safari/i.test(navigator.userAgent) && !/Chrome|CriOS|Android/i.test(navigator.userAgent);
      show = !!hasProgress && !prefs.lastExportAt && !prefs.exportHintDismissed;
      el.hidden = !show;
      if (show) el.textContent = I18N.t(safari ? "save_export_hint_safari" : "save_export_hint");
      const dis = $("saveExportHintDismiss"); if (dis) dis.hidden = !show;
    } catch (e) { el.hidden = true; const dis = $("saveExportHintDismiss"); if (dis) dis.hidden = true; }
  },
  async refreshMirrorBtn() {
    const btn = $("saveRestoreBtn"), note = $("saveRestoreNote");
    if (!btn) return;
    let pending = null;
    try { pending = window.GapsMirror && await GapsMirror.pending(); } catch (e) {}
    btn.hidden = !pending;
    if (note) {
      note.hidden = !pending;
      if (pending) note.textContent = I18N.t("save_restore_note");
    }
  },
  fillMandates() {
    const slot = $("courseMandates");
    if (!slot || !window.GapsMandates) return;
    const d = GapsMandates.ensure();
    slot.innerHTML = "<strong>" + I18N.t("mandate_title") + "</strong>";
    const list = document.createElement("div");
    const items = (d.daily || []).concat(d.weekly ? [d.weekly] : []);
    for (const m of items) {
      const row = document.createElement("div");
      row.className = "missionRow";
      row.style.minHeight = "44px";
      const done = !!m.done;
      row.textContent = (done ? "✓ " : "") + GapsMandates.title(m) + " · " + (m.prog | 0) + "/" + m.target;
      list.appendChild(row);
    }
    slot.appendChild(list);
  },
  shareChallenge() {
    if (!window.GapsSocial) return;
    const run = GapsSocial.currentRun();
    if (!run || !run.score) return;
    const code = GapsSocial.encodeChallenge(run);
    const link = GapsSocial.challengeLink(code);
    const text = I18N.t("challenge_share_text", { n: run.score, code }) + "\n" + link;
    const go = async () => {
      try {
        if (navigator.share) { await navigator.share({ text }); return I18N.t("course_shared"); }
      } catch (e) { if (e && e.name === "AbortError") return ""; }
      try { await navigator.clipboard.writeText(text); return I18N.t("challenge_copied"); }
      catch (e2) { return text; }
    };
    return go();
  },
  openChallenge() {
    const ch = this._challenge; if (!ch) return;
    hideAll();
    const ov = $("challengeOv"); if (!ov) return;
    $("challengeDesc").textContent = I18N.t("challenge_desc", { n: ch.score, mode: I18N.t("challenge_mode_" + ch.mode) });
    $("challengeNote").textContent = I18N.t("challenge_unverified");
    ov.hidden = false;
  },
  playChallenge() {
    const ch = this._challenge; if (!ch) return;
    if (ch.mode === "daily") {
      /* Official Daily calendar only: a past/future date must not be opened. */
      try {
        if (!window.Daily || !ch.date || ch.date !== Daily.today()) {
          if ($("challengeNote")) $("challengeNote").textContent = I18N.t("challenge_daily_today_only");
          return;
        }
        if (Daily.showReady) Daily.showReady();
      } catch (e) {}
      return;
    }
    if (ch.mode === "endless") { showEndless(ch.seed); return; }
    showReady(ch.level || 1, ch.seed, ch.tier || 1);
  },
  renderRecords() {
    const box = $("recordsList");
    if (!box || !window.GapsSocial) return;
    box.innerHTML = "";
    const rows = GapsSocial.localBoards();
    if (!rows.length) { box.textContent = I18N.t("records_empty"); return; }
    const seen = new Set();
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const line = document.createElement("div");
      line.className = "scoreline";
      line.style.minHeight = "44px";
      line.innerHTML = "<span>" + (r.label || r.id) + "</span><b>" + (r.score | 0) + "</b>";
      box.appendChild(line);
    }
  }
};
window.GapsUI = GapsUI;

function wireGapsUi() {
  if ($("hapticsBtn")) $("hapticsBtn").onclick = () => {
    AudioFX.click();
    if (window.GapsPrefs) GapsPrefs.toggleHaptics();
    if (window.GapsHaptics) GapsHaptics.play("click");
    GapsUI.syncSettingsExtras();
  };
  if ($("contrastBtn")) $("contrastBtn").onclick = () => {
    AudioFX.click();
    if (window.GapsPrefs) GapsPrefs.toggleContrast();
    GapsUI.syncSettingsExtras();
  };
  if ($("guidesBtn")) $("guidesBtn").onclick = () => {
    AudioFX.click();
    if (window.GapsPrefs) GapsPrefs.set("guides", !GapsPrefs.get("guides"));
    GapsUI.syncSettingsExtras();
  };
  if ($("analyticsConsentBtn")) $("analyticsConsentBtn").onclick = () => {
    AudioFX.click();
    const on = !(window.Analytics && Analytics.consented && Analytics.consented());
    if (window.Analytics && Analytics.setConsent) Analytics.setConsent(on);
    GapsUI.syncSettingsExtras();
  };
  if ($("saveExportHintDismiss")) $("saveExportHintDismiss").onclick = () => {
    AudioFX.click();
    if (window.GapsPrefs) { GapsPrefs.set("exportHintDismissed", true); }
    GapsUI.refreshExportHint();
  };
  if ($("saveRestoreBtn")) $("saveRestoreBtn").onclick = async () => {
    AudioFX.click();
    const r = window.GapsMirror && await GapsMirror.restore();
    const msg = $("saveMsg");
    if (msg) msg.textContent = r && r.ok ? I18N.t("save_restore_ok") : I18N.t("save_restore_fail");
    if (r && r.ok) setTimeout(() => { try { location.reload(); } catch (e) {} }, 400);
  };
  const startTrailer = () => { AudioFX.click(); if (window.GapsTrailer) GapsTrailer.start(); };
  if ($("trailerBtn")) $("trailerBtn").onclick = startTrailer;
  if ($("trailerMenuBtn")) $("trailerMenuBtn").onclick = startTrailer;
  const openRecords = () => {
    AudioFX.click(); hideAll();
    GapsUI.renderRecords();
    const ov = $("recordsOv"); if (ov) ov.hidden = false;
  };
  if ($("recordsBtn")) $("recordsBtn").onclick = openRecords;
  if ($("recordsMenuBtn")) $("recordsMenuBtn").onclick = openRecords;
  if ($("recordsBackBtn")) $("recordsBackBtn").onclick = () => { AudioFX.click(); showMenu(); };
  if ($("challengePlayBtn")) $("challengePlayBtn").onclick = () => { AudioFX.click(); GapsUI.playChallenge(); };
  if ($("challengeMenuBtn")) $("challengeMenuBtn").onclick = () => { AudioFX.click(); GapsUI.setChallenge(null); showMenu(); };
  if ($("overChallengeBtn")) $("overChallengeBtn").onclick = async () => {
    AudioFX.click();
    const msg = await GapsUI.shareChallenge();
    const st = $("overChallengeStatus");
    if (st) { st.hidden = !msg; st.textContent = msg || ""; }
  };
}
try { wireGapsUi(); } catch (e) {}
/* ============================================================
   SPECIES + RARITY + SECRET BIRDS (Martin t264u, t265u)
   Data-driven bird species. Purely cosmetic: same physics and r = 11 hitbox.
   Existing palette ids stay owned and become Tornseglare colour variants.
   Secrets are earned by feats only — never bought, never rolled.
   Save key: pfb_bird_species_v1 (safe defaults, travels with save transfer).
   ============================================================ */
const SPECIES_KEY = "pfb_bird_species_v1";
const SPECIES_RARITY = Object.freeze(["common", "rare", "epic", "legendary", "secret"]);
const SPECIES_RARITY_FRAME = Object.freeze({
  common:    { fill: "#F4EFE4", ink: "#8A7A62", gem: "#B8AC96" },
  uncommon:  { fill: "#EAF8EF", ink: "#2E8C55", gem: "#5FD08A" },
  rare:      { fill: "#E8F1FF", ink: "#2458A8", gem: "#5AA2FF" },
  epic:      { fill: "#F3E9FF", ink: "#6B39B0", gem: "#B27BFF" },
  mythic:    { fill: "#FFF0E4", ink: "#B4561A", gem: "#FF9A52" },
  legendary: { fill: "#FFF6D6", ink: "#A87406", gem: "#FFD23F" },
  secret:    { fill: "#1A1433", ink: "#C9B8FF", gem: "#7A5CDB" }
});

/* Existing ids stay on Tornseglare. Costs and unlock rules are unchanged. */
const TORNIS_VARIANTS = Object.freeze(["tornis", "sunny", "lagoon", "ang", "glod", "frost", "natt", "guld",
  "atelier", "solglimt", "havsbris", "ember", "lonn", "polar", "neon", "kosmos"]);

function birdRow(id, species, rarity, cost, extra) {
  const o = Object.assign({ id: id, species: species, rarity: rarity, v1: true, catalog: "species", cost: cost }, extra || {});
  if (o.secret) { o.cost = 0; o.rarity = "secret"; }
  return Object.freeze(o);
}

const SPECIES_LIST = Object.freeze([
  { id: "tornseglare", plan: "tornisA", rarity: "common", variants: TORNIS_VARIANTS },
  { id: "rodhake", plan: "rodhake", rarity: "common", variants: ["rodhake", "rodhake_sno", "rodhake_skymning"] },
  { id: "kungsfiskare", plan: "kungsfiskare", rarity: "rare", variants: ["kungsfiskare", "kungsfiskare_jade", "kungsfiskare_sol"] },
  { id: "lunnefagel", plan: "lunnefagel", rarity: "rare", variants: ["lunnefagel", "lunnefagel_skymning", "lunnefagel_is"] },
  { id: "papegoja", plan: "papegoja", rarity: "rare", variants: ["papegoja", "papegoja_solros", "papegoja_natt"] },
  { id: "kolibri", plan: "kolibri", rarity: "epic", variants: ["kolibri", "kolibri_rubin", "kolibri_smaragd"] },
  { id: "flamingo", plan: "flamingo", rarity: "epic", variants: ["flamingo", "flamingo_korall", "flamingo_skymning"] },
  { id: "uggla", plan: "uggla", rarity: "epic", variants: ["uggla", "uggla_sno", "uggla_skogsbrun"] },
  { id: "kristalluggla", plan: "kristalluggla", rarity: "epic", variants: ["kristalluggla", "kristalluggla_ametist", "kristalluggla_is"] },
  { id: "skuggkraka", plan: "skuggkraka", rarity: "epic", variants: ["skuggkraka", "skuggkraka_mane", "skuggkraka_ember"] },
  { id: "kungsorn", plan: "kungsorn", rarity: "legendary", variants: ["kungsorn", "kungsorn_sol", "kungsorn_berg"] },
  { id: "havsorn", plan: "havsorn", rarity: "legendary", variants: ["havsorn", "havsorn_storm", "havsorn_midnatt"] },
  { id: "gripfagel", plan: "gripfagel", rarity: "legendary", variants: ["gripfagel", "gripfagel_sand", "gripfagel_sol"] },
  { id: "tunderfagel", plan: "tunderfagel", rarity: "legendary", variants: ["tunderfagel", "tunderfagel_natt", "tunderfagel_sol"] },
  { id: "draktrana", plan: "draktrana", rarity: "legendary", variants: ["draktrana", "draktrana_ember", "draktrana_sjon"] },
  { id: "regnbagsparadis", plan: "regnbagsparadis", rarity: "legendary", variants: ["regnbagsparadis", "regnbagsparadis_skymning", "regnbagsparadis_natt"] },
  { id: "fenix", plan: "fenix", rarity: "secret", variants: ["fenix"], feat: "meadow_gold", fx: "fire" },
  { id: "isfagel", plan: "isfagel", rarity: "secret", variants: ["isfagel"], feat: "hardcore_clear", fx: "ice" },
  { id: "stjarnfagel", plan: "stjarnfagel", rarity: "secret", variants: ["stjarnfagel"], feat: "daily_week", fx: "star" }
]);

const SPECIES_BIRDS = Object.freeze([
  birdRow("rodhake", "rodhake", "common", 900),
  birdRow("rodhake_sno", "rodhake", "common", 1100),
  birdRow("rodhake_skymning", "rodhake", "common", 1300),
  birdRow("kungsfiskare", "kungsfiskare", "rare", 2500),
  birdRow("kungsfiskare_jade", "kungsfiskare", "rare", 2800),
  birdRow("kungsfiskare_sol", "kungsfiskare", "rare", 3200),
  birdRow("lunnefagel", "lunnefagel", "rare", 2800),
  birdRow("lunnefagel_skymning", "lunnefagel", "rare", 3200),
  birdRow("lunnefagel_is", "lunnefagel", "rare", 3600),
  birdRow("papegoja", "papegoja", "rare", 4200),
  birdRow("papegoja_solros", "papegoja", "rare", 4800),
  birdRow("papegoja_natt", "papegoja", "rare", 5500),
  birdRow("kolibri", "kolibri", "epic", 80, { currency: "F" }),
  birdRow("kolibri_rubin", "kolibri", "epic", 100, { currency: "F" }),
  birdRow("kolibri_smaragd", "kolibri", "epic", 120, { currency: "F" }),
  birdRow("flamingo", "flamingo", "epic", 90, { currency: "F" }),
  birdRow("flamingo_korall", "flamingo", "epic", 110, { currency: "F" }),
  birdRow("flamingo_skymning", "flamingo", "epic", 130, { currency: "F" }),
  birdRow("uggla", "uggla", "epic", 100, { currency: "F" }),
  birdRow("uggla_sno", "uggla", "epic", 120, { currency: "F" }),
  birdRow("uggla_skogsbrun", "uggla", "epic", 140, { currency: "F" }),
  birdRow("kristalluggla", "kristalluggla", "epic", 160, { currency: "F" }),
  birdRow("kristalluggla_ametist", "kristalluggla", "epic", 180, { currency: "F" }),
  birdRow("kristalluggla_is", "kristalluggla", "epic", 200, { currency: "F" }),
  birdRow("skuggkraka", "skuggkraka", "epic", 120, { currency: "F" }),
  birdRow("skuggkraka_mane", "skuggkraka", "epic", 140, { currency: "F" }),
  birdRow("skuggkraka_ember", "skuggkraka", "epic", 160, { currency: "F" }),
  birdRow("kungsorn", "kungsorn", "legendary", 250, { currency: "F" }),
  birdRow("kungsorn_sol", "kungsorn", "legendary", 280, { currency: "F" }),
  birdRow("kungsorn_berg", "kungsorn", "legendary", 300, { currency: "F" }),
  birdRow("havsorn", "havsorn", "legendary", 250, { currency: "F" }),
  birdRow("havsorn_storm", "havsorn", "legendary", 280, { currency: "F" }),
  birdRow("havsorn_midnatt", "havsorn", "legendary", 300, { currency: "F" }),
  birdRow("gripfagel", "gripfagel", "legendary", 320, { currency: "F" }),
  birdRow("gripfagel_sand", "gripfagel", "legendary", 350, { currency: "F" }),
  birdRow("gripfagel_sol", "gripfagel", "legendary", 380, { currency: "F" }),
  birdRow("tunderfagel", "tunderfagel", "legendary", 340, { currency: "F" }),
  birdRow("tunderfagel_natt", "tunderfagel", "legendary", 370, { currency: "F" }),
  birdRow("tunderfagel_sol", "tunderfagel", "legendary", 400, { currency: "F" }),
  birdRow("draktrana", "draktrana", "legendary", 360, { currency: "F" }),
  birdRow("draktrana_ember", "draktrana", "legendary", 390, { currency: "F" }),
  birdRow("draktrana_sjon", "draktrana", "legendary", 420, { currency: "F" }),
  birdRow("regnbagsparadis", "regnbagsparadis", "legendary", 400, { currency: "F" }),
  birdRow("regnbagsparadis_skymning", "regnbagsparadis", "legendary", 430, { currency: "F" }),
  birdRow("regnbagsparadis_natt", "regnbagsparadis", "legendary", 450, { currency: "F" }),
  birdRow("fenix", "fenix", "secret", 0, { secret: true, feat: "meadow_gold", fx: "fire" }),
  birdRow("isfagel", "isfagel", "secret", 0, { secret: true, feat: "hardcore_clear", fx: "ice" }),
  birdRow("stjarnfagel", "stjarnfagel", "secret", 0, { secret: true, feat: "daily_week", fx: "star" })
]);

const SPECIES_BY_ID = {};
const VARIANT_INDEX = {};
for (const sp of SPECIES_LIST) {
  SPECIES_BY_ID[sp.id] = sp;
  for (const id of sp.variants) VARIANT_INDEX[id] = sp;
}

function emptySpeciesDoc() { return { v: 1, unlocked: [], celebrated: [] }; }
function normSpeciesDoc(raw) {
  const out = emptySpeciesDoc();
  if (!raw || typeof raw !== "object") return out;
  const ids = new Set(SPECIES_BIRDS.map(b => b.id));
  if (Array.isArray(raw.unlocked)) for (const id of raw.unlocked) if (typeof id === "string" && ids.has(id) && out.unlocked.indexOf(id) < 0) out.unlocked.push(id);
  if (Array.isArray(raw.celebrated)) for (const id of raw.celebrated) if (typeof id === "string" && ids.has(id) && out.celebrated.indexOf(id) < 0) out.celebrated.push(id);
  return out;
}

const Species = {
  KEY: SPECIES_KEY,
  LIST: SPECIES_LIST,
  BIRDS: SPECIES_BIRDS,
  RARITY: SPECIES_RARITY,
  FRAME: SPECIES_RARITY_FRAME,
  TORNIS_VARIANTS: TORNIS_VARIANTS,
  hasPaidRandomness() { return false; },
  _c: null,
  _filter: "all",
  load() {
    if (this._c) return this._c;
    let raw = null;
    try { raw = JSON.parse((window.SafeStorage ? SafeStorage.get(this.KEY) : null) || "null"); } catch (e) { raw = null; }
    this._c = normSpeciesDoc(raw);
    return this._c;
  },
  save(doc) {
    this._c = normSpeciesDoc(doc || this._c);
    try { if (window.SafeStorage) SafeStorage.set(this.KEY, JSON.stringify(this._c)); } catch (e) {}
    return this._c;
  },
  birdDefs() { return SPECIES_BIRDS.slice(); },
  birdIds() { return SPECIES_BIRDS.map(b => b.id); },
  birdDef(id) { return SPECIES_BIRDS.find(b => b.id === id) || null; },
  speciesOf(id) { return VARIANT_INDEX[id] || null; },
  speciesDef(id) { return SPECIES_BY_ID[id] || null; },
  planOf(id) { const sp = VARIANT_INDEX[id]; return (sp && sp.plan) || "tornisA"; },
  fxOf(id) { const d = this.birdDef(id) || {}; const sp = VARIANT_INDEX[id] || {}; return d.fx || sp.fx || null; },
  tag(def) {
    if (!def || !def.id) return def;
    const sp = VARIANT_INDEX[def.id];
    if (!sp) return def;
    const extra = this.birdDef(def.id);
    const out = Object.assign({}, def, {
      species: sp.id, speciesId: sp.id, v1: true,
      rarity: def.rarity || (extra && extra.rarity) || sp.rarity
    });
    if (extra && extra.secret) { out.secret = true; out.feat = extra.feat; out.cost = 0; out.rarity = "secret"; }
    if (extra && extra.currency) out.currency = extra.currency;
    if (extra && extra.catalog) out.catalog = extra.catalog;
    return out;
  },
  isSecret(id) { const d = this.birdDef(id); return !!(d && d.secret); },
  isForSale(def) { return !!(def && !def.secret && !def.prestige && !def.unlockCondition && Number(def.cost) > 0); },
  hint(def) {
    const feat = (def && (def.feat || (this.birdDef(def.id) || {}).feat)) || "";
    const k = "species_hint_" + feat;
    try { const t = I18N.t(k); if (t && t !== k) return t; } catch (e) {}
    try { return I18N.t("species_secret_locked"); } catch (e) { return "?"; }
  },
  isOwned(id) {
    try { if (typeof tuIsOwned === "function") return tuIsOwned("bird", "bird", id); } catch (e) {}
    try { return !!(window.SaveV2 && SaveV2.isOwned(id)); } catch (e) { return false; }
  },
  reallyOwned(id) {
    try { return !!(window.SaveV2 && SaveV2.isOwned(id)); } catch (e) { return false; }
  },
  /* Feats are deterministic and have no purchase path. */
  featMet(feat) {
    if (!feat) return false;
    try {
      if (feat === "meadow_gold") {
        const range = (window.Progress && Progress.WORLD_ORDER || window.WORLD_ORDER || []).find(w => w.id === "meadow") || { start: 1, end: 40 };
        for (let lv = range.start; lv <= range.end; lv++) {
          const st = window.SaveV2 ? SaveV2.getMedal("classic", lv) : 0;
          if ((st | 0) < 3) return false;
        }
        return true;
      }
      if (feat === "hardcore_clear") {
        const H = (typeof Hardcore !== "undefined" && Hardcore)
          || (window.__dipwing && window.__dipwing.Hardcore)
          || window.Hardcore;
        if (!H || !H.catalog) return false;
        return H.catalog().some(row => H.rec(row.world).cleared);
      }
      if (feat === "daily_week") {
        const n = window.SaveV2 && SaveV2.dailyState ? (SaveV2.dailyState().claimedTotal | 0) : 0;
        return n >= 7;
      }
    } catch (e) { return false; }
    return false;
  },
  syncFeats() {
    if (typeof tuSandboxRun === "function" && tuSandboxRun()) return [];
    const fresh = [];
    try {
      const doc = this.load();
      for (const b of SPECIES_BIRDS) {
        if (!b.secret || !b.feat) continue;
        if (!this.featMet(b.feat)) continue;
        if (this.reallyOwned(b.id)) {
          if (doc.unlocked.indexOf(b.id) < 0) doc.unlocked.push(b.id);
          continue;
        }
        if (window.SaveV2 && SaveV2.ownBird(b.id)) {
          if (doc.unlocked.indexOf(b.id) < 0) doc.unlocked.push(b.id);
          fresh.push(b.id);
        }
      }
      this.save(doc);
      if (fresh.length) this.celebrate(fresh[0], fresh);
    } catch (e) {}
    return fresh;
  },
  celebrate(id, all) {
    const doc = this.load();
    if (doc.celebrated.indexOf(id) >= 0) return;
    doc.celebrated.push(id);
    this.save(doc);
    this.showUnlock(id, all || [id]);
  },
  showUnlock(id, all) {
    let ov = document.getElementById("speciesUnlockOv");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "speciesUnlockOv";
      ov.className = "species-unlock-ov";
      ov.hidden = true;
      ov.innerHTML = '<div class="species-unlock-card" role="dialog" aria-labelledby="speciesUnlockTitle">' +
        '<div class="species-unlock-art" id="speciesUnlockArt"></div>' +
        '<p class="species-unlock-kicker" id="speciesUnlockKicker"></p>' +
        '<h2 id="speciesUnlockTitle"></h2>' +
        '<p class="species-unlock-body" id="speciesUnlockBody"></p>' +
        '<button type="button" class="wbtn" id="speciesUnlockOk"></button></div>';
      (document.getElementById("stage") || document.body).appendChild(ov);
      ov.addEventListener("click", ev => { if (ev.target === ov) this.hideUnlock(); });
    }
    const def = this.birdDef(id) || { id: id };
    const art = document.getElementById("speciesUnlockArt");
    if (art) {
      const spec = { kind: "bird", bird: id, size: 140, skin: "base" };
      art.innerHTML = '<span class="s3d" data-s3d="' + String(JSON.stringify(spec)).replace(/"/g, "&quot;") + '"><span class="species-sil" aria-hidden="true">✦</span></span>';
      try { if (window.r3dShopDecorate) r3dShopDecorate(art); } catch (e) {}
    }
    try {
      document.getElementById("speciesUnlockKicker").textContent = I18N.t("species_unlock_kicker");
      document.getElementById("speciesUnlockTitle").textContent = I18N.t("bird_" + id + "_name");
      document.getElementById("speciesUnlockBody").textContent = I18N.t("species_unlock_body");
      const btn = document.getElementById("speciesUnlockOk");
      btn.textContent = I18N.t("species_unlock_ok");
      btn.onclick = () => this.hideUnlock();
    } catch (e) {}
    ov.hidden = false;
    try { AudioFX.worldComplete(); } catch (e) { try { AudioFX.milestone(); } catch (er) {} }
    void all;
  },
  hideUnlock() { const ov = document.getElementById("speciesUnlockOv"); if (ov) ov.hidden = true; },
  renderCollection(grid) {
    if (!grid) return false;
    const filter = this._filter || "all";
    const wrap = document.createElement("div"); wrap.className = "flock-wrap";
    const bar = document.createElement("div"); bar.className = "flock-bar";
    const title = document.createElement("h3"); title.className = "flock-title";
    try { title.textContent = I18N.t("species_flock_title"); } catch (e) { title.textContent = "Fläkten"; }
    bar.appendChild(title);
    const filters = document.createElement("div"); filters.className = "flock-filters"; filters.setAttribute("role", "tablist");
    const chips = ["all"].concat(SPECIES_RARITY);
    for (const r of chips) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "flock-chip rarity-" + r + (filter === r ? " on" : "");
      b.setAttribute("aria-pressed", filter === r ? "true" : "false");
      try { b.textContent = I18N.t(r === "all" ? "species_filter_all" : "shop_rarity_" + r); } catch (e) { b.textContent = r; }
      b.addEventListener("click", () => { this._filter = r; try { AudioFX.click(); } catch (e) {} try { renderShop(); } catch (e) {} });
      filters.appendChild(b);
    }
    bar.appendChild(filters);
    wrap.appendChild(bar);
    let shown = 0;
    for (const sp of SPECIES_LIST) {
      if (filter !== "all" && sp.rarity !== filter) continue;
      const sec = document.createElement("section");
      sec.className = "flock-species rarity-" + sp.rarity;
      const head = document.createElement("header");
      const ownedN = sp.variants.filter(id => this.isOwned(id)).length;
      let name = sp.id;
      try { name = I18N.t("species_" + sp.id + "_name"); } catch (e) {}
      let rar = sp.rarity;
      try { rar = I18N.t("shop_rarity_" + sp.rarity); } catch (e) {}
      head.innerHTML = "<b>" + name + "</b><span class=\"flock-meta\">" + rar + " · " + ownedN + "/" + sp.variants.length + "</span>";
      sec.appendChild(head);
      const row = document.createElement("div"); row.className = "flock-variants";
      for (const id of sp.variants) {
        let base = this.birdDef(id);
        if (!base) { try { const e = Econ.birdDefs().find(x => x.id === id); if (e) base = e; } catch (e) {} }
        const def = this.tag(base || { id: id, species: sp.id, rarity: sp.rarity, v1: true, cost: 0 });
        const row3 = { kind: "bird", slot: "bird", def: def };
        const owned = this.isOwned(id);
        const secretLocked = !!(def.secret && !owned);
        const card = document.createElement("button");
        card.type = "button";
        card.className = "flock-card shop-card rarity-" + (def.rarity || sp.rarity) + (owned ? " owned" : " locked") + (secretLocked ? " is-secret" : "");
        card.dataset.shopId = id;
        const art = document.createElement("div"); art.className = "bird-art";
        if (secretLocked) {
          art.innerHTML = '<span class="species-sil" aria-hidden="true">?</span>';
        } else {
          try { art.innerHTML = shopPreviewMarkup(row3, 84); }
          catch (e) { art.innerHTML = '<span class="species-sil" aria-hidden="true">✦</span>'; }
        }
        const nm = document.createElement("b"); nm.className = "flock-name";
        try { nm.textContent = secretLocked ? "???" : I18N.t("bird_" + id + "_name"); } catch (e) { nm.textContent = secretLocked ? "???" : id; }
        const sub = document.createElement("small");
        if (secretLocked) sub.textContent = this.hint(def);
        else if (owned) { try { sub.textContent = I18N.t("shop_owned"); } catch (e) { sub.textContent = ""; } }
        else if (def.secret) sub.textContent = this.hint(def);
        else if (def.prestige || def.unlockCondition || def.kronor || def.iap || !(Number(def.cost) > 0)) {
          let t = "";
          try { t = shopCondition(row3); } catch (e) {}
          if (!t) { try { t = I18N.t("species_more_ways"); } catch (e) {} }
          sub.textContent = t;
        } else {
          const cur = def.currency === "F" ? "F" : "C";
          sub.textContent = def.cost + " " + cur;
        }
        card.appendChild(art); card.appendChild(nm); card.appendChild(sub);
        card.addEventListener("click", () => {
          try { AudioFX.click(); } catch (e) {}
          if (owned) { try { Econ.equipBird(id); renderShop(); } catch (e) {} }
        });
        row.appendChild(card);
      }
      sec.appendChild(row);
      wrap.appendChild(sec);
      shown++;
    }
    if (!shown) {
      const empty = document.createElement("p"); empty.className = "flock-empty";
      try { empty.textContent = I18N.t("species_filter_empty"); } catch (e) { empty.textContent = ""; }
      wrap.appendChild(empty);
    }
    grid.innerHTML = "";
    grid.classList.add("flock-grid");
    grid.appendChild(wrap);
    try { if (window.r3dShopDecorate) r3dShopDecorate(grid); } catch (e) {}
    this.fitNames(grid);
    try { requestAnimationFrame(() => this.fitNames(grid)); } catch (e) {} // after layout (the overlay may open this frame)
    this.watchNames(grid);
    return true;
  },
  /* PRES (Martin t277u): full bird names in the collection cards at 390 px and narrower. Shrink the name
     (12 → 9.5 px) until it fits on one line; a name that still does not fit wraps inside the card instead of being cut. */
  fitNames(root) {
    try {
      const list = root ? root.querySelectorAll(".flock-card .flock-name") : [];
      for (const b of list) {
        if (b.dataset.full) b.textContent = b.dataset.full;
        b.style.fontSize = ""; b.classList.add("fit-measure"); b.classList.remove("fit-wrap");
        const w = b.clientWidth; if (!w) { b.classList.remove("fit-measure"); continue; }
        let fs = 12;
        while (b.scrollWidth > w + 0.5 && fs > 9.5) { fs -= 0.5; b.style.fontSize = fs + "px"; }
        const tooWide = b.scrollWidth > w + 0.5;
        b.classList.remove("fit-measure");
        if (tooWide) { b.classList.add("fit-wrap"); this.softHyphen(b); }
      }
    } catch (e) {}
  },
  /* PRES 8: the grid can be laid out after the first fit (hidden overlay, tab switch, web font, rotation), so
     a name measured at width 0 or at the wrong width would break mid-word. Refit whenever the grid width changes. */
  watchNames(grid) {
    try {
      if (!grid || grid._dwNameRO || typeof ResizeObserver !== "function") return;
      let lastW = -1, raf = 0;
      grid._dwNameRO = new ResizeObserver(() => {
        const w = grid.clientWidth; if (w === lastW || !w) return; lastW = w;
        if (raf) cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { raf = 0; this.fitNames(grid); });
      });
      grid._dwNameRO.observe(grid);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.fitNames(grid)).catch(() => {});
    } catch (e) {}
  },
  /* A long compound name wraps at a Swedish compound seam ("Skymnings-lunne") rather than mid-syllable:
     a soft hyphen goes before a known bird root, else after a genitive -s near the middle. Text only. */
  softHyphen(b) {
    const t = b.dataset.full || b.textContent || ""; b.dataset.full = t;
    if (t.indexOf(" ") >= 0 || t.indexOf("-") >= 0 || t.length < 9) return; // spaces/hyphens already give a natural break
    // PRES 8: the longest bird root wins ("Snö·rödhake", "Korall·flamingo", "Natt·tunder"), not the first in the list
    const low = t.toLowerCase(), roots = ["papegoja", "flamingo", "rödhake", "seglare", "fiskare", "kolibri", "paradis", "tunder", "tornis", "lunne", "fågel", "svala", "duva", "trast", "sparv", "uggla", "kråka", "trana", "falk", "fink", "tärna", "lärka", "hake", "bird", "wing", "mås", "örn", "gök", "hök"];
    let at = -1, best0 = 0;
    for (const r of roots) { const i = low.lastIndexOf(r); if (i >= 3 && i <= t.length - 3 && r.length > best0) { at = i; best0 = r.length; } }
    if (at < 0) { let best = 99; for (let i = 3; i <= t.length - 3; i++) if (low[i - 1] === "s" && Math.abs(i - t.length / 2) < best) { best = Math.abs(i - t.length / 2); at = i; } }
    if (at < 0) at = Math.ceil(t.length / 2);
    const w = b.clientWidth, cuts = [at];
    // PRES 8: a three-part compound ("Regnbågs·paradis·fågel") whose longer half still does not fit at 8 px also
    // gets a seam after a genitive -s (followed by a consonant, ≥ 4 letters each side) inside that half.
    const pieces = () => { const c = cuts.slice().sort((x, y) => x - y), out = []; let s0 = 0; for (const k of c) { out.push(t.slice(s0, k) + "-"); s0 = k; } out.push(t.slice(s0)); return out; };
    const fitAt = (txt) => { b.textContent = txt; b.classList.add("fit-measure"); let fs = 9.5; b.style.fontSize = "";
      while (w && b.scrollWidth > w + 0.5 && fs > 8) { fs -= 0.5; b.style.setProperty("font-size", fs + "px", "important"); }
      const ok = !w || b.scrollWidth <= w + 0.5; b.classList.remove("fit-measure"); return { fs, ok }; };
    const longest = () => pieces().reduce((m, q) => q.length > m.length ? q : m, "");
    let r = fitAt(longest());
    if (!r.ok) {
      for (let i = 4; i <= t.length - 4; i++) if (low[i - 1] === "s" && /[bcdfghjklmnpqrstvwxz]/.test(low[i]) && cuts.every(k => Math.abs(k - i) >= 4)) cuts.push(i);
      b.style.fontSize = ""; r = fitAt(longest());
    }
    const c = cuts.slice().sort((x, y) => x - y); let out = "", s0 = 0; for (const k of c) { out += t.slice(s0, k) + "\u00AD"; s0 = k; } out += t.slice(s0);
    b.textContent = out;
  }
};

window.SPECIES = Species;
window.DW_SPECIES = Species;
/* ---------- Nivåer: världsväljare + 40 nivåer + tre svårighetsgrader ---------- */
function tierUnlockedForLevel(worldId, localLevel, tier) {
  return !!(window.DipwingStars && DipwingStars.canSelect(worldId, localLevel, tier));
}
function tierClearedForLevel(worldId, localLevel, tier) {
  return !!(window.DipwingStars && DipwingStars.isCleared(worldId, localLevel, tier));
}
function selectLevelTier(globalLevel, worldId, localLevel, tier) {
  if (globalLevel > store.unlocked || !tierUnlockedForLevel(worldId, localLevel, tier)) return;
  S.selectedLevel = globalLevel;
  S.levelFilterWorld = worldId;
  setLevelTier(tier);
  S.currentTier = tier;
  refreshMenu();
  showReady(globalLevel, undefined, tier);
}
function worldDoneCount(worldId) {
  let done = 0;
  for (let local = 1; local <= 40; local++) if (tierClearedForLevel(worldId, local, 1)) done++;
  return done;
}
function renderLevelWorldTabs() {
  const g = $("levelWorldTabs");
  if (!g) return;
  g.innerHTML = ""; g.setAttribute("aria-label", I18N.t("levels_world_tabs"));
  for (const def of WORLD_ORDER) {
    const wi = WORLD_INFO[def.id];
    const open = store.unlocked >= def.start;
    const done = worldDoneCount(def.id);
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("role", "tab");
    b.className = "level-world-tab world-" + def.id + (S.levelFilterWorld === def.id ? " active" : "") + (!open ? " locked" : "");
    b.innerHTML = '<span class="world-tab-icon" aria-hidden="true">' + wi.icon + '</span><span class="world-tab-copy"><b>' + wi.name + '</b><small>' +
      (open ? done + '/40' : '🔒') + '</small></span>';
    b.setAttribute("aria-selected", S.levelFilterWorld === def.id ? "true" : "false");
    b.onclick = () => { AudioFX.ensure(); AudioFX.click(); S.levelFilterWorld = def.id; S.selectedLevel = def.start; renderLevelGrid(); };
    g.appendChild(b);
  }
  const act = g.querySelector(".active"); if (act && act.scrollIntoView) try { act.scrollIntoView({ block: "nearest", inline: "center" }); } catch (e) {}
  syncWorldTabFade(g);
  if (!g.dataset.fadeBound) { g.dataset.fadeBound = "1"; g.addEventListener("scroll", () => syncWorldTabFade(g), { passive: true }); }
}
function syncWorldTabFade(g) {
  const wrap = g && g.parentElement;
  if (!wrap || !wrap.classList.contains("level-world-tabs-wrap")) return;
  const sl = g.scrollLeft, max = g.scrollWidth - g.clientWidth - 2;
  const start = sl > 3, end = sl < max;
  const v = start && end ? "start end" : start ? "start" : end ? "end" : "";
  if (wrap.getAttribute("data-fade") !== v) wrap.setAttribute("data-fade", v);
}
/* Tier pips on a level tile: shape + colour (★ gold, ★★ orange, ★★★ red skull-star), grey lock when locked, ring when cleared. */
function tierPipsHTML(worldId, local, levelOpen) {
  let h = '<span class="lv-pips">';
  for (let t = 1; t <= 3; t++) {
    const un = levelOpen && tierUnlockedForLevel(worldId, local, t), cl = tierClearedForLevel(worldId, local, t);
    const hint = (!un && levelOpen && t > 1) ? I18N.t("tier_locked_" + t) : "";
    h += '<span class="lv-pip pip-' + t + (un ? '' : ' locked') + (cl ? ' cleared' : '') + '"' + (hint ? ' title="' + hint + '"' : '') + ' aria-hidden="true">' + (un ? (t === 3 ? '☠' : '★') : '🔒') + '</span>';
  }
  return h + '</span>';
}
function renderLevelGrid() {
  const g = $("levelGrid");
  if (!g) return;
  const def = WORLD_ORDER.find(d => d.id === S.levelFilterWorld) || Progress.worldDefForLevel(Math.min(S.selectedLevel, store.unlocked));
  S.levelFilterWorld = def.id;
  const wi = WORLD_INFO[def.id];
  renderLevelWorldTabs();
  const ov = levelsOv; if (ov) { ov.dataset.world = def.id; }
  const done = worldDoneCount(def.id);
  if ($("levelWorldTag")) $("levelWorldTag").textContent = wi.icon + " " + I18N.t("levels_act", { n: Progress.worldIndexForId(def.id) + 1 });
  if ($("levelWorldTitle")) $("levelWorldTitle").textContent = wi.name;
  if ($("levelWorldSub")) $("levelWorldSub").textContent = I18N.t("levels_hub_sub");
  const bar = $("levelWorldProgress"); if (bar) bar.firstElementChild.style.width = (done / 40 * 100).toFixed(1) + "%";
  g.innerHTML = "";
  for (let local = 1; local <= 40; local++) {
    const global = def.start + local - 1;
    const open = global <= store.unlocked;
    const b = document.createElement("button");
    b.type = "button";
    const c3 = tierClearedForLevel(def.id, local, 3), c1 = tierClearedForLevel(def.id, local, 1);
    b.className = "lv-tile" + (global === S.selectedLevel ? " current" : "") + (!open ? " locked" : "") + (c1 ? " done" : "") + (c3 ? " mastered" : "");
    b.disabled = !open;
    b.setAttribute("aria-label", I18N.t("tier_pick_title", { n: local, name: wi.name }) + (open ? "" : " · 🔒"));
    b.innerHTML = '<b class="lv-num">' + (open ? local : '🔒') + '</b>' + tierPipsHTML(def.id, local, open);
    b.onclick = () => { AudioFX.ensure(); AudioFX.click(); openTierSheet(global, def.id, local); };
    g.appendChild(b);
  }
  renderHardcoreCard(def.id);
  if ($("worldLegend")) $("worldLegend").innerHTML = '<span class="legend-row">' + tierBadgeHTML(1, false, true) + tierBadgeHTML(2, false, true) + tierBadgeHTML(3, false, true) + tierBadgeHTML(2, true, true) + '</span>' +
    '<span>' + I18N.t("levels_legend") + '</span>' + (TEST_UNLOCK ? '<span class="test-unlock-chip">' + I18N.t("test_unlock_badge") + '</span>' : '');
  const cur = g.querySelector(".lv-tile.current"); if (cur && cur.scrollIntoView) try { cur.scrollIntoView({ block: "nearest" }); } catch (e) {}
}
function renderHardcoreCard(worldId) {
  const box = $("hcCard"); if (!box || !window.Hardcore) return;
  const wi = WORLD_INFO[worldId], open = Hardcore.unlocked(worldId), r = Hardcore.rec(worldId);
  box.innerHTML = '<button type="button" class="hc-entry' + (open ? '' : ' locked') + '"' + (open ? '' : ' disabled') + '>' +
    '<span class="hc-bolt" aria-hidden="true">' + (open ? '⚡' : '🔒') + '</span><span class="hc-copy"><b>' + I18N.t("hc_card_title") + ' · ' + wi.icon + ' ' + wi.name + '</b><small>' +
    (open ? I18N.t("hc_card_desc") + ' · ' + I18N.t("hc_card_best", { b: r.best }) : I18N.t("hc_card_locked")) + '</small></span>' +
    (r.cleared ? '<span class="hc-badge-mini">⚡ ' + I18N.t("hc_card_badge") + '</span>' : '') + '</button>';
  const btn = box.firstElementChild; if (open) btn.onclick = () => { AudioFX.click(); Hardcore.start(worldId); };
}
function openTierSheet(globalLevel, worldId, local) {
  const ov = $("tierOv"); if (!ov) { selectLevelTier(globalLevel, worldId, local, 1); return; }
  const wi = WORLD_INFO[worldId];
  S.selectedLevel = globalLevel; S.levelFilterWorld = worldId;
  $("tierWorldTag").textContent = wi.icon + " " + wi.name;
  $("tierTitle").textContent = I18N.t("tier_pick_title", { n: local, name: wi.name });
  const box = $("tierCards"); box.innerHTML = "";
  for (let t = 1; t <= 3; t++) {
    const un = tierUnlockedForLevel(worldId, local, t), cl = tierClearedForLevel(worldId, local, t);
    let n = 40; try { n = levelConfig(globalLevel, { tier: t }).target; } catch (e) {}
    const b = document.createElement("button"); b.type = "button";
    b.className = "tier-card tier-card-" + t + (un ? "" : " locked") + (cl ? " cleared" : "");
    b.disabled = !un;
    b.innerHTML = '<span class="tier-card-badge">' + tierBadgeHTML(t, !un) + '</span><span class="tier-card-copy"><b>' + I18N.t("tier_name_" + t) + '</b><small>' +
      (un ? I18N.t("tier_desc_" + t) : I18N.t("tier_locked_" + t)) + '</small></span><span class="tier-card-side">' +
      (un ? '<em>' + I18N.t("tier_obstacles", { n }) + '</em><strong>' + (cl ? '✓ ' + I18N.t("tier_cleared") : I18N.t("tier_play") + ' ▶') + '</strong>' : '<strong>🔒</strong>') + '</span>';
    b.onclick = () => { AudioFX.click(); ov.hidden = true; selectLevelTier(globalLevel, worldId, local, t); };
    box.appendChild(b);
  }
  ov.hidden = false;
  const first = box.querySelector(".tier-card:not(.locked)"); if (first) try { first.focus({ preventScroll: true }); } catch (e) {}
}
function buildGrid() { renderLevelGrid(); }
function openLevels(worldId) {
  const idx = Progress.worldIndexForId(worldId);
  if (idx >= 0) S.levelFilterWorld = worldId;
  else S.levelFilterWorld = Progress.worldDefForLevel(Math.min(S.selectedLevel, store.unlocked)).id;
  hideAll(); renderLevelGrid(); levelsOv.hidden = false;
}
/* Legacy callers now route to the Nivåer hub; no map view remains. */
function renderWorlds() { renderLevelWorldTabs(); }
function openWorlds() { openLevels(S.levelFilterWorld); }
function showWorlds() { openWorlds(); }
function openSettings() { hideAll(); syncSettingsUI(); settingsOv.hidden = false; }

/* ============================================================
   Phase 1A — dagbelöning + fågelsamling (enbart UI/sparande).
   Regler: ingen autostart, inga fejkade köp, allt via SaveV2-hjälpare.
   Rör ALDRIG fysik/RNG/hinder/svårighet eller Classic/Sky-regler.
   ============================================================ */
let _confirmBird = null, _confirmTimer = 0, _birdsReturn = "menu";
function openDaily() { AudioFX.ensure(); Econ.flush(); hideAll(); renderDaily(); if (dailyOv) dailyOv.hidden = false; }
/* Gate C: samlingen kan öppnas mitt i en pausad/redo runda utan att
   rundan förloras — tillbaka-knappen återvänder dit spelaren var. */
function openBirds(returnTo) {
  AudioFX.ensure();
  _birdsReturn = (returnTo === "pause" || returnTo === "ready") ? returnTo : "menu";
  if (_birdsReturn !== "menu" && S.state !== "playing" && S.state !== "ready" && S.state !== "paused") _birdsReturn = "menu";
  hideAll(); renderShop(); if (birdsOv) birdsOv.hidden = false;
}
function backBirds() {
  AudioFX.ensure(); AudioFX.click();
  hideAll();
  if (_birdsReturn === "pause" && (S.state === "paused" || S.state === "playing")) {
    S.state = "paused"; pauseOv.hidden = false; hud.hidden = false;
  } else if (_birdsReturn === "ready" && S.state === "ready") {
    readyOv.hidden = false; hud.hidden = false;
  } else showMenu();
}
function renderDaily() {
  const g = $("dailyGrid"); if (!g) return;
  g.innerHTML = "";
  const track = Econ.dailyTrack();
  const seventhPrestige = Number(window.ECON?.prestige?.dailySeventhClaim || 0);
  let st = { canClaim: false, claimedTotal: 0 };
  try { st = SaveV2.dailyState(); st.canClaim = st.canClaim && Econ.sessionAllowsClaim(); } catch (e) {}
  const pos = st.claimedTotal % track.length;
  const title = $("dailyTitle"); if (title) title.textContent = I18N.t("daily_title");
  const sub = $("dailySub"); if (sub) sub.textContent = I18N.t("daily_sub");
  for (let i = 0; i < track.length; i++) {
    const card = document.createElement("div");
    const claimed = i < pos, isToday = i === pos;
    card.className = "daycard" + (claimed ? " claimed" : "") + (isToday ? " today" : "") + (!claimed && !isToday ? " locked" : "");
    card.innerHTML = '<div class="daynum">' + I18N.t("daily_day", { n: i + 1 }) + "</div>" +
      '<div class="dayreward">' + track[i] + " 🪙" + (i === 6 && seventhPrestige > 0 ? " +" + seventhPrestige + " F" : " C") + "</div>" +
      '<div class="daystate">' + (claimed ? I18N.t("daily_claimed") : (isToday ? I18N.t("daily_today") : I18N.t("daily_next"))) + "</div>";
    g.appendChild(card);
  }
  const btn = $("dailyClaimBtn"), done = $("dailyDone");
  if (btn && done) {
    if (st.canClaim) {
      btn.hidden = false; done.hidden = true;
      btn.innerHTML = I18N.t("daily_claim_btn", { n: track[pos] });
      btn.onclick = () => {
        AudioFX.ensure();
        const r = Econ.claimDaily();
        if (r.ok) {
          AudioFX.unlock();
          burst(S.W / 2, S.H * 0.3, 22, true); // fjäderskur (visas bakom kortet; skip i reduced-motion via burst-guard)
          if (window.Analytics) {} // daily_claim loggas redan i Econ.claimDaily
        } else AudioFX.click();
        renderDaily();
        try {
          const cards = g.querySelectorAll(".daycard");
          const just = cards[(st.claimedTotal) % track.length];
          if (just) { just.classList.add("just"); setTimeout(() => just.classList.remove("just"), 900); }
          const got = $("dailyGot");
          if (got && r.ok) { got.hidden = false; got.textContent = I18N.t("daily_got", { n: r.reward }); }
        } catch (e) {}
      };
    } else {
      btn.hidden = true; done.hidden = false;
      done.textContent = I18N.t("daily_done");
    }
  }
  const ad = $("dailyDoubleBtn");
  if (ad) {
    const ds = SaveV2.dailyAdState();
    ad.hidden = !Econ.adsStubEnabled() || !ds.reward || !!ds.used;
    ad.textContent = (window.ECON.ads.testLabelSv || "TESTLÄGE – ingen riktig reklam") + " · Dubbla dagsbonus";
    ad.onclick = () => { const r = Econ.claimDoubleDaily(); renderDaily(); if (r.ok) { AudioFX.unlock(); AudioFX.fanfare(); } else AudioFX.click(); };
  }
  const missions = $("dailyMissions");
  if (missions) {
    const state = Econ.missionState(), defs = (window.ECON && ECON.missions) || [];
    missions.innerHTML = "<strong>" + I18N.t("daily_missions_title") + "</strong>";
    const list = document.createElement("div"); list.className = "missionList";
    for (const def of defs) {
      const st = state.day === SaveV2.utcDateStr(new Date()) ? (state.list || []).find(x => x.id === def.id) : null;
      const row = document.createElement("div"); row.className = "missionRow";
      const label = document.createElement("span"); label.textContent = ((I18N.lang === "en" ? (def.titleEn || def.titleSv) : (def.titleSv || def.id))) + " · " + ((st && st.prog) || 0) + "/" + def.target + " · +" + def.reward + " C";
      row.appendChild(label);
      const claim = document.createElement("button"); claim.type = "button"; claim.className = "btn secondary mini";
      claim.textContent = I18N.t(st && st.paid ? "daily_mission_claimed" : "daily_mission_claim");
      claim.disabled = !(st && st.done && !st.paid);
      claim.onclick = () => { const r = Econ.claimMission(def.id); renderDaily(); if (r.ok) AudioFX.fanfare(); else AudioFX.click(); };
      row.appendChild(claim); list.appendChild(row);
    }
    missions.appendChild(list);
  }
}
/* Mini-förhandsvisning av fågelskinn (SVG — samma palett som canvas, statisk). */
function birdSVG(def, px) {
  const d = Object.assign({ body: ["#ffe27a", "#ffc93f", "#f59a2e"], belly: "#fff3d0",
    wing: ["#ff9a3c", "#e86a1e"], tail: "#e88a2e", tuft: "#ff9a3c" }, def || {});
  const s = px || 84, id = "g" + d.id + Math.floor(Math.random() * 1e6);
  return '<svg width="' + s + '" height="' + Math.round(s * 0.72) + '" viewBox="0 0 84 60">' +
    '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="' + d.body[0] + '"/><stop offset=".55" stop-color="' + d.body[1] + '"/>' +
    '<stop offset="1" stop-color="' + d.body[2] + '"/></linearGradient></defs>' +
    '<ellipse cx="22" cy="32" rx="12" ry="7" fill="' + d.tail + '" stroke="#2b2118" stroke-width="2"/>' +
    '<ellipse cx="44" cy="30" rx="20" ry="16" fill="url(#' + id + ')" stroke="#2b2118" stroke-width="2.5"/>' +
    '<ellipse cx="49" cy="37" rx="10" ry="6" fill="' + d.belly + '"/>' +
    '<ellipse cx="38" cy="32" rx="11" ry="7" fill="' + d.wing[0] + '" stroke="#2b2118" stroke-width="2" transform="rotate(-18 38 32)"/>' +
    '<circle cx="55" cy="24" r="7" fill="#fff" stroke="#2b2118" stroke-width="2"/>' +
    '<circle cx="56.5" cy="24" r="3.2" fill="#232323"/>' +
    '<path d="M62 29 L73 32 L62 36 Z" fill="#ff6b4a" stroke="#2b2118" stroke-width="2"/>' +
    '<circle cx="36" cy="13" r="3" fill="' + d.tuft + '" stroke="#2b2118" stroke-width="1.6"/>' +
    '<circle cx="45" cy="12" r="3" fill="' + d.tuft + '" stroke="#2b2118" stroke-width="1.6"/></svg>';
}
/* Identity V1: real Tornis render (same code as in-game) as an <img> thumbnail, cached per look. */
const _tornisThumbs = {};
function tornisThumb(pal, size, extra) {
  const key = pal + "|" + size + "|" + JSON.stringify(extra || {});
  if (_tornisThumbs[key]) return _tornisThumbs[key];
  try {
    const cv = document.createElement("canvas"); const k = 2;
    cv.width = size * k; cv.height = Math.round(size * 0.7) * k;
    const c = cv.getContext("2d"); c.scale(k, k);
    c.translate(size * 0.52, size * 0.38);
    IDENTITY.drawTornis(c, Object.assign({ pal, palId: pal, wingDeg: -6, t: 0.3, scale: size / 66, reduced: true }, extra || {}));
    return (_tornisThumbs[key] = cv.toDataURL("image/png"));
  } catch (e) { return ""; }
}
function birdArt(def, size) {
  if (window.IDENTITY && IDENTITY.V1 && IDENTITY.BIRD_PAL[def.id]) return '<img alt="" width="' + size + '" src="' + tornisThumb(def.id, size) + '">';
  return birdSVG(def.body ? def : Econ.birdDefs().filter(d => d.id === "sunny")[0], size);
}
/* Courier Closet (idea 3, C7): tabs bird / scarf / hat / trail. With IDENTITY_V1 off only the legacy
   bird list is shown. Two-step confirm for purchases (4 s), prestige items show their requirement. */
let _closetTab = "bird";
/* premium trail art: a tapered comet ribbon that fades toward the tail, soft glow, sparkle dots in the trail's own colours.
   Rainbow = six lanes inside one tapered silhouette. Unique gradient ids per render. Original SVG, presentation only. */
let _trailSvgN = 0;
function trailPreviewSVG(def, ex, size) {
  const id = "tp" + (++_trailSvgN), col = def.col || ex.scarf || "#FF6B4A", dots = def.dots || "#FFFFFF", h = Math.round(size * 0.7);
  const band = (o, w) => "M6," + (40 + o) + " C22," + (40 + o - w) + " 38," + (22 + o) + " 56," + (24 + o * 0.6) + " S74," + (16 + o * 0.4) + " 80," + (14 + o * 0.3);
  const shape = "M4,47 C22,44 36,30 54,25 C64,22 71,15 79,9 C84,7 87,15 82,20 C74,29 66,37 54,40 C38,43 22,50 4,47 Z";
  const lanes = def.rainbow ? ["#FF5A5A", "#FFA23A", "#FFE04D", "#5ED36A", "#4FA8FF", "#A070FF"] : null;
  let body = '<defs><linearGradient id="' + id + 'f" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".45" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff"/></linearGradient>' +
    '<mask id="' + id + 'm"><rect x="0" y="0" width="84" height="58" fill="url(#' + id + 'f)"/></mask>' +
    (lanes ? '<linearGradient id="' + id + 'r" x1="0" x2="0" y1="0" y2="1">' + lanes.map((c, i) => '<stop offset="' + (i / 6).toFixed(3) + '" stop-color="' + c + '"/><stop offset="' + ((i + 1) / 6 - 0.001).toFixed(3) + '" stop-color="' + c + '"/>').join("") + "</linearGradient>" : "") +
    '<filter id="' + id + 'g" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>';
  body += '<g mask="url(#' + id + 'm)"><path d="' + shape + '" fill="' + (lanes ? "#FFFFFF" : col) + '" opacity=".55" filter="url(#' + id + 'g)"/>' +
    '<path d="' + shape + '" fill="' + (lanes ? "url(#" + id + "r)" : col) + '" stroke="#1A1433" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M20,43 C32,39 42,31 54,29 C63,27 70,21 78,13" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity=".7"/></g>';
  const sp = (x, y, r, c) => '<path d="M' + x + "," + (y - r) + " L" + (x + r * 0.32) + "," + (y - r * 0.32) + " L" + (x + r) + "," + y + " L" + (x + r * 0.32) + "," + (y + r * 0.32) + " L" + x + "," + (y + r) + " L" + (x - r * 0.32) + "," + (y + r * 0.32) + " L" + (x - r) + "," + y + " L" + (x - r * 0.32) + "," + (y - r * 0.32) + ' Z" fill="' + c + '" stroke="#1A1433" stroke-width=".9"/>';
  body += sp(68, 44, 4.4, dots) + sp(38, 20, 3.4, lanes ? "#FFE04D" : dots) + '<circle cx="24" cy="30" r="1.8" fill="' + dots + '" stroke="#1A1433" stroke-width=".7"/><circle cx="58" cy="44" r="1.4" fill="' + dots + '" stroke="#1A1433" stroke-width=".6"/>';
  return '<svg class="trail-art" width="' + size + '" height="' + h + '" viewBox="0 0 84 58" aria-hidden="true">' + body + "</svg>";
}
function closetPreview(slot, def, size) {
  const eq = tuCosmetics().equipped;
  let bird = tuEquippedBird() || "tornis";
  if (!IDENTITY.BIRD_PAL[bird]) bird = "tornis";
  const scarfDef = Econ.cosmeticDef("scarf", eq.scarf || "coral");
  const ex = { scarf: scarfDef && scarfDef.col, scarf2: scarfDef && scarfDef.col2, hat: eq.hat || null };
  if (slot === "bird") { bird = def.id; ex.scarf = null; ex.scarf2 = null; }
  if (slot === "scarf") { ex.scarf = def.col; ex.scarf2 = def.col2 || null; }
  if (slot === "hat") ex.hat = def.id;
  if (slot === "trail") return trailPreviewSVG(def, ex, size); // premium pass: tapered glowing ribbon + sparkles (41-icons era art)
  return '<img alt="" width="' + size + '" src="' + tornisThumb(bird, size, ex) + '">';
}
function renderBirds() {
  const g = $("birdsGrid"); if (!g) return;
  g.innerHTML = "";
  const v1 = !!(window.IDENTITY && IDENTITY.V1);
  const title = $("birdsTitle"); if (title) title.textContent = I18N.t(v1 ? "closet_title" : "birds_title");
  const sub = $("birdsSub"); if (sub) sub.textContent = I18N.t(v1 ? "closet_sub" : "birds_sub");
  let owned = ["sunny"], equipped = "sunny", bal = 0, cos = { owned: {}, equipped: {} };
  try { owned = tuOwnedBirds(); equipped = tuEquippedBird(); bal = Econ.bal; cos = tuCosmetics(); } catch (e) {}
  const bb = $("birdsBal"); if (bb) bb.textContent = "🪙 " + bal + " C · " + (SaveV2.getPrestigeFeathers() | 0) + " F";
  let idNew = false; try { idNew = !!SaveV2.get("idNew"); } catch (e) {}
  // tabs
  const tabs = $("closetTabs");
  if (tabs) {
    tabs.hidden = !v1;
    if (!v1) _closetTab = "bird";
    tabs.innerHTML = "";
    for (const t of ["bird", "scarf", "hat", "trail"]) {
      const b = document.createElement("button");
      b.className = "ctab" + (t === _closetTab ? " on" : ""); b.type = "button";
      b.setAttribute("role", "tab"); b.setAttribute("aria-selected", t === _closetTab ? "true" : "false");
      b.textContent = I18N.t("closet_tab_" + t); b.dataset.tab = t;
      b.onclick = () => { AudioFX.ensure(); AudioFX.click(); _closetTab = t; _confirmBird = null; renderBirds(); };
      tabs.appendChild(b);
    }
  }
  const slot = _closetTab;
  let defs;
  if (slot === "bird") {
    defs = Econ.birdDefs().filter(def => {
      if (def.legacy && idNew && equipped !== def.id) return false; // Identity V1: legacy Sunny only for players who had it
      if (def.v1 && !v1) return false;                                // IDENTITY_V1 = false: legacy shop
      if (v1 && !def.v1 && !def.legacy && !IDENTITY.BIRD_PAL[def.id]) return false;
      return true;
    });
  } else defs = Econ.cosmeticDefs(slot);
  const isOwnedF = def => slot === "bird" ? owned.indexOf(def.id) >= 0 : ((cos.owned[slot] || []).indexOf(def.id) >= 0);
  const eqId = slot === "bird" ? equipped : (cos.equipped || {})[slot];
  // order: free/default, owned, then by price; prestige last
  defs.sort((x, y) => (!!x.prestige - !!y.prestige) || ((x.cost | 0) - (y.cost | 0)));
  if (slot === "hat") defs.unshift({ id: null, cost: 0, none: true });
  for (const def of defs) {
    const isOwned = def.none ? true : isOwnedF(def);
    const isEq = def.none ? !eqId : eqId === def.id;
    const card = document.createElement("div");
    card.className = "bird-card" + (isEq ? " equipped" : "") + (def.prestige ? " prestige" : "");
    const nk = slot === "bird" ? "bird_" + def.id : "cos_" + def.id;
    const name = def.none ? I18N.t("hat_none") : I18N.t(nk + "_name");
    const desc = def.none ? "" : I18N.t(nk + "_desc");
    let action = "", req = "";
    if (def.prestige) req = def.prestige.type === "clear" ? prestigeClearText(def.prestige.level) : I18N.t("prestige_req_endless", { n: def.prestige.n });
    if (isEq) action = (slot === "hat" && !def.none) ? '<button class="wbtn" data-act="off">' + I18N.t("hat_off_btn") + "</button>" : '<span class="wstat current">' + I18N.t("bird_equipped") + "</span>";
    else if (isOwned) action = '<button class="wbtn" data-act="equip">' + I18N.t("bird_equip_btn") + "</button>";
    else if (def.prestige) action = Econ.prestigeMet(def.prestige) ? '<button class="wbtn" data-act="claim">' + I18N.t("prestige_claim_btn") + "</button>" : '<button class="wbtn" disabled>' + I18N.t("prestige_locked") + "</button>";
    else if (bal >= def.cost) {
      const key = slot + ":" + def.id;
      action = _confirmBird === key
        ? '<button class="wbtn" data-act="confirm">' + I18N.t("bird_confirm_btn", { n: def.cost }) + "</button>"
        : '<button class="wbtn" data-act="unlock">' + I18N.t("bird_unlock_btn", { n: def.cost }) + "</button>";
    } else action = '<button class="wbtn" disabled>' + I18N.t("bird_need", { n: def.cost - bal }) + "</button>";
    const art = def.none ? closetPreview("bird", { id: (IDENTITY.BIRD_PAL[equipped] ? equipped : "tornis") }, 84) : (v1 ? closetPreview(slot, def, 84) : birdArt(def, 84));
    card.innerHTML = '<div class="bird-art">' + art + "</div>" +
      '<div class="bird-meta"><b>' + name + "</b><small>" + desc + "</small>" +
      (req ? '<div class="bird-sub">' + req + "</div>" : (isOwned && !def.none ? '<div class="bird-sub">' + I18N.t("bird_owned") + "</div>" : "")) +
      '<div class="bird-go">' + action + "</div></div>";
    const btn = card.querySelector("[data-act]");
    if (btn) {
      const act = btn.getAttribute("data-act");
      btn.onclick = () => {
        AudioFX.ensure();
        if (act === "equip") {
          AudioFX.click();
          const ok = slot === "bird" ? Econ.equipBird(def.id) : Econ.equipCosmetic(slot, def.none ? null : def.id);
          if (ok) renderBirds();
        } else if (act === "off") { AudioFX.click(); if (Econ.equipCosmetic("hat", null)) renderBirds(); }
        else if (act === "unlock") {
          AudioFX.click();
          _confirmBird = slot + ":" + def.id;
          if (_confirmTimer) clearTimeout(_confirmTimer);
          _confirmTimer = setTimeout(() => { _confirmBird = null; try { if (birdsOv && !birdsOv.hidden) renderBirds(); } catch (e) {} }, 4000);
          renderBirds();
        } else if (act === "confirm" || act === "claim") {
          if (_confirmTimer) clearTimeout(_confirmTimer);
          _confirmBird = null;
          const r = act === "claim" ? Econ.claimPrestige(slot, def.id) : (slot === "bird" ? Econ.unlockBird(def.id) : Econ.buyCosmetic(slot, def.id));
          if (r.ok) {
            AudioFX.unlock();
            if (slot === "bird") Econ.equipBird(def.id); else Econ.equipCosmetic(slot, def.id); // unlock equips directly
          } else AudioFX.play(AudioFX.isGlide() ? "clickDeny" : "hit"); // legacy unchanged
          renderBirds();
          try { const note = $("birdsNote"); if (note && r.ok) { note.hidden = false; note.textContent = I18N.t("bird_unlocked", { n: name }); } } catch (e) {}
        }
      };
    }
    g.appendChild(card);
  }
}

/* ---------- input ---------- */
function resetBird() {
  S.bird.y = S.H * 0.44;
  S.bird.vy = 0; S.bird.rot = 0; S.bird.alive = true;
}

/* Prestige "clear level N" in the five-world numbering: "Klara 🌿 Sommaräng nivå 40". */
function prestigeClearText(level) {
  try { const d = Progress.worldDefForLevel(level), wi = WORLD_INFO[d.id];
    return I18N.t("prestige_req_clear_world", { icon: wi.icon, name: wi.name, n: level - d.start + 1 }); } catch (e) { return I18N.t("prestige_req_clear", { n: level }); }
}
/* ============================================================
   DIPWING ICON SET (premium visual pass, Martin t221u/t225u)
   One consistent, hand-authored inline-SVG set for menu, shop, currencies, rarity and lock state.
   Style = 3dcore UI: chunky ink outline (#1A1433), flat fills with a soft top highlight, round joins.
   Readable from 14 px. Pure presentation: no text nodes (aria-hidden), no external files, original artwork.
   ============================================================ */
const DW_INK = "#1A1433";
const DW_ICON_PATHS = {
  // currencies
  coin: '<circle cx="12" cy="12" r="9" fill="#FFC93C" stroke="INK" stroke-width="2"/><circle cx="12" cy="12" r="5.6" fill="#FFB020" stroke="#C77A0A" stroke-width="1.4"/><path d="M12 8.6v6.8M10 10.3h3.2a1.5 1.5 0 010 3H10.6" fill="none" stroke="#8A4F00" stroke-width="1.5" stroke-linecap="round"/><path d="M6.3 8.2a7 7 0 013.4-3" fill="none" stroke="#FFF3C4" stroke-width="1.6" stroke-linecap="round"/>',
  feather: '<path d="M18.8 3.6C11.6 4.2 6.4 9 5.6 16.4l-1.4 4.1 1.1.4 1.5-3.7c7.2-.4 12.2-5.6 12-13.6z" fill="#F2C14E" stroke="INK" stroke-width="1.9" stroke-linejoin="round"/><path d="M15.2 5.4c2.4 1.1 4.8 3.4 5.4 6.2" fill="none" stroke="#FFF6DC" stroke-width="1.55" stroke-linecap="round"/><circle cx="16.6" cy="7" r="1.15" fill="#FFF8E8"/><path d="M6.8 17.2C9.6 12.6 13 8.6 17.6 5.2" fill="none" stroke="INK" stroke-width="1.4" stroke-linecap="round"/><path d="M10.4 12.6l-2.6-.6M13 9.6l-2.4-.9M12.4 13.4l2.9.2" stroke="#A67712" stroke-width="1.2" stroke-linecap="round"/>',
  // main menu
  play: '<path d="M8 5.2v13.6a1 1 0 001.5.9l10.6-6.8a1 1 0 000-1.8L9.5 4.3A1 1 0 008 5.2z" fill="#FFFFFF" stroke="INK" stroke-width="2" stroke-linejoin="round"/>',
  levels: '<rect x="3.5" y="3.5" width="7.4" height="7.4" rx="2" fill="#7FD1FF" stroke="INK" stroke-width="1.9"/><rect x="13.1" y="3.5" width="7.4" height="7.4" rx="2" fill="#FFD45E" stroke="INK" stroke-width="1.9"/><rect x="3.5" y="13.1" width="7.4" height="7.4" rx="2" fill="#8EE08A" stroke="INK" stroke-width="1.9"/><rect x="13.1" y="13.1" width="7.4" height="7.4" rx="2" fill="#E6E0F5" stroke="INK" stroke-width="1.9"/><path d="M16.8 15.2l.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2z" fill="#FFB830" stroke="INK" stroke-width=".8"/>',
  shop: '<path d="M5 8.4h14l-1 11.2a1.6 1.6 0 01-1.6 1.4H7.6A1.6 1.6 0 016 19.6z" fill="#FF8466" stroke="INK" stroke-width="1.9" stroke-linejoin="round"/><path d="M8.8 10.6V7.4a3.2 3.2 0 016.4 0v3.2" fill="none" stroke="INK" stroke-width="1.9" stroke-linecap="round"/><path d="M7.4 11.4l.5 6.6" stroke="#FFC3B4" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="15" r="2" fill="#FFD45E" stroke="INK" stroke-width="1.2"/>',
  daily: '<circle cx="12" cy="12" r="4.6" fill="#FFC93C" stroke="INK" stroke-width="1.9"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" stroke="INK" stroke-width="1.9" stroke-linecap="round"/><path d="M10 10.4a2.4 2.4 0 012.2-1.4" fill="none" stroke="#FFF3C4" stroke-width="1.3" stroke-linecap="round"/>',
  hardcore: '<path d="M13.6 2.6L5.4 13.4h5.4l-1.6 8 8.4-11h-5.4z" fill="#FFD23F" stroke="INK" stroke-width="1.9" stroke-linejoin="round"/><path d="M12.2 6.4l-3.2 4.4" stroke="#FFF6C9" stroke-width="1.3" stroke-linecap="round"/>',
  endless: '<path d="M12 12c-2-2.6-3.4-3.8-5.2-3.8a3.8 3.8 0 000 7.6c1.8 0 3.2-1.2 5.2-3.8s3.4-3.8 5.2-3.8a3.8 3.8 0 010 7.6c-1.8 0-3.2-1.2-5.2-3.8z" fill="none" stroke="INK" stroke-width="4.2" stroke-linejoin="round"/><path d="M12 12c-2-2.6-3.4-3.8-5.2-3.8a3.8 3.8 0 000 7.6c1.8 0 3.2-1.2 5.2-3.8s3.4-3.8 5.2-3.8a3.8 3.8 0 010 7.6c-1.8 0-3.2-1.2-5.2-3.8z" fill="none" stroke="#9FA8FF" stroke-width="1.8" stroke-linejoin="round"/>',
  gift: '<rect x="4" y="9.6" width="16" height="10.6" rx="1.8" fill="#FF8466" stroke="INK" stroke-width="1.9"/><rect x="3" y="7" width="18" height="4" rx="1.4" fill="#FF6B4A" stroke="INK" stroke-width="1.9"/><path d="M12 7v13.2" stroke="#FFD45E" stroke-width="3"/><path d="M12 7c-1.2-3-4.6-3.6-4.8-1.6C7 7 10.4 7 12 7zm0 0c1.2-3 4.6-3.6 4.8-1.6C17 7 13.6 7 12 7z" fill="#FFD45E" stroke="INK" stroke-width="1.5" stroke-linejoin="round"/>',
  settings: '<path d="M12 3.2l1.5 2.1 2.5-.6.7 2.5 2.4 1-.8 2.4 1.5 2.1-2 1.6.3 2.6-2.6.3-1.2 2.3-2.3-1.2-2.3 1.2-1.2-2.3-2.6-.3.3-2.6-2-1.6 1.5-2.1-.8-2.4 2.4-1 .7-2.5 2.5.6z" fill="#E6E0F5" stroke="INK" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="#FFFFFF" stroke="INK" stroke-width="1.7"/>',
  // state
  lock: '<rect x="5" y="10.4" width="14" height="10" rx="2.4" fill="#B9B3C9" stroke="INK" stroke-width="1.9"/><path d="M8.4 10.4V8a3.6 3.6 0 017.2 0v2.4" fill="none" stroke="INK" stroke-width="1.9"/><circle cx="12" cy="15.2" r="1.5" fill="INK"/><path d="M12 15.6v2" stroke="INK" stroke-width="1.6" stroke-linecap="round"/>',
  check: '<circle cx="12" cy="12" r="9" fill="#4CD07D" stroke="INK" stroke-width="1.9"/><path d="M7.6 12.4l3 3 5.8-6.2" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  star: '<path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6-4.5-4.2 6.1-.8z" fill="#FFC93C" stroke="INK" stroke-width="1.8" stroke-linejoin="round"/>',
  // shop categories
  birds: '<path d="M2.6 13.2c3-3.6 6.8-5 10.6-4.4l4.4-3.4 1 .5-2 4c1.8.6 3.2 1.6 4.8 3.2l-3.4.4c-1 1.8-3.2 3-5.6 3.2L5.6 21l.4-4.4C4.6 16 3.4 14.8 2.6 13.2z" fill="#4F63E0" stroke="INK" stroke-width="1.7" stroke-linejoin="round"/><path d="M11.4 14.6c1.4.8 3 .8 4.4.2" fill="none" stroke="#FF6B4A" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="11.4" r=".9" fill="#FFFFFF"/>',
  scarf: '<path d="M5 6.6c4.4 2 9.6 2 14 0l.6 3.6c-4.6 2.2-10.6 2.2-15.2 0z" fill="#FF6B4A" stroke="INK" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.2 10.6l2.2 9.2 3-1.4-1.6-8.4z" fill="#F0533A" stroke="INK" stroke-width="1.7" stroke-linejoin="round"/><path d="M7 8.4c3.2 1 6.8 1 10 0" fill="none" stroke="#FFC3B4" stroke-width="1.2" stroke-linecap="round"/>',
  trail: '<path d="M2.8 17.6c4.6-.4 7.6-3.4 10.4-7.2" fill="none" stroke="#FF5A5A" stroke-width="2.6" stroke-linecap="round"/><path d="M3.6 20c5.4-.6 9-4.2 11.6-8.2" fill="none" stroke="#FFE04D" stroke-width="2.6" stroke-linecap="round"/><path d="M5.8 21.6c5-.8 8.4-4 11-8" fill="none" stroke="#4FA8FF" stroke-width="2.6" stroke-linecap="round"/><path d="M15.4 9.2l2.2-5 1.2 3.6 3.4 1.2-3.6 1.4-1.4 3.6z" fill="#FFFFFF" stroke="INK" stroke-width="1.5" stroke-linejoin="round"/>',
  hat: '<path d="M7 15.4l1.6-8.2a1.6 1.6 0 011.6-1.3h3.6a1.6 1.6 0 011.6 1.3l1.6 8.2z" fill="#5B4C7A" stroke="INK" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 12.4h8" stroke="#FF6B4A" stroke-width="2.2"/><ellipse cx="12" cy="16.6" rx="9.2" ry="2.6" fill="#7A6A9E" stroke="INK" stroke-width="1.8"/>',
  effect: '<path d="M10 3l1.6 4.8 4.8 1.6-4.8 1.6L10 15.8 8.4 11 3.6 9.4 8.4 7.8z" fill="#FFD45E" stroke="INK" stroke-width="1.6" stroke-linejoin="round"/><path d="M17.4 12.4l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill="#8DF2DC" stroke="INK" stroke-width="1.3" stroke-linejoin="round"/><circle cx="17.6" cy="5.4" r="1.4" fill="#FF8466" stroke="INK" stroke-width="1.1"/>',
  theme: '<path d="M12 3.4c-5 0-8.8 3.6-8.8 8.2 0 4.4 3.4 8 7.6 8 1.4 0 1.9-.9 1.6-2-.4-1.4.4-2.6 1.9-2.6h2.2c2.6 0 4.4-1.8 4.4-4.2 0-4-4-7.4-8.9-7.4z" fill="#FFF0D6" stroke="INK" stroke-width="1.8" stroke-linejoin="round"/><circle cx="8" cy="11" r="1.6" fill="#FF6B4A"/><circle cx="10.6" cy="7.4" r="1.6" fill="#FFB830"/><circle cx="14.8" cy="7.6" r="1.6" fill="#4CD07D"/><circle cx="17.4" cy="11" r="1.6" fill="#4F63E0"/>',
  archive: '<rect x="3.6" y="6.6" width="16.8" height="13.6" rx="2" fill="#E8D7B0" stroke="INK" stroke-width="1.8"/><path d="M3.6 10.4h16.8" stroke="INK" stroke-width="1.6"/><rect x="5.2" y="3.8" width="13.6" height="3.4" rx="1.2" fill="#D3B57A" stroke="INK" stroke-width="1.6"/><path d="M15.2 12.4c-3 .2-5 2.2-5.4 5.2l-.6 1.4.5.2.6-1.4c3-.2 5-2.2 4.9-5.4z" fill="#8DF2DC" stroke="INK" stroke-width="1.2" stroke-linejoin="round"/>',
  collection: '<path d="M6.4 3.6h11.2a1.2 1.2 0 011.2 1.2v15.8l-6.8-4.2-6.8 4.2V4.8a1.2 1.2 0 011.2-1.2z" fill="#9FA8FF" stroke="INK" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 7.2l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z" fill="#FFFFFF" stroke="INK" stroke-width="1" stroke-linejoin="round"/>',
  // effects preview (replaces the old ✨ / 🎨 emoji fallbacks)
  sparkburst: '<circle cx="12" cy="12" r="3.2" fill="#FFF3C4" stroke="INK" stroke-width="1.5"/><path d="M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4M5.4 5.4l2.8 2.8M15.8 15.8l2.8 2.8M5.4 18.6l2.8-2.8M15.8 8.2l2.8-2.8" stroke="INK" stroke-width="1.8" stroke-linecap="round"/>'
};
/* rarity gem: one shape family, colour + facet count per tier (shape differs too, readable without colour) */
const DW_RARITY = {
  common:    { c: "#B8AC96", d: "#857760", n: 1 },
  uncommon:  { c: "#5FD08A", d: "#2E8C55", n: 2 },
  rare:      { c: "#5AA2FF", d: "#2458A8", n: 3 },
  epic:      { c: "#B27BFF", d: "#6B39B0", n: 4 },
  mythic:    { c: "#FF9A52", d: "#B4561A", n: 5 },
  legendary: { c: "#FFD23F", d: "#A87406", n: 6 },
  secret:    { c: "#9B7CFF", d: "#4A2A90", n: 7 }
};
function dwIcon(name, cls) {
  const body = DW_ICON_PATHS[name]; if (!body) return "";
  return '<svg class="dw-ico dw-ico-' + name + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body.replace(/INK/g, DW_INK) + "</svg>";
}
function dwRarityGem(r) {
  const s = DW_RARITY[r] || DW_RARITY.common;
  // polygon with 4..8 corners (common = diamond, legendary = octagon-cut gem)
  const k = 3 + s.n, pts = [];
  for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / k; pts.push((12 + Math.cos(a) * 8.6).toFixed(1) + "," + (12 + Math.sin(a) * 8.6).toFixed(1)); }
  return '<svg class="dw-ico dw-gem dw-gem-' + r + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><polygon points="' + pts.join(" ") + '" fill="' + s.c + '" stroke="' + DW_INK + '" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<polygon points="12,6.4 15.6,12 12,17.6 8.4,12" fill="' + s.d + '" opacity=".55"/><path d="M8.6 8.4l2.2-1.4" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" opacity=".85"/></svg>';
}
/* static menu/HUD chrome: swap the emoji placeholders for the icon set once, after boot (labels keep their i18n text) */
function dwIconizeChrome() {
  try {
    const chip = (id, name) => { const el = $(id); if (!el) return; const sp = el.querySelector("span[aria-hidden]"); if (sp) { sp.className = "dw-ico-slot"; sp.innerHTML = dwIcon(name); } };
    chip("menuFeatherChip", "coin"); chip("menuPrestigeChip", "feather");
    const sb = $("settingsBtn"); if (sb && !sb.querySelector(".dw-ico")) sb.innerHTML = dwIcon("settings");
  } catch (e) {}
}
/* menu buttons: icon + label (label text still comes from I18N, emoji prefix stripped for the icon version) */
const DW_EMOJI_PREFIX = /^\s*(?:[\u2600-\u27BF\u2B50\u2726\u221E]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDD00-\uDFFF])[\uFE0F\u200D]*\s*(?:&nbsp;)?\s*/;
function dwLabel(html) { return String(html || "").replace(/^\s*▶\s*(?:&nbsp;)?\s*/, "").replace(DW_EMOJI_PREFIX, "").replace(/^\s*(?:&nbsp;)+\s*/, ""); }
function dwMenuButton(id, icon, html, sub) {
  const el = $(id); if (!el || (el.dataset && el.dataset.dwv2)) return; // Menu v2 tiles draw their own content
  const out = '<span class="dw-btn-ico">' + dwIcon(icon) + '</span><span class="dw-btn-txt"><span class="dw-btn-label">' + dwLabel(html) + "</span>" + (sub ? '<span class="dw-btn-sub">' + sub + "</span>" : "") + "</span>";
  if (el.innerHTML !== out) el.innerHTML = out;
}
/* main menu chrome (called at the end of refreshMenu): hero layout = big Spela + four icon tiles, few words */
function dwRefreshMenuChrome() {
  dwIconizeChrome();
  const sel = S.selectedLevel, def = Progress.worldDefForLevel(sel), wi = WORLD_INFO[def.id] || {};
  dwMenuButton("playBtn", "play", I18N.t("menu_play"), I18N.t("menu_play_sub", { icon: wi.icon || "", name: wi.name || "", n: sel - def.start + 1 }));
  dwMenuButton("levelsBtn", "levels", I18N.t("menu_levels"));
  dwMenuButton("birdsBtn", "shop", I18N.t("menu_shop"));
  dwMenuButton("hardcoreBtn", "hardcore", I18N.t("menu_hardcore_short"));
  dwMenuButton("endlessBtn", "endless", I18N.t("menu_endless_short"));
  const dc = $("dailyCourseBtn");
  if (dc) { let n = 0; try { n = Daily.info(Daily.today()).target; } catch (e) {} dwMenuButton("dailyCourseBtn", "daily", I18N.t("menu_daily"), n ? I18N.t("menu_daily_sub", { n }) : ""); }
  const db = $("dailyBtn"); if (db) db.classList.add("dw-reward");
  for (const id of ["levelsBtn", "birdsBtn", "hardcoreBtn", "dailyCourseBtn"]) { const el = $(id); if (el && !(el.dataset && el.dataset.dwv2)) el.classList.add("dw-tile"); }
}
/* Hardcore entry on the main menu: opens the Nivåer hub on the current world and brings its Hardcore card into view */
if ($("hardcoreBtn")) $("hardcoreBtn").onclick = () => {
  AudioFX.click(); openLevels(S.levelFilterWorld);
  const c = $("hcCard"); if (c) { try { c.scrollIntoView({ block: "center" }); } catch (e) {} c.classList.remove("dw-flash"); void c.offsetWidth; c.classList.add("dw-flash"); }
};
const SHOP_TABS = ["birds", "scarf", "trail", "hat", "effect", "theme", "archive", "collection"];
let SHOP_TAB = "birds", SHOP_PENDING = null, SHOP_PREVIEW = null, SHOP_LAST_NOTE = "", SHOP_UNDO_TIMER = 0;
function shopFailText(reason) {
  const k = ({ funds: "shop_need_funds", price: "shop_err_price", owned: "shop_err_owned", duplicate: "shop_err_duplicate" })[reason] || "shop_err_failed";
  return I18N.t(k);
}
const SHOP_CURRENCY = c => c === "F" ? "F" : "C";
function shopHash(text) { let h = 2166136261; for (const ch of String(text)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function shopRarity(row) {
  const d = row.def;
  if (d.rarity) return d.rarity;
  if (d.prestige || d.currency === "F") return "legendary";
  const n = Number(d.cost) || 0;
  if (n <= 600) return "common"; if (n <= 1500) return "uncommon"; if (n <= 3500) return "rare";
  if (n <= 7000) return "epic"; return "mythic";
}
function shopRarityHTML(r) { return dwRarityGem(r) + '<span class="shop-rarity-word">' + I18N.t("shop_rarity_" + r) + "</span>"; }
function shopRarityMarkup(r) {
  const n = ({ common: 1, uncommon: 2, rare: 3, epic: 4, mythic: 5, legendary: 6, secret: 7 })[r] || 1;
  return "◆ " + "●".repeat(n) + " " + I18N.t("shop_rarity_" + r);
}
function shopCatalog() {
  const rows = [], v1 = !!(window.IDENTITY && IDENTITY.V1), idNew = !!SaveV2.get("idNew"), equippedBird = tuEquippedBird();
  for (const def of Econ.birdDefs()) {
    if (def.legacy && idNew && equippedBird !== def.id) continue;
    if (def.v1 && !v1) continue;
    if (v1 && !def.v1 && !def.legacy && !(IDENTITY.BIRD_PAL && IDENTITY.BIRD_PAL[def.id])) continue;
    rows.push({ kind: "bird", slot: "bird", category: "birds", def, currency: def.currency === "F" ? "F" : "C" });
  }
  for (const slot of ["scarf", "trail", "hat", "effect", "theme"]) {
    for (const def of Econ.cosmeticDefs(slot)) rows.push({ kind: "cosmetic", slot, category: slot, def, currency: def.currency === "F" ? "F" : "C" });
  }
  return rows;
}
function shopOwned(row) {
  if (tuIsOwned(row.kind, row.slot, row.def.id)) return true;
  try { return !!(window.MONET && MONET.ownsItem && MONET.ownsItem(row.kind === "bird" ? "bird" : row.slot, row.def.id)); } catch (e) { return false; }
}
function shopEquipped(row) {
  try { return row.kind === "bird" ? tuEquippedBird() === row.def.id : tuCosmetics().equipped[row.slot] === row.def.id; } catch (e) { return false; }
}
function shopCondition(row) {
  const d = row.def;
  if (d.prestige) return d.prestige.type === "clear" ? prestigeClearText(d.prestige.level) : d.prestige.type === "endless" ? I18N.t("prestige_req_endless", { n: d.prestige.n }) : I18N.t("shop_unlock_condition", { n: d.prestige.type || "achievement" });
  if (d.secret) return (window.SPECIES && SPECIES.hint) ? SPECIES.hint(d) : I18N.t("species_secret_locked");
  if (d.unlockCondition) return I18N.t("shop_unlock_condition", { n: d.unlockCondition });
  return "";
}
function shopName(row) {
  const id = row.def.id;
  return I18N.t((row.kind === "bird" ? "bird_" : "cos_") + id + "_name");
}
function shopDesc(row) {
  const id = row.def.id;
  const k = (row.kind === "bird" ? "bird_" : "cos_") + id + "_desc";
  const t = I18N.t(k); return t === k ? "" : t;
}
/* 3D pass (t234u): every bird/scarf/hat/trail/effect preview carries a data-s3d spec. In the 3D renderer the shared
   showcase (src/r3d-showcase.js) swaps the 2D art for a cached 3D snapshot (and a live turntable in the preview room);
   in 2D, or before 3D is ready, the 2D art below stays. */
function shopSpec3d(row, size) {
  if (row.slot === "theme") return null;
  let bird = "tornis", eq = {};
  try { bird = tuEquippedBird() || "tornis"; eq = tuCosmetics().equipped || {}; } catch (e) {}
  const spec = { kind: row.slot, bird, scarf: eq.scarf || "coral", hat: eq.hat || null, size: size || 72 };
  if (row.kind === "bird") spec.bird = row.def.id;
  else spec[row.slot] = row.def.id;
  try { spec.skin = Mastery.equipped(spec.bird); } catch (e) { spec.skin = "base"; }
  return spec;
}
function shopPreviewMarkup(row, size) {
  const spec = shopSpec3d(row, size);
  const inner = shopPreviewMarkup2d(row);
  return spec ? '<span class="s3d" data-s3d="' + escAttr(JSON.stringify(spec)) + '">' + inner + "</span>" : inner;
}
function shopPreviewMarkup2d(row) {
  try {
    if (row.kind === "bird") return (window.IDENTITY && IDENTITY.V1) ? closetPreview("bird", row.def, 72) : birdArt(row.def, 72);
    if (["scarf", "hat", "trail"].includes(row.slot)) return closetPreview(row.slot, row.def, 72);
  } catch (e) {}
  return shopFallbackArt(row);
}
/* premium pass: real game art instead of ✨/🎨/🐦 emoji – effect = burst in the item's own feather/puff colours, theme = paper/accent swatch */
function shopFallbackArt(row) {
  const d = row.def || {};
  if (row.slot === "effect") {
    const f = "rgb(" + (d.feather || "255,200,80") + ")", p = "rgb(" + (d.puff || "255,255,255") + ")";
    let rays = ""; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r0 = 9, r1 = i % 2 ? 17 : 22; rays += '<path d="M' + (32 + Math.cos(a) * r0).toFixed(1) + " " + (29 + Math.sin(a) * r0).toFixed(1) + "L" + (32 + Math.cos(a) * r1).toFixed(1) + " " + (29 + Math.sin(a) * r1).toFixed(1) + '" stroke="' + (i % 2 ? p : f) + '" stroke-width="3.2" stroke-linecap="round"/>'; }
    return '<svg class="shop-fx-art" width="72" height="62" viewBox="0 0 64 56" aria-hidden="true"><circle cx="32" cy="29" r="20" fill="' + p + '" opacity=".22"/>' + rays +
      '<path d="M40 14c-7 .6-12 5.4-12.8 12.6l-1.4 3.6 1 .4 1.4-3.4c7-.4 11.8-5.4 11.8-13.2z" fill="' + f + '" stroke="#1A1433" stroke-width="1.6" stroke-linejoin="round"/><circle cx="20" cy="40" r="3.2" fill="' + p + '" stroke="#1A1433" stroke-width="1.2"/><circle cx="46" cy="40" r="2.2" fill="' + f + '" stroke="#1A1433" stroke-width="1"/></svg>';
  }
  if (row.slot === "theme") {
    const a = d.accent || "#FF8A62", pp = d.paper || "#FFF0D6";
    return '<svg class="shop-theme-art" width="72" height="62" viewBox="0 0 64 56" aria-hidden="true"><rect x="10" y="8" width="44" height="40" rx="8" fill="' + pp + '" stroke="#1A1433" stroke-width="2"/><rect x="10" y="8" width="44" height="11" rx="6" fill="' + a + '" stroke="#1A1433" stroke-width="2"/>' +
      '<rect x="17" y="25" width="30" height="8" rx="4" fill="' + a + '" stroke="#1A1433" stroke-width="1.6"/><rect x="17" y="36" width="13" height="6" rx="3" fill="#fff" stroke="#1A1433" stroke-width="1.4"/><rect x="34" y="36" width="13" height="6" rx="3" fill="#fff" stroke="#1A1433" stroke-width="1.4"/></svg>';
  }
  return dwIcon("birds", "shop-fallback-ico");
}
function shopPriceHTML(n, c) { return dwIcon(c === "F" ? "feather" : "coin", "shop-cur") + '<span class="shop-amt">' + n + " " + c + "</span>"; }
function shopDailyShelf(rows) {
  const day = new Date().toISOString().slice(0, 10);
  const candidates = rows.filter(r => r.currency === "C" && !r.def.prestige && !r.def.secret && !r.def.unlockCondition && r.def.catalog !== "species" && Number(r.def.cost) > 0).slice();
  candidates.sort((a, b) => shopHash(day + ":" + a.slot + ":" + a.def.id) - shopHash(day + ":" + b.slot + ":" + b.def.id) || (a.def.id < b.def.id ? -1 : 1));
  return candidates.slice(0, Number(ECON.shop.dailyShelfCount) || 3).map((r, i) => ({ ...r, regularPrice: Number(r.def.cost), price: i === 0 ? Math.max(1, Math.floor(Number(r.def.cost) * (1 - Number(ECON.shop.dailyDiscount || 0.2)))) : Number(r.def.cost), discounted: i === 0 }));
}
function shopCurrentPrice(row, shelf) {
  const found = shelf.find(x => x.slot === row.slot && x.kind === row.kind && x.def.id === row.def.id);
  return found ? found.price : Number(row.def.cost) || 0;
}
function shopTabRows(rows) {
  if (SHOP_TAB === "collection") return rows.filter(shopOwned);
  if (SHOP_TAB === "archive") return rows.filter(r => r.currency === "F");
  return rows.filter(r => r.category === SHOP_TAB && r.currency !== "F" && !(window.MONET && MONET.isMonetDef && MONET.isMonetDef(r.def)));
}
function applyShopTheme() {
  const cards = document.querySelectorAll("#menuOv .card, #profileOv .card"); if (!cards.length) return;
  try {
    const id = tuCosmetics().equipped.theme;
    const d = id && Econ.cosmeticDef("theme", id);
    for (const el of cards) {
      if (d) { el.style.setProperty("--shop-menu-accent", d.accent || "#1A1433"); el.style.setProperty("--shop-menu-paper", d.paper || "#FFF8EC"); }
      else { el.style.removeProperty("--shop-menu-accent"); el.style.removeProperty("--shop-menu-paper"); }
    }
  } catch (e) {}
}
function shopSetPreview(row) {
  SHOP_PREVIEW = row ? row.slot + ":" + row.def.id : null;
  const box = $("shopPreview"), art = $("shopPreviewArt");
  if (!box || !art) return;
  if (!row) { box.hidden = true; return; }
  art.innerHTML = shopPreviewMarkup(row, 120);
  const pa = art.querySelector("[data-s3d]"); if (pa) pa.dataset.live = "1"; // preview room: live 3D turntable
  $("shopPreviewName").textContent = shopName(row);
  $("shopPreviewDesc").textContent = shopDesc(row);
  box.hidden = false;
  try { r3dShopDecorate(box); } catch (e) {} // live 3D turntable in the preview room
}
function shopCard(row, shelf) {
  const d = row.def, rarity = shopRarity(row), owned = shopOwned(row), equipped = shopEquipped(row);
  const card = document.createElement("div"); card.className = "bird-card shop-card rarity-" + rarity + (equipped ? " equipped" : "") + (d.prestige ? " prestige" : ""); card.dataset.shopId = d.id; card.dataset.shopSlot = row.slot;
  const art = document.createElement("div"); art.className = "bird-art";
  if (d.secret && !owned) { art.innerHTML = '<span class="species-sil" aria-hidden="true">?</span>'; card.classList.add("is-secret"); }
  else art.innerHTML = shopPreviewMarkup(row);
  const meta = document.createElement("div"); meta.className = "bird-meta";
  const name = document.createElement("b"); name.textContent = shopName(row); meta.appendChild(name);
  const desc = document.createElement("small"); desc.textContent = shopDesc(row); meta.appendChild(desc);
  const rarityLabel = document.createElement("div"); rarityLabel.className = "shop-rarity"; rarityLabel.innerHTML = shopRarityHTML(rarity); meta.appendChild(rarityLabel);
  const state = document.createElement("div"); state.className = "bird-sub";
  const price = shopCurrentPrice(row, shelf), currency = SHOP_CURRENCY(row.currency);
  const esc = x => String(x).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  if (owned) { state.classList.add("is-owned"); state.innerHTML = dwIcon("check", "shop-state-ico") + "<span>" + esc(equipped ? I18N.t("shop_equipped") : I18N.t("shop_owned")) + "</span>"; }
  else if (d.prestige || d.secret || d.unlockCondition) { state.classList.add("is-locked"); state.innerHTML = dwIcon("lock", "shop-state-ico") + "<span>" + esc(shopCondition(row)) + "</span>"; card.classList.add("locked"); }
  else { const offer = shelf.find(x => x.def.id === d.id && x.slot === row.slot && x.discounted); state.classList.add("is-price"); state.innerHTML = offer ? shopPriceHTML(price, currency) + ' <span class="shop-discount">' + esc(I18N.t("shop_discount")) + " (ord. " + offer.regularPrice + " " + currency + ")</span>" : shopPriceHTML(price, currency); if (offer) card.classList.add("on-offer"); }
  meta.appendChild(state);
  const go = document.createElement("div"); go.className = "bird-go";
  if (owned) {
    if (!equipped) {
      const b = document.createElement("button"); b.className = "wbtn shop-equip"; b.type = "button"; b.textContent = I18N.t("bird_equip_btn");
      b.addEventListener("click", () => { AudioFX.click(); const ok = row.kind === "bird" ? Econ.equipBird(d.id) : Econ.equipCosmetic(row.slot, d.id); if (ok) { applyShopTheme(); renderShop(); } }); go.appendChild(b);
    }
  } else if (d.prestige) {
    const b = document.createElement("button"); b.className = "wbtn shop-claim"; b.type = "button";
    const met = Econ.prestigeMet(d.prestige); b.disabled = !met; b.textContent = met ? I18N.t("prestige_claim_btn") : I18N.t("prestige_locked");
    b.addEventListener("click", () => { AudioFX.click(); if (Econ.claimPrestige(row.kind === "bird" ? "bird" : row.slot, d.id).ok) renderShop(); }); go.appendChild(b);
  } else if (d.secret || d.unlockCondition) {
    // Earn-only / Secret items never show a price or purchase action.
  } else {
    const b = document.createElement("button"); b.className = "wbtn shop-price"; b.type = "button";
    const balance = currency === "F" ? SaveV2.getPrestigeFeathers() : SaveV2.getCoins();
    b.disabled = balance < price;
    b.innerHTML = dwIcon(currency === "F" ? "feather" : "coin", "shop-cur") + "<span>" + I18N.t("shop_buy_for", { n: price, c: currency }) + "</span>";
    b.addEventListener("click", () => {
      AudioFX.click();
      SHOP_PENDING = { kind: row.kind, slot: row.slot, id: d.id, price, currency, purchaseId: "shop-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) };
      shopSetPreview(row); renderShop();
    });
    go.appendChild(b);
  }
  meta.appendChild(go);
  if (row.kind === "bird" && owned) meta.appendChild(masteryRow(d.id, () => renderShop())); // t239u mastery skins (skill unlocks)
  card.appendChild(art); card.appendChild(meta);
  card.addEventListener("click", e => { if (e.target && e.target.closest("button")) return; shopSetPreview(row); });
  return card;
}
function renderShop() {
  const grid = $("birdsGrid"); if (!grid) return;
  const rows = shopCatalog(), shelf = shopDailyShelf(rows);
  const title = $("birdsTitle"); if (title) title.innerHTML = dwIcon("shop", "shop-title-ico") + "<span>" + dwLabel(I18N.t("shop_title")) + "</span>";
  const sub = $("birdsSub"); if (sub) sub.textContent = I18N.t("shop_sub");
  const bal = $("birdsBal"); if (bal) bal.innerHTML = '<span class="shop-bal-chip">' + shopPriceHTML(SaveV2.getCoins(), "C") + '</span><span class="shop-bal-chip f">' + shopPriceHTML(SaveV2.getPrestigeFeathers(), "F") + "</span>";
  if (typeof renderMonetShop === "function" && renderMonetShop()) return;
  if (SHOP_TAB === "collection" && window.SPECIES && SPECIES.renderCollection) {
    const titleEl = $("birdsTitle"); if (titleEl) titleEl.innerHTML = dwIcon("collection", "shop-title-ico") + "<span>" + dwLabel(I18N.t("species_flock_title")) + "</span>";
    const subEl = $("birdsSub"); if (subEl) subEl.textContent = I18N.t("shop_tab_collection");
    const tabs0 = $("closetTabs");
    if (tabs0) {
      tabs0.hidden = false; tabs0.innerHTML = "";
      for (const tab of SHOP_TABS) {
        const b = document.createElement("button"); b.className = "ctab" + (SHOP_TAB === tab ? " on" : ""); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", SHOP_TAB === tab ? "true" : "false");
        b.innerHTML = dwIcon(tab, "ctab-ico") + "<span>" + I18N.t("shop_tab_" + tab) + "</span>"; b.dataset.tab = tab;
        b.addEventListener("click", () => { AudioFX.click(); SHOP_TAB = tab; SHOP_PENDING = null; renderShop(); }); tabs0.appendChild(b);
      }
    }
    SPECIES.renderCollection(grid);
    return;
  }
  const tabs = $("closetTabs");
  if (tabs) {
    tabs.hidden = false; tabs.innerHTML = "";
    for (const tab of SHOP_TABS) {
      const b = document.createElement("button"); b.className = "ctab" + (SHOP_TAB === tab ? " on" : ""); b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", SHOP_TAB === tab ? "true" : "false");
      b.innerHTML = dwIcon(tab, "ctab-ico") + "<span>" + I18N.t("shop_tab_" + tab) + "</span>"; b.dataset.tab = tab;
      b.addEventListener("click", () => { AudioFX.click(); SHOP_TAB = tab; SHOP_PENDING = null; renderShop(); }); tabs.appendChild(b);
    }
  }
  const shelfEl = $("shopDailyShelf"); if (shelfEl) {
    shelfEl.innerHTML = ""; const label = document.createElement("div"); label.className = "tiny"; label.textContent = I18N.t("shop_daily_shelf"); shelfEl.appendChild(label);
    for (const row of shelf) {
      const b = document.createElement("button"); b.type = "button"; b.className = "shop-shelf-item"; b.dataset.shopId = row.def.id; b.dataset.shopSlot = row.slot;
      const nm = document.createElement("b"); nm.textContent = shopName(row); const pr = document.createElement("small"); pr.textContent = shopOwned(row) ? I18N.t("shop_owned") : row.price + " C" + (row.discounted ? " · " + I18N.t("shop_discount") + " (ord. " + row.regularPrice + " C)" : "");
      const art = document.createElement("span"); art.className = "shop-shelf-art"; art.innerHTML = shopPreviewMarkup(row); b.appendChild(art);
      if (row.discounted && !shopOwned(row)) { const tag = document.createElement("i"); tag.className = "shop-shelf-tag"; tag.setAttribute("aria-hidden", "true"); tag.dataset.tag = I18N.t("shop_discount"); b.appendChild(tag); }
      b.appendChild(nm); b.appendChild(pr); b.addEventListener("click", () => { SHOP_TAB = row.slot === "bird" ? "birds" : row.slot; shopSetPreview(row); renderShop(); }); shelfEl.appendChild(b);
    }
  }
  const creepBox = $("creepCollection");
  if (creepBox) {
    creepBox.hidden = SHOP_TAB !== "collection";
    creepBox.innerHTML = "";
    if (SHOP_TAB === "collection" && window.Creeps) {
      const data = Creeps.collection();
      const h = document.createElement("h3"); h.textContent = I18N.t("creep_collection_title"); creepBox.appendChild(h);
      const note = document.createElement("p"); note.textContent = I18N.t("creep_collection_note"); creepBox.appendChild(note);
      const total = document.createElement("p"); total.textContent = I18N.t("creep_collection_total", { n: data.total }); creepBox.appendChild(total);
      const list = document.createElement("div"); list.className = "creep-species";
      Object.keys(Creeps.species).forEach(world => {
        const species = Creeps.species[world], item = document.createElement("div");
        const dot = document.createElement("b"); dot.textContent = "✦"; dot.style.color = species.color[1];
        const count = document.createElement("small"); count.textContent = String(data.bySpecies[species.id] || 0);
        const name = document.createElement("span"); name.textContent = I18N.lang === "en" ? species.en : species.sv;
        item.appendChild(dot); item.appendChild(name); item.appendChild(count); list.appendChild(item);
      });
      creepBox.appendChild(list);
      if (!data.total) { const empty = document.createElement("p"); empty.textContent = I18N.t("creep_collection_empty"); creepBox.appendChild(empty); }
    }
  }
  const current = SHOP_PREVIEW ? rows.find(r => r.slot + ":" + r.def.id === SHOP_PREVIEW) : null;
  shopSetPreview(current || null);
  const confirm = $("shopConfirm"), confirmText = $("shopConfirmText");
  if (confirm) confirm.hidden = !SHOP_PENDING;
  if (SHOP_PENDING && confirmText) {
    const c = SHOP_PENDING.currency, after = Math.max(0, (c === "F" ? SaveV2.getPrestigeFeathers() : SaveV2.getCoins()) - SHOP_PENDING.price);
    confirmText.textContent = I18N.t("shop_confirm_title") + " · " + SHOP_PENDING.price + " " + c + " · " + I18N.t("shop_balance_after", { n: after, c });
  }
  const cb = $("shopConfirmBtn"), cancel = $("shopCancelBtn");
  if (cb) cb.onclick = () => {
    if (!SHOP_PENDING) return;
    const p = SHOP_PENDING; SHOP_PENDING = null;
    const result = Econ.purchaseShopItem(p.kind, p.slot, p.id, p.price, p.purchaseId);
    SHOP_LAST_NOTE = result.ok ? I18N.t("shop_purchase_ok") : shopFailText(result.reason);
    if (result.ok) { AudioFX.unlock(); applyShopTheme(); const row = rows.find(r => r.slot === p.slot && r.def.id === p.id); if (row) shopSetPreview(row); }
    else AudioFX.play(AudioFX.isGlide() ? "clickDeny" : "hit");
    renderShop();
  };
  if (cancel) cancel.onclick = () => { SHOP_PENDING = null; AudioFX.click(); renderShop(); };
  const last = $("shopLastPurchase"), purchases = SaveV2.shopPurchases ? SaveV2.shopPurchases() : [];
  const undoable = purchases.slice().reverse().find(p => p && !p.refunded && !p.used && Date.now() - Number(p.at || 0) <= Number(ECON.shop.undoMs || 30000));
  if (SHOP_UNDO_TIMER) { clearTimeout(SHOP_UNDO_TIMER); SHOP_UNDO_TIMER = 0; }
  if (last) {
    last.innerHTML = ""; last.hidden = !undoable;
    if (undoable) { // hide the undo button exactly when the 30 s window closes (no countdown is shown)
      const left = Math.max(0, Number(undoable.at || 0) + Number(ECON.shop.undoMs || 30000) - Date.now());
      SHOP_UNDO_TIMER = setTimeout(() => { SHOP_UNDO_TIMER = 0; const el = $("shopLastPurchase"); if (el) { el.hidden = true; el.innerHTML = ""; } }, left + 1);
    }
    if (undoable) { const b = document.createElement("button"); b.type = "button"; b.className = "wbtn"; b.textContent = I18N.t("shop_undo"); b.addEventListener("click", () => { const r = Econ.undoShopPurchase(undoable.id); SHOP_LAST_NOTE = r.ok ? I18N.t("shop_undo_done") : (r.reason === "not-undoable" && Date.now() - Number(undoable.at || 0) > Number(ECON.shop.undoMs || 30000) ? I18N.t("shop_undo_expired") : r.reason === "not-undoable" ? I18N.t("shop_used") : I18N.t("shop_err_failed")); renderShop(); }); last.appendChild(b); }
  }
  grid.innerHTML = ""; grid.classList.add("shop-grid");
  const items = shopTabRows(rows);
  if (!items.length) { const empty = document.createElement("p"); empty.className = "tiny"; empty.textContent = I18N.t("shop_empty"); grid.appendChild(empty); }
  for (const row of items) grid.appendChild(shopCard(row, shelf));
  const note = $("birdsNote"); if (note) { note.hidden = !SHOP_LAST_NOTE; note.textContent = SHOP_LAST_NOTE; }
  try { r3dShopDecorate($("birdsOv")); } catch (e) {}
}
/* Shop 1.0 keeps its eight Coins/Guldfjädrar tabs. This layer adds a shelf switcher
   (Coins · Kronor · Säsongsspår) without changing #closetTabs. */
let SHOP_SHELF = "coins"; /* coins | kronor | season */
let MONET_PENDING = null;

function shopIsMonetDef(def) { return !!(window.MONET && MONET.isMonetDef && MONET.isMonetDef(def)); }

function ensureShopShelfBar() {
  let bar = $("shopShelfModes");
  if (bar) return bar;
  const sub = $("birdsSub");
  bar = document.createElement("div");
  bar.id = "shopShelfModes";
  bar.className = "shop-shelf-modes";
  bar.setAttribute("role", "tablist");
  if (sub && sub.parentNode) sub.parentNode.insertBefore(bar, sub.nextSibling);
  else {
    const head = document.querySelector("#birdsOv .shop-head");
    if (head && head.parentNode) head.parentNode.insertBefore(bar, head.nextSibling);
  }
  return bar;
}
function ensureShopMount(id, cls, afterId) {
  let el = $(id);
  if (el) return el;
  el = document.createElement("div");
  el.id = id; if (cls) el.className = cls;
  const after = afterId && $(afterId);
  const card = document.querySelector("#birdsOv .card");
  if (after && after.parentNode) after.parentNode.insertBefore(el, after.nextSibling);
  else if (card) card.insertBefore(el, $("closetTabs") || $("birdsGrid"));
  return el;
}

function renderShopShelfBar() {
  const bar = ensureShopShelfBar(); if (!bar) return;
  bar.hidden = false;
  const modes = [
    ["coins", "shop_shelf_coins"],
    ["kronor", "shop_shelf_kronor"],
    ["season", "shop_shelf_season"]
  ];
  bar.innerHTML = "";
  for (const [id, key] of modes) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "shop-mode" + (SHOP_SHELF === id ? " on" : "");
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", SHOP_SHELF === id ? "true" : "false");
    b.dataset.shelf = id; b.textContent = I18N.t(key);
    b.addEventListener("click", () => { AudioFX.click(); SHOP_SHELF = id; MONET_PENDING = null; renderShop(); });
    bar.appendChild(b);
  }
}

function renderAffordNudge() {
  const box = ensureShopMount("shopAfford", "shop-afford", "shopShelfModes");
  if (!box) return;
  if (SHOP_SHELF !== "coins" || !window.MONET) { box.hidden = true; box.innerHTML = ""; return; }
  const a = MONET.affordableCoinItems();
  if (!a.items.length) { box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  const first = a.items[0];
  const name = I18N.t((first.slot === "bird" ? "bird_" : "cos_") + first.id + "_name");
  const label = a.items.length === 1
    ? I18N.t("shop_afford_one", { name: name, n: first.cost })
    : I18N.t("shop_afford_many", { name: name, n: a.items.length });
  box.textContent = label;
}

function formatKr(n) { return I18N.t("shop_price_kr", { n: n }); }

function monetProductName(p) {
  const k = "monet_" + p.id + "_name"; const t = I18N.t(k);
  if (t !== k) return t;
  if (p.items && p.items[0]) return monetItemName(p.items[0]);
  return p.id;
}
function monetProductDesc(p) { const k = "monet_" + p.id + "_desc"; const t = I18N.t(k); return t === k ? (p.catchup ? I18N.t("shop_kr_catchup") : "") : t; }
function formatAmt(n) {
  const s = String(Math.floor(Number(n) || 0));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}
function monetItemName(it) {
  if (!it) return "";
  if (it.type === "coins" || it.kind === "coins") return I18N.t("shop_what_coins", { n: formatAmt(it.amount) });
  if (it.type === "feathers" || it.kind === "feathers") return I18N.t("shop_what_feathers", { n: formatAmt(it.amount) });
  if (it.kind === "bird" || it.type === "bird") return I18N.t("bird_" + it.id + "_name");
  return I18N.t("cos_" + it.id + "_name");
}

function monetPreviewFor(it) {
  if (!it) return "";
  const slot = it.slot || (it.kind === "bird" || it.type === "bird" ? "bird" : it.slot);
  const id = it.id;
  const def = slot === "bird" ? (window.MONET && MONET.birdDef(id)) : (window.MONET && MONET.cosmeticDef(slot, id));
  if (!def) return "";
  try {
    return shopPreviewMarkup({ kind: slot === "bird" ? "bird" : "cosmetic", slot: slot === "bird" ? "bird" : slot, def: def }, 72);
  } catch (e) { return ""; }
}

function renderFeaturedOffer() {
  const box = ensureShopMount("shopFeatured", "shop-featured", "shopAfford");
  if (!box) return;
  if (SHOP_SHELF !== "kronor" || !window.MONET) { box.hidden = true; box.innerHTML = ""; return; }
  const p = MONET.featuredOffer();
  box.hidden = !p;
  if (!p) { box.innerHTML = ""; return; }
  const owned = MONET.hasEntitlement(p.id) || (p.items || []).every(it => monetRowOwned(it));
  box.innerHTML = "";
  const h = document.createElement("div"); h.className = "tiny shop-featured-label"; h.textContent = I18N.t("shop_featured"); box.appendChild(h);
  const row = document.createElement("button"); row.type = "button"; row.className = "shop-featured-card";
  const art = document.createElement("span"); art.className = "shop-shelf-art"; art.innerHTML = p.items && p.items[0] ? monetPreviewFor(p.items[0]) : "";
  const meta = document.createElement("span"); meta.className = "shop-featured-meta";
  const name = document.createElement("b"); name.textContent = monetProductName(p);
  const pr = document.createElement("small"); pr.textContent = owned ? I18N.t("shop_owned") : formatKr(p.priceSek);
  meta.appendChild(name); meta.appendChild(pr);
  row.appendChild(art); row.appendChild(meta);
  if (!owned) row.addEventListener("click", () => monetOpenConfirm(p));
  box.appendChild(row);
  const note = document.createElement("p"); note.className = "tiny shop-featured-note"; note.textContent = I18N.t("shop_featured_note"); box.appendChild(note);
}

function monetRowOwned(it) {
  if (!it) return false;
  const slot = it.slot || (it.kind === "bird" || it.type === "bird" ? "bird" : it.slot);
  const id = it.id;
  try {
    if (window.MONET && MONET.ownsItem(slot, id)) return true;
    if (slot === "bird") return tuIsOwned("bird", "bird", id);
    return tuIsOwned("cosmetic", slot, id);
  } catch (e) { return false; }
}

function renderKronorShelf() {
  const grid = $("birdsGrid"); if (!grid || !window.MONET) return;
  grid.innerHTML = ""; grid.classList.add("shop-grid");
  const test = document.createElement("div"); test.className = "shop-testkop"; test.textContent = I18N.t("shop_testkop"); grid.appendChild(test);

  function section(titleKey) {
    const h = document.createElement("h3"); h.className = "shop-monet-h"; h.textContent = I18N.t(titleKey); grid.appendChild(h);
  }
  function productCard(p) {
    const isCur = p.group === "currency";
    const owned = !isCur && (MONET.hasEntitlement(p.id) || (p.items || []).every(it => monetRowOwned(it)));
    const card = document.createElement("div");
    card.className = "bird-card shop-card shop-kr-card" + (isCur ? " shop-valuta-card" : "") + (owned ? " equipped" : "");
    card.dataset.product = p.id;
    const art = document.createElement("div"); art.className = "bird-art";
    if (isCur) art.innerHTML = dwIcon(p.currency === "feathers" ? "feather" : "coin", "shop-valuta-ico");
    else art.innerHTML = (p.items && p.items[0] ? monetPreviewFor(p.items[0]) : "") || dwIcon("shop", "shop-fallback-ico");
    const meta = document.createElement("div"); meta.className = "bird-meta";
    if (isCur) {
      const row = document.createElement("div"); row.className = "shop-valuta-row";
      const name = document.createElement("b"); name.className = "shop-valuta-amt"; name.textContent = monetProductName(p);
      const price = document.createElement("span"); price.className = "shop-valuta-price"; price.textContent = formatKr(p.priceSek);
      row.appendChild(name); row.appendChild(price); meta.appendChild(row);
      const desc = document.createElement("small"); desc.textContent = monetProductDesc(p); meta.appendChild(desc);
    } else {
      const name = document.createElement("b"); name.textContent = monetProductName(p); meta.appendChild(name);
      const desc = document.createElement("small"); desc.textContent = monetProductDesc(p); meta.appendChild(desc);
      const what = document.createElement("div"); what.className = "tiny shop-what";
      what.textContent = (p.items || []).map(monetItemName).filter(Boolean).join(" · ");
      if (what.textContent) meta.appendChild(what);
      const state = document.createElement("div"); state.className = "bird-sub " + (owned ? "is-owned" : "is-price");
      state.textContent = owned ? I18N.t("shop_owned") : formatKr(p.priceSek);
      meta.appendChild(state);
    }
    const go = document.createElement("div"); go.className = "bird-go";
    if (!owned) {
      const b = document.createElement("button"); b.type = "button"; b.className = "wbtn shop-price"; b.textContent = I18N.t("shop_buy_kr", { n: p.priceSek });
      b.addEventListener("click", () => monetOpenConfirm(p)); go.appendChild(b);
    }
    card.appendChild(art); card.appendChild(meta); card.appendChild(go);
    grid.appendChild(card);
  }

  section("shop_kr_valuta");
  const valuta = document.createElement("p"); valuta.className = "shop-valuta-note"; valuta.id = "shopValutaNote";
  valuta.textContent = I18N.t("shop_kr_valuta_note"); grid.appendChild(valuta);
  const coinRate = document.createElement("p"); coinRate.className = "shop-valuta-rate"; coinRate.textContent = I18N.t("shop_kr_valuta_rate_coins");
  grid.appendChild(coinRate);
  for (const p of MONET.PRODUCTS.filter(x => x.group === "currency" && x.currency === "coins")) productCard(p);
  const featRate = document.createElement("p"); featRate.className = "shop-valuta-rate"; featRate.textContent = I18N.t("shop_kr_valuta_rate_feathers");
  grid.appendChild(featRate);
  for (const p of MONET.PRODUCTS.filter(x => x.group === "currency" && x.currency === "feathers")) productCard(p);

  section("shop_kr_packs");
  for (const p of MONET.PRODUCTS.filter(x => x.group === "pack")) productCard(p);
  section("shop_kr_items");
  for (const p of MONET.PRODUCTS.filter(x => x.group === "item")) productCard(p);
  const catchup = MONET.catchupProducts();
  if (catchup.length) {
    section("shop_kr_catchup");
    for (const p of catchup) productCard(p);
  }
  const restore = document.createElement("button");
  restore.type = "button"; restore.className = "wbtn ghost shop-restore"; restore.textContent = I18N.t("shop_restore");
  restore.addEventListener("click", async () => {
    AudioFX.click();
    const r = await MONET.restorePurchases();
    SHOP_LAST_NOTE = r.ok ? I18N.t("shop_restore_ok", { n: (r.restored || []).length }) : I18N.t("shop_err_failed");
    renderShop();
  });
  grid.appendChild(restore);
}

function renderSeasonTrack() {
  const grid = $("birdsGrid"); if (!grid || !window.MONET) return;
  grid.innerHTML = ""; grid.classList.add("shop-grid");
  const s = MONET.currentSeason();
  const st = MONET.seasonState(s.id);
  const tier = MONET.tierOf(st.xp);
  const test = document.createElement("div"); test.className = "shop-testkop"; test.textContent = I18N.t("shop_testkop"); grid.appendChild(test);

  const head = document.createElement("div"); head.className = "season-head";
  const title = document.createElement("h3"); title.className = "shop-monet-h"; title.textContent = I18N.t("season_" + s.id + "_name");
  const sub = document.createElement("p"); sub.className = "tiny"; sub.textContent = I18N.t("season_window", { a: s.start, b: s.end });
  const prog = document.createElement("p"); prog.className = "season-xp";
  prog.textContent = I18N.t("season_xp", { t: tier, n: XPSafe(), xp: st.xp, cap: st.xpToday, max: MONET.XP.dailyCap });
  head.appendChild(title); head.appendChild(sub); head.appendChild(prog);
  if (!st.premium) {
    const buy = document.createElement("button"); buy.type = "button"; buy.className = "wbtn shop-price";
    buy.textContent = I18N.t("season_buy", { n: 49 });
    buy.addEventListener("click", () => monetOpenConfirm(MONET.product(s.productId)));
    head.appendChild(buy);
  } else {
    const tag = document.createElement("p"); tag.className = "tiny"; tag.textContent = I18N.t("season_owned"); head.appendChild(tag);
  }
  const later = document.createElement("p"); later.className = "tiny"; later.textContent = I18N.t("season_later_note"); head.appendChild(later);
  grid.appendChild(head);

  renderQuestBlock(grid);
  renderRoadBlock(grid);

  const track = document.createElement("div"); track.className = "season-track";
  const flab = document.createElement("div"); flab.className = "tiny"; flab.textContent = I18N.t("season_track_free"); track.appendChild(flab);
  for (let t = 1; t <= MONET.XP.tiers; t++) track.appendChild(seasonTierRow(s, st, "free", t, tier));
  const plab = document.createElement("div"); plab.className = "tiny"; plab.textContent = I18N.t("season_track_premium"); track.appendChild(plab);
  for (let t = 1; t <= MONET.XP.tiers; t++) track.appendChild(seasonTierRow(s, st, "premium", t, tier));
  grid.appendChild(track);
}
function XPSafe() { try { return MONET.XP.tiers; } catch (e) { return 20; } }
function rewardLabel(r) {
  if (!r) return "—";
  if (r.type === "coins") return r.amount + " C";
  if (r.type === "feathers") return r.amount + " F · " + I18N.t("currency_f_name");
  if (r.type === "bird") return I18N.t("bird_" + r.id + "_name");
  if (r.type === "cosmetic") return I18N.t("cos_" + r.id + "_name");
  return "";
}
function seasonTierRow(s, st, track, t, reached) {
  const list = track === "premium" ? s.premium : s.free;
  const reward = list[t - 1];
  const claimed = (track === "premium" ? st.claimedPremium : st.claimedFree).indexOf(t) >= 0;
  const locked = reached < t || (track === "premium" && !st.premium);
  const row = document.createElement("div");
  row.className = "season-tier" + (claimed ? " claimed" : "") + (locked ? " locked" : " ready");
  row.dataset.track = track; row.dataset.tier = String(t);
  const n = document.createElement("b"); n.textContent = String(t);
  const lab = document.createElement("span"); lab.textContent = rewardLabel(reward);
  row.appendChild(n); row.appendChild(lab);
  if (!claimed && !locked && reward) {
    const b = document.createElement("button"); b.type = "button"; b.className = "wbtn shop-equip"; b.textContent = I18N.t("season_claim");
    b.addEventListener("click", () => {
      const r = MONET.claimSeasonTier(s.id, track, t);
      SHOP_LAST_NOTE = r.ok ? I18N.t("season_claim_ok") : I18N.t("shop_err_failed");
      try { Econ.refreshFeatherUI(); } catch (e) {}
      renderShop();
    });
    row.appendChild(b);
  } else if (claimed) {
    const ok = document.createElement("small"); ok.textContent = I18N.t("shop_owned"); row.appendChild(ok);
  }
  return row;
}
function renderQuestBlock(grid) {
  const q = MONET.ensureQuests();
  const box = document.createElement("section"); box.className = "quest-box";
  const h = document.createElement("h3"); h.className = "shop-monet-h"; h.textContent = I18N.t("quest_title"); box.appendChild(h);
  const add = (list, label) => {
    const l = document.createElement("div"); l.className = "tiny"; l.textContent = I18N.t(label); box.appendChild(l);
    for (const item of list) {
      const row = document.createElement("div"); row.className = "quest-row" + (item.paid ? " claimed" : "");
      const t = document.createElement("span"); t.textContent = I18N.t(item.titleKey || "quest_fallback") + " · " + item.prog + "/" + item.target;
      const rew = document.createElement("small");
      rew.textContent = (item.coins ? item.coins + " C" : "") + (item.feathers ? (item.coins ? " · " : "") + item.feathers + " F" : "");
      row.appendChild(t); row.appendChild(rew);
      if (!item.paid && item.prog >= item.target) {
        const b = document.createElement("button"); b.type = "button"; b.className = "wbtn shop-equip"; b.textContent = I18N.t("quest_claim");
        b.addEventListener("click", () => {
          const r = MONET.claimQuest(item.id);
          SHOP_LAST_NOTE = r.ok ? I18N.t("quest_claim_ok") : I18N.t("shop_err_failed");
          try { Econ.refreshFeatherUI(); } catch (e) {}
          renderShop();
        });
        row.appendChild(b);
      } else if (item.paid) {
        const ok = document.createElement("small"); ok.textContent = I18N.t("shop_owned"); row.appendChild(ok);
      }
      box.appendChild(row);
    }
  };
  add(q.daily, "quest_daily");
  add(q.weekly, "quest_weekly");
  grid.appendChild(box);
}
function renderRoadBlock(grid) {
  const d = MONET.load();
  const box = document.createElement("section"); box.className = "road-box";
  const h = document.createElement("h3"); h.className = "shop-monet-h"; h.textContent = I18N.t("road_title"); box.appendChild(h);
  const sub = document.createElement("p"); sub.className = "tiny"; sub.textContent = I18N.t("road_progress", { n: d.road.clears }); box.appendChild(sub);
  for (const m of MONET.ROAD) {
    const row = document.createElement("div"); row.className = "quest-row" + (d.road.claimed.indexOf(m.at) >= 0 ? " claimed" : "");
    const t = document.createElement("span"); t.textContent = I18N.t("road_mile", { n: m.at });
    const rew = document.createElement("small"); rew.textContent = (m.coins ? m.coins + " C" : "") + (m.feathers ? " · " + m.feathers + " F" : "");
    row.appendChild(t); row.appendChild(rew);
    const claimed = d.road.claimed.indexOf(m.at) >= 0;
    if (!claimed && d.road.clears >= m.at) {
      const b = document.createElement("button"); b.type = "button"; b.className = "wbtn shop-equip"; b.textContent = I18N.t("quest_claim");
      b.addEventListener("click", () => {
        const r = MONET.claimRoad(m.at);
        SHOP_LAST_NOTE = r.ok ? I18N.t("quest_claim_ok") : I18N.t("shop_err_failed");
        try { Econ.refreshFeatherUI(); } catch (e) {}
        renderShop();
      });
      row.appendChild(b);
    } else if (claimed) {
      const ok = document.createElement("small"); ok.textContent = I18N.t("shop_owned"); row.appendChild(ok);
    }
    box.appendChild(row);
  }
  grid.appendChild(box);
}

function monetOpenConfirm(p) {
  if (!p) return;
  MONET_PENDING = p;
  SHOP_PENDING = null;
  const box = ensureShopMount("shopMonetConfirm", "shop-confirm shop-monet-confirm", "shopConfirm");
  box.hidden = false;
  const items = (p.items && p.items.length) ? p.items.map(monetItemName).filter(Boolean) : (p.group === "season" ? [I18N.t("season_track_premium")] : []);
  box.innerHTML = "";
  const title = document.createElement("div"); title.className = "shop-confirm-title"; title.textContent = I18N.t("shop_kr_confirm_title"); box.appendChild(title);
  const name = document.createElement("b"); name.textContent = monetProductName(p); box.appendChild(name);
  const price = document.createElement("p"); price.textContent = formatKr(p.priceSek); box.appendChild(price);
  const what = document.createElement("p"); what.className = "shop-what-list"; what.textContent = I18N.t("shop_what_you_get") + " " + (items.join(", ") || "—"); box.appendChild(what);
  const test = document.createElement("p"); test.className = "shop-testkop"; test.textContent = I18N.t("shop_testkop_confirm"); box.appendChild(test);
  const parent = document.createElement("p"); parent.className = "tiny shop-parent"; parent.textContent = I18N.t("shop_parent_note"); box.appendChild(parent);
  const actions = document.createElement("div"); actions.className = "shop-confirm-actions";
  const yes = document.createElement("button"); yes.type = "button"; yes.className = "wbtn"; yes.id = "shopMonetConfirmBtn"; yes.textContent = I18N.t("shop_confirm_testbuy");
  const no = document.createElement("button"); no.type = "button"; no.className = "wbtn ghost"; no.textContent = I18N.t("shop_cancel");
  yes.addEventListener("click", async () => {
    const prod = MONET_PENDING; MONET_PENDING = null;
    const r = prod ? await MONET.purchase(prod.id) : { ok: false };
    SHOP_LAST_NOTE = r.ok ? I18N.t("shop_purchase_ok") : I18N.t("shop_err_failed");
    box.hidden = true; box.innerHTML = "";
    if (r.ok) { try { AudioFX.unlock(); applyShopTheme(); Econ.refreshFeatherUI(); } catch (e) {} }
    else try { AudioFX.play(AudioFX.isGlide() ? "clickDeny" : "hit"); } catch (e) {}
    renderShop();
  });
  no.addEventListener("click", () => { MONET_PENDING = null; box.hidden = true; box.innerHTML = ""; AudioFX.click(); renderShop(); });
  actions.appendChild(yes); actions.appendChild(no); box.appendChild(actions);
}

function renderMonetShop() {
  if (typeof renderShopShelfBar === "function") renderShopShelfBar();
  const tabs = $("closetTabs"), shelf = $("shopDailyShelf"), preview = $("shopPreview");
  const confirm = $("shopConfirm"), last = $("shopLastPurchase"), creep = $("creepCollection");
  if (SHOP_SHELF === "coins") {
    if (tabs) tabs.hidden = false;
    if (shelf) shelf.hidden = false;
    const feat = $("shopFeatured"); if (feat) { feat.hidden = true; feat.innerHTML = ""; }
    const mc = $("shopMonetConfirm"); if (mc && !MONET_PENDING) { mc.hidden = true; }
    renderAffordNudge();
    return false; /* let renderShop continue with Coins grid */
  }
  if (tabs) tabs.hidden = true;
  if (shelf) shelf.hidden = true;
  if (preview) preview.hidden = true;
  if (confirm) confirm.hidden = true;
  if (last) last.hidden = true;
  if (creep) creep.hidden = true;
  const afford = $("shopAfford"); if (afford) { afford.hidden = true; afford.innerHTML = ""; }
  renderFeaturedOffer();
  if (SHOP_SHELF === "kronor") renderKronorShelf();
  else renderSeasonTrack();
  if (!MONET_PENDING) { const mc = $("shopMonetConfirm"); if (mc) { mc.hidden = true; mc.innerHTML = ""; } }
  const note = $("birdsNote"); if (note) { note.hidden = !SHOP_LAST_NOTE; note.textContent = SHOP_LAST_NOTE; }
  try { r3dShopDecorate($("birdsOv")); } catch (e) {}
  return true; /* renderShop should skip coin grid */
}
/* Presentation + routing only: every button calls an existing screen/handler; no sim/RNG/economy writes. */
const MenuV2 = (() => {
  const T = {
    sv: { v2_challenges: "Utmaningar", v2_modes: "Spellägen", v2_daily_reward: "Daglig belöning", v2_daily_ready: "Hämta +{n} C", v2_daily_wait: "Kom tillbaka imorgon",
      v2_nav_home: "Hem", v2_nav_collection: "Samling", v2_nav_season: "Seglarpasset", v2_nav_play: "Spela", v2_nav_season_short: "Säsong", v2_lvl: "Nivå {n}", v2_lvl_max: "Nivå {n} · MAX", v2_xp: "XP {xp} / {next}", v2_xp_max: "XP {xp}",
      v2_shop_new: "Butik – något nytt att köpa", v2_player_aria: "Säsongsnivå {n}, {xp} XP. Öppna säsongsspåret.", v2_close: "Stäng", v2_modes_note: "Oändligt, Hardcore och Dagens bana.",
      v2_challenges_dot: "Utmaningar – belöning att hämta", v2_season_dot: "Säsong – belöning att hämta", v2_daily_dot: "Daglig belöning – redo att hämta" },
    en: { v2_challenges: "Challenges", v2_modes: "Game modes", v2_daily_reward: "Daily reward", v2_daily_ready: "Claim +{n} C", v2_daily_wait: "Come back tomorrow",
      v2_nav_home: "Home", v2_nav_collection: "Collection", v2_nav_season: "Sail Pass", v2_nav_play: "Play", v2_nav_season_short: "Season", v2_lvl: "Level {n}", v2_lvl_max: "Level {n} · MAX", v2_xp: "XP {xp} / {next}", v2_xp_max: "XP {xp}",
      v2_shop_new: "Shop – something new to buy", v2_player_aria: "Season level {n}, {xp} XP. Open the season track.", v2_close: "Close", v2_modes_note: "Endless, Hardcore and Daily course.",
      v2_challenges_dot: "Challenges – reward to claim", v2_season_dot: "Season – reward to claim", v2_daily_dot: "Daily reward – ready to claim" }
  };
  try { Object.assign(I18N.STRINGS.sv, T.sv); Object.assign(I18N.STRINGS.en, T.en); } catch (e) {}
  const tr = (k, v) => I18N.t(k, v);
  const NS = 'xmlns="http://www.w3.org/2000/svg"';
  const L = "#0f1740"; // outline ink (navy)
  /* original drawn icons (SVG only) */
  const ICONS = {
    levels: `<svg ${NS} viewBox="0 0 48 48"><defs><linearGradient id="dw2gm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe0ff"/><stop offset="1" stop-color="#3a74d6"/></linearGradient></defs><path d="M3 41 19 14l8 13 4-6 14 20z" fill="url(#dw2gm)" stroke="${L}" stroke-width="2.4" stroke-linejoin="round"/><path d="M19 14l-5 8.6 3.6-1.8 2.2 2.8 2.4-3 2.8 2.4z" fill="#fff" stroke="${L}" stroke-width="1.4" stroke-linejoin="round"/><path d="M31 21l-3.4 5.4 3.2-1.4 2.2 2.2 1.6-2z" fill="#e8f3ff"/><path d="M19 14V4.5" stroke="${L}" stroke-width="2.4" stroke-linecap="round"/><path d="M19.6 5l9 3-9 3.2z" fill="#ff5a3c" stroke="${L}" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
    shop: `<svg ${NS} viewBox="0 0 48 48"><defs><clipPath id="dw2ca"><path d="M7 9h34l4.2 12.4H2.8z"/></clipPath></defs><rect x="7" y="21" width="34" height="22" rx="2.5" fill="#ffe8b8" stroke="${L}" stroke-width="2.4"/><rect x="12" y="27" width="13" height="16" rx="1.6" fill="#7a4a24" stroke="${L}" stroke-width="2"/><rect x="28" y="27" width="9" height="9" rx="1.6" fill="#9fd8ff" stroke="${L}" stroke-width="2"/><g clip-path="url(#dw2ca)"><rect x="0" y="6" width="48" height="18" fill="#fff4df"/><path d="M2 6h7v18H2zM16 6h7v18h-7zM30 6h7v18h-7zM44 6h4v18h-4z" fill="#e8402f"/></g><path d="M7 9h34l4.2 12.4H2.8z" fill="none" stroke="${L}" stroke-width="2.4" stroke-linejoin="round"/><path d="M2.8 21.4c2.3 3.6 5.2 3.6 7.5 0 2.3 3.6 5.2 3.6 7.5 0 2.3 3.6 5.2 3.6 7.5 0 2.3 3.6 5.2 3.6 7.5 0 2.3 3.6 5.2 3.6 7.5 0 1.6 2.4 3 3 4.6 1.4" fill="#e8402f" stroke="${L}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`,
    trophy: `<svg ${NS} viewBox="0 0 48 48"><defs><linearGradient id="dw2gt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0a0"/><stop offset=".55" stop-color="#ffc83c"/><stop offset="1" stop-color="#d98a12"/></linearGradient></defs><path d="M12 8c-6 0-8 3-7 8 1 5 5 8 9 8M36 8c6 0 8 3 7 8-1 5-5 8-9 8" fill="none" stroke="${L}" stroke-width="2.4" stroke-linecap="round"/><path d="M12 5h24v10c0 8-5 13-12 13S12 23 12 15z" fill="url(#dw2gt)" stroke="${L}" stroke-width="2.4" stroke-linejoin="round"/><path d="M17 9v7c0 4 2 7 5 8" fill="none" stroke="#fff8d0" stroke-width="2.4" stroke-linecap="round"/><path d="M24 28v6" stroke="${L}" stroke-width="6" stroke-linecap="round"/><path d="M24 28v6" stroke="#e9a424" stroke-width="2.4" stroke-linecap="round"/><path d="M14 43v-4c0-2 1.6-3.4 3.4-3.4h13.2c1.8 0 3.4 1.4 3.4 3.4v4z" fill="url(#dw2gt)" stroke="${L}" stroke-width="2.4" stroke-linejoin="round"/><path d="m24 10 1.8 3.6 4 .6-2.9 2.8.7 4L24 19l-3.6 2 .7-4-2.9-2.8 4-.6z" fill="#fff" opacity=".85"/></svg>`,
    modes: `<svg ${NS} viewBox="0 0 48 48"><defs><linearGradient id="dw2gi" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6c9ff"/><stop offset=".5" stop-color="#b27bff"/><stop offset="1" stop-color="#7a3fd8"/></linearGradient></defs><path d="M24 24c-3-5.6-6.4-9-10.4-9C9.2 15 6.5 19 6.5 24s2.7 9 7.100 9c4 0 7.400-3.400 10.400-9s6.400-9 10.400-9c4.400 0 7.100 4 7.100 9s-2.700 9-7.100 9c-4 0-7.400-3.400-10.400-9z" fill="none" stroke="${L}" stroke-width="10.500" stroke-linejoin="round" stroke-linecap="round"/><path d="M24 24c-3-5.6-6.4-9-10.4-9C9.2 15 6.5 19 6.5 24s2.7 9 7.100 9c4 0 7.400-3.400 10.400-9s6.400-9 10.400-9c4.400 0 7.100 4 7.100 9s-2.700 9-7.100 9c-4 0-7.400-3.400-10.400-9z" fill="none" stroke="url(#dw2gi)" stroke-width="6.600" stroke-linejoin="round" stroke-linecap="round"/><path d="M10 20c1.600-2.200 3.600-3 6-2.400" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".8"/></svg>`,
    gift: `<svg ${NS} viewBox="0 0 48 48"><defs><linearGradient id="dw2gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a7a"/><stop offset="1" stop-color="#e8402f"/></linearGradient></defs><path d="M24 15c-3-7-11-8-11-3.400C13 15 20 15 24 15zM24 15c3-7 11-8 11-3.400C35 15 28 15 24 15z" fill="#ffd061" stroke="${L}" stroke-width="2.200" stroke-linejoin="round"/><rect x="6" y="15" width="36" height="9" rx="2.400" fill="url(#dw2gg)" stroke="${L}" stroke-width="2.400"/><rect x="9" y="24" width="30" height="19" rx="2.400" fill="url(#dw2gg)" stroke="${L}" stroke-width="2.400"/><rect x="20.500" y="15" width="7" height="28" fill="#ffd061" stroke="${L}" stroke-width="2"/><path d="M12 28v10" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".5"/></svg>`,
    home: `<svg ${NS} viewBox="0 0 24 24"><path d="M3.500 11.500 12 4l8.500 7.500" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 10.500V20h4.200v-5.200h3.600V20H18v-9.500L12 5.200z" fill="currentColor"/></svg>`,
    bird: `<svg ${NS} viewBox="0 0 24 24"><path d="M2.500 14c3-4 7-5.300 11-4.300l4-3.400 1.200.6-1.800 3.800c1.800.7 3.200 1.800 4.600 3.500l-3.600.4c-1 2-3.200 3.300-5.800 3.300C8 17.900 4.800 16.600 2.500 14z" fill="currentColor"/><circle cx="17.200" cy="9.400" r=".9" fill="#14183f"/></svg>`,
    records: `<svg ${NS} viewBox="0 0 24 24"><path d="M7 4h10v6c0 3-2.200 5.200-5 5.200S7 13 7 10z" fill="currentColor"/><path d="M7 6H4.300c0 3 1.200 4.600 3.200 5M17 6h2.700c0 3-1.200 4.600-3.200 5" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/><path d="M12 15.200V18M8.500 20h7M9.500 18h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    crown: `<svg ${NS} viewBox="0 0 24 24"><path d="M3.500 8.500 7.600 12 12 5.500 16.400 12l4.100-3.500-1.700 10H5.200z" fill="currentColor" stroke="currentColor" stroke-width="1.400" stroke-linejoin="round"/><circle cx="3.500" cy="8" r="1.400" fill="currentColor"/><circle cx="12" cy="5" r="1.400" fill="currentColor"/><circle cx="20.500" cy="8" r="1.400" fill="currentColor"/><path d="M6.600 17h10.800" stroke="#14183f" stroke-width="1.200" stroke-linecap="round" opacity=".5"/></svg>`,
    play: `<svg ${NS} viewBox="0 0 24 24"><path d="M6.500 3.800v16.400L20.400 12z" fill="#fff4df" stroke="#fff4df" stroke-width="2.600" stroke-linejoin="round"/></svg>`,
    /* Tornis: blue swift head + coral scarf, round avatar crop */
    avatar: `<svg ${NS} viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#27408f"/><path d="M8 52c10-14 28-18 50-8v20H8z" fill="#3974cf"/><ellipse cx="32" cy="30" rx="15" ry="14" fill="#3974cf" stroke="#172d60" stroke-width="2.600"/><path d="M20 24c3-6 10-8 15-5-5 0-8 2-10 6z" fill="#7fb4ff" opacity=".75"/><path d="M44 29l12 3-11 5z" fill="#f5c65d" stroke="#9b6b32" stroke-width="1.600" stroke-linejoin="round"/><circle cx="37" cy="26" r="4.400" fill="#fff"/><circle cx="38.200" cy="26.400" r="2.200" fill="#14213d"/><path d="M17 41c9 5 21 5 30 0l1.600 6c-10 5-23 5-33 0z" fill="#ff765f" stroke="#a94342" stroke-width="1.800" stroke-linejoin="round"/><path d="M42 44l7 10-8-2z" fill="#ff765f" stroke="#a94342" stroke-width="1.600" stroke-linejoin="round"/></svg>`
  };
  let _sheetOpen = false, _ready = false;
  const el = id => document.getElementById(id);
  function mountIcons() {
    document.querySelectorAll("#menuOv [data-dw2-ico]").forEach(n => { const k = n.getAttribute("data-dw2-ico"); if (ICONS[k] && !n.firstChild) n.innerHTML = ICONS[k]; });
  }
  function syncLabels() {
    document.querySelectorAll("#menuOv [data-dw2-t]").forEach(n => { const v = tr(n.getAttribute("data-dw2-t")); if (n.textContent !== v) n.textContent = v; });
    const x = el("modesClose"); if (x) x.setAttribute("aria-label", tr("v2_close"));
    const nt = el("modesNote"); if (nt) nt.hidden = true;
  }
  /* real season XP (MONET): level = season tier + 1 (tier 0 = first 200 XP), bar = progress inside the tier. */
  function seasonInfo() {
    const r = { n: 1, xp: 0, next: 200, pct: 0, max: false, claim: false };
    try {
      if (!window.MONET) return r;
      const s = MONET.currentSeason(), st = MONET.seasonState(s.id), per = MONET.XP.perTier, tiers = MONET.XP.tiers;
      const tier = MONET.tierOf(st.xp);
      r.xp = st.xp | 0; r.max = tier >= tiers; r.n = Math.min(tiers, tier + 1);
      r.next = Math.min(tiers, tier + 1) * per; r.pct = r.max ? 100 : Math.round(((st.xp - tier * per) / per) * 100);
      for (let t = 1; t <= tier; t++) {
        if (s.free[t - 1] && st.claimedFree.indexOf(t) < 0) { r.claim = true; break; }
        if (st.premium && s.premium[t - 1] && st.claimedPremium.indexOf(t) < 0) { r.claim = true; break; }
      }
    } catch (e) {}
    return r;
  }
  function questClaimable() {
    try {
      if (!window.MONET) return false;
      const q = MONET.ensureQuests();
      return q.daily.concat(q.weekly).some(i => !i.paid && i.prog >= i.target);
    } catch (e) { return false; }
  }
  function shopNew() { try { return !!(window.MONET && MONET.affordableCoinItems().items.length); } catch (e) { return false; } }
  function syncPlayer(si) {
    const a = el("menuLvlText"), b = el("menuLvlBadge"), f = el("menuXpFill"), x = el("menuXpText"), bar = el("menuXpBar"), p = el("menuPlayer");
    if (!a) return;
    const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
    a.textContent = tr(si.max ? "v2_lvl_max" : "v2_lvl", { n: si.n });
    b.textContent = si.n;
    f.style.width = si.pct + "%";
    x.textContent = tr(si.max ? "v2_xp_max" : "v2_xp", { xp: fmt(si.xp), next: fmt(si.next) });
    if (bar) bar.setAttribute("aria-valuenow", String(si.pct));
    if (p) p.setAttribute("aria-label", tr("v2_player_aria", { n: si.n, xp: si.xp }));
  }
  function setDot(id, on, label, host) {
    const d = el(id); if (!d) return; d.hidden = !on;
    const h = el(host); if (h) { if (on) h.setAttribute("data-dw2-note", label); else h.removeAttribute("data-dw2-note"); }
  }
  function syncDaily() {
    const b = el("dailyBtn"), s = el("dailySub"); if (!b || !s) return;
    let can = false, n = 0; try { can = !!Econ.canClaimDaily(); n = Econ.nextDailyReward(); } catch (e) {}
    const txt = can ? tr("v2_daily_ready", { n }) : tr("v2_daily_wait");
    if (s.textContent !== txt) s.textContent = txt;
    b.classList.toggle("ready", can);
    const d = el("dailyDot"); if (d) d.hidden = !can;
    b.setAttribute("aria-label", tr("v2_daily_reward") + ", " + txt);
  }
  function syncPlay() {
    const pb = el("playBtn"); if (!pb) return;
    let sub = "";
    try { const sel = S.selectedLevel, def = Progress.worldDefForLevel(sel), wi = WORLD_INFO[def.id] || {};
      sub = tr("menu_play_sub", { icon: wi.icon || "", name: wi.name || "", n: sel - def.start + 1 }); } catch (e) {}
    const out = '<span class="dw2-play-tri" aria-hidden="true">' + ICONS.play + '</span><span class="dw2-play-txt"><b>' + tr("menu_play") + "</b><small>" + sub + "</small></span>";
    if (pb.innerHTML !== out) pb.innerHTML = out;
  }
  /* menu scenes: distant thunder for the storm scene, only when sound is on and audio is already unlocked (never starts audio by itself) */
  window.DW_MENU_SFX = { thunder() {
    try {
      if (typeof AudioFX === "undefined" || AudioFX.silent() || AudioFX.paused || !AudioFX.ctx || AudioFX.ctx.state !== "running" || AudioFX.volume <= 0) return false;
      if (AudioFX.isGlide() && window.GlideAudio && AudioFX._amb && AudioFX.musicVol > 0) { window.GlideAudio.play(AudioFX.ctx, AudioFX._amb, "wxThunder", AudioFX.ctx.currentTime + 0.01, {}); return true; }
      AudioFX.noise(1500, "lowpass", 150, 0.1); AudioFX.noise(900, "lowpass", 90, 0.07, 0.4); return true;
    } catch (e) { return false; }
  },
  /* chest opening stage (t340u, presentation only): plays an EXISTING cue by name (no new assets); same guards, never unlocks audio */
  cue(name) {
    try {
      if (typeof AudioFX === "undefined" || AUDIO_CUES.indexOf(name) < 0 || AudioFX.silent() || AudioFX.paused || !AudioFX.ctx || AudioFX.ctx.state !== "running" || AudioFX.volume <= 0) return false;
      AudioFX.play(name); return true;
    } catch (e) { return false; }
  } };
  function measure() { // lets the 3D hero + the sound button follow the real layout (presentation only)
    try {
      const card = el("menuCard"), low = card && card.querySelector(".dw2-lower"), hero = el("menuHero"), mo = el("menuOv");
      if (!low || !mo || mo.hidden) return;
      const vh = window.innerHeight || 800, lr = low.getBoundingClientRect(), hr = hero.getBoundingClientRect();
      document.body.style.setProperty("--dw2-lower-h", Math.max(0, Math.round(vh - lr.top)) + "px");
      if (hr.height > 40) window.DW_MENU_HERO_Y = Math.max(0.25, Math.min(0.62, (hr.top + Math.max(hr.height * 0.44, vh * 0.05 + 6)) / vh)); // bird centre: upper-middle of the free window, perch below
    } catch (e) {}
  }
  function refresh() {
    if (!_ready) init();
    mountIcons(); syncLabels(); syncPlay();
    const si = seasonInfo(); syncPlayer(si);
    const sb = el("shopBadge"), sn = shopNew(); if (sb) sb.hidden = !sn; el("birdsBtn").setAttribute("aria-label", tr("menu_shop") + (sn ? " – " + tr("v2_shop_new") : ""));
    const qc = questClaimable(); const cd = el("challengesDot"); if (cd) cd.hidden = !qc; el("challengesBtn").setAttribute("aria-label", tr("v2_challenges") + (qc ? " – " + tr("v2_challenges_dot") : ""));
    const sd = el("seasonDot"); if (sd) sd.hidden = !si.claim; el("navSeason").setAttribute("aria-label", tr("v2_nav_season") + (si.claim ? " – " + tr("v2_season_dot") : ""));
    syncDaily();
    try { requestAnimationFrame(measure); } catch (e) { measure(); }
  }
  /* routing: every control opens an existing screen */
  function toShop(shelf, tab, scrollSel) {
    AudioFX.click(); closeSheet(true);
    if (shelf) { try { SHOP_SHELF = shelf; } catch (e) {} }
    if (tab) { try { SHOP_TAB = tab; } catch (e) {} }
    openBirds("menu");
    if (scrollSel) { const go = () => { const n = document.querySelector(scrollSel); if (n) try { n.scrollIntoView({ block: "start" }); } catch (e) {} };
      try { requestAnimationFrame(() => { go(); setTimeout(go, 60); }); } catch (e) { go(); } }
  }
  function openSheet() {
    const sh = el("modesSheet"); if (!sh) return; _sheetOpen = true; sh.hidden = false; el("modesBtn").setAttribute("aria-expanded", "true");
    try { AudioFX.click(); } catch (e) {}
    const first = sh.querySelector("#endlessBtn"); if (first) try { first.focus({ preventScroll: true }); } catch (e) {}
  }
  function closeSheet(silent) {
    const sh = el("modesSheet"); if (!sh || sh.hidden) { _sheetOpen = false; return; }
    sh.hidden = true; _sheetOpen = false; const mb = el("modesBtn"); if (mb) { mb.setAttribute("aria-expanded", "false"); if (!silent) try { mb.focus({ preventScroll: true }); } catch (e) {} }
  }
  function init() {
    if (_ready) return; _ready = true;
    const on = (id, fn) => { const n = el(id); if (n) n.addEventListener("click", fn); };
    on("menuPlayer", () => toShop("season", null, ".season-head"));
    on("menuFeatherChip", () => toShop("coins", "birds"));
    on("menuPrestigeChip", () => toShop("coins", "archive"));
    on("challengesBtn", () => toShop("season", null, ".quest-box"));
    on("navSeason", () => toShop("season", null, ".season-track"));
    on("navCollection", () => toShop("coins", "collection"));
    on("navHome", () => { try { AudioFX.click(); } catch (e) {} closeSheet(true); });
    on("modesBtn", () => { if (_sheetOpen) closeSheet(); else openSheet(); });
    on("modesClose", () => { try { AudioFX.click(); } catch (e) {} closeSheet(); });
    on("modesBackdrop", () => closeSheet());
    // birdsBtn keeps its existing handler (50-input-fx: openBirds("menu")); make it land on the coin shelf
    const bb = el("birdsBtn"); if (bb) bb.addEventListener("click", () => { try { SHOP_SHELF = "coins"; if (SHOP_TAB === "collection" || SHOP_TAB === "archive") SHOP_TAB = "birds"; } catch (e) {} }, true);
    const sh = el("modesSheet");
    if (sh) {
      // choosing a mode (existing handler runs first) closes the sheet; Esc closes; Tab stays inside
      sh.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest(".dw2-modelist button"); if (b) setTimeout(() => closeSheet(true), 0); });
      sh.addEventListener("keydown", ev => {
        if (ev.key === "Escape") { ev.stopPropagation(); closeSheet(); return; }
        if (ev.key !== "Tab") return;
        const f = Array.from(sh.querySelectorAll("button:not([disabled])")).filter(n => n.offsetParent !== null); if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      });
    }
    window.addEventListener("resize", () => { try { measure(); } catch (e) {} });
    try { window.addEventListener("orientationchange", () => setTimeout(measure, 250)); } catch (e) {}
    try { if (window.ResizeObserver) { const low = document.querySelector("#menuCard .dw2-lower"); if (low) new ResizeObserver(() => measure()).observe(low); } } catch (e) {}
  }
  return { refresh, syncDaily, closeSheet, measure, seasonInfo, ICONS, get sheetOpen() { return _sheetOpen; } };
})();
try { MenuV2.refresh(); } catch (e) {}
/* ============================================================
   Ljudtest (sound test) — STAGING/DEV ONLY panel to audition every glide-v1 music theme and SFX
   on a phone. Shown from Settings when the build channel is "staging"/"dev" (or ?soundtest=1).
   Temporarily switches to the glide-v1 pack while open and restores the previous pack on close
   (never saved). Boss cues/theme are labelled as previews: no boss gameplay exists yet.
   ============================================================ */
const SoundTest = {
  _ov: null, _prevPack: null, _playing: null,
  available() {
    if (!window.GlideAudio) return false;
    let q = false; try { q = new URLSearchParams(location.search).get("soundtest") === "1"; } catch (e) {}
    const ch = window.GAME_BUILD && GAME_BUILD.channel;
    return q || ch === "staging" || ch === "dev";
  },
  _build() {
    const G = window.GlideAudio, t = (k) => I18N.t(k);
    const ov = document.createElement("div"); ov.className = "overlay"; ov.id = "soundTestOv"; ov.hidden = true;
    const card = document.createElement("div"); card.className = "card wide"; card.style.maxHeight = "92vh"; card.style.overflowY = "auto";
    const h = document.createElement("h1"); h.style.fontSize = "24px"; h.textContent = t("soundtest_title"); card.appendChild(h);
    const p = document.createElement("p"); p.className = "desc"; p.style.fontSize = "13px"; p.textContent = t("soundtest_note"); card.appendChild(p);
    const muted = document.createElement("div"); muted.className = "tiny"; muted.id = "stMuted"; muted.style.color = "#c0392b"; card.appendChild(muted);
    const sec = (k) => { const d = document.createElement("div"); d.className = "neon"; d.style.marginTop = "10px"; d.textContent = t(k); card.appendChild(d); };
    const lang = (window.I18N && I18N.lang) || "sv";
    sec("soundtest_music");
    const grid = document.createElement("div"); grid.className = "btnrow"; grid.style.flexWrap = "wrap"; card.appendChild(grid);
    for (const id of G.THEME_ORDER) {
      const th = G.THEMES[id], b = document.createElement("button");
      b.className = "btn secondary"; b.dataset.theme = id; b.style.margin = "3px"; b.style.fontSize = "13px";
      b.textContent = "▶ " + (lang === "en" ? th.en : th.sv) + " · " + th.bpm + " bpm";
      b.title = th.mood + (th.preview ? " — " + t("soundtest_preview") : "");
      b.onclick = () => this.playTheme(id);
      grid.appendChild(b);
    }
    const stop = document.createElement("button"); stop.className = "btn secondary"; stop.id = "stStop"; stop.style.marginTop = "6px";
    stop.textContent = t("soundtest_stop"); stop.onclick = () => this.playTheme(null); card.appendChild(stop);
    const il = document.createElement("div"); il.className = "tiny"; il.style.marginTop = "6px"; il.textContent = t("soundtest_intensity"); card.appendChild(il);
    const sl = document.createElement("input"); sl.type = "range"; sl.min = "0"; sl.max = "100"; sl.value = "60"; sl.id = "stIntensity";
    sl.style.width = "100%"; sl.setAttribute("aria-label", t("soundtest_intensity"));
    sl.oninput = () => AudioFX.setIntensity(Number(sl.value) / 100); card.appendChild(sl);
    const now = document.createElement("div"); now.className = "tiny"; now.id = "stNow"; now.style.marginTop = "4px"; card.appendChild(now);
    sec("soundtest_sfx");
    const sg = document.createElement("div"); sg.className = "btnrow"; sg.style.flexWrap = "wrap"; card.appendChild(sg);
    for (const name of Object.keys(G.CUES)) {
      const info = G.CUE_INFO[name] || { sv: name }, b = document.createElement("button");
      b.className = "btn secondary"; b.dataset.cue = name; b.style.margin = "3px"; b.style.fontSize = "12px";
      b.textContent = "🔊 " + (info.sv || name) + (info.cat === "boss" ? "" : "");
      b.onclick = () => { this._sync(); AudioFX.previewCue(name, { n: name === "countdown" ? 3 - (this._cd = ((this._cd || 0) + 1) % 4) : (this._sn = ((this._sn || 0) + 1) % 7) }); };
      sg.appendChild(b);
    }
    const back = document.createElement("button"); back.className = "btn secondary"; back.style.marginTop = "12px";
    back.textContent = t("settings_back"); back.onclick = () => { AudioFX.click(); this.close(); };
    card.appendChild(back);
    ov.appendChild(card); document.body.appendChild(ov);
    this._ov = ov;
  },
  _sync() {
    const m = document.getElementById("stMuted"); if (m) m.textContent = AudioFX.muted ? I18N.t("soundtest_muted") : "";
    const n = document.getElementById("stNow");
    if (n) { const id = this._playing, th = id && window.GlideAudio.THEMES[id];
      n.textContent = th ? "♪ " + th.sv + " — " + th.mood + " · " + Math.round(window.GlideAudio.themeLen(id)) + " s loop" + (th.preview ? " · " + I18N.t("soundtest_preview") : "") : ""; }
  },
  playTheme(id) { this._playing = id; AudioFX.previewTheme(id || "__none__"); if (!id) AudioFX.setTheme(null); this._sync(); },
  open() {
    if (!this.available()) return;
    if (!this._ov) this._build();
    this._prevPack = AudioFX.packId;
    if (!AudioFX.isGlide()) AudioFX.setPack("glide-v1"); // session only, never saved
    hideAll(); this._ov.hidden = false; this._sync();
  },
  close() {
    AudioFX._mx.preview = null; AudioFX.setTheme(null); this._playing = null;
    if (this._prevPack && this._prevPack !== AudioFX.packId) AudioFX.setPack(this._prevPack);
    if (this._ov) this._ov.hidden = true;
    openSettings();
  }
};
/* PRESENTATION ONLY: no prices, rewards or economy rules change here; every action calls the existing shop/menu handlers. ?ui=classic turns the layer off. */
const DWP_ON = (() => { try { return !/[?&]ui=classic\b/.test(location.search); } catch (e) { return true; } })();
const DWP_FLAGS = { pets: (() => { try { return /[?&]pets=1\b/.test(location.search); } catch (e) { return false; } })() }; // Husdjur rail slot: parallel stream
let DWP_WEEKLY_ROW = null, DWP_REC = true, DWP_HERO_I = 0, DWP_HERO_TIMER = 0, DWP_CLOCK_TIMER = 0;
const DWP_CATS = ["birds", "scarf", "hat", "trail", "effect", "theme"];
const DWP_ICO = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12l7.5 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5L2.6 9.4l6.5-.8z" fill="url(#dwpG)" stroke="#7a4a08" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  gift: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="9" width="17" height="11.5" rx="2" fill="#e8483f" stroke="#5a1410" stroke-width="1.2"/><rect x="2.5" y="6.5" width="19" height="4.5" rx="1.6" fill="#ff6a5c" stroke="#5a1410" stroke-width="1.2"/><path d="M12 6.5v14" stroke="url(#dwpG)" stroke-width="3"/><path d="M12 6.5C9 2 5.5 4 7.5 6.5M12 6.5c3-4.5 6.5-2.5 4.5 0" fill="none" stroke="url(#dwpG)" stroke-width="2"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v2.2a2.3 2.3 0 0 0 0 4.6v2.2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-2.2a2.3 2.3 0 0 0 0-4.6z" fill="url(#dwpG)" stroke="#7a4a08" stroke-width="1.2"/><path d="M9 6v12" stroke="#7a4a08" stroke-width="1.2" stroke-dasharray="1.6 1.6"/><path d="M14.2 9.4l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="#e8483f"/></svg>',
  coins: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="13" r="6.5" fill="url(#dwpG)" stroke="#7a4a08" stroke-width="1.2"/><circle cx="15.5" cy="10" r="6.5" fill="url(#dwpG)" stroke="#7a4a08" stroke-width="1.2"/><path d="M15.5 6.8v6.4M13 10h5" stroke="#9a5f0c" stroke-width="1.6" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6" fill="url(#dwpG)"/><g stroke="#ffc83c" stroke-width="2.2" stroke-linecap="round"><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></g></svg>',
  fire: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.5c-4.3 0-7-2.9-7-6.6 0-3.4 2.4-5.4 3.6-8.1.5 1.9 1.4 3 2.6 3.6C11 7 12.5 4.3 15.6 2.5c-.6 3 .8 4.6 2 6.3 1 1.5 1.4 3 1.4 4.6 0 4.7-3 8.1-7 8.1z" fill="#ff8a1f" stroke="#7a2a08" stroke-width="1.2"/><path d="M12 21c-2 0-3.3-1.4-3.3-3.2 0-2 1.6-3 2.4-4.6.9 1.6 1.4 1.9 2.4 2.4.8.8 1.3 1.4 1.3 2.4 0 1.8-1.2 3-2.8 3z" fill="#ffd45e"/></svg>',
  paw: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="15.5" rx="5" ry="4.2" fill="url(#dwpG)"/><circle cx="6.2" cy="9.5" r="2.2" fill="url(#dwpG)"/><circle cx="10" cy="6.2" r="2.2" fill="url(#dwpG)"/><circle cx="14.2" cy="6.2" r="2.2" fill="url(#dwpG)"/><circle cx="18" cy="9.5" r="2.2" fill="url(#dwpG)"/></svg>'
};
function dwpDefs() { // one shared gold gradient for the inline icons (keeps every icon tiny)
  if (document.getElementById("dwpDefs")) return;
  const d = document.createElement("div"); d.id = "dwpDefs"; d.setAttribute("aria-hidden", "true");
  d.innerHTML = '<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="dwpG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffc83c"/><stop offset="1" stop-color="#e08a12"/></linearGradient></defs></svg>';
  document.body.appendChild(d);
}
function dwpReduced() { try { return typeof reducedMotion === "function" && reducedMotion(); } catch (e) { return false; } }
function dwpLowTier() { try { return !!(window.R3D && R3D.tier === "low") || document.body.classList.contains("r3d-low"); } catch (e) { return false; } }
function dwpEl(tag, cls, html) { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
function dwpBtn(cls, html, label, fn) { const b = dwpEl("button", cls, html); b.type = "button"; if (label) b.setAttribute("aria-label", label); if (fn) b.addEventListener("click", fn); return b; }
const dwpEsc = x => String(x).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const dwpFmt = n => String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");

/* ---------- shared components (window.DWP_UI) – reused by later screens (Profil, Uppdrag …) ---------- */
const DWP_UI = {
  ICO: DWP_ICO,
  /** gold-framed navy glass panel */
  panel(cls) { return dwpEl("div", "dwp-panel" + (cls ? " " + cls : "")); },
  /** primary (orange-gold) / secondary (navy, gold rim) / gold price button */
  button(kind, html, label, fn) { return dwpBtn("dwp-btn dwp-btn-" + (kind || "primary"), html, label, fn); },
  /** currency chip: icon + amount + (+) badge; whole chip is one ≥44 px button */
  chip(cur, amount, label, fn) { const c = cur === "F" ? "F" : "C"; return dwpBtn("dwp-chip dwp-chip-" + c, dwIcon(c === "F" ? "feather" : "coin", "dwp-chip-ico") + '<b class="dwp-chip-amt">' + dwpFmt(amount) + " " + c + '</b><span class="dwp-chip-plus" aria-hidden="true">' + DWP_ICO.plus + "</span>", label, fn); },
  /** gold price pill (presentation of an existing price) */
  pricePill(n, cur) { return '<span class="dwp-price">' + dwIcon(cur === "F" ? "feather" : "coin", "dwp-price-ico") + "<b>" + dwpFmt(n) + " " + (cur === "F" ? "F" : "C") + "</b></span>"; },
  /** item card: art (3D preview markup) + name + type + price/state */
  card(o) { const b = dwpBtn("dwp-card" + (o.cls ? " " + o.cls : ""), '<span class="dwp-card-art">' + (o.art || "") + '</span><b class="dwp-card-name">' + dwpEsc(o.name || "") + "</b>" + (o.type ? '<small class="dwp-card-type">' + dwpEsc(o.type) + "</small>" : "") + (o.foot || ""), o.label || o.name, o.onClick); return b; },
  /** section title row (icon + heading + optional right-hand pill) */
  section(icon, title, pill) { const h = dwpEl("div", "dwp-sec", (icon ? '<span class="dwp-sec-ico">' + icon + "</span>" : "") + "<h3>" + dwpEsc(title) + "</h3>"); if (pill) h.appendChild(pill); return h; },
  /** horizontal tab strip – items [{id,label,icon,on,dot}] */
  tabs(items, onPick, cls) { const w = dwpEl("div", "dwp-tabs" + (cls ? " " + cls : "")); w.setAttribute("role", "tablist"); for (const it of items) { const b = dwpBtn("dwp-tab" + (it.on ? " on" : ""), (it.icon ? '<span class="dwp-tab-ico">' + it.icon + "</span>" : "") + "<span>" + dwpEsc(it.label) + "</span>" + (it.dot ? '<i class="dwp-dot" aria-hidden="true"></i>' : ""), null, () => onPick(it.id)); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", it.on ? "true" : "false"); b.dataset.tab = it.id; w.appendChild(b); } return w; },
  /** screen header: back button + icon + title + subtitle */
  header(o) { const h = dwpEl("div", "dwp-head"); if (o.onBack) h.appendChild(dwpBtn("dwp-round dwp-back", DWP_ICO.back, I18N.t("dwp_back"), o.onBack)); h.appendChild(dwpEl("div", "dwp-head-t", (o.icon ? '<span class="dwp-head-ico">' + o.icon + "</span>" : "") + "<h2>" + dwpEsc(o.title || "") + "</h2>")); if (o.sub) h.appendChild(dwpEl("p", "dwp-head-sub", dwpEsc(o.sub))); return h; },
  nav: null, // set below (dwpNav)
  reduced: dwpReduced, lowTier: dwpLowTier
};
try { window.DWP_UI = DWP_UI; } catch (e) {}

/* ---------- bottom nav (shop / collection / Seglarpasset) ---------- */
function dwpNavActive() {
  try { if (SHOP_SHELF === "season") return "season"; if (SHOP_SHELF === "coins" && SHOP_TAB === "collection") return "collection"; } catch (e) {}
  return "shop";
}
function dwpNavGo(where) {
  try { AudioFX.click(); } catch (e) {}
  if (where === "home") { backBirds(); return; }
  if (where === "play") { backBirds(); setTimeout(() => { const p = $("playBtn"); if (p) p.click(); }, 30); return; }
  if (where === "shop") { SHOP_SHELF = "coins"; if (SHOP_TAB === "collection" || SHOP_TAB === "archive") SHOP_TAB = "birds"; DWP_REC = true; }
  if (where === "collection") { SHOP_SHELF = "coins"; SHOP_TAB = "collection"; DWP_REC = false; }
  if (where === "season") { SHOP_SHELF = "season"; }
  SHOP_PENDING = null; try { MONET_PENDING = null; } catch (e) {}
  renderShop(); const m = document.querySelector("#birdsOv .dwp-main"); if (m) m.scrollTop = 0;
}
function dwpNav() {
  const ico = k => { try { return (typeof MenuV2 !== "undefined" && MenuV2.ICONS && MenuV2.ICONS[k]) || ""; } catch (e) { return ""; } };
  const nav = dwpEl("nav", "dwp-nav"); nav.id = "dwpNav"; nav.setAttribute("aria-label", "Huvudmeny");
  const items = [["home", "home", "v2_nav_home"], ["shop", "shop", "menu_shop"], ["play", "play", "v2_nav_play"], ["collection", "bird", "v2_nav_collection"], ["season", "crown", "v2_nav_season"]];
  for (const [id, ic, key] of items) {
    const b = dwpBtn("dwp-nav-i" + (id === "play" ? " dwp-nav-play" : ""), '<span class="dwp-nico">' + ico(ic) + "</span>" + (id === "season" ? '<span><b class="dwp-l-long">' + dwpEsc(I18N.t(key)) + '</b><b class="dwp-l-short">' + dwpEsc(I18N.t("v2_nav_season_short")) + "</b></span>" : "<span>" + dwpEsc(I18N.t(key)) + "</span>") + (id === "season" ? '<i class="dwp-dot" hidden aria-hidden="true"></i>' : ""), null, () => dwpNavGo(id));
    b.dataset.nav = id; b.id = "dwpNav-" + id; nav.appendChild(b);
  }
  return nav;
}
DWP_UI.nav = dwpNav;

/* ---------- shop chrome (built once, then refreshed after every renderShop) ---------- */
/* shop top bar brand: full wordmark when it fits (>=380 px), otherwise a deliberate compact gold-rimmed Tornis medallion (CSS switches at 380 px) */
function dwpBrand() {
  const b = dwpEl("span", "dwp-brand");
  b.setAttribute("aria-hidden", "true");
  b.innerHTML = '<picture class="dwp-brand-full"><source srcset="assets/dipwing-logo.webp" type="image/webp"><img src="assets/dipwing-logo.png" width="1024" height="399" alt="" decoding="async"></picture><span class="dwp-brand-mini">' + (DWP_ICO.birds || "") + "</span>";
  return b;
}
function dwpShopChrome() {
  const ov = $("birdsOv"), card = ov && ov.querySelector(".card"); if (!card) return null;
  if (card.dataset.dwp) return card;
  card.dataset.dwp = "1"; card.classList.add("dwp-shop"); ov.classList.add("dwp-ov");
  const top = dwpEl("div", "dwp-top");
  const back = $("birdsBackBtn"); if (back) { back.className = "dwp-round dwp-back"; back.innerHTML = DWP_ICO.back; top.appendChild(back); }
  top.appendChild(dwpBrand());
  const chips = dwpEl("div", "dwp-chips"); chips.id = "dwpChips"; top.appendChild(chips);
  top.appendChild(dwpBtn("dwp-round dwp-gear", dwIcon("settings"), I18N.t("dwp_settings"), () => { backBirds(); setTimeout(() => { const s = $("settingsBtn"); if (s) s.click(); }, 30); }));
  top.lastChild.id = "dwpGear";
  card.insertBefore(top, card.firstChild);
  const body = dwpEl("div", "dwp-body"), rail = dwpEl("div", "dwp-rail"), main = dwpEl("div", "dwp-main");
  rail.id = "dwpRail"; main.id = "dwpMain";
  const rec = dwpBtn("ctab-rec dwp-rail-i", '<span class="dwp-rail-ico">' + DWP_ICO.star + "</span><span>" + dwpEsc(I18N.t("dwp_rec")) + "</span>", null, () => { try { AudioFX.click(); } catch (e) {} DWP_REC = true; SHOP_PENDING = null; renderShop(); main.scrollTop = 0; });
  rec.id = "dwpRecBtn"; rail.appendChild(rec);
  const tabs = $("closetTabs"); if (tabs) { rail.appendChild(tabs); tabs.addEventListener("click", () => { DWP_REC = false; }, true); }
  const pets = dwpBtn("dwp-rail-i", '<span class="dwp-rail-ico">' + DWP_ICO.paw + "</span><span>" + dwpEsc(I18N.t("dwp_pets")) + "</span>", null, null); pets.id = "dwpPetsBtn"; pets.hidden = !DWP_FLAGS.pets; rail.appendChild(pets);
  const recView = dwpEl("div", "dwp-rec"); recView.id = "dwpRec";
  main.appendChild(recView);
  for (const id of ["shopAfford", "shopFeatured", "shopPreview", "shopConfirm", "shopMonetConfirm", "shopLastPurchase", "creepCollection", "birdsGrid", "birdsNote"]) { const n = $(id); if (n) main.appendChild(n); }
  body.appendChild(rail); body.appendChild(main);
  card.appendChild(body);
  const shelf = $("shopDailyShelf"); if (shelf) shelf.addEventListener("click", () => { DWP_REC = false; }, true);
  card.appendChild(dwpNav());
  return card;
}
function dwpSyncMounts() { // monet mounts are created lazily – keep them inside the scrolling column, in reading order
  const main = $("dwpMain"); if (!main) return;
  const order = ["dwpRec", "shopAfford", "shopFeatured", "shopPreview", "shopConfirm", "shopMonetConfirm", "shopLastPurchase", "creepCollection", "birdsGrid", "birdsNote"];
  let prev = null;
  for (const id of order) { const n = $(id); if (!n) continue; if (n.parentNode !== main || (prev ? prev.nextSibling !== n : main.firstChild !== n)) main.insertBefore(n, prev ? prev.nextSibling : main.firstChild); prev = n; }
}
function dwpShelfIcons() {
  const bar = $("shopShelfModes"); if (!bar) return;
  const ic = { coins: DWP_ICO.coins, kronor: DWP_ICO.gift, season: DWP_ICO.ticket };
  let claim = false; try { claim = !!(typeof MenuV2 !== "undefined" && MenuV2.seasonInfo().claim); } catch (e) {}
  bar.querySelectorAll(".shop-mode").forEach(b => {
    const id = b.dataset.shelf; if (b.querySelector(".dwp-tab-ico")) return;
    const lab = b.textContent; b.textContent = "";
    b.appendChild(dwpEl("span", "dwp-tab-ico", ic[id] || "")); b.appendChild(dwpEl("span", "dwp-tab-l", dwpEsc(lab)));
    if (id === "season" && claim) b.appendChild(dwpEl("i", "dwp-dot"));
  });
}
function dwpTypeWord(row) { return I18N.t("dwp_type_" + (row.slot === "bird" ? "bird" : row.slot)); }
/* ---------- Veckans val (weekly slot) ----------
   DATA-DRIVEN. DWP_WEEKLY_OFFERS is EMPTY on purpose: the slot only exists when a real entry is listed here (or pushed to window.DW_WEEKLY_OFFERS by a later release).
   Entry: { slot: "bird"|"scarf"|"hat"|"trail"|"effect"|"theme", id: "<item id>", from: "YYYY-MM-DD", to: "YYYY-MM-DD" }  (UTC days, `to` exclusive).
   The slot only FEATURES an existing item at its ordinary price: no discount, no price override, no countdown (the item stays buyable afterwards, so a timer would be fake urgency).
   Hidden when: no entry is active today, the item does not exist, is already owned, or is earn-only/locked. */
const DWP_WEEKLY_OFFERS = [];
function dwpWeeklyRow(rows) {
  let list = DWP_WEEKLY_OFFERS; try { if (Array.isArray(window.DW_WEEKLY_OFFERS)) list = list.concat(window.DW_WEEKLY_OFFERS); } catch (e) {}
  if (!list.length) return null;
  const day = new Date().toISOString().slice(0, 10);
  for (const o of list) {
    if (!o || !o.id || !o.slot || (o.from && day < o.from) || (o.to && day >= o.to)) continue;
    const r = rows.find(x => x.slot === o.slot && x.def.id === o.id);
    if (!r || r.def.secret || r.def.prestige || r.def.unlockCondition || !(Number(r.def.cost) > 0) || shopOwned(r) || shopIsMonetDef(r.def)) continue;
    return r;
  }
  return null;
}
function dwpHeroRows(rows, shelf) {
  const day = new Date().toISOString().slice(0, 10), onShelf = new Set(shelf.map(r => r.slot + ":" + r.def.id));
  const pick = [];
  for (const cat of ["birds", "scarf", "trail", "hat", "effect"]) {
    const pool = rows.filter(r => r.category === cat && r.currency === "C" && !r.def.prestige && !r.def.secret && !r.def.unlockCondition && Number(r.def.cost) > 0 && !onShelf.has(r.slot + ":" + r.def.id) && !shopIsMonetDef(r.def));
    if (!pool.length) continue;
    const fresh = pool.filter(r => !shopOwned(r)), src = fresh.length ? fresh : pool;
    src.sort((a, b) => shopHash(day + "|hero|" + a.def.id) - shopHash(day + "|hero|" + b.def.id));
    pick.push(src[0]);
    if (pick.length >= 4) break;
  }
  const wk = dwpWeeklyRow(rows); DWP_WEEKLY_ROW = wk;
  if (wk) { const rest = pick.filter(r => !(r.slot === wk.slot && r.def.id === wk.def.id)); return [wk].concat(rest.slice(0, 3)); }
  return pick;
}
function dwpOpenRow(row) { try { AudioFX.click(); } catch (e) {} DWP_REC = false; SHOP_TAB = row.slot === "bird" ? "birds" : row.slot; SHOP_PENDING = null; shopSetPreview(row); renderShop(); const m = $("dwpMain"); if (m) m.scrollTop = 0; }
function dwpStateFoot(row, price) {
  if (shopOwned(row)) return '<span class="dwp-price is-owned">' + dwIcon("check", "dwp-price-ico") + "<b>" + dwpEsc(I18N.t(shopEquipped(row) ? "shop_equipped" : "shop_owned")) + "</b></span>";
  return DWP_UI.pricePill(price, SHOP_CURRENCY(row.currency));
}
function dwpClockText() { const now = Date.now(), next = Math.floor(now / 86400000 + 1) * 86400000, m = Math.max(0, Math.ceil((next - now) / 60000)); return I18N.t((window.innerWidth || 400) < 360 ? "dwp_new_in_short" : "dwp_new_in", { h: Math.floor(m / 60), m: m % 60 }); }
function dwpRenderRec(rows, shelf) {
  const box = $("dwpRec"); if (!box) return;
  const show = SHOP_SHELF === "coins" && DWP_REC && SHOP_TAB !== "collection";
  box.hidden = !show; $("birdsOv").classList.toggle("dwp-rec-on", show);
  const shelfEl = $("shopDailyShelf");
  if (!show) { if (shelfEl) shelfEl.hidden = true; return; }
  box.innerHTML = "";
  // hero carousel (daily picks across categories, existing prices)
  const hero = dwpHeroRows(rows, shelf), wrap = dwpEl("div", "dwp-hero-wrap");
  if (hero.length) {
    DWP_HERO_I = DWP_HERO_I % hero.length;
    const track = dwpEl("div", "dwp-hero-track");
    hero.forEach((row, i) => {
      const b = dwpBtn("dwp-hero" + (row === DWP_WEEKLY_ROW ? " weekly" : "") + (i === DWP_HERO_I ? " on" : ""), '<span class="dwp-hero-art">' + shopPreviewMarkup(row, 132) + '</span><span class="dwp-hero-meta"><i class="dwp-badge' + (row === DWP_WEEKLY_ROW ? " is-weekly" : "") + '">' + dwpEsc(I18N.t(row === DWP_WEEKLY_ROW ? "dwp_weekly" : "dwp_pick")) + '</i><b class="dwp-hero-name">' + dwpEsc(shopName(row)) + '</b><small>' + dwpEsc(dwpTypeWord(row) + " · " + I18N.t("shop_rarity_" + shopRarity(row))) + "</small>" + dwpStateFoot(row, shopCurrentPrice(row, shelf)) + "</span>", shopName(row), () => dwpOpenRow(row));
      b.dataset.shopId = row.def.id; track.appendChild(b);
    });
    wrap.appendChild(track);
    const dots = dwpEl("div", "dwp-dots"); dots.setAttribute("aria-hidden", "true");
    hero.forEach((_, i) => dots.appendChild(dwpEl("i", i === DWP_HERO_I ? "on" : ""))); wrap.appendChild(dots);
    let x0 = null; track.addEventListener("pointerdown", e => { x0 = e.clientX; }, { passive: true });
    track.addEventListener("pointerup", e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 36) { dwpHeroStep(dx < 0 ? 1 : -1); } }, { passive: true });
  }
  box.appendChild(wrap);
  // Dagens fynd (the existing daily shelf element, same items/prices) + honest timer to the UTC day switch
  const pill = dwpEl("span", "dwp-timer", DWP_ICO.clock + '<span id="dwpClock">' + dwpEsc(dwpClockText()) + "</span>");
  box.appendChild(DWP_UI.section(DWP_ICO.sun, I18N.t("shop_daily_shelf"), pill));
  if (shelfEl) { shelfEl.hidden = false; box.appendChild(shelfEl); const lbl = shelfEl.querySelector(":scope > .tiny"); if (lbl) lbl.hidden = true;
    shelfEl.querySelectorAll(".shop-shelf-item").forEach(b => { const row = shelf.find(r => r.def.id === b.dataset.shopId && r.slot === b.dataset.shopSlot); if (!row || b.querySelector(".dwp-price, .dwp-shelf-type")) return; const sm = b.querySelector("small"); const t = dwpEl("small", "dwp-shelf-type", dwpEsc(dwpTypeWord(row))); b.insertBefore(t, sm); if (sm && !shopOwned(row)) sm.classList.add("dwp-shelf-price"); }); }
  // Populära kategorier
  box.appendChild(DWP_UI.section(DWP_ICO.fire, I18N.t("dwp_popular")));
  const cats = dwpEl("div", "dwp-cats");
  for (const cat of ["birds", "scarf", "hat", "effect", "theme"]) {
    const r = rows.find(x => x.category === cat && !x.def.secret && x.currency === "C" && !shopIsMonetDef(x.def)); if (!r) continue;
    const b = DWP_UI.card({ cls: "dwp-cat", art: shopPreviewMarkup(r, 56), name: I18N.t("shop_tab_" + cat), onClick: () => { try { AudioFX.click(); } catch (e) {} DWP_REC = false; SHOP_TAB = cat; SHOP_PENDING = null; renderShop(); const m = $("dwpMain"); if (m) m.scrollTop = 0; } });
    b.dataset.tab = cat; cats.appendChild(b);
  }
  box.appendChild(cats);
  dwpHeroAuto(hero.length);
}
function dwpHeroStep(d) {
  const t = document.querySelectorAll("#dwpRec .dwp-hero"), dots = document.querySelectorAll("#dwpRec .dwp-dots i"); if (!t.length) return;
  DWP_HERO_I = (DWP_HERO_I + d + t.length) % t.length;
  t.forEach((n, i) => n.classList.toggle("on", i === DWP_HERO_I)); dots.forEach((n, i) => n.classList.toggle("on", i === DWP_HERO_I));
}
function dwpHeroAuto(n) {
  if (DWP_HERO_TIMER) { clearInterval(DWP_HERO_TIMER); DWP_HERO_TIMER = 0; }
  if (DWP_CLOCK_TIMER) { clearInterval(DWP_CLOCK_TIMER); DWP_CLOCK_TIMER = 0; }
  const alive = () => { const ov = $("birdsOv"); return ov && !ov.hidden && !($("dwpRec") || {}).hidden; };
  DWP_CLOCK_TIMER = setInterval(() => { if (!alive()) { clearInterval(DWP_CLOCK_TIMER); DWP_CLOCK_TIMER = 0; return; } const c = $("dwpClock"); if (c) c.textContent = dwpClockText(); }, 30000);
  if (n > 1 && !dwpReduced()) DWP_HERO_TIMER = setInterval(() => { if (!alive()) { clearInterval(DWP_HERO_TIMER); DWP_HERO_TIMER = 0; return; } dwpHeroStep(1); }, 5200);
}
function dwpShopDecorate() {
  if (!DWP_ON) return;
  const card = dwpShopChrome(); if (!card) return;
  dwpSyncMounts();
  const fromMenu = (typeof _birdsReturn === "undefined") || _birdsReturn === "menu";
  card.classList.toggle("dwp-ingame", !fromMenu);
  const chips = $("dwpChips");
  if (chips) { chips.innerHTML = ""; const toPacks = () => { try { AudioFX.click(); } catch (e) {} SHOP_SHELF = "kronor"; SHOP_PENDING = null; renderShop(); const m = $("dwpMain"); if (m) m.scrollTop = 0; };
    chips.appendChild(DWP_UI.chip("C", SaveV2.getCoins(), I18N.t("dwp_add_c"), toPacks)); chips.appendChild(DWP_UI.chip("F", SaveV2.getPrestigeFeathers(), I18N.t("dwp_add_f"), toPacks)); }
  const back = $("birdsBackBtn"); if (back) { back.setAttribute("aria-label", I18N.t("dwp_back")); if (!back.querySelector("svg")) back.innerHTML = DWP_ICO.back; }
  const g = $("dwpGear"); if (g) g.hidden = !fromMenu;
  dwpShelfIcons();
  const coins = SHOP_SHELF === "coins";
  card.classList.toggle("dwp-shelf-coins", coins); card.classList.toggle("dwp-collection", coins && SHOP_TAB === "collection");
  const tt = $("birdsTitle"); if (tt && !coins) tt.innerHTML = '<span class="dwp-title-ico">' + (SHOP_SHELF === "kronor" ? DWP_ICO.gift : DWP_ICO.ticket) + "</span><span>" + dwpEsc(I18N.t(SHOP_SHELF === "kronor" ? "shop_shelf_kronor" : "shop_shelf_season")) + "</span>"; card.classList.toggle("dwp-shelf-kronor", SHOP_SHELF === "kronor"); card.classList.toggle("dwp-shelf-season", SHOP_SHELF === "season");
  const rows = shopCatalog(), shelf = shopDailyShelf(rows);
  if (coins) dwpRenderRec(rows, shelf); else { const r = $("dwpRec"); if (r) r.hidden = true; $("birdsOv").classList.remove("dwp-rec-on"); }
  const rec = $("dwpRecBtn"); if (rec) { const on = coins && DWP_REC && SHOP_TAB !== "collection"; rec.classList.toggle("on", on); rec.setAttribute("aria-pressed", on ? "true" : "false"); $("dwpRail").classList.toggle("rec", on); }
  // grid cards: type word under the name (presentation)
  document.querySelectorAll("#birdsGrid .shop-card").forEach(c => { if (c.querySelector(".dwp-card-type")) return; const slot = c.dataset.shopSlot; const m = c.querySelector(".bird-meta > b"); if (m && slot) m.insertAdjacentHTML("afterend", '<small class="dwp-card-type">' + dwpEsc(I18N.t("dwp_type_" + (slot === "bird" ? "bird" : slot))) + "</small>"); });
  document.querySelectorAll("#birdsGrid .shop-card.equipped").forEach(c => { if (!c.querySelector(".dwp-eq")) c.insertAdjacentHTML("afterbegin", '<span class="dwp-eq" aria-hidden="true">' + dwIcon("check") + "</span>"); });
  const nav = $("dwpNav");
  if (nav) { nav.hidden = !fromMenu; const a = dwpNavActive(); nav.querySelectorAll(".dwp-nav-i").forEach(b => { const on = b.dataset.nav === a; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    const dot = nav.querySelector('[data-nav="season"] .dwp-dot'); if (dot) { const sd = $("seasonDot"); dot.hidden = !sd || sd.hidden; } }
  try { r3dShopDecorate($("birdsOv")); } catch (e) {}
}
if (DWP_ON) {
  document.body.classList.add("dwp"); dwpDefs();
  const _dwpOpenBirds = openBirds; // every fresh visit starts at the top of the panel
  openBirds = function () { const r = _dwpOpenBirds.apply(this, arguments); try { DWP_HERO_I = 0; const m = $("dwpMain"), rl = $("dwpRail"); if (m) m.scrollTop = 0; if (rl) rl.scrollTop = 0; } catch (e) {} return r; };
  const _dwpRenderShop = renderShop;
  renderShop = function () { const r = _dwpRenderShop.apply(this, arguments); try { dwpShopDecorate(); } catch (e) { try { console.warn("dwp", e); } catch (e2) {} } return r; };
  const cap = (id, fn) => { const n = $(id); if (n) n.addEventListener("click", fn, true); };
  cap("birdsBtn", () => { DWP_REC = true; });
  cap("menuFeatherChip", () => { DWP_REC = false; }); cap("menuPrestigeChip", () => { DWP_REC = false; }); cap("navCollection", () => { DWP_REC = false; });
  const mp = $("menuPlayer"); if (mp) mp.dataset.slot = "profile"; // top-left profile/avatar slot (Profil stream reuses it)
}
/* Logik: src/quests-profile.js (window.QP). Stil: src/qp-styles.js (isolerad, --qp-* tokens). Presentation + routing;
   inga sim/RNG-ändringar. Coins går bara via QP.claim → SaveV2.earnCoins. */
function qpRunEnd(cleared) { // called by 30-flow at the end of every run (crash or clear); no-op without the flag
  try {
    if (!window.QP || !QP.enabled || S.simMode) return;
    const rid = String(Econ.runId || "run");
    let creeps = 0; try { creeps = (window.Creeps && Creeps.inspect().runCollected) | 0; } catch (e) {}
    if (QpUI._mark.runId !== rid) QpUI._mark = { runId: rid, score: 0, creeps: 0 };
    const obs = Math.max(0, (S.score | 0) - QpUI._mark.score), cr = Math.max(0, creeps - QpUI._mark.creeps);
    QpUI._mark.score = S.score | 0; QpUI._mark.creeps = creeps;
    let sandbox = false; try { sandbox = !!tuSandboxRun(); } catch (e) {}
    QP.onRunEnd({ mode: S.runMode || "adventure", world: S.worldKey, cleared: !!cleared, tier: S.currentTier || 1, continued: !!(S.runContinued || S.continueUsed),
      sandbox, score: S.score | 0, obstacles: obs, creeps: cr, coins: QP.takeAcc(Econ.runId) });
  } catch (e) {}
}
const QpUI = (() => {
  const api = { _mark: { runId: null, score: 0, creeps: 0 }, open() {}, refreshMenu() {} };
  if (!window.QP || !QP.enabled) return api;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const CHEST = { fjader: ["Fjäderkista", "#7cc0ee"], silver: ["Silverkista", "#c9d3dd"], guld: ["Guldkista", "#f2c14e"], mastar: ["Mästarkista", "#ff6b4a"] };
  let ov = null, screen = "quests", qtab = "daily", ptab = "avatars", nameEdit = false, nameErr = "";
  function injectCss() { if (document.getElementById("qpStyles")) return; const st = document.createElement("style"); st.id = "qpStyles"; st.textContent = window.QP_STYLES || ""; document.head.appendChild(st); document.body.classList.add("qp-on"); }
  /* avatars reuse the in-game Tornis renderer (IDENTITY.drawTornis via tornisThumb); kryp/event = tiny inline SVG, no new images */
  function avatarHtml(id, size) {
    const a = QP.AVATARS.find(x => x.id === id) || QP.AVATARS[0];
    if (a.kind === "bird") { let src = ""; try { src = tornisThumb(a.bird, size || 88); } catch (e) {} return src ? '<img alt="" src="' + src + '">' : "🐦"; }
    if (a.kind === "kryp") return '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="' + a.col + '" opacity=".28"/><circle cx="18" cy="21" r="5" fill="' + a.col + '"/><circle cx="29" cy="18" r="4" fill="' + a.col + '"/><circle cx="27" cy="30" r="5.5" fill="' + a.col + '"/><circle cx="17" cy="20" r="1.6" fill="#fff"/><circle cx="26" cy="29" r="1.8" fill="#fff"/></svg>';
    const shapes = { jul: '<path d="M24 6l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" fill="#ffd24a" stroke="#1A1433" stroke-width="2" stroke-linejoin="round"/>',
      halloween: '<ellipse cx="24" cy="28" rx="16" ry="13" fill="#ff8a2a" stroke="#1A1433" stroke-width="2"/><path d="M24 15c0-4 2-7 5-8" stroke="#2f6b2a" stroke-width="3" fill="none"/><path d="M16 25l4 3-4 2zM32 25l-4 3 4 2zM17 34q7 4 14 0" fill="#1A1433" stroke="#1A1433" stroke-width="1.5"/>',
      sommar: '<circle cx="24" cy="24" r="10" fill="#ffd94a" stroke="#1A1433" stroke-width="2"/><g stroke="#ffb020" stroke-width="3" stroke-linecap="round"><path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M10 38l4-4"/></g>' };
    return '<svg viewBox="0 0 48 48" aria-hidden="true">' + (shapes[a.event] || "") + "</svg>";
  }
  function frameCol(id) { const f = QP.FRAMES.find(x => x.id === id); return f ? f.col : "#C9D6FF"; }
  function titleSv(id) { const t = QP.TITLES.find(x => x.id === id); return t ? t.sv : ""; }
  function rewardPills(rw) {
    const out = [];
    if (rw.coins) out.push('<span class="qp-pill">' + (typeof dwIcon === "function" ? dwIcon("coin", "qp-cur") : "🪙") + " " + rw.coins + " C</span>");
    if (rw.xp) out.push('<span class="qp-pill xp">+' + rw.xp + " XP</span>");
    if (rw.chest) out.push('<span class="qp-pill cos">' + CHEST[rw.chest][0] + "</span>");
    if (rw.kryp) out.push('<span class="qp-pill cos">Gyllene kryp</span>');
    if (rw.title) out.push('<span class="qp-pill cos">Titel</span>'); if (rw.avatar) out.push('<span class="qp-pill cos">Profilbild</span>');
    if (rw.frame) out.push('<span class="qp-pill cos">Ram</span>'); if (rw.banner) out.push('<span class="qp-pill cos">Banner</span>');
    return out.join("");
  }
  function questCard(q, tierLabel, tierCls, canReroll) {
    const pct = Math.round(Math.min(1, q.prog / q.target) * 100);
    const btn = q.paid ? '<button class="qp-btn" disabled>Hämtad</button>' : q.done ? '<button class="qp-btn" data-claim="' + esc(q.id) + '">Hämta</button>'
      : canReroll ? '<button class="qp-btn ghost" data-reroll="' + esc(q.slot) + '">Byt ut</button>' : "";
    return '<div class="qp-quest' + (q.done ? " done" : "") + (q.paid ? " paid" : "") + '"><div class="qp-qt"><span class="qp-tier ' + tierCls + '">' + esc(tierLabel) + "</span>" + esc(q.text) + "</div>" +
      '<div class="qp-rw">' + rewardPills(q.reward || {}) + btn + "</div>" +
      '<div class="qp-bar"><i style="width:' + pct + '%"></i><b>' + q.prog + " / " + q.target + "</b></div></div>";
  }
  function untilMidnight() { // Stockholm midnight
    const now = QP.now(), day = QP.stockholmDay(now); let lo = now, hi = now + 26 * 3600e3;
    while (hi - lo > 60e3) { const m = (lo + hi) / 2; if (QP.stockholmDay(m) === day) lo = m; else hi = m; }
    const mins = Math.ceil((hi - now) / 60e3); return Math.floor(mins / 60) + " h " + (mins % 60) + " min";
  }
  function renderQuests() {
    const v = QP.questView(), TL = { easy: ["Lätt", "easy"], medium: ["Medel", "medium"], hard: ["Svår", "hard"] };
    const dot = list => list.some(q => q.done && !q.paid) ? '<i class="qp-dot"></i>' : "";
    const tabs = [["daily", "Dagliga", v.daily], ["weekly", "Vecka", v.weekly], ["pass", "Seglarpasset", v.pass]].concat(v.event.length ? [["event", "Event", v.event]] : []);
    if (!tabs.some(t => t[0] === qtab)) qtab = "daily";
    let body = "";
    if (qtab === "daily") {
      body = '<div class="qp-sec">Dagens quests <small>Nya om ' + untilMidnight() + "</small></div>" + v.daily.map(q => questCard(q, TL[q.slot][0], TL[q.slot][1], v.rerollLeft > 0)).join("") +
        '<p class="qp-note">' + (v.rerollLeft ? "Du kan byta ut en quest gratis i dag. Den nya har samma svårighet och belöning." : "Dagens gratis byte är använt.") + (v.skew ? " Klockan verkar ha ställts bakåt – quests uppdateras när datumet stämmer igen." : "") + "</p>";
    } else if (qtab === "weekly") {
      body = '<div class="qp-sec">Veckans quests <small>' + esc(v.week) + "</small></div>" + v.weekly.map(q => questCard(q, "Vecka", "medium", false)).join("");
    } else if (qtab === "pass") {
      body = '<div class="qp-sec">Seglarpassets quests</div>' + v.pass.map(q => questCard(q, "Pass", "pass", false)).join("") + '<p class="qp-note">Ger XP i Seglarpasset. Dagens quests ger också XP.</p>';
    } else {
      body = '<div class="qp-sec">Eventquests</div>' + v.event.map(q => questCard(q, "Event", "ev", false)).join("") + '<p class="qp-note">Belöningarna är kosmetiska och finns kvar efter eventet.</p>';
    }
    const chests = v.chests.length ? '<div class="qp-panel"><div class="qp-sec">Kistor att öppna</div><div class="qp-chests">' +
      Object.entries(v.chests.reduce((m, c) => (m[c.rarity] = (m[c.rarity] || 0) + 1, m), {})).map(([r, n]) => '<span class="qp-chest" style="--c:' + CHEST[r][1] + '"><i></i>' + n + " × " + CHEST[r][0] + "</span>").join("") +
      '</div><p class="qp-note">Kistorna öppnas när 3D-kistorna kopplas in.</p></div>' : "";
    return '<div class="qp-top"><button class="qp-back" data-qp-close aria-label="Tillbaka">‹</button><h2 class="qp-h1"><span class="qp-ico" aria-hidden="true">🏆</span>Quests</h2></div>' +
      '<div class="qp-sub">Klara uppdrag i riktiga rundor och hämta belöningar.</div>' +
      '<div class="qp-tabs" role="tablist">' + tabs.map(t => '<button class="qp-tab' + (t[0] === qtab ? " on" : "") + '" data-qtab="' + t[0] + '" role="tab">' + t[1] + dot(t[2]) + "</button>").join("") + "</div>" +
      '<div class="qp-scroll"><div class="qp-panel">' + body + "</div>" + chests + "</div>";
  }
  function renderProfile() {
    const p = QP.profileView(), bn = QP.BANNERS.find(b => b.id === p.banner) || QP.BANNERS[0], ach = QP.achievementView();
    const emb = p.emblem ? (ach.find(a => a.id === p.emblem) ? '<span class="qp-chip">🏅 ' + esc(ach.find(a => a.id === p.emblem).sv) + "</span>" : (QP.EMBLEMS_EXTRA.find(e => e.id === p.emblem) ? '<span class="qp-chip">🏅 ' + esc(QP.EMBLEMS_EXTRA.find(e => e.id === p.emblem).sv) + "</span>" : "")) : "";
    const road = p.road, roadChip = '<span class="qp-chip">🛤️ Flygvägen ' + (road.finiteDone ? "· oändlig nivå " + road.endlessLevel : road.clears + " / " + road.finiteEnd) + "</span>";
    const nameBox = nameEdit ? '<div class="qp-namebox"><input id="qpName" maxlength="16" autocomplete="off" spellcheck="false" value="' + esc(p.hasName ? p.name : "") + '" placeholder="Ditt seglarnamn"><button class="qp-btn" data-qp-name>Spara</button></div><div class="qp-err">' + esc(nameErr) + "</div>" : "";
    const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
    const stats = [[fmt(p.stats.bestScore), "Bästa poäng"], [fmt(p.stats.stars), "Stjärnor"], [p.stats.collection + " %", "Samling"], [fmt(p.stats.runs), "Rundor"], [fmt(p.stats.kryp), "Kryp"], [p.achievements + "/" + p.achievementsTotal, "Bedrifter"]];
    const favs = [0, 1, 2].map(i => { const b = p.favorites[i]; if (!b) return '<div class="qp-fav"><em>Tom plats</em></div>'; let src = ""; try { src = tornisThumb(b, 90); } catch (e) {}
      const a = QP.AVATARS.find(x => x.bird === b); return '<div class="qp-fav">' + (src ? '<img alt="" src="' + src + '">' : "") + "<em>" + esc(a ? a.sv : b) + "</em></div>"; }).join("");
    const achHtml = ach.map(a => '<div class="qp-ach"><div class="qp-medal ' + (a.tier || "") + '">' + (a.got ? a.got : "–") + '</div><div class="qp-an">' + esc(a.sv) + '<span class="qp-pips">' + QP.TIERS.map((t, i) => '<i class="' + (i < a.got ? t : "") + '"></i>').join("") + "</span></div>" +
      '<div class="qp-bar" style="grid-column:2"><i style="width:' + (a.next ? Math.min(100, Math.round(a.value / a.next.target * 100)) : 100) + '%"></i><b>' + (a.next ? a.value + " / " + a.next.target + " · " + QP.TIER_SV[a.next.tier] : "Mästare klar") + "</b></div></div>").join("");
    const un = p.unlocked, item = (on, locked, attr, mini, label) => '<button class="qp-item' + (on ? " on" : "") + (locked ? " locked" : "") + '" ' + attr + (locked ? " disabled" : "") + ">" + mini + "<span>" + esc(label) + "</span></button>";
    let pick = "";
    if (ptab === "avatars") pick = '<div class="qp-grid">' + QP.AVATARS.map(a => item(p.avatar === a.id, !un.avatars.includes(a.id), 'data-set="avatar:' + a.id + '" title="' + esc(a.how) + '"', '<span class="qp-mini">' + avatarHtml(a.id, 52) + "</span>", a.sv)).join("") +
      QP.PET_AVATARS_PLANNED.map(x => item(false, true, "", '<span class="qp-mini">?</span>', "Husdjur – kommer")).join("") + "</div>";
    if (ptab === "titles") pick = '<div class="qp-titles">' + QP.TITLES.map(t => item(p.title === t.id, !un.titles.includes(t.id), 'data-set="title:' + t.id + '"', "", t.sv)).join("") + "</div>";
    if (ptab === "frames") pick = '<div class="qp-grid">' + QP.FRAMES.map(f => item(p.frame === f.id, !un.frames.includes(f.id), 'data-set="frame:' + f.id + '"', '<span class="qp-mini" style="border:5px solid ' + f.col + '"></span>', f.sv)).join("") +
      '</div><div class="qp-sec" style="font-size:15px;margin-top:10px">Banner</div><div class="qp-grid">' + QP.BANNERS.map(b => item(p.banner === b.id, !un.banners.includes(b.id), 'data-set="banner:' + b.id + '"', '<span class="qp-mini" style="border-radius:10px;background:linear-gradient(135deg,' + b.a + "," + b.b + ')"></span>', b.sv)).join("") + "</div>";
    if (ptab === "favs") { const own = (window.SaveV2 ? SaveV2.ownedBirds() : ["tornis"]).filter(b => QP.AVATARS.some(a => a.bird === b));
      pick = '<p class="qp-note">Välj upp till tre fåglar som visas på profilen.</p><div class="qp-grid">' + own.map(b => { let src = ""; try { src = tornisThumb(b, 52); } catch (e) {} const a = QP.AVATARS.find(x => x.bird === b);
        return item(p.favorites.includes(b), false, 'data-fav="' + b + '"', '<span class="qp-mini">' + (src ? '<img alt="" src="' + src + '">' : "") + "</span>", a ? a.sv : b); }).join("") + "</div>"; }
    if (ptab === "emblems") { const trackEm = ach.filter(a => a.got).map(a => item(p.emblem === a.id, false, 'data-set="emblem:' + a.id + '"', '<span class="qp-medal ' + a.tier + '" style="width:34px;height:34px">' + a.got + "</span>", a.sv));
      const extra = QP.EMBLEMS_EXTRA.map(e => item(p.emblem === e.id, !un.emblems.includes(e.id), 'data-set="emblem:' + e.id + '"', '<span class="qp-medal" style="width:34px;height:34px;background:' + e.col + '">🛤️</span>', e.sv));
      pick = '<div class="qp-grid">' + trackEm.concat(extra).join("") + "</div>" + (trackEm.length ? "" : '<p class="qp-note">Nå brons i en bedrift för att låsa upp emblem.</p>'); }
    return '<div class="qp-top"><button class="qp-back" data-qp-close aria-label="Tillbaka">‹</button><h2 class="qp-h1"><span class="qp-ico" aria-hidden="true">🪪</span>Profil</h2></div>' +
      '<div class="qp-scroll"><div class="qp-hero" style="--bn-a:' + bn.a + ";--bn-b:" + bn.b + '"><div class="qp-hrow"><div class="qp-ava" style="--fr:' + frameCol(p.frame) + '">' + avatarHtml(p.avatar, 92) + "</div><div>" +
      '<div class="qp-name">' + esc(p.name) + '<button class="qp-edit" data-qp-edit aria-label="Ändra namn">✎</button></div><span class="qp-title">' + esc(titleSv(p.title)) + "</span>" +
      '<div class="qp-chips"><span class="qp-chip">✨ ' + fmt(p.prestige) + " F intjänade</span>" + emb + roadChip + "</div></div></div>" + nameBox + "</div>" +
      '<div class="qp-stats">' + stats.map(s => '<div class="qp-stat"><b>' + s[0] + "</b><span>" + s[1] + "</span></div>").join("") + "</div>" +
      '<div class="qp-panel"><div class="qp-sec">Favoritfåglar</div><div class="qp-favs">' + favs + "</div></div>" +
      '<div class="qp-panel"><div class="qp-sec">Anpassa</div><div class="qp-tabs">' + [["avatars", "Bild"], ["titles", "Titel"], ["frames", "Ram"], ["emblems", "Emblem"], ["favs", "Favoriter"]].map(t => '<button class="qp-tab' + (t[0] === ptab ? " on" : "") + '" data-ptab="' + t[0] + '">' + t[1] + "</button>").join("") + "</div>" + pick + "</div>" +
      '<div class="qp-panel"><div class="qp-sec">Bedrifter <small>' + p.achievements + " av " + p.achievementsTotal + "</small></div>" + achHtml + "</div>" +
      '<p class="qp-note">Allt på profilen är kosmetiskt: samma fysik, hitbox och poäng för alla. Namnet sparas bara på den här enheten.</p></div>';
  }
  function render() {
    if (!ov) return;
    const sc = ov.querySelector(".qp-scroll"), top = sc ? sc.scrollTop : 0;
    ov.innerHTML = screen === "profile" ? renderProfile() : renderQuests();
    const ns = ov.querySelector(".qp-scroll"); if (ns) ns.scrollTop = top;
    if (nameEdit) { const i = ov.querySelector("#qpName"); if (i) try { i.focus({ preventScroll: true }); } catch (e) {} }
  }
  function click(ev) {
    const t = ev.target.closest("button"); if (!t || !ov.contains(t)) return;
    const click = () => { try { AudioFX.click(); } catch (e) {} };
    if (t.hasAttribute("data-qp-close")) { click(); return close(); }
    if (t.dataset.qtab) { qtab = t.dataset.qtab; click(); return render(); }
    if (t.dataset.ptab) { ptab = t.dataset.ptab; click(); return render(); }
    if (t.dataset.claim) { const r = QP.claim(t.dataset.claim); try { if (r.ok) { AudioFX.fanfare(); if (r.coins) { Econ.noteInstantCoins(0); Econ.refreshFeatherUI(); } } else AudioFX.click(); } catch (e) {} return render(); }
    if (t.dataset.reroll) { QP.reroll(t.dataset.reroll); click(); return render(); }
    if (t.dataset.set) { const [f, v] = t.dataset.set.split(":"); QP.setProfile(f, v); click(); render(); return refreshMenu(); }
    if (t.dataset.fav) { const p = QP.profileView(), b = t.dataset.fav; let list = p.favorites.includes(b) ? p.favorites.filter(x => x !== b) : p.favorites.concat(b).slice(-3); if (list.length) QP.setProfile("favorites", list); click(); return render(); }
    if (t.hasAttribute("data-qp-edit")) { nameEdit = !nameEdit; nameErr = ""; click(); return render(); }
    if (t.hasAttribute("data-qp-name")) { const i = ov.querySelector("#qpName"), r = QP.setProfile("name", i ? i.value : "");
      const why = { length: "Namnet ska vara 3–16 tecken.", chars: "Använd bokstäver, siffror, mellanslag, - och _.", pii: "Skriv inte telefonnummer, mejl eller länkar.", word: "Välj ett vänligare namn." };
      if (r.ok) { nameEdit = false; nameErr = ""; } else nameErr = why[r.reason] || "Namnet gick inte att spara."; click(); return render(); }
  }
  function open(which) {
    injectCss();
    if (!ov) { ov = document.createElement("div"); ov.id = "qpOv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); document.body.appendChild(ov);
      ov.addEventListener("click", click); ov.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); close(); } if (e.key === "Enter" && e.target.id === "qpName") { const b = ov.querySelector("[data-qp-name]"); if (b) b.click(); } }); }
    screen = which === "profile" ? "profile" : "quests"; nameEdit = false; ov.hidden = false;
    try { QP.refresh(); } catch (e) {}
    render(); const b = ov.querySelector(".qp-back"); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function close() { if (ov) ov.hidden = true; refreshMenu(); try { MenuV2.refresh(); } catch (e) {} }
  function refreshMenu() {
    try {
      const p = QP.profileView(), art = document.querySelector("#menuPlayer .dw2-avatar-art");
      if (art) { const html = avatarHtml(p.avatar, 64); if (art.getAttribute("data-qp") !== p.avatar) { art.innerHTML = html; art.setAttribute("data-qp", p.avatar); } }
      const cd = document.getElementById("challengesDot"); if (cd) cd.hidden = !(QP.questView().claimable > 0);
    } catch (e) {}
  }
  /* routing (capture phase, so the existing MenuV2 handlers are skipped only when the flag is on) */
  function wire() {
    injectCss();
    const grab = (id, which) => { const n = document.getElementById(id); if (n) n.addEventListener("click", e => { e.stopImmediatePropagation(); e.preventDefault(); try { AudioFX.click(); } catch (er) {} open(which); }, true); };
    grab("menuPlayer", "profile"); grab("challengesBtn", "quests");
    // the old quest systems stop paying while QP is the quest system (no double Coins); their UI is hidden by CSS
    try { if (window.MONET) MONET.claimQuest = () => ({ ok: false, reason: "qp" }); } catch (e) {}
    try { Econ.claimMission = () => ({ ok: false, reason: "qp" }); } catch (e) {}
    try { const orig = MenuV2.refresh; MenuV2.refresh = function () { const r = orig.apply(this, arguments); refreshMenu(); return r; }; } catch (e) {}
    try { QP.refresh(); } catch (e) {}
    refreshMenu();
  }
  wire();
  /* evidence/demo helper (screenshots only; writes the qp doc of THIS browser, never the main save) */
  QP.__demoSeed = function () {
    const d = QP.load(); d.profile.name = "Martin"; d.profile.title = "t_tornisvan";
    d.stats.runs = 142; d.stats.qualRuns = 120; d.stats.obstacles = 3120; d.stats.questsDone = 23; d.stats.activeDays = 16;
    const v = QP.refresh(); v.daily.list[0].prog = v.daily.list[0].target; v.daily.list[0].done = true; v.daily.list[1].prog = Math.floor(v.daily.list[1].target / 2);
    QP.save(); QP.evalAchievements(false); refreshMenu(); if (ov && !ov.hidden) render();
  };
  return Object.assign(api, { open, close, refreshMenu, render });
})();
/* Logik/odds/sparning: src/boet-core.js (window.DWEggs). Stil: src/boet-styles.js. Presentation + routing; inga sim/RNG-ändringar.
   Delad scope med övriga delar: S = spelets tillstånd, Econ/SaveV2 = plånboken, tornisThumb = 2D-Tornis (40-menus). */
/* I18N (Martin t358u): boet_/egg_ keys, merged even when the flag is off so 80-i18n sees parity. Allowlisted prefix in 13-doctrine (t357u). */
const BOET_I18N_SV = {
  boet_title: "Boet", boet_tab_boet: "Boet", boet_tab_birds: "Fåglar", boet_tab_breed: "Avel", boet_tab_odds: "Odds",
  boet_back: "Tillbaka", boet_tile_title: "Boet", boet_tile_sub: "Kläck och samla",
  boet_tile_ready: "{n} redo att kläckas", boet_tile_hatching: "{n} kläcks", boet_tile_inv: "{n} ägg i förrådet",
  boet_ready_now: "Klar!", boet_min: "{n} min", boet_h_min: "{h} h {n} min", boet_h: "{h} h",
  boet_slots: "Kläckplatser", boet_slots_of: "{n} av 4 upplåsta", boet_slot_n: "Plats {n}",
  boet_lock3: "Låses upp efter 7 aktiva dagar eller 10 kläckta fåglar", boet_lock4: "Låses upp via Mästarspåret eller 45 aktiva dagar",
  boet_no_buy_slot: "Kan inte köpas.", boet_empty_slot: "Tom – välj ett ägg i förrådet.", boet_ready_hatch: "Redo att kläckas!", boet_left: "{t} kvar",
  boet_hatch: "Kläck!", boet_take_out: "Ta ut", boet_confirm_out: "Bekräfta: ta ut",
  boet_timer_note: "Tiden går även när spelet är stängt. Den kan inte köpas eller kortas – ingen genväg med Guldfjädrar. Tar du ut ett ägg får du tillbaka exakt samma ägg.",
  boet_inv: "Förråd", boet_inv_of: "{n} / {max}", boet_waiting: " · {n} väntar", boet_put: "Lägg i Boet",
  boet_no_eggs: "Inga ägg just nu. Ägg tjänas in via veckouppdraget, Seglarpasset, kistor och event – de säljs aldrig.",
  boet_waiting_note: "Förrådet är fullt. {n} ägg väntar och flyttas in när det finns plats – de försvinner aldrig.",
  boet_odds_title: "Kläckodds per ägg", boet_odds_lock: "låses när ägget ges", boet_odds_th_egg: "Ägg", boet_odds_th_time: "Tid",
  boet_chest_odds: "Ägg i kistor", boet_chest_share: "andel av föremålsdragningar", boet_chest_th: "Kista", boet_chest_pct: "Andel", boet_chest_type: "Äggtyp",
  boet_chest_feather: "Fjäder", boet_chest_silver: "Silver", boet_chest_gold: "Guld", boet_chest_master: "Mästar",
  boet_chest_note: "Ägget ersätter föremålet i den dragningen. Veckouppdraget ger 1 Redes- eller Mossägg i veckan, Seglarpassets gratisspår 2 ägg per säsong, godkända event 1 ägg. Ägg säljs aldrig för kronor, Coins eller Guldfjädrar.",
  boet_breed_odds_sec: "Avel", boet_breed_odds_again: "visas igen före varje avel",
  boet_breed_rarity_note: "Samma raritet r: r 70 % · r−1 20 % · r+1 10 % (två Legendariska: Mytisk 15 % · Legendarisk 85 %). Olika: lägsta 50 % · högsta 35 % · högsta+1 10 % · lägsta−1 5 %. Ungen blir högst en nivå över den bästa föräldern, och Legendarisk kräver en Mytisk eller Legendarisk förälder.",
  boet_breed_gene_note: "Per gen (färg, mönster, vinge, halsduk/aura): {a} % förälder A · {b} % förälder B · {mix} % mix · {mut} % mutation (bara drag som ungens raritet tillåter). Avgift {fees} C efter högsta föräldern. Föräldrarna finns kvar men vilar {h} h.",
  boet_sell_sec: "Sälj till spelet",
  boet_sell_note: "{prices}. Legendariska kan inte säljas. Högst {day} sälj per dygn, {week} per vecka och {coins} C per vecka. Coins från sälj kan inte betala fortsättningar. Att släppa en fågel är alltid gratis.",
  boet_birds_title: "Dina bo-fåglar", boet_no_birds: "Inga fåglar än. Kläck ett ägg i Boet.",
  boet_look_note: "En bo-fågel ändrar bara utseendet på Tornis. Alla flyger exakt lika – samma träffyta, fysik och banor. Husdjuret flyger kvar bredvid. Väljer du en fågel i butiken tas bo-fågeln av.",
  boet_sold_today: "Sålt i dag {day} / {dayMax} · i veckan {week} / {weekMax} · {coins} / {coinsMax} C. Legendariska säljs inte. Att släppa en fågel är gratis och ger 0 C.",
  boet_sale_bank: " {n} C i plånboken kommer från sälj och kan inte betala fortsättningar.",
  boet_resting: "Vilar {t}", boet_use: "Använd", boet_unequip: "Ta av", boet_not_sold: "Säljs inte",
  boet_sell: "Sälj {n} C", boet_confirm_sell: "Bekräfta: sälj {n} C", boet_release: "Släpp", boet_confirm_release: "Bekräfta: släpp",
  boet_rename: "Namnge", boet_save_name: "Spara namn", boet_cancel: "Avbryt",
  boet_name_hint: "3–16 tecken. Bara namnet – inga mejl, nummer eller länkar.",
  boet_rename_free: "Första namnet är gratis.",
  boet_rename_fee: "Nästa namnbyte kostar 50 C.",
  boet_display_note: "Visningsplatser: {cap}. 20 från start. Utökning till 40 kostar 500 C och till 60 kostar 1 000 C, en gång. Bara Coins, inte F.",
  boet_display_next: "Nästa steg: {n} platser för {p} C.",
  boet_display_buy: "Utöka till {n} för {p} C",
  boet_display_confirm: "Bekräfta: {n} platser för {p} C",
  boet_display_max: "Alla 60 visningsplatser är upplåsta.",
  boet_decor_title: "Bo-dekor", boet_decor_places: "{n} / {max} placerade",
  boet_decor_note: "En första samling från år-1-katalogen. Butiksföremål kostar 300 / 700 / 1 500 / 3 000 C efter raritet. Bara utseende – de ändrar inte flygning, kläckning eller odds. Inte F.",
  boet_decor_place: "Placera", boet_decor_remove: "Ta bort", boet_decor_buy: "Köp {p} C", boet_decor_confirm: "Bekräfta: köp {p} C",
  boet_decor_owned: "Köpt",
  boet_breed_slot: "Avelsplatsen", boet_done: "klart!", boet_get_egg: "Hämta ägget",
  boet_breed_result_note: "Ungens DNA låstes när aveln startade. Ägget hamnar i förrådet och kläcks i Boet. Föräldrarna vilar {h} h efteråt.",
  boet_pick_parents: "Välj två föräldrar", boet_need_two: "Du behöver två bo-fåglar som inte vilar.",
  boet_pick: "Välj", boet_picked: "Vald", boet_child_odds: "Odds för ungen", boet_shown_before: "visas före bekräftelse",
  boet_child_rarity: "Sannolikhet för ungens raritet: {odds}.",
  boet_gene_line: "{gene}: {a} % {aname} ({aparent}) · {b} % {bname} ({bparent}) · {mix} % mix · {mut} % mutation",
  boet_breed_fee_line: "Avgift {fee} C · tid {h} h · föräldrarna finns kvar men vilar {rest} h efteråt. Samma par kan avla en gång per dygn. Ingen dold bonus.",
  boet_breed_go: "Avla för {n} C", boet_confirm_breed: "Bekräfta: avla för {n} C", boet_no_coins: "Du har inte tillräckligt med Coins.",
  boet_reveal: "Kläckning", boet_skip: "Hoppa över", boet_tap: "Tryck för att kläcka",
  boet_honest: "Fågeln bestämdes redan när ägget delades ut. Trycken ändrar ingenting.", boet_collect: "Samla in",
  boet_toast_start: "Ägget ligger i Boet. Klart om {t}.", boet_toast_cancel: "Samma ägg ligger i förrådet igen.",
  boet_toast_equip: "Tornis bär nu {name}.", boet_toast_unequip: "Tornis har sin vanliga dräkt igen.",
  boet_toast_sold: "Såld för {n} C.", boet_toast_release: "Fågeln flög iväg. Ingen kostnad.",
  boet_toast_breed: "Aveln har startat. Ägget är klart om {t}.", boet_toast_begg: "Ett nytt {egg} ligger i förrådet.",
  boet_toast_renamed: "Namnet är nu {name}.", boet_toast_decor: "Dekoren står i Boet.", boet_toast_decor_off: "Dekoren är tagen ur Boet.", boet_toast_decor_buy: "Dekoren är din.", boet_toast_display: "Boet har nu {n} visningsplatser.",
  boet_fail: "Det gick inte ({r}).",
  boet_cont_blocked: "Coins från sålda fåglar kan inte betala fortsättning",
  boet_err_no_slot: "Alla kläckplatser är upptagna.", boet_err_locked: "Platsen är inte upplåst än.", boet_err_occupied: "Platsen är upptagen.",
  boet_err_no_egg: "Ägget finns inte längre.", boet_err_duplicate: "Redan kläckt – inget dubbelt.", boet_err_empty: "Platsen är tom.",
  boet_err_not_ready: "Inte klart än.", boet_err_ready: "Ägget är redan klart – kläck det!",
  boet_err_full: "Boet är fullt ({n} fåglar). Släpp en fågel först.",
  boet_err_legendary: "Legendariska bo-fåglar kan inte säljas.", boet_err_equipped: "Ta av fågeln innan du säljer den.",
  boet_err_resting: "Fågeln vilar efter aveln.", boet_err_breeding: "Fågeln är i avelsplatsen.",
  boet_err_day_cap: "Du har sålt 4 fåglar i dag. Försök i morgon eller släpp fågeln gratis.",
  boet_err_week_cap: "Veckans 20 sälj är använda.", boet_err_week_coins: "Veckans säljtak på 1 000 C är nått. Du kan släppa fågeln gratis.",
  boet_err_wallet: "Plånboken svarar inte – försök igen.", boet_err_busy: "Plånboken är upptagen – försök igen.",
  boet_err_same: "Välj två olika fåglar.", boet_err_breed_busy: "Avelsplatsen är upptagen.", boet_err_pair_cooldown: "Det paret har redan avlat i dag.",
  boet_err_funds: "Du har inte tillräckligt med Coins.", boet_err_read_only: "Sparfilen kommer från en nyare version och är skrivskyddad.",
  boet_err_off: "Boet är avstängt.", boet_err_length: "Namnet ska vara 3–16 tecken.",
  boet_err_chars: "Använd bokstäver, siffror, mellanslag, - och _.", boet_err_pii: "Skriv inte telefonnummer, mejl eller länkar.",
  boet_err_word: "Välj ett vänligare namn.", boet_err_missing: "Fågeln finns inte.", boet_err_not_earned: "Inte intjänat än.", boet_err_not_owned: "Köp dekoren först.",
  boet_err_placed_full: "Högst tre dekorationer samtidigt i Boet.", boet_err_order: "Fel ordning."
};
const BOET_I18N_EN = {
  boet_title: "The Nest", boet_tab_boet: "Nest", boet_tab_birds: "Birds", boet_tab_breed: "Breed", boet_tab_odds: "Odds",
  boet_back: "Back", boet_tile_title: "The Nest", boet_tile_sub: "Hatch and collect",
  boet_tile_ready: "{n} ready to hatch", boet_tile_hatching: "{n} hatching", boet_tile_inv: "{n} eggs in storage",
  boet_ready_now: "Ready!", boet_min: "{n} min", boet_h_min: "{h} h {n} min", boet_h: "{h} h",
  boet_slots: "Hatch slots", boet_slots_of: "{n} of 4 unlocked", boet_slot_n: "Slot {n}",
  boet_lock3: "Unlocks after 7 active days or 10 hatched birds", boet_lock4: "Unlocks on the Master Track or after 45 active days",
  boet_no_buy_slot: "Cannot be bought.", boet_empty_slot: "Empty – pick an egg in storage.", boet_ready_hatch: "Ready to hatch!", boet_left: "{t} left",
  boet_hatch: "Hatch!", boet_take_out: "Take out", boet_confirm_out: "Confirm: take out",
  boet_timer_note: "Time keeps running while the game is closed. It cannot be bought or shortened – no Gold Feather shortcut. If you take an egg out, you get the exact same egg back.",
  boet_inv: "Storage", boet_inv_of: "{n} / {max}", boet_waiting: " · {n} waiting", boet_put: "Place in the Nest",
  boet_no_eggs: "No eggs right now. Eggs are earned from the weekly quest, the Sail Pass, chests and events – they are never sold.",
  boet_waiting_note: "Storage is full. {n} eggs are waiting and will move in when there is room – they never expire.",
  boet_odds_title: "Hatch odds per egg", boet_odds_lock: "locked when the egg is given", boet_odds_th_egg: "Egg", boet_odds_th_time: "Time",
  boet_chest_odds: "Eggs in chests", boet_chest_share: "share of item draws", boet_chest_th: "Chest", boet_chest_pct: "Share", boet_chest_type: "Egg type",
  boet_chest_feather: "Feather", boet_chest_silver: "Silver", boet_chest_gold: "Gold", boet_chest_master: "Master",
  boet_chest_note: "The egg replaces the item in that draw. The weekly quest gives 1 Nest or Moss egg a week, the Sail Pass free track 2 eggs per season, and approved events 1 egg. Eggs are never sold for kronor, Coins or Gold Feathers.",
  boet_breed_odds_sec: "Breeding", boet_breed_odds_again: "shown again before every breed",
  boet_breed_rarity_note: "Same rarity r: r 70% · r−1 20% · r+1 10% (two Legendary: Mythic 15% · Legendary 85%). Different: lowest 50% · highest 35% · highest+1 10% · lowest−1 5%. The child is at most one step above the better parent, and Legendary needs a Mythic or Legendary parent.",
  boet_breed_gene_note: "Per gene (color, pattern, wing, scarf/aura): {a}% parent A · {b}% parent B · {mix}% mix · {mut}% mutation (only traits the child's rarity allows). Fee {fees} C from the higher parent. The parents stay but rest {h} h.",
  boet_sell_sec: "Sell to the game",
  boet_sell_note: "{prices}. Legendary birds cannot be sold. At most {day} sales per day, {week} per week and {coins} C per week. Coins from sales cannot pay continues. Releasing a bird is always free.",
  boet_birds_title: "Your nest birds", boet_no_birds: "No birds yet. Hatch an egg in the Nest.",
  boet_look_note: "A nest bird only changes how Tornis looks. Every bird flies the same – same hitbox, physics and courses. The pet still flies beside you. Picking a shop bird unequips the nest bird.",
  boet_sold_today: "Sold today {day} / {dayMax} · this week {week} / {weekMax} · {coins} / {coinsMax} C. Legendary birds are not sold. Releasing a bird is free and pays 0 C.",
  boet_sale_bank: " {n} C in the wallet comes from sales and cannot pay continues.",
  boet_resting: "Resting {t}", boet_use: "Wear", boet_unequip: "Take off", boet_not_sold: "Not for sale",
  boet_sell: "Sell {n} C", boet_confirm_sell: "Confirm: sell {n} C", boet_release: "Release", boet_confirm_release: "Confirm: release",
  boet_rename: "Rename", boet_save_name: "Save name", boet_cancel: "Cancel",
  boet_name_hint: "3–16 characters. The name only – no emails, numbers or links.",
  boet_rename_free: "The first name is free.",
  boet_rename_fee: "The next rename costs 50 C.",
  boet_display_note: "Display slots: {cap}. 20 from the start. An upgrade to 40 costs 500 C and to 60 costs 1,000 C, once each. Coins only, no F.",
  boet_display_next: "Next step: {n} slots for {p} C.",
  boet_display_buy: "Upgrade to {n} for {p} C",
  boet_display_confirm: "Confirm: {n} slots for {p} C",
  boet_display_max: "All 60 display slots are unlocked.",
  boet_decor_title: "Nest decor", boet_decor_places: "{n} / {max} placed",
  boet_decor_note: "A first set from the year-1 catalog. Shop items cost 300 / 700 / 1,500 / 3,000 C by rarity. Cosmetic only – they do not change flight, hatching or odds. No F.",
  boet_decor_place: "Place", boet_decor_remove: "Remove", boet_decor_buy: "Buy {p} C", boet_decor_confirm: "Confirm: buy {p} C",
  boet_decor_owned: "Owned",
  boet_breed_slot: "Breeding slot", boet_done: "ready!", boet_get_egg: "Collect the egg",
  boet_breed_result_note: "The child's DNA was locked when breeding started. The egg goes to storage and hatches in the Nest. The parents rest {h} h afterwards.",
  boet_pick_parents: "Pick two parents", boet_need_two: "You need two nest birds that are not resting.",
  boet_pick: "Pick", boet_picked: "Picked", boet_child_odds: "Odds for the child", boet_shown_before: "shown before you confirm",
  boet_child_rarity: "Chance of the child's rarity: {odds}.",
  boet_gene_line: "{gene}: {a}% {aname} ({aparent}) · {b}% {bname} ({bparent}) · {mix}% mix · {mut}% mutation",
  boet_breed_fee_line: "Fee {fee} C · time {h} h · the parents stay but rest {rest} h afterwards. The same pair can breed once per day. No hidden bonus.",
  boet_breed_go: "Breed for {n} C", boet_confirm_breed: "Confirm: breed for {n} C", boet_no_coins: "You do not have enough Coins.",
  boet_reveal: "Hatching", boet_skip: "Skip", boet_tap: "Tap to hatch",
  boet_honest: "The bird was already decided when the egg was given. Taps do not change it.", boet_collect: "Collect",
  boet_toast_start: "The egg is in the Nest. Ready in {t}.", boet_toast_cancel: "The same egg is back in storage.",
  boet_toast_equip: "Tornis now wears {name}.", boet_toast_unequip: "Tornis is back in the usual look.",
  boet_toast_sold: "Sold for {n} C.", boet_toast_release: "The bird flew off. No cost.",
  boet_toast_breed: "Breeding has started. The egg is ready in {t}.", boet_toast_begg: "A new {egg} is in storage.",
  boet_toast_renamed: "The name is now {name}.", boet_toast_decor: "The decor is in the Nest.", boet_toast_decor_off: "The decor was taken out of the Nest.", boet_toast_decor_buy: "The decor is yours.", boet_toast_display: "The Nest now has {n} display slots.",
  boet_fail: "That did not work ({r}).",
  boet_cont_blocked: "Coins from sold birds cannot pay a continue",
  boet_err_no_slot: "All hatch slots are full.", boet_err_locked: "This slot is not unlocked yet.", boet_err_occupied: "This slot is occupied.",
  boet_err_no_egg: "That egg is no longer there.", boet_err_duplicate: "Already hatched – no doubles.", boet_err_empty: "The slot is empty.",
  boet_err_not_ready: "Not ready yet.", boet_err_ready: "The egg is already ready – hatch it!",
  boet_err_full: "The Nest is full ({n} birds). Release a bird first.",
  boet_err_legendary: "Legendary nest birds cannot be sold.", boet_err_equipped: "Take the bird off before selling it.",
  boet_err_resting: "The bird is resting after breeding.", boet_err_breeding: "The bird is in the breeding slot.",
  boet_err_day_cap: "You have sold 4 birds today. Try tomorrow, or release the bird for free.",
  boet_err_week_cap: "This week's 20 sales are used.", boet_err_week_coins: "This week's 1,000 C sale cap is reached. You can release the bird for free.",
  boet_err_wallet: "The wallet did not answer – try again.", boet_err_busy: "The wallet is busy – try again.",
  boet_err_same: "Pick two different birds.", boet_err_breed_busy: "The breeding slot is busy.", boet_err_pair_cooldown: "That pair has already bred today.",
  boet_err_funds: "You do not have enough Coins.", boet_err_read_only: "The save comes from a newer version and is read-only.",
  boet_err_off: "The Nest is turned off.", boet_err_length: "The name must be 3–16 characters.",
  boet_err_chars: "Use letters, numbers, spaces, - and _.", boet_err_pii: "Do not write phone numbers, emails or links.",
  boet_err_word: "Please pick a kinder name.", boet_err_missing: "That bird is not there.", boet_err_not_earned: "Not earned yet.", boet_err_not_owned: "Unlock the decor first.",
  boet_err_placed_full: "At most three decorations in the Nest at once.", boet_err_order: "Wrong order."
};
(function mergeBoetI18n() {
  try {
    if (!(window.I18N && I18N.STRINGS)) return;
    const add = (dst, src) => { for (const k in src) if (Object.prototype.hasOwnProperty.call(src, k)) dst[k] = src[k]; };
    add(I18N.STRINGS.sv, BOET_I18N_SV); add(I18N.STRINGS.en, BOET_I18N_EN);
  } catch (e) {}
})();
function boetT(k, vars) {
  try { if (window.I18N && I18N.t) return I18N.t(k, vars); } catch (e) {}
  let s = BOET_I18N_SV[k] || k;
  if (vars) s = String(s).replace(/\{(\w+)\}/g, (m, x) => (vars[x] != null ? vars[x] : m));
  return s;
}
/* D3: continue may not be paid with Coins from selling Boet birds. Both helpers are no-ops without the flag (30-flow calls them). */
function eggsContinueBlocked() {
  try { if (!window.DWEggs || !DWEggs.enabled) return false; const price = Number(ECON.currency && ECON.currency.continueCost) || 0; return !DWEggs.sell.continueAllowed(price); } catch (e) { return false; }
}
function eggsContinueGate(coin, status, blocked) {
  try {
    if (!coin || blocked || !window.DWEggs || !DWEggs.enabled || coin.disabled) return;
    if (eggsContinueBlocked()) { coin.disabled = true; if (status && !status.textContent) status.textContent = (window.I18N && I18N.t("boet_cont_blocked")) || "Coins från sålda fåglar kan inte betala fortsättning"; }
  } catch (e) {}
}
const EggUI = (() => {
  const api = { open() {}, close() {}, refreshMenu() {}, reveal() {}, toast() {} };
  if (!window.DWEggs || !DWEggs.enabled) return api;
  const E = DWEggs, esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const t = (k, v) => boetT(k, v);
  const err = (r, extra) => {
    const k = "boet_err_" + String((r && r.reason) || r || "off").replace(/-/g, "_");
    const cap = extra && extra.n != null ? extra.n : (E.boet.state() && E.boet.state().displayCap) || 20;
    const s = t(k, { n: cap });
    return s.indexOf("boet_err_") === 0 ? t("boet_fail", { r: (r && r.reason) || r || "?" }) : s;
  };
  let ov = null, rv = null, toastEl = null, tab = "boet", timer = null, toastT = 0, armed = null, armedT = 0, sel = [], renameId = null;
  let _gid = 0;
  const coins = () => { try { return window.SaveV2 ? SaveV2.getCoins() : 0; } catch (e) { return 0; } };
  const reduced = () => { try { return reducedMotion(); } catch (e) { return false; } };
  function fmtLeft(ms) { if (ms <= 0) return t("boet_ready_now"); const m = Math.ceil(ms / 60000); if (m < 60) return t("boet_min", { n: m }); const h = Math.floor(m / 60), r = m % 60; return r ? t("boet_h_min", { h, n: r }) : t("boet_h", { h }); }
  /* egg art: shaded SVG per rarity (chest rarity colours), speckles, band from Sällsynt, glow from Episk, star on Legendarisk */
  function eggSvg(type, size, opts) {
    const e = E.EGG_BY_ID[type] || E.EGGS[0], col = E.RARITY_COL[e.r], id = "eg" + (++_gid), o = opts || {};
    const sh = (h, k) => { const n = parseInt(h.slice(1), 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)); return "rgb(" + c.join(",") + ")"; };
    let sp = ""; const R = E.rng("egg-art|" + type); for (let i = 0; i < 7; i++) { const x = 24 + R() * 52, y = 34 + R() * 70, rr = 2 + R() * 4; sp += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="' + rr.toFixed(1) + '" ry="' + (rr * 0.8).toFixed(1) + '" fill="' + sh(col, -0.38) + '" opacity=".55"/>'; }
    const band = e.r >= 2 ? '<path d="M8 70 L22 62 L36 72 L50 62 L64 72 L78 62 L92 70 L92 80 L78 72 L64 82 L50 72 L36 82 L22 72 L8 80Z" fill="' + sh(col, e.r >= 5 ? 0.55 : -0.25) + '" opacity=".85"/>' : "";
    const star = e.r >= 5 ? '<path d="M50 30 l5 11 12 1 -9 8 3 12 -11-6 -11 6 3-12 -9-8 12-1z" fill="#fff8d0" stroke="' + sh(col, -0.5) + '" stroke-width="2"/>' : e.r >= 4 ? '<circle cx="50" cy="44" r="8" fill="' + sh(col, 0.6) + '" opacity=".9"/>' : "";
    const crack = o.crack ? '<path d="M20 58 L34 50 L42 60 L54 48 L64 58 L80 50" fill="none" stroke="#1a1440" stroke-width="3.5" stroke-linejoin="round"/>' : "";
    const h = Math.round(size * 1.2), glow = e.r >= 3 ? " glow" : "";
    return '<svg class="egg-svg' + glow + '" style="--gc:' + col + '" width="' + size + '" height="' + h + '" viewBox="0 0 100 120" aria-hidden="true">' +
      '<defs><radialGradient id="' + id + '" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="' + sh(col, 0.7) + '"/><stop offset=".45" stop-color="' + col + '"/><stop offset="1" stop-color="' + sh(col, -0.5) + '"/></radialGradient>' +
      '<clipPath id="' + id + 'c"><path d="M50 4C78 4 94 48 94 74C94 100 74 116 50 116C26 116 6 100 6 74C6 48 22 4 50 4Z"/></clipPath></defs>' +
      '<path d="M50 4C78 4 94 48 94 74C94 100 74 116 50 116C26 116 6 100 6 74C6 48 22 4 50 4Z" fill="url(#' + id + ')" stroke="#141a44" stroke-width="4"/>' +
      '<g clip-path="url(#' + id + 'c)">' + sp + band + '</g>' + star + crack +
      '<ellipse cx="34" cy="30" rx="10" ry="16" fill="#fff" opacity=".42" transform="rotate(-20 34 30)"/></svg>';
  }
  function birdArt(b, size) {
    let src = ""; try { src = tornisThumb(E.paletteOf(b.dna), size); } catch (e) {}
    return '<img class="egg-birdart" alt="" style="--rc:' + E.RARITY_COL[b.dna.r] + '" width="' + size + '" height="' + Math.round(size * 0.7) + '" src="' + src + '">';
  }
  const tag = r => '<span class="egg-tag" style="--rc:' + E.RARITY_COL[r] + '">' + esc(E.rarityName(r)) + "</span>";
  const oddsBar = odds => '<div class="egg-odds" aria-hidden="true">' + odds.map((p, i) => p ? '<i style="width:' + p + '%;background:' + E.RARITY_COL[i] + '"></i>' : "").join("") + "</div>";
  const oddsText = odds => odds.map((p, i) => p ? E.rarityName(i) + " " + p + " %" : "").filter(Boolean).join(" · ");
  function toast(text) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.id = "eggToast"; toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.textContent = text; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }
  function injectCss() { if (document.getElementById("eggStyles")) return; const st = document.createElement("style"); st.id = "eggStyles"; st.textContent = window.EGG_STYLES || ""; document.head.appendChild(st); document.body.classList.add("egg-on"); }
  function ensure() {
    if (ov) return;
    ov = document.createElement("div"); ov.id = "eggOv"; ov.hidden = true; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", t("boet_title"));
    ov.addEventListener("click", onClick);
    ov.addEventListener("submit", ev => { ev.preventDefault(); const inp = ev.target.querySelector(".egg-name-in"); const id = ev.target.getAttribute("data-rename-form"); if (!id) return; const r = E.boet.rename(id, inp ? inp.value : ""); if (!r.ok) { fail(r); return render(); } renameId = null; toast(t("boet_toast_renamed", { name: r.name })); try { Econ.refreshFeatherUI(); } catch (e2) {} render(); });
    document.body.appendChild(ov);
  }
  function isArmed(k) { return armed === k && Date.now() - armedT < 4000; }
  function arm(k) { armed = k; armedT = Date.now(); }
  /* ---------- Boet tab ---------- */
  function slotHtml(s, st) {
    const lockTxt = s.i === 2 ? t("boet_lock3") : t("boet_lock4");
    if (s.locked) return '<div class="egg-slot locked"><b>🔒 ' + t("boet_slot_n", { n: s.i + 1 }) + "</b><small>" + lockTxt + "</small><small>" + t("boet_no_buy_slot") + "</small></div>";
    if (!s.egg) return '<div class="egg-slot"><b>' + t("boet_slot_n", { n: s.i + 1 }) + '</b><div style="height:62px"></div><div class="egg-nest"></div><small>' + t("boet_empty_slot") + "</small></div>";
    const e = E.EGG_BY_ID[s.egg.type], pct = Math.min(100, Math.round(100 * (1 - s.left / (s.end - s.start || 1))));
    return '<div class="egg-slot' + (s.ready ? " ready" : "") + '">' + eggSvg(s.egg.type, 52, { crack: s.ready }) + '<div class="egg-nest"></div><b>' + esc(E.eggName(s.egg.type)) + "</b>" +
      '<div class="egg-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div><small>' + (s.ready ? t("boet_ready_hatch") : t("boet_left", { t: fmtLeft(s.left) })) + "</small>" +
      '<div class="egg-acts">' + (s.ready ? '<button class="egg-btn" data-claim="' + s.i + '">' + t("boet_hatch") + "</button>" : '<button class="egg-btn ghost small" data-cancel="' + s.i + '">' + (isArmed("c" + s.i) ? t("boet_confirm_out") : t("boet_take_out")) + "</button>") + "</div></div>";
  }
  function decorGlyph(id, size) {
    const it = E.DECOR_BY_ID[id] || { r: 0 }, col = E.RARITY_COL[it.r], s = size || 28;
    const paths = {
      mossbadd: '<ellipse cx="20" cy="22" rx="16" ry="8" fill="#2F7A4A"/><ellipse cx="20" cy="18" rx="12" ry="6" fill="#4FB06A"/>',
      tallkotte: '<ellipse cx="20" cy="22" rx="8" ry="12" fill="#A0643A"/><path d="M20 8 L24 16 L16 16Z" fill="#C2552E"/>',
      vildblomma: '<circle cx="20" cy="20" r="5" fill="#FFD45A"/><circle cx="12" cy="16" r="5" fill="#FF8FB3"/><circle cx="28" cy="16" r="5" fill="#FF8FB3"/><circle cx="14" cy="26" r="5" fill="#FF8FB3"/><circle cx="26" cy="26" r="5" fill="#FF8FB3"/>',
      kvistkrans: '<circle cx="20" cy="20" r="11" fill="none" stroke="#4FB06A" stroke-width="4"/><path d="M20 6 l3 6 6 1 -5 4 2 6 -6-3 -6 3 2-6 -5-4 6-1z" fill="#FFD45A"/>',
      fjaderkudde: '<ellipse cx="20" cy="22" rx="14" ry="9" fill="#E6E0FF"/><path d="M8 20 Q20 8 32 20" fill="#4FA8FF" opacity=".7"/>',
      ljusslinga: '<path d="M6 16 Q20 6 34 16" fill="none" stroke="#A0643A" stroke-width="2"/><circle cx="10" cy="14" r="3" fill="#FFB830"/><circle cx="20" cy="10" r="3" fill="#FFD45A"/><circle cx="30" cy="14" r="3" fill="#FFB830"/>',
      sjoglas: '<path d="M12 28 L16 10 L24 10 L28 28 Z" fill="#9FD8F0" stroke="#4FA8FF" stroke-width="2"/>',
      lykta2: '<path d="M10 28 L18 8 L22 8 L30 28" fill="none" stroke="#A0643A" stroke-width="3"/><rect x="16" y="10" width="8" height="10" rx="2" fill="#FFB830"/>',
      svampstol3: '<ellipse cx="20" cy="16" rx="14" ry="8" fill="#D8325A"/><rect x="16" y="16" width="8" height="16" fill="#F4EEDF"/>'
    };
    return '<svg class="egg-deco-ico" width="' + s + '" height="' + s + '" viewBox="0 0 40 40" aria-hidden="true">' + (paths[id] || paths.mossbadd) + "</svg>";
  }
  function renderDecor(st) {
    const d = st.decor || { items: [], placed: [], places: 3 };
    let h = '<div class="egg-panel"><div class="egg-sec">' + t("boet_decor_title") + " <small>" + t("boet_decor_places", { n: d.placed.length, max: d.places }) + "</small></div>";
    if (d.placed.length) h += '<div class="egg-decor-placed">' + d.placed.map(id => decorGlyph(id, 36)).join("") + "</div>";
    h += '<p class="egg-note">' + t("boet_decor_note") + "</p>";
    h += '<div class="egg-decor-grid">' + d.items.map(it => {
      const sub = it.owned ? t("boet_decor_owned") : (it.price + " C");
      let btn = "";
      if (!it.owned) btn = '<button class="egg-btn small' + (isArmed("d" + it.id) ? " warn" : "") + '" data-decor-unlock="' + esc(it.id) + '">' + (isArmed("d" + it.id) ? t("boet_decor_confirm", { p: it.price }) : t("boet_decor_buy", { p: it.price })) + "</button>";
      else if (it.placed) btn = '<button class="egg-btn ghost small" data-decor-off="' + esc(it.id) + '">' + t("boet_decor_remove") + "</button>";
      else btn = '<button class="egg-btn small" data-decor-on="' + esc(it.id) + '"' + (d.placed.length >= d.places ? " disabled" : "") + ">" + t("boet_decor_place") + "</button>";
      return '<div class="egg-decor' + (it.owned ? "" : " locked") + (it.placed ? " on" : "") + '">' + decorGlyph(it.id, 32) + "<b>" + esc(it.name) + "</b><small>" + tag(it.r) + esc(sub) + "</small>" + btn + "</div>";
    }).join("") + "</div></div>";
    return h;
  }
  function renderBoet(st) {
    const free = st.slots.some(s => !s.locked && !s.egg);
    let h = '<div class="egg-panel"><div class="egg-sec">' + t("boet_slots") + " <small>" + t("boet_slots_of", { n: st.unlocked }) + "</small></div><div class=\"egg-slots\">" + st.slots.map(s => slotHtml(s, st)).join("") + "</div>" +
      '<p class="egg-note">' + t("boet_timer_note") + "</p></div>";
    h += '<div class="egg-panel"><div class="egg-sec">' + t("boet_inv") + " <small>" + t("boet_inv_of", { n: st.inv.length, max: E.CAPS.inventory }) + (st.waiting ? t("boet_waiting", { n: st.waiting }) : "") + "</small></div>";
    if (!st.inv.length) h += '<p class="egg-note">' + t("boet_no_eggs") + "</p>";
    else h += '<div class="egg-list">' + st.inv.map(e => '<div class="egg-item">' + eggSvg(e.type, 44) + '<div class="egg-grow"><b>' + esc(E.eggName(e.type)) + "</b><small>" + oddsText(E.EGG_BY_ID[e.type].odds) + "</small></div>" +
      '<button class="egg-btn small" data-start="' + esc(e.id) + '"' + (free ? "" : " disabled") + ">" + t("boet_put") + "</button></div>").join("") + "</div>";
    if (st.waiting) h += '<p class="egg-note">' + t("boet_waiting_note", { n: st.waiting }) + "</p>";
    h += "</div>";
    return h + renderDecor(st);
  }
  function renderOdds() {
    let h = '<div class="egg-panel"><div class="egg-sec">' + t("boet_odds_title") + " <small>" + t("boet_odds_lock") + "</small></div><table class=\"egg-tbl\"><tr><th>" + t("boet_odds_th_egg") + "</th><th>" + t("boet_odds_th_time") + "</th>" + E.RARITIES.map((_, i) => "<th>" + esc(E.rarityName(i).slice(0, 3)) + "</th>").join("") + "</tr>" +
      E.EGGS.map(e => "<tr><td>" + esc(E.lab(e)) + "</td><td>" + e.hatchH + " h</td>" + e.odds.map(p => "<td>" + (p ? p + "%" : "—") + "</td>").join("") + "</tr>").join("") + "</table></div>";
    const share = E.sources.chestShare(), typ = t => { const c = share[t].eggs, id = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; return E.eggName(id); };
    const chestN = { feather: t("boet_chest_feather"), silver: t("boet_chest_silver"), gold: t("boet_chest_gold"), master: t("boet_chest_master") };
    h += '<div class="egg-panel"><div class="egg-sec">' + t("boet_chest_odds") + " <small>" + t("boet_chest_share") + "</small></div><table class=\"egg-tbl\"><tr><th>" + t("boet_chest_th") + "</th><th>" + t("boet_chest_pct") + "</th><th>" + t("boet_chest_type") + "</th></tr>" +
      ["feather", "silver", "gold", "master"].map(k => "<tr><td>" + chestN[k] + "</td><td>" + share[k].pct + " %</td><td>" + esc(typ(k)) + "</td></tr>").join("") + "</table>" +
      '<p class="egg-note">' + t("boet_chest_note") + "</p></div>";
    h += '<div class="egg-panel"><div class="egg-sec">' + t("boet_breed_odds_sec") + " <small>" + t("boet_breed_odds_again") + "</small></div><p class=\"egg-note\">" + t("boet_breed_rarity_note") + "</p>" +
      '<p class="egg-note">' + t("boet_breed_gene_note", { a: E.GENE_ODDS.a, b: E.GENE_ODDS.b, mix: E.GENE_ODDS.mix, mut: E.GENE_ODDS.mut, fees: E.BREED_FEE_C.join(" / "), h: E.CAPS.restH }) + "</p></div>";
    h += '<div class="egg-panel"><div class="egg-sec">' + t("boet_sell_sec") + "</div><p class=\"egg-note\">" + t("boet_sell_note", { prices: E.SELL_C.slice(0, 5).map((c, i) => E.rarityName(i) + " " + c + " C").join(" · "), day: E.CAPS.sellDay, week: E.CAPS.sellWeek, coins: E.CAPS.sellCoinsWeek }) + "</p></div>";
    return h;
  }
  /* ---------- Fåglar tab ---------- */
  function birdRow(b, st) {
    const eq = st.equipped === b.id, busyTxt = (b.rest || 0) > st.vt ? t("boet_resting", { t: fmtLeft(b.rest - st.vt) }) : "";
    const nm = E.birdLabel(b);
    let acts = eq ? '<button class="egg-btn ghost small" data-unequip>' + t("boet_unequip") + "</button>" : '<button class="egg-btn small" data-equip="' + esc(b.id) + '">' + t("boet_use") + "</button>";
    const q = E.sell.quote(b.id), price = E.SELL_C[b.dna.r];
    if (price == null) acts += '<button class="egg-btn ghost small" disabled>' + t("boet_not_sold") + "</button>";
    else acts += '<button class="egg-btn small' + (isArmed("s" + b.id) ? " warn" : "") + '" data-sell="' + esc(b.id) + '"' + (q.ok ? "" : " disabled") + ">" + (isArmed("s" + b.id) ? t("boet_confirm_sell", { n: price }) : t("boet_sell", { n: price })) + "</button>";
    acts += '<button class="egg-btn ghost small' + (isArmed("r" + b.id) ? " warn" : "") + '" data-release="' + esc(b.id) + '">' + (isArmed("r" + b.id) ? t("boet_confirm_release") : t("boet_release")) + "</button>";
    acts += '<button class="egg-btn ghost small" data-rename="' + esc(b.id) + '">' + t("boet_rename") + "</button>";
    let form = "";
    if (renameId === b.id) {
      form = '<form class="egg-name" data-rename-form="' + esc(b.id) + '"><label class="egg-note">' + t("boet_name_hint") + '</label><input class="egg-name-in" type="text" maxlength="16" minlength="3" autocomplete="off" enterkeyhint="done" aria-label="' + t("boet_rename") + '" value="' + esc(b.renamed ? b.name : "") + '">' +
        '<div class="egg-acts" style="justify-content:flex-start;margin-top:6px"><button class="egg-btn small" data-rename-save="' + esc(b.id) + '">' + t("boet_save_name") + '</button><button type="button" class="egg-btn ghost small" data-rename-cancel>' + t("boet_cancel") + "</button></div>" +
        '<p class="egg-note">' + (b.renamed ? t("boet_rename_fee") : t("boet_rename_free")) + "</p></form>";
    }
    return '<div class="egg-item">' + birdArt(b, 64) + '<div class="egg-grow"><b>' + esc(nm) + (eq ? " ✓" : "") + "</b><small>" + tag(b.dna.r) + esc(E.dnaLines(b.dna).slice(1, 3).map(x => x[1]).join(" · ")) + (busyTxt ? " · " + busyTxt : "") + "</small>" +
      '<div class="egg-acts" style="justify-content:flex-start;margin-top:6px">' + acts + "</div>" + form + "</div></div>";
  }
  function renderBirds(st) {
    let h = '<div class="egg-panel"><div class="egg-sec">' + t("boet_birds_title") + " <small>" + st.birds.length + " / " + st.displayCap + "</small></div>";
    if (!st.birds.length) h += '<p class="egg-note">' + t("boet_no_birds") + "</p>";
    else h += '<div class="egg-list">' + st.birds.slice().sort((a, b) => b.dna.r - a.dna.r || a.born - b.born).map(b => birdRow(b, st)).join("") + "</div>";
    const nx = st.displayNext;
    h += '<p class="egg-note">' + t("boet_display_note", { cap: st.displayCap }) + " " + (nx ? t("boet_display_next", { n: nx.cap, p: nx.price }) : t("boet_display_max")) + "</p>";
    if (nx) h += '<button class="egg-btn' + (isArmed("disp" + nx.cap) ? " warn" : "") + '" data-display="' + nx.cap + '" style="width:100%;margin-top:8px">' + (isArmed("disp" + nx.cap) ? t("boet_display_confirm", { n: nx.cap, p: nx.price }) : t("boet_display_buy", { n: nx.cap, p: nx.price })) + "</button>";
    h += '<p class="egg-note">' + t("boet_look_note") + "</p>";
    const c = E.sell.caps(), bank = E.sell.bank();
    h += '<p class="egg-note">' + t("boet_sold_today", { day: c.dayN, dayMax: E.CAPS.sellDay, week: c.weekN, weekMax: E.CAPS.sellWeek, coins: c.weekC, coinsMax: E.CAPS.sellCoinsWeek }) + (bank ? t("boet_sale_bank", { n: bank }) : "") + "</p>";
    return h + "</div>";
  }
  /* ---------- Avel tab: odds visas före bekräftelse ---------- */
  function renderBreed(st) {
    const bs = E.breed.state(), byId = id => st.birds.find(b => b.id === id);
    if (bs) {
      const a = byId(bs.a), b = byId(bs.b), pct = Math.min(100, Math.round(100 * (1 - bs.left / (bs.end - bs.start || 1))));
      return '<div class="egg-panel"><div class="egg-sec">' + t("boet_breed_slot") + " <small>" + (bs.ready ? t("boet_done") : t("boet_left", { t: fmtLeft(bs.left) })) + '</small></div><div class="egg-row" style="display:flex;align-items:center;justify-content:center;gap:8px">' +
        (a ? birdArt(a, 76) : "") + '<b style="font:900 22px var(--egg-font)">+</b>' + (b ? birdArt(b, 76) : "") + "</div>" +
        '<div style="display:flex;flex-direction:column;align-items:center;gap:6px;margin-top:8px">' + eggSvg(bs.eggType, 46, { crack: bs.ready }) +
        '<div class="egg-bar"><i style="width:' + pct + '%"></i></div>' + (bs.ready ? '<button class="egg-btn" data-bclaim>' + t("boet_get_egg") + "</button>" : "") + "</div>" +
        '<p class="egg-note">' + t("boet_breed_result_note", { h: E.CAPS.restH }) + "</p></div>";
    }
    const free = st.birds.filter(b => !((b.rest || 0) > st.vt));
    sel = sel.filter(id => free.some(b => b.id === id));
    let h = '<div class="egg-panel"><div class="egg-sec">' + t("boet_pick_parents") + " <small>" + sel.length + " / 2</small></div>";
    if (free.length < 2) h += '<p class="egg-note">' + t("boet_need_two") + "</p>";
    else h += '<div class="egg-list">' + free.map(b => '<div class="egg-item">' + birdArt(b, 56) + '<div class="egg-grow"><b>' + esc(E.birdLabel(b)) + "</b><small>" + tag(b.dna.r) + esc(E.dnaLines(b.dna)[1][1]) + "</small></div>" +
      '<button class="egg-btn small' + (sel.includes(b.id) ? "" : " ghost") + '" data-pick="' + esc(b.id) + '">' + (sel.includes(b.id) ? t("boet_picked") : t("boet_pick")) + "</button></div>").join("") + "</div>";
    h += "</div>";
    if (sel.length === 2) {
      const q = E.breed.quote(sel[0], sel[1]), A = st.birds.find(b => b.id === sel[0]), B = st.birds.find(b => b.id === sel[1]);
      const nm = (g, id) => E.lab(E.GENES[g].find(x => x.id === id) || { sv: id });
      h += '<div class="egg-panel" data-breedodds><div class="egg-sec">' + t("boet_child_odds") + " <small>" + t("boet_shown_before") + "</small></div>" + oddsBar(q.odds || [0, 0, 0, 0, 0, 0]) +
        '<p class="egg-note" style="color:#fff;font-weight:800">' + t("boet_child_rarity", { odds: oddsText(q.odds || [0, 0, 0, 0, 0, 0]) }) + "</p>" +
        (q.genes || []).map(g => '<p class="egg-note">' + esc(t("boet_gene_line", { gene: g.name || E.geneName(g.gene), a: g.odds.a, aname: nm(g.gene, g.a), aparent: E.birdLabel(A).split(" ")[0], b: g.odds.b, bname: nm(g.gene, g.b), bparent: E.birdLabel(B).split(" ")[0], mix: g.odds.mix, mut: g.odds.mut })) + "</p>").join("") +
        '<p class="egg-note">' + t("boet_breed_fee_line", { fee: q.fee, h: q.durH, rest: q.restH }) + "</p>" +
        (q.ok ? '<button class="egg-btn' + (isArmed("b") ? " warn" : "") + '" data-breed style="width:100%;margin-top:8px"' + (coins() < q.fee ? " disabled" : "") + ">" + (isArmed("b") ? t("boet_confirm_breed", { n: q.fee }) : t("boet_breed_go", { n: q.fee })) + "</button>" + (coins() < q.fee ? '<p class="egg-note">' + t("boet_no_coins") + "</p>" : "")
          : '<p class="egg-note" style="color:#ffb3a3;font-weight:800">' + esc(err(q)) + "</p>") + "</div>";
    }
    return h;
  }
  function renderTab(k, st) { if (k === "birds") return renderBirds(st); if (k === "breed") return renderBreed(st); return ""; }
  function render() {
    if (!ov || ov.hidden) return;
    const st = E.boet.state(), sc = ov.querySelector(".egg-scroll"), top = sc ? sc.scrollTop : 0;
    const tabs = [["boet", t("boet_tab_boet")], ["birds", t("boet_tab_birds")], ["breed", t("boet_tab_breed")], ["odds", t("boet_tab_odds")]];
    let body = tab === "boet" ? renderBoet(st) : tab === "odds" ? renderOdds() : renderTab(tab, st);
    ov.innerHTML = '<div class="egg-top"><button class="egg-back" data-close aria-label="' + t("boet_back") + '">‹</button><h2 class="egg-h1">' + eggSvg("himmel", 26) + t("boet_title") + '</h2><span class="egg-wallet">' + coins() + ' C</span></div>' +
      '<div class="egg-tabs" role="tablist">' + tabs.map(([k, l]) => '<button class="egg-tab' + (tab === k ? " on" : "") + '" role="tab" aria-selected="' + (tab === k) + '" data-tab="' + k + '">' + l + "</button>").join("") + "</div>" +
      '<div class="egg-scroll">' + body + "</div>";
    const sc2 = ov.querySelector(".egg-scroll"); if (sc2) sc2.scrollTop = top;
    if (renameId) { const inp = ov.querySelector(".egg-name-in"); if (inp) inp.focus(); }
  }
  function open(which) { injectCss(); ensure(); tab = which || tab; armed = null; sel = []; renameId = null; ov.hidden = false; render(); clearInterval(timer); timer = setInterval(() => { if (!ov || ov.hidden) return clearInterval(timer); if ((tab === "boet" || tab === "breed" || tab === "birds") && !(ov && ov.querySelector(".egg-name-in:focus"))) render(); }, 1000); }
  function close() { if (ov) ov.hidden = true; clearInterval(timer); refreshMenu(); }
  function fail(r) { toast(err(r)); try { AudioFX.click(); } catch (e) {} }
  function onClick(e) {
    const form = e.target.closest("[data-rename-form]");
    if (e.target.closest(".egg-name-in")) return; // typing in the name field only
    if (form && e.type === "submit") e.preventDefault();
    const btn = e.target.closest("button"); if (!btn || btn.disabled) return;
    try { AudioFX.click(); } catch (er) {}
    const ds = btn.dataset;
    if (ds.close != null) return close();
    if (ds.tab) { tab = ds.tab; armed = null; sel = []; renameId = null; return render(); }
    if (ds.start) { const r = E.boet.startHatch(ds.start); if (!r.ok) fail(r); else toast(t("boet_toast_start", { t: fmtLeft(r.dur) })); return render(); }
    if (ds.cancel != null) { if (!isArmed("c" + ds.cancel)) { arm("c" + ds.cancel); return render(); } armed = null; const r = E.boet.cancelHatch(+ds.cancel); if (!r.ok) fail(r); else toast(t("boet_toast_cancel")); return render(); }
    if (ds.claim != null) { const r = E.boet.claim(+ds.claim); if (!r.ok) { fail(r); return render(); } render(); return reveal(r.bird, r.egg); }
    if (ds.equip) { const r = E.look.equip(ds.equip); if (!r.ok) fail(r); else { applyLook(); toast(t("boet_toast_equip", { name: E.birdLabel(r.bird) })); } return render(); }
    if (ds.unequip != null) { E.look.unequip(); applyLook(); toast(t("boet_toast_unequip")); return render(); }
    if (ds.sell) {
      if (!isArmed("s" + ds.sell)) { const q = E.sell.quote(ds.sell); if (!q.ok) { fail(q); return render(); } arm("s" + ds.sell); return render(); }
      armed = null; const r = E.sell.confirm(ds.sell); if (!r.ok) fail(r); else { toast(t("boet_toast_sold", { n: r.price })); try { Econ.refreshFeatherUI(); } catch (e) {} } return render();
    }
    if (ds.release) { if (!isArmed("r" + ds.release)) { arm("r" + ds.release); return render(); } armed = null; const r = E.boet.release(ds.release); if (!r.ok) fail(r); else { applyLook(); toast(t("boet_toast_release")); } return render(); }
    if (ds.rename) { renameId = ds.rename; return render(); }
    if (ds.renameCancel != null) { renameId = null; return render(); }
    if (ds.renameSave) {
      const inp = ov.querySelector(".egg-name-in"); const r = E.boet.rename(ds.renameSave, inp ? inp.value : "");
      if (!r.ok) { fail(r); return render(); }
      renameId = null; toast(t("boet_toast_renamed", { name: r.name })); try { Econ.refreshFeatherUI(); } catch (e) {} return render();
    }
    if (ds.display) {
      if (!isArmed("disp" + ds.display)) { arm("disp" + ds.display); return render(); }
      armed = null; const r = E.boet.unlockDisplay(+ds.display); if (!r.ok) fail(r); else { toast(t("boet_toast_display", { n: r.cap })); try { Econ.refreshFeatherUI(); } catch (e) {} }
      return render();
    }
    if (ds.decorUnlock) {
      if (!isArmed("d" + ds.decorUnlock)) { arm("d" + ds.decorUnlock); return render(); }
      armed = null; const r = E.decor.unlock(ds.decorUnlock); if (!r.ok) fail(r); else { toast(t("boet_toast_decor_buy")); try { Econ.refreshFeatherUI(); } catch (e) {} }
      return render();
    }
    if (ds.decorOn) { const r = E.decor.place(ds.decorOn); if (!r.ok) fail(r); else toast(t("boet_toast_decor")); return render(); }
    if (ds.decorOff) { const r = E.decor.remove(ds.decorOff); if (!r.ok) fail(r); else toast(t("boet_toast_decor_off")); return render(); }
    if (ds.pick) { const i = sel.indexOf(ds.pick); if (i >= 0) sel.splice(i, 1); else { if (sel.length >= 2) sel.shift(); sel.push(ds.pick); } armed = null; return render(); }
    if (ds.breed != null) { if (!isArmed("b")) { arm("b"); return render(); } armed = null; const r = E.breed.start(sel[0], sel[1]); if (!r.ok) fail(r); else { sel = []; toast(t("boet_toast_breed", { t: fmtLeft(r.dur) })); } return render(); }
    if (ds.bclaim != null) { const r = E.breed.claim(); if (!r.ok) fail(r); else toast(t("boet_toast_begg", { egg: E.eggName(r.egg.type) })); return render(); }
  }

  /* ---------- hatch reveal (kistscenens stil; ärlig: fågeln är redan bestämd) ---------- */
  function reveal(bird, egg) {
    injectCss(); if (rv) rv.remove();
    const r = bird.dna.r, col = E.RARITY_COL[r], rm = reduced(), hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")"; };
    rv = document.createElement("div"); rv.id = "eggRv"; rv.setAttribute("role", "dialog"); rv.setAttribute("aria-label", t("boet_reveal"));
    rv.style.cssText = "--tA:" + hexA(col, 0.5) + ";--tR:" + hexA(col, 0.12) + ";--tM:" + hexA(col, 0.85) + ";--fc:" + col + ";--rc:" + col + ";--rcA:" + hexA(col, 0.5);
    let motes = ""; if (!rm) for (let i = 0; i < 14; i++) motes += '<i class="egrv-mote" style="left:' + (4 + i * 6.8).toFixed(1) + "%;--s:" + (6 + (i * 7) % 10) + "px;--d:" + (7 + (i * 3) % 6) + "s;--dl:-" + (i * 0.9).toFixed(1) + 's"></i>';
    rv.innerHTML = '<div class="egrv-bg"></div><div class="egrv-rays"></div><div>' + motes + '</div><div class="egrv-vig"></div><div class="egrv-flash"></div>' +
      '<div class="egrv-top"><span class="egrv-title">' + esc(E.eggName(egg.type)) + '</span><span class="egrv-sp"></span><button class="egrv-skip" data-skip>' + t("boet_skip") + '</button></div>' +
      '<div class="egrv-egg' + (rm ? "" : " drop") + '" data-tapegg>' + eggSvg(egg.type, 150) + "</div>" +
      '<div class="egrv-prompt"><b>' + t("boet_tap") + '</b><div class="egrv-pips"><i class="egrv-pip"></i><i class="egrv-pip"></i><i class="egrv-pip"></i></div></div>' +
      '<div class="egrv-card"><span class="egrv-ban">' + esc(E.rarityName(r)) + "</span><div>" + birdArt(bird, 170) + '</div><div class="egrv-name">' + esc(E.birdLabel(bird)) + "</div>" +
      '<div class="egrv-dna">' + E.dnaLines(bird.dna).map(([k, v]) => "<span>" + esc(k) + "</span><b>" + esc(v) + "</b>").join("") + "</div>" +
      '<p class="egrv-honest">' + t("boet_honest") + '</p><button class="egg-btn" data-collect style="width:100%">' + t("boet_collect") + '</button></div>';
    document.body.appendChild(rv);
    let taps = 0, done = false;
    const card = rv.querySelector(".egrv-card"), eg = rv.querySelector(".egrv-egg"), pr = rv.querySelector(".egrv-prompt"), fl = rv.querySelector(".egrv-flash"), sk = rv.querySelector("[data-skip]");
    const show = () => { if (done) return; done = true; pr.style.opacity = 0; eg.classList.add("gone"); if (!rm) { fl.classList.remove("go"); void fl.offsetWidth; fl.classList.add("go"); } sk.hidden = true; setTimeout(() => card.classList.add("on"), rm ? 0 : 260); try { AudioFX.click(); } catch (e) {} };
    rv.addEventListener("click", ev => {
      if (ev.target.closest("[data-collect]")) { rv.remove(); rv = null; render(); refreshMenu(); return; }
      if (ev.target.closest("[data-skip]")) return show();
      if (done) return;
      taps++; rv.querySelectorAll(".egrv-pip").forEach((p, i) => p.classList.toggle("on", i < taps));
      if (!rm) { eg.classList.remove("wob"); void eg.offsetWidth; eg.classList.add("wob"); }
      if (taps === 2) eg.innerHTML = eggSvg(egg.type, 150, { crack: true });
      try { AudioFX.click(); } catch (e) {}
      if (taps >= 3) show();
    });
    return { el: rv, show, get state() { return done ? "card" : "egg:" + taps; } };
  }
  function refreshMenu() {
    try {
      const btn = document.getElementById("eggBtn"); if (!btn) return;
      const title = btn.querySelector(".dw2-wtitle"); if (title) title.textContent = t("boet_tile_title");
      const st = E.boet.state(), ready = st.slots.filter(s => s.ready).length, run = st.slots.filter(s => s.egg && !s.ready).length, sub = btn.querySelector("small");
      if (sub) sub.textContent = ready ? t("boet_tile_ready", { n: ready }) : run ? t("boet_tile_hatching", { n: run }) : st.inv.length ? t("boet_tile_inv", { n: st.inv.length }) : t("boet_tile_sub");
      btn.classList.toggle("ready", ready > 0);
    } catch (e) {}
  }
  /* look: the equipped Boet bird becomes the Tornis palette "boet" (presentation only: S.birdSkin + IDENTITY.BIRD_PAL; hitbox/sim untouched) */
  const _skin = Econ.skin, _equipBird = Econ.equipBird;
  try { if (typeof VARIANT_INDEX === "object" && VARIANT_INDEX.tornis && !VARIANT_INDEX.boet) VARIANT_INDEX.boet = VARIANT_INDEX.tornis; } catch (e) {} // 3D rig: Tornis swift body (D10)
  function applyLook() {
    try {
      const c = E.look.current();
      if (c && window.IDENTITY) { IDENTITY.BIRD_PAL.boet = c.pal; S.birdSkin = "boet"; }
      else if (S.birdSkin === "boet") S.birdSkin = _skin.call(Econ);
    } catch (e) {}
  }
  Econ.skin = function () { try { const c = E.look.current(); if (c && window.IDENTITY) { IDENTITY.BIRD_PAL.boet = c.pal; return "boet"; } } catch (e) {} return _skin.apply(this, arguments); };
  Econ.equipBird = function () { const ok = _equipBird.apply(this, arguments); if (ok) { try { if (E.look.current()) E.look.unequip(); } catch (e) {} } return ok; };
  /*@@WIRE@@*/
  function wire() {
    injectCss();
    const wides = document.querySelector("#menuOv .dw2-wides");
    if (wides && !document.getElementById("eggBtn")) {
      const b = document.createElement("button"); b.type = "button"; b.id = "eggBtn"; b.className = "dw2-wide egg-wide";
      b.innerHTML = eggSvg("himmel", 28) + '<span class="dw2-wtxt"><b class="dw2-wtitle">' + t("boet_tile_title") + '</b><small class="dw2-wsub">' + t("boet_tile_sub") + "</small></span>";
      b.addEventListener("click", ev => { ev.preventDefault(); try { AudioFX.click(); } catch (er) {} open("boet"); });
      wides.appendChild(b);
    }
    applyLook(); refreshMenu(); setInterval(refreshMenu, 30000);
  }
  wire();
  try {
    const _setLang = I18N.setLang.bind(I18N);
    I18N.setLang = function (l) { const r = _setLang(l); try { refreshMenu(); if (ov && !ov.hidden) render(); } catch (e) {} return r; };
  } catch (e) {}
  E.openUI = open; E.reveal = reveal;
  /* evidence/demo helper (dist-test only: screenshots; this browser's own pfb_eggs_v1, never a purchase) */
  E.__demoSeed = function () {
    if (!(window.GAME_BUILD && GAME_BUILD.testHooks === true)) return false;
    E.sources.weeklyQuestEgg(); E.sources.eventEgg("jul", 2026); E.sources.passFreeStep("demo", 20); E.sources.passFreeStep("demo", 45);
    for (let i = 0; i < 60 && E.load().inv.length < 6; i++) E.sources.chestDraw("master", "demo" + i);
    return true;
  };
  return { open, close, refreshMenu, reveal, toast, render, applyLook, get tab() { return tab; } };
})();
try { if (window.DWEggs && DWEggs.enabled) DWEggs.ui = EggUI; } catch (e) {}
/* Utan flaggan: MODES_ON = false, modesRunEnd() returnerar false, inga wrappers, inga skript laddas ⇒ spelet är oförändrat.
   Logik: src/modes-core.js (window.DWModesCore). Nät: src/modes-net.js. Stil: src/modes-styles.js. QR: src/vendor-qrcode.js (MIT).
   Fysik/RNG rörs aldrig: alla lägen kör befintliga banor/Oändligt med befintliga frön; omspelning sker med Sim (sim-core). */
const MODES_ON = (() => { try { return /[?&]modes=1\b/.test(location.search) || (window.SafeStorage && SafeStorage.get("pfb_modes_flag") === "1"); } catch (e) { return false; } })();
function modesRunEnd(cleared) { if (!MODES_ON) return false; try { return !!Modes.runEnd(cleared); } catch (e) { console.warn("[modes] runEnd", e); return false; } }
const Modes = (() => {
  const api = { on: MODES_ON, runEnd() { return false; } };
  if (!MODES_ON) return api;
  const KEY = "pfb_modes_v1", SIM_SHA = "fab8c2507273a8028b7da7d3f183ff7b06ffbd2bfbfa10f55193df5be69fda80";
  const qs = (() => { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(""); } })();
  const SERVER = (() => { const u = qs.get("modesrv"); return u && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u) ? u : null; })(); // bara lokal mockserver i denna fas
  const DEMO = qs.get("modesdemo") === "1";
  let C = null, NET = null, ROOM = null;
  function loadScripts(list) {
    return list.reduce((p, src) => p.then(() => new Promise((res, rej) => {
      if (document.querySelector('script[data-mo="' + src + '"]')) return res();
      const s = document.createElement("script"); s.src = src; s.dataset.mo = src; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s);
    })), Promise.resolve());
  }
  let Boards = null; // topplisteadapter (src/modes-adapter.js): lokal tavla + ev. lokal testserver; spelet pratar aldrig direkt med en server
  const ready = loadScripts(["src/modes-core.js", "src/modes-net.js", "src/modes-room.js", "src/modes-adapter.js", "src/modes-styles.js"]).then(() => { C = window.DWModesCore; NET = window.DWModesNet; ROOM = window.DWModesRoom; injectCss(); makeBoards(); refreshRemote(); });
  function makeBoards() {
    const A = window.DWModesAdapter; let remote = null;
    try { if (SERVER) remote = A.createHttpAdapter(C, SERVER); } catch (e) { remote = null; }
    Boards = A.createBoards(C, A.createLocalAdapter(C, { load: () => D.board, save: d => { D.board = d; save(); } }), remote);
    rollSeason();
  }
  function rollSeason() { // ny säsong ⇒ rankingpoäng halveras (högst Guld III), motståndarräknaren nollas (STANDARD 28 dagar; Martin kan ändra)
    const cur = C.seasonOf(today()), R = D.ranked;
    if (R.season && R.season !== cur) { R.pts = C.seasonReset(R.pts); R.opp = {}; }
    if (R.season !== cur) { R.season = cur; save(); }
  }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const today = () => C.stockholmDay(Date.now());
  const click = () => { try { AudioFX.click(); } catch (e) {} };

  /* ---------- egen sparfil (huvudsparfilen skrivs aldrig) ---------- */
  function fresh() { return { v: 1, player: "p" + ((Math.random() * 4294967296) >>> 0).toString(36) + Date.now().toString(36).slice(-4), board: {}, journey: null, claims: {},
    chests: [], titles: [], frames: [], ranked: { pts: 0, season: null, opp: {} }, remote: null, friends: [] }; }
  function load() { try { const d = JSON.parse(SafeStorage.get(KEY) || "null"); if (d && d.v === 1 && d.player) return Object.assign(fresh(), d); } catch (e) {
    try { SafeStorage.set(KEY + "_corrupt", SafeStorage.get(KEY) || ""); } catch (e2) {} } return fresh(); }
  let D = load();
  function save() { try { SafeStorage.set(KEY, JSON.stringify(D)); } catch (e) {} }
  function myName() { try { if (window.QP && QP.enabled) { const p = QP.profileView(); if (p && p.name) return p.name; } } catch (e) {} return "Du"; }

  /* ---------- omspelning med Sim (samma kod som validatorn) ---------- */
  function quiet(fn) { // omspelningar får aldrig röra presentationslager (kryp, spöke, dagens markeringar)
    const c = window.Creeps, g = window.GapsSocial, dly = Daily.onPassed, tr = Daily.track;
    try { window.Creeps = null; } catch (e) {} try { window.GapsSocial = null; } catch (e) {}
    Daily.onPassed = () => {}; Daily.track = () => {};
    try { return fn(); } finally { try { window.Creeps = c; } catch (e) {} try { window.GapsSocial = g; } catch (e) {} Daily.onPassed = dly; Daily.track = tr; }
  }
  function simBegin(spec) {
    const m0 = S.mode;
    if (spec.mode === "classic" || spec.mode === "sky") S.mode = spec.mode;
    if (spec.kind === "daily") { const info = Daily.info(spec.date, spec.salt); Sim.begin(info.seed, info.dl, 800); Daily.apply(info); }
    else if (spec.kind === "endless") { Sim.begin(spec.seed >>> 0, 1, 800); S.runMode = "endless"; S.diff = 1; S.level = 0; S.cfg = endlessCfg(0); window.RNG.reset(spec.seed >>> 0); }
    else Sim.begin(spec.seed >>> 0, spec.level | 0, 800, spec.tier || 1);
    return m0;
  }
  function gradeAt(ob) {
    try {
      const mod = window.OBSTACLES[ob.fam]; if (!(Number.isFinite(ob.gapY) && Number.isFinite(ob.gap))) return 0;
      const g = mod && mod.gapNow ? mod.gapNow(ob) : { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 };
      let c = (g.top + g.bot) / 2, gap = g.bot - g.top;
      if (ob.gapY2 != null && Math.abs(S.bird.y - ob.gapY2) < Math.abs(S.bird.y - c)) { c = ob.gapY2; gap = ob.gap2 || gap; }
      return Number.isFinite(c) && gap > 0 ? C.precisionGrade(S.bird.y - c, gap) : 0;
    } catch (e) { return 0; }
  }
  /* spec: {kind:"level"|"endless"|"daily", seed, level, tier, date, salt, mode}. steps = flaxens fysikstegsindex, eller opts.policy(S,t). */
  function simRun(spec, steps, opts) {
    const o = opts || {}, set = steps ? new Set(steps) : null, pol = o.policy || null, rec = [], maxT = o.maxT || C.LOG.MAX_TICKS;
    return quiet(() => {
      const m0 = simBegin(spec); if (o.target) S.cfg.target = o.target;
      const mid = new WeakSet(), trace = o.trace ? [] : null; let t = 0, prec = 0, res;
      try {
        for (; t < maxT && !S.simResult && S.state === "playing"; t++) {
          let f = set ? set.has(t) : !!pol(S, t);
          if (pol && f) { const w = rec.filter(x => x > t - 120).length; if (w >= 14) f = false; else rec.push(t); } // botar följer samma tryckregel som människor
          Sim.tick(f); if (trace) trace.push(Math.round(S.bird.y * 10) / 10);
          for (const ob of S.pipes) if (!mid.has(ob) && S.bird.x >= ob.x + ob.w / 2) { mid.add(ob); prec += gradeAt(ob); }
          if (o.cap && S.score >= o.cap) break;
        }
        res = { result: S.simResult || (t >= maxT ? "timeout" : "alive"), passed: S.score | 0, ticks: t, hash: Sim.hash(), precision: prec, kryp: 0 };
      } finally { Sim.end(); S.mode = m0; }
      res.points = C.points(res.passed, res.precision, 0); if (pol) res.steps = rec; if (trace) res.trace = trace;
      return res;
    });
  }
  function seedBound(log) { // fritt frö duger inte på bundna tavlor: dagens bana och banans eget frö räknas om här, aldrig från klienten
    const sp = log.spec || {};
    try {
      if (sp.kind === "daily") { const info = Daily.info(sp.date); return !!info && (info.seed >>> 0) === (sp.seed >>> 0) && info.salt === sp.salt; }
      if (sp.kind === "level") return (levelConfig(sp.level | 0, { tier: sp.tier || 1 }).seed >>> 0) === (sp.seed >>> 0);
    } catch (e) { return false; }
    return true;
  }
  function verifyLog(log) {
    const s = C.sanity(log); if (!s.ok) return { ok: false, why: s.why };
    if (!seedBound(log)) return { ok: false, why: ["seed-binding"] };
    const r = simRun(log.spec, log.steps, { maxT: Math.min(C.LOG.MAX_TICKS, (log.ticks | 0) + 2) });
    const okRes = (r.result === "clear") === !!log.cleared && r.passed === (log.score | 0) && r.ticks === (log.ticks | 0);
    return Object.assign(r, { ok: okRes, why: okRes ? [] : ["replay-mismatch"] });
  }

  /* ---------- inspelning av live-rundor (flax per fysiksteg; samma konvention som Dagens bana-kvittot) ---------- */
  const Rec = { on: false, base: 0, steps: [], spec: null, continued: false, endTicks: null, result: null };
  function specFromLive() {
    if (S.runMode === "daily" && S.dailyInfo) return { kind: "daily", date: S.dailyInfo.date, salt: S.dailyInfo.salt, seed: S.runSeed >>> 0, level: S.level | 0, tier: 1, mode: S.mode };
    if (S.runMode === "endless") return { kind: "endless", seed: S.runSeed >>> 0, level: 0, tier: 1, mode: S.mode };
    return { kind: "level", seed: S.runSeed >>> 0, level: S.level | 0, tier: S.currentTier || window.ACTIVE_LEVEL_TIER || 1, mode: S.mode };
  }
  const _startPlaying = startPlaying;
  startPlaying = function () {
    const wasReady = S.state === "ready", cont = !!S.continueReady, okMode = S.runMode === "adventure" || S.runMode === "endless" || S.runMode === "daily";
    if (wasReady && !cont && okMode) { // fast startläge ⇒ rundan kan spelas upp exakt (som Dagens bana); startflaxet inne i startPlaying spelas in som steg 0
      S.bird.y = S.H * 0.44; S.bird.vy = 0; S.bird.rot = 0; S.camX = 0;
      Rec.on = true; Rec.base = S.liveStep | 0; Rec.steps = []; Rec.spec = specFromLive(); Rec.continued = false; Rec.endTicks = null; Rec.result = null;
    }
    const r = _startPlaying.apply(this, arguments);
    if (wasReady && !cont && okMode && S.state !== "playing") Rec.on = false;
    if (wasReady && S.state === "playing") {
      if (cont) Rec.continued = true;
      else if (!okMode) Rec.on = false;
      if (S.modesRun && S.modesRun.event) applyVisual(S.modesRun.event);
    }
    return r;
  };
  const _flap = flap;
  flap = function () {
    if (Rec.on && S.state === "playing" && !(S.flapLock > 0)) {
      const t = (S.liveStep | 0) - Rec.base;
      if (!Rec.steps.length || t > Rec.steps[Rec.steps.length - 1]) { Rec.steps.push(t); if (Race.sess && Race.live) Race.sess.flap(t); }
    }
    return _flap.apply(this, arguments);
  };
  const _gameOver = gameOver;
  gameOver = function (hitGround) {
    if (Rec.on && S.state === "playing" && !S.simMode && Rec.endTicks == null) { Rec.endTicks = (S.liveStep | 0) - Rec.base; Rec.result = hitGround ? "crash-ground" : "crash"; }
    return _gameOver.apply(this, arguments);
  };
  const _levelClear = levelClear;
  levelClear = function () {
    if (Rec.on && S.state === "playing" && !S.simMode && Rec.endTicks == null) { Rec.endTicks = (S.liveStep | 0) - Rec.base; Rec.result = "clear"; }
    return _levelClear.apply(this, arguments);
  };
  const _showMenu = showMenu;
  showMenu = function () { // lämnar man en resa mitt i en bana räknas det som krasch (inget gömställe för osäkrade kistor)
    try {
      const J = D.journey;
      if (S.modesRun && S.modesRun.kind === "journey" && J && J.status === "flying") {
        if (S.state === "ready") { J.status = "rest"; } else { C.hcCrash(J); submitJourney(J); }
        save();
      }
      if (Race.live) Race.abort("meny");
    } catch (e) {}
    S.modesRun = null; clearVisual();
    return _showMenu.apply(this, arguments);
  };

  function buildLog(cleared) {
    const board = (S.modesRun && S.modesRun.board) || (Rec.spec.kind === "daily" ? "daily" : Rec.spec.kind === "endless" ? "endless" : "level");
    return { v: 1, fmt: "dipwing-run-log", board, spec: Rec.spec, seed: Rec.spec.seed >>> 0, steps: Rec.steps.slice(), ticks: Rec.endTicks == null ? 0 : Rec.endTicks,
      score: S.score | 0, cleared: !!cleared, continued: !!Rec.continued, player: D.player, name: myName(), country: "SE", build: window.GAME_VERSION || "?", at: Date.now() };
  }
  api.last = null;
  api.runEnd = function (cleared) {
    if (!Rec.on || !C) { // en Hardcore-bana som inte kunde spelas in får aldrig hoppa över rastplatsen: den räknas som overifierad (resan slutar), aldrig som fri passage
      const m0 = S.modesRun; if (C && m0 && m0.kind === "journey" && D.journey && D.journey.status === "flying") return journeyEnd(cleared, null, { ok: false });
      return false;
    }
    Rec.on = false;
    const log = buildLog(cleared);
    const v = log.continued ? { ok: false, why: ["continued"] } : verifyLog(log);
    api.last = { log, v };
    if (v.ok && log.board !== "hardcore" && !S.modesRun?.noBoard) {
      Boards.submit(log, v).then(r => { api.lastSubmit = r; for (const k in lbCache) delete lbCache[k]; renderIfOpen(); }).catch(() => {});
    }
    if (Race.live) { Race.onLocalEnd(log, v); return true; }
    const mr = S.modesRun;
    if (mr && mr.kind === "journey") return journeyEnd(cleared, log, v);
    if (mr && mr.kind === "event") return eventEnd(cleared, log, v);
    if (mr && mr.kind === "weekly") S.modesRun = null; // veckoturneringen visar Oändligt-resultatet som vanligt
    return false;
  };
  function interceptClear() {
    Econ.flush();
    try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {}
    S.state = "gameover"; hud.hidden = true; AudioFX.fanfare(); confetti(); tutorial.hidden = true;
  }
  function interceptCrash() { try { if (window.SaveV2 && SaveV2.finishRunWalletKeys && Econ.runId) SaveV2.finishRunWalletKeys(Econ.runId); } catch (e) {} hud.hidden = true; }

  /* ---------- Hardcore-resan ---------- */
  function startJourney(fresh) {
    let J = D.journey;
    if (fresh || !J || J.status === "over" || J.status === "cashed") { J = D.journey = C.hcNew({ id: "j" + Date.now().toString(36), now: Date.now(), player: D.player }); J.status = "flying"; }
    else if (J.status === "paused" || J.status === "rest") C.hcChoose(J, J.status === "paused" ? "resume" : "continue");
    else J.status = "flying";
    save(); journeyLevel(J.level);
  }
  function journeyLevel(level) {
    closeAll(); S.modesRun = { kind: "journey", board: "hardcore" };
    const cs = C.hcCourse(level); // efter bana 200 börjar nästa varv på bana 1 med nästa ★-nivå (samma exploitgranskade banor)
    hideAll(); showReady(cs.level, undefined, cs.tier, true); S.modesRun = { kind: "journey", board: "hardcore" };
    try { $("readyPill").textContent = "Hardcore-resan · bana " + D.journey.level + " · ett liv"; } catch (e) {}
  }
  function journeyEnd(cleared, log, v) {
    const J = D.journey; if (!J) return false;
    if (v.ok) { (J.chain = J.chain || []).push(log); } // bevis för tavlan (bara omspelade rundor)
    if (cleared) {
      interceptClear();
      if (!v.ok) { C.hcCrash(J); submitJourney(J); save(); setTimeout(() => showResult("over", { why: "Rundan kunde inte verifieras" }), 900); return true; }
      const week = C.isoWeek(today()); const r = C.hcClear(J, week, D.claims, null);
      for (const t of J.earnedTitles) if (!D.titles.includes(t)) D.titles.push(t);
      for (const ms of C.HC.MILESTONES) if (r.newly.includes(ms.id) && ms.frame && !D.frames.includes(ms.frame)) D.frames.push(ms.frame);
      save(); setTimeout(() => showRest(r), 1000); return true;
    }
    interceptCrash(); const r = C.hcCrash(J); submitJourney(J); save(); showResult("over", r); return true;
  }
  function submitJourney(J) { // varje bana är en egen omspelad logg; kedjan (bana 1..n i följd) skickas som ett bevis
    const chain = (J.chain || []).slice(); if (!chain.length || !chain.some(l => l.cleared)) return;
    Boards.submitJourney(chain, { ok: true }).then(r => { api.lastJourneySubmit = r; for (const k in lbCache) delete lbCache[k]; renderIfOpen(); }).catch(() => {});
  }
  function cashOut() {
    const J = D.journey, week = C.isoWeek(today()); const r = C.hcChoose(J, "cashout");
    if (r.ok) { for (const b of r.paid) { D.chests.push({ chest: b.chest, from: "hardcore-" + b.id, week: b.week, at: Date.now() }); (D.claims[b.week] = D.claims[b.week] || []).push(b.id); }
      submitJourney(J); save(); }
    return r;
  }

  /* ---------- eventlägen ---------- */
  function remoteCfg() { return (D.remote && C.validateRemote(D.remote).ok) ? D.remote : C.DEFAULT_REMOTE; }
  async function refreshRemote() { // fjärrkonfig (eventrotation m.m.) via adaptern; vitlistad av validateRemote, annars behålls standardvärdena
    if (!Boards || !Boards.remote) return false;
    try { const cfg = await Boards.config(); if (!cfg) return false; const v = C.validateRemote(cfg); if (v.ok) { D.remote = cfg; save(); renderIfOpen(); return true; } } catch (e) {}
    return false;
  }
  function todayEvent() { const ev = C.activeEvent(today(), remoteCfg()); if (!ev) return null; const course = C.eventCourse(today(), ev, window.DipwingLevelData); return course ? { ev, course } : null; }
  function startWeekly() { hideAll(); S.modesRun = { kind: "weekly", board: "weekly" }; showEndless(C.SEEDS.weekly(C.isoWeek(today()))); S.modesRun = { kind: "weekly", board: "weekly" }; }
  function startEvent() {
    const te = todayEvent(); if (!te) return;
    closeAll(); hideAll(); S.modesRun = { kind: "event", board: "level", event: te.ev.id, noBoard: false };
    showReady(te.course.level, undefined, 1); S.modesRun = { kind: "event", board: "level", event: te.ev.id };
    try { $("readyPill").textContent = te.ev.ico + " " + te.ev.sv + " · samma bana för alla i dag"; } catch (e) {}
  }
  function eventEnd(cleared, log, v) { if (cleared) interceptClear(); else interceptCrash(); clearVisual(); setTimeout(() => showResult("event", { cleared, v, log }), cleared ? 1000 : 0); return true; }
  let visual = null; const flies = [];
  function applyVisual(id) { visual = id; document.body.classList.toggle("mo-mirror", id === "mirror"); }
  function clearVisual() { visual = null; document.body.classList.remove("mo-mirror"); }
  function drawDark(ctx) {
    const maxSp = (S.cfg && S.cfg.speed ? S.cfg.speed * (1 + (S.cfg.ramp || 0)) : 200), R = C.darkLightPx(maxSp);
    const cx = S.bird.x + R * 0.45, cy = S.bird.y, top = (S.camY || 0) - 60, h = (S.viewH || 800) + 120;
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R * 1.05);
    g.addColorStop(0, "rgba(6,9,28,0)"); g.addColorStop(1, "rgba(6,9,28,0.86)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.rect(-600, top, S.W + 1200, h); ctx.arc(cx, cy, R * 1.05, 0, Math.PI * 2, true); ctx.fill("evenodd");
    ctx.fillStyle = "rgba(6,9,28,0.86)"; ctx.beginPath(); ctx.rect(-600, top, S.W + 1200, h); ctx.arc(cx, cy, R * 1.05, 0, Math.PI * 2, true); ctx.fill("evenodd");
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.05, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    // eldflugor markerar nästa två luckors kanter (aldrig hinderkroppar) ⇒ man ser alltid vart man ska
    const rm = reducedMotion(), tt = S.time || 0; let n = 0;
    ctx.globalCompositeOperation = "lighter";
    for (const ob of S.pipes) {
      if (ob.x + ob.w < S.bird.x - 10 || n >= 2 || !Number.isFinite(ob.gapY) || !Number.isFinite(ob.gap)) continue; n++;
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1, ph = i * 1.7 + ob.x * 0.01;
        const fx = ob.x + ob.w * (0.15 + 0.7 * ((i >> 1) / 2)) + (rm ? 0 : Math.sin(tt * 2 + ph) * 4), fy = ob.gapY + side * (ob.gap / 2 - 8) + (rm ? 0 : Math.cos(tt * 3 + ph) * 3);
        const gl = ctx.createRadialGradient(fx, fy, 0, fx, fy, 22); gl.addColorStop(0, "rgba(255,240,140,0.95)"); gl.addColorStop(0.25, "rgba(220,255,120,0.55)"); gl.addColorStop(1, "rgba(160,255,100,0)");
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(fx, fy, 22, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawStorm(ctx) {
    const rm = reducedMotion(), tt = S.time || 0, top = (S.camY || 0);
    ctx.save(); ctx.strokeStyle = "rgba(210,225,255,0.35)"; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let i = 0; i < 46; i++) { const sx = ((i * 97.3 + (rm ? 0 : tt * 520)) % (S.W + 200)) - 100, sy = top + ((i * 53.7 + (rm ? 0 : tt * 380)) % (S.viewH || 800));
      ctx.moveTo(sx, sy); ctx.lineTo(sx - 18, sy + 10); }
    ctx.stroke(); ctx.fillStyle = "rgba(30,40,70,0.18)"; ctx.fillRect(-600, top - 40, S.W + 1200, (S.viewH || 800) + 80); ctx.restore();
  }
  function drawGhost(ctx) {
    if (!Race.sess) return;
    const t = (S.liveStep | 0) - Rec.base, g = Race.sess.ghost(t); if (!g || g.lvl != null && g.lvl !== Race.myLvl) return;
    if (Race.live) { (Race.samples = Race.samples || []).push([g.t, g.y, g.extrap ? 1 : 0]); if (Race.samples.length > 4000) Race.samples.shift(); }
    const x = S.bird.x + ((g.camX || 0) - S.camX), y = g.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    ctx.save(); ctx.globalAlpha = g.alive === false ? 0.25 : 0.62;
    ctx.fillStyle = "#ff6b4a"; ctx.strokeStyle = "#1a1433"; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(x, y, 15, 10.5, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 8, y - 2, 3, 0, Math.PI * 2); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.globalAlpha = 0.95; ctx.font = "800 13px Nunito, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(10,14,40,.85)"; ctx.lineWidth = 3;
    const label = (Race.peerName || "Rival") + " · " + (g.score | 0); ctx.strokeText(label, x, y - 18); ctx.fillText(label, x, y - 18);
    ctx.restore();
  }
  window.DWModesDraw = function (ctx) { // anropas av 70-render (bara med flaggan); presentation, aldrig fysik
    if (!C) return;
    if (Race.live && S.state === "playing" && Race.sess) {
      const t = (S.liveStep | 0) - Rec.base;
      Race.sess.state({ t, y: Math.round(S.bird.y * 10) / 10, vy: Math.round(S.bird.vy), camX: Math.round(S.camX * 10) / 10, speed: Math.round(S.curSpeed || 0), score: S.score | 0, alive: true, lvl: Race.myLvl });
    }
    if (Race.sess && (S.state === "playing" || S.state === "dying")) drawGhost(ctx);
    if (visual === "dark" && S.state !== "menu") drawDark(ctx);
    if (visual === "storm") drawStorm(ctx);
  };

  /* ---------- multiplayer (wifi/QR, ingen server) ---------- */
  const Race = { tr: null, sess: null, role: null, mode: "race", live: false, spec: null, myLvl: 0, peerName: null, status: "", round: 0, results: [], ranked: false,
    abort(why) { this.live = false; this.status = "Avbrutet (" + why + ")"; },
    onLocalEnd(log, v) {
      const me = { passed: log.score, ticks: log.ticks, crashed: !log.cleared, lvl: this.myLvl, cleared: !!log.cleared, hash: v.hash };
      if (log.cleared) interceptClear(); else interceptCrash();
      this.sess.end(Object.assign({ score: log.score, ticks: log.ticks, cleared: !!log.cleared, spec: log.spec, lvl: this.myLvl }, { ok: v.ok }));
      this.mine = me; this.live = false; this.waitResult();
    },
    waitResult() {
      const s = this.sess; const tick = () => {
        if (!s.remoteEnd && this.sess === s && Lobby.lost) { showResult("lost", { peer: this.peerName }); return; }
        if (!s.remoteEnd) { showResult("wait", { peer: this.peerName, g: s.buf[s.buf.length - 1] }); return void setTimeout(tick, 300); }
        const rem = s.remoteEnd; const ver = simRun(rem.spec || this.spec, rem.steps || [], { maxT: (rem.ticks | 0) + 2 });
        const sameCourse = rem.spec && this.spec && (rem.spec.kind === "endless" ? (rem.spec.seed >>> 0) === (this.spec.seed >>> 0) : (rem.spec.level | 0) === (this.spec.level | 0));
        const remoteOk = !!sameCourse && ver.passed === (rem.score | 0) && ver.ticks === (rem.ticks | 0) && (ver.result === "clear") === !!rem.cleared;
        const theirs = { passed: rem.score | 0, ticks: rem.ticks | 0, crashed: !rem.cleared };
        const res = { judge: C.raceJudge(this.mine, theirs), mine: this.mine, theirs, remoteOk, mode: this.mode };
        if (this.mode === "duo" || this.mode === "duohc") res.duo = C.duoLevel({ me: this.mine.cleared ? "clear" : "crash", peer: rem.cleared ? "clear" : "crash" });
        if (this.ranked && remoteOk && this.mode === "race") {
          const day = today(), opp = this.peerId || "?"; const o = (D.ranked.opp[day] = D.ranked.opp[day] || {});
          const rm = C.rankMatch(D.ranked.pts, this.peerPts | 0, { mePassed: this.mine.passed, oppPassed: theirs.passed }, { sameOppToday: o[opp] | 0 });
          o[opp] = (o[opp] | 0) + 1; D.ranked.pts = Math.max(0, D.ranked.pts + rm.delta); res.rank = rm; save();
        }
        this.results.push(res); api.lastRace = res; showResult("race", res);
      }; tick();
    }
  };
  function sessionFor(tr, role) {
    const prev = Race.tr; if (prev && prev !== tr) { prev.onstate = null; prev.onmessage = null; try { prev.close(); } catch (e) {} } // gammal länk får inte stänga av den nya
    clearInterval(Race.pinger); Race.compatible = false;
    Race.tr = tr; Race.role = role;
    const sess = new NET.Session(tr, { me: D.player, info: { name: myName() === "Du" ? null : myName(), build: window.GAME_VERSION || "?", sim: SIM_SHA, proto: C.MP.PROTO, pts: D.ranked.pts, look: myLook() },
      onEvent: (k, d) => {
        if (k === "hello") { Race.peerName = (d && d.name) || "Kompis"; Race.peerId = sess.peer && sess.peer.id; Race.peerPts = d && d.pts; Race.peerLook = (d && d.look) || null; Race.compatible = d && d.sim === SIM_SHA && d.proto === C.MP.PROTO;
          Race.status = Race.compatible ? "Ansluten till " + Race.peerName : "Olika spelversion – uppdatera båda"; if (Race.compatible) enterLobby(); else renderIfOpen(); }
        if (k === "start") { Lobby.on = false; clearInterval(Lobby.iv); launchRace(sess.started); }
        if (k === "lobby" || k === "kick" || k === "nudge") lobbyMsg(k, d);
        if (k === "chat") { Lobby.bubble = { id: d && d.id, until: Date.now() + 3000 }; renderIfOpen(); setTimeout(renderIfOpen, 3100); }
      } });
    Race.sess = sess; tr.onstate = s => { if (Race.tr !== tr) return; if (s === "open") { sess._helloSent = true; sess.hello(sess.o.info); Race.status = "Kopplar ihop…"; Race.pinger = setInterval(() => sess.ping(), 1000); clockBurst(sess); }
      else if (s === "unstable") Race.status = "Svag anslutning – väntar på " + (Race.peerName || "kompisen") + "…";
      else if (s === "failed" || s === "closed" || s === "disconnected") { Race.status = "Anslutningen bröts"; clearInterval(Race.pinger);
        if (Race.peerName) { Lobby.lost = true; if (!Race.live) { Lobby.on = true; mpView = "lobby"; } if (Room.role === "guest" && Room.code && !Room.leaving()) roomAutoRejoin(); }
        else if (Room.code && tr.err) { const t = ROOM.errText(tr.err, Room.code); Race.status = t; if (Room.role === "guest") { Room.err = t; Room.status = "error"; } } } renderIfOpen(); };
    if ("onpath" in tr) tr.onpath = () => { if (Race.tr !== tr) return; sess.resetClock(); clockBurst(sess); renderIfOpen(); };
    if (tr.state === "open") tr.onstate("open");
    return sess;
  }
  /* klocksynk: en snabb salva pingar direkt när länken öppnas (och när vägen byts), sedan 1/s – start-tiden räknas om med bästa prover */
  function clockBurst(sess) { for (let i = 0; i < 8; i++) setTimeout(() => { try { if (Race.sess === sess) sess.ping(); } catch (e) {} }, i * 110); }
  /* ---------- rum (duo-lobby, pt365u): kort kod + länk/QR, signalering via gratis publik tjänst, se src/modes-room.js ---------- */
  const Room = { role: null, code: "", status: "idle", err: "", ctl: null, gen: 0, typed: "", rejoining: false, n: 0, leaving() { return this._leave; }, _leave: false };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function roomUrl(code) { let u; try { u = new URL(location.href); } catch (e) { return code; } u.hash = ""; ["room", "mp"].forEach(k => u.searchParams.delete(k)); if (!u.searchParams.has("samlad") && !u.searchParams.has("modes")) u.searchParams.set("modes", "1"); u.searchParams.set("room", code); return u.toString(); }
  function roomReset() { Room.gen++; Room._leave = true; try { Room.ctl && Room.ctl.close(); } catch (e) {} Room.ctl = null; const tr = Race.tr; if (tr) { tr.onstate = null; tr.onmessage = null; try { tr.close(); } catch (e) {} }
    clearInterval(Race.pinger); clearInterval(Lobby.iv); Lobby.on = false; Lobby.lost = false; Lobby.counting = false; Race.tr = null; Race.sess = null; Race.peerName = null; Race.compatible = false; Race.status = "";
    Room.code = ""; Room.err = ""; Room.status = "idle"; Room.role = null; Room.rejoining = false; Room._leave = false; }
  async function roomHost() {
    roomReset(); mpMode = "duo"; Race.ranked = false; const gen = ++Room.gen; Room.role = "host"; Room.status = "creating"; mpView = "room-host"; render();
    try { const ctl = await ROOM.host(); if (gen !== Room.gen) { ctl.close(); return; }
      Room.ctl = ctl; Room.code = ctl.code; Room.status = "waiting";
      ctl.onlink = link => { if (gen !== Room.gen) return; sessionFor(link, "host"); };
      ctl.onerror = e => { if (gen !== Room.gen) return; Room.err = ROOM.errText(e); Room.status = "error"; renderIfOpen(); };
    } catch (e) { if (gen !== Room.gen) return; Room.status = "error"; Room.err = ROOM.errText(e); }
    renderIfOpen();
  }
  async function roomJoin(raw) {
    const code = ROOM.normCode(raw); roomReset(); const gen = ++Room.gen; Room.role = "guest"; Room.code = code; Room.typed = code; Room.status = "joining"; mpView = "room-join"; Race.ranked = false;
    if (!ROOM.validCode(code)) { Room.status = "error"; Room.err = ROOM.errText({ code: "badcode" }, code); Room.code = ""; return render(); }
    render();
    try { const link = await ROOM.join(code); if (gen !== Room.gen) { link.close(); return; } Room.status = "connected"; sessionFor(link, "guest"); }
    catch (e) { if (gen !== Room.gen) return; Room.status = "error"; Room.err = ROOM.errText(e, code); Room.code = ""; }
    renderIfOpen();
  }
  async function roomAutoRejoin() {
    if (Room.rejoining) return; Room.rejoining = true; const gen = Room.gen, code = Room.code; let why = "";
    try { for (let i = 1; i <= 6 && gen === Room.gen; i++) {
        while (Race.live && gen === Room.gen) await sleep(1000);
        Race.status = "Återansluter… (" + i + "/6)"; renderIfOpen(); await sleep(i === 1 ? 700 : 2500); if (gen !== Room.gen) break;
        try { const link = await ROOM.join(code); if (gen !== Room.gen) { link.close(); break; } Room.rejoining = false; sessionFor(link, "guest"); return; }
        catch (e) { if (e.code === "nohost" || e.code === "badcode") { why = ROOM.errText(e, code); break; } } } }
    finally { Room.rejoining = false; }
    if (gen === Room.gen) { Room.err = why || "Kunde inte återansluta. Be kompisen kolla att rummet finns kvar."; Race.status = Room.err; renderIfOpen(); }
  }
  async function roomShare() { const url = roomUrl(Room.code); try { await navigator.share({ title: "Dipwing duo", text: "Flyg duo med mig i Dipwing! Rumskod: " + Room.code, url }); } catch (e) {} }
  async function roomCopy(what) { const txt = what === "code" ? Room.code : roomUrl(Room.code); try { await navigator.clipboard.writeText(txt); Race.status = what === "code" ? "Koden kopierad" : "Länken kopierad"; } catch (e) { Race.status = "Markera och kopiera: " + txt; } renderIfOpen(); }
  function connText() { const tr = Race.tr, s = Race.sess; if (!tr || tr.state !== "open") return Lobby.lost ? "● Tappad" : "● Kopplar…"; const rtt = s ? Math.round(s.medianRtt()) : 0; return "● Ansluten" + (rtt ? " · " + rtt + " ms" : "") + (tr.path === "relay" ? " · via server" : tr.path === "rtc" ? " · direkt" : ""); }
  function hostStart(mode, leadMs) {
    if (!Race.sess) return;
    Race.mode = mode || Race.mode; Race.round++;
    const sid = [D.player, Race.peerId || "x"].sort().join("~");
    let spec;
    if (Race.mode === "race") spec = { mode: "race", kind: "endless", seed: C.SEEDS.race(sid, Race.round), level: 0, tier: 1, mode2: S.mode };
    else { const lv = Race.nextLevel || 1; const cfg = levelConfig(lv); spec = { mode: Race.mode, kind: "level", level: lv, tier: 1, seed: (cfg.seed >>> 0) || C.SEEDS.race(sid, lv) }; }
    Race.sess.start(spec, leadMs);
  }
  function launchRace(st) {
    if (!st) return; Race.samples = []; Race.spec = st; Race.mode = st.mode; Race.myLvl = st.level | 0; Race.sess.buf = []; Race.sess.inputs = []; Race.sess.remoteEnd = null; Race.sess.lastStateT = -1;
    closeAll(); hideAll(); hideRest();
    if (st.kind === "endless") { S.modesRun = { kind: "race", board: null, noBoard: true }; showEndless(st.seed); }
    else { showReady(st.level, undefined, 1); }
    S.modesRun = { kind: "race", board: null, noBoard: true };
    try { $("readyPill").textContent = "Multiplayer · " + (C.MP.MODES.find(m => m.id === st.mode) || {}).sv; } catch (e) {}
    const wait = Math.max(0, st.at - performance.now());
    if (wait > 900) countdown(st.at);
    setTimeout(() => { if (S.state === "ready") { Race.live = true; Race.startEpoch = performance.timeOrigin + performance.now(); startPlaying(); if (!Rec.on) Race.live = false; } }, wait);
  }

  /* ---------- lobby före match (Martin t351u) – återanvändbar för alla multiplayerlägen ---------- */
  const Lobby = { on: false, me: false, peer: false, firstReadyAt: null, phase: "idle", lost: false, nudged: false, bubble: null, iv: null, kind: "friends", cfg: {} };
  const QC = ["Hej!", "Lycka till!", "Vänta på mig!", "Kör hårt!", "GG!", "En bana till?"]; // reserv om stor-social saknas (samma fraser finns där)
  function myLook() {
    const L = { bird: "tornis", scarf: null, scarf2: null, hat: null, pet: null, pins: [] };
    try { L.bird = tuEquippedBird() || "tornis"; const eq = tuCosmetics().equipped || {}; const sd = Econ.cosmeticDef("scarf", eq.scarf || "coral"); L.scarf = sd && sd.col || null; L.scarf2 = sd && sd.col2 || null; L.hat = eq.hat || null; } catch (e) {}
    try { if (window.DWPets && DWPets.equipped) L.pet = DWPets.equipped(); } catch (e) {} // hook: review/stor-kryp-pets
    try { if (window.DWSocial && DWSocial.profilePins) L.pins = (DWSocial.profilePins() || []).slice(0, 3); } catch (e) {} // hook: review/stor-social
    return L;
  }
  function avatar(look) { let src = ""; try { const b = look && IDENTITY.BIRD_PAL[look.bird] ? look.bird : "tornis"; src = tornisThumb(b, 72, { scarf: look && look.scarf, scarf2: look && look.scarf2, hat: look && look.hat }); } catch (e) {}
    return src ? '<img alt="" src="' + src + '">' : "🐦"; }
  function pinsHtml(look) { const p = (look && look.pins) || []; return '<div class="mo-pins">' + p.map(x => '<span title="' + esc(x.name || x.id || x) + '">' + (x.svg || esc(x.emoji || "📍")) + "</span>").join("") + "</div>"; }
  function lobbySend() { if (!Race.sess) return; Race.sess.tr.send({ p: C.MP.PROTO, k: "lobby", ready: Lobby.me, mode: Race.role === "host" ? mpMode : undefined, first: Lobby.firstReadyAt != null }, true); }
  function enterLobby() {
    Lobby.on = true; Lobby.lost = false; Lobby.me = false; Lobby.peer = false; Lobby.firstReadyAt = null; Lobby.nudged = false; Lobby.phase = "idle"; Lobby.counting = false;
    mpView = "lobby"; tab = "mp"; clearInterval(Lobby.iv); Lobby.iv = setInterval(lobbyTick, 250);
    if (!Race.live) { if (!ov || ov.hidden) open("mp"); else render(); }
    if (Race.role === "host") lobbySend();
  }
  function lobbyMsg(k, m) {
    if (k === "kick") { Lobby.on = false; clearInterval(Lobby.iv); Race.status = "Värden tog bort dig ur lobbyn"; mpView = "menu"; const tr = Race.tr; Race.peerName = null; setTimeout(() => { try { tr.close(); } catch (e) {} }, 200); return renderIfOpen(); }
    if (k === "nudge") { nudgeMe(); return; }
    if (!Lobby.on && !Race.live) { hideRest(); S.modesRun = null; try { if (S.state !== "menu") showMenu(); } catch (e) {} enterLobby(); }
    if (m.mode && Race.role !== "host" && m.mode !== mpMode) { mpMode = m.mode; Lobby.me = false; lobbySend(); }
    Lobby.peer = !!m.ready; if ((Lobby.peer || Lobby.me) && Lobby.firstReadyAt == null) Lobby.firstReadyAt = Date.now();
    lobbyTick(true);
  }
  function nudgeMe() { try { navigator.vibrate && navigator.vibrate([120, 80, 120]); } catch (e) {} Lobby.nudgeFlash = Date.now(); renderIfOpen(); }
  function toggleReady() { Lobby.me = !Lobby.me; if (Lobby.me && Lobby.firstReadyAt == null) Lobby.firstReadyAt = Date.now(); if (!Lobby.me && !Lobby.peer) Lobby.firstReadyAt = null; lobbySend(); lobbyTick(true); }
  function lobbyTick(force) {
    if (!Lobby.on) return clearInterval(Lobby.iv);
    const st = C.lobbyStatus({ kind: Lobby.kind, firstReadyAt: Lobby.firstReadyAt, players: [{ id: "me", ready: Lobby.me }, { id: "peer", ready: Lobby.peer, gone: Lobby.lost }] }, Date.now(), Lobby.cfg);
    const cn = document.getElementById("moConn"); if (cn) cn.textContent = connText();
    const changed = st.phase !== Lobby.phase; Lobby.phase = st.phase; Lobby.st = st;
    if (st.phase === "go" && Race.role === "host" && !Lobby.counting) return lobbyGo();
    if (st.phase === "nudge" && !Lobby.nudged) { Lobby.nudged = true; if (st.unready.includes("me")) nudgeMe(); }
    if (changed || force) return renderIfOpen();
    const tb = document.getElementById("moLobbyT"); if (tb && st.phase === "timer") { const cfgMs = Lobby.cfg.READY_MS || C.LOBBY.READY_MS; tb.querySelector("i").style.width = Math.max(0, (st.leftMs / cfgMs) * 100) + "%"; const tx = document.getElementById("moLobbyS"); if (tx) tx.textContent = Math.ceil(st.leftMs / 1000) + " s"; }
  }
  function lobbyGo() { if (Lobby.counting || !Race.sess) return; Lobby.counting = true; hostStart(mpMode, (Lobby.cfg.COUNTDOWN_MS || C.LOBBY.COUNTDOWN_MS) + 250); }
  function lobbyKick() { if (Race.role !== "host" || !Race.sess) return; Race.sess.tr.send({ p: C.MP.PROTO, k: "kick" }, true); const tr = Race.tr, who = Race.peerName;
    setTimeout(() => { try { tr.close(); } catch (e) {} }, 400); Lobby.on = false; clearInterval(Lobby.iv); Race.peerName = null; Race.status = (who || "Spelaren") + " togs bort"; mpView = "menu"; renderIfOpen(); }
  function countdown(at) {
    let el = document.getElementById("moCount"); if (!el) { el = document.createElement("div"); el.id = "moCount"; el.setAttribute("aria-live", "assertive"); document.body.appendChild(el); }
    el.hidden = false; let last = null;
    const step = () => { const left = at - performance.now(); const n = left > 0 ? Math.ceil(left / 1000) : 0; const txt = n > 0 ? String(n) : "Kör!";
      if (txt !== last) { last = txt; el.innerHTML = "<span>" + txt + "</span>"; } if (left > -450) requestAnimationFrame(step); else el.hidden = true; };
    requestAnimationFrame(step);
  }
  function renderLobby() {
    const st = Lobby.st || { phase: "idle" }, host = Race.role === "host", bub = Lobby.bubble && Lobby.bubble.until > Date.now() ? Lobby.bubble : null;
    const mode = (C.MP.MODES.find(m => m.id === mpMode) || {}).sv || mpMode, nudgeMine = st.phase === "nudge" && st.unready.includes("me"), nudgePeer = st.phase === "nudge" && st.unready.includes("peer");
    const card = (who, look, name, ready, mine) => '<div class="mo-pl' + (ready ? " ready" : "") + (mine && nudgeMine ? " nudge" : "") + (!mine && Lobby.lost ? " gone" : "") + '">' +
      (!mine && bub ? '<span class="mo-bubble">' + esc(QC[bub.id] || "👋") + "</span>" : "") +
      '<div class="mo-av">' + avatar(look) + "</div><b>" + esc(name) + "</b><small>" + (look && look.pet ? "Husdjur: " + esc(look.pet.name || look.pet.id || look.pet) : (mine ? (host ? "Värd" : "Gäst") : (host ? "Gäst" : "Värd"))) + "</small>" + pinsHtml(look) +
      (!mine && Lobby.lost ? '<small>Väntar på ' + esc(name) + "…</small>" : '<button class="mo-redo" ' + (mine ? 'data-act="lobby-ready"' : "disabled") + ' aria-pressed="' + !!ready + '">' + (ready ? "✓ REDO" : "REDO?") + "</button>") + "</div>";
    let h = '<div class="mo-card hero"><span class="mo-kicker">Lobby · ' + esc(mode) + '</span><div class="mo-chiprow">' + (Room.code ? '<span class="mo-pill">Rum <b>' + esc(Room.code) + "</b></span>" : "") + '<span class="mo-pill ok" id="moConn">' + esc(connText()) + '</span></div><div class="mo-lobby">' + card("me", myLook(), myName(), Lobby.me, true) + card("peer", Race.peerLook, Race.peerName || "Kompis", Lobby.peer, false) + "</div>";
    if (Lobby.lost && Room.code) h += '<p class="mo-status">' + esc(Race.status || "Anslutningen bröts") + "</p>" + (host ? '<p class="mo-note">Rummet ' + esc(Room.code) + " är kvar – " + esc(Race.peerName || "kompisen") + ' kan gå med igen med samma kod.</p>' : "") + '<div class="mo-row">' + (!host && !Room.rejoining ? '<button class="mo-btn green" data-act="room-rejoin">Försök igen</button>' : "") + '<button class="mo-btn ghost" data-act="lobby-leave">Lämna</button></div>';
    else if (Lobby.lost) h += '<p class="mo-status">' + esc(Race.status || "Anslutningen bröts") + '</p><div class="mo-row"><button class="mo-btn green" data-act="' + (host ? "mp-host" : "mp-joinview") + '">Koppla ihop igen</button><button class="mo-btn ghost" data-act="lobby-leave">Lämna</button></div>';
    else if (st.phase === "go" || Lobby.counting) h += '<p class="mo-status">Alla är redo – startar…</p>';
    else if (st.phase === "timer") h += '<div class="mo-timer" id="moLobbyT"><i style="width:100%"></i></div><p class="mo-status">Startar när alla är redo · <span id="moLobbyS">' + Math.ceil(st.leftMs / 1000) + " s</span></p>";
    else if (st.phase === "nudge") h += '<p class="mo-status">' + (nudgeMine ? "Tryck REDO – " + esc(Race.peerName || "kompisen") + " väntar!" : "Väntar på " + esc(Race.peerName || "kompisen") + "…") + "</p>" +
      (host && nudgePeer ? '<div class="mo-row"><button class="mo-btn green" data-act="lobby-force">Starta ändå</button><button class="mo-btn" data-act="lobby-nudge">Puffa</button><button class="mo-btn ghost" data-act="lobby-kick">Sparka</button></div>' : "");
    else h += '<p class="mo-status">Tryck REDO när du är beredd. ' + (host ? "Du är värd och väljer läge nedan." : "Värden väljer läge.") + "</p>";
    h += '<div class="mo-qc" id="moQc">' + QC.map((q, i) => '<button data-act="lobby-qc" data-qc="' + i + '">' + esc(q) + "</button>").join("") + "</div>" + (Room.code && !Lobby.lost ? '<div class="mo-row" style="margin-top:10px"><button class="mo-btn ghost mo-sm" data-act="lobby-leave">Lämna rummet</button></div>' : "") + "</div>";
    return h;
  }
  function attachSocial() { // stor-social: pinbar + snabbchatthjul i lobbyn (en rad när grenarna slås ihop)
    try { if (!(window.DWSocial && DWSocial.enabled && DWSocial.attachPinBar)) return; const el = ov && ov.querySelector(".mo-lobby"); if (!el) return;
      if (Race._socTr !== Race.tr) { Race._socTr = Race.tr; Race._socLink = DWSocial.link ? DWSocial.link(Race.tr, { peerId: Race.peerId, relation: "friend" }) : null; }
      DWSocial.attachPinBar(el.parentNode, { context: "multiplayer", link: Race._socLink }); const qc = document.getElementById("moQc"); if (qc) qc.hidden = true; } catch (e) {}
  }

  /* ---------- UI ---------- */
  let ov = null, rest = null, tab = "modes", lbBoard = "daily", lbScope = "world", lbTeam = "solo", mpMode = "race", mpView = "menu", mpCode = "", mpStun = false, scanStop = null;
  function injectCss() { if (document.getElementById("moStyles")) return; const st = document.createElement("style"); st.id = "moStyles"; st.textContent = window.MODES_STYLES || ""; document.head.appendChild(st); }
  function chestHtml(c) { return '<i class="mo-chest ' + esc(c) + '" aria-hidden="true"></i>'; }
  function untilNextWeek() { const d = new Date(); const wd = (d.getDay() + 6) % 7; return (7 - wd) + " d"; }
  function renderModes() {
    const J = D.journey, te = todayEvent(), week = C.isoWeek(today());
    const claims = D.claims[week] || [];
    const msHtml = C.HC.MILESTONES.map(ms => { const banked = J && J.banked.some(b => b.id === ms.id), done = claims.includes(ms.id);
      return '<div class="mo-m' + (done ? " done" : banked ? " bank" : "") + '">' + chestHtml(ms.chest) + "<b>" + ms.at + "</b>" + (done ? "Hämtad" : banked ? "Säkra!" : "banor") + "</div>"; }).join("");
    const jLine = !J || J.status === "over" || J.status === "cashed" ? (J ? "Förra resan: " + J.cleared + " banor i rad." : "Ett liv. Kraschar du börjar du om från bana 1.")
      : J.status === "paused" ? "Pausad vid bana " + J.level + " · " + J.banked.length + " osäkrade kistor" : "Pågår · nästa bana " + J.level;
    const jBtn = J && (J.status === "paused" || J.status === "rest") ? "Fortsätt resan" : "Starta resan";
    const dinfo = (() => { try { return Daily.info(Daily.today()); } catch (e) { return null; } })();
    return '<div class="mo-card hero"><span class="mo-kicker">Dagens utmaning</span><h3>📅 ' + esc(today()) + "</h3><p>Samma bana för alla i världen i dag" + (dinfo ? " · " + dinfo.target + " hinder" : "") + '. Topplista: vänner, Sverige och världen.</p><div class="mo-row"><button class="mo-btn green" data-act="daily">Spela</button><button class="mo-btn ghost" data-lb="daily">Topplista</button></div></div>' +
      '<div class="mo-card"><span class="mo-kicker">Veckoturnering · ' + esc(week) + '</span><h3>🏆 Veckans Oändligt-bana</h3><p>Fast bana hela veckan, längst vinner. Säsongstitlar, ramar och emblem. Slutar om ' + untilNextWeek() + '.</p><div class="mo-row"><button class="mo-btn" data-act="weekly">Spela</button><button class="mo-btn ghost" data-lb="weekly">Topplista</button></div></div>' +
      '<div class="mo-card hc"><span class="mo-kicker">Hardcore-resan</span><h3>⚡ Bana efter bana, ett liv</h3><p>' + esc(jLine) + ' Vid varje mållinje: fortsätt, bjud in, pausa eller ta ut belöningarna.</p><div class="mo-ms">' + msHtml + '</div><div class="mo-row"><button class="mo-btn" data-act="journey">' + jBtn + '</button>' + (J && (J.status === "paused" || J.status === "rest") ? '<button class="mo-btn ghost" data-act="journey-new">Börja om</button>' : "") + '<button class="mo-btn ghost" data-lb="hardcore">Topplista</button></div></div>' +
      (te ? '<div class="mo-card ev"><span class="mo-kicker">Dagens eventläge</span><h3>' + te.ev.ico + " " + esc(te.ev.sv) + "</h3><p>" + esc(te.ev.desc) + " · " + esc((WORLD_INFO[te.course.world] || {}).name || te.course.world) + " bana " + te.course.local + '. Byts varje dag.</p><button class="mo-btn" data-act="event">Spela</button></div>' : "") +
      '<div class="mo-card"><h3>∞ Klassiska lägen</h3><p>Oändligt, Hardcore-expeditionen och Dagens bana som förut.</p><button class="mo-btn ghost" data-act="classic">Öppna</button></div>';
  }
  function demoRows(key) {
    const names = ["Stormjägaren", "Ella_K", "SeglarSven", "Tornisfan", "Majken", "NattSeglare", "Linnea", "Viggo", "Alva_92", "Oskar"];
    return names.map((n, i) => ({ player: "demo" + i, name: n + " (exempel)", country: i % 3 === 2 ? "NO" : "SE", passed: 140 - i * 11 - (C.fnv(key + i) % 7), points: 0, at: i })).map(e => Object.assign(e, { points: e.passed * 10 + (C.fnv(e.name) % (e.passed * 2)) }));
  }
  const lbCache = {}; let lbFetching = {};
  function lbFetch(key, ck) {
    if (!Boards || !Boards.remote || lbFetching[ck]) return; lbFetching[ck] = true;
    Boards.top(key, lbScope, { me: D.player, friends: D.friends, n: 50 }).then(r => { lbCache[ck] = Object.assign({ at: Date.now() }, r); }).catch(() => {}).then(() => { lbFetching[ck] = false; renderIfOpen(); });
  }
  function renderFriends() {
    const fl = D.friends.length ? D.friends.map(f => '<li><span class="mo-nm">' + esc(f) + '</span><button class="mo-btn ghost mo-sm" data-act="friend-del" data-friend="' + esc(f) + '" aria-label="Ta bort ' + esc(f) + '">Ta bort</button></li>').join("") : '<li><span class="mo-nm">Inga vänner ännu<small>Be en kompis om vänkoden och lägg till den här</small></span></li>';
    return '<div class="mo-card"><h3>👥 Vänner</h3><p>Din vänkod: <b class="mo-fc" id="moMyCode">' + esc(D.player) + '</b></p><div class="mo-row"><button class="mo-btn ghost mo-sm" data-act="friend-copy">Kopiera koden</button></div>' +
      '<div class="mo-row" style="margin-top:8px"><input class="mo-in" id="moFriend" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Kompisens vänkod" aria-label="Kompisens vänkod"><button class="mo-btn mo-sm" data-act="friend-add">Lägg till</button></div>' +
      '<p class="mo-note" id="moFriendMsg">' + esc(friendMsg) + '</p><ol class="mo-lb mo-fl">' + fl + "</ol></div>";
  }
  let friendMsg = "";
  function renderBoards() {
    const B = C.makeBoard(); B.load(D.board);
    const ex = lbBoard === "level" ? { level: S.level || 1, tier: 1 } : null;
    const key = C.boardKey(Object.assign({ board: lbBoard, day: today(), team: lbTeam }, ex || {}));
    if (DEMO) demoRows(key).forEach(e => B.add(key, e));
    const friends = D.friends.concat(DEMO ? ["demo1", "demo3", "demo6"] : []);
    const bd = C.BOARDS.find(b => b.id === lbBoard);
    let rows = B.top(key, lbScope, { me: D.player, friends, n: 50 }), source = "local";
    if (!DEMO && Boards && Boards.remote && !bd.localOnly) {
      const ck = key + "|" + lbScope + "|" + D.friends.join(","), c = lbCache[ck];
      if (c && c.ok) { rows = c.rows; source = c.source; } else if (c && !c.ok) source = "local-fallback";
      if (!c || Date.now() - c.at > 15000) lbFetch(key, ck);
    }
    const list = rows.length ? rows.map(r => '<li class="' + (r.player === D.player ? "me" : "") + '"><span class="mo-rk r' + r.rank + '">' + r.rank + '</span><span class="mo-nm">' + esc(r.player === D.player ? myName() + " (du)" : r.name) +
      "<small>" + (r.country === "SE" ? "🇸🇪 Sverige" : "🌍 " + esc(r.country || "")) + (r.verified ? (r.src === "local" ? " · ✓ omspelad på enheten" : " · ✓ verifierad") : "") + (r.weeks ? " · " + r.weeks + " v" : "") + '</small></span><span class="mo-sc">' + r.passed + "<small>" + r.points + " p</small></span></li>").join("")
      : '<li><span class="mo-nm">Inga verifierade rundor ännu<small>Spela för att hamna på listan</small></span></li>';
    const sr = C.seasonRange(today());
    const seasonLine = bd.period === "season" ? '<p class="mo-season">Säsong ' + esc(sr.id) + " · " + C.SEASON.DAYS + " dagar" + (sr.start ? " · " + esc(sr.start) + " – " + esc(sr.end) : "") + " · " + sr.daysLeft + " d kvar</p>" : "";
    const srcTxt = bd.localOnly ? "Bara på den här enheten – fritt frö kan inte jämföras rättvist." : source === "local" ? (Boards && Boards.remote ? "Visar den lokala tavlan." : "Lokal tavla – vänner, Sverige och världen kräver en server (kostnadsbeslut).") : source === "local-fallback" ? "Testservern svarar inte – visar den lokala tavlan." : "Källa: lokal testserver (127.0.0.1).";
    return '<div class="mo-chips">' + C.BOARDS.filter(b => b.id !== "ranked").map(b => '<button class="mo-chip' + (b.id === lbBoard ? " on" : "") + '" data-board="' + b.id + '">' + esc(b.sv) + "</button>").join("") + "</div>" +
      '<div class="mo-seg">' + C.SCOPES.map(s => '<button class="' + (s.id === lbScope ? "on" : "") + '" data-scope="' + s.id + '">' + esc(s.sv) + "</button>").join("") + "</div>" +
      '<div class="mo-seg">' + C.TEAMS.map(s => '<button class="' + (s.id === lbTeam ? "on" : "") + '" data-team="' + s.id + '">' + esc(s.sv) + "</button>").join("") + "</div>" +
      '<div class="mo-card"><h3>' + esc(bd.sv) + "</h3>" + seasonLine + "<p>" + esc(bd.desc) + ". Hinder avgör, poäng (precision genom luckans mitt) skiljer lika.</p><ol class=\"mo-lb\">" + list + "</ol></div>" +
      (lbScope === "friends" ? renderFriends() : "") +
      '<p class="mo-note">' + srcTxt + " Varje runda spelas upp igen med samma spelmotor, och bara rundor på rätt bana, i rätt tid och utan metronomflax räknas." + (DEMO ? " Rader märkta (exempel) är påhittade testdata." : "") + "</p>";
  }
  function waitCards(statusLine) {
    const me = '<div class="mo-pl"><div class="mo-av">' + avatar(myLook()) + "</div><b>" + esc(myName()) + "</b><small>" + (Room.role === "host" ? "Värd" : "Gäst") + '</small><span class="mo-pill ok">● Här</span></div>';
    const other = '<div class="mo-pl wait"><div class="mo-av mo-q">?</div><b>' + (Room.role === "host" ? "Väntar på kompis" : "Rum " + esc(Room.code)) + '</b><small>' + statusLine + '</small><span class="mo-pill">● Inte ansluten</span></div>';
    return '<div class="mo-lobby">' + me + other + "</div>";
  }
  function renderRoomHost() {
    if (Room.status === "creating") return '<div class="mo-card hero"><span class="mo-kicker">Duo · nytt rum</span><h3>Skapar rum…</h3><p class="mo-status mo-dots">Kontaktar anslutningstjänsten</p><div class="mo-row"><button class="mo-btn ghost" data-act="room-menu">Avbryt</button></div></div>';
    if (Room.status === "error" || !Room.code) return '<div class="mo-card hero"><span class="mo-kicker">Duo · nytt rum</span><h3>Det gick inte</h3><p class="mo-status mo-err">' + esc(Room.err || "Okänt fel") + '</p><div class="mo-row"><button class="mo-btn green" data-act="room-host">Försök igen</button><button class="mo-btn ghost" data-act="qr-view">Koppla med QR</button><button class="mo-btn ghost" data-act="room-menu">Tillbaka</button></div></div>';
    const spaced = Room.code.split("").join(" ");
    return '<div class="mo-card hero mo-roomcard"><span class="mo-kicker">Duo · ditt rum</span><p>Be kompisen trycka <b>Gå med</b> och skriva koden – eller skanna QR-koden / öppna länken.</p>' +
      '<div class="mo-roomcode" id="moRoomCode" role="text" aria-label="Rumskod ' + esc(Room.code) + '">' + esc(spaced) + '</div><div class="mo-qr" id="moQr"></div>' +
      '<div class="mo-row">' + (navigator.share ? '<button class="mo-btn green" data-act="room-share">Dela länk</button>' : "") + '<button class="mo-btn' + (navigator.share ? " ghost" : " green") + '" data-act="room-copy">Kopiera länk</button><button class="mo-btn ghost" data-act="room-copycode">Kopiera kod</button></div>' +
      (Race.status ? '<p class="mo-note">' + esc(Race.status) + "</p>" : "") + "</div>" +
      '<div class="mo-card">' + waitCards("Väntar på att kompisen går med") + '<p class="mo-status mo-dots">Väntar på kompisen</p><div class="mo-row"><button class="mo-btn ghost mo-sm" data-act="room-menu">Avbryt</button></div></div>';
  }
  function renderRoomJoin() {
    const busy = Room.status === "joining" || Room.status === "connected";
    return '<div class="mo-card hero"><span class="mo-kicker">Duo · gå med</span><h3>Skriv rumskoden</h3><p>Koden står på kompisens skärm (4 tecken). Har du fått en länk? Öppna den så går du med direkt.</p>' +
      '<input class="mo-in mo-codein" id="moRoomIn" maxlength="5" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="K7QM" aria-label="Rumskod" value="' + esc(Room.typed) + '"' + (busy ? " disabled" : "") + ">" +
      (Room.status === "joining" ? '<p class="mo-status mo-dots">Ansluter till ' + esc(Room.code) + "</p>" : Room.status === "connected" ? '<p class="mo-status mo-dots">' + esc(Race.status || "Kopplar ihop…") + "</p>" : Room.err ? '<p class="mo-status mo-err">' + esc(Room.err) + "</p>" : "") +
      '<div class="mo-row"><button class="mo-btn green" data-act="room-join"' + (busy ? " disabled" : "") + '>Gå med</button><button class="mo-btn ghost" data-act="room-menu">Tillbaka</button></div></div>';
  }
  function renderMp() {
    const modes = C.MP.MODES.map(m => '<button class="mo-mode' + (m.id === mpMode ? " on" : "") + '" data-mpmode="' + m.id + '"' + (m.net === "server" ? " disabled" : "") + '><span><b>' + esc(m.sv) + "</b><small>" + esc(m.desc) + (m.net === "server" ? " · kräver server" : m.net === "none" ? " · ingen anslutning behövs" : "") + "</small></span></button>").join("");
    let pair = "";
    const connected = Race.tr && Race.tr.state === "open";
    if ((connected && Race.compatible && Lobby.on) || (Lobby.lost && mpView === "lobby")) return renderLobby() + (Race.role === "host" && !Lobby.lost ? '<div class="mo-card"><h3>Lägen</h3>' + modes + "</div>" : "");
    if (connected) pair = '<div class="mo-card"><h3>🔗 ' + esc(Race.status) + '</h3><p>Ping ' + Math.round(Race.sess ? Race.sess.medianRtt() : 0) + " ms." + (Race.role === "host" ? " Du är värd och väljer läge." : " Värden startar.") + "</p>" +
      (Race.role === "host" ? '<button class="mo-btn green" data-act="mp-start"' + (Race.compatible ? "" : " disabled") + '>Starta ' + esc((C.MP.MODES.find(m => m.id === mpMode) || {}).sv) + "</button>" : "") + "</div>";
    else if (mpView === "room-host") pair = renderRoomHost();
    else if (mpView === "room-join") pair = renderRoomJoin();
    else if (mpView === "host") pair = '<div class="mo-card"><h3>1. Visa koden för din kompis</h3><div class="mo-qr" id="moQr"></div><p class="mo-note">Kameran funkar inte? Kompisen kan skriva in koden (stora/små bokstäver spelar ingen roll) eller så delar du den.</p><textarea class="mo-code big" readonly id="moCode" data-raw="' + esc(mpCode) + '">' + esc(NET.groupCode(mpCode)) + '</textarea><div class="mo-row"><button class="mo-btn ghost" data-act="mp-copy">Kopiera</button>' + (navigator.share ? '<button class="mo-btn ghost" data-act="mp-share">Dela</button>' : "") + '</div><h3 style="margin-top:10px">2. Skanna kompisens svar</h3><div id="moScan"></div><textarea class="mo-code big" id="moIn" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="…eller skriv/klistra in svarskoden (DWA2.)"></textarea><div class="mo-row"><button class="mo-btn" data-act="mp-scan">Skanna</button><button class="mo-btn green" data-act="mp-accept">Koppla ihop</button></div><p class="mo-status">' + esc(Race.status) + "</p></div>";
    else if (mpView === "join") pair = '<div class="mo-card"><h3>1. Skanna värdens kod</h3><div id="moScan"></div><textarea class="mo-code big" id="moIn" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="…eller skriv/klistra in värdens kod (DWO2.)"></textarea><div class="mo-row"><button class="mo-btn" data-act="mp-scan">Skanna</button><button class="mo-btn green" data-act="mp-join">Gå med</button></div>' +
      (mpCode ? '<h3 style="margin-top:10px">2. Visa ditt svar för värden</h3><div class="mo-qr" id="moQr"></div><textarea class="mo-code big" readonly id="moCode">' + esc(NET.groupCode(mpCode)) + '</textarea><div class="mo-row"><button class="mo-btn ghost" data-act="mp-copy">Kopiera</button>' + (navigator.share ? '<button class="mo-btn ghost" data-act="mp-share">Dela</button>' : "") + "</div>" : "") + '<p class="mo-status">' + esc(Race.status) + "</p></div>";
    else if (mpView !== "qr") pair = '<div class="mo-card hero mo-duohero"><span class="mo-kicker">Duo · två spelare</span><h3>🤝 Flyg tillsammans</h3><p>Skapa ett rum och dela den korta koden – eller gå med i kompisens rum. Ingen kamera och inga långa koder.</p><div class="mo-row"><button class="mo-btn green" data-act="room-host">Spela duo</button><button class="mo-btn" data-act="room-joinview">Gå med</button></div>' + (Room.err ? '<p class="mo-status mo-err">' + esc(Room.err) + "</p>" : "") + '</div><div class="mo-card"><span class="mo-kicker">Utan internet</span><p>Samma wifi men ingen uppkoppling? Koppla ihop med QR-koder.</p><button class="mo-btn ghost" data-act="qr-view">Koppla med QR</button></div>';
    else pair = '<div class="mo-row" style="margin-bottom:8px"><button class="mo-btn ghost mo-sm" data-act="room-menu">‹ Tillbaka</button></div><div class="mo-card hero"><span class="mo-kicker">Wifi · ingen server</span><h3>📶 Spela mot en kompis</h3><p>Den ena skapar ett spel och visar en QR-kod, den andra skannar och visar sin kod tillbaka. Bäst på samma wifi.</p><div class="mo-row"><button class="mo-btn green" data-act="mp-host">Skapa spel</button><button class="mo-btn" data-act="mp-joinview">Gå med</button></div>' +
      '<label class="mo-row mo-note" style="margin-top:8px"><input type="checkbox" data-act="mp-stun"' + (mpStun ? " checked" : "") + "> Försök även över internet (gratis publik STUN-tjänst)</label></div>";
    if (mpView === "menu" || mpView === "room-host" || mpView === "room-join") return pair; // lägesvalet görs av värden i lobbyn
    return pair + '<div class="mo-card"><h3>Lägen</h3>' + modes + "</div><p class=\"mo-note\">Alla flyger med samma fysik. Varje spelares inputlogg spelas upp hos motspelaren – fusk eller osynk syns direkt. Riktig matchmaking ersätter QR-kopplingen senare utan att lägena byggs om.</p>";
  }
  function renderRanked() {
    const r = C.rankOf(D.ranked.pts), t = C.RANK.TIERS, i = t.findIndex(x => x.id === r.tier), next = t[i + 1];
    const pct = next ? Math.round(((r.pts - t[i].min) / (next.min - t[i].min)) * 100) : 100;
    return '<div class="mo-card hero" style="text-align:center"><span class="mo-kicker">Säsong ' + esc(C.seasonOf(today())) + ' · ' + C.seasonRange(today()).daysLeft + ' d kvar</span><div class="mo-badge ' + r.tier + '">' + esc(r.sv.split(" ")[0].slice(0, 1)) + "</div><h3 style=\"justify-content:center\">" + esc(r.sv) + "</h3><p>" + r.pts + " rankingpoäng" + (next ? " · " + (next.min - r.pts) + " till " + next.sv : "") + '</p><div class="mo-bar"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="mo-card"><h3>Så funkar rankat</h3><p>Brons → Silver → Guld → Diamant → Mästare. Samma fysik för alla, ingen kan köpa sig fördelar. Vinst ≈ +' + C.RANK.WIN + ", förlust ≈ −" + C.RANK.LOSS + ". Ingen poäng om ingen klarar 5 hinder, och samma motståndare räknas högst " + C.RANK.SAME_OPP_PER_DAY + ' gånger per dag. Säsongsbelöningar: titlar, ramar och emblem.</p><button class="mo-btn green" data-act="ranked">Spela rankat (via Multiplayer)</button></div>' +
      '<p class="mo-note">Förhandsvisning: rankat spelas i dag mot kompisar via wifi/QR. Med server blir det automatisk matchning mot jämbördiga spelare.</p>';
  }
  function render() {
    if (!ov || !C) return;
    const T = [["modes", "Lägen"], ["boards", "Topplistor"], ["mp", "Multiplayer"], ["ranked", "Rankat"]];
    const body = tab === "boards" ? renderBoards() : tab === "mp" ? renderMp() : tab === "ranked" ? renderRanked() : renderModes();
    ov.innerHTML = '<div class="mo-top"><button class="mo-back" data-act="close" aria-label="Tillbaka">‹</button><h2 class="mo-h1">Spellägen</h2></div>' +
      '<div class="mo-tabs" role="tablist">' + T.map(([id, sv]) => '<button class="mo-tab' + (id === tab ? " on" : "") + '" role="tab" aria-selected="' + (id === tab) + '" data-tab="' + id + '">' + sv + "</button>").join("") + "</div>" +
      '<div class="mo-scroll">' + body + "</div>";
    if (tab === "mp" && mpCode && (mpView === "host" || mpView === "join")) drawQr(mpCode);
    if (tab === "mp" && mpView === "lobby") attachSocial();
    if (tab === "mp" && mpView === "room-host" && Room.code) drawQr(roomUrl(Room.code));
    if (tab === "mp" && mpView === "room-join" && Room.status !== "joining") { const i = document.getElementById("moRoomIn"); if (i && !i.disabled && !Room.err) { try { i.focus({ preventScroll: true }); } catch (e) {} } }
  }
  function renderIfOpen() { if (ov && !ov.hidden) render(); }
  async function drawQr(code) {
    try { await loadScripts(["src/vendor-qrcode.js"]); const box = document.getElementById("moQr"); if (!box || !window.qrcode) return;
      const q = window.qrcode(0, "L"); q.addData(code); q.make(); box.innerHTML = q.createImgTag(4, 8, "QR-kod för att gå med i rummet"); api.qrModules = q.getModuleCount(); }
    catch (e) { const box = document.getElementById("moQr"); if (box) box.innerHTML = '<p class="mo-note">Koden är för lång för QR – kopiera texten i stället.</p>'; }
  }
  async function scan() {
    const box = document.getElementById("moScan"); if (!box) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { Race.status = "Kameran kan inte användas här – skriv in koden."; return renderIfOpen(); }
    try {
      /* BarcodeDetector (Android/Chrome) eller jsQR som reserv (t.ex. iPhone/Safari) */
      let det = null; try { if ("BarcodeDetector" in window) det = new window.BarcodeDetector({ formats: ["qr_code"] }); } catch (e) { det = null; }
      if (!det) await loadScripts(["src/vendor-jsqr.js"]);
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      box.innerHTML = '<video class="mo-video" playsinline muted></video>'; const v = box.querySelector("video"); v.srcObject = st; await v.play();
      let live = true; scanStop = () => { live = false; st.getTracks().forEach(t => t.stop()); };
      const cv = document.createElement("canvas"), cx = cv.getContext("2d", { willReadFrequently: true });
      const read = async () => { if (det) { const r = await det.detect(v); return r && r[0] ? r[0].rawValue : null; }
        const w = v.videoWidth, h = v.videoHeight; if (!w || !h || !window.jsQR) return null; const k = Math.min(1, 720 / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cx.drawImage(v, 0, 0, cv.width, cv.height); const img = cx.getImageData(0, 0, cv.width, cv.height); const q = window.jsQR(img.data, cv.width, cv.height, { inversionAttempts: "dontInvert" }); return q ? q.data : null; };
      const loop = async () => { if (!live) return; try { const raw = await read(); const r = raw ? [{ rawValue: raw }] : null; if (r && r[0] && /^DW[OA][12]\./.test(r[0].rawValue)) { scanStop(); const i = document.getElementById("moIn"); if (i) i.value = r[0].rawValue; const b = ov.querySelector(mpView === "host" ? '[data-act="mp-accept"]' : '[data-act="mp-join"]'); if (b) b.click(); return; } } catch (e) {} setTimeout(loop, 250); };
      loop();
    } catch (e) { Race.status = "Ingen kameraåtkomst – klistra in koden."; renderIfOpen(); }
  }
  async function act(a, el) {
    if (a === "close") return close();
    if (a === "friend-add") { const i = document.getElementById("moFriend"), v = (i ? i.value : "").trim();
      if (!/^[a-z0-9_-]{4,40}$/i.test(v)) friendMsg = "Vänkoden ser inte rätt ut (4–40 tecken: bokstäver, siffror, - och _).";
      else if (v === D.player) friendMsg = "Det där är din egen kod.";
      else if (D.friends.includes(v)) friendMsg = "Redan tillagd.";
      else if (D.friends.length >= 100) friendMsg = "Max 100 vänner.";
      else { D.friends.push(v); save(); friendMsg = "Tillagd."; for (const k in lbCache) delete lbCache[k]; }
      return render(); }
    if (a === "friend-del") { D.friends = D.friends.filter(f => f !== (el.dataset.friend || "")); save(); friendMsg = ""; for (const k in lbCache) delete lbCache[k]; return render(); }
    if (a === "friend-copy") { try { await navigator.clipboard.writeText(D.player); friendMsg = "Koden kopierad."; } catch (e) { friendMsg = "Markera och kopiera koden ovan."; } return render(); }
    if (a === "daily") { close(); AudioFX.ensure(); Econ.flush(); hideAll(); S.modesRun = null; return Daily.showReady(); }
    if (a === "weekly") { close(); return startWeekly(); }
    if (a === "journey") return startJourney(false);
    if (a === "journey-new") return startJourney(true);
    if (a === "event") return startEvent();
    if (a === "classic") { close(); passthru = true; try { document.getElementById("modesBtn").click(); } finally { passthru = false; } return; }
    if (a === "ranked") { Race.ranked = true; mpMode = "race"; tab = "mp"; return render(); }
    if (a === "mp-stun") { mpStun = !!el.checked; return; }
    if (a === "room-host") return roomHost();
    if (a === "room-joinview") { roomReset(); mpView = "room-join"; Room.typed = ""; return render(); }
    if (a === "room-join") { const i = document.getElementById("moRoomIn"); return roomJoin(i ? i.value : Room.typed); }
    if (a === "room-rejoin") { Room.err = ""; return roomAutoRejoin(); }
    if (a === "room-menu") { roomReset(); mpView = "menu"; return render(); }
    if (a === "qr-view") { roomReset(); mpView = "qr"; return render(); }
    if (a === "room-share") return roomShare();
    if (a === "room-copy") return roomCopy("link");
    if (a === "room-copycode") return roomCopy("code");
    if (a === "mp-host") { mpView = "host"; Race.status = "Skapar kod…"; render(); const tr = new NET.QrP2PTransport({ stun: mpStun }); sessionFor(tr, "host"); try { mpCode = await tr.host(); Race.status = "Väntar på svar…"; } catch (e) { Race.status = "Kunde inte skapa spel: " + e.message; } return render(); }
    if (a === "mp-joinview") { mpView = "join"; mpCode = ""; return render(); }
    if (a === "mp-join") { const i = document.getElementById("moIn"); const tr = new NET.QrP2PTransport({ stun: mpStun }); sessionFor(tr, "guest");
      try { mpCode = await tr.join(i ? i.value : ""); Race.status = "Visa svaret för värden…"; } catch (e) { Race.status = "Fel kod: " + e.message; } return render(); }
    if (a === "mp-accept") { const i = document.getElementById("moIn"); try { await Race.tr.accept(i ? i.value : ""); Race.status = "Kopplar ihop…"; } catch (e) { Race.status = "Fel svarskod: " + e.message; } return render(); }
    if (a === "mp-copy") { try { await navigator.clipboard.writeText(mpCode); Race.status = "Koden kopierad"; } catch (e) { Race.status = "Markera och kopiera texten"; } return render(); }
    if (a === "mp-share") { try { await navigator.share({ title: "Dipwing", text: mpCode }); Race.status = "Koden delad"; } catch (e) {} return render(); }
    if (a === "lobby-ready") return toggleReady();
    if (a === "lobby-force") return lobbyGo();
    if (a === "lobby-kick") return lobbyKick();
    if (a === "lobby-nudge") { if (Race.sess) Race.sess.tr.send({ p: C.MP.PROTO, k: "nudge" }, true); Race.status = "Puff skickad"; return; }
    if (a === "lobby-qc") { const i = +el.dataset.qc; if (Race.sess) Race.sess.tr.send({ p: C.MP.PROTO, k: "chat", id: i }, true); return; }
    if (a === "lobby-leave" && Room.code) { roomReset(); mpView = "menu"; return render(); }
    if (a === "lobby-leave") { Lobby.on = false; Lobby.lost = false; clearInterval(Lobby.iv); Race.peerName = null; try { Race.tr && Race.tr.close(); } catch (e) {} Lobby.lost = false; Lobby.on = false; mpView = "menu"; return render(); }
    if (a === "mp-scan") return scan();
    if (a === "mp-start") return hostStart(mpMode);
  }
  function onClick(e) {
    const t = e.target.closest("[data-act],[data-tab],[data-lb],[data-board],[data-scope],[data-team],[data-mpmode]"); if (!t || !ov.contains(t)) return;
    if (t.dataset.act === "mp-stun") return act("mp-stun", t);
    click();
    if (t.dataset.tab) { tab = t.dataset.tab; if (scanStop) scanStop(); return render(); }
    if (t.dataset.lb) { tab = "boards"; lbBoard = t.dataset.lb; return render(); }
    if (t.dataset.board) { lbBoard = t.dataset.board; return render(); }
    if (t.dataset.scope) { lbScope = t.dataset.scope; return render(); }
    if (t.dataset.team) { lbTeam = t.dataset.team; return render(); }
    if (t.dataset.mpmode) { mpMode = t.dataset.mpmode; if (mpMode !== "race") Race.ranked = false; if (Lobby.on && Race.role === "host") { Lobby.me = false; Lobby.peer = false; Lobby.firstReadyAt = null; lobbySend(); lobbyTick(true); } return render(); }
    act(t.dataset.act, t);
  }
  async function open(which) {
    await ready;
    if (!ov) { ov = document.createElement("div"); ov.id = "moOv"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Spellägen"); document.body.appendChild(ov);
      ov.addEventListener("click", onClick); ov.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); close(); } else if (e.key === "Enter" && e.target && e.target.id === "moRoomIn") { e.preventDefault(); act("room-join", e.target); } });
      ov.addEventListener("input", e => { const t = e.target; if (t && t.id === "moRoomIn") { const v = ROOM.normCode(t.value).slice(0, 5); if (t.value !== v) t.value = v; Room.typed = v; Room.err = ""; } }); }
    if (which) tab = which; ov.hidden = false; render();
    const b = ov.querySelector(".mo-back"); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function close() { if (scanStop) scanStop(); if (ov) ov.hidden = true; }
  function closeAll() { close(); hideRest(); }
  function hideRest() { if (rest) rest.hidden = true; }
  /* rastplats + resultat (egen dialog ovanpå spelet) */
  function showRest(r) {
    const J = D.journey; ensureRest();
    const bank = J.banked.length ? J.banked.map(b => chestHtml(b.chest) ).join("") : '<span class="mo-note">Inga osäkrade kistor än – nästa milstolpe: ' + ((C.HC.MILESTONES.find(m => m.at > J.members[0].flown) || {}).at || "–") + " banor.</span>";
    const newly = r.newly.filter(x => !/redan/.test(x)).map(id => C.HC.MILESTONES.find(m => m.id === id)).filter(Boolean);
    rest.innerHTML = '<div class="mo-card hc" role="dialog" aria-modal="true" aria-label="Rastplats"><span class="mo-kicker">Rastplats · bana ' + r.level + ' klar</span><h3>🌿 Tornis vilar på en gren</h3>' +
      "<p>" + J.cleared + " banor i rad. " + (newly.length ? "Milstolpe: " + esc(newly.map(m => m.sv).join(", ")) + "! " : "") + (r.newly.some(x => /redan/.test(x)) ? "Veckans kista för milstolpen är redan hämtad – titeln räknas ändå. " : "") +
      "Fortsätter du kan det bli mer – men kraschar du försvinner de osäkrade kistorna.</p>" +
      '<div class="mo-row" style="gap:4px;margin-bottom:6px">' + bank + "</div>" +
      '<div class="mo-actions"><button class="mo-btn green" data-rest="continue">Fortsätt solo</button><button class="mo-btn" data-rest="invite">Bjud in</button><button class="mo-btn ghost" data-rest="pause">Pausa</button><button class="mo-btn ghost" data-rest="cashout">Ta ut belöningarna</button></div></div>';
    rest.hidden = false; const b = rest.querySelector("[data-rest]"); if (b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function showResult(kind, r) {
    ensureRest(); let h = "";
    if (kind === "over") h = '<span class="mo-kicker">Hardcore-resan</span><h3>💥 Resan är slut</h3><p>' + (r.why ? esc(r.why) + ". " : "") + (r.reached || 0) + " banor i rad." + (r.lost && r.lost.length ? " " + r.lost.length + " osäkrade kistor försvann." : "") + " Titlar du nått behåller du.</p>" +
      '<div class="mo-actions"><button class="mo-btn green" data-rest="restart">Börja om från bana 1</button><button class="mo-btn ghost" data-rest="menu">Meny</button></div>';
    else if (kind === "cashed") h = '<span class="mo-kicker">Hardcore-resan</span><h3>🎁 Belöningar säkrade</h3><p>' + r.reached + " banor i rad.</p><div class=\"mo-row\">" + (r.paid.length ? r.paid.map(b => chestHtml(b.chest)).join("") : '<span class="mo-note">Inga kistor den här gången.</span>') + '</div><div class="mo-actions"><button class="mo-btn green" data-rest="restart">Ny resa</button><button class="mo-btn ghost" data-rest="menu">Meny</button></div>';
    else if (kind === "event") h = '<span class="mo-kicker">Eventläge</span><h3>' + (r.cleared ? "🎉 Klarad!" : "💥 Krasch") + "</h3><p>" + r.log.score + " hinder" + (r.v.ok ? " · ✓ verifierad · " + r.v.points + " p" : "") + '.</p><div class="mo-actions"><button class="mo-btn green" data-rest="event-again">Spela igen</button><button class="mo-btn ghost" data-rest="menu">Meny</button></div>';
    else if (kind === "lost") h = '<span class="mo-kicker">Multiplayer</span><h3>📡 Tappade ' + esc(r.peer || "kompisen") + "</h3><p>Anslutningen bröts. Koppla ihop igen från lobbyn – banan ni var på sparas.</p>" +
      '<div class="mo-actions"><button class="mo-btn green" data-rest="lobby">Till lobbyn</button><button class="mo-btn ghost" data-rest="menu">Meny</button></div>';
    else if (kind === "wait") h = '<span class="mo-kicker">Multiplayer</span><h3>⏳ Väntar på ' + esc(r.peer || "rivalen") + "</h3><p>Rivalen flyger fortfarande" + (r.g ? " · " + r.g.score + " hinder" : "") + ".</p>";
    else if (kind === "race") {
      const win = r.judge === "a", draw = r.judge === "draw";
      h = '<span class="mo-kicker">' + esc((C.MP.MODES.find(m => m.id === r.mode) || {}).sv || "Race") + "</span><h3>" + (r.duo ? (r.duo.cleared ? "🤝 Banan klarad tillsammans!" : "💥 Båda kraschade") : draw ? "🤝 Oavgjort" : win ? "🏆 Du vann!" : "Rivalen vann") + "</h3>" +
        "<p>Du: " + r.mine.passed + " hinder · " + esc(Race.peerName || "Rival") + ": " + r.theirs.passed + " hinder. " + (r.remoteOk ? "✓ Rivalens runda verifierad med samma spelmotor." : "⚠ Rivalens runda stämde inte vid omspelning (osynk eller fusk) – räknas inte.") +
        (r.rank ? " Rankat: " + (r.rank.delta >= 0 ? "+" : "") + r.rank.delta + " (" + esc(C.rankOf(D.ranked.pts).sv) + ")." : "") + "</p>" +
        '<div class="mo-actions">' + (Race.role === "host" ? '<button class="mo-btn green" data-rest="race-again">' + (r.duo && r.duo.cleared ? "Nästa bana" : "Igen") + "</button>" : '<span class="mo-note">Värden startar nästa.</span>') + '<button class="mo-btn" data-rest="lobby">Lobby</button><button class="mo-btn ghost" data-rest="menu">Meny</button></div>';
      if (r.duo) Race.nextLevel = r.duo.cleared ? (Race.myLvl | 0) + 1 : (r.mode === "duohc" ? 1 : Race.myLvl | 0);
    }
    rest.innerHTML = '<div class="mo-card" role="dialog" aria-modal="true">' + h + "</div>"; rest.hidden = false;
  }
  function ensureRest() {
    if (rest) return; rest = document.createElement("div"); rest.id = "moRest"; rest.hidden = true; document.body.appendChild(rest);
    rest.addEventListener("click", e => {
      const b = e.target.closest("[data-rest]"); if (!b) return; click(); const a = b.dataset.rest, J = D.journey;
      if (a === "continue") { C.hcChoose(J, "continue"); save(); hideRest(); return journeyLevel(J.level); }
      if (a === "pause") { C.hcChoose(J, "pause", { now: Date.now() }); save(); hideRest(); S.modesRun = null; return showMenu(); }
      if (a === "cashout") { const r = cashOut(); return showResult("cashed", r); }
      if (a === "invite") { hideRest(); S.modesRun = null; mpMode = "duohc"; Race.nextLevel = J.level; showMenu(); return open("mp"); }
      if (a === "restart") { hideRest(); return startJourney(true); }
      if (a === "event-again") { hideRest(); return startEvent(); }
      if (a === "race-again") { hideRest(); return hostStart(Race.mode); }
      if (a === "lobby") { hideRest(); S.modesRun = null; showMenu(); mpMode = Race.mode || mpMode; return enterLobby(); }
      if (a === "menu") { hideRest(); S.modesRun = null; return showMenu(); }
    });
  }
  /* routing: Spellägen-knappen öppnar den nya hubben (capture, så MenuV2:s blad bara hoppas över med flaggan) */
  let passthru = false;
  function wire() {
    const mb = document.getElementById("modesBtn");
    if (mb) mb.addEventListener("click", e => { if (passthru) return; e.stopImmediatePropagation(); e.preventDefault(); click(); open(); }, true);
  }
  wire();
  /* testlänk: ?modes=1&mp=duo öppnar Multiplayer med duo förvalt */
  const mpParam = qs.get("mp"); if (mpParam) ready.then(() => { const m = C.MP.MODES.find(x => x.id === mpParam && x.net !== "server"); if (m) { mpMode = m.id; setTimeout(() => open("mp"), 400); } });
  /* delad rumslänk: ?room=K7QM öppnar Multiplayer och går med direkt (adressen rensas så en omladdning inte går med i ett gammalt rum) */
  const roomParam = qs.get("room"); if (roomParam) ready.then(() => { const code = ROOM.normCode(roomParam); try { const u = new URL(location.href); u.searchParams.delete("room"); history.replaceState(null, "", u.toString()); } catch (e) {}
    setTimeout(() => { mpMode = "duo"; open("mp").then(() => roomJoin(code)); }, 500); });
  /* test-/validatoryta (bara med flaggan) */
  Object.assign(api, { room: () => Room, roomHost, roomJoin, roomUrl, roomReset, connText, ready, open, close, render, simRun, verifyLog, refreshRemote, startWeekly, boards: () => Boards, lbCache, specFromLive, startJourney, startEvent, hostStart, sessionFor, cashOut, todayEvent, showRest, showResult,
    lobby: () => Lobby, lobbyCfg: c => Object.assign(Lobby.cfg, c || {}), enterLobby, toggleReady, state: () => D, setState: d => { D = Object.assign(fresh(), d); save(); }, rec: () => Object.assign({}, Rec, { steps: Rec.steps.slice() }), race: () => Race,
    core: () => C, net: () => NET, applyVisual, clearVisual, get visual() { return visual; }, levelSpec: (lv, tier) => ({ kind: "level", level: lv, tier: tier || 1, seed: levelConfig(lv, { tier: tier || 1 }).seed >>> 0, mode: "classic" }) });
  window.DWModes = api;
  return api;
})();
/* PRESENTATION ONLY. One inline SVG sprite (<symbol id="dwi-*">, 64x64, no raster, no filters): layered shapes with a dark ink outline,
   gold rim, top-left lit gradient fill, gloss highlight and a soft drop shadow. Light always comes from the top-left.
   Shared <defs> (gradients, gloss, contact shadow) plus <use> layers so each path `d` is stored once. Symbols are mounted
   lazily the first time a screen uses them, so boot only pays for the Hem set. Static art; ?ui=classic keeps the old flat set. */
const DWI_INK = "#170f36";
let _dwiN = 0;
const dwiFill = g => (g.charAt(0) === "#" ? g : "url(#dwi" + g + ")");
/* path geometry lives once in <defs>; shadow / ink / fill / gold rim / gloss are <use> references (looks identical, far less SVG). */
function dwiP(d, g, o) {
  o = o || {}; const k = o.k || 1, w = (o.w == null ? 5.2 : o.w) / k, r = (o.r == null ? 1.7 : o.r) / k, id = "dwiP" + (++_dwiN);
  const t = o.t ? ' transform="' + o.t + '"' : "", shT = o.sh ? ' transform="translate(1.3 2.6)' + (o.t ? " " + o.t : "") + '"' : "";
  let s = '<defs><path id="' + id + '" d="' + d + '"/></defs>';
  if (o.sh) s += '<use href="#' + id + '" fill="#05031a" opacity=".34"' + shT + "/>";
  s += '<use href="#' + id + '"' + t + ' fill="' + dwiFill(g) + '"' + (w > 0 ? ' stroke="' + DWI_INK + '" stroke-width="' + w.toFixed(2) + '" stroke-linejoin="round" paint-order="stroke"' : "") + "/>";
  if (r > 0) s += '<use href="#' + id + '"' + t + ' fill="none" stroke="url(#dwiRim)" stroke-width="' + r.toFixed(2) + '" stroke-linejoin="round" opacity=".95"/>';
  if (o.g !== false) s += '<use href="#' + id + '"' + t + ' fill="url(#dwiGloss)"/>';
  return s;
}
function dwiS(d, col, w, o) {
  o = o || {}; const t = o.t ? ' transform="' + o.t + '"' : "", id = "dwiS" + (++_dwiN);
  const cap = ' fill="none" stroke-linecap="round" stroke-linejoin="round"';
  let s = '<defs><path id="' + id + '" d="' + d + '"/></defs>';
  if (o.sh) s += '<use href="#' + id + '" stroke="#05031a" opacity=".3" stroke-width="' + (w + 4.6) + '" transform="translate(1.3 2.6)' + (o.t ? " " + o.t : "") + '"' + cap + "/>";
  s += '<use href="#' + id + '"' + t + ' stroke="' + DWI_INK + '" stroke-width="' + (w + 4.6) + '"' + cap + "/>";
  s += '<use href="#' + id + '"' + t + ' stroke="' + dwiFill(col) + '" stroke-width="' + w + '"' + cap + "/>";
  return s;
}
const dwiC = (cx, cy, r) => "M" + (cx - r) + " " + cy + "a" + r + " " + r + " 0 1 0 " + 2 * r + " 0a" + r + " " + r + " 0 1 0 " + -2 * r + " 0z";
const dwiR = (x, y, w, h, r) => "M" + (x + r) + " " + y + "h" + (w - 2 * r) + "a" + r + " " + r + " 0 0 1 " + r + " " + r + "v" + (h - 2 * r) + "a" + r + " " + r + " 0 0 1 " + -r + " " + r + "h" + (2 * r - w) + "a" + r + " " + r + " 0 0 1 " + -r + " " + -r + "v" + (2 * r - h) + "a" + r + " " + r + " 0 0 1 " + r + " " + -r + "z";
function dwiStar(cx, cy, R, r, n) { n = n || 5; let d = ""; for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, q = i % 2 ? r : R; d += (i ? "L" : "M") + (cx + Math.cos(a) * q).toFixed(1) + " " + (cy + Math.sin(a) * q).toFixed(1); } return d + "z"; }
function dwiGear(cx, cy, R, r, n) { let d = ""; for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n, pts = [[a - 0.3, r], [a - 0.17, R], [a + 0.17, R], [a + 0.3, r]]; for (const [b, q] of pts) d += (d ? "L" : "M") + (cx + Math.cos(b) * q).toFixed(1) + " " + (cy + Math.sin(b) * q).toFixed(1); } return d + "z"; }
const dwiSpark = (x, y, s, c) => '<path d="M' + x + " " + (y - s) + "Q" + x + " " + y + " " + (x + s) + " " + y + "Q" + x + " " + y + " " + x + " " + (y + s) + "Q" + x + " " + y + " " + (x - s) + " " + y + "Q" + x + " " + y + " " + x + " " + (y - s) + 'z" fill="' + (c || "#fff") + '"/>';
const DWI_SHADOW = '<use href="#dwiSh"/>';
const DWI_INF = "M32 32c-5.4-7-9-10.2-14-10.2a10.2 10.2 0 0 0 0 20.4c5 0 8.6-3.2 14-10.2s9-10.2 14-10.2a10.2 10.2 0 0 1 0 20.4c-5 0-8.6-3.2-14-10.2z";
const DWI_BIRD = "M2.6 13.2c3-3.6 6.8-5 10.6-4.4l4.4-3.4 1 .5-2 4c1.8.6 3.2 1.6 4.8 3.2l-3.4.4c-1 1.8-3.2 3-5.6 3.2L5.6 21l.4-4.4C4.6 16 3.4 14.8 2.6 13.2z";
function dwiGrad(id, stops, v) { return '<linearGradient id="dwi' + id + '" x1="0" y1="0" x2="' + (v ? 0 : 0.35) + '" y2="1">' + stops.map((c, i) => '<stop offset="' + (i / (stops.length - 1)).toFixed(2) + '" stop-color="' + c + '"/>').join("") + "</linearGradient>"; }
const DWI_GRADS = {
  Gold: ["#fff6c2", "#ffd23c", "#eb9a12", "#b56806"], GoldIn: ["#d98a0e", "#f6b62a", "#ffe17a"], GoldD: ["#f2b02a", "#c27a0c", "#8a4f04"],
  Rim: ["#fff9d8", "#f7c948", "#c98a14", "#fff0a0"], Red: ["#ffa08a", "#f2493c", "#b71f2a", "#7e1020"], RedL: ["#ffb7a6", "#ff6a55", "#d83a32"],
  Blue: ["#c6efff", "#5aaeff", "#2a66d8", "#173f9e"], BlueD: ["#8fbcf0", "#4b78c8", "#2a4a92"], Green: ["#d4ff9e", "#6fd65a", "#2f9a3e", "#1b6a2c"],
  Purple: ["#f0dcff", "#b583ff", "#7d45e0", "#4a2296"], PurpleD: ["#b18ae8", "#6a3fc0", "#3c1e80"], Orange: ["#ffe0a0", "#ffa23a", "#ea6a14", "#a83e08"],
  Snow: ["#ffffff", "#eef4fc", "#c9d7ec"], Cream: ["#ffffff", "#fff3d8", "#f6cf92"], Wood: ["#d99a5e", "#9a5d2c", "#5e3415"], WoodL: ["#e8b27a", "#b0703a", "#74421c"],
  Silver: ["#ffffff", "#e2e8f2", "#a7b3c8", "#6c7891"], Glass: ["#e6fbff", "#86d6ff", "#3a8fd8"], Teal: ["#d8fff6", "#52e0c8", "#14988a"],
  Pink: ["#ffd6e6", "#ff76a8", "#c92d6c"], Navy: ["#6a7ee0", "#2f3f9a", "#161f5c"], Coral: ["#ffc0a8", "#ff765f", "#c9423a"]
};
const DWI_ART = {
  coin: () => dwiP(dwiC(32, 34.4, 23), "#a35d08", { sh: true, r: 0, g: false }) + dwiP(dwiC(32, 31, 23), "Gold") +
    '<circle cx="32" cy="31" r="16.4" fill="url(#dwiGoldIn)" stroke="#b5730c" stroke-width="1.6"/><path d="M39.6 24.6a10 10 0 1 0 0 12.8" fill="none" stroke="#7a4300" stroke-width="5.4" stroke-linecap="round"/><path d="M38.3 23.3a9.4 9.4 0 0 0-13.4 2.6" fill="none" stroke="#fff3b8" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>' + dwiSpark(18, 15, 5),
  feather: () => dwiP("M52 7C31 8 15 22 13 44l-6 12 4.4 1.8 5.4-11.4C38 45 53 30 52 7z", "Gold", { sh: true }) +
    '<path d="M40 25.5l6.5 1.6M34.4 31.6l7.4 2M28.6 37.4l7.2 1.8" stroke="#b06a08" stroke-width="1.8" stroke-linecap="round" fill="none"/><path d="M33 16.4l2 6.4M26.4 22.6l2.2 6.6M21 29.4l2 6" stroke="#fff6c8" stroke-width="1.5" stroke-linecap="round" fill="none" opacity=".8"/>' +
    '<path d="M48 11C38 21 26 33 15.6 48" fill="none" stroke="#7a4300" stroke-width="2.8" stroke-linecap="round"/><path d="M47 10.4C37.4 20 26 31.6 15.8 46.2" fill="none" stroke="#fff3c0" stroke-width="1" stroke-linecap="round"/>' + dwiSpark(49, 42, 4.6) + dwiSpark(56, 32, 2.6),
  play: () => dwiP("M20 12.6v38.8a3.2 3.2 0 0 0 4.9 2.7l30-19.4a3.2 3.2 0 0 0 0-5.4l-30-19.4A3.2 3.2 0 0 0 20 12.6z", "Cream", { sh: true }),
  levels: () => dwiP("M27 54 43 21 61 54z", "BlueD", { sh: true }) + dwiP("M43 21 37.6 32 41 30.2 43.6 33 46.4 30.2 49 31.6z", "Snow", { w: 0, r: 0, g: false }) +
    dwiP("M3 54 24 16 45 54z", "Blue", { sh: true }) + dwiP("M24 16 16.6 29.4 20.6 27.4 24 31 27.8 27.2 31.6 29.6z", "Snow", { w: 3, r: 0 }) +
    dwiP("M2 51h60v4.4a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 55.4z", "Green", { r: 1.2 }) +
    dwiS("M24 16V4.4", "#f6e7b8", 1.8) + dwiP("M25 4.4 38.6 9 25 13.6z", "Red", { w: 3.6, r: 1.1 }) + dwiP(dwiC(24, 4, 2.2), "Gold", { w: 2.6, r: 0 }),
  shop: () => dwiP(dwiR(9, 28, 46, 27, 3), "Cream", { sh: true }) + dwiP(dwiR(14.5, 36, 13, 19, 2.4), "Wood", { w: 3.4, r: 1.1 }) + '<circle cx="24.4" cy="46" r="1.4" fill="#ffd23c"/>' +
    dwiP(dwiR(32, 35, 17, 12, 2), "Glass", { w: 3.4, r: 1.1 }) + '<path d="M40.5 35.5v11M32.5 41h16" stroke="#fff" stroke-width="1.3" opacity=".6"/>' +
    dwiP("M8 12h48l5 16a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0z", "Red", { sh: true, r: 0, g: false }) +
    '<path d="M17.6 12h9.6L26.2 28a5.8 5.8 0 0 1-11.6 0zM36.8 12h9.6L49.4 28a5.8 5.8 0 0 1-11.6 0z" fill="url(#dwiSnow)"/>' +
    '<path d="M8 12h48l5 16a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0a5.8 5.8 0 0 1-11.6 0z" fill="url(#dwiGloss)" stroke="url(#dwiRim)" stroke-width="1.7" stroke-linejoin="round"/>' +
    dwiP(dwiR(5, 6.5, 54, 7, 3.5), "Gold", { w: 4 }),
  daily: () => dwiP(dwiR(9, 13, 46, 43, 6), "Snow", { sh: true }) + '<path d="M9 28v-9a6 6 0 0 1 6-6h34a6 6 0 0 1 6 6v9z" fill="url(#dwiRed)"/><path d="M9 28h46" stroke="' + DWI_INK + '" stroke-width="2.4"/>' +
    '<path d="' + dwiR(9, 13, 46, 43, 6) + '" fill="none" stroke="url(#dwiRim)" stroke-width="1.7"/>' + dwiP(dwiR(18.5, 6.5, 7, 13, 3.5), "Gold", { w: 3.4, r: 0 }) + dwiP(dwiR(38.5, 6.5, 7, 13, 3.5), "Gold", { w: 3.4, r: 0 }) +
    dwiP(dwiStar(32, 42, 10.5, 4.6), "Gold", { w: 3.2, r: 0.9 }),
  hardcore: () => dwiP(dwiC(32, 31, 24), "Red", { sh: true }) + '<circle cx="32" cy="31" r="18.4" fill="none" stroke="#6e0f18" stroke-width="2" opacity=".55"/>' + dwiP("M36 8 17.6 35h11.2l-4 21L46 27H34.4z", "Gold", { w: 4.2, r: 1.2 }),
  endless: () => dwiS(DWI_INF, "Purple", 9.6, { sh: true }) + '<path d="M9.6 28.6c2.4-3.8 6-5.4 10-4.8M40.6 25.4c2.6-1.8 5.6-2.4 8.8-1.6" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".85"/>' + dwiSpark(52, 14, 4.4),
  gift: () => dwiP("M32 22C27 11 14 8 14 15.5 14 21 24 22.5 32 22z", "Gold", { w: 4.2 }) + dwiP("M32 22C37 11 50 8 50 15.5 50 21 40 22.5 32 22z", "Gold", { w: 4.2 }) +
    dwiP(dwiR(10, 31, 44, 25, 3), "Red", { sh: true }) + dwiP(dwiR(7, 21, 50, 11, 3), "RedL", { sh: true }) + dwiP(dwiR(28, 21, 8, 35, 1.2), "Gold", { w: 3, r: 0 }) +
    '<path d="M28 31.2h8" stroke="#8a4f04" stroke-width="1.4" opacity=".6"/>' + dwiP(dwiC(32, 21.6, 4.4), "Gold", { w: 3.4, r: 0.9 }) + dwiSpark(50, 42, 3.6),
  settings: () => dwiP(dwiGear(32, 31, 26, 19.8, 8), "Silver", { sh: true }) + dwiP(dwiC(32, 31, 12.6), "Gold", { w: 3.6 }) + '<circle cx="32" cy="31" r="5.6" fill="#1d2560" stroke="' + DWI_INK + '" stroke-width="2"/><path d="M28.6 28.4a4.6 4.6 0 0 1 4.4-2" stroke="#7f93ff" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
  lock: () => dwiS("M21 31v-8.6a11 11 0 0 1 22 0V31", "Silver", 5.6, { sh: true }) + dwiP(dwiR(12, 28, 40, 27, 6), "Gold", { sh: true }) +
    '<path d="M32 35.6a4.2 4.2 0 0 0-2.3 7.7l-1.4 6h7.4l-1.4-6A4.2 4.2 0 0 0 32 35.6z" fill="#3a1f06"/><circle cx="17.4" cy="33.4" r="1.4" fill="#fff3b8"/><circle cx="46.6" cy="33.4" r="1.4" fill="#fff3b8"/><circle cx="17.4" cy="49.6" r="1.4" fill="#b06a08"/><circle cx="46.6" cy="49.6" r="1.4" fill="#b06a08"/>',
  check: () => dwiP(dwiC(32, 31, 24), "Green", { sh: true }) + dwiS("M20.4 32l8.2 8.2L44.4 23.8", "#ffffff", 5.4),
  star: () => dwiP(dwiStar(32, 32, 27, 12.4), "Gold", { sh: true }) + '<path d="' + dwiStar(32, 32, 15.5, 7.2) + '" fill="#fff6c8" opacity=".4"/>' + dwiSpark(50, 12, 4),
  birds: () => dwiP("M37 28C29 18 19 12 5 9.6c9 6 16 13.4 20 21.4z", "BlueD", { sh: true, r: 1.2 }) + dwiP("M17 33 3.6 27.4l6.4 6.6-6.4 6.6L17 35z", "BlueD", { r: 0 }) +
    dwiP("M13 34c6-6 16-9.4 27-8.4 6.4.6 11.4 3 14.6 6.4-3.2 3.4-8.4 5.8-14.6 6.2-11 .8-21-1.4-27-4.2z", "Blue", { sh: true }) +
    dwiP("M35 37C28 46.4 19 52.4 6 55.6c8.4-7 14.4-13.4 17.4-20.4z", "Blue", { sh: true, r: 1.2 }) +
    '<path d="M22 36.4c8 2.4 18 2.6 27.4.2" stroke="#d6ecff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".85"/>' +
    dwiP("M41.4 26.4c2.8 3.4 3 8.4.4 12l4.2 1.2c2.6-4 2.4-9.4-.6-13.4z", "Coral", { w: 3.2, r: 0 }) + dwiP("M42.6 31.4 29.4 27.6l3.4 6.6z", "Coral", { w: 3.2, r: 0 }) +
    dwiP("M54.4 30.6 61 32.4l-6.4 2z", "Gold", { w: 2.4, r: 0, g: false }) + '<circle cx="49.6" cy="30" r="2.6" fill="#fff" stroke="' + DWI_INK + '" stroke-width="1.2"/><circle cx="50.3" cy="30.2" r="1.3" fill="' + DWI_INK + '"/>',
  scarf: () => dwiP("M13.2 10.6l2.2 9.2 3-1.4-1.6-8.4z", "Red", { t: "translate(2 2) scale(2.5)", k: 2.5, sh: true }) + dwiP("M5 6.6c4.4 2 9.6 2 14 0l.6 3.6c-4.6 2.2-10.6 2.2-15.2 0z", "Coral", { t: "translate(2 2) scale(2.5)", k: 2.5, sh: true }) +
    '<g transform="translate(2 2) scale(2.5)"><path d="M6 8.6c3.6 1.1 8.4 1.1 12 0" fill="none" stroke="#ffd23c" stroke-width=".9" stroke-linecap="round"/><path d="M15.2 19.6l.3 1.4M16.4 19l.4 1.4M17.6 18.5l.4 1.3" stroke="#ffd23c" stroke-width=".7" stroke-linecap="round"/></g>',
  trail: () => '<g transform="translate(0 -1) scale(2.6)" fill="none" stroke-linecap="round"><path d="M2.8 17.6c4.6-.4 7.6-3.4 10.4-7.2M3.6 20c5.4-.6 9-4.2 11.6-8.2M5.8 21.6c5-.8 8.4-4 11-8" stroke="' + DWI_INK + '" stroke-width="4.2"/><path d="M2.8 17.6c4.6-.4 7.6-3.4 10.4-7.2" stroke="#ff5a5a" stroke-width="2.5"/><path d="M3.6 20c5.4-.6 9-4.2 11.6-8.2" stroke="#ffe04d" stroke-width="2.5"/><path d="M5.8 21.6c5-.8 8.4-4 11-8" stroke="#4fa8ff" stroke-width="2.5"/><path d="M3.4 17c3.6-.6 6-2.6 8.2-5.4" stroke="#fff" stroke-width=".7" opacity=".7"/></g>' +
    dwiP("M15.4 9.2l2.2-5 1.2 3.6 3.4 1.2-3.6 1.4-1.4 3.6z", "Gold", { t: "translate(0 -1) scale(2.6)", k: 2.6 }) + dwiSpark(56, 34, 3),
  hat: () => dwiP("M7 15.4l1.6-8.2a1.6 1.6 0 011.6-1.3h3.6a1.6 1.6 0 011.6 1.3l1.6 8.2z", "Purple", { t: "translate(-1.6 -6) scale(2.8)", k: 2.8, sh: true }) +
    dwiP("M8.2 11.4h7.6l.5 2.4H7.7z", "Red", { t: "translate(-1.6 -6) scale(2.8)", k: 2.8, w: 2.4, r: 0, g: false }) + dwiP(dwiR(27.6, 25.6, 8.8, 7.4, 1.4), "Gold", { w: 2.6, r: 0 }) +
    dwiP("M2.8 16.6a9.2 2.6 0 1 0 18.4 0a9.2 2.6 0 1 0-18.4 0z", "PurpleD", { t: "translate(-1.6 -6) scale(2.8)", k: 2.8, sh: true }),
  effect: () => dwiP("M10 3l1.6 4.8 4.8 1.6-4.8 1.6L10 15.8 8.4 11 3.6 9.4 8.4 7.8z", "Gold", { t: "translate(1 2) scale(2.6)", k: 2.6, sh: true }) +
    dwiP("M17.4 12.4l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z", "Teal", { t: "translate(1 2) scale(2.6)", k: 2.6, sh: true }) + dwiP(dwiC(47, 15, 4), "Coral", { w: 3 }),
  theme: () => dwiP("M12 3.4c-5 0-8.8 3.6-8.8 8.2 0 4.4 3.4 8 7.6 8 1.4 0 1.9-.9 1.6-2-.4-1.4.4-2.6 1.9-2.6h2.2c2.6 0 4.4-1.8 4.4-4.2 0-4-4-7.4-8.9-7.4z", "Cream", { t: "translate(2 1) scale(2.5)", k: 2.5, sh: true }) +
    [[22, 28.5, "Red"], [28.5, 19.5, "Orange"], [39, 20, "Green"], [45.5, 28.5, "Blue"]].map(c => dwiP(dwiC(c[0], c[1], 4), c[2], { w: 2.6, r: 0 })).join("") + dwiS("M52 50 41 38", "WoodL", 3) + dwiP(dwiC(40, 37, 3), "Purple", { w: 2.6, r: 0 }),
  archive: () => dwiP(dwiR(8, 28, 48, 27, 4), "Wood", { sh: true }) + dwiP("M8 31v-6a12 12 0 0 1 12-12h24a12 12 0 0 1 12 12v6z", "WoodL", { sh: true }) +
    dwiP(dwiR(15, 13.4, 6, 41.4, 1.4), "Gold", { w: 2.6, r: 0 }) + dwiP(dwiR(43, 13.4, 6, 41.4, 1.4), "Gold", { w: 2.6, r: 0 }) + dwiP(dwiR(26.5, 26, 11, 13, 2.4), "Gold", { w: 3 }) +
    '<path d="M32 30.4a2 2 0 0 0-1 3.7l-.6 2.6h3.2l-.6-2.6a2 2 0 0 0-1-3.7z" fill="#3a1f06"/>',
  collection: () => dwiP("M6.4 3.6h11.2a1.2 1.2 0 011.2 1.2v15.8l-6.8-4.2-6.8 4.2V4.8a1.2 1.2 0 011.2-1.2z", "Navy", { t: "translate(2 0) scale(2.5)", k: 2.5, sh: true }) + dwiP(dwiStar(32, 25, 10.5, 4.6), "Gold", { w: 3.2, r: 0.9 }),
  sparkburst: () => '<g stroke-linecap="round"><path d="M32 6v11M32 45v11M6 31h11M47 31h11M13.6 12.6l7.8 7.8M42.6 41.6l7.8 7.8M13.6 49.4l7.8-7.8M42.6 20.4l7.8-7.8" stroke="' + DWI_INK + '" stroke-width="7"/><path d="M32 6v11M32 45v11M6 31h11M47 31h11M13.6 12.6l7.8 7.8M42.6 41.6l7.8 7.8M13.6 49.4l7.8-7.8M42.6 20.4l7.8-7.8" stroke="#ffd23c" stroke-width="3.4"/></g>' + dwiP(dwiC(32, 31, 9), "Gold", { sh: true }),
  trophy: () => dwiS("M18 13c-9 0-11.6 4.4-10.2 10.6 1.4 6.4 7 10 12.4 10M46 13c9 0 11.6 4.4 10.2 10.6-1.4 6.4-7 10-12.4 10", "GoldD", 3.4) +
    dwiP("M16 8h32v13c0 10.6-6.8 17.4-16 17.4S16 31.6 16 21z", "Gold", { sh: true }) + dwiP("M27.6 37.4h8.8l1.4 8h-11.6z", "GoldD", { w: 3.6, r: 0 }) +
    dwiP("M17 57v-5.4c0-2.6 2.2-4.6 4.6-4.6h20.8c2.4 0 4.6 2 4.6 4.6V57z", "Wood", { sh: true }) + dwiP(dwiR(25, 49.6, 14, 4.8, 1.2), "Gold", { w: 0, r: 0, g: false }) +
    '<path d="M22.6 12.6v8.6c0 5 2.4 9 6 10.4" fill="none" stroke="#fff8d0" stroke-width="2.8" stroke-linecap="round" opacity=".9"/><path d="' + dwiStar(32, 21, 7.6, 3.4) + '" fill="#c97a0a"/><path d="' + dwiStar(32, 20.2, 6.6, 3) + '" fill="#ffe57a"/>' + dwiSpark(47, 8.6, 4.4),
  medal: () => dwiP("M19 4h10l7 22H26z", "Blue", { sh: true, r: 1.1 }) + dwiP("M45 4H35l-7 22h10z", "Red", { sh: true, r: 1.1 }) +
    dwiP(dwiC(32, 39, 17), "Gold", { sh: true }) + '<circle cx="32" cy="39" r="11.6" fill="url(#dwiGoldIn)" stroke="#b5730c" stroke-width="1.6"/>' +
    '<path d="' + dwiStar(32, 39.6, 8, 3.6) + '" fill="#b06a08"/><path d="' + dwiStar(32, 38.8, 7.2, 3.2) + '" fill="#fff0a0"/>' + dwiSpark(48, 26, 4),
  modes: () => dwiP("M32 4.6 55 12.6v15.6c0 14.6-9.8 24-23 29.2C18.8 52.2 9 42.8 9 28.2V12.6z", "Purple", { sh: true }) +
    '<path d="M32 11 49 17v11.4c0 10.6-7 17.6-17 21.8-10-4.2-17-11.2-17-21.8V17z" fill="#3c1e80" opacity=".5"/>' +
    dwiS(DWI_INF, "Gold", 4.6, { t: "translate(10.2 9.2) scale(.68)" }) + dwiSpark(47, 13, 3.4),
  home: () => dwiP("M14 30 32 15l18 15v22a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z", "Cream", { sh: true }) + dwiP(dwiR(40, 10, 7, 13, 1.4), "Red", { w: 3.4, r: 0 }) +
    dwiP("M5.6 30.4 32 8.4l26.4 22-4.6 5.4L32 17.6 10.2 35.8z", "Red", { sh: true }) + dwiP("M26 55V43.6a6 6 0 0 1 12 0V55z", "Wood", { w: 3.4, r: 1.1 }) + '<circle cx="34.6" cy="49" r="1.2" fill="#ffd23c"/>',
  crown: () => dwiP("M7 21 19.6 33 32 12l12.4 21L57 21l-5 30H12z", "Gold", { sh: true }) + dwiP(dwiR(11, 44.6, 42, 9, 2.4), "GoldD", { sh: true, r: 1.2 }) +
    dwiP(dwiC(7, 19.6, 3.4), "Gold", { w: 3 }) + dwiP(dwiC(32, 10.4, 3.6), "Gold", { w: 3 }) + dwiP(dwiC(57, 19.6, 3.4), "Gold", { w: 3 }) +
    dwiP(dwiC(20.4, 49.1, 2.6), "Red", { w: 2.2, r: 0 }) + dwiP(dwiC(32, 49.1, 3), "Blue", { w: 2.2, r: 0 }) + dwiP(dwiC(43.6, 49.1, 2.6), "Green", { w: 2.2, r: 0 }),
  ticket: () => '<g transform="rotate(-14 32 32)">' + dwiP("M5 20a4 4 0 0 1 4-4h46a4 4 0 0 1 4 4v6a6 6 0 0 0 0 12v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-6a6 6 0 0 0 0-12z", "Gold", { sh: true }) +
    '<path d="M21 17.4v29.2" stroke="#9a5f0c" stroke-width="2" stroke-dasharray="2.6 2.6"/><path d="' + dwiStar(40, 32, 9.6, 4.2) + '" fill="#c97a0a"/><path d="' + dwiStar(40, 31.2, 8.6, 3.8) + '" fill="#fff3b0"/><path d="M10 24h6M10 32h6M10 40h6" stroke="#b06a08" stroke-width="2" stroke-linecap="round"/></g>' + dwiSpark(55, 10, 3.6),
  coins: () => dwiP(dwiC(23, 38, 16), "#a35d08", { sh: true, r: 0, g: false }) + dwiP(dwiC(23, 35.6, 16), "Gold") + '<circle cx="23" cy="35.6" r="10.6" fill="url(#dwiGoldIn)" stroke="#b5730c" stroke-width="1.4"/>' +
    dwiP(dwiC(41, 28, 16), "#a35d08", { sh: true, r: 0, g: false }) + dwiP(dwiC(41, 25.6, 16), "Gold") + '<circle cx="41" cy="25.6" r="10.6" fill="url(#dwiGoldIn)" stroke="#b5730c" stroke-width="1.4"/><path d="M45.4 21.2a6.4 6.4 0 1 0 0 8.8" fill="none" stroke="#7a4300" stroke-width="3.6" stroke-linecap="round"/>' + dwiSpark(30, 10, 4),
  sun: () => '<g stroke-linecap="round"><path d="M32 4v8M32 50v8M5 31h8M51 31h8M12.6 11.6l5.6 5.6M45.8 44.8l5.6 5.6M12.6 50.4l5.6-5.6M45.8 17.2l5.6-5.6" stroke="' + DWI_INK + '" stroke-width="8"/><path d="M32 4v8M32 50v8M5 31h8M51 31h8M12.6 11.6l5.6 5.6M45.8 44.8l5.6 5.6M12.6 50.4l5.6-5.6M45.8 17.2l5.6-5.6" stroke="#ffc23a" stroke-width="4.2"/></g>' + dwiP(dwiC(32, 31, 14), "Gold", { sh: true }),
  fire: () => dwiP("M32 58c-11 0-18-7.4-18-17 0-8.8 6.2-14 9.4-21 1.2 5 3.6 7.8 6.8 9.4C30 21.4 34 14.4 42 9.8c-1.6 7.8 2 12 5.2 16.4 2.6 4 3.8 8 3.8 12C51 50 43.2 58 32 58z", "Orange", { sh: true }) +
    dwiP("M32 56c-6 0-9.6-4-9.6-9.2 0-5.6 4.2-8.6 6.2-13.2 1.4 3.2 3.2 4.8 5 5.6.8-3 2.4-5.4 5-7-.4 4.4 1.6 6.4 2.8 9 .8 1.6 1.2 3.4 1.2 5.2C42.6 52 38 56 32 56z", "#ffe27a", { w: 0, r: 0 }),
  paw: () => dwiP("M32 34c-8 0-15 7-15 13.4 0 5 4 7.6 8 7.6 3 0 4.6-1.6 7-1.6s4 1.6 7 1.6c4 0 8-2.6 8-7.6C47 41 40 34 32 34z", "Gold", { sh: true }) +
    [[14, 27, 5.4], [24.4, 16.6, 5.6], [39.6, 16.6, 5.6], [50, 27, 5.4]].map(c => dwiP(dwiC(c[0], c[1], c[2]), "Gold", { sh: true, w: 4 })).join(""),
  clock: () => dwiP(dwiC(32, 32, 24), "Snow", { sh: true }) + '<circle cx="32" cy="32" r="18.6" fill="none" stroke="#c9d7ec" stroke-width="1.6"/><path d="M32 17v4M32 43v4M17 32h4M43 32h4" stroke="#5a6a8c" stroke-width="2.6" stroke-linecap="round"/>' + dwiS("M32 21.6V32l7.4 5", "#1d2560", 3) + dwiP(dwiC(32, 32, 3), "Gold", { w: 2, r: 0 }),
  note: () => dwiS("M22 46V16l26-6v30", "#1d2560", 3.6) + dwiS("M22 18l26-6", "Gold", 5) + dwiP("M15 46a8 6 0 1 0 16 0a8 6 0 1 0-16 0z", "Purple", { sh: true, t: "rotate(-18 23 46)" }) + dwiP("M41 40a8 6 0 1 0 16 0a8 6 0 1 0-16 0z", "Purple", { sh: true, t: "rotate(-18 49 40)" }),
  headphones: () => dwiS("M12 38v-6a20 20 0 0 1 40 0v6", "Silver", 5, { sh: true }) + dwiP(dwiR(7, 33, 13, 22, 5), "Blue", { sh: true }) + dwiP(dwiR(44, 33, 13, 22, 5), "Blue", { sh: true }) +
    dwiP(dwiR(17, 36, 5, 16, 2), "Gold", { w: 2.6, r: 0 }) + dwiP(dwiR(42, 36, 5, 16, 2), "Gold", { w: 2.6, r: 0 }),
  film: () => dwiP(dwiR(8, 25, 48, 30, 4), "Navy", { sh: true }) + '<g transform="rotate(-16 8 25)">' + dwiP(dwiR(8, 15, 48, 10, 2.4), "Snow", { sh: true }) + '<path d="M16 15l-6 10M28 15l-6 10M40 15l-6 10M52 15l-6 10" stroke="#1d2560" stroke-width="4.4"/></g>' +
    dwiP("M27 33.4v14.4L39.6 40.6z", "Gold", { w: 3, r: 0.8 }),
  download: () => dwiP(dwiC(32, 31, 24), "Green", { sh: true }) + dwiS("M32 17v24M22.6 32.4 32 41.8l9.4-9.4M20 46.6h24", "#ffffff", 4.4),
  upload: () => dwiP(dwiC(32, 31, 24), "Blue", { sh: true }) + dwiS("M32 43V19M22.6 27.6 32 18.2l9.4 9.4M20 46.6h24", "#ffffff", 4.4),
  tree: () => dwiP("M32 5 50 30H40l12 16H12l12-16H14z", "Green", { sh: true }) + dwiP(dwiR(28, 46, 8, 10, 1.6), "Wood", { w: 3, r: 0 }) + dwiP(dwiStar(32, 7, 6.4, 2.8), "Gold", { w: 2.8, r: 0.8 }) +
    '<circle cx="26" cy="26" r="2.2" fill="#ff4b4b"/><circle cx="38" cy="38" r="2.2" fill="#ffd84a"/><circle cx="24" cy="41" r="2.2" fill="#4bd1ff"/><circle cx="35" cy="20" r="2" fill="#ffd84a"/>'
};
/* round 4 (t358u): every remaining glyph on every screen comes from this sprite (back/plus, world icons, dialog glyphs, rarity gem, sound) */
Object.assign(DWI_ART, {
  back: () => dwiS("M40 11 19 32l21 21", "Gold", 10.4, { sh: true }),
  plus: () => dwiS("M32 13v38M13 32h38", "Cream", 10.4, { sh: true }),
  leaf: () => dwiP("M9 53C6 27 23 9 56 7 58 38 42 57 13 55z", "Green", { sh: true }) + '<path d="M12 52C24 38 36 26 51 12" fill="none" stroke="#1b6a2c" stroke-width="2.6" stroke-linecap="round"/><path d="M27 37l-1-10M35 29l-1-9M21 44l-8-3" fill="none" stroke="#1b6a2c" stroke-width="1.8" stroke-linecap="round"/>',
  flower: () => [0, 1, 2, 3, 4].map(i => { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; return dwiP(dwiC((32 + Math.cos(a) * 15.5).toFixed(1), (32 + Math.sin(a) * 15.5).toFixed(1), 11.4), "Pink", { w: 3.6, r: 1 }); }).join("") + dwiP(dwiC(32, 32, 8.4), "Gold", { w: 3.4, r: 1 }),
  sunset: () => dwiP("M11 45a21 21 0 0 1 42 0z", "Orange", { sh: true }) + dwiS("M32 8v6M13.4 17l4 4M50.6 17l-4 4M4 36h6M54 36h6", "Gold", 3.4) + dwiP(dwiR(4, 44, 56, 7, 3.5), "Gold", { w: 3.8 }) + dwiS("M14 57h36", "Glass", 4.2),
  snow: () => dwiS("M32 7v50M10.6 19.5l42.8 25M10.6 44.5l42.8-25", "Glass", 5.4, { sh: true }) + dwiS("M25 12l7 6 7-6M25 52l7-6 7 6", "Snow", 3.2) + dwiP(dwiC(32, 32, 6.4), "Gold", { w: 3.2, r: 0.9 }),
  burst: () => dwiP(dwiStar(32, 32, 27, 14, 9), "Orange", { sh: true }) + dwiP(dwiStar(32, 32, 16.5, 8.4, 9), "Gold", { w: 2.8, r: 0.8 }),
  party: () => dwiP("M9 56 21 21l22 22z", "Gold", { sh: true }) + dwiS("M17 35l12 12M13.4 46l8 8", "Red", 3) + dwiS("M36 10c5 2 7 6 6 11M47 25c4-1 8 0 11 4", "Pink", 3.2) + dwiP(dwiC(48, 12, 3.6), "Red", { w: 2.6, r: 0 }) + dwiP(dwiC(54, 40, 3.2), "Teal", { w: 2.6, r: 0 }) + dwiP(dwiC(30, 8, 3), "Purple", { w: 2.6, r: 0 }),
  speaker: () => dwiP("M8 24h12L35 11v42L20 40H8z", "Silver", { sh: true }) + dwiS("M43 23c5 5 5 13 0 18", "Gold", 4.6) + dwiS("M49 14c9 9 9 27 0 36", "Gold", 4.2),
  speakerOff: () => dwiP("M8 24h12L35 11v42L20 40H8z", "Silver", { sh: true }) + dwiS("M43 24l14 15M57 24 43 39", "Red", 4.6),
  retry: () => dwiS("M51 33a19 19 0 1 1-6-14", "Cream", 8.4, { sh: true }) + dwiP("M55 7l1 22-21-5z", "Cream", { w: 3.6, r: 0.8 }),
  next: () => dwiS("M10 32h36", "Cream", 9.4, { sh: true }) + dwiS("M33 15l19 17-19 17", "Cream", 9.4),
  skull: () => dwiP("M32 7C19 7 10 16 10 28c0 7 4 12 9 15v10h26V43c5-3 9-8 9-15C54 16 45 7 32 7z", "Silver", { sh: true }) + dwiP(dwiC(23, 29, 6.2), DWI_INK, { w: 0, r: 0, g: false }) + dwiP(dwiC(41, 29, 6.2), DWI_INK, { w: 0, r: 0, g: false }) + dwiS("M32 36l-3 6h6z", DWI_INK, 2) + dwiS("M25 53v-6M32 53v-6M39 53v-6", DWI_INK, 2),
  gem: () => '<path d="M32 7 53 24 32 58 11 24z" fill="currentColor" stroke="' + DWI_INK + '" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/><path d="M11 24 32 7l21 17z" fill="#fff" opacity=".3"/><path d="M11 24h21v34z" fill="#000" opacity=".16"/><path d="M32 24h21L32 58z" fill="#000" opacity=".06"/><path d="M32 7 53 24 32 58 11 24z" fill="url(#dwiGloss)" stroke="url(#dwiRim)" stroke-width="1.8" stroke-linejoin="round"/><path d="M19 22l7-9" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>'
});
function dwiDefsHtml() {
  return Object.keys(DWI_GRADS).map(k => dwiGrad(k, DWI_GRADS[k], k === "Rim")).join("") +
    '<linearGradient id="dwiGloss" x1="0" y1="0" x2=".55" y2=".85"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".42" stop-color="#fff" stop-opacity=".14"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
    '<symbol id="dwiSh" viewBox="0 0 64 64"><ellipse cx="32" cy="58.6" rx="19" ry="3.1" fill="#05031a" opacity=".28"/></symbol>';
}
function dwiSymbol(k) { return '<symbol id="dwi-' + k + '" viewBox="0 0 64 64">' + DWI_SHADOW + DWI_ART[k]() + "</symbol>"; }
function dwiSprite(keys) { // keys omitted = all (used by the icon sheet / tests)
  const list = keys || Object.keys(DWI_ART);
  return '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>' + dwiDefsHtml() + "</defs>" + list.map(dwiSymbol).join("") + "</svg>";
}
const DWI_BOOT = ["coin", "feather", "play", "levels", "settings", "gift", "shop", "home", "birds", "crown", "trophy", "medal", "modes"];
const DWI_MOUNTED = Object.create(null);
let dwiSvg = null;
function dwiEnsure(names) {
  if (!dwiSvg) return;
  const list = Array.isArray(names) ? names : names != null ? [names] : [];
  for (let i = 0; i < list.length; i++) {
    const k = list[i]; if (!k || DWI_MOUNTED[k] || !DWI_ART[k]) continue;
    dwiSvg.insertAdjacentHTML("beforeend", dwiSymbol(k)); DWI_MOUNTED[k] = 1;
  }
}
function dwiUse(k, cls) {
  dwiEnsure(k);
  return '<svg class="dwi dwi-' + k + (cls ? " " + cls : "") + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><use href="#dwi-' + k + '"/></svg>';
}
/* emoji / text glyphs -> sprite icon. I18N text is untouched; only the rendered glyph is swapped, anywhere inside a screen (leading, inline or trailing). */
const DWI_EMOJI = { "⚙": "settings", "🎁": "gift", "🎵": "note", "🎧": "headphones", "🎞": "film", "⬇": "download", "⬆": "upload", "🏆": "trophy", "🔒": "lock", "🪶": "feather", "🐦": "birds", "🎄": "tree",
  "🌿": "leaf", "🍃": "leaf", "🌺": "flower", "🌅": "sunset", "❄": "snow", "✨": "sparkburst", "🔊": "speaker", "🔇": "speakerOff", "💥": "burst", "🥉": "medal", "🎉": "party", "🔥": "fire", "★": "star", "☠": "skull", "🪙": "coin",
  "↻": "retry", "→": "next", "▶": "play" };
const DWI_WEAK = { "↻": 1, "→": 1, "▶": 1 }; // plain arrows only become icons inside buttons (never in running text)
const DWI_EM_KEYS = Object.keys(DWI_EMOJI).join("|");
const DWI_EM_TEST = new RegExp("(?:" + DWI_EM_KEYS + ")", "u");
const DWI_EM_RX = new RegExp("(\\s*)(" + DWI_EM_KEYS + ")\\uFE0F?(\\s*)", "gu");
function dwiSwapIn(root) {
  if (!root) return;
  const todo = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
    if (!DWI_EM_TEST.test(n.nodeValue)) return 2; const p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|TEXTAREA|OPTION|TITLE)$/.test(p.tagName) || p.closest(".dwi-em,[data-dw2-t],[data-no-dwi]")) return 2; return 1; } });
  let n; while ((n = w.nextNode())) todo.push(n);
  for (const tn of todo) {
    const text = tn.nodeValue, p = tn.parentElement, inBtn = !!p.closest("button");
    const frag = document.createDocumentFragment(); let last = 0, any = false, m; DWI_EM_RX.lastIndex = 0;
    while ((m = DWI_EM_RX.exec(text))) {
      if (DWI_WEAK[m[2]] && !inBtn) continue;
      const before = text.slice(last, m.index), after = text.slice(m.index + m[0].length);
      if (before) frag.appendChild(document.createTextNode(before));
      const hasB = before.trim() !== "" && !!m[1], hasA = /\S/.test(after) && !!m[3];
      const span = document.createElement("span"); span.className = "dwi-em" + (hasB && m[1] ? " dwi-b" : "") + (hasA ? " dwi-a" : ""); span.setAttribute("aria-hidden", "true"); span.innerHTML = dwiUse(DWI_EMOJI[m[2]]);
      frag.appendChild(span); last = m.index + m[0].length; any = true;
    }
    if (!any) continue; const rest = text.slice(last); if (rest) frag.appendChild(document.createTextNode(rest));
    tn.parentNode.replaceChild(frag, tn);
  }
}
function dwiSwapEmoji(root) { if (root) { dwiSwapIn(root); return; } document.querySelectorAll(".overlay").forEach(r => { if (!r.hidden) dwiSwapIn(r); }); }
/* empty state for Rekord (plain sentence -> trophy + sentence); same text, same element */
function dwiEmptyStates() {
  const rl = document.getElementById("recordsList");
  if (rl && !rl.hidden && !rl.children.length && rl.textContent.trim()) { const t = rl.textContent.trim(); rl.innerHTML = '<div class="dwp-empty">' + dwiUse("trophy", "dwp-empty-ico") + "<p></p></div>"; rl.querySelector("p").textContent = t; }
}
if (DWP_ON) {
  try {
    const spr = document.createElement("div"); spr.id = "dwiSprite"; spr.setAttribute("aria-hidden", "true"); spr.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    spr.innerHTML = dwiSprite([]); (document.body || document.documentElement).appendChild(spr);
    dwiSvg = spr.querySelector("svg");
    document.documentElement.classList.add("dwi-on");
    // dwIcon(): 24x24 bodies -> sprite symbols (same names). Ensure the symbol the first time the icon is drawn.
    const _dwiIconFn = dwIcon;
    dwIcon = function (name, cls) { dwiEnsure(name); return _dwiIconFn(name, cls); };
    if (typeof dwRarityGem === "function" && typeof DW_RARITY !== "undefined") { dwRarityGem = function (r) { const c = (DW_RARITY[r] || DW_RARITY.common).c; dwiEnsure("gem"); return '<svg class="dw-ico dw-gem dw-gem-' + r + '" viewBox="0 0 64 64" aria-hidden="true" focusable="false" style="color:' + c + '"><use href="#dwi-gem"/></svg>'; }; }
    for (const k of Object.keys(DW_ICON_PATHS)) if (DWI_ART[k]) DW_ICON_PATHS[k] = '<use href="#dwi-' + k + '" width="24" height="24"/>';
    // Menu v2 (Hem tiles, nav, Spela, Butik nav): records = Rekord trophy, trophy slot = Utmaningar medal
    if (typeof MenuV2 !== "undefined" && MenuV2.ICONS) {
      const M = MenuV2.ICONS, map = { levels: "levels", shop: "shop", trophy: "medal", records: "trophy", modes: "modes", gift: "gift", home: "home", bird: "birds", crown: "crown", play: "play" };
      dwiEnsure(DWI_BOOT);
      for (const k in map) M[k] = dwiUse(map[k]);
      document.querySelectorAll("#menuOv [data-dw2-ico]").forEach(n => { const k = n.getAttribute("data-dw2-ico"); if (map[k]) n.innerHTML = M[k]; });
    } else dwiEnsure(DWI_BOOT);
    // Butik chrome: getters so shop symbols are created the first time the shop (or another screen) reads them
    ["star", "gift", "ticket", "coins", "clock", "sun", "fire", "paw", "back", "plus", "birds"].forEach(k => {
      Object.defineProperty(DWP_ICO, k, { configurable: true, enumerable: true, get: function () { return dwiUse(k); } });
    });
    // emoji in visible dialogs/settings only; hidden overlays stay untouched until opened
    let q = 0; const run = () => { q = 0; try { dwiSwapEmoji(); dwiEmptyStates(); const mb = document.getElementById("muteBtn"); if (mb) dwiSwapIn(mb); } catch (e) {} };
    run();
    const mo = new MutationObserver(() => { if (!q) q = requestAnimationFrame(run); });
    { const mb = document.getElementById("muteBtn"); if (mb) mo.observe(mb, { childList: true }); }
    document.querySelectorAll(".overlay").forEach(ov => mo.observe(ov, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] }));
  } catch (e) { console.warn("[dwi] sprite skipped", e); }
}
/* Logik/moderering/mock-backend: src/social-core.js (window.DWSocial). Stil: src/social-styles.js. Presentation + routing;
   inga sim/RNG-ändringar, inga Coins/Guldfjädrar. Delad scope med övriga delar: S = spelets tillstånd, därför heter API:t SOC här. */
function socRunEnd(cleared) { // called by 30-flow at the end of every run (crash or clear); no-op without the flag
  try {
    if (!window.DWSocial || !DWSocial.enabled || S.simMode) return;
    let sandbox = false; try { sandbox = !!tuSandboxRun(); } catch (e) {}
    const r = DWSocial.onRunEnd({ mode: S.runMode || "adventure", cleared: !!cleared, continued: !!(S.runContinued || S.continueUsed), sandbox, obstacles: S.score | 0 });
    if (r && r.unlocked && r.unlocked.length) SocUI.toast(DWSocial.pinSvg(r.unlocked[0], 30), "Ny pin: " + DWSocial.PIN_BY_ID[r.unlocked[0]].sv);
  } catch (e) {}
}
const SocUI = (() => {
  const api = { open() {}, openWheel() {}, attachPinBar() { return null; }, toast() {}, refreshMenu() {} };
  if (!window.DWSocial || !DWSocial.enabled) return api;
  const SOC = DWSocial, esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ERR = { "name-length": "Namnet ska vara 3–20 tecken.", "name-chars": "Bara bokstäver, siffror, mellanslag och bindestreck.", "name-pii": "Inga telefonnummer, länkar eller kontaktuppgifter.",
    "name-word": "Det namnet går inte att använda.", "name-reserved": "Det namnet är reserverat.", "name-caps": "Skriv inte bara med versaler.", "name-taken": "Namnet är redan taget.",
    "in-club": "Du är redan med i en klubb.", full: "Klubben är full (30 av 30).", closed: "Klubben är stängd.", code: "Fel klubbkod.", "code-format": "Koden ser ut så här: DW-XXXX-XXXX.",
    "code-checksum": "Koden stämmer inte. Kontrollera tecknen.", "not-found": "Hittade ingen spelare med den koden.", self: "Det är din egen kod.", already: "Ni är redan vänner.",
    max: "Du har redan 100 vänner.", rate: "Lugnt nu – vänta en sekund.", offline: "Den lokala servern svarar inte.", unknown: "Okänt meddelande." };
  const LOCK = { default: "", club: "Klubbens veckomål", clubMaster: "Veckomål 100 %", "friends:1": "Första vännen", "friends:5": "5 vänner", "runs:25": "25 slutförda rundor", "days:7": "7 aktiva dagar", "event:jul": "Julevent: 10 rundor" };
  let ov = null, wheel = null, toastEl = null, tab = "club", view = null, fview = null, clubs = null, err = "", createOpen = false, inviteFor = null, moreFor = null, confirmLeave = false, confirmWipe = false, editSlot = -1;
  const B = () => SOC.backend, me = () => SOC.me();
  function injectCss() { if (document.getElementById("socStyles")) return; const st = document.createElement("style"); st.id = "socStyles"; st.textContent = window.SOC_STYLES || ""; document.head.appendChild(st); document.body.classList.add("soc-on"); }
  function toast(icon, text) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.id = "socToast"; toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.innerHTML = (icon || "") + "<span>" + esc(text) + "</span>"; toastEl.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { toastEl.hidden = true; }, 2600);
  }
  const itemHtml = (slot, size) => /^p:/.test(slot) ? '<span class="soc-bub">' + esc((SOC.PHRASE_BY_ID[slot.slice(2)] || {}).sv || "") + "</span>" : SOC.pinSvg(slot.slice(2), size || 40);
  const nameOf = (id, fallback) => { if (id === SOC.load().me.id) return "Du"; const m = view && view.members && view.members.find(x => x.id === id); return m ? m.name : fallback || SOC.anonName(id); };
  function untilMonday() {
    const t0 = SOC.now(), w = SOC.isoWeek(SOC.stockholmDay(t0)); let lo = t0, hi = t0 + 8 * 86400e3;
    while (hi - lo > 60e3) { const m = (lo + hi) / 2; if (SOC.isoWeek(SOC.stockholmDay(m)) === w) lo = m; else hi = m; }
    const mins = Math.ceil((hi - t0) / 60e3), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60);
    return (d ? d + " d " : "") + h + " h";
  }
  /* ---------- Klubb ---------- */
  function clubCard(c) {
    const act = c.members >= c.max ? '<button class="soc-btn small ghost" disabled>Full</button>' : c.join === "invite" ? '<button class="soc-btn small ghost" data-invite="' + esc(c.id) + '">Ange kod</button>'
      : '<button class="soc-btn small" data-join="' + esc(c.id) + '">Gå med</button>';
    return '<div class="soc-club"><span class="soc-badge" style="--c:' + esc(c.color) + '">' + SOC.pinSvg(c.badge, 40) + '</span><div class="soc-grow" style="flex:1;min-width:0"><b>' + esc(c.name) + "</b><small>" +
      c.members + " / " + c.max + " medlemmar · " + esc(SOC.JOIN_TYPES[c.join]) + '</small><div class="soc-chips">' + c.tags.map(t => '<span class="soc-chip">' + esc(t) + "</span>").join("") + "</div></div>" + act + "</div>" +
      (inviteFor === c.id ? '<div class="soc-row" style="margin:-2px 0 10px"><input class="soc-input soc-grow" id="socInvCode" maxlength="14" placeholder="KL-XXXX-XXXX" autocomplete="off"><button class="soc-btn small" data-joincode="' + esc(c.id) + '">Gå med</button></div>' : "");
  }
  function createForm() {
    const d = SOC.load(), owned = Object.keys(d.pins.owned), f = createForm.s = createForm.s || { badge: "glad", color: SOC.CLUB_COLORS[0], tags: [], join: "open" };
    return '<div class="soc-panel"><div class="soc-sec">Skapa klubb</div><input class="soc-input" id="socClubName" maxlength="20" placeholder="Klubbens namn" autocomplete="off" spellcheck="false">' +
      '<p class="soc-note">Märke</p><div class="soc-pick">' + owned.map(id => '<button data-cbadge="' + id + '" class="' + (f.badge === id ? "on" : "") + '" aria-label="' + esc(SOC.PIN_BY_ID[id].sv) + '">' + SOC.pinSvg(id, 34) + "</button>").join("") + "</div>" +
      '<p class="soc-note">Färg</p><div class="soc-pick">' + SOC.CLUB_COLORS.map(c => '<button class="soc-swatch' + (f.color === c ? " on" : "") + '" style="--c:' + c + '" data-ccolor="' + c + '" aria-label="Färg"></button>').join("") + "</div>" +
      '<p class="soc-note">Beskrivning (välj upp till 3 – ingen fritext)</p><div class="soc-pick">' + SOC.CLUB_TAGS.map(t => '<button data-ctag="' + esc(t) + '" class="' + (f.tags.includes(t) ? "on" : "") + '">' + esc(t) + "</button>").join("") + "</div>" +
      '<div class="soc-seg">' + Object.entries(SOC.JOIN_TYPES).map(([k, v]) => '<button data-cjoin="' + k + '" class="' + (f.join === k ? "on" : "") + '">' + esc(v) + "</button>").join("") + "</div>" +
      '<p class="soc-note">Det finns inga nivåkrav. Alla får gå med, och ingen kan tas bort för att de är "för låga".</p>' +
      '<div class="soc-row" style="margin-top:8px"><button class="soc-btn" data-ccreate>Skapa</button><button class="soc-btn ghost" data-ccancel>Avbryt</button></div></div>';
  }
  function goalPanel(v) {
    const g = v.goal, mine = (v.members.find(m => m.id === SOC.load().me.id) || {}).week | 0, rw = SOC.tierRewards(v.week), got = SOC.load().rewards[v.week] || [];
    const cell = (r, i) => { const t = g.tiers[i], ok = t.reached; let art = "";
      if (r.pin) art = SOC.pinSvg(r.pin, 34); else if (r.frame) art = '<span class="soc-frame"></span>'; else art = '<span class="soc-star">★</span>';
      const lab = r.pin === "mastare" ? "Mästarflock" : r.pin ? "Pin: " + SOC.PIN_BY_ID[r.pin].sv : r.frame ? (SOC.FRAMES.find(x => x.id === r.frame) || {}).sv : "Klubbstjärna";
      return '<div class="' + (ok ? "ok" : "") + '">' + art + "<br>" + esc(lab) + "<br><small>" + (got.includes(r.tier) ? "✓ Mottagen" : ok ? "✓ Klar" : Math.round(SOC.GOAL.tiers[i] * 100) + " %") + "</small></div>"; };
    return '<div class="soc-panel"><div class="soc-sec">Veckans flockmål<small>Nytt om ' + untilMonday() + "</small></div>" +
      '<div class="soc-row"><b style="font:900 22px/1 var(--soc-font)">' + g.counted + " / " + g.target + '</b><span class="soc-note" style="margin:0">slutförda rundor</span></div>' +
      '<div class="soc-goalbar" role="progressbar" aria-valuemin="0" aria-valuemax="' + g.target + '" aria-valuenow="' + g.counted + '"><i style="width:' + Math.round(g.progress * 100) + '%"></i>' +
      g.tiers.map((t, i) => '<u class="' + (t.reached ? "ok" : "") + '" style="left:' + SOC.GOAL.tiers[i] * 100 + '%"><span>' + t.at + "</span></u>").join("") + "</div>" +
      '<div class="soc-rw">' + rw.map(cell).join("") + "</div>" +
      '<p class="soc-note">Ditt bidrag: <b>' + mine + "</b> (högst " + SOC.GOAL.capDay + " per dag och " + SOC.GOAL.capWeek + " per vecka). Klarade banor och Endless-rundor på minst " + SOC.GOAL.minEndlessObs +
      " hinder räknas. Fortsatta rundor räknas inte. Alla som bidragit med minst en runda får belöningarna. De är bara utseende.</p></div>";
  }
  function feedPanel(v) {
    const rows = v.feed.slice(-8).reverse().map(f => {
      if (f.k === "join") return '<div class="soc-msg"><span class="soc-note" style="margin:0">' + esc(nameOf(f.id)) + " gick med i flocken</span></div>";
      return '<div class="soc-msg"><em>' + esc(nameOf(f.from)) + "</em>" + (f.k === "qc" ? '<span class="soc-bub">' + esc((SOC.PHRASE_BY_ID[f.id] || {}).sv || "") + "</span>" : SOC.pinSvg(f.id, 34)) + "</div>";
    }).join("");
    return '<div class="soc-panel"><div class="soc-sec">Flockens snabbchatt<small>bara fasta fraser</small></div><div class="soc-feed">' + (rows || '<p class="soc-note">Inga meddelanden än.</p>') + "</div>" +
      '<div class="soc-row" style="margin-top:10px"><button class="soc-btn" data-wheel="club">💬 Snabbchatt</button></div></div>';
  }
  function memberRow(m, v) {
    const self = m.id === SOC.load().me.id, RL = { leader: "Ledare", vice: "Vice", member: "Medlem" };
    return '<div class="soc-mem"><b>' + esc(self ? m.name + " (du)" : m.name) + '</b><span class="soc-role ' + m.role + '">' + RL[m.role] + '</span><span class="soc-cnt">' + m.week + " i veckan</span>" +
      (self ? '<span style="width:44px"></span>' : '<button class="soc-more" data-more="' + esc(m.id) + '" aria-label="Fler val">⋯</button>') + "</div>" +
      (moreFor === m.id ? '<div class="soc-acts"><button class="soc-btn small ghost" data-report="' + esc(m.id) + '">Rapportera</button><button class="soc-btn small ghost" data-block="' + esc(m.id) + '">Blockera</button>' +
        (v.role === "leader" ? '<button class="soc-btn small ghost" data-remove="' + esc(m.id) + '">Ta bort (beteende)</button>' : "") + "</div>" : "");
  }
  function reportRow(id) { return '<div class="soc-acts">' + Object.entries(SOC.REPORT_CATS).map(([k, l]) => '<button class="soc-btn small ghost" data-rcat="' + k + '" data-rtarget="' + esc(id) + '">' + esc(l) + "</button>").join("") + "</div><p class=\"soc-note\">Rapporten skickas utan fritext. Spelaren blockeras också för dig.</p>"; }
  function renderClub() {
    if (!view) return '<div class="soc-panel"><p class="soc-note">Laddar …</p></div>';
    if (!view.club) {
      return '<div class="soc-panel"><div class="soc-sec">Hitta en flock<small>upp till 30 seglare</small></div><p class="soc-note" style="margin:0 0 8px">Inga nivåkrav – alla flyger lika snabbt. Klara veckomålet tillsammans och få kosmetiska belöningar.</p>' +
        (clubs ? clubs.map(clubCard).join("") : "") + (createOpen ? "" : '<button class="soc-btn ghost" data-copen style="width:100%">＋ Skapa egen klubb</button>') + "</div>" + (createOpen ? createForm() : "");
    }
    const c = view.club, d = SOC.load();
    const blocked = new Set(d.blocked), mem = view.members.filter(m => !blocked.has(m.id)).sort((a, b) => (b.role === "leader") - (a.role === "leader") || b.week - a.week);
    return '<div class="soc-panel"><div class="soc-club" style="margin:0;border:0;background:none;padding:0"><span class="soc-badge" style="--c:' + esc(c.color) + '">' + SOC.pinSvg(c.badge, 52) + '</span><div style="flex:1;min-width:0"><b style="font-size:20px">' + esc(c.name) + "</b><small>" +
      c.members + " / " + c.max + " medlemmar · " + esc(SOC.JOIN_TYPES[c.join]) + (c.code ? " · kod " + esc(c.code) : "") + '</small><div class="soc-chips">' + c.tags.map(t => '<span class="soc-chip">' + esc(t) + "</span>").join("") + "</div></div></div></div>" +
      goalPanel(view) + feedPanel(view) +
      '<div class="soc-panel"><div class="soc-sec">Medlemmar<small>' + mem.length + " st</small></div>" + mem.map(m => memberRow(m, view)).join("") + (moreFor && moreFor.startsWith("r:") ? reportRow(moreFor.slice(2)) : "") + "</div>" +
      '<div class="soc-row"><button class="soc-btn ghost" data-report="' + esc(c.id) + '">Rapportera klubbnamn</button><button class="soc-btn ghost" data-leave>' + (confirmLeave ? "Tryck igen för att lämna" : "Lämna klubben") + "</button></div>" +
      (moreFor === "r:" + c.id ? "" : "");
  }
  /* ---------- Vänner ---------- */
  function renderFriends() {
    const d = SOC.load(), f = fview || { friends: [], incoming: [], demoCodes: [] };
    const rows = f.friends.filter(x => !d.blocked.includes(x.id)).map(x => '<div class="soc-mem">' + SOC.pinSvg(x.online ? "glad" : "sover", 34) + "<b>" + esc(x.name) + '</b><span class="soc-cnt">' + (x.online ? "● online" : "borta") + "</span>" +
      '<button class="soc-more" data-more="' + esc(x.id) + '" aria-label="Fler val">⋯</button></div>' +
      (moreFor === x.id ? '<div class="soc-acts"><button class="soc-btn small ghost" data-unfriend="' + esc(x.id) + '">Ta bort vän</button><button class="soc-btn small ghost" data-report="' + esc(x.id) + '">Rapportera</button><button class="soc-btn small ghost" data-block="' + esc(x.id) + '">Blockera</button></div>' : "") +
      (moreFor === "r:" + x.id ? reportRow(x.id) : "")).join("");
    const inc = f.incoming.map(x => '<div class="soc-mem"><b>' + esc(x.name) + '</b><button class="soc-btn small" data-accept="' + esc(x.id) + '">Godkänn</button><button class="soc-btn small ghost" data-decline="' + esc(x.id) + '">Nej</button></div>').join("");
    const bl = d.blocked.map(id => '<div class="soc-mem"><b>' + esc(SOC.anonName(id)) + '</b><button class="soc-btn small ghost" data-unblock="' + esc(id) + '">Avblockera</button></div>').join("");
    return '<div class="soc-panel"><div class="soc-sec">Din vänkod</div><div class="soc-code">' + esc(d.me.code) + '</div><div class="soc-row"><button class="soc-btn ghost soc-grow" data-copy>Kopiera koden</button></div>' +
      '<p class="soc-note">Dela koden bara med folk du känner. Dipwing frågar aldrig efter e-post, telefonnummer eller riktiga namn.</p></div>' +
      '<div class="soc-panel"><div class="soc-sec">Lägg till vän</div><div class="soc-row"><input class="soc-input soc-grow" id="socFriendCode" maxlength="14" placeholder="DW-XXXX-XXXX" autocomplete="off" spellcheck="false"><button class="soc-btn" data-addfriend>Lägg till</button></div>' +
      (err ? '<p class="soc-err">' + esc(err) + "</p>" : "") + (f.demoCodes && f.demoCodes.length && B().kind === "local" ? '<p class="soc-note">Testläge (lokal server): prova ' + f.demoCodes.map(esc).join(" eller ") + ".</p>" : "") + "</div>" +
      (inc ? '<div class="soc-panel"><div class="soc-sec">Förfrågningar</div>' + inc + "</div>" : "") +
      '<div class="soc-panel"><div class="soc-sec">Vänner<small>' + f.friends.length + " / 100</small></div>" + (rows || '<p class="soc-note">Inga vänner än. Byt vänkoder med någon du känner.</p>') + "</div>" +
      (bl ? '<div class="soc-panel"><div class="soc-sec">Blockerade</div>' + bl + "</div>" : "");
  }
  /* ---------- Pins ---------- */
  function renderPins() {
    const d = SOC.load(), sc = d.pins.showcase;
    const grid = SOC.PINS.map(p => { const own = d.pins.owned[p.id] != null;
      return '<button class="soc-pinc' + (own ? "" : " lock") + (sc.includes(p.id) ? " on" : "") + '" data-pin="' + p.id + '"' + (own ? "" : ' aria-disabled="true"') + ">" + SOC.pinSvg(p.id, 48) + esc(p.sv) + (own ? "" : "<small>" + esc(LOCK[p.unlock] || "") + "</small>") + "</button>"; }).join("");
    const wheelList = d.pins.wheel.map((s, i) => '<button data-wslot="' + i + '" class="' + (editSlot === i ? "on" : "") + '">' + itemHtml(s, 30) + "</button>").join("");
    const picker = editSlot < 0 ? "" : '<p class="soc-note">Välj vad plats ' + (editSlot + 1) + " ska visa:</p>" +
      Object.entries(SOC.PHRASE_CATS).map(([cat, lab]) => '<p class="soc-note" style="margin-top:8px"><b>' + esc(lab) + '</b></p><div class="soc-pick">' + SOC.PHRASES.filter(p => p.cat === cat).map(p => '<button data-wset="p:' + p.id + '">' + esc(p.sv) + "</button>").join("") + "</div>").join("") +
      '<p class="soc-note" style="margin-top:8px"><b>Pins</b></p><div class="soc-pick">' + Object.keys(d.pins.owned).map(id => '<button data-wset="e:' + id + '" aria-label="' + esc(SOC.PIN_BY_ID[id].sv) + '">' + SOC.pinSvg(id, 30) + "</button>").join("") + "</div>";
    const owned = Object.keys(d.pins.owned).length;
    return '<div class="soc-panel"><div class="soc-sec">Visas på profilen<small>tryck på en pin</small></div><div class="soc-show">' + [0, 1, 2].map(i => "<span>" + (sc[i] ? SOC.pinSvg(sc[i], 54) : "") + "</span>").join("") + "</div>" +
      '<p class="soc-note">Klubbstjärnor: <b>' + d.stars + "</b>" + (d.titles.length ? " · Titel: <b>" + esc(d.titles.join(", ")) + "</b>" : "") + (d.frames.length ? " · Ramar: " + d.frames.length : "") + "</p></div>" +
      '<div class="soc-panel"><div class="soc-sec">Tornis-pins<small>' + owned + " / " + SOC.PINS.length + '</small></div><div class="soc-pins">' + grid + "</div></div>" +
      '<div class="soc-panel"><div class="soc-sec">Snabbchatthjulet<small>8 platser</small></div><div class="soc-pick">' + wheelList + "</div>" + picker +
      '<p class="soc-note">Hjulet används i multiplayer, på rastplatsen i hardcore och i klubben. Bara fasta fraser och pins skickas.</p></div>';
  }
  /* ---------- Trygghet ---------- */
  function renderSafety() {
    const d = SOC.load(), s = d.settings, seg = (k, opts) => '<div class="soc-seg">' + opts.map(([v, l]) => '<button data-set="' + k + '" data-val="' + v + '" class="' + (s[k] === v ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
    return '<div class="soc-panel"><div class="soc-sec">Snabbchatt från</div>' + seg("quickChat", [["all", "Alla"], ["friends", "Vänner & klubb"], ["off", "Ingen"]]) +
      '<div class="soc-toggle"><span>Emotes från okända spelare</span><button data-toggle="emotesFromStrangers" class="' + (s.emotesFromStrangers ? "on" : "") + '" aria-pressed="' + !!s.emotesFromStrangers + '" aria-label="Emotes från okända"></button></div>' +
      '<p class="soc-note">Dipwing har ingen fritextchatt. Alla meddelanden är fasta fraser och Tornis-pins. Vänförfrågningar kan bara skickas med din vänkod.</p></div>' +
      '<div class="soc-panel"><div class="soc-sec">Dina uppgifter</div><p class="soc-note" style="margin:0 0 8px">Vi sparar ett slumpat spelar-ID, ditt seglarnamn, klubb, vänner, blockeringar och pins. Inga e-postadresser, telefonnummer eller platser.</p>' +
      '<div class="soc-row"><button class="soc-btn ghost" data-export>Ladda ner mina data</button><button class="soc-btn ghost" data-wipe>' + (confirmWipe ? "Tryck igen för att radera" : "Radera sociala data") + "</button></div>" +
      '<p class="soc-note">Skickade rapporter: ' + d.reports.length + ". Blockerade: " + d.blocked.length + ".</p></div>";
  }
  /* ---------- shell ---------- */
  function ensure() {
    if (ov) return ov;
    ov = document.createElement("div"); ov.id = "socOv"; ov.hidden = true; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Klubb och vänner");
    document.body.appendChild(ov); ov.addEventListener("click", onClick); return ov;
  }
  function render() {
    if (!ov || ov.hidden) return;
    const T = [["club", "Klubb"], ["friends", "Vänner"], ["pins", "Pins"], ["safety", "Trygghet"]], body = tab === "club" ? renderClub() : tab === "friends" ? renderFriends() : tab === "pins" ? renderPins() : renderSafety();
    const sc = ov.querySelector(".soc-scroll"), top = sc ? sc.scrollTop : 0;
    ov.innerHTML = '<div class="soc-top"><button class="soc-back" data-close aria-label="Tillbaka">‹</button><h2 class="soc-h1">' + SOC.pinSvg("flocken", 36) + "Flocken</h2></div>" +
      '<div class="soc-tabs" role="tablist">' + T.map(t => '<button class="soc-tab' + (t[0] === tab ? " on" : "") + '" data-tab="' + t[0] + '" role="tab" aria-selected="' + (t[0] === tab) + '">' + t[1] + "</button>").join("") + "</div>" +
      '<div class="soc-scroll">' + body + "</div>";
    const ns = ov.querySelector(".soc-scroll"); if (ns) ns.scrollTop = top;
  }
  async function refresh() {
    const m = me();
    try {
      if (tab === "club") {
        view = await B().clubView(m);
        if (view && view.club) { const d = SOC.load(); d.club = { id: view.club.id, memberIds: view.members.map(x => x.id) }; SOC.save();
          const g = SOC.applyClubRewards(view); if (g.length) toast(SOC.pinSvg("mastare", 28), "Klubbelöning: nivå " + g.map(x => x.tier).join(", ") + " klar!"); }
        else { const d = SOC.load(); if (d.club) { d.club = null; SOC.save(); } clubs = (await B().listClubs(m)).clubs || []; }
      } else if (tab === "friends") {
        fview = await B().friendsView(m); const d = SOC.load();
        if (fview && fview.ok) { d.friends = fview.friends.map(f => ({ id: f.id, code: f.code, name: f.name, since: (d.friends.find(x => x.id === f.id) || {}).since || SOC.now() })); const u = SOC.checkUnlocks(d); SOC.save(); if (u.length) toast(SOC.pinSvg(u[0], 28), "Ny pin: " + SOC.PIN_BY_ID[u[0]].sv); }
      }
    } catch (e) {}
    render(); refreshMenu();
  }
  function open(which) { injectCss(); ensure(); tab = which || tab; err = ""; moreFor = null; confirmLeave = confirmWipe = false; ov.hidden = false; render(); refresh(); }
  function close() { if (ov) ov.hidden = true; closeWheel(); refreshMenu(); }
  const said = r => { if (r && !r.ok && r.reason) { err = ERR[r.reason] || ERR["name-" + r.reason] || "Det gick inte."; return false; } err = ""; return true; };
  async function onClick(e) {
    const t = e.target.closest("button"); if (!t || !ov.contains(t)) return;
    const ds = t.dataset, m = me(); try { AudioFX.click(); } catch (er) {}
    if (ds.close != null) return close();
    if (ds.tab) { tab = ds.tab; moreFor = null; err = ""; editSlot = -1; render(); return refresh(); }
    if (ds.join) { const r = await B().joinClub(m, ds.join); said(r); if (!r.ok) toast("", err); return refresh(); }
    if (ds.invite) { inviteFor = inviteFor === ds.invite ? null : ds.invite; return render(); }
    if (ds.joincode) { const inp = document.getElementById("socInvCode"); const r = await B().joinClub(m, ds.joincode, inp && inp.value); if (!said(r)) toast("", err); else inviteFor = null; return refresh(); }
    if (ds.copen != null) { createOpen = true; return render(); }
    if (ds.ccancel != null) { createOpen = false; return render(); }
    const f = createForm.s;
    if (ds.cbadge) { f.badge = ds.cbadge; return render(); }
    if (ds.ccolor) { f.color = ds.ccolor; return render(); }
    if (ds.ctag) { f.tags = f.tags.includes(ds.ctag) ? f.tags.filter(x => x !== ds.ctag) : f.tags.concat([ds.ctag]).slice(-3); return render(); }
    if (ds.cjoin) { f.join = ds.cjoin; return render(); }
    if (ds.ccreate != null) { const nm = (document.getElementById("socClubName") || {}).value; const r = await B().createClub(m, Object.assign({ name: nm }, f)); if (said(r)) { createOpen = false; return refresh(); } toast("", err); return; }
    if (ds.more) { moreFor = moreFor === ds.more ? null : ds.more; return render(); }
    if (ds.report) { moreFor = "r:" + ds.report; return render(); }
    if (ds.rcat) { SOC.report(ds.rtarget, ds.rcat, tab, true); moreFor = null; toast("", "Tack! Rapporten är skickad."); return refresh(); }
    if (ds.block) { SOC.block(ds.block); moreFor = null; toast("", "Spelaren är blockerad."); return refresh(); }
    if (ds.unblock) { SOC.unblock(ds.unblock); return render(); }
    if (ds.remove) { await B().removeMember(m, ds.remove, "beteende"); moreFor = null; return refresh(); }
    if (ds.leave != null) { if (!confirmLeave) { confirmLeave = true; return render(); } confirmLeave = false; await B().leaveClub(m); return refresh(); }
    if (ds.wheel) return openWheel({ context: ds.wheel });
    if (ds.copy != null) { try { await navigator.clipboard.writeText(SOC.load().me.code); toast("", "Vänkoden är kopierad."); } catch (er) { toast("", SOC.load().me.code); } return; }
    if (ds.addfriend != null) { const c = (document.getElementById("socFriendCode") || {}).value; const r = await B().friendRequest(m, c); if (said(r)) toast(SOC.pinSvg("hjarta", 28), r.accepted ? "Ni är nu vänner!" : "Förfrågan skickad."); return refresh(); }
    if (ds.accept || ds.decline) { await B().respond(m, ds.accept || ds.decline, !!ds.accept); return refresh(); }
    if (ds.unfriend) { await B().removeFriend(m, ds.unfriend); moreFor = null; return refresh(); }
    if (ds.pin) { const d = SOC.load(); if (d.pins.owned[ds.pin] == null) return; const sc = d.pins.showcase; d.pins.showcase = sc.includes(ds.pin) ? sc.filter(x => x !== ds.pin) : sc.concat([ds.pin]).slice(-3); SOC.save(); return render(); }
    if (ds.wslot) { editSlot = editSlot === +ds.wslot ? -1 : +ds.wslot; return render(); }
    if (ds.wset) { const d = SOC.load(); if (editSlot >= 0) { d.pins.wheel[editSlot] = ds.wset; d.pins.wheel = SOC.sanitizeWheel(d.pins.wheel); SOC.save(); } editSlot = -1; return render(); }
    if (ds.set) { const d = SOC.load(); d.settings[ds.set] = ds.val; SOC.save(); return render(); }
    if (ds.toggle) { const d = SOC.load(); d.settings[ds.toggle] = !d.settings[ds.toggle]; SOC.save(); return render(); }
    if (ds.export != null) { try { const blob = new Blob([JSON.stringify({ social: SOC.load(), note: "Dipwing sociala data (lokal kopia)" }, null, 1)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "dipwing-sociala-data.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); } catch (er) {} return; }
    if (ds.wipe != null) { if (!confirmWipe) { confirmWipe = true; return render(); } confirmWipe = false; try { await B().leaveClub(m); } catch (er) {} SOC.wipe(); SOC.backend = SOC.LocalBackend(); view = fview = clubs = null; toast("", "Dina sociala data är raderade."); return refresh(); }
  }
  /* ---------- snabbchatthjul ---------- */
  function closeWheel() { if (wheel) wheel.hidden = true; }
  function openWheel(o) {
    o = o || {}; injectCss();
    if (!wheel) { wheel = document.createElement("div"); wheel.id = "socWheel"; wheel.hidden = true; wheel.setAttribute("role", "dialog"); wheel.setAttribute("aria-label", "Snabbchatt"); document.body.appendChild(wheel);
      wheel.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) { if (e.target === wheel) closeWheel(); return; } if (b.dataset.wclose != null) return closeWheel(); if (b.dataset.wpick) pick(b.dataset.wpick); }); }
    const slots = SOC.load().pins.wheel, R = 40; wheel._o = o;
    wheel.innerHTML = '<div class="soc-wheel"><div class="soc-wlabel">' + esc(o.context === "rastplats" ? "Rastplats" : o.context === "multiplayer" ? "Till medspelare" : o.context === "friend" ? "Till vän" : "Till flocken") + "</div>" +
      slots.map((s, i) => { const a = -Math.PI / 2 + i * Math.PI / 4, x = 50 + R * Math.cos(a), y = 50 + R * Math.sin(a);
        return '<button class="soc-wslot" style="left:' + x.toFixed(2) + "%;top:" + y.toFixed(2) + '%" data-wpick="' + esc(s) + '" aria-label="' + esc(/^p:/.test(s) ? SOC.PHRASE_BY_ID[s.slice(2)].sv : SOC.PIN_BY_ID[s.slice(2)].sv) + '">' + (/^p:/.test(s) ? esc(SOC.PHRASE_BY_ID[s.slice(2)].sv) : SOC.pinSvg(s.slice(2), 44)) + "</button>"; }).join("") +
      '<button class="soc-wcenter" data-wclose aria-label="Stäng">' + SOC.pinSvg("glad", 54) + "</button></div>";
    wheel.hidden = false;
  }
  async function pick(slot) {
    const o = wheel._o || {}, k = /^p:/.test(slot) ? "qc" : "em", id = slot.slice(2); closeWheel();
    let r = { ok: true };
    if (typeof o.onPick === "function") r = o.onPick(k, id) || r;
    else if (o.link) r = k === "qc" ? o.link.sendQuick(id) : o.link.sendEmote(id);
    else if (!o.context || o.context === "club") { r = await B().post(me(), k, id); if (ov && !ov.hidden) refresh(); }
    if (r && r.ok === false) return toast("", ERR[r.reason] || "Det gick inte.");
    toast(k === "em" ? SOC.pinSvg(id, 28) : "", k === "qc" ? "Du: " + SOC.PHRASE_BY_ID[id].sv : "Skickat");
  }
  /* pin bar for multiplayer HUD / hardcore rastplats / profile: 3 showcase pins + wheel. Returns the element. */
  function attachPinBar(el, o) {
    if (!el) return null; injectCss(); o = o || {}; const d = SOC.load(), bar = document.createElement("div"); bar.className = "soc-pinbar"; bar.setAttribute("data-soc-context", o.context || "");
    bar.innerHTML = d.pins.showcase.map(id => '<button data-bpin="' + id + '" aria-label="' + esc(SOC.PIN_BY_ID[id].sv) + '">' + SOC.pinSvg(id, 40) + "</button>").join("") + '<button data-bwheel aria-label="Snabbchatt">💬</button>';
    bar.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; e.stopPropagation();
      if (b.dataset.bwheel != null) return openWheel(o);
      const r = o.link ? o.link.sendEmote(b.dataset.bpin) : (o.onPick ? o.onPick("em", b.dataset.bpin) : { ok: true });
      toast(SOC.pinSvg(b.dataset.bpin, 28), r && r.ok === false ? ERR[r.reason] || "" : "Skickat"); });
    el.appendChild(bar); return bar;
  }
  /* menu tile + profile showcase */
  function refreshMenu() {
    try {
      const btn = document.getElementById("socBtn"); if (!btn) return;
      const v = view && view.club ? view : null, sub = btn.querySelector("small");
      if (sub) sub.textContent = v ? "Flockmål " + Math.round(v.goal.progress * 100) + " %" : "Hitta en flock";
    } catch (e) {}
  }
  function wire() {
    injectCss();
    const wides = document.querySelector("#menuOv .dw2-wides");
    if (wides && !document.getElementById("socBtn")) {
      const b = document.createElement("button"); b.type = "button"; b.id = "socBtn"; b.className = "dw2-wide soc-wide";
      b.innerHTML = SOC.pinSvg("flocken", 38) + '<span class="dw2-wtxt"><b class="dw2-wtitle">Klubb & vänner</b><small class="dw2-wsub">Hitta en flock</small></span>';
      b.addEventListener("click", e => { e.preventDefault(); try { AudioFX.click(); } catch (er) {} open("club"); });
      wides.appendChild(b);
    }
    // profile (QP, ?qp=1): show the 3 showcase pins under the profile header
    try {
      const mo = new MutationObserver(() => { const q = document.getElementById("qpOv"); if (!q || q.hidden || q.querySelector(".soc-pinrow")) return; const st = q.querySelector(".qp-stat"); if (!st || !st.parentNode) return;
        const row = document.createElement("div"); row.className = "soc-pinrow"; row.innerHTML = SOC.load().pins.showcase.map(id => SOC.pinSvg(id, 44)).join(""); st.parentNode.parentNode.insertBefore(row, st.parentNode); });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    // background: load club state for the menu tile
    setTimeout(async () => { try { view = await B().clubView(me()); refreshMenu(); } catch (e) {} }, 400);
  }
  wire();
  SOC.attachPinBar = attachPinBar; SOC.openWheel = openWheel; SOC.openUI = open;
  /* evidence/demo helper (screenshots only; this browser's local mock + social doc, never the main save) */
  SOC.__demoSeed = async function () {
    const m = me(), d = SOC.load();
    try { if (!d.me.name) d.me.name = "Martin"; } catch (e) {}
    await B().joinClub(m, "c_storm"); for (let i = 0; i < 4; i++) await B().contribute(m, "c_storm");
    await B().post(m, "qc", "hej"); await B().post(m, "em", "gg");
    const fv = await B().friendsView(m); for (const c of fv.demoCodes || []) await B().friendRequest(m, c);
    d.stats.total = 26; d.stats.activeDays = 8; SOC.checkUnlocks(d); d.pins.showcase = ["glad", "gg", "vinka"]; SOC.save();
  };
  return { open, close, openWheel, attachPinBar, toast, refreshMenu, refresh, get state() { return { tab, view, fview }; } };
})();
/* Presentation only. Logic and save live in src/news-core.js (window.DWNews). */
(function newsInboxUi() {
  const N = window.DWNews;
  if (!N || !N.enabled) return;

  const KIND = { patch: "Uppdatering", event: "Event", gift: "Gåva" };
  let ov = null, tab = "all", opened = false;

  function icoMail() {
    return '<svg class="news-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17z"/><path d="M3.5 6.5 12 13l8.5-6.5"/></svg>';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  function ensureOv() {
    if (ov) return ov;
    ov = document.createElement("div");
    ov.id = "newsOv";
    ov.hidden = true;
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.setAttribute("aria-labelledby", "newsTitle");
    document.body.appendChild(ov);
    ov.addEventListener("click", ev => {
      if (ev.target === ov) close();
      const t = ev.target.closest("[data-news]");
      if (!t) return;
      ev.preventDefault();
      const act = t.getAttribute("data-news");
      if (act === "close") return close();
      if (act === "all") { N.markAllRead(); render(); refreshMenu(); return; }
      if (act === "tab") { tab = t.getAttribute("data-tab") || "all"; render(); return; }
      if (act === "open") { N.markRead(t.getAttribute("data-id")); render(); refreshMenu(); return; }
      if (act === "claim") {
        const r = N.claim(t.getAttribute("data-id"));
        try { if (window.AudioFX) AudioFX.click(); } catch (e) {}
        if (r.ok) {
          try { if (window.Econ && Econ.refreshFeatherUI) Econ.refreshFeatherUI(); } catch (e) {}
        }
        render(); refreshMenu();
        if (!r.ok && r.reason && r.reason !== "duplicate") toast(r.reason);
      }
    });
    return ov;
  }
  function toast(reason) {
    const msg = reason === "clock" ? "Klockan verkar ha ställts tillbaka."
      : reason === "budget" ? "Veckans tak för gåvor är nått."
      : reason === "window" ? "Gåvan är inte tillgänglig just nu."
      : reason === "duplicate" ? "Redan hämtad."
      : "Kunde inte hämtas.";
    const el = document.createElement("div");
    el.className = "news-note"; el.textContent = msg;
    const sc = ov && ov.querySelector(".news-scroll");
    if (sc) sc.insertBefore(el, sc.firstChild);
  }
  function render() {
    ensureOv();
    if (window.DWNewsStyles) DWNewsStyles.inject();
    const items = N.feed(tab === "all" ? "all" : tab);
    const tabs = [["all", "Alla"], ["patch", "Uppdateringar"], ["event", "Event"], ["gift", "Gåvor"]];
    const list = items.length ? items.map(it => {
      const unread = !N.isRead(it.id), claimed = N.isClaimed(it.id);
      let cta = "";
      if (it.type === "gift" && it.gift) {
        cta = claimed
          ? '<button class="news-claim" type="button" disabled>Hämtad</button>'
          : '<button class="news-claim" type="button" data-news="claim" data-id="' + esc(it.id) + '">Hämta ' + it.gift.amount + " C</button>";
      }
      return '<article class="news-item' + (unread ? " unread" : "") + '" data-news="open" data-id="' + esc(it.id) + '">' +
        '<span class="news-k ' + it.type + '">' + KIND[it.type] + "</span>" +
        "<h3>" + esc(it.title) + "</h3><p>" + esc(it.body) + "</p>" + cta + "</article>";
    }).join("") : '<p class="news-empty">Inget nytt just nu.</p>';
    ov.innerHTML = '<div class="news-card"><div class="news-top">' +
      '<button class="news-back" type="button" data-news="close" aria-label="Tillbaka">‹</button>' +
      '<h2 class="news-h1" id="newsTitle">Inkorg</h2>' +
      '<button class="news-all" type="button" data-news="all">Läs alla</button></div>' +
      '<div class="news-tabs" role="tablist">' + tabs.map(t =>
        '<button class="news-tab' + (tab === t[0] ? " on" : "") + '" type="button" role="tab" data-news="tab" data-tab="' + t[0] + '" aria-selected="' + (tab === t[0] ? "true" : "false") + '">' + t[1] + "</button>"
      ).join("") + '</div><div class="news-scroll">' + list + "</div></div>";
  }
  function open(which) {
    if (which && KIND[which]) tab = which;
    render();
    ov.hidden = false;
    opened = true;
    try { if (window.AudioFX) AudioFX.click(); } catch (e) {}
  }
  function close() {
    if (ov) ov.hidden = true;
    opened = false;
    refreshMenu();
  }
  function refreshMenu() {
    const btn = document.getElementById("newsBtn");
    if (!btn) return;
    const n = N.unreadCount();
    let badge = document.getElementById("newsBadge");
    if (n > 0) {
      if (!badge) { badge = document.createElement("i"); badge.id = "newsBadge"; badge.setAttribute("aria-hidden", "true"); btn.appendChild(badge); }
      badge.hidden = false;
      badge.textContent = n > 9 ? "9+" : String(n);
    } else if (badge) badge.hidden = true;
    btn.setAttribute("aria-label", n ? "Inkorg, " + n + " olästa" : "Inkorg");
  }
  function wire() {
    if (window.DWNewsStyles) DWNewsStyles.inject();
    const top = document.querySelector("#menuOv .dw2-top");
    if (top && !document.getElementById("newsBtn")) {
      const b = document.createElement("button");
      b.type = "button"; b.id = "newsBtn"; b.className = "iconbtn dw2-cog";
      b.setAttribute("aria-label", "Inkorg");
      b.innerHTML = icoMail();
      b.addEventListener("click", ev => { ev.preventDefault(); open(); });
      const cog = document.getElementById("settingsBtn");
      if (cog) top.insertBefore(b, cog); else top.appendChild(b);
    }
    refreshMenu();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
  setInterval(refreshMenu, 15000);
  window.DWNewsUI = { open, close, render, refresh: function () { if (opened) render(); refreshMenu(); }, refreshMenu, get opened() { return opened; }, get tab() { return tab; } };
})();
/* Every hook is a no-op unless its own flag is on.
   1) Hem: Boet / Klubb / Ateljé become compact medallion buttons in the existing Daglig belöning row (no new row; SPELA + 4-button nav stay).
   2) Egg sources: weekly quest claim -> DWEggs.sources.weeklyQuestEgg(); Seglarpasset free tiers 9/20 -> passFreeStep(season, 20/45);
      chest item draws -> DWSamlad.chestItemDraw(rarity, drawId) (QP chest rarities mapped to the egg tiers).
   3) Pets: the shop rail Husdjur slot opens the Ateljé picker (PetPicker). Pet species come only from the picker/pet-equip; nothing here names a species.
   4) Premium icons (47-premium-icons) swapped into the Boet, Ateljé, news, modes and social screens when they open. Presentation only. */
const DWSamlad = (() => {
  const L = () => { try { return I18N.lang === "en" ? "en" : "sv"; } catch (e) { return "sv"; } };
  const SHORT = { sv: { eggBtn: "Boet", socBtn: "Klubb", "atelierOv-entry": "Ateljé" }, en: { eggBtn: "Nest", socBtn: "Club", "atelierOv-entry": "Atelier" } };
  const HUB_IDS = ["eggBtn", "socBtn", "atelierOv-entry"];
  const CSS = `
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub{display:flex!important;flex-direction:row!important;gap:8px!important;align-items:stretch}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>#dailyBtn{flex:1 1 auto!important;min-width:0!important}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med{flex:0 0 var(--dws-w,62px)!important;width:var(--dws-w,62px)!important;min-width:0!important;padding:4px 2px!important;gap:1px!important;
  display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;position:relative;text-align:center}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med svg{width:28px!important;height:28px!important;flex:0 0 auto}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med small,body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med .dw2-wsub,body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med .dwa-wsub{display:none!important}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med .dw2-wtxt,body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med .dwa-wtxt{display:block!important;min-width:0;max-width:100%}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med b{font-size:0!important;line-height:1!important;display:block!important}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med b::after{content:attr(data-short);font-size:11px;font-weight:800;letter-spacing:.01em;white-space:nowrap}
body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med.ready::before{content:"";position:absolute;top:5px;right:7px;width:9px;height:9px;border-radius:50%;background:#ff4d3d;box-shadow:0 0 0 2px #10183a}
@media (max-width:360px){body #menuOv #menuCard.dw2 .dw2-wides.dws-hub{--dws-w:54px;gap:6px!important}body #menuOv #menuCard.dw2 .dw2-wides.dws-hub>.dws-med svg{width:24px!important;height:24px!important}}`;
  let cssOn = false;
  function hub() {
    try {
      const wides = document.querySelector("#menuOv .dw2-wides"); if (!wides) return;
      const meds = HUB_IDS.map(id => document.getElementById(id)).filter(b => b && wides.contains(b));
      if (!meds.length) return;
      if (!cssOn) { const st = document.createElement("style"); st.id = "dwsHubCss"; st.textContent = CSS; document.head.appendChild(st); cssOn = true; }
      wides.classList.add("dws-hub");
      const sh = SHORT[L()];
      for (const b of meds) {
        b.classList.add("dws-med"); if (!b.classList.contains("dw2-wide")) b.classList.add("dw2-wide"); // Ateljé entry gets the same navy/gold tile skin
        const t = b.querySelector("b"); if (t && t.getAttribute("data-short") !== sh[b.id]) t.setAttribute("data-short", sh[b.id]);
        const full = ((t && t.textContent) || sh[b.id]).trim(); if (b.getAttribute("aria-label") !== full) b.setAttribute("aria-label", full);
      }
    } catch (e) {}
  }
  /* premium icons on the other streams' screens */
  const SCREENS = ["eggOv", "atelierOv", "newsOv", "moOv", "socOv"];
  function swapScreens() { try { if (typeof dwiSwapIn !== "function") return; for (const id of SCREENS) { const o = document.getElementById(id); if (o && !o.hidden && getComputedStyle(o).display !== "none") dwiSwapIn(o); } } catch (e) {} }
  /* egg hooks */
  const eggsOn = () => { try { return !!(window.DWEggs && DWEggs.enabled && DWEggs.sources); } catch (e) { return false; } };
  const PASS_EGG_TIERS = Object.freeze({ 9: 20, 20: 45 }); // Seglarpasset has 20 tiers; the egg design's steps 20/45 (of 45) map proportionally -> see INTEGRATION.md
  const CHEST_TIER = Object.freeze({ fjader: "feather", silver: "silver", guld: "gold", mastar: "master", feather: "feather", gold: "gold", master: "master" });
  const log = [];
  function wrapQuests() {
    try {
      if (!window.QP || QP.__samlad) return; const orig = QP.claim;
      QP.claim = function (id) {
        let weekly = false; try { const v = QP.questView(); weekly = !!(v && v.weekly && v.weekly.some(q => q.id === id)); } catch (e) {}
        const r = orig.apply(this, arguments);
        if (r && r.ok && weekly && eggsOn()) { try { const g = DWEggs.sources.weeklyQuestEgg(); log.push(["quest_weekly", id, g && g.ok]); r.egg = g && g.ok ? g.egg : null; } catch (e) {} }
        return r;
      };
      QP.__samlad = true;
    } catch (e) {}
  }
  function wrapPass() {
    try {
      if (!window.MONET || MONET.__samlad) return; const orig = MONET.claimSeasonTier;
      MONET.claimSeasonTier = function (seasonId, track, tier) {
        const r = orig.apply(this, arguments);
        const step = PASS_EGG_TIERS[Math.floor(Number(tier))];
        if (r && r.ok && track !== "premium" && step && eggsOn()) { try { const g = DWEggs.sources.passFreeStep(seasonId, step); log.push(["pass_free", seasonId + ":" + tier, g && g.ok]); r.egg = g && g.ok ? g.egg : null; } catch (e) {} }
        return r;
      };
      MONET.__samlad = true;
    } catch (e) {}
  }
  /* chest item draw: call once per ITEM draw with a stable drawId. {egg} = the egg replaces the item; {egg:null} = give the catalog item. */
  function chestItemDraw(rarity, drawId) {
    if (!eggsOn()) return { ok: true, egg: null, off: true };
    const tier = CHEST_TIER[rarity]; if (!tier) return { ok: false, reason: "tier" };
    const r = DWEggs.sources.chestDraw(tier, String(drawId)); log.push(["chest", tier + ":" + drawId, !!(r && r.egg)]); return r;
  }
  function wirePets() {
    try {
      const b = document.getElementById("dwpPetsBtn"); if (!b || b.__samlad) return;
      b.addEventListener("click", ev => { if (window.PetPicker) { ev.preventDefault(); ev.stopPropagation(); try { const s = document.getElementById("shopOv"); if (s) s.hidden = true; } catch (e) {} PetPicker.open(); } });
      b.__samlad = true;
    } catch (e) {}
  }
  function tick() { hub(); wirePets(); swapScreens(); }
  wrapQuests(); wrapPass(); tick();
  try { new MutationObserver(() => { clearTimeout(tick.t); tick.t = setTimeout(tick, 60); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] }); } catch (e) {}
  try { const _setLang = I18N.setLang.bind(I18N); I18N.setLang = function (l) { const r = _setLang(l); hub(); return r; }; } catch (e) {}
  return { hub, chestItemDraw, PASS_EGG_TIERS, CHEST_TIER, get log() { return log.slice(); } };
})();
try { window.DWSamlad = DWSamlad; } catch (e) {}
function flap() {
  if (S.flapLock > 0) return;
  SIMC.flap(S.bird, TUNE); // B-10: samma flax som Sim/test-hake (vy = −440, vinge −0.9)
  S.bird.flapAt = S.time; // Identity V1: visual wing timing only (not hashed, not physics)
  if (S.runMode === "daily") Daily.onFlap(); // idea 5 / E2: flap logged against the physics-step index
  AudioFX.flap();
  try { if (window.GapsHaptics) GapsHaptics.play("flap"); } catch (e) {}
  puff(S.bird.x - 14, S.bird.y + 8, 4);
}
function onPress() {
  AudioFX.ensure();
  if (S.rotateBlocked) return; // A2: inget spel bakom rotationsspärren
  if (S.state === "ready") { startPlaying(); return; }
  if (S.state === "playing") { flap(); tutorial.hidden = true; }
}
// B-15: the transparent 2D input canvas remains the single input surface above WebGL.
// Every touch pointerdown can flap, including a second thumb while the first remains down.
canvas.addEventListener("pointerdown", e => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  e.preventDefault();
  if (typeof R3D !== "undefined" && R3D.active && e.pointerId != null) {
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
  onPress();
}, { passive: false });
window.addEventListener("keydown", e => {
  if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
    e.preventDefault();
    if (!e.repeat) onPress();
  } else if (e.code === "KeyP" || e.code === "Escape") {
    // Esc stänger öppna kart-/inställningsvyer först (a11y), annars pausväxlar
    if (e.code === "Escape" && $("tierOv") && !$("tierOv").hidden) { $("tierOv").hidden = true; return; }
    if (e.code === "Escape" && (levelsOv.hidden === false || (worldsOv && worldsOv.hidden === false) ||
        (typeof settingsOv !== "undefined" && settingsOv && settingsOv.hidden === false) ||
        (typeof dailyOv !== "undefined" && dailyOv && dailyOv.hidden === false) ||
        (typeof birdsOv !== "undefined" && birdsOv && birdsOv.hidden === false) ||
        (typeof courseOv !== "undefined" && courseOv && courseOv.hidden === false)) &&
        S.state !== "playing" && S.state !== "paused") { showMenu(); return; }
    if (S.state === "paused") doResume(); else doPause();
  } else if (e.code === "KeyM") { toggleMute(); }
});
window.addEventListener("contextmenu", e => { if (e.target === canvas) e.preventDefault(); });

$("playBtn").onclick = () => { AudioFX.click(); showReady(S.selectedLevel); };
if ($("endlessBtn")) $("endlessBtn").onclick = () => { AudioFX.click(); showEndless(); };
$("levelsBtn").onclick = () => { AudioFX.click(); openLevels(S.levelFilterWorld); };
$("levelsBackBtn").onclick = () => { AudioFX.click(); showMenu(); };
if ($("tierBackBtn")) $("tierBackBtn").onclick = () => { AudioFX.click(); $("tierOv").hidden = true; };
if ($("tierOv")) $("tierOv").addEventListener("pointerdown", e => { if (e.target === $("tierOv")) $("tierOv").hidden = true; });
if ($("levelsMenuBtn")) $("levelsMenuBtn").onclick = () => { AudioFX.click(); showMenu(); };
if ($("worldsBackBtn")) $("worldsBackBtn").onclick = () => { AudioFX.click(); showMenu(); };
$("readyBtn").onclick = () => { AudioFX.ensure(); AudioFX.click(); startPlaying(); };
$("readyMenuBtn").onclick = () => { AudioFX.click(); showMenu(); };
$("pauseBtn").onclick = () => { AudioFX.click(); doPause(); };
$("resumeBtn").onclick = () => { AudioFX.click(); doResume(); };
$("pauseRestartBtn").onclick = () => { AudioFX.click(); if (S.runMode === "scout") Scout.show(S.level, S.scoutSeed); else if (S.runMode === "daily") Daily.showReady(); else if (S.runMode === "endless") showEndless(); else showReady(S.level); };
$("pauseMenuBtn").onclick = () => { AudioFX.click(); showMenu(); };
$("retryBtn").onclick = () => { AudioFX.click(); finishRunAndRestart(); };
if ($("hcRetryBtn")) $("hcRetryBtn").onclick = () => { AudioFX.click(); Hardcore.retry(); };
if ($("hcLevelsBtn")) $("hcLevelsBtn").onclick = () => { AudioFX.click(); Hardcore.exit(); openLevels(S.hcWorld); };
if ($("hcMenuBtn")) $("hcMenuBtn").onclick = () => { AudioFX.click(); Hardcore.exit(); showMenu(); };
if ($("continueCoinBtn")) $("continueCoinBtn").onclick = () => { AudioFX.click(); continueAfterCrash("coins"); };
if ($("continueFilmBtn")) $("continueFilmBtn").onclick = () => { AudioFX.click(); continueAfterCrash("stub"); };
if ($("doubleRunBtn")) $("doubleRunBtn").onclick = () => { AudioFX.click(); const r = Econ.claimDoubleRun(); if (r.ok) { Econ.refreshFeatherUI(); syncContinueUI(); } };
if ($("clearDoubleRunBtn")) $("clearDoubleRunBtn").onclick = () => { AudioFX.click(); const r = Econ.claimDoubleRun(); if (r.ok) { $("clearDoubleRunBtn").hidden = true; Econ.refreshFeatherUI(); } };
if ($("courseDoubleRunBtn")) $("courseDoubleRunBtn").onclick = () => { AudioFX.click(); const r = Econ.claimDoubleRun(); if (r.ok) { $("courseDoubleRunBtn").hidden = true; Econ.refreshFeatherUI(); } };
$("overMenuBtn").onclick = () => { AudioFX.click(); finishDailyBeforeLeave(); showMenu(); };
$("overLevelsBtn").onclick = () => { AudioFX.click(); finishDailyBeforeLeave(); openLevels(S.levelFilterWorld); };
/* Phase 1A: dagbelöning + samling (från menyn + HUD-pillen under spel). */
if ($("dailyBtn")) $("dailyBtn").onclick = () => { AudioFX.click(); openDaily(); };
if ($("birdsBtn")) $("birdsBtn").onclick = () => { AudioFX.click(); openBirds("menu"); };
if ($("dailyBackBtn")) $("dailyBackBtn").onclick = () => { AudioFX.click(); showMenu(); };
if ($("dailyDoubleBtn")) $("dailyDoubleBtn").onclick = () => { AudioFX.click(); const r = Econ.claimDoubleDaily(); if (r.ok) { $("dailyDoubleBtn").hidden = true; Econ.refreshFeatherUI(); } };
if ($("birdsBackBtn")) $("birdsBackBtn").onclick = () => { backBirds(); };
if ($("featherPill")) $("featherPill").onclick = () => {
  AudioFX.ensure(); AudioFX.click();
  if (S.state === "playing") { doPause(); openBirds("pause"); } // rundan pausas, inte förlorad
  else if (S.state === "ready" || S.state === "paused") openBirds(S.state);
  else openBirds("menu");
};
/* CONTINUE: spelaren väljer själv — ingen autostart. Låser aldrig bakåt. */
$("nextBtn").onclick = () => { AudioFX.click(); S.selectedLevel = S.level + 1; S.levelFilterWorld = Progress.worldDefForLevel(S.level + 1).id; setLevelTier(1); refreshMenu(); showReady(S.level + 1, undefined, 1); };
$("clearRetryBtn").onclick = () => { AudioFX.click(); showReady(S.level); }; // PLAY AGAIN — rör aldrig unlock
if ($("clearWorldsBtn")) $("clearWorldsBtn").onclick = () => { AudioFX.click(); openLevels(S.levelFilterWorld); };
$("clearMenuBtn").onclick = () => { AudioFX.click(); showMenu(); };

function syncMuteButton() {
  const muted = !!AudioFX.muted;
  muteBtn.textContent = muted ? "🔇" : "🔊";
  muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
  muteBtn.setAttribute("aria-label", I18N ? I18N.t("mute_btn_title") : "Ljud av/på");
}
function toggleMute() {
  AudioFX.ensure();
  // Hear the toggle cue when sound is available, both on mute and on unmute.
  if (!AudioFX.muted) AudioFX.click();
  AudioFX.muted = !AudioFX.muted;
  try { AudioFX.syncMusic(); } catch (e) {}
  if (!AudioFX.muted) AudioFX.click();
  store.muted = AudioFX.muted;
  syncMuteButton();
}
muteBtn.onclick = toggleMute;
syncMuteButton();
if ($("modeClassicBtn")) $("modeClassicBtn").onclick = () => { AudioFX.click(); setMode("classic"); };
if ($("modeSkyBtn")) $("modeSkyBtn").remove();
if ($("modeClassicBtn2")) $("modeClassicBtn2").onclick = () => { AudioFX.click(); setMode("classic"); };
if ($("modeSkyBtn2")) $("modeSkyBtn2").remove();
/* Stage C: inställningar (språk + reducerad rörelse) — sparas lokalt i v2. */
if ($("langSvBtn")) $("langSvBtn").onclick = () => { AudioFX.click(); setLang("sv"); refreshMenu(); };
if ($("langEnBtn")) $("langEnBtn").onclick = () => { AudioFX.click(); setLang("en"); refreshMenu(); };
if ($("motionBtn")) $("motionBtn").onclick = () => { AudioFX.click(); toggleMotion(); };
if ($("popupsBtn")) $("popupsBtn").onclick = () => { AudioFX.click(); if (window.FeedbackFX) FeedbackFX.cycleMode(); try { syncSettingsUI(); } catch (e) {} };
if ($("volSlider")) $("volSlider").oninput = () => {
  const v = Number($("volSlider").value) / 100;
  AudioFX.setVolume(v);
  try { if (window.SaveV2) SaveV2.set("soundVol", AudioFX.volume); } catch (e) {}
  if (window.Analytics) Analytics.emit("sound_change", { vol: AudioFX.volume });
};
if ($("masterSlider")) $("masterSlider").oninput = () => {
  AudioFX.setMasterVolume(Number($("masterSlider").value) / 100);
  try { if (window.SaveV2) SaveV2.set("masterVol", AudioFX.masterVol); } catch (e) {}
};
if ($("audioPackBtn")) $("audioPackBtn").onclick = () => { // staging/dev only (row hidden in prod)
  AudioFX.ensure();
  const next = AudioFX.isGlide() ? "legacy" : "glide-v1";
  if (AudioFX.setPack(next)) { try { SafeStorage.set("pfb_audio_pack", next); } catch (e) {} }
  AudioFX.click(); syncSettingsUI();
};
if ($("soundTestBtn")) $("soundTestBtn").onclick = () => { AudioFX.ensure(); AudioFX.click(); SoundTest.open(); };
if ($("musicSlider")) $("musicSlider").oninput = () => {
  AudioFX.setMusicVolume(Number($("musicSlider").value) / 100);
  try { if (window.SaveV2) SaveV2.set("musicVol", AudioFX.musicVol); } catch (e) {}
};
if ($("settingsBtn")) $("settingsBtn").onclick = () => { AudioFX.click(); openSettings(); };
if ($("rotateDismiss")) $("rotateDismiss").onclick = () => {
  _veilDismiss = true; // gäller till nästa vyändring
  try { document.getElementById("rotateVeil").hidden = true; } catch (e) {}
  setTimeout(() => { _veilDismiss = false; syncRotateVeil(); }, 60000);
};
if ($("settingsBackBtn")) $("settingsBackBtn").onclick = () => { AudioFX.click(); showMenu(); };

function flash(a) {
  if (reducedMotion()) return; // a11y: ingen blixt i reducerat läge
  flashEl.style.opacity = a; setTimeout(() => flashEl.style.opacity = 0, 90);
}

/* ---------- kvarliggande kraschemblem (endast grafik, aldrig en del av simmen) ---------- */
const CRASH_MARKS = [];
let CRASH_MARKS_LEVEL = null;
// Visuell distansräknare: ökar ENDAST när stepPlaying flyttar världen. Hålls utanför S/sim/hash/Daily.
let CRASH_MARK_DISTANCE = 0;
function advanceCrashMarkDistance(distance) {
  if (Number.isFinite(distance) && distance > 0) CRASH_MARK_DISTANCE += distance;
}
function resetCrashMarkDistance() { CRASH_MARK_DISTANCE = 0; }
function resetCrashMarks() { CRASH_MARKS.length = 0; CRASH_MARKS_LEVEL = null; resetCrashMarkDistance(); clearCrashImpact(); }
/* stor omgång fb (Martin t290u): the latest crash's impact point (presentation only, never in S/sim/hash/save).
   Set in gameOver() (live only), anchored in the visual course distance so it stays put through the game-over screen;
   cleared when the next run is set up (showReady/continue/showMenu) or starts. */
let CRASH_IMPACT = null, _impactSeq = 0;
function setCrashImpact(x, y, hitGround) { CRASH_IMPACT = { id: ++_impactSeq, x, y, dist: CRASH_MARK_DISTANCE, t0: performance.now(), ground: !!hitGround }; }
function clearCrashImpact() { CRASH_IMPACT = null; }
function syncCrashMarksLevel(level) {
  clearCrashImpact(); // a new run is being set up
  // stor omgång: marks follow the course (level + tier / Hardcore / Daily date) and persist between runs (CrashStains)
  const k = (typeof CrashStains !== "undefined" && CrashStains.keyFor()) || String(level);
  if (CRASH_MARKS_LEVEL !== k) { CRASH_MARKS.length = 0; CRASH_MARKS_LEVEL = k; CRASH_MARK_DISTANCE = 0; try { CrashStains.restore(); } catch (e) {} }
}
function addCrashMark(x, y, hitGround) {
  // Högst 12 märken per bana. Märket sparas i banans visuella distans, aldrig i sim-state.
  if (CRASH_MARKS.length >= 12) CRASH_MARKS.shift();
  const n = CRASH_MARKS.length;
  const landY = SIMC.groundY(S) - 12; // visuellt viloläge strax ovanför markytan
  const snapToGround = !!hitGround || reducedMotion();
  CRASH_MARKS.push({ x, dist: CRASH_MARK_DISTANCE, y: snapToGround ? landY : y, startY: y, landY,
    fallT: snapToGround ? 0.42 : 0, // luftkrasch faller ned under dödsanimationen; markträff/reducerad rörelse snäpper direkt
    rot: Math.sin(x * 0.017 + y * 0.011 + n * 1.73) * 0.42,
    spread: 0.82 + ((n * 7) % 5) * 0.08, kind: S.lastKiller || "classic" });
  try { CrashStains.remember(CRASH_MARKS[CRASH_MARKS.length - 1]); } catch (e) {}
}
function settleCrashMarks() {
  // När game-over-vyn visas ska inga märken längre hänga mitt i luften.
  for (const m of CRASH_MARKS) {
    if (m.fallT < 0.42) { m.y = m.landY; m.startY = m.landY; m.fallT = 0.42; }
  }
}
function updateCrashMarks(dt) {
  for (const m of CRASH_MARKS) {
    if (m.fallT >= 0.42) continue;
    m.fallT = Math.min(0.42, m.fallT + dt);
    const t = Math.max(0, Math.min(1, m.fallT / 0.42));
    const eased = t * t * (3 - 2 * t);
    m.y = m.startY + (m.landY - m.startY) * eased;
  }
}

/* ---------- partiklar ---------- */
function puff(x, y, n) {
  if (reducedMotion() || S.particles.length > 240) return; // a11y + partikeltak (visual only)
  let puffCol = "255,255,255";
  try { const eq = Econ.cosEquipped().effect, def = eq && Econ.cosmeticDef("effect", eq); if (def && def.puff) puffCol = def.puff; } catch (e) {}
  for (let i = 0; i < n; i++)
    S.particles.push({ x, y: y + rand(-4, 4), vx: rand(-90, -20), vy: rand(-40, 40),
      life: rand(0.25, 0.5), t: 0, r: rand(2, 5), col: puffCol, kind: "puff" });
}
function burst(x, y, n, feather) {
  if (reducedMotion() || S.particles.length > 240) return; // a11y + partikeltak (visual only)
  let effectCol = feather ? "255,200,80" : "255,220,100";
  try { const eq = Econ.cosEquipped().effect, def = eq && Econ.cosmeticDef("effect", eq); if (def && (feather ? def.feather : def.puff)) effectCol = feather ? def.feather : def.puff; } catch (e) {}
  for (let i = 0; i < n; i++)
    S.particles.push({ x, y, vx: rand(-220, 220), vy: rand(-320, 80),
      life: rand(0.5, 1.1), t: 0, r: rand(3, 7), feather: !!feather,
      rot: rand(0, TAU), vr: rand(-9, 9), col: effectCol, kind: "bit" });
}
function sparkle(x, y) {
  if (reducedMotion() || S.particles.length > 240) return; // a11y + partikeltak (visual only)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    S.particles.push({ x, y, vx: Math.cos(a) * rand(60, 170), vy: Math.sin(a) * rand(60, 170),
      life: rand(0.35, 0.7), t: 0, r: rand(2, 4), col: "255,225,120", kind: "spark" });
  }
}
function confetti() {
  if (reducedMotion() || S.particles.length > 240) return; // a11y + partikeltak (visual only)
  const cols = ["255,107,74", "255,184,48", "126,224,160", "124,192,238", "200,127,196"];
  for (let i = 0; i < 90; i++)
    S.particles.push({ x: rand(40, S.W - 40), y: rand(-40, S.H * 0.4), vx: rand(-60, 60), vy: rand(60, 220),
      life: rand(1.2, 2.2), t: 0, r: rand(3, 6), col: cols[i % cols.length],
      rot: rand(0, TAU), vr: rand(-8, 8), kind: "conf" });
}


/* E7: local save export / import (no network). Import is two-step and reversible (Undo import). */
(function saveTransferUI() {
  const T = window.SaveTransfer; if (!T) return;
  const msg = t => { const m = $("saveMsg"); if (m) m.textContent = t || ""; };
  const syncUndo = () => { const u = $("saveUndoBtn"); if (u) u.hidden = !T.hasUndo(); };
  let pending = null;
  if ($("saveExportBtn")) $("saveExportBtn").onclick = () => {
    AudioFX.click(); Econ.flush();
    const text = T.exportText();
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = "dipwing-save-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (e) {} }, 2000);
    } catch (e) {}
    try { if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {}); } catch (e) {}
    msg(I18N.t("save_export_ok", { n: Econ.bal }));
    try { if (window.GapsPrefs) GapsPrefs.set("lastExportAt", Date.now()); } catch (e) {}
    try { if (window.GapsUI) GapsUI.refreshExportHint(); } catch (e) {}
  };
  if ($("saveImportBtn")) $("saveImportBtn").onclick = () => { AudioFX.click(); const f = $("saveImportFile"); if (f) { f.value = ""; f.click(); } };
  if ($("saveImportFile")) $("saveImportFile").onchange = () => {
    const f = $("saveImportFile").files && $("saveImportFile").files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const text = String(rd.result || ""); const c = T.check(text);
      const btn = $("saveImportConfirm");
      if (!c.ok) { pending = null; if (btn) btn.hidden = true; msg(I18N.t("save_import_bad", { e: c.error })); return; }
      pending = text; if (btn) { btn.hidden = false; btn.textContent = I18N.t("save_import_confirm", { n: c.feathers, l: c.unlocked }); }
      msg("");
    };
    rd.readAsText(f);
  };
  if ($("saveImportConfirm")) $("saveImportConfirm").onclick = () => {
    if (!pending) return; Econ.flush();
    const r = T.importText(pending); pending = null; $("saveImportConfirm").hidden = true;
    if (!r.ok) { msg(I18N.t("save_import_bad", { e: r.error })); return; }
    msg(I18N.t("save_import_ok")); syncUndo();
    if (!window.__DW_NO_RELOAD) setTimeout(() => location.reload(), 600);
  };
  if ($("saveUndoBtn")) $("saveUndoBtn").onclick = () => {
    const r = T.undoImport(); if (!r.ok) return; msg(I18N.t("save_undo_ok")); syncUndo();
    if (!window.__DW_NO_RELOAD) setTimeout(() => location.reload(), 600);
  };
  syncUndo();
})();
/* ============================================================
   KRASCHFLÄCKAR SOM BLIR KVAR (Martin t223u/t224u) + roliga kraschcitat (t221u)
   - Fläcken (fjäderhög) ligger kvar på exakt den plats på banan där du kraschade, även nästa gång du spelar
     samma bana (samma nivå + svårighetsgrad, samma Hardcore-expedition, samma dags Dagens bana).
   - Sparas lokalt (egen nyckel, bara grafik): högst 12 per bana och högst 80 banor (äldsta banan släpps först).
     Aldrig i sim-state, hash, replay eller kvitton. Oändligt läge (slumpbana) sparar inget.
   - Ritas på marken och tonas ned när ett hinder står ovanför, så de skymmer aldrig ett hinder.
   ============================================================ */
const CrashStains = {
  KEY: "pfb_crash_stains_v1", PER_LEVEL: 12, LEVELS: 80,
  keyFor() {
    if (S.runMode === "hardcore") return "hc:" + (S.hcWorld || "");
    if (S.runMode === "event") return "ev:" + (S.evCourse || "");
    if (S.runMode === "daily") return "d:" + ((S.dailyInfo && S.dailyInfo.date) || "");
    if (S.runMode === "adventure" || S.runMode === "scout") return "l:" + S.level + ":" + (S.currentTier || ACTIVE_LEVEL_TIER);
    return null; // endless / overdrive / boss: no persistent course
  },
  load() { try { const v = JSON.parse(SafeStorage.get(this.KEY) || "{}"); return v && v.levels ? v : { v: 1, levels: {}, order: [] }; } catch (e) { return { v: 1, levels: {}, order: [] }; } },
  write(d) { try { SafeStorage.set(this.KEY, JSON.stringify(d)); } catch (e) {} },
  restore() { // fill CRASH_MARKS for the current course (settled on the ground)
    const k = this.keyFor(); if (!k) return;
    const list = this.load().levels[k] || [];
    CRASH_MARKS.length = 0;
    const landY = SIMC.groundY(S) - 12;
    for (const m of list.slice(-this.PER_LEVEL))
      CRASH_MARKS.push({ x: S.bird.x, dist: +m.d || 0, y: landY, startY: landY, landY, fallT: 0.42, rot: +m.r || 0, spread: +m.s || 1, old: true, kind: m.k || "classic", hue: m.h || null });
  },
  remember(mark) {
    const k = this.keyFor(); if (!k || S.simMode) return;
    const d = this.load(); d.order = (d.order || []).filter(x => x !== k); d.order.push(k);
    const arr = (d.levels[k] || []); arr.push({ d: Math.round(mark.dist), r: +mark.rot.toFixed(2), s: +mark.spread.toFixed(2), k: mark.kind || "classic", h: mark.hue || null });
    d.levels[k] = arr.slice(-this.PER_LEVEL);
    while (d.order.length > this.LEVELS) { const old = d.order.shift(); delete d.levels[old]; }
    this.write(d);
  },
  count(k) { return ((this.load().levels[k || this.keyFor()] || [])).length; }
};
/* Vad dödade fågeln? (bara live, aldrig i Sim) */
function crashKiller(hitGround) {
  let fam = "classic";
  if (hitGround) fam = "ground";
  else try {
    const br = SIMC.PHYS.BIRD_R;
    const hit = S.pipes.find(o => OBSTACLES[o.fam] && OBSTACLES[o.fam].collide(o, S.bird.x, S.bird.y, br, S));
    fam = hit ? (hit.fam === "classic" && hit.twin ? "twin" : hit.fam) : "classic";
  } catch (e) { fam = "classic"; }
  /* Capture flavour context NOW (bird still at the impact), before the fall animation. */
  try { if (window.Flavor) Flavor.noteCrashStreak(false); } catch (e) {}
  try { S.lastCrash = (window.Flavor && Flavor.describeCrash) ? Flavor.describeCrash(hitGround) : { type: fam, killer: fam }; } catch (e) { S.lastCrash = { type: fam, killer: fam }; }
  return fam;
}
const CRASH_QUOTES_N = { classic: 5, twin: 3, drift: 4, pulse: 4, wind: 4, weave: 4, pendulum: 4, rock: 4, laser: 4, blade: 4, ground: 4, gust: 4, narrow: 4, swinglog: 4, icicle: 4, coconut: 4, crystal: 4, bumble: 4, lantern: 4, jaws: 4, slider: 4, tunnel: 4, choice: 4, orbit: 4, rotor: 4 };
let _lastQuote = "";
function crashQuoteFor(killer) {
  const fam = CRASH_QUOTES_N[killer] ? killer : "classic";
  const n = CRASH_QUOTES_N[fam];
  let q = "", tries = 0;
  do { q = I18N.t("quote_" + fam + "_" + (1 + Math.floor(Math.random() * n))); tries++; } while (q === _lastQuote && tries < 4);
  _lastQuote = q;
  return q;
}
/* ============================================================
   DIPWING — feedback polish (Martin t268u)
   Poäng- och myntpopups: små, korta, aldrig i fågelns väg eller i nästa lucka.
   Lägen: off | minimal (standard) | full. Sparas i pfb_fx_prefs_v1 (inte save.js).
   Presentation only — never hashed, silent in Sim.
   ============================================================ */
const FX_PREF_KEY = "pfb_fx_prefs_v1";
const FX_POP_LIFE = 0.52;
const FX_MERGE_S = 0.28;
const FeedbackFX = {
  _flies: [], _pulseT: 0, _coinCombo: 0, _coinAt: 0, _passAt: 0, _passN: 0,
  _prefs: null,
  prefs() {
    if (this._prefs) return this._prefs;
    let o = {};
    try { o = JSON.parse((window.SafeStorage ? SafeStorage.get(FX_PREF_KEY) : localStorage.getItem(FX_PREF_KEY)) || "{}") || {}; } catch (e) { o = {}; }
    this._prefs = o; return o;
  },
  savePrefs() {
    try {
      const s = JSON.stringify(this.prefs());
      if (window.SafeStorage) SafeStorage.set(FX_PREF_KEY, s); else localStorage.setItem(FX_PREF_KEY, s);
    } catch (e) {}
  },
  mode() {
    const m = this.prefs().scorePopups;
    return (m === "off" || m === "full" || m === "minimal") ? m : "minimal";
  },
  setMode(m) {
    if (m !== "off" && m !== "full" && m !== "minimal") m = "minimal";
    this.prefs().scorePopups = m; this.savePrefs();
    try { syncSettingsUI(); } catch (e) {}
    return m;
  },
  cycleMode() {
    const cur = this.mode(), next = cur === "minimal" ? "full" : cur === "full" ? "off" : "minimal";
    return this.setMode(next);
  },
  live() { return !S.simMode && !window.__DW_SIM; },
  hudTarget(id) {
    const el = $(id), cv = typeof canvas !== "undefined" ? canvas : $("gameCanvas");
    if (!el || !cv) return null;
    const er = el.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    if (!cr.width || !cr.height) return null;
    const sx = (S.scale || 1), offX = S.offX || 0;
    const x = (er.left + er.width / 2 - cr.left) * (cv.width / cr.width) / sx - offX;
    const y = (er.top + er.height / 2 - cr.top) * (cv.height / cr.height) / sx + (S.camY || 0);
    return { x, y };
  },
  /* Never in front of the bird (who flies right) and never over the next gap. */
  safePos(px, py) {
    const b = S.bird || { x: 80, y: S.H * 0.45 };
    let x = px, y = py;
    if (x > b.x - 18) x = b.x - 36;
    const next = (S.pipes || []).find(o => !o.passed && o.x + o.w > b.x - 10);
    if (next) {
      const top = next.gapY - next.gap / 2, bot = next.gapY + next.gap / 2;
      if (x > next.x - 24 && x < next.x + next.w + 24) {
        if (y > top - 28 && y < bot + 28) y = top - 40;
      }
    }
    const cam = S.camY || 0;
    x = Math.max(22, Math.min((S.W || 390) - 22, x));
    y = Math.max(cam + 78, Math.min((S.H || 844) - (S.groundH || 80) - 16, y));
    return { x, y };
  },
  mergeOrPush(kind, txt, x, y, extra) {
    const now = S.time || 0;
    for (let i = S.popups.length - 1; i >= 0; i--) {
      const p = S.popups[i];
      if (p.kind === kind && (now - (p.born || 0)) < FX_MERGE_S) {
        p.n = (p.n || 1) + (extra && extra.n || 1);
        p.txt = kind === "coin" ? ("+" + p.n + " C") : (kind === "pass" ? ("+" + p.n) : p.txt);
        p.t = Math.min(p.t, 0.12);
        p.life = FX_POP_LIFE;
        return p;
      }
    }
    const pos = this.safePos(x, y);
    const p = Object.assign({ x: pos.x, y: pos.y, t: 0, life: FX_POP_LIFE, txt: txt, kind: kind, born: now, n: (extra && extra.n) || 1, a0: 0.72 }, extra || {});
    S.popups.push(p);
    return p;
  },
  pulseEl(id, cls) {
    const el = $(id); if (!el) return;
    let rm = false; try { rm = !!(typeof reducedMotion === "function" && reducedMotion()); } catch (e) {}
    if (rm) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  },
  pulseScore() { this.pulseEl("scoreBig", "fx-pulse"); },
  pulseCoins() { this.pulseEl("featherPill", "fx-coin-pulse"); },
  smallSparkle(x, y) {
    let rm = false; try { rm = !!(typeof reducedMotion === "function" && reducedMotion()); } catch (e) {}
    if (rm || !this.live()) return;
    if (typeof sparkle === "function") {
      /* fewer, shorter sparks than the pass burst — visual only */
      if (S.particles.length > 240) return;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.3;
        S.particles.push({ x, y, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70,
          life: 0.32, t: 0, r: 2.2, col: "255,225,130", kind: "spark" });
      }
    }
  },
  flyCoin(x, y, n) {
    if (!this.live()) return;
    let rm = false; try { rm = !!(typeof reducedMotion === "function" && reducedMotion()); } catch (e) {}
    if (rm) { this.pulseCoins(); return; }
    const tgt = this.hudTarget("featherPill") || { x: 48, y: (S.camY || 0) + 108 };
    this._flies.push({ x, y, x0: x, y0: y, tx: tgt.x, ty: tgt.y, t: 0, life: 0.48, n: n || 1 });
  },
  pass() {
    if (!this.live()) return;
    this.pulseScore();
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    this._passN = (now - this._passAt < 900) ? this._passN + 1 : 0;
    this._passAt = now;
    try { AudioFX.score({ n: this._passN }); } catch (e) {}
    const mode = this.mode();
    if (mode === "off" || mode === "minimal") return;
    const b = S.bird;
    this.mergeOrPush("pass", "+1", b.x - 38, b.y - 44, { n: 1 });
  },
  coins(n, x, y) {
    if (!this.live()) return;
    n = Math.max(1, n | 0);
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    this._coinCombo = (now - this._coinAt < 900) ? this._coinCombo + 1 : 0;
    this._coinAt = now;
    try { AudioFX.coin ? AudioFX.coin({ n: this._coinCombo }) : AudioFX.score({ n: this._coinCombo }); } catch (e) {}
    const sx = x == null ? (S.bird.x - 20) : x, sy = y == null ? (S.bird.y - 24) : y;
    const mode = this.mode();
    this.smallSparkle(sx, sy);
    if (mode !== "off") this.flyCoin(sx, sy, n);
    else this.pulseCoins();
    if (mode === "full") this.mergeOrPush("coin", "+" + n + " C", sx - 10, sy - 16, { n: n, feather: false });
  },
  milestone(txt, x, y) {
    if (!this.live()) return;
    this.pulseScore();
    if (this.mode() === "off") return;
    const px = x == null ? (S.W / 2) : x, py = y == null ? ((S.camY || 0) + 96) : y;
    if (this.mode() === "minimal") return;
    this.mergeOrPush("mile", txt, px, py, { n: 1, a0: 0.8 });
  },
  notice(txt, x, y, opts) {
    if (!this.live()) return;
    if (this.mode() === "off") return;
    const pos = this.safePos(x == null ? S.W / 2 : x, y == null ? S.H * 0.28 : y);
    if (this.mode() === "minimal") {
      /* keep rare notices readable but small and off the gap */
      this.mergeOrPush("note", txt, pos.x, pos.y, Object.assign({ n: 1, a0: 0.7 }, opts || {}));
      return;
    }
    this.mergeOrPush("note", txt, pos.x, pos.y, Object.assign({ n: 1, a0: 0.8 }, opts || {}));
  },
  update(dt) {
    for (let i = S.popups.length - 1; i >= 0; i--) {
      const p = S.popups[i];
      const life = p.life || FX_POP_LIFE;
      p.t += dt;
      /* short rise, stay behind the bird if possible */
      if (!p.fly) p.y -= 28 * dt;
      if (p.t > life) S.popups.splice(i, 1);
    }
    let rm = false; try { rm = !!(typeof reducedMotion === "function" && reducedMotion()); } catch (e) {}
    for (let i = this._flies.length - 1; i >= 0; i--) {
      const f = this._flies[i];
      f.t += dt;
      const u = Math.min(1, f.t / f.life);
      const e = 1 - Math.pow(1 - u, 3);
      if (rm) { this.pulseCoins(); this._flies.splice(i, 1); continue; }
      f.x = f.x0 + (f.tx - f.x0) * e;
      f.y = f.y0 + (f.ty - f.y0) * e - Math.sin(u * Math.PI) * 18;
      if (u >= 1) { this.pulseCoins(); this._flies.splice(i, 1); }
    }
  },
  draw(ctx) {
    if (!ctx) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const p of S.popups) {
      const life = p.life || FX_POP_LIFE;
      const u = Math.min(1, p.t / life);
      /* quick fade: visible early, gone by the end */
      const fade = u < 0.35 ? 1 : Math.max(0, 1 - (u - 0.35) / 0.65);
      const a0 = p.a0 != null ? p.a0 : 0.7;
      ctx.globalAlpha = a0 * fade;
      const size = p.kind === "mile" || p.kind === "note" ? 16 : 15;
      ctx.font = "800 " + size + "px Nunito, sans-serif";
      ctx.lineWidth = 3.2; ctx.strokeStyle = "rgba(26,20,51,0.75)";
      ctx.strokeText(p.txt, p.x, p.y);
      ctx.fillStyle = p.kind === "coin" ? "#ffe9a8" : (p.feather ? "#8df2dc" : "#ffe27a");
      ctx.fillText(p.txt, p.x, p.y);
    }
    for (const f of this._flies) {
      const u = Math.min(1, f.t / f.life);
      ctx.globalAlpha = 0.9 * (1 - u * 0.2);
      ctx.fillStyle = "#FFD45A";
      ctx.strokeStyle = "rgba(64,43,24,0.85)"; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(f.x, f.y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#8B5418"; ctx.font = "800 8px Nunito,sans-serif";
      ctx.fillText("C", f.x, f.y + 0.5);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
};
window.FeedbackFX = FeedbackFX;
/* ============================================================
   DIPWING — kraschcitat + menysplash (Martin t269u/t270u/t271u)
   Citat väljs efter kollisionstyp (rör / mark / tak / hinderfamilj / rörskinn)
   med fallback, plus värld, fågel, tid, hur långt man kom och upprepade krascher.
   Ljust, busigt, barnvänligt. Aldrig samma rad två gånger i rad.
   Splash: en slumpad, lutad gul text per menybesök.
   ============================================================ */
const PIPE_LIKE = { classic: 1, twin: 1, drift: 1, pulse: 1, weave: 1, narrow: 1 };
const KNOWN_TYPES = { classic: 1, twin: 1, drift: 1, pulse: 1, crystal: 1, wind: 1, gust: 1, weave: 1,
  pendulum: 1, swinglog: 1, rock: 1, laser: 1, blade: 1, icicle: 1, coconut: 1, bumble: 1, lantern: 1, jaws: 1, slider: 1, tunnel: 1, choice: 1, orbit: 1, rotor: 1, narrow: 1, ground: 1, ceiling: 1, generic: 1 };
const QUOTE_COUNTS = { classic: 12, twin: 8, drift: 10, pulse: 8, crystal: 8, wind: 8, gust: 6, weave: 8,
  pendulum: 8, swinglog: 8, rock: 8, laser: 8, blade: 8, icicle: 8, coconut: 8, bumble: 8, lantern: 8, jaws: 4, slider: 4, tunnel: 4, choice: 4, orbit: 4, rotor: 4, narrow: 6, ground: 12, ceiling: 12, generic: 8 };
const SKIN_COUNTS = { wood: 3, moss: 3, bamboo: 3, coral: 3, sandstone: 3, terracotta: 3, ice: 3, frost: 3, crystal: 3, amethyst: 3 };
const WORLD_COUNTS = { meadow: 3, tropic: 3, sunset: 3, winter: 3, magic: 3 };
const BIRD_COUNTS = { tornis: 3, sunny: 2, ang: 2, glod: 2, frost: 2, natt: 2, guld: 2, lagoon: 2 };
const TOD_COUNTS = { morning: 3, day: 2, evening: 3, night: 3 };

/* Last-line memory + crash streak are session-only (sessionStorage, memory fallback): nothing random is written to
   localStorage, so a saved game stays byte-identical between loads (b11 D13 compares 2D vs 3D saves). Only the
   player's popup choice (FeedbackFX.setMode) is persisted, in pfb_fx_prefs_v1. */
const _fxMem = {};
const FX_SESS = "pfb_fx_sess_";
function fxPrefGet(k, d) {
  try { const v = sessionStorage.getItem(FX_SESS + k); if (v != null) return k === "crashStreak" ? (Number(v) || 0) : v; } catch (e) {}
  return _fxMem[k] != null ? _fxMem[k] : d;
}
function fxPrefSet(k, v) {
  _fxMem[k] = v;
  try { sessionStorage.setItem(FX_SESS + k, String(v)); } catch (e) {}
}

function describeCrash(hitGround) {
  const info = { type: "generic", killer: "classic", skin: null, side: null, world: "meadow", bird: "tornis",
    tod: "day", score: 0, target: 0, whens: [], almostBest: false, streak: 0 };
  try { info.score = S.score | 0; } catch (e) {}
  try { info.target = (S.cfg && S.cfg.target) | 0; } catch (e) {}
  try {
    const w = (S.worldKey || (S.world && (S.world.key || S.world.id)) || (S.cfg && S.cfg.worldKey) || worldForLevel && worldForLevel(S.level) || "meadow");
    info.world = String(w).split("-")[0] || "meadow";
  } catch (e) {}
  try { info.bird = (window.Econ && Econ.skin && Econ.skin()) || (window.SaveV2 && SaveV2.equippedBird && SaveV2.equippedBird()) || "tornis"; } catch (e) {}
  info.tod = flavorTimeOfDay();
  if (hitGround) { info.type = "ground"; info.killer = "ground"; }
  else {
    try {
      const br = (window.DipwingSim && DipwingSim.PHYS && DipwingSim.PHYS.BIRD_R) || (typeof SIMC !== "undefined" && SIMC.PHYS && SIMC.PHYS.BIRD_R) || 11;
      const hit = (S.pipes || []).find(o => window.OBSTACLES && OBSTACLES[o.fam] && OBSTACLES[o.fam].collide(o, S.bird.x, S.bird.y, br, S));
      if (hit) {
        let fam = (hit.fam === "classic" && hit.twin) ? "twin" : hit.fam;
        info.killer = fam;
        let gap = null;
        try { gap = OBSTACLES[hit.fam].gapNow ? OBSTACLES[hit.fam].gapNow(hit) : { top: hit.gapY - hit.gap / 2, bot: hit.gapY + hit.gap / 2 }; } catch (e) {}
        if (gap) {
          const topHit = S.bird.y - br < gap.top + 3;
          const botHit = S.bird.y + br > gap.bot - 3;
          info.side = topHit && !botHit ? "top" : botHit && !topHit ? "bottom" : (topHit ? "both" : null);
        }
        /* Tak = övre pelaren på vanliga/tvillingrör. Speciella familjer behåller sin typ. */
        if ((fam === "classic" || fam === "twin") && info.side === "top") info.type = "ceiling";
        else info.type = KNOWN_TYPES[fam] ? fam : "generic";
        if (window.PIPE_SKINS && PIPE_SKINS.variant && (PIPE_LIKE[fam] || info.type === "ceiling")) {
          try { info.skin = PIPE_SKINS.variant(hit, S) || null; } catch (e) { info.skin = null; }
        }
      } else info.type = "classic";
    } catch (e) { info.type = "classic"; }
  }
  if (info.score === 0) info.whens.push(info.type === "ground" ? "first_ground" : "first");
  else if (info.score <= 2) info.whens.push("early");
  if (info.target > 0 && info.score >= info.target - 2 && info.score < info.target) info.whens.push("near");
  try {
    const best = (S.runMode === "endless") ? store.endlessBest(S.mode) : store.bestFor(S.mode, S.level);
    if (best > 0 && info.score === best - 1) { info.almostBest = true; info.whens.push("almostbest"); }
  } catch (e) {}
  info.streak = (fxPrefGet("crashStreak", 0) | 0);
  if (info.streak >= 3) info.whens.push("streak");
  else if (info.streak >= 2) info.whens.push("streak");
  return info;
}

function flavorTimeOfDay(d) {
  try { if (S && S.dayPart) return String(S.dayPart); } catch (e) {}
  try { if (S && S.world && S.world.night >= 0.5) return "night"; if (S && S.world && S.world.night >= 0.2) return "evening"; } catch (e) {}
  const h = (d || new Date()).getHours();
  if (h < 5) return "night";
  if (h < 10) return "morning";
  if (h < 17) return "day";
  if (h < 21) return "evening";
  return "night";
}

const _quoteBank = [];
function quoteBank() {
  if (_quoteBank.length) return _quoteBank;
  const push = (key, rec) => { rec.key = key; _quoteBank.push(rec); };
  for (const typ in QUOTE_COUNTS)
    for (let i = 1; i <= QUOTE_COUNTS[typ]; i++) push("quote_" + typ + "_" + i, { types: [typ] });
  for (const sk in SKIN_COUNTS)
    for (let i = 1; i <= SKIN_COUNTS[sk]; i++) push("quote_skin_" + sk + "_" + i, { types: ["classic", "twin", "drift", "pulse", "weave", "narrow", "ceiling"], skins: [sk] });
  for (const w in WORLD_COUNTS)
    for (let i = 1; i <= WORLD_COUNTS[w]; i++) push("quote_world_" + w + "_" + i, { types: ["any"], worlds: [w] });
  for (let i = 1; i <= 6; i++) push("quote_first_" + i, { types: ["classic", "twin", "drift", "pulse", "weave", "narrow", "ceiling"], when: "first" });
  for (let i = 1; i <= 3; i++) push("quote_first_ground_" + i, { types: ["ground"], when: "first_ground" });
  for (let i = 1; i <= 6; i++) push("quote_near_" + i, { types: ["any"], when: "near" });
  for (let i = 1; i <= 5; i++) push("quote_almostbest_" + i, { types: ["any"], when: "almostbest" });
  for (let i = 1; i <= 6; i++) push("quote_streak_" + i, { types: ["any"], when: "streak" });
  for (const b in BIRD_COUNTS) {
    for (let i = 1; i <= BIRD_COUNTS[b]; i++) {
      /* tornis_1 mentions hugging a pipe — only for pipe-like / ceiling */
      const pipeOnly = (b === "tornis" && i === 1);
      push("quote_bird_" + b + "_" + i, { types: pipeOnly ? ["classic", "twin", "drift", "pulse", "weave", "narrow", "ceiling"] : ["any"], birds: [b] });
    }
  }
  for (const t in TOD_COUNTS)
    for (let i = 1; i <= TOD_COUNTS[t]; i++) push("quote_tod_" + t + "_" + i, { types: ["any"], tod: t });
  return _quoteBank;
}

function quoteFits(e, info) {
  const typ = info.type || "generic";
  const types = e.types || ["generic"];
  const typeOk = types.indexOf("any") >= 0 || types.indexOf(typ) >= 0;
  if (!typeOk) return false;
  if (e.skins && (!info.skin || e.skins.indexOf(info.skin) < 0)) return false;
  if (e.when && (info.whens || []).indexOf(e.when) < 0) return false;
  if (e.worlds && e.worlds.indexOf(info.world) < 0) return false;
  if (e.birds && e.birds.indexOf(info.bird) < 0) return false;
  if (e.tod && e.tod !== info.tod) return false;
  return true;
}
function quoteScore(e, info) {
  let s = 0;
  const types = e.types || [];
  if (types.indexOf(info.type) >= 0) s += 4;
  else if (types.indexOf("any") >= 0) s += 1;
  if (e.skins) s += 3;
  if (e.when) s += 3;
  if (e.worlds) s += 1;
  if (e.birds) s += 2;
  if (e.tod) s += 1;
  return s;
}

function crashQuoteFor(killer, opts) {
  const info = (opts && opts.ctx) || (typeof S !== "undefined" && S.lastCrash) || describeCrash(killer === "ground");
  if (!info.type) info.type = (killer === "ground") ? "ground" : (KNOWN_TYPES[killer] ? killer : "generic");
  const bank = quoteBank();
  const fit = [];
  for (let i = 0; i < bank.length; i++) if (quoteFits(bank[i], info)) fit.push(bank[i]);
  const lastKey = (opts && opts.lastKey != null) ? opts.lastKey : fxPrefGet("lastQuoteKey", "");
  const rand = (opts && opts.rand) || Math.random;
  let best = -1, pool = [];
  for (let i = 0; i < fit.length; i++) {
    const sc = quoteScore(fit[i], info);
    if (sc > best) { best = sc; pool = [fit[i]]; }
    else if (sc === best) pool.push(fit[i]);
  }
  /* never the same line twice in a row */
  let pickPool = pool.filter(e => e.key !== lastKey);
  if (!pickPool.length) pickPool = fit.filter(e => e.key !== lastKey);
  if (!pickPool.length) pickPool = pool.length ? pool : fit;
  if (!pickPool.length) {
    const fb = I18N.t("quote_generic_1");
    return fb;
  }
  const e = pickPool[Math.floor(rand() * pickPool.length) % pickPool.length];
  const text = I18N.t(e.key);
  if (!(opts && opts.dry)) { fxPrefSet("lastQuoteKey", e.key); _lastQuote = text; }
  if (opts && opts.meta) return { text: text, key: e.key, info: info };
  return text;
}

function noteCrashStreak(cleared) {
  if (cleared) fxPrefSet("crashStreak", 0);
  else fxPrefSet("crashStreak", (fxPrefGet("crashStreak", 0) | 0) + 1);
}

function showCrashQuote(el) {
  if (!el) return;
  let q = "", key = "";
  try {
    const r = crashQuoteFor(S.lastKiller, { meta: 1 });
    q = r && r.text || r || "";
    key = r && r.key || "";
  } catch (e) {}
  el.textContent = q ? "\u201C" + q + "\u201D" : "";
  el.hidden = !q;
  el.dataset.quoteKey = key;
  if (q) {
    el.classList.remove("fx-quote-bounce");
    void el.offsetWidth;
    el.classList.add("fx-quote-bounce");
    el.setAttribute("tabindex", "0");
    el.setAttribute("role", "button");
    el.title = I18N ? I18N.t("settings_back") : "";
    const skip = ev => { ev && ev.preventDefault && ev.preventDefault(); ev && ev.stopPropagation && ev.stopPropagation(); el.hidden = true; };
    el.onclick = skip;
    el.onkeydown = ev => { if (ev.key === "Enter" || ev.key === " " || ev.key === "Escape") skip(ev); };
  }
}

/* ---------- Minecraft-style menu splash ---------- */
function splashDateTags(d) {
  d = d || new Date();
  const mon = d.getMonth() + 1, day = d.getDate();
  const tags = ["any"];
  if (mon === 12 && day >= 24 && day <= 26) tags.push("christmas");
  if ((mon === 12 && day >= 31) || (mon === 1 && day === 1)) tags.push("newyear");
  if (mon === 10 && day >= 28 && day <= 31) tags.push("halloween");
  if (mon === 6 && day >= 19 && day <= 26) tags.push("midsummer");
  if (mon === 4 && day === 1) tags.push("aprilfools");
  if (mon === 3 && day === 21) tags.push("tornisbday");
  if (mon === 5 && day === 10) tags.push("birdday");
  return tags;
}

const MenuSplash = {
  key: null,
  roll(opts) {
    const el = $("menuSplash"); if (!el) return "";
    const tags = splashDateTags(opts && opts.date);
    const meta = (window.FX_COPY && FX_COPY.SPLASH_META) || [];
    const last = (opts && opts.lastKey != null) ? opts.lastKey : fxPrefGet("lastSplashKey", "");
    const rand = (opts && opts.rand) || Math.random;
    const dated = meta.filter(m => m.tag !== "any" && tags.indexOf(m.tag) >= 0);
    const general = meta.filter(m => m.tag === "any");
    /* prefer a date-specific line when the calendar matches, still random and not last */
    let pool = dated.length && rand() < 0.85 ? dated : general;
    let pick = pool.filter(m => m.key !== last);
    if (!pick.length) pick = (dated.concat(general)).filter(m => m.key !== last);
    if (!pick.length) pick = pool.length ? pool : meta;
    if (!pick.length) { el.textContent = ""; el.hidden = true; return ""; }
    const e = pick[Math.floor(rand() * pick.length) % pick.length];
    this.key = e.key;
    if (!(opts && opts.dry)) fxPrefSet("lastSplashKey", e.key);
    this.sync();
    return e.key;
  },
  sync() {
    const el = $("menuSplash"); if (!el) return;
    const key = this.key || fxPrefGet("lastSplashKey", "");
    if (!key) { el.hidden = true; return; }
    this.key = key;
    el.textContent = I18N.t(key);
    el.hidden = false;
    el.setAttribute("aria-hidden", "true");
    let rm = false; try { rm = !!(typeof reducedMotion === "function" && reducedMotion()); } catch (e) {}
    el.classList.toggle("fx-splash-pulse", !rm);
    this._watch(); this.place(); try { requestAnimationFrame(() => this.place()); setTimeout(() => this.place(), 400); } catch (e) {}
  },
  /* Keep the splash in a free area below/beside the wordmark: never over the logo, never under the sound
     button or any other HUD/menu control, never off screen. Wraps and shrinks to fit; hides rather than covers.
     Presentation only. */
  place() {
    const el = $("menuSplash"), mark = $("wordmark");
    if (!el || !mark || el.hidden) return;
    try {
      const vw = window.innerWidth || document.documentElement.clientWidth;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const M = 6, PULSE = 1.08; // margin px; the pulse animation scales up to 1.07
      const vis = n => { if (!n || n === el || el.contains(n)) return null; const cs = getComputedStyle(n);
        if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0 || n.closest("[hidden]")) return null;
        const r = n.getBoundingClientRect(); return r.width >= 4 && r.height >= 4 && r.bottom > 0 && r.top < vh ? r : null; };
      /* obstacles: the logo, every visible button/chip/pill/banner on the menu and the global HUD buttons */
      const sel = "#wordmark, #menuOv button, #menuOv .chip, #menuOv .pill, #menuOv .iconbtn, #menuTestUnlock, #clockNotice, #evBanner, #menuTagline, #menuSubtitle, #menuOv .menuBottom, #muteBtn, #pauseBtn, .hud button";
      const obs = []; for (const n of document.querySelectorAll(sel)) { const r = vis(n); if (r) obs.push(r); }
      /* menu scenes: the perched hero (Tornis, 3D menu) is an obstacle too – the quote must never sit on his head */
      try { const R3 = window.R3D_SHOWCASE; if (window.DW_MENU_HERO_Y && R3 && R3.tree && R3.tree.visible) { const cx = vw * 0.47, cy = window.DW_MENU_HERO_Y * vh, hw = Math.max(44, vw * 0.13) + 8, up = vh * 0.1, dn = vh * 0.07;
        obs.push({ left: cx - hw, right: cx + hw, top: cy - up, bottom: cy + dn, width: hw * 2, height: up + dn }); } } catch (e) {}
      const mr = mark.getBoundingClientRect();
      const bottomBlock = vis(document.querySelector("#menuOv .menuBottom"));
      const floorY = bottomBlock ? bottomBlock.top - M : vh - M;
      /* lowest edge of the title block (logo + chips under it) = where the free area starts */
      let topY = mr.bottom + M;
      for (const id of ["menuTestUnlock", "menuTagline", "menuSubtitle", "clockNotice"]) { const r = vis($(id)); if (r && r.top < mr.bottom + 60) topY = Math.max(topY, r.bottom + M); }
      el.style.position = "absolute"; el.style.right = "auto"; el.style.transformOrigin = "center center";
      const hits = (r) => { const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, hw = (r.width * PULSE) / 2 + M, hh = (r.height * PULSE) / 2 + M;
        if (cx - hw < 2 || cx + hw > vw - 2 || cy - hh < 2 || cy + hh > floorY + M) return true;
        for (const o of obs) if (cx + hw > o.left && cx - hw < o.right && cy + hh > o.top && cy - hh < o.bottom) return true; return false; };
      /* wrap into 2–3 short lines first (bigger text), then wider/smaller; near the logo first, then anywhere in the free area */
      const tries = [], narrow = Math.floor(Math.min(250, vw * 0.7)), wide = Math.floor(Math.min(vw - 24, 340));
      for (const reach of [90, 1e4]) for (const fs of [17, 16, 15, 14, 13, 12, 11]) for (const mw of [narrow, wide]) for (const rot of [-6, -3]) tries.push({ reach, fs, mw, rot });
      let ok = false;
      el.style.whiteSpace = "normal"; el.style.width = "max-content";
      for (const t of tries) {
        el.style.setProperty("--splash-rot", t.rot + "deg");
        el.style.fontSize = t.fs + "px"; el.style.maxWidth = t.mw + "px";
        if (el.offsetHeight > t.fs * 1.15 * 3 + 4) continue; // at most three lines
        /* centred below the title block, sliding down; positioned in the offset parent's space */
        for (let y = topY; y < floorY - 10 && y <= topY + t.reach; y += 6) {
          const par = el.offsetParent || document.body, pr = par.getBoundingClientRect();
          const w = el.offsetWidth, h = el.offsetHeight; // unrotated box; rotation is about its centre
          el.style.left = Math.round(vw / 2 - w / 2 - pr.left) + "px";
          el.style.top = Math.round(y - pr.top + (h * 0.15)) + "px";
          if (!hits(el.getBoundingClientRect())) { ok = true; break; }
        }
        if (ok) break;
      }
      el.style.visibility = ok ? "" : "hidden"; // never cover anything: hide when nothing fits
      this._placed = ok;
    } catch (e) {}
  },
  /* re-place after layout changes (resize, rotation, late web fonts, menu fade-in) */
  _watch() {
    if (this._w) return; this._w = 1;
    const re = () => { try { const el = $("menuSplash"); if (el && !el.hidden) this.place(); } catch (e) {} };
    window.addEventListener("resize", re); window.addEventListener("orientationchange", re);
    try { document.fonts && document.fonts.ready.then(re); } catch (e) {}
  }
};
window.MenuSplash = MenuSplash;
window.Flavor = { describeCrash, crashQuoteFor, quoteBank, splashDateTags, noteCrashStreak, flavorTimeOfDay, MenuSplash, QUOTE_COUNTS };
/* ============================================================
   DIPWING — målgång och final (BANOR_granskning P1-2 / P1-3, Martin t277u)
   PRESENTATION ONLY. Reads S, never writes simulation state, never calls the game RNG, silent in Sim.
   - The finish gate is the obstacle whose passage makes score reach the target: among the unpassed obstacles
     (x order) it is number (target − score). It gets checkered caps, pennants, a soft light in the gap and a
     "MÅL" plate. The final stretch (last FINALE_N gates) lights lanterns on the remaining gate caps.
   - Crossing it: the existing clear sound plays (levelClear, unchanged) + a light burst at the gate.
     Entering the final stretch plays the existing short "levelUp" cue once.
   - Popup setting (FeedbackFX.mode): off = no texts (caps, lanterns and a soft burst only),
     minimal = MÅL plate + burst, full = also "Final!" / "Målgång!" texts and a short screen flash.
   - Reduced motion: no pulsing, no expanding rings, no flash — static glow only.
   - DW_FINALE.progress() feeds the in-level world evolution (src/r3d-env.js, 2D sky tint below).
   ============================================================ */
const FINALE_N = 6;
const Finale = {
  _key: null, _entered: false, _enterAt: 0, _clearAt: 0, _burst: null, _lastGate: null, _prevState: null,
  live() { return !S.simMode && !window.__DW_SIM; },
  applies() { return !!(S.cfg && S.cfg.target > 0) && !S.overdrive && S.runMode !== "endless" && S.runMode !== "scout"; },
  target() { return (S.cfg && S.cfg.target) | 0; },
  left() { return this.target() - (S.score | 0); },
  progress() { if (!this.applies()) return 0; const t = this.target(); return t > 0 ? Math.max(0, Math.min(1, (S.score | 0) / t)) : 0; },
  inFinal() { return this.applies() && (S.state === "playing" || S.state === "paused") && this.left() <= FINALE_N && this.left() > 0; },
  finishGate() {
    if (!this.applies()) return null;
    const left = this.left(); if (left < 1) return null;
    let list = []; for (const o of S.pipes || []) if (!o.passed && o.gap) list.push(o);
    if (list.length < left) return null;
    list.sort((a, b) => a.x - b.x); return list[left - 1];
  },
  rm() { try { return reducedMotion(); } catch (e) { return false; } },
  mode() { try { return FeedbackFX.mode(); } catch (e) { return "minimal"; } },
  now() { return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000; },
  /* per rendered frame (live only): level reset, final-stretch cue, clear burst */
  frame() {
    if (!this.live()) return;
    const key = (S.runMode || "") + "|" + (S.level | 0) + "|" + (S.evCourse || "") + "|" + (S.dailyInfo && S.dailyInfo.key || "") + "|" + this.target();
    if (key !== this._key || ((S.state === "ready" || S.state === "countdown" || S.state === "menu") && this._prevState !== S.state) || (S.state === "playing" && (S.score | 0) === 0 && this._entered)) {
      this._key = key; this._entered = false; this._burst = null; this._lastGate = null;
    }
    if (S.state === "playing") {
      const g = this.finishGate(); if (g) this._lastGate = { x: g.x, w: g.w || 78, gapY: g.gapY, gap: g.gap };
      if (!this._entered && this.inFinal()) {
        this._entered = true; this._enterAt = this.now();
        try { AudioFX.play("levelUp"); } catch (e) {}
      }
    }
    if (S.state === "clear" && this._prevState === "playing" && this.applies() && this._lastGate) {
      this._burst = Object.assign({ t0: this.now() }, this._lastGate);
    }
    this._prevState = S.state;
  },
  info() {
    const g = this.finishGate();
    return { applies: this.applies(), target: this.target(), score: S.score | 0, progress: +this.progress().toFixed(3), final: this.inFinal(),
      gate: g ? { x: Math.round(g.x), gapY: Math.round(g.gapY) } : null, burst: !!this._burst, mode: this.mode(), rm: this.rm() };
  },
  /* 2D renderer only: warm light creeping into the sky toward the finale (3D does this in r3d-env) */
  drawSkyTint(c, w) {
    if (!this.live()) return;
    const p = this.progress(); if (p < 0.05) return;
    const a = 0.13 * p * p, top = S.camY || 0, h = S.viewH || S.H;
    const g = c.createLinearGradient(0, top, 0, top + h * 0.75);
    g.addColorStop(0, "rgba(255,170,110,0)"); g.addColorStop(0.7, "rgba(255,170,110," + a.toFixed(3) + ")"); g.addColorStop(1, "rgba(255,200,140,0)");
    c.save(); c.fillStyle = g; c.fillRect(-60, top, w + 120, h); c.restore();
  },
  checker(c, x0, y0, wd, ht, sq) {
    c.fillStyle = "#FFFFFF"; c.fillRect(x0, y0, wd, ht);
    c.fillStyle = "#1A1433";
    const rows = Math.max(1, Math.round(ht / sq)), cols = Math.ceil(wd / sq), hh = ht / rows;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) if ((r + k) % 2 === 0) c.fillRect(x0 + k * sq, y0 + r * hh, Math.min(sq, x0 + wd - (x0 + k * sq)), hh);
    c.strokeStyle = "#1A1433"; c.lineWidth = 1.5; c.strokeRect(x0, y0, wd, ht);
  },
  pennant(c, x, y, dir, col, t) {
    const wv = this.rm() ? 0 : Math.sin(t * 6 + x * 0.05) * 2.5;
    c.strokeStyle = "#1A1433"; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 26 * dir); c.stroke();
    c.fillStyle = col; c.beginPath(); c.moveTo(x, y - 26 * dir); c.lineTo(x + 15, y - (21 + wv * 0.3) * dir + wv); c.lineTo(x, y - 15 * dir); c.closePath(); c.fill();
    c.lineWidth = 1.2; c.stroke();
  },
  /* drawn in world coordinates right after the obstacles (2D and the 3D overlay) */
  draw(c) {
    if (!this.live() || !this.applies()) { this.drawBurst(c); return; }
    const t = this.now(), rm = this.rm(), mode = this.mode();
    // final stretch: lanterns on the caps of the remaining gates (lit one by one as the finish nears)
    if (this.inFinal()) {
      const list = (S.pipes || []).filter(o => !o.passed && o.gap).sort((a, b) => a.x - b.x).slice(0, this.left());
      for (const o of list) {
        const w = o.w || 78, top = o.gapY - o.gap / 2, bot = o.gapY + o.gap / 2;
        const pulse = rm ? 1 : 0.8 + 0.2 * Math.sin(t * 5 + o.x * 0.02);
        for (const [lx, ly] of [[o.x + 8, top - 6], [o.x + w - 8, top - 6], [o.x + 8, bot + 6], [o.x + w - 8, bot + 6]]) {
          const rg = c.createRadialGradient(lx, ly, 0, lx, ly, 13);
          rg.addColorStop(0, "rgba(255,236,170," + (0.9 * pulse).toFixed(3) + ")"); rg.addColorStop(1, "rgba(255,190,90,0)");
          c.fillStyle = rg; c.beginPath(); c.arc(lx, ly, 13, 0, TAU); c.fill();
          c.fillStyle = "#FFF4C8"; c.beginPath(); c.arc(lx, ly, 2.6, 0, TAU); c.fill();
        }
      }
    }
    const g = this.finishGate();
    if (g && g.x < (S.W || 480) + 160) {
      const w = g.w || 78, top = g.gapY - g.gap / 2, bot = g.gapY + g.gap / 2, x0 = g.x - 6, wd = w + 12;
      // soft light curtain at the gap edges (never a line across the gap: it must not read as a barrier)
      const glow = rm ? 0.16 : 0.13 + 0.05 * Math.sin(t * 3);
      for (const [ex, dir] of [[g.x, 1], [g.x + w, -1]]) {
        const lg = c.createLinearGradient(ex, 0, ex + dir * 22, 0);
        lg.addColorStop(0, "rgba(255,226,140," + glow.toFixed(3) + ")"); lg.addColorStop(1, "rgba(255,226,140,0)");
        c.fillStyle = lg; c.fillRect(Math.min(ex, ex + dir * 22), top + 4, 22, bot - top - 8);
      }
      this.checker(c, x0, top - 14, wd, 10, 7);
      this.checker(c, x0, bot + 4, wd, 10, 7);
      this.pennant(c, x0 + 2, top - 14, -1, "#E8434B", t); this.pennant(c, x0 + wd - 2, top - 14, -1, "#FFD24A", t);
      this.pennant(c, x0 + 2, bot + 14, 1, "#FFD24A", t); this.pennant(c, x0 + wd - 2, bot + 14, 1, "#E8434B", t);
      if (mode !== "off") {
        let txt = "MÅL"; try { txt = I18N.t("finale_goal"); } catch (e) {}
        c.save(); c.font = "900 15px Nunito, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        const tw = c.measureText(txt).width + 18, py = top - 36, px = g.x + w / 2;
        c.fillStyle = "#1A1433"; this.round(c, px - tw / 2, py - 11, tw, 22, 9); c.fill();
        c.strokeStyle = "#FFD24A"; c.lineWidth = 2; c.stroke();
        c.fillStyle = "#FFE7A0"; c.fillText(txt, px, py + 0.5); c.restore();
      }
    }
    // "Final!" text (full popups only, ~1.2 s, behind/above the bird — never over the next gap)
    if (mode === "full" && this._entered && t - this._enterAt < 1.2 && S.state === "playing") {
      const k = (t - this._enterAt) / 1.2, a = rm ? (k < 0.85 ? 1 : (1 - k) / 0.15) : Math.min(1, (1 - k) * 2.2);
      let txt = "Final!"; try { txt = I18N.t("finale_final"); } catch (e) {}
      c.save(); c.globalAlpha = Math.max(0, a); c.font = "900 24px Nunito, system-ui, sans-serif"; c.textAlign = "center";
      const y = (S.camY || 0) + (S.viewH || S.H) * 0.2 - (rm ? 0 : k * 10);
      c.lineWidth = 5; c.strokeStyle = "#2B2118"; c.strokeText(txt, (S.W || 480) / 2, y); c.fillStyle = "#FFE27A"; c.fillText(txt, (S.W || 480) / 2, y); c.restore();
    }
    this.drawBurst(c);
  },
  round(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); },
  drawBurst(c) {
    const B = this._burst; if (!B || !this.live()) return;
    const t = this.now() - B.t0, rm = this.rm(), mode = this.mode(), D = rm ? 1.4 : 1.0;
    if (t > D) { this._burst = null; return; }
    const cx = B.x + B.w / 2, cy = B.gapY, k = t / D;
    c.save();
    if (rm) { // static warm glow that fades — no motion
      const rg = c.createRadialGradient(cx, cy, 0, cx, cy, 90);
      rg.addColorStop(0, "rgba(255,236,170," + (0.55 * (1 - k)).toFixed(3) + ")"); rg.addColorStop(1, "rgba(255,200,120,0)");
      c.fillStyle = rg; c.beginPath(); c.arc(cx, cy, 90, 0, TAU); c.fill();
    } else {
      const R = 20 + 150 * Math.sqrt(k), a = (1 - k);
      c.strokeStyle = "rgba(255,226,140," + (0.85 * a).toFixed(3) + ")"; c.lineWidth = 6 * a + 1; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
      c.strokeStyle = "rgba(255,255,255," + (0.6 * a).toFixed(3) + ")"; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R * 0.7, 0, TAU); c.stroke();
      for (let i = 0; i < 12; i++) { const ang = i / 12 * TAU + 0.2, r0 = R * 0.35, r1 = R * (0.9 + 0.1 * (i % 2));
        c.strokeStyle = i % 2 ? "rgba(255,210,74," + (0.9 * a).toFixed(3) + ")" : "rgba(232,67,75," + (0.75 * a).toFixed(3) + ")"; c.lineWidth = 3;
        c.beginPath(); c.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0); c.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1); c.stroke(); }
      if (mode === "full" && t < 0.22) { c.fillStyle = "rgba(255,248,225," + (0.28 * (1 - t / 0.22)).toFixed(3) + ")"; c.fillRect(-80, (S.camY || 0) - 20, (S.W || 480) + 160, (S.viewH || S.H) + 40); }
    }
    if (mode === "full") {
      let txt = "Målgång!"; try { txt = I18N.t("finale_clear"); } catch (e) {}
      c.globalAlpha = Math.max(0, Math.min(1, (1 - k) * 2)); c.font = "900 26px Nunito, system-ui, sans-serif"; c.textAlign = "center";
      const y = cy - B.gap / 2 - 30 - (rm ? 0 : k * 14);
      c.lineWidth = 5; c.strokeStyle = "#2B2118"; c.strokeText(txt, cx, y); c.fillStyle = "#FFE27A"; c.fillText(txt, cx, y);
    }
    c.restore();
  }
};
window.DW_FINALE = { progress: () => Finale.progress(), inFinal: () => Finale.inFinal(), info: () => Finale.info(), N: FINALE_N };
/* ============================================================
   EVENTSAMLING (Martin t367u/t368u): varje event har en tematisk sak att samla i banorna som fyller en belöningsstege.
   Data + ren logik: src/event-collect.js (DW_COLLECT). 3D-modeller, pickup-effekt och vingspår: src/r3d-collect.js. Här: spawn, pickup, HUD, stege-UI, Ateljé-sektion.
   - Av om inte ?collect=1 (eller ?samlad=1). Utan flaggan ändras ingenting (alla hookar returnerar direkt).
   - Spawn: seedad och deterministisk (samma bana ⇒ samma luckor), 2–5 per bana, mjukt dagstak. Föremålet ligger mitt i den fria luckan mellan två hinder
     (samma säkerhetsgeometri som placerade Coins), aldrig i ett hinder, och kräver ingen extra risk. Inget i fysik, fart, hitboxar eller banlayout ändras.
   - Pickup påverkar aldrig om man klarar banan. Framsteget sparas direkt (nyckel pfb_evcollect_v1); belöningar hämtas i stegen (idempotent).
   ============================================================ */
const EventCollect = (() => {
  const D = window.DW_COLLECT;
  if (!D) return null;
  const ON = (() => { try { return D.flagOn(); } catch (e) { return false; } })(), on = () => ON;
  const lang = () => { try { return I18N.lang === "en" ? "en" : "sv"; } catch (e) { return "sv"; } };
  const RADIUS = 13, BR = 11;
  let doc = null, run = null, fxQ = [], _style = null, _styleKey = "";
  const today = () => D.dayStr(new Date());
  const getDoc = () => doc || (doc = D.load());
  const persist = () => { try { if (typeof tuSandboxRun === "function" && tuSandboxRun()) return; D.save(getDoc()); } catch (e) {} };
  /* ---------- texts (sv/en; own table so the i18n parity gate is untouched) ---------- */
  const EVN = { jul: ["Jul", "Christmas"], var: ["Vår", "Spring"], midsommar: ["Midsommar", "Midsummer"], halloween: ["Halloween", "Halloween"], storm: ["Storm", "Storm"], mirror: ["Spegel", "Mirror"], dark: ["Mörker", "Darkness"] };
  const TX = {
    sv: { ladder: "Belöningsstege", left: "{n} dagar kvar", left1: "1 dag kvar", mode: "Samlas i dagens eventbana", notNow: "Inte igång nu", collected: "{n} samlade", next: "Nästa belöning vid {n}", done: "Stegen är klar!", claim: "Hämta", claimed: "Hämtad", back: "Tillbaka", close: "Stäng",
      ready: "Ny belöning klar!", atel: "Eventsaker", atelSub: "Det du hämtat i eventstegarna", equip: "Utrusta", unequip: "Ta av", equipped: "Utrustad", open: "Eventstege", none: "Inget hämtat än – samla i banorna.", tier: "Nivå {n}", bannerReady: "Hämta belöning!", plusOne: "+1", cap: "Dagens samlingstak är nått – fler räknas långsammare",
      t_scarf: "Scarf", t_costume: "Dräkt", t_trail: "Vingspår", t_effect: "Effekt vid pickup", t_frame: "Ram", t_badge: "Märke", coins: "+{n} C", tabs: "Event", earn: "Tjänas i eventet", locked: "Låst", lockedSub: "Låsta saker tjänas i sitt event. De kan inte köpas." },
    en: { ladder: "Reward ladder", left: "{n} days left", left1: "1 day left", mode: "Collected in today's event run", notNow: "Not running now", collected: "{n} collected", next: "Next reward at {n}", done: "Ladder complete!", claim: "Claim", claimed: "Claimed", back: "Back", close: "Close",
      ready: "New reward ready!", atel: "Event items", atelSub: "What you claimed from the event ladders", equip: "Equip", unequip: "Take off", equipped: "Equipped", open: "Event ladder", none: "Nothing claimed yet – collect in the levels.", tier: "Tier {n}", bannerReady: "Claim a reward!", plusOne: "+1", cap: "Daily collecting cap reached – more count slower",
      t_scarf: "Scarf", t_costume: "Outfit", t_trail: "Wing trail", t_effect: "Pickup effect", t_frame: "Frame", t_badge: "Badge", coins: "+{n} C", tabs: "Events", earn: "Earned in the event", locked: "Locked", lockedSub: "Locked items are earned in their event. They cannot be bought." }
  };
  const tx = (k, v) => { let s = (TX[lang()][k] != null ? TX[lang()][k] : TX.sv[k]) || k; if (v) for (const a in v) s = s.replace("{" + a + "}", v[a]); return s; };
  const evName = id => (EVN[id] || [id, id])[lang() === "en" ? 1 : 0];
  const kindName = (ev, plural) => { const k = D.KINDS[ev.kind]; return (lang() === "en" ? k.en : k.sv)[plural ? 1 : 0]; };
  const itemName = d => (lang() === "en" ? d.en : d.sv);

  /* ---------- active event for the current run ---------- */
  function curEvent() { try { return D.forRun(typeof S !== "undefined" ? S.modesRun : null); } catch (e) { return null; } }
  function keyFor(ev) { return D.cycleKey(ev, new Date()); }

  /* ---------- run state ---------- */
  function reset() {
    run = null; fxQ = [];
    if (!on() || S.simMode) { setChip(); return; }
    if (S.runMode === "endless" || S.runMode === "scout") { setChip(); return; }
    const ev = curEvent(); if (!ev) { setChip(); return; }
    const target = Math.max(8, (S.cfg && S.cfg.target) || (S.dailyInfo && S.dailyInfo.target) || 20);
    const d = getDoc(), dc = D.dayCount(d, today());
    run = { ev, key: keyFor(ev), plan: D.plan(S.runSeed >>> 0, ev.id, target, dc, D.config.softDailyCap), cursor: 0, pending: 0, list: [], last: [], placed: 0, picked: 0, idx: 0, ready: D.view(d, ev, keyFor(ev)).ready.length };
    setChip();
  }
  function lanesOk(o) { return o && o.gapY != null && o.gap > 0 && !o.ang && o.gapY2 == null && o.fam !== "weave"; }
  function geometry(left, right) {
    const gapL = left.x + left.w, gapR = right.x, w = gapR - gapL;
    if (w < RADIUS * 2 + 36) return null;
    const top = Math.max(left.gapY - left.gap / 2, right.gapY - right.gap / 2) + RADIUS + 10, bottom = Math.min(left.gapY + left.gap / 2, right.gapY + right.gap / 2) - RADIUS - 10;
    return bottom - top >= 8 ? { gapL, gapR, w, top, bottom } : null;
  }
  function onSpawn(group) {
    if (!run || S.simMode || !group || !group.length) return;
    const n = S.spawnCount | 0, prev = run.last; run.last = group.slice();
    while (run.cursor < run.plan.length && run.plan[run.cursor] <= n) { run.pending++; run.cursor++; }
    if (run.pending <= 0 || !prev.length) return;
    const left = prev[prev.length - 1], right = group[0];
    if (!lanesOk(left) || !lanesOk(right)) return;
    if (window.PlacedCoins && PlacedCoins.list.some(c => c.left === left || c.right === right || c.left === right)) return; // never share a gap with a Coin: wait for a free one
    if (run.list.some(c => c.left === left)) return;
    const g = geometry(left, right); if (!g) return;
    const idx = run.idx++, room = g.bottom - g.top, off = D.offsetOf(S.runSeed >>> 0, run.ev.id, idx, room);
    run.list.push({ id: run.key + ":" + n, n, x: g.gapL + g.w * 0.5, fx: 0.5, y: (left.gapY + right.gapY) / 2 + off, off, left, right, kind: run.ev.kind, event: run.ev.id, age: 0, ph: (D.mix(S.runSeed >>> 0, 900 + idx) % 628) / 100, r: RADIUS });
    run.pending--; run.placed++;
  }
  function update() {
    if (!run || S.simMode || S.state !== "playing" || !run.list.length) return;
    const bx = S.bird.x, by = S.bird.y;
    for (const c of run.list) {
      if (c.done) continue;
      const lx = c.left.x + c.left.w, rx = c.right.x; c.x = lx + (rx - lx) * 0.5;
      const top = Math.max(c.left.gapY - c.left.gap / 2, c.right.gapY - c.right.gap / 2) + RADIUS + 10, bottom = Math.min(c.left.gapY + c.left.gap / 2, c.right.gapY + c.right.gap / 2) - RADIUS - 10;
      c.y = Math.max(top, Math.min(bottom, (c.left.gapY + c.right.gapY) / 2 + c.off)); c.age += 1 / 60;
      const dx = bx - c.x, dy = by - c.y;
      if (dx * dx + dy * dy <= (BR + c.r) * (BR + c.r)) { c.done = true; pickup(c); }
      else if (c.x < bx - 60) c.done = true;
    }
    run.list = run.list.filter(c => !c.done);
  }
  function pickup(c) {
    const d = getDoc(), r = D.addPickup(d, run.key, today(), D.config.softDailyCap); run.picked++;
    persist();
    fxQ.push({ x: c.x, y: c.y, kind: c.kind, event: c.event, rare: false });
    try { pickupSound(c.kind); } catch (e) {}
    try { const k = kindName(run.ev, false); S.popups.push({ x: c.x, y: c.y - 24, t: 0, txt: r.gain ? "+1 " + D.KINDS[c.kind].ico : D.KINDS[c.kind].ico, feather: false }); } catch (e) {}
    const v = D.view(d, run.ev, run.key); if (v.ready.length > run.ready) { run.ready = v.ready.length; try { S.popups.push({ x: S.bird.x + 20, y: S.bird.y - 54, t: 0, txt: tx("ready"), feather: false }); AudioFX.tone(1568, 0.1, "triangle", 0.1, null, 0.12); AudioFX.tone(2093, 0.16, "sine", 0.09, null, 0.2); } catch (e) {} }
    setChip(true); try { if (window.Econ && Econ.mission) { /* collectibles are not Coins: no mission credit */ } } catch (e) {}
  }
  /* distinct, short, soft sounds per kind through the game's own sfx bus (master volume / mute / pause apply) */
  const SND = { present: [[1319, .07, "triangle", .1, 0], [1568, .07, "triangle", .09, .07], [2093, .12, "sine", .08, .14]], flower: [[880, .09, "sine", .1, 0], [1175, .12, "sine", .08, .08]], strawberry: [[1047, .06, "triangle", .11, 0], [1568, .08, "sine", .08, .05]],
    pumpkin: [[392, .1, "triangle", .12, 0], [784, .12, "sine", .09, .09], [1175, .1, "sine", .06, .17]], crystal: [[1760, .05, "sawtooth", .05, 0, 2637], [2349, .14, "sine", .08, .04], [3136, .1, "sine", .05, .1]], shard: [[2349, .05, "sine", .08, 0], [3136, .14, "sine", .07, .05]], firefly: [[1397, .08, "sine", .08, 0], [1760, .18, "sine", .07, .08]] };
  function pickupSound(kind) { for (const [f, dur, type, vol, delay, slide] of (SND[kind] || SND.present)) AudioFX.tone(f, dur, type, vol, slide || null, delay); }
  function draw2d(ctx) { // 2D fallback only (the 3D renderer draws the real models)
    if (!run || !on() || (window.R3D && R3D.active) || S.simMode || S.state !== "playing") return;
    const now = performance.now() / 1000, K = D.KINDS[run.ev.kind];
    for (const c of run.list) { ctx.save(); ctx.translate(c.x, c.y + Math.sin(now * 2.2 + c.ph) * 1.8); const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 26); g.addColorStop(0, K.glow + "99"); g.addColorStop(1, K.glow + "00"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 6.3); ctx.fill();
      ctx.font = "22px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(K.ico, 0, 1); ctx.restore(); }
  }
  function visuals() { if (!run || !on() || S.simMode || (S.state !== "playing" && S.state !== "clear")) return []; return run.list.map(c => ({ x: c.x, y: c.y, ph: c.ph, age: c.age, kind: c.kind, r: c.r, event: c.event })); }
  function takeFx() { if (!fxQ.length) return fxQ; const o = fxQ; fxQ = []; return o; }
  /* equipped event cosmetics (trail/effect) -> particle styles for r3d-collect.js and the Kryp eat burst */
  function style() {
    if (!on()) return null;
    let eq = null; try { eq = Econ.cosEquipped(); } catch (e) { return null; }
    const key = (eq && eq.trail) + "|" + (eq && eq.effect); if (key === _styleKey) return _style;
    _styleKey = key; const tr = eq && eq.trail && D.defFor("trail", eq.trail), ef = eq && eq.effect && D.defFor("effect", eq.effect);
    _style = tr || ef ? { trail: tr ? { col: tr.col, dots: tr.dots, shape: tr.shape } : null, effect: ef ? { puff: ef.puff, feather: ef.feather, shape: ef.shape } : null } : null; return _style;
  }
  /* ---------- HUD chip: event counter ---------- */
  let chip = null;
  function ensureChip() {
    if (chip && chip.isConnected) return chip; const h = document.getElementById("hud"); if (!h) return null;
    if (!document.getElementById("evcCss")) { const st = document.createElement("style"); st.id = "evcCss"; st.textContent = CSS; document.head.appendChild(st); }
    chip = document.createElement("div"); chip.id = "evcChip"; chip.hidden = true; chip.setAttribute("aria-live", "polite"); chip.innerHTML = '<span class="evc-ci" aria-hidden="true"></span><b>0</b><i></i>'; h.appendChild(chip); return chip;
  }
  function setChip(bump) {
    const c = ensureChip(); if (!c) return;
    if (!run) { c.hidden = true; return; }
    const d = getDoc(), v = D.view(d, run.ev, run.key); c.hidden = false;
    c.style.setProperty("--evc-a", D.LOOK[run.ev.id].accent); c.querySelector(".evc-ci").textContent = D.KINDS[run.ev.kind].ico;
    c.querySelector("b").textContent = String(v.n); c.querySelector("i").textContent = v.next ? "/" + v.next.need : " ✓";
    c.setAttribute("aria-label", tx("collected", { n: v.n }) + " " + kindName(run.ev, true));
    c.classList.toggle("ready", v.ready.length > 0);
    if (bump) { c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
  }
  /* ---------- reward adapters ---------- */
  const AD = {
    earnCoins(n, tx_, kind) { const r = SaveV2.earnCoins(n, tx_, kind); try { if (r && r.ok && Econ.refreshFeatherUI) Econ.refreshFeatherUI(); } catch (e) {} return r; },
    own(slot, id) { SaveV2.ownCosmetic(slot, id); return SaveV2.isCosOwned(slot, id); },
    grantProfile(slot, id) { return grantProfile(slot, id); }
  };
  function grantProfile(slot, id) { // frames/badges live in the profile doc (QP); without the QP flag the grant is replayed by syncProfile()
    try { if (!window.QP || !QP.enabled) return true; const d = QP.load(), k = slot === "frame" ? "frames" : "emblems"; if (!d.unlocked[k].includes(id)) { d.unlocked[k].push(id); d.seen[k + ":" + id] = 0; QP.save(); } return true; } catch (e) { return true; }
  }
  function syncProfile() { try { for (const id of getDoc().owned) { const d = D.itemDef(id); if (d && (d.type === "frame" || d.type === "badge")) grantProfile(d.type, id); } } catch (e) {} }
  function claim(evId, tier) {
    const ev = D.eventById(evId); if (!ev) return { ok: false, reason: "event" };
    const key = viewKey(ev), r = D.claim(getDoc(), ev, key, tier, AD);
    if (r.ok) { persist(); try { AudioFX.click(); AudioFX.tone(1319, 0.08, "triangle", 0.1); AudioFX.tone(1760, 0.12, "sine", 0.09, null, 0.08); } catch (e) {} setChip(); refreshBanner(); }
    return r;
  }
  const viewKey = ev => D.cycleKey(ev, new Date());

  /* ---------- UI: reward ladder ---------- */
  const CSS = `
#evcChip{position:absolute;top:calc(166px + env(safe-area-inset-top));left:12px;display:flex;align-items:center;gap:4px;font-size:14px;font-weight:900;color:#fff;padding:6px 12px 6px 9px;border-radius:999px;border:2px solid var(--evc-a,#FFD84A);background:linear-gradient(145deg,rgba(26,20,51,.92),rgba(44,36,96,.88));box-shadow:0 3px 0 rgba(26,20,51,.75),0 0 0 2px rgba(255,255,255,.08);text-shadow:0 1px 0 rgba(0,0,0,.45);transform-origin:left center;transition:transform .18s cubic-bezier(.2,1.6,.4,1),box-shadow .25s;}
#evcChip[hidden]{display:none !important;}
#evcChip .evc-ci{font-size:16px;line-height:1;filter:drop-shadow(0 0 4px var(--evc-a,#FFD84A));}
#evcChip b{font-size:15px;color:var(--evc-a,#FFD84A);}
#evcChip i{font-style:normal;font-size:11px;font-weight:800;opacity:.85;}
#evcChip.ready::after{content:"";width:9px;height:9px;border-radius:50%;background:#ff4d3d;box-shadow:0 0 0 2px #10183a;margin-left:2px;}
#evcChip.bump{transform:scale(1.22);box-shadow:0 3px 0 rgba(26,20,51,.75),0 0 16px 4px var(--evc-a,#FFD84A);}
body.reduced-motion #evcChip{transition:none;} body.reduced-motion #evcChip.bump{transform:none;}
#evcBanner{display:flex;align-items:center;gap:10px;width:100%;min-height:46px;margin:0 0 8px;padding:6px 12px;border-radius:16px;border:2px solid #1A1433;background:linear-gradient(100deg,var(--evc-a,#E8434B),var(--evc-b,#14324A));color:#fff;font-family:inherit;font-weight:800;font-size:14px;line-height:1.15;cursor:pointer;box-shadow:0 3px 0 rgba(26,20,51,.55);text-align:left;pointer-events:auto;position:relative;overflow:hidden;}
#evcBanner[hidden]{display:none !important;}
@media (max-height:640px){#evcBanner{min-height:32px;margin:0 0 4px;padding:2px 10px;gap:8px;border-radius:14px;}#evcBanner .evc-bt{display:flex;align-items:baseline;gap:6px;white-space:nowrap;overflow:hidden;}#evcBanner .evc-bs{overflow:hidden;text-overflow:ellipsis;font-size:11px;}#evcBanner .evc-bar{display:none;}#evcBanner .evc-bi{font-size:18px;}}
#evcBanner .evc-bi{font-size:22px;filter:drop-shadow(0 2px 0 rgba(0,0,0,.35));}
#evcBanner .evc-bt{flex:1;min-width:0;}#evcBanner .evc-bs{display:block;font-weight:700;font-size:11.5px;opacity:.92;}
#evcBanner .evc-bar{display:block;height:5px;border-radius:99px;background:rgba(255,255,255,.28);margin-top:4px;overflow:hidden;}#evcBanner .evc-bar>i{display:block;height:100%;background:#fff;border-radius:99px;}
#evcBanner.ready::after{content:"";position:absolute;top:7px;right:9px;width:11px;height:11px;border-radius:50%;background:#ff4d3d;box-shadow:0 0 0 2px #fff;}
#evcOv{position:fixed;inset:0;z-index:86;display:flex;flex-direction:column;justify-content:flex-end;background:linear-gradient(180deg,rgba(8,12,36,.3) 0%,rgba(8,12,36,.6) 26%,rgba(10,14,40,.82) 100%);padding:env(safe-area-inset-top,0px) 12px calc(12px + env(safe-area-inset-bottom,0px));box-sizing:border-box;pointer-events:auto;touch-action:manipulation;}
/* .overlay is pointer-events:none: the sheet, its buttons and the backdrop re-enable it (same fix as the Ateljé) */
#evcOv .evc-panel,#evcOv button{pointer-events:auto;}
#evcOv[hidden]{display:none !important;}
#evcOv .evc-panel{position:relative;max-height:min(86vh,760px);display:flex;flex-direction:column;border-radius:24px;background:linear-gradient(165deg,rgba(28,38,92,.95),rgba(12,16,48,.98));border:2px solid var(--evc-a,#e8c36a);box-shadow:0 8px 0 rgba(8,10,30,.85),0 18px 36px rgba(5,8,28,.5),inset 0 1px 0 rgba(255,236,170,.4),0 0 24px -6px var(--evc-a,#e8c36a);color:#fff6e8;overflow:hidden;font-family:Nunito,system-ui,sans-serif;}
#evcOv .evc-panel{width:100%;max-width:440px;min-width:0;box-sizing:border-box;}
#evcOv .evc-tabs,#evcOv .evc-list,#evcOv .evc-prog,#evcOv .evc-head{min-width:0;max-width:100%;box-sizing:border-box;}
#evcOv .evc-head{display:flex;align-items:center;gap:10px;padding:12px 12px 6px;flex-shrink:0;}
#evcOv .evc-hi{flex:0 0 52px;height:52px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:30px;background:radial-gradient(circle at 50% 38%,rgba(255,255,255,.22),rgba(255,255,255,.04));box-shadow:inset 0 0 0 2px var(--evc-a,#e8c36a);}
#evcOv .evc-titles{flex:1;min-width:0;}
#evcOv .evc-titles h1{margin:0;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:25px;line-height:1.02;color:#fff6e8;}
#evcOv .evc-titles p{margin:4px 0 0;font-size:12px;line-height:1.3;color:#d9c9a0;}
#evcOv .evc-x{flex-shrink:0;width:44px;height:44px;border-radius:16px;border:2px solid #e8c36a;background:linear-gradient(180deg,rgba(50,60,120,.9),rgba(18,22,60,.95));color:#fff6e8;font-size:22px;cursor:pointer;box-shadow:0 3px 0 rgba(8,10,30,.85),inset 0 1px 0 rgba(255,236,170,.35);}
#evcOv .evc-x:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(8,10,30,.85);}
#evcOv .evc-prog{margin:0 12px 6px;padding:8px 12px 10px;border-radius:16px;background:rgba(255,255,255,.07);box-shadow:inset 0 0 0 1.5px rgba(232,195,106,.28);flex-shrink:0;}
#evcOv .evc-pn{display:flex;align-items:baseline;gap:8px;font-family:"Baloo 2",Nunito,system-ui,sans-serif;}
#evcOv .evc-pn b{font-size:34px;line-height:1;font-weight:800;color:var(--evc-a,#FFD84A);text-shadow:0 2px 0 rgba(0,0,0,.4);}
#evcOv .evc-pn span{font-size:13px;color:#d9c9a0;font-family:Nunito,system-ui,sans-serif;font-weight:700;}
#evcOv .evc-bar{height:12px;border-radius:99px;background:rgba(0,0,0,.4);box-shadow:inset 0 2px 3px rgba(0,0,0,.5);margin-top:6px;overflow:hidden;border:1px solid rgba(255,255,255,.35);}
#evcOv .evc-bar>i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--evc-a,#FFD84A),#fff);box-shadow:0 0 10px var(--evc-a,#FFD84A);transition:width .5s ease;}
#evcOv .evc-pm{margin-top:5px;font-size:12px;color:#d9c9a0;}
#evcOv .evc-tabs{display:flex;gap:6px;padding:2px 12px 6px;overflow-x:auto;flex-shrink:0;-webkit-overflow-scrolling:touch;}
#evcOv .evc-tab{flex:0 0 auto;min-height:44px;padding:0 12px;border-radius:14px;border:2px solid rgba(232,195,106,.4);background:rgba(255,255,255,.06);color:#fff6e8;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:14px;cursor:pointer;white-space:nowrap;}
#evcOv .evc-tab[aria-selected="true"]{border-color:var(--evc-a,#e8c36a);background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.06));box-shadow:0 0 12px -2px var(--evc-a,#e8c36a);}
#evcOv .evc-tab .dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#ff4d3d;margin-left:5px;vertical-align:middle;}
#evcOv .evc-list{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 12px 10px;display:flex;flex-direction:column;gap:8px;min-height:120px;}
#evcOv .evc-tier{display:grid;grid-template-columns:44px 1fr auto;gap:10px;align-items:center;padding:8px 10px;border-radius:18px;border:2px solid rgba(232,195,106,.4);background:linear-gradient(165deg,rgba(36,48,110,.8),rgba(16,20,56,.9));min-height:64px;box-shadow:inset 0 1px 0 rgba(255,236,170,.15);}
#evcOv .evc-tier[data-state="locked"]{opacity:.8;border-style:dashed;border-color:rgba(232,195,106,.3);}
#evcOv .evc-tier[data-state="ready"]{border-color:var(--evc-a,#e8c36a);box-shadow:0 0 0 1px var(--evc-a,#e8c36a),0 0 16px rgba(255,196,80,.35),inset 0 1px 0 rgba(255,236,170,.35);}
#evcOv .evc-tier[data-state="claimed"]{background:linear-gradient(165deg,rgba(30,70,70,.7),rgba(14,34,40,.9));border-color:rgba(141,242,220,.5);}
#evcOv .evc-tn{width:44px;height:44px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:17px;line-height:1;color:#1A1433;background:radial-gradient(circle at 40% 30%,#fff3b0,#e0a42a);box-shadow:0 2px 0 #1A1433;}
#evcOv .evc-tier[data-state="locked"] .evc-tn{background:radial-gradient(circle at 40% 30%,#8a90b8,#4a5070);color:#e6e8f6;}
#evcOv .evc-tn small{font-size:9px;font-weight:800;opacity:.8;letter-spacing:.02em;}
#evcOv .evc-rw{min-width:0;display:flex;flex-direction:column;gap:3px;}
#evcOv .evc-need{font-size:11px;color:#d9c9a0;font-weight:800;letter-spacing:.02em;}
#evcOv .evc-r{display:flex;align-items:center;gap:8px;min-width:0;}
#evcOv .evc-ri{flex:0 0 34px;width:34px;height:34px;border-radius:11px;background:radial-gradient(circle at 50% 38%,#2a3a7a,#141a40);box-shadow:inset 0 0 0 1.5px rgba(232,195,106,.35);display:flex;align-items:center;justify-content:center;}
#evcOv .evc-ri svg{width:28px;height:28px;}
#evcOv .evc-rn{font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:15px;line-height:1.05;min-width:0;}
#evcOv .evc-rn small{display:block;font-family:Nunito,system-ui,sans-serif;font-size:10.5px;font-weight:700;color:#d9c9a0;text-transform:uppercase;letter-spacing:.04em;}
#evcOv .evc-btn{min-height:44px;min-width:78px;padding:0 14px;border-radius:14px;border:2px solid #1A1433;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:15px;cursor:pointer;color:#1A1433;background:linear-gradient(180deg,#ffe58a,#e0a42a);box-shadow:0 3px 0 #1A1433;}
#evcOv .evc-btn:active{transform:translateY(2px);box-shadow:0 1px 0 #1A1433;}
#evcOv .evc-st{font-size:12px;font-weight:800;color:#8df2dc;min-width:56px;text-align:center;}
#evcOv .evc-tier[data-state="locked"] .evc-st{color:#9aa0c8;}
#evcOv .evc-foot{flex-shrink:0;display:flex;justify-content:center;padding:4px 12px 12px;}
#evcOv .evc-back{min-width:160px;min-height:48px;padding:0 18px;border-radius:16px;border:2px solid #e8c36a;background:linear-gradient(180deg,rgba(50,60,120,.9),rgba(18,22,60,.95));color:#fff6e8;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:16px;cursor:pointer;box-shadow:0 3px 0 rgba(8,10,30,.85);}
@media (max-height:620px){#evcOv .evc-panel{max-height:92vh;}#evcOv .evc-titles h1{font-size:20px;}#evcOv .evc-hi{flex-basis:42px;height:42px;font-size:24px;}#evcOv .evc-pn b{font-size:28px;}}
@media (prefers-reduced-motion:reduce){#evcOv .evc-bar>i{transition:none;}}
.evc-sec{margin:6px 2px 0;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:17px;color:#fff6e8;display:flex;align-items:center;justify-content:space-between;gap:8px;}
.evc-sec small{display:block;font-family:Nunito,system-ui,sans-serif;font-size:11px;font-weight:700;color:#d9c9a0;}
.evc-sec button{min-height:44px;padding:0 12px;border-radius:14px;border:2px solid #e8c36a;background:transparent;color:#fff6e8;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:14px;cursor:pointer;pointer-events:auto;}
.evc-empty{font-size:12px;color:#d9c9a0;padding:2px 4px 8px;}
.evc-locked .dwa-art{position:relative;opacity:.55;filter:grayscale(.6);}.evc-locked .dwa-name{opacity:.75;}
.evc-lock{position:absolute;right:-4px;bottom:-4px;font-size:14px;filter:none;}
.evc-locktxt{display:inline-flex;align-items:center;min-height:44px;padding:0 10px;font-weight:800;font-size:13px;color:#d9c9a0;white-space:nowrap;}
.evc-closet-locked .bird-art{opacity:.55;filter:grayscale(.6);display:flex;align-items:center;justify-content:center;}.evc-closet-locked .bird-art svg{width:64px;height:64px;}
`;
  function svgIcon(type, col, col2) {
    const c = col || "#FFD84A", c2 = col2 || "#fff";
    const S_ = '<svg viewBox="0 0 32 32" aria-hidden="true">';
    if (type === "scarf") return S_ + '<path d="M6 12c4-4 16-4 20 0l-1 6c-6 3-12 3-18 0z" fill="' + c + '" stroke="#1A1433" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 18l-1 9 5-2 1-7z" fill="' + c2 + '" stroke="#1A1433" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    if (type === "costume") return S_ + '<path d="M7 24c0-9 4-17 9-17s9 8 9 17z" fill="' + c + '" stroke="#1A1433" stroke-width="1.6" stroke-linejoin="round"/><rect x="5" y="23" width="22" height="5" rx="2.5" fill="#fff" stroke="#1A1433" stroke-width="1.4"/><circle cx="17" cy="6" r="3" fill="#fff" stroke="#1A1433" stroke-width="1.2"/></svg>';
    if (type === "trail") return S_ + '<path d="M3 22c6-1 9-9 14-9s6 4 12 3" fill="none" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/><circle cx="21" cy="12" r="2.2" fill="' + c2 + '"/><circle cx="11" cy="19" r="1.8" fill="' + c2 + '"/><circle cx="26" cy="20" r="1.5" fill="' + c2 + '"/></svg>';
    if (type === "effect") return S_ + '<g stroke="' + c + '" stroke-width="3" stroke-linecap="round"><path d="M16 3v7M16 22v7M3 16h7M22 16h7M7 7l5 5M20 20l5 5M25 7l-5 5M12 20l-5 5"/></g><circle cx="16" cy="16" r="3.4" fill="' + c2 + '"/></svg>';
    if (type === "frame") return S_ + '<rect x="4" y="4" width="24" height="24" rx="7" fill="none" stroke="' + c + '" stroke-width="4"/><rect x="9" y="9" width="14" height="14" rx="4" fill="rgba(255,255,255,.12)"/></svg>';
    if (type === "badge") return S_ + '<path d="M11 3h10l-2 9h-6z" fill="' + c2 + '" stroke="#1A1433" stroke-width="1.3"/><circle cx="16" cy="20" r="8" fill="' + c + '" stroke="#1A1433" stroke-width="1.6"/><path d="M16 15l1.6 3.2 3.4.5-2.5 2.4.6 3.4-3.1-1.7-3.1 1.7.6-3.4-2.5-2.4 3.4-.5z" fill="#fff"/></svg>';
    return S_ + '<circle cx="16" cy="16" r="11" fill="#FFD84A" stroke="#1A1433" stroke-width="1.8"/><text x="16" y="21" text-anchor="middle" font-size="13" font-weight="800" fill="#7A4E0A" font-family="system-ui">C</text></svg>';
  }
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  function rewardHtml(r) {
    if (r.t === "coins") return '<div class="evc-r"><span class="evc-ri">' + svgIcon("coin") + '</span><span class="evc-rn">' + esc(tx("coins", { n: r.n })) + "</span></div>";
    const d = D.itemDef(r.id); if (!d) return "";
    return '<div class="evc-r" data-item="' + d.id + '"><span class="evc-ri">' + svgIcon(d.type, D.LOOK[d.event].accent, d.col2 || (d.dots) || "#fff") + '</span><span class="evc-rn">' + esc(itemName(d)) + "<small>" + esc(tx("t_" + d.type)) + "</small></span></div>";
  }
  let ov = null, sel = null;
  function mountOv() {
    if (ov && ov.isConnected) return ov;
    if (!document.getElementById("evcCss")) { const st = document.createElement("style"); st.id = "evcCss"; st.textContent = CSS; document.head.appendChild(st); }
    ov = document.createElement("div"); ov.className = "overlay"; ov.id = "evcOv"; ov.hidden = true; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "evcTitle");
    ov.innerHTML = '<div class="evc-panel"><div class="evc-head"><div class="evc-hi" id="evcHi" aria-hidden="true"></div><div class="evc-titles"><h1 id="evcTitle"></h1><p id="evcSub"></p></div><button type="button" class="evc-x" data-evc="close" aria-label="">✕</button></div>' +
      '<div class="evc-prog"><div class="evc-pn"><b id="evcN">0</b><span id="evcNl"></span></div><div class="evc-bar"><i id="evcBar" style="width:0%"></i></div><div class="evc-pm" id="evcPm"></div></div>' +
      '<div class="evc-tabs" id="evcTabs" role="tablist"></div><div class="evc-list" id="evcList"></div><div class="evc-foot"><button type="button" class="evc-back" data-evc="back"></button></div></div>';
    document.body.appendChild(ov);
    ov.addEventListener("click", e => {
      const b = e.target.closest && e.target.closest("[data-evc]"); if (!b) { if (e.target === ov) closeLadder(); return; }
      e.stopPropagation(); const a = b.getAttribute("data-evc");
      if (a === "close" || a === "back") closeLadder();
      else if (a === "tab") { sel = b.getAttribute("data-ev"); try { AudioFX.click(); } catch (er) {} renderLadder(); }
      else if (a === "claim") { const r = claim(b.getAttribute("data-ev"), +b.getAttribute("data-tier")); renderLadder(); if (r.ok) try { const row = ov.querySelector('.evc-tier[data-tier="' + r.tier + '"]'); if (row) row.focus && row.focus(); } catch (er) {} }
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && ov && !ov.hidden) closeLadder(); });
    return ov;
  }
  function daysLeftText(ev) {
    if (ev.mode) return tx("mode");
    const n = D.daysLeft(ev, new Date()); return n > 0 ? (n === 1 ? tx("left1") : tx("left", { n })) : tx("notNow");
  }
  function renderLadder() {
    if (!ov) return;
    const evs = D.events().filter(e => e.enabled), cur = curDisplayEvent(); if (!sel || !evs.some(e => e.id === sel)) sel = cur ? cur.id : evs[0].id;
    const ev = evs.find(e => e.id === sel), L = D.LOOK[ev.id], K = D.KINDS[ev.kind], d = getDoc(), key = viewKey(ev), v = D.view(d, ev, key), s = d.ev[key] || { n: 0, claimed: [] };
    ov.style.setProperty("--evc-a", L.accent); ov.querySelector(".evc-panel").style.setProperty("--evc-a", L.accent);
    ov.querySelector("#evcHi").textContent = K.ico; ov.querySelector("#evcTitle").textContent = evName(ev.id) + " – " + tx("ladder").toLowerCase();
    ov.querySelector("#evcSub").textContent = (lang() === "en" ? "Collect " : "Samla ") + kindName(ev, true) + (lang() === "en" ? " in the levels" : " i banorna") + " · " + daysLeftText(ev);
    ov.querySelector("#evcN").textContent = String(v.n); ov.querySelector("#evcNl").textContent = kindName(ev, true);
    ov.querySelector("#evcBar").style.width = Math.round(100 * (v.next ? v.next.into / v.next.span : 1)) + "%";
    ov.querySelector("#evcPm").textContent = v.next ? tx("next", { n: v.next.need }) : tx("done");
    ov.querySelector('[data-evc="close"]').setAttribute("aria-label", tx("close")); ov.querySelector('[data-evc="back"]').textContent = tx("back");
    const tabs = ov.querySelector("#evcTabs"); tabs.innerHTML = "";
    for (const e of evs) { const b = document.createElement("button"); b.type = "button"; b.className = "evc-tab"; b.setAttribute("data-evc", "tab"); b.setAttribute("data-ev", e.id); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", e.id === ev.id ? "true" : "false");
      const rv = D.view(d, e, viewKey(e)).ready.length; b.innerHTML = D.KINDS[e.kind].ico + " " + esc(evName(e.id)) + (rv ? '<span class="dot"></span>' : ""); tabs.appendChild(b); }
    const list = ov.querySelector("#evcList"); list.innerHTML = "";
    ev.ladder.forEach((t, i) => {
      const tier = i + 1, claimed = s.claimed.indexOf(tier) >= 0, reached = v.n >= t.need, state = claimed ? "claimed" : reached ? "ready" : "locked";
      const row = document.createElement("div"); row.className = "evc-tier"; row.setAttribute("data-tier", tier); row.setAttribute("data-state", state); row.tabIndex = -1;
      row.innerHTML = '<div class="evc-tn" aria-hidden="true">' + tier + "<small>" + t.need + '</small></div><div class="evc-rw"><div class="evc-need">' + esc(tx("tier", { n: tier })) + " · " + K.ico + " " + t.need + "</div>" + t.rewards.map(rewardHtml).join("") + "</div>" +
        (state === "ready" ? '<button type="button" class="evc-btn" data-evc="claim" data-ev="' + ev.id + '" data-tier="' + tier + '">' + esc(tx("claim")) + "</button>" : '<div class="evc-st">' + (state === "claimed" ? "✓ " + esc(tx("claimed")) : "🔒") + "</div>");
      list.appendChild(row);
    });
    const first = list.querySelector('.evc-tier[data-state="ready"]'); if (first && !ov.__scrolled) { ov.__scrolled = 1; try { first.scrollIntoView({ block: "nearest" }); } catch (e) {} }
  }
  function curDisplayEvent() { try { return D.active() || (run && run.ev) || null; } catch (e) { return null; } }
  function openLadder(evId) {
    if (!on()) return; mountOv(); sel = evId || null; ov.__scrolled = 0; syncProfile(); renderLadder(); ov.hidden = false; ov.removeAttribute("hidden");
    try { AudioFX.click(); } catch (e) {} const x = ov.querySelector(".evc-x"); if (x) x.focus();
  }
  function closeLadder() { if (!ov) return; ov.hidden = true; try { AudioFX.click(); } catch (e) {} refreshBanner(); try { if (window.PetPicker && document.getElementById("atelierOv") && !document.getElementById("atelierOv").hidden) PetPicker.refresh && PetPicker.refresh(); } catch (e) {} }
  /* ---------- Hem banner ---------- */
  let banner = null;
  function refreshBanner() {
    if (!on()) return;
    const pb = document.getElementById("playBtn"), menu = document.getElementById("menuOv"); if (!pb || !pb.parentNode || !menu) return;
    const ev = D.active(); if (!ev) { if (banner) banner.hidden = true; return; }
    if (!document.getElementById("evcCss")) { const st = document.createElement("style"); st.id = "evcCss"; st.textContent = CSS; document.head.appendChild(st); }
    if (!banner || !banner.isConnected) {
      banner = document.createElement("button"); banner.type = "button"; banner.id = "evcBanner"; banner.innerHTML = '<span class="evc-bi" aria-hidden="true"></span><span class="evc-bt"><b></b><span class="evc-bs"></span><span class="evc-bar"><i></i></span></span><span aria-hidden="true">›</span>';
      banner.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); openLadder(D.active() && D.active().id); }); pb.parentNode.insertBefore(banner, pb);
    }
    const d = getDoc(), v = D.view(d, ev, viewKey(ev)), L = D.LOOK[ev.id];
    banner.hidden = false; banner.style.setProperty("--evc-a", L.accent); banner.style.setProperty("--evc-b", L.ink);
    banner.querySelector(".evc-bi").textContent = D.KINDS[ev.kind].ico;
    banner.querySelector("b").textContent = evName(ev.id) + " – " + tx("ladder").toLowerCase();
    banner.querySelector(".evc-bs").textContent = v.ready.length ? tx("bannerReady") : (v.next ? tx("collected", { n: v.n }) + " · " + tx("next", { n: v.next.need }) : tx("done"));
    banner.querySelector(".evc-bar>i").style.width = Math.round(100 * (v.next ? v.next.into / v.next.span : 1)) + "%";
    banner.classList.toggle("ready", v.ready.length > 0);
    banner.setAttribute("aria-label", banner.querySelector("b").textContent);
  }
  /* ---------- Ateljé section: the cosmetics the ladders handed out, equipped with real taps ---------- */
  const SLOTS = { scarf: "scarf", costume: "hat", trail: "trail", effect: "effect" };
  function equippedId(d) {
    try { if (d.type === "frame") return QP.profileView().frame === d.id; if (d.type === "badge") return QP.profileView().emblem === d.id; return Econ.cosEquipped()[SLOTS[d.type]] === d.id; } catch (e) { return false; }
  }
  function equipItem(d, off) {
    try {
      if (d.type === "frame") { if (!window.QP || !QP.enabled) return false; syncProfile(); return !!QP.setProfile("frame", off ? "fr_std" : d.id).ok; }
      if (d.type === "badge") { if (!window.QP || !QP.enabled) return false; syncProfile(); return !!QP.setProfile("emblem", off ? null : d.id).ok; }
      const slot = SLOTS[d.type]; if (off) return slot === "hat" ? Econ.equipCosmetic("hat", null) : Econ.equipCosmetic(slot, slot === "scarf" ? "coral" : slot === "trail" ? "ribbon" : null);
      return Econ.equipCosmetic(slot, d.id);
    } catch (e) { return false; }
  }
  function atelier(list, rerender) {
    if (!on() || !list) return;
    const d = getDoc(), owned = d.owned.map(id => D.itemDef(id)).filter(Boolean), esc2 = esc;
    const sec = document.createElement("div"); sec.className = "evc-sec"; sec.setAttribute("data-evc-sec", "1");
    sec.innerHTML = "<div>" + esc2(tx("atel")) + "<small>" + esc2(tx("atelSub")) + '</small></div><button type="button" data-evc-open="1">' + esc2(tx("open")) + "</button>";
    list.appendChild(sec);
    sec.querySelector("[data-evc-open]").addEventListener("click", e => { e.stopPropagation(); openLadder(D.active() && D.active().id); });
    const all = Object.keys(D.CATALOG.byId).map(id => D.CATALOG.byId[id]), isOwned = it => owned.indexOf(it) >= 0;
    const order = all.filter(isOwned).concat(all.filter(it => !isOwned(it))); // owned first, then the locked ones
    if (!owned.length) { const p = document.createElement("div"); p.className = "evc-empty"; p.textContent = tx("none"); list.appendChild(p); }
    for (const it of order) {
      const own_ = isOwned(it), on_ = own_ && equippedId(it), card = document.createElement("div"); card.className = "dwa-card" + (own_ ? "" : " evc-locked"); card.setAttribute("data-evc-item", it.id); card.setAttribute("data-sel", on_ ? "1" : "0"); card.setAttribute("data-locked", own_ ? "0" : "1");
      const art = document.createElement("div"); art.className = "dwa-art"; art.innerHTML = svgIcon(it.type, D.LOOK[it.event].accent, it.col2 || it.dots || "#fff") + (own_ ? "" : '<span class="evc-lock" aria-hidden="true">🔒</span>');
      const meta = document.createElement("div"); meta.className = "dwa-meta";
      meta.innerHTML = '<div class="dwa-name"><span>' + esc2(itemName(it)) + "</span>" + (on_ ? '<span class="dwa-pill">' + esc2(tx("equipped")) + "</span>" : "") + '</div><p class="dwa-desc">' + esc2(evName(it.event) + " · " + tx("t_" + it.type) + (own_ ? "" : " · " + tx("earn"))) + "</p>";
      const act = document.createElement("div"); act.className = "dwa-actions";
      if (own_) {
        const b = document.createElement("button"); b.type = "button"; b.className = "dwa-btn"; b.setAttribute("data-act", on_ ? "unequip" : "equip"); b.setAttribute("data-evc-equip", it.id); b.textContent = on_ ? tx("unequip") : tx("equip");
        b.addEventListener("click", e => { e.stopPropagation(); const ok = equipItem(it, on_); try { AudioFX.click(); } catch (er) {} _styleKey = ""; if (typeof rerender === "function") rerender(); });
        act.appendChild(b);
      } else { const l = document.createElement("span"); l.className = "evc-locktxt"; l.textContent = "🔒 " + tx("locked"); act.appendChild(l); } // locked: no button, cannot be bought or equipped
      card.appendChild(art); card.appendChild(meta); card.appendChild(act); list.appendChild(card);
    }
  }
  /* ---------- Closet / shop grid (Kurirens garderob): event cosmetics in the scarf / trail / hat / effect tabs, locked ones with the event name + "Tjänas i eventet" ---------- */
  const CLOSET_SLOT = { scarf: "scarf", hat: "costume", trail: "trail", effect: "effect" };
  function closetCards() {
    if (!on() || typeof renderShop !== "function") return;
    const r0 = renderShop;
    renderShop = function () {
      const r = r0.apply(this, arguments);
      try {
        const tab = typeof SHOP_TAB === "string" ? SHOP_TAB : "", type = CLOSET_SLOT[tab], g = document.getElementById("birdsGrid");
        if (type && g) {
          const ownedIds = getDoc().owned;
          for (const it of Object.values(D.CATALOG.byId)) {
            if (it.type !== type) continue;
            const own_ = ownedIds.indexOf(it.id) >= 0, slot = D.SLOT_OF[it.type];
            const card = document.createElement("div"); card.className = "bird-card shop-card evc-closet" + (own_ ? "" : " evc-closet-locked locked"); card.setAttribute("data-evc-closet", it.id);
            const eq = own_ && Econ.cosEquipped()[slot] === it.id; if (eq) card.classList.add("equipped");
            const go = document.createElement("div"); go.className = "bird-go";
            if (own_ && !eq) { const b = document.createElement("button"); b.className = "wbtn shop-equip"; b.type = "button"; b.textContent = tx("equip"); b.setAttribute("data-evc-closet-equip", it.id);
              b.addEventListener("click", e => { e.stopPropagation(); AudioFX.click(); if (Econ.equipCosmetic(slot, it.id)) { _styleKey = ""; renderShop(); } }); go.appendChild(b); }
            card.innerHTML = '<div class="bird-art">' + svgIcon(it.type, D.LOOK[it.event].accent, it.col2 || it.dots || "#fff") + '</div><div class="bird-meta"><b>' + esc(itemName(it)) + "</b><small>" + esc(evName(it.event) + " · " + tx("t_" + it.type)) + '</small><div class="bird-sub ' + (own_ ? "is-owned" : "is-locked") + '">' + (own_ ? (eq ? "✓ " + esc(tx("equipped")) : "✓") : "🔒 " + esc(evName(it.event) + " · " + tx("earn"))) + "</div></div>";
            card.querySelector(".bird-meta").appendChild(go); g.appendChild(card);
          }
        }
      } catch (e) {}
      return r;
    };
  }
  /* ---------- hooks into the coin pipeline (inert without the flag) ---------- */
  function wire() {
    if (!window.PlacedCoins || PlacedCoins.__evc) return; PlacedCoins.__evc = true;
    const r0 = PlacedCoins.reset, s0 = PlacedCoins.onSpawn, u0 = PlacedCoins.update, d0 = PlacedCoins.draw, c0 = PlacedCoins.clearForContinue;
    PlacedCoins.reset = function () { const r = r0.apply(this, arguments); try { reset(); } catch (e) {} return r; };
    PlacedCoins.onSpawn = function (S_, group) { const r = s0.apply(this, arguments); try { onSpawn(group); } catch (e) {} return r; };
    PlacedCoins.update = function () { const r = u0.apply(this, arguments); try { update(); } catch (e) {} return r; };
    PlacedCoins.draw = function (c) { const r = d0.apply(this, arguments); try { draw2d(c); } catch (e) {} return r; };
    PlacedCoins.clearForContinue = function () { const r = c0.apply(this, arguments); try { if (run) { run.list = []; run.last = []; } } catch (e) {} return r; };
  }
  function tick() { try { refreshBanner(); setChip(); } catch (e) {} }
  function boot() {
    if (!on()) return;
    wire(); syncProfile(); closetCards();
    try { new MutationObserver(() => { clearTimeout(tick.t); tick.t = setTimeout(tick, 80); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] }); } catch (e) {}
    try { const _setLang = I18N.setLang.bind(I18N); I18N.setLang = function (l) { const r = _setLang(l); tick(); if (ov && !ov.hidden) renderLadder(); return r; }; } catch (e) {}
    tick();
  }
  const api = { visuals, takeFx, style, open: openLadder, close: closeLadder, claimTier: claim, atelier, banner: refreshBanner, ladderView: () => { const ev = curDisplayEvent(); return ev ? D.view(getDoc(), ev, viewKey(ev)) : null; },
    runInfo: () => run ? { event: run.ev.id, key: run.key, plan: run.plan.slice(), placed: run.placed, picked: run.picked, pending: run.pending, live: run.list.length } : null, doc: () => getDoc(), reloadDoc: () => { doc = null; return getDoc(); } };
  try { Object.assign(D, api); if (on()) window.DW_COLLECT_UI = { atelier, open: openLadder, close: closeLadder }; } catch (e) {}
  boot();
  return api;
})();
/*   Active with ?samlad=1 or ?ui2=1 (and never with ?ui2=0 or ?ui=classic). Without the switch the game is unchanged.
   Builds on the premium layer (46-premium-ui / 47-premium-icons). Every action calls the EXISTING handlers
   (card price/equip/claim buttons, #shopConfirmBtn/#shopCancelBtn, Econ.claimDaily via #dailyClaimBtn);
   no prices, rewards, odds, continues, physics, multiplayer logic or saves are touched. Design tokens: DESIGN_SYSTEM.md. */
const UI2_ON = (() => { try { const q = location.search || ""; if (/[?&]ui2=0\b/.test(q) || !DWP_ON) return false; return /[?&]ui2=1\b/.test(q) || window.DW_SAMLAD === true; } catch (e) { return false; } })();
const UI2_I18N = {
  sv: { ui2_close: "Stäng", ui2_gets: "Det här får du", ui2_get_cosmetic: "Ett kosmetiskt föremål som du behåller", ui2_get_same: "Samma fysik, hitbox och poäng för alla",
    ui2_get_swap: "Byt när du vill, utan kostnad", ui2_get_earn: "Tjänas in i spelet, kan inte köpas", ui2_cur_C: "Coins", ui2_cur_F: "Guldfjädrar",
    ui2_balance: "Ditt saldo: {n} {c}", ui2_after: "Saldo efter köp: {n} {c}", ui2_short: "Du behöver {n} {c} till", ui2_confirm_q: "Köpa {name} för {n} {cur}?",
    ui2_confirm: "Bekräfta köp", ui2_cancel: "Avbryt", ui2_equip: "Utrusta", ui2_equipped: "Utrustad", ui2_owned: "Du äger den här", ui2_locked: "Låst",
    ui2_hint: "Dra för att vrida · tryck för en reaktion", ui2_unlocked: "Upplåst!", ui2_new_record: "Nytt rekord!", ui2_coll_title: "Din samling",
    ui2_coll_total: "{a} av {b} föremål", ui2_coll_left: "{n} kvar till hela samlingen", ui2_here: "Du är här", ui2_mile: "Milstolpe", ui2_you: "Du", ui2_big_day: "Storbelöning", ui2_type: "{t} · {r}" },
  en: { ui2_close: "Close", ui2_gets: "What you get", ui2_get_cosmetic: "A cosmetic item you keep", ui2_get_same: "Same physics, hitbox and score for everyone",
    ui2_get_swap: "Swap any time, free", ui2_get_earn: "Earned in the game, cannot be bought", ui2_cur_C: "Coins", ui2_cur_F: "Gold Feathers",
    ui2_balance: "Your balance: {n} {c}", ui2_after: "Balance after purchase: {n} {c}", ui2_short: "You need {n} {c} more", ui2_confirm_q: "Buy {name} for {n} {cur}?",
    ui2_confirm: "Confirm purchase", ui2_cancel: "Cancel", ui2_equip: "Equip", ui2_equipped: "Equipped", ui2_owned: "You own this", ui2_locked: "Locked",
    ui2_hint: "Drag to turn · tap for a reaction", ui2_unlocked: "Unlocked!", ui2_new_record: "New record!", ui2_coll_title: "Your collection",
    ui2_coll_total: "{a} of {b} items", ui2_coll_left: "{n} left to complete the collection", ui2_here: "You are here", ui2_mile: "Milestone", ui2_you: "You", ui2_big_day: "Big reward", ui2_type: "{t} · {r}" }
};
try { Object.assign(I18N.STRINGS.sv, UI2_I18N.sv); Object.assign(I18N.STRINGS.en, UI2_I18N.en); } catch (e) {}
const ui2T = (k, v) => I18N.t(k, v);
const ui2Rm = () => { try { return reducedMotion(); } catch (e) { return false; } };
const ui2Fmt = n => String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009");
const ui2Esc = x => String(x).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const UI2_RARITIES = ["common", "uncommon", "rare", "epic", "mythic", "legendary", "secret"];
/* individual idle personalities (presentation only; Tornis keeps his own). Martin's examples: curious, cocky, cheeky, elegant, clumsy. */
const UI2_MOODS = ["curious", "cocky", "cheeky", "elegant", "clumsy"];
function ui2Mood(row) { if (!row || row.kind !== "bird") return "item"; if (row.def.id === "tornis") return "hero"; let h = 0; for (const ch of String(row.def.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return UI2_MOODS[h % UI2_MOODS.length]; }

/* ---------- styles ---------- */
const UI2_CSS = `
body.ui2{--u2-navy-950:#070b1f;--u2-navy-900:#0c1330;--u2-navy-800:#131c44;--u2-navy-700:#1b2758;--u2-navy-600:#26357a;
 --u2-glass:linear-gradient(180deg,rgba(36,52,118,.94),rgba(15,22,56,.96));--u2-line:rgba(255,214,120,.34);--u2-line-soft:rgba(160,180,255,.16);
 --u2-gold-200:#fff1c4;--u2-gold-400:#ffcf4a;--u2-gold-600:#c9861a;--u2-primary:linear-gradient(180deg,#ffd86a,#ffb02e 55%,#f08a12);--u2-primary-ink:#3a1d00;
 --u2-success:#36c977;--u2-danger:#ff6b5a;--u2-hi:#fff;--u2-md:#d3dbff;--u2-lo:#a9b4e4;
 --u2-e1:0 2px 0 rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.14);--u2-e2:0 6px 16px rgba(0,0,0,.34),inset 0 1px 0 rgba(255,255,255,.08);--u2-e3:0 18px 44px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.1);
 --u2-r-btn:12px;--u2-r-card:16px;--u2-r-panel:22px;--u2-ease:cubic-bezier(.2,.8,.2,1);
 --u2-common:#b9c3da;--u2-uncommon:#4fd18b;--u2-rare:#4aa8ff;--u2-epic:#b86cff;--u2-mythic:#ff7a3d;--u2-legendary:#ffc83c;--u2-secret:#8fe3ff}
/* panels: one glass material, gold hairline, soft deep shadow; smooth entrance (never from opacity 0, so probes/tests see it at once) */
body.ui2 .overlay > .card{border-radius:var(--u2-r-panel);box-shadow:var(--u2-e3);}
body.ui2 .overlay:not([hidden]) > .card,body.ui2 #moOv:not([hidden]) > *,body.ui2 #qpOv:not([hidden]) > *{animation:u2-in 240ms var(--u2-ease) both}
@keyframes u2-in{from{transform:translateY(10px) scale(.985);opacity:.55}to{transform:none;opacity:1}}
body.ui2 .tiny,body.ui2 small{font-size:max(12px,1em)}
body.ui2 :is(.btn,.wbtn,.mo-btn,.ctab,.mo-chip,.mo-tab,.daycard,.lv-tile,.shop-shelf-item,.mo-seg button){transition:transform 120ms ease-out,filter 120ms ease-out,box-shadow 120ms ease-out}
body.ui2 :is(.btn,.wbtn,.mo-btn,.ctab,.mo-chip,.mo-tab,.shop-shelf-item,.mo-seg button):not(:disabled):active{transform:translateY(1px) scale(.97);filter:brightness(.94)}
body.ui2 :is(button,[role=tab]):focus-visible{outline:2px solid var(--u2-gold-400);outline-offset:2px}
body.ui2 #playBtn{box-shadow:0 6px 0 #a85400,0 14px 30px rgba(255,150,30,.35),inset 0 2px 0 rgba(255,255,255,.45)}
body.ui2 #playBtn:active{transform:translateY(3px);box-shadow:0 3px 0 #a85400,0 8px 18px rgba(255,150,30,.3),inset 0 2px 0 rgba(255,255,255,.4)}
/* ---- shop: rarity treatment (6 tiers + secret) ---- */
body.ui2 #birdsGrid .shop-card{--rar:var(--u2-common);border-radius:var(--u2-r-card);box-shadow:var(--u2-e2),inset 0 0 0 1.5px color-mix(in srgb,var(--rar) 70%,transparent);position:relative;overflow:hidden}
body.ui2 #birdsGrid .shop-card .bird-art{background:radial-gradient(70% 70% at 50% 60%,color-mix(in srgb,var(--rar) 34%,transparent),transparent 72%)}
body.ui2 #birdsGrid .shop-card.rarity-mythic{box-shadow:var(--u2-e2),inset 0 0 0 1.5px var(--rar),0 0 18px -4px color-mix(in srgb,var(--rar) 70%,transparent)}
body.ui2 #birdsGrid .shop-card.rarity-legendary{box-shadow:var(--u2-e2),inset 0 0 0 2px var(--rar),0 0 22px -4px rgba(255,200,60,.65)}
body.ui2 #birdsGrid .shop-card.rarity-legendary::after,body.ui2 .ui2-show-card.ui2-rar-legendary .ui2-stage::after{content:"";position:absolute;inset:-40% -60%;pointer-events:none;
 background:linear-gradient(105deg,transparent 42%,rgba(255,240,190,.20) 50%,transparent 58%);transform:translateX(-60%);animation:u2-sheen 7s ease-in-out infinite}
@keyframes u2-sheen{0%,70%{transform:translateX(-60%)}100%{transform:translateX(60%)}}
body.ui2 #birdsGrid .shop-card .bird-art{cursor:zoom-in}
/* ---- presentation view ---- */
body.ui2 .ui2-show{pointer-events:auto;position:absolute;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;background:rgba(5,8,24,.72);backdrop-filter:blur(3px)}
body.ui2 .ui2-show[hidden]{display:none}
body.ui2 .ui2-show-card{--rar:var(--u2-common);position:relative;width:100%;max-height:96%;overflow:auto;border-radius:var(--u2-r-panel) var(--u2-r-panel) 0 0;background:var(--u2-glass);
 border:1px solid var(--u2-line);border-bottom:0;box-shadow:var(--u2-e3);padding:14px 16px calc(16px + env(safe-area-inset-bottom));animation:u2-up 260ms var(--u2-ease) both;color:var(--u2-hi);text-align:center}
@keyframes u2-up{from{transform:translateY(40px);opacity:.6}to{transform:none;opacity:1}}
body.ui2 .ui2-x{position:absolute;top:10px;right:10px;z-index:3;width:44px;height:44px;border-radius:50%;border:1px solid var(--u2-line);background:var(--u2-navy-800);color:#fff;display:grid;place-items:center;box-shadow:var(--u2-e1)}
body.ui2 .ui2-x svg{width:20px;height:20px}
body.ui2 .ui2-stage{position:relative;height:min(36vh,250px);min-height:170px;margin:-4px -16px 4px;overflow:hidden;border-radius:var(--u2-r-panel) var(--u2-r-panel) 0 0;
 background:radial-gradient(55% 60% at 50% 58%,color-mix(in srgb,var(--rar) 42%,transparent),transparent 70%),radial-gradient(120% 80% at 50% 0,#2c3f8f,transparent 70%);
 perspective:700px;touch-action:none;cursor:grab}
body.ui2 .ui2-rays{position:absolute;left:50%;top:56%;width:420px;height:420px;margin:-210px 0 0 -210px;opacity:.0;pointer-events:none;
 background:repeating-conic-gradient(from 0deg,color-mix(in srgb,var(--rar) 55%,transparent) 0 8deg,transparent 8deg 24deg);-webkit-mask:radial-gradient(closest-side,#000 25%,transparent);mask:radial-gradient(closest-side,#000 25%,transparent)}
body.ui2 .ui2-show-card.ui2-rar-legendary .ui2-rays,body.ui2 .ui2-show-card.ui2-rar-mythic .ui2-rays{opacity:.45;animation:u2-spin 40s linear infinite}
@keyframes u2-spin{to{transform:rotate(360deg)}}
body.ui2 .ui2-floor{position:absolute;left:50%;bottom:16px;width:46%;height:18px;margin-left:-23%;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,0,.55),transparent);pointer-events:none}
body.ui2 .ui2-model{position:absolute;inset:0;display:grid;place-items:center;transform-style:preserve-3d;transform:rotateY(var(--ry,0deg));transition:transform 320ms var(--u2-ease)}
body.ui2 .ui2-show.drag .ui2-model{transition:none}
body.ui2 .ui2-model > *{animation:u2-idle-item 3.6s ease-in-out infinite;transform-origin:50% 80%}
body.ui2 .ui2-model svg,body.ui2 .ui2-model img,body.ui2 .ui2-model canvas{width:min(62vw,210px)!important;height:auto!important;max-height:200px;filter:drop-shadow(0 10px 14px rgba(0,0,0,.45))}
body.ui2 .ui2-model[data-mood=hero] > *{animation-name:u2-idle-hero}
body.ui2 .ui2-model[data-mood=curious] > *{animation-name:u2-idle-curious}
body.ui2 .ui2-model[data-mood=cocky] > *{animation-name:u2-idle-cocky}
body.ui2 .ui2-model[data-mood=cheeky] > *{animation-name:u2-idle-cheeky;animation-duration:2.6s}
body.ui2 .ui2-model[data-mood=elegant] > *{animation-name:u2-idle-elegant;animation-duration:4.6s}
body.ui2 .ui2-model[data-mood=clumsy] > *{animation-name:u2-idle-clumsy;animation-duration:3.2s}
@keyframes u2-idle-item{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes u2-idle-hero{0%,100%{transform:translateY(0) rotate(0)}40%{transform:translateY(-7px) rotate(-2deg)}70%{transform:translateY(-3px) rotate(1deg)}}
@keyframes u2-idle-curious{0%,100%{transform:rotate(0)}30%,45%{transform:rotate(-7deg) translateY(-2px)}60%{transform:rotate(3deg)}}
@keyframes u2-idle-cocky{0%,100%{transform:scale(1)}35%,55%{transform:scale(1.06,1.04) translateY(-3px)}}
@keyframes u2-idle-cheeky{0%,60%,100%{transform:translateY(0)}70%{transform:translateY(-12px) rotate(-4deg)}80%{transform:translateY(0) scale(1.05,.95)}}
@keyframes u2-idle-elegant{0%,100%{transform:translate(0,0) rotate(0)}50%{transform:translate(4px,-6px) rotate(2deg)}}
@keyframes u2-idle-clumsy{0%,100%{transform:rotate(0)}20%{transform:rotate(5deg)}40%{transform:rotate(-4deg) translateY(-2px)}55%{transform:rotate(2deg)}}
body.ui2 .ui2-model.hop > *{animation:u2-hop 460ms var(--u2-ease) 1}
@keyframes u2-hop{0%{transform:scale(1)}25%{transform:scale(1.08,.9)}55%{transform:translateY(-18px) scale(.96,1.06)}100%{transform:none}}
body.ui2 .ui2-hint{font-size:12px;color:var(--u2-lo);margin:2px 0 8px}
body.ui2 .ui2-rarpill{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;font:800 12px/1.2 "Baloo 2",system-ui;letter-spacing:.06em;text-transform:uppercase;
 color:var(--rar);background:color-mix(in srgb,var(--rar) 16%,var(--u2-navy-900));border:1px solid color-mix(in srgb,var(--rar) 60%,transparent)}
body.ui2 .ui2-rarpill svg{width:16px;height:16px}
body.ui2 .ui2-show-card.ui2-rar-legendary .ui2-rarpill{color:#3a2400;background:linear-gradient(180deg,#ffe58a,#ffc83c);border-color:#fff1c4}
body.ui2 .ui2-show h2{font:800 22px/1.15 "Baloo 2",system-ui;margin:8px 0 2px;color:#fff}
body.ui2 .ui2-type{font-size:13px;color:var(--u2-lo)}
body.ui2 .ui2-desc{font-size:14px;line-height:1.4;color:var(--u2-md);margin:8px 0 0}
body.ui2 .ui2-gets{list-style:none;margin:12px 0 0;padding:10px 12px;border-radius:var(--u2-r-card);background:rgba(8,12,34,.45);border:1px solid var(--u2-line-soft);text-align:left;font-size:13px;color:var(--u2-md)}
body.ui2 .ui2-gets b{display:block;font:800 12px/1.2 "Baloo 2",system-ui;letter-spacing:.06em;text-transform:uppercase;color:var(--u2-gold-400);margin-bottom:6px}
body.ui2 .ui2-gets li{display:flex;gap:8px;align-items:center;padding:3px 0}
body.ui2 .ui2-gets li svg{width:16px;height:16px;flex:0 0 16px}
body.ui2 .ui2-price{display:flex;align-items:center;justify-content:center;gap:8px;margin:12px 0 2px;font:800 26px/1 "Baloo 2",system-ui;color:#fff;font-variant-numeric:tabular-nums}
body.ui2 .ui2-price svg{width:28px;height:28px}
body.ui2 .ui2-price small{font:700 13px/1 Nunito,system-ui;color:var(--u2-md)}
body.ui2 .ui2-bal{font-size:13px;color:var(--u2-lo);font-variant-numeric:tabular-nums}
body.ui2 .ui2-bal.short{color:#ffb3a8}
body.ui2 .ui2-q{font:800 16px/1.3 "Baloo 2",system-ui;margin:12px 0 0;color:#fff}
body.ui2 .ui2-actions{display:flex;gap:10px;margin-top:12px}
body.ui2 .ui2-actions button{flex:1;min-height:52px;border-radius:var(--u2-r-btn);font:800 16px/1.1 "Baloo 2",system-ui;border:0;display:flex;align-items:center;justify-content:center;gap:8px}
body.ui2 .ui2-actions svg{width:22px;height:22px}
body.ui2 .ui2-primary{background:var(--u2-primary);color:var(--u2-primary-ink);box-shadow:0 4px 0 #a85400,inset 0 2px 0 rgba(255,255,255,.45)}
body.ui2 .ui2-primary:disabled{background:var(--u2-navy-700);color:var(--u2-lo);box-shadow:var(--u2-e1)}
body.ui2 .ui2-secondary{background:var(--u2-navy-700);color:#fff;box-shadow:var(--u2-e1),inset 0 0 0 1px var(--u2-line)!important}
body.ui2 .ui2-state{display:inline-flex;align-items:center;gap:6px;margin-top:12px;padding:6px 14px;border-radius:999px;font-weight:800;font-size:14px}
body.ui2 .ui2-state.ok{background:rgba(54,201,119,.16);color:#8ff0b8;border:1px solid rgba(54,201,119,.5)}
body.ui2 .ui2-state.lock{background:rgba(255,255,255,.06);color:var(--u2-md);border:1px dashed var(--u2-line-soft)}
body.ui2 .ui2-state svg{width:18px;height:18px}
body.ui2 .ui2-note{font-size:13px;color:#ffb3a8;margin-top:8px}
/* unlock moment (≤ 900 ms, once) */
body.ui2 .ui2-burst{position:absolute;inset:0;pointer-events:none;display:grid;place-items:center;z-index:4}
body.ui2 .ui2-burst i{position:absolute;left:50%;top:56%;width:6px;height:46px;margin:-23px 0 0 -3px;border-radius:6px;background:linear-gradient(var(--rar),transparent);transform-origin:50% 100%;opacity:0;animation:u2-ray 820ms ease-out forwards}
@keyframes u2-ray{0%{opacity:0;transform:rotate(var(--a)) translateY(-10px) scaleY(.2)}25%{opacity:1}100%{opacity:0;transform:rotate(var(--a)) translateY(-110px) scaleY(1)}}
body.ui2 .ui2-stamp{position:relative;padding:8px 18px;border-radius:14px;font:800 24px/1 "Baloo 2",system-ui;color:var(--u2-primary-ink);background:var(--u2-primary);box-shadow:0 6px 18px rgba(0,0,0,.4);animation:u2-stamp 900ms var(--u2-ease) forwards}
@keyframes u2-stamp{0%{transform:scale(.4);opacity:0}30%{transform:scale(1.12);opacity:1}45%{transform:scale(1)}80%{opacity:1}100%{opacity:0;transform:translateY(-14px)}}
body.ui2 .ui2-toast{position:absolute;left:50%;top:76px;z-index:70;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:8px 16px;border-radius:999px;background:var(--u2-primary);color:var(--u2-primary-ink);font:800 15px/1.1 "Baloo 2",system-ui;box-shadow:var(--u2-e3);animation:u2-stamp 1400ms var(--u2-ease) forwards;pointer-events:none}
/* ---- collection progress (Min samling) ---- */
body.ui2 .ui2-coll{margin:0 0 10px;padding:12px 14px;border-radius:var(--u2-r-card);background:var(--u2-glass);border:1px solid var(--u2-line);box-shadow:var(--u2-e2);text-align:left}
body.ui2 .ui2-coll h3{font:800 17px/1.2 "Baloo 2",system-ui;margin:0;color:#fff;display:flex;justify-content:space-between;align-items:baseline}
body.ui2 .ui2-coll h3 small{font:700 13px Nunito,system-ui;color:var(--u2-gold-400)}
body.ui2 .ui2-bar{height:10px;border-radius:999px;background:rgba(0,0,0,.35);box-shadow:inset 0 1px 2px rgba(0,0,0,.5);overflow:hidden;margin:8px 0 4px}
body.ui2 .ui2-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#ffb02e,#ffe58a)}
body.ui2 .ui2-coll p{font-size:12px;color:var(--u2-lo);margin:0}
body.ui2 .ui2-cats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
body.ui2 .ui2-cat{padding:8px;border-radius:12px;background:rgba(8,12,34,.45);border:1px solid var(--u2-line-soft);font-size:12px;color:var(--u2-md)}
body.ui2 .ui2-cat b{display:flex;align-items:center;gap:4px;color:#fff;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
body.ui2 .ui2-cat svg{width:16px;height:16px;flex:0 0 16px}
body.ui2 .ui2-cat .ui2-bar{height:6px;margin:6px 0 2px}
body.ui2 .ui2-cat.full{border-color:rgba(255,207,74,.6)}
/* ---- level select: illustrated world + winding path ---- */
body.ui2 #levelsOv > .card,body.ui2.dwp #levelsOv[data-world] > .card{background:var(--u2-world-art,none) top center/100% auto no-repeat padding-box,var(--dwp-glass,var(--u2-glass)) padding-box,var(--dwp-rim,rgba(255,214,120,.5)) border-box}
body.ui2 #levelsOv #levelWorldTitle{text-shadow:0 2px 0 rgba(0,0,0,.45),0 0 18px rgba(0,0,0,.5)}
body.ui2 #levelGrid.ui2-path{position:relative;gap:14px 12px;padding:22px 6px 8px}
body.ui2 #levelGrid.ui2-path > svg.ui2-trail{position:absolute;left:0;top:0;pointer-events:none;z-index:0;overflow:visible}
body.ui2 #levelGrid.ui2-path .lv-tile{position:relative;z-index:1;border-radius:50%;aspect-ratio:1;width:min(100%,52px);min-height:44px;justify-self:center;align-self:center;padding:0;box-shadow:var(--u2-e2)}
body.ui2 #levelGrid.ui2-path .lv-tile.locked .lv-pips{display:none}
body.ui2 #levelsOv :is(#levelWorldTag,#levelWorldSub){text-shadow:0 1px 2px rgba(0,0,0,.85),0 0 10px rgba(5,8,24,.8);color:#fff}
body.ui2 #qpOv :is(.qp-tab,.qp-edit){min-height:44px;min-width:44px}
body.ui2 #levelGrid.ui2-path .lv-tile.done{background:radial-gradient(circle at 50% 35%,#ffe9a6,#f3b334 70%,#b9760f);color:#3a2400;border-color:#fff1c4}
body.ui2 #levelGrid.ui2-path .lv-tile.locked{filter:saturate(.35) brightness(.8);opacity:.85}
body.ui2 #levelGrid.ui2-path .lv-tile.ui2-mile{transform:scale(1.1);box-shadow:var(--u2-e2),0 0 0 3px rgba(255,207,74,.55)}
body.ui2 #levelGrid.ui2-path .lv-tile.ui2-mile::before{content:"";position:absolute;top:-9px;left:50%;width:18px;height:12px;margin-left:-9px;background:linear-gradient(#ffe58a,#f0a41c);
 clip-path:polygon(0 100%,0 20%,25% 60%,50% 0,75% 60%,100% 20%,100% 100%);filter:drop-shadow(0 1px 0 #7a4a08)}
body.ui2 #levelGrid.ui2-path .lv-tile.current{box-shadow:0 0 0 3px #fff,0 0 0 6px var(--u2-gold-400),var(--u2-e2);animation:u2-pulse 1.8s ease-in-out infinite}
@keyframes u2-pulse{0%,100%{box-shadow:0 0 0 3px #fff,0 0 0 6px var(--u2-gold-400),var(--u2-e2)}50%{box-shadow:0 0 0 3px #fff,0 0 0 10px rgba(255,207,74,.35),var(--u2-e2)}}
body.ui2 .ui2-pin{position:absolute;z-index:2;transform:translate(-50%,-100%);padding:3px 8px;border-radius:999px;background:var(--u2-primary);color:var(--u2-primary-ink);font:800 11.5px/1.2 "Baloo 2",system-ui;white-space:nowrap;box-shadow:var(--u2-e1);pointer-events:none}
body.ui2 .ui2-pin::after{content:"";position:absolute;left:50%;bottom:-5px;margin-left:-5px;border:5px solid transparent;border-bottom:0;border-top-color:#f0a41c}
/* ---- results ---- */
@property --u2n{syntax:"<integer>";inherits:false;initial-value:0}
body.ui2 .ui2-count{font-size:0!important;--u2n:var(--u2to,0);animation:u2-count 700ms ease-out both}
body.ui2 .ui2-count::after{content:counter(u2c);counter-reset:u2c var(--u2n);font-size:var(--u2fs,20px);font-variant-numeric:tabular-nums}
@keyframes u2-count{from{--u2n:0}to{--u2n:var(--u2to,0)}}
body.ui2 #overOv #overScore.ui2-count,body.ui2 #clearOv #clearScore.ui2-count{--u2fs:28px}
body.ui2 .ui2-ribbon{display:inline-block;margin:6px auto 2px;padding:5px 16px;border-radius:8px;font:800 15px/1.1 "Baloo 2",system-ui;color:var(--u2-primary-ink);background:var(--u2-primary);box-shadow:var(--u2-e1);animation:u2-stamp-in 520ms var(--u2-ease) both}
@keyframes u2-stamp-in{0%{transform:scale(.5) rotate(-6deg);opacity:0}60%{transform:scale(1.08) rotate(1deg);opacity:1}100%{transform:none}}
body.ui2 #overEarned:not([hidden]),body.ui2 #clearRewardSlot .ui2-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:rgba(255,207,74,.14);border:1px solid var(--u2-line);color:var(--u2-gold-200);font-weight:800;font-size:13px}
body.ui2 #overEarned svg{width:18px;height:18px}
body.ui2 .ui2-feathers{position:absolute;left:50%;top:92px;width:0;height:0;pointer-events:none}
body.ui2 .ui2-feathers i{position:absolute;width:12px;height:22px;border-radius:60% 60% 50% 50%/80% 80% 30% 30%;background:linear-gradient(#e9f1ff,#8fb0e8);opacity:0;animation:u2-feather 1100ms ease-out forwards;animation-delay:var(--d)}
@keyframes u2-feather{0%{opacity:0;transform:translate(0,0) rotate(0)}15%{opacity:.95}100%{opacity:0;transform:translate(var(--x),var(--y)) rotate(var(--r))}}
/* ---- daily calendar ---- */
body.ui2 #dailyGrid .daycard{border-radius:14px;box-shadow:var(--u2-e2);position:relative}
body.ui2 #dailyGrid .daycard.today{box-shadow:0 0 0 2px var(--u2-gold-400),0 0 18px rgba(255,207,74,.35),var(--u2-e2)}
body.ui2 #dailyGrid .daycard.claimed::after{content:"";position:absolute;right:6px;top:6px;width:16px;height:16px;border-radius:50%;background:var(--u2-success) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M6 12.5l4 4 8-9' fill='none' stroke='white' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/12px no-repeat}
body.ui2 #dailyGrid .daycard.ui2-big{grid-column:span 2;background:radial-gradient(80% 90% at 50% 40%,rgba(255,207,74,.28),transparent 70%),var(--u2-navy-700);border-color:rgba(255,207,74,.7)}
body.ui2 #dailyGrid .daycard.ui2-big .dayreward{font-size:1.15em}
body.ui2 #dailyGrid .daycard .ui2-bigtag{display:block;font:800 11.5px/1.2 "Baloo 2",system-ui;letter-spacing:.05em;text-transform:uppercase;color:var(--u2-gold-400)}
body.ui2 #dailyGrid .dayreward svg{width:1em;height:1em;vertical-align:-.12em}
body.ui2 .ui2-fly{position:fixed;z-index:9999;width:26px;height:26px;pointer-events:none;animation:u2-fly 720ms cubic-bezier(.5,0,.75,0) forwards;animation-delay:var(--d)}
body.ui2 .ui2-fly svg{width:100%;height:100%}
@keyframes u2-fly{0%{transform:translate(0,0) scale(1);opacity:1}100%{transform:translate(var(--x),var(--y)) scale(.55);opacity:.2}}
/* ---- leaderboards / multiplayer (modes) ---- */
body.ui2 #moOv :is(.mo-chip,.mo-seg button,.mo-tab){min-height:44px}
body.ui2 #moOv .mo-card{border-radius:var(--u2-r-card);box-shadow:var(--u2-e2)}
body.ui2 #moOv .mo-card.hero{background:radial-gradient(90% 120% at 85% 0,rgba(255,207,74,.22),transparent 60%),var(--u2-glass);border:1px solid var(--u2-line)}
body.ui2 #moOv .mo-lb li{display:flex;align-items:center;gap:10px}
body.ui2 #moOv .mo-lb .ui2-av{flex:0 0 38px;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font:800 16px/1 "Baloo 2",system-ui;color:#fff;
 background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.35),transparent 45%),var(--av,#3b5bd6);box-shadow:inset 0 0 0 2px rgba(255,255,255,.35),var(--u2-e1);position:relative}
body.ui2 #moOv .mo-lb .ui2-av svg{position:absolute;right:-4px;bottom:-4px;width:18px;height:18px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.5))}
body.ui2 #moOv .mo-lb li.ui2-top1{background:linear-gradient(90deg,rgba(255,200,60,.28),rgba(255,200,60,.06));border-color:rgba(255,214,120,.75)!important}
body.ui2 #moOv .mo-lb li.ui2-top2{background:linear-gradient(90deg,rgba(210,220,240,.22),rgba(210,220,240,.05));border-color:rgba(220,228,245,.6)!important}
body.ui2 #moOv .mo-lb li.ui2-top3{background:linear-gradient(90deg,rgba(214,140,80,.26),rgba(214,140,80,.05));border-color:rgba(230,160,100,.6)!important}
body.ui2 #moOv .mo-lb li:is(.ui2-top1,.ui2-top2,.ui2-top3) .mo-rk{transform:scale(1.12)}
body.ui2 #moOv .mo-lb li.me{box-shadow:0 0 0 2px var(--u2-gold-400),var(--u2-e2)}
body.ui2 #moOv .mo-sc{font-variant-numeric:tabular-nums}
/* ---- settings + other sub pages ---- */
body.ui2 #settingsOv .card,body.ui2 #recordsOv .card,body.ui2 #dailyOv .card,body.ui2 #overOv .card,body.ui2 #clearOv .card{border:1px solid var(--u2-line)}
/* reduced motion / low tier: no loops, no transforms */
body.ui2.reduced-motion *,body.ui2.reduced-motion *::before,body.ui2.reduced-motion *::after{animation-duration:1ms!important;animation-iteration-count:1!important;transition-duration:1ms!important}
body.ui2.reduced-motion .ui2-model{transform:none!important}
body.ui2.reduced-motion .ui2-burst i,body.ui2.reduced-motion .ui2-feathers,body.ui2.reduced-motion .ui2-fly{display:none}
@media (prefers-reduced-motion:reduce){body.ui2 *,body.ui2 *::before,body.ui2 *::after{animation-duration:1ms!important;animation-iteration-count:1!important;transition-duration:1ms!important}body.ui2 .ui2-feathers,body.ui2 .ui2-fly{display:none}}
body.ui2.r3d-low #birdsGrid .shop-card.rarity-legendary::after,body.ui2.r3d-low .ui2-stage::after{display:none}
${UI2_RARITIES.map(r => `body.ui2 #birdsGrid .shop-card.rarity-${r},body.ui2 .ui2-show-card.ui2-rar-${r}{--rar:var(--u2-${r})}`).join("\n")}
@media (max-width:359px){body.ui2 .ui2-show-card{padding:12px 14px calc(14px + env(safe-area-inset-bottom))}body.ui2 #levelGrid.ui2-path{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 8px}body.ui2 .ui2-stage{min-height:150px}body.ui2 .ui2-show h2{font-size:20px}body.ui2 .ui2-cats{grid-template-columns:repeat(2,1fr)}}
`;

/* ---------- shop: presentation view + purchase flow ---------- */
let UI2_ROW_KEY = null, UI2_MODE = "view", UI2_NOTE = "";
function ui2Rows() { try { return shopCatalog(); } catch (e) { return []; } }
function ui2FindRow(slot, id) { return ui2Rows().find(r => r.slot === slot && r.def.id === id) || null; }
function ui2Card(row) { try { return document.querySelector('#birdsGrid .shop-card[data-shop-id="' + CSS.escape(row.def.id) + '"][data-shop-slot="' + CSS.escape(row.slot) + '"]'); } catch (e) { return null; } }
function ui2Sheet() {
  let s = $("ui2Show"); if (s) return s;
  const host = $("birdsOv"); if (!host) return null;
  s = document.createElement("div"); s.id = "ui2Show"; s.className = "ui2-show"; s.hidden = true; s.setAttribute("role", "dialog"); s.setAttribute("aria-modal", "true");
  s.addEventListener("click", e => { if (e.target === s) ui2Close(); });
  s.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); ui2Close(); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !s.hidden) { e.stopPropagation(); ui2Close(); } }, true); /* focus is usually on <body>, so the sheet's own listener never sees Escape */
  host.appendChild(s); return s;
}
function ui2Price(row) { try { const rows = ui2Rows(); return shopCurrentPrice(row, shopDailyShelf(rows)); } catch (e) { return Number(row.def.cost) || 0; } }
function ui2Open(row) {
  const s = ui2Sheet(); if (!s || !row) return;
  const key = row.slot + ":" + row.def.id, fresh = key !== UI2_ROW_KEY || s.hidden;
  UI2_ROW_KEY = key; if (fresh) { UI2_MODE = "view"; UI2_NOTE = ""; }
  s.hidden = false; ui2Render(fresh);
}
function ui2Close() {
  const s = $("ui2Show"); if (!s || s.hidden) return;
  if (UI2_MODE === "confirm" && typeof SHOP_PENDING !== "undefined" && SHOP_PENDING) { const c = $("shopCancelBtn"); if (c) c.click(); }
  s.hidden = true; s.innerHTML = ""; UI2_ROW_KEY = null; UI2_MODE = "view";
  try { r3dShopDecorate($("birdsOv")); } catch (e) {}
}
function ui2Render(rebuildStage) {
  const s = $("ui2Show"); if (!s || s.hidden || !UI2_ROW_KEY) return;
  const [slot, id] = [UI2_ROW_KEY.slice(0, UI2_ROW_KEY.indexOf(":")), UI2_ROW_KEY.slice(UI2_ROW_KEY.indexOf(":") + 1)];
  const row = ui2FindRow(slot, id); if (!row) return ui2Close();
  const d = row.def, rar = shopRarity(row), owned = shopOwned(row), equipped = shopEquipped(row), cur = SHOP_CURRENCY(row.currency);
  const earnOnly = !!(d.prestige || d.secret || d.unlockCondition), price = ui2Price(row);
  const bal = cur === "F" ? SaveV2.getPrestigeFeathers() : SaveV2.getCoins();
  const name = (d.secret && !owned) ? "?" : shopName(row);
  let card = s.querySelector(".ui2-show-card");
  if (!card || rebuildStage) {
    s.innerHTML = '<div class="ui2-show-card"><button type="button" class="ui2-x" aria-label="' + ui2Esc(ui2T("ui2_close")) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>' +
      '<div class="ui2-stage"><div class="ui2-rays"></div><div class="ui2-floor"></div><div class="ui2-model" data-mood="' + ui2Mood(row) + '">' + ((d.secret && !owned) ? '<span class="species-sil" aria-hidden="true">?</span>' : shopPreviewMarkup(row, 220)) + "</div></div>" +
      '<div class="ui2-hint">' + ui2Esc(ui2T("ui2_hint")) + '</div><div class="ui2-info"></div></div>';
    card = s.querySelector(".ui2-show-card");
    card.querySelector(".ui2-x").addEventListener("click", () => { try { AudioFX.click(); } catch (e) {} ui2Close(); });
    const m = card.querySelector(".ui2-model [data-s3d]"); if (m) m.dataset.live = "1";
    ui2WireStage(card.querySelector(".ui2-stage"));
    try { r3dShopDecorate(s); } catch (e) {}
    s.setAttribute("aria-label", name);
  }
  card.className = "ui2-show-card ui2-rar-" + rar;
  const typeWord = (() => { try { return dwpTypeWord(row); } catch (e) { return ""; } })();
  const ico = (n, c) => { try { return dwIcon(n, c); } catch (e) { return ""; } };
  let gets = '<ul class="ui2-gets"><b>' + ui2Esc(ui2T("ui2_gets")) + "</b>" +
    "<li>" + ico("check") + ui2Esc(ui2T(earnOnly ? "ui2_get_earn" : "ui2_get_cosmetic")) + "</li><li>" + ico("check") + ui2Esc(ui2T("ui2_get_same")) + "</li><li>" + ico("check") + ui2Esc(ui2T("ui2_get_swap")) + "</li></ul>";
  let foot = "";
  if (owned) {
    foot = '<div class="ui2-state ok">' + ico("check") + ui2Esc(ui2T(equipped ? "ui2_equipped" : "ui2_owned")) + "</div>" +
      (equipped ? "" : '<div class="ui2-actions"><button type="button" class="ui2-primary" data-u2="equip">' + ui2Esc(ui2T("ui2_equip")) + "</button></div>");
  } else if (d.prestige) {
    let met = false; try { met = Econ.prestigeMet(d.prestige); } catch (e) {}
    foot = '<div class="ui2-state lock">' + ico("lock") + ui2Esc(shopCondition(row)) + "</div>" +
      '<div class="ui2-actions"><button type="button" class="ui2-primary" data-u2="claim"' + (met ? "" : " disabled") + ">" + ui2Esc(I18N.t(met ? "prestige_claim_btn" : "prestige_locked")) + "</button></div>";
  } else if (earnOnly) {
    foot = '<div class="ui2-state lock">' + ico("lock") + ui2Esc(shopCondition(row) || ui2T("ui2_locked")) + "</div>";
  } else {
    const curName = ui2T("ui2_cur_" + cur), can = bal >= price;
    foot = '<div class="ui2-price">' + ico(cur === "F" ? "feather" : "coin") + ui2Fmt(price) + " " + cur + " <small>" + ui2Esc(curName) + "</small></div>" +
      '<div class="ui2-bal' + (can ? "" : " short") + '">' + ui2Esc(can ? ui2T("ui2_after", { n: ui2Fmt(bal - price), c: cur }) : ui2T("ui2_short", { n: ui2Fmt(price - bal), c: cur })) + "</div>";
    if (UI2_MODE === "confirm" && typeof SHOP_PENDING !== "undefined" && SHOP_PENDING && SHOP_PENDING.id === d.id && SHOP_PENDING.slot === row.slot) {
      foot += '<div class="ui2-q">' + ui2Esc(ui2T("ui2_confirm_q", { name, n: ui2Fmt(SHOP_PENDING.price), cur: curName })) + "</div>" +
        '<div class="ui2-actions"><button type="button" class="ui2-secondary" data-u2="cancel">' + ui2Esc(ui2T("ui2_cancel")) + '</button><button type="button" class="ui2-primary" data-u2="confirm">' + ico(cur === "F" ? "feather" : "coin") + ui2Esc(ui2T("ui2_confirm")) + "</button></div>";
    } else {
      UI2_MODE = "view";
      foot += '<div class="ui2-actions"><button type="button" class="ui2-primary" data-u2="buy"' + (can ? "" : " disabled") + ">" + ico(cur === "F" ? "feather" : "coin") + ui2Esc(I18N.t("shop_buy_for", { n: ui2Fmt(price), c: cur })) + "</button></div>";
    }
  }
  if (UI2_NOTE) foot += '<div class="ui2-note" role="status">' + ui2Esc(UI2_NOTE) + "</div>";
  const info = card.querySelector(".ui2-info");
  info.innerHTML = '<span class="ui2-rarpill">' + ico(rar) + ui2Esc(I18N.t("shop_rarity_" + rar)) + "</span><h2>" + ui2Esc(name) + '</h2><div class="ui2-type">' + ui2Esc(typeWord) + "</div>" +
    (shopDesc(row) && !(d.secret && !owned) ? '<p class="ui2-desc">' + ui2Esc(shopDesc(row)) + "</p>" : "") + gets + foot;
  info.querySelectorAll("[data-u2]").forEach(b => b.addEventListener("click", () => ui2Act(b.dataset.u2, row)));
}
function ui2Act(a, row) {
  const card = ui2Card(row);
  if (a === "buy") { const b = card && card.querySelector(".shop-price"); if (!b || b.disabled) return; UI2_NOTE = ""; b.click(); UI2_MODE = "confirm"; return ui2Render(false); }
  if (a === "cancel") { const c = $("shopCancelBtn"); UI2_MODE = "view"; if (c) c.click(); else ui2Render(false); return; }
  if (a === "confirm") {
    const c = $("shopConfirmBtn"); if (!c) return; UI2_MODE = "view"; c.click();
    if (shopOwned(row)) { UI2_NOTE = ""; ui2Render(false); ui2Unlock(row); } else { UI2_NOTE = (typeof SHOP_LAST_NOTE === "string" ? SHOP_LAST_NOTE : ""); ui2Render(false); }
    return;
  }
  if (a === "equip") { const b = card && card.querySelector(".shop-equip"); if (b) b.click(); return ui2Render(false); }
  if (a === "claim") { const b = card && card.querySelector(".shop-claim"); if (b && !b.disabled) { b.click(); if (shopOwned(row)) ui2Unlock(row); } return ui2Render(false); }
}
function ui2Unlock(row) {
  const st = document.querySelector("#ui2Show .ui2-stage"); if (!st) return ui2Toast(row);
  const old = st.querySelector(".ui2-burst"); if (old) old.remove();
  const b = document.createElement("div"); b.className = "ui2-burst"; b.setAttribute("aria-hidden", "true");
  let rays = ""; for (let i = 0; i < 12; i++) rays += '<i style="--a:' + (i * 30) + 'deg"></i>';
  b.innerHTML = rays + '<span class="ui2-stamp">' + ui2Esc(ui2T("ui2_unlocked")) + "</span>"; st.appendChild(b);
  const m = st.querySelector(".ui2-model"); if (m && !ui2Rm()) { m.classList.remove("hop"); void m.offsetWidth; m.classList.add("hop"); }
  setTimeout(() => { try { b.remove(); } catch (e) {} }, 1000);
  const live = st.querySelector("[role=status]"); if (!live) { const r = document.createElement("span"); r.setAttribute("role", "status"); r.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"; r.textContent = ui2T("ui2_unlocked"); st.appendChild(r); }
}
function ui2Toast(row) {
  const host = $("birdsOv"); if (!host) return;
  const t = document.createElement("div"); t.className = "ui2-toast"; t.setAttribute("role", "status");
  t.innerHTML = (function () { try { return dwIcon("sparkburst"); } catch (e) { return ""; } })() + "<span>" + ui2Esc(ui2T("ui2_unlocked") + " " + shopName(row)) + "</span>";
  host.appendChild(t); setTimeout(() => { try { t.remove(); } catch (e) {} }, 1500);
}
function ui2WireStage(st) {
  if (!st) return; let x0 = null, moved = false;
  const sheet = $("ui2Show"), m = st.querySelector(".ui2-model");
  st.addEventListener("pointerdown", e => { x0 = e.clientX; moved = false; try { st.setPointerCapture(e.pointerId); } catch (er) {} });
  st.addEventListener("pointermove", e => { if (x0 == null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 6) moved = true; if (!moved || ui2Rm()) return; sheet.classList.add("drag"); m.style.setProperty("--ry", Math.max(-40, Math.min(40, dx / 2.5)).toFixed(1) + "deg"); });
  const end = () => { if (x0 == null) return; x0 = null; sheet.classList.remove("drag"); m.style.setProperty("--ry", "0deg");
    if (!moved && !ui2Rm()) { m.classList.remove("hop"); void m.offsetWidth; m.classList.add("hop"); try { AudioFX.click(); } catch (e) {} setTimeout(() => m.classList.remove("hop"), 480); } };
  st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end);
}
function ui2Collection() {
  const grid = $("birdsGrid"); if (!grid) return; let box = $("ui2Coll");
  if (SHOP_TAB !== "collection") { if (box) box.remove(); return; }
  const rows = ui2Rows().filter(r => !r.def.legacy); if (!rows.length) return;
  const cats = ["birds", "scarf", "hat", "trail", "effect", "theme"].map(c => { const rs = rows.filter(r => r.category === c), o = rs.filter(shopOwned).length; return { c, n: rs.length, o }; }).filter(x => x.n);
  const n = cats.reduce((a, x) => a + x.n, 0), o = cats.reduce((a, x) => a + x.o, 0), pct = n ? Math.round(o / n * 100) : 0;
  if (!box) { box = document.createElement("div"); box.id = "ui2Coll"; box.className = "ui2-coll"; }
  if (box.nextElementSibling !== grid) grid.parentNode.insertBefore(box, grid);
  box.innerHTML = "<h3>" + ui2Esc(ui2T("ui2_coll_title")) + "<small>" + pct + " %</small></h3>" + '<div class="ui2-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + o + '"><i style="width:' + pct + '%"></i></div>' +
    "<p>" + ui2Esc(ui2T("ui2_coll_total", { a: o, b: n })) + (n - o > 0 ? " · " + ui2Esc(ui2T("ui2_coll_left", { n: n - o })) : "") + '</p><div class="ui2-cats">' +
    cats.map(x => '<div class="ui2-cat' + (x.o === x.n ? " full" : "") + '"><b>' + (function () { try { return dwIcon(x.c); } catch (e) { return ""; } })() + ui2Esc(I18N.t("shop_tab_" + x.c)) + '</b><div class="ui2-bar"><i style="width:' + Math.round(x.o / x.n * 100) + '%"></i></div>' + x.o + " / " + x.n + "</div>").join("") + "</div>";
}

/* ---------- level select: illustrated worlds + winding path ---------- */
const UI2_WORLD_PAL = {
  meadow: { sky: ["#8fd3ff", "#d9f2ff"], far: "#7fb98a", mid: "#58a65c", near: "#3f8d45", water: "#5bb8e8", extra: "houses" },
  tropic: { sky: ["#5fd0e6", "#c8f4ff"], far: "#3fb3a5", mid: "#2f9c7c", near: "#e6c98a", water: "#2bb0d6", extra: "palms" },
  sunset: { sky: ["#ff9a6a", "#ffd59a"], far: "#c4637a", mid: "#9d4c6e", near: "#d98b4a", water: "#e88b72", extra: "cliffs" },
  winter: { sky: ["#a9c9f0", "#eaf4ff"], far: "#d7e6f7", mid: "#b8cfe8", near: "#ffffff", water: "#8fb7de", extra: "pines" },
  magic: { sky: ["#3a2a7a", "#8a5cc4"], far: "#5b3d9e", mid: "#432c86", near: "#2d1f66", water: "#7d6cf0", extra: "crystals" }
};
function ui2WorldArt(id) {
  const p = UI2_WORLD_PAL[id] || UI2_WORLD_PAL.meadow; let ex = "";
  if (p.extra === "houses") ex = [[60, 118, "#e85d4a"], [86, 122, "#f2b33d"], [298, 116, "#e85d4a"]].map(([x, y, c]) => '<rect x="' + x + '" y="' + y + '" width="18" height="13" fill="#fff6e6"/><path d="M' + (x - 3) + " " + y + "l12-10 12 10z\" fill=\"" + c + '"/><rect x="' + (x + 7) + '" y="' + (y + 6) + '" width="4" height="7" fill="#7a4a2a"/>').join("") + '<g fill="#2f7a36"><circle cx="130" cy="122" r="9"/><circle cx="142" cy="126" r="7"/><circle cx="270" cy="124" r="8"/></g>';
  if (p.extra === "palms") ex = [70, 300, 330].map(x => '<path d="M' + x + ' 140q2-22 6-34" stroke="#7a5a2a" stroke-width="4" fill="none"/><g fill="#2f9c5c"><ellipse cx="' + (x + 14) + '" cy="104" rx="14" ry="4"/><ellipse cx="' + (x - 2) + '" cy="104" rx="14" ry="4"/></g>').join("");
  if (p.extra === "cliffs") ex = '<circle cx="300" cy="60" r="26" fill="#ffe08a" opacity=".9"/><path d="M0 120l40-30 30 20 0 60H0z" fill="#7a3a52"/>';
  if (p.extra === "pines") ex = [40, 62, 300, 330, 352].map((x, i) => '<path d="M' + x + " " + (128 - i % 2 * 6) + "l10-30 10 30z\" fill=\"#2f6b5a\"/>").join("");
  if (p.extra === "crystals") ex = '<g fill="#b8a4ff" opacity=".85"><path d="M60 140l8-34 8 34z"/><path d="M300 140l10-44 10 44z"/><path d="M322 140l6-24 6 24z"/></g><g fill="#fff"><circle cx="40" cy="30" r="1.6"/><circle cx="120" cy="18" r="1.2"/><circle cx="250" cy="40" r="1.6"/><circle cx="340" cy="22" r="1.2"/></g>';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 190" preserveAspectRatio="xMidYMin slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + p.sky[0] + '"/><stop offset="1" stop-color="' + p.sky[1] + '"/></linearGradient>' +
    '<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#131c44" stop-opacity="0"/><stop offset="1" stop-color="#131c44"/></linearGradient></defs>' +
    '<rect width="390" height="190" fill="url(#s)"/><rect width="390" height="190" fill="#0c1330" opacity=".42"/><path d="M0 100l50-40 40 25 55-50 60 45 45-30 70 40 70-35v145H0z" fill="' + p.far + '" opacity=".75"/>' +
    '<path d="M0 125q60-30 120-8t130-6 140 4v75H0z" fill="' + p.mid + '"/><path d="M150 150q60-14 120 0t120-4v44H150z" fill="' + p.water + '" opacity=".85"/>' + ex +
    '<path d="M0 150q80-18 160 2t230-6v44H0z" fill="' + p.near + '" opacity=".9"/><rect y="70" width="390" height="120" fill="url(#f)"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
function ui2LevelPath() {
  const g = $("levelGrid"); if (!g) return; const ov = $("levelsOv"), card = ov && ov.querySelector(".card");
  if (card && ov.dataset.world) card.style.setProperty("--u2-world-art", ui2WorldArt(ov.dataset.world));
  g.classList.add("ui2-path");
  const tiles = [...g.querySelectorAll(".lv-tile")]; if (!tiles.length) return;
  tiles.forEach(t => { t.style.gridRow = ""; t.style.gridColumn = ""; }); /* clear old placement first, else explicit columns from a wider layout keep extra tracks after a resize */
  const cols = Math.max(1, getComputedStyle(g).gridTemplateColumns.split(" ").filter(Boolean).length);
  tiles.forEach((t, i) => { const r = Math.floor(i / cols), c = r % 2 ? cols - 1 - (i % cols) : i % cols; t.style.gridRow = String(r + 1); t.style.gridColumn = String(c + 1); t.classList.toggle("ui2-mile", (i + 1) % 10 === 0);
    if ((i + 1) % 10 === 0 && !t.dataset.u2mile) { t.dataset.u2mile = "1"; t.setAttribute("aria-label", (t.getAttribute("aria-label") || "") + " · " + ui2T("ui2_mile")); } });
  requestAnimationFrame(() => {
    const gb = g.getBoundingClientRect(); if (!gb.width) return;
    const pts = tiles.map(t => { const b = t.getBoundingClientRect(); return [b.left - gb.left + b.width / 2 + g.scrollLeft, b.top - gb.top + b.height / 2 + g.scrollTop]; });
    let lastDone = -1; tiles.forEach((t, i) => { if (t.classList.contains("done") || t.classList.contains("current")) lastDone = i; });
    const pl = a => a.map(p => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ");
    let svg = g.querySelector("svg.ui2-trail"); if (!svg) { svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "ui2-trail"); svg.setAttribute("aria-hidden", "true"); g.prepend(svg); }
    svg.setAttribute("width", g.scrollWidth); svg.setAttribute("height", g.scrollHeight);
    svg.innerHTML = '<polyline points="' + pl(pts) + '" fill="none" stroke="rgba(220,230,255,.42)" stroke-width="6" stroke-dasharray="1 11" stroke-linecap="round" stroke-linejoin="round"/>' +
      (lastDone > 0 ? '<polyline points="' + pl(pts.slice(0, lastDone + 1)) + '" fill="none" stroke="#ffcf4a" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>' : "");
    const old = g.querySelector(".ui2-pin"); if (old) old.remove();
    const ci = tiles.findIndex(t => t.classList.contains("current"));
    if (ci >= 0) { const pin = document.createElement("span"); pin.className = "ui2-pin"; pin.textContent = ui2T("ui2_here"); const b = tiles[ci].getBoundingClientRect(); pin.style.left = pts[ci][0] + "px"; pin.style.top = (b.top - gb.top + g.scrollTop - 6) + "px"; pin.setAttribute("aria-hidden", "true"); g.appendChild(pin); }
  });
}

/* ---------- results ---------- */
function ui2Count(el) { if (!el) return; const n = parseInt(el.textContent, 10); el.classList.remove("ui2-count"); if (!isFinite(n) || n <= 0 || ui2Rm()) return; el.style.setProperty("--u2to", String(n)); void el.offsetWidth; el.classList.add("ui2-count"); }
function ui2Ribbon(card, after, on) {
  if (!card) return; let r = card.querySelector(".ui2-ribbon"); if (!on) { if (r) r.remove(); return; }
  if (!r) { r = document.createElement("div"); r.className = "ui2-ribbon"; r.setAttribute("role", "status"); } r.textContent = ui2T("ui2_new_record");
  if (after && after.parentNode) after.parentNode.insertBefore(r, after.nextSibling); else card.prepend(r);
}
function ui2Feathers(card) {
  if (!card || ui2Rm()) return; const old = card.querySelector(".ui2-feathers"); if (old) old.remove();
  const f = document.createElement("div"); f.className = "ui2-feathers"; f.setAttribute("aria-hidden", "true"); let h = "";
  for (let i = 0; i < 6; i++) { const a = -150 + i * 60; h += '<i style="--x:' + Math.round(Math.cos(a * Math.PI / 180) * 70) + "px;--y:" + Math.round(40 + Math.abs(Math.sin(a)) * 50) + "px;--r:" + (i % 2 ? 160 : -140) + "deg;--d:" + i * 40 + 'ms"></i>'; }
  f.innerHTML = h; card.style.position = card.style.position || "relative"; card.appendChild(f); setTimeout(() => { try { f.remove(); } catch (e) {} }, 1500);
}
function ui2AfterOver() {
  const ov = $("overOv"); if (!ov || ov.hidden) return; const card = ov.querySelector(".card");
  ui2Count($("overScore"));
  const best = $("overBest"), nb = I18N.t("new_best").trim(); ui2Ribbon(card, $("overTitle"), !!(best && nb && best.textContent.indexOf(nb) >= 0));
  const oe = $("overEarned"); if (oe && !oe.hidden && !oe.querySelector("svg")) { try { oe.insertAdjacentHTML("afterbegin", dwIcon("coin")); } catch (e) {} }
  ui2Feathers(card);
}
function ui2AfterClear() {
  const ov = $("clearOv"); if (!ov || ov.hidden) return;
  ui2Count($("clearScore"));
}

/* ---------- daily ---------- */
function ui2Daily() {
  const g = $("dailyGrid"); if (!g) return; const cards = g.querySelectorAll(".daycard");
  cards.forEach((c, i) => { const r = c.querySelector(".dayreward"); if (r && r.innerHTML.indexOf("\u{1FA99}") >= 0) { try { r.innerHTML = r.innerHTML.replace("\u{1FA99}", dwIcon("coin")); } catch (e) {} } });
  const last = cards[cards.length - 1]; if (last && cards.length === 7) { last.classList.add("ui2-big"); if (!last.querySelector(".ui2-bigtag")) last.insertAdjacentHTML("afterbegin", '<span class="ui2-bigtag">' + ui2Esc(ui2T("ui2_big_day")) + "</span>"); }
}
function ui2CoinFly(from) {
  if (!from || ui2Rm()) return; const fb = from.getBoundingClientRect();
  const target = document.querySelector("#menuCoinChip, #birdsBal .shop-bal-chip, .dw2-chip, #hudCoins") || null; const tb = target && target.getClientRects().length ? target.getBoundingClientRect() : { left: innerWidth - 60, top: 20, width: 20, height: 20 };
  for (let i = 0; i < 6; i++) {
    const c = document.createElement("span"); c.className = "ui2-fly"; c.setAttribute("aria-hidden", "true");
    try { c.innerHTML = dwIcon("coin"); } catch (e) {}
    const x0 = fb.left + fb.width / 2 - 13 + (i - 2.5) * 14, y0 = fb.top + fb.height / 2 - 13;
    c.style.left = x0 + "px"; c.style.top = y0 + "px"; c.style.setProperty("--x", (tb.left + tb.width / 2 - 13 - x0) + "px"); c.style.setProperty("--y", (tb.top + tb.height / 2 - 13 - y0) + "px"); c.style.setProperty("--d", i * 50 + "ms");
    document.body.appendChild(c); setTimeout(() => { try { c.remove(); } catch (e) {} }, 1100);
  }
}

/* ---------- leaderboards (modes) ---------- */
function ui2AvColor(name) { let h = 0; for (const ch of String(name)) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return "hsl(" + (h % 360) + " 55% 45%)"; }
function ui2Boards(root) {
  root.querySelectorAll(".mo-lb li").forEach(li => {
    const rk = li.querySelector(".mo-rk"), nm = li.querySelector(".mo-nm"); if (!rk || !nm || li.querySelector(".ui2-av")) return;
    const m = /\br(\d+)\b/.exec(rk.className), r = m ? Number(m[1]) : 0; if (r >= 1 && r <= 3) li.classList.add("ui2-top" + r);
    const label = (nm.firstChild && nm.firstChild.nodeType === 3 ? nm.firstChild.nodeValue : nm.textContent).trim();
    const av = document.createElement("span"); av.className = "ui2-av"; av.setAttribute("aria-hidden", "true"); av.style.setProperty("--av", li.classList.contains("me") ? "#e08a12" : ui2AvColor(label));
    av.textContent = (label.replace(/[^\p{L}\p{N}]/gu, "").charAt(0) || "?").toUpperCase();
    if (r >= 1 && r <= 3) try { av.insertAdjacentHTML("beforeend", dwIcon("star")); } catch (e) {}
    rk.after(av);
  });
}

/* ---------- wiring ---------- */
if (UI2_ON) {
  document.body.classList.add("ui2");
  const st = document.createElement("style"); st.id = "ui2Css"; st.textContent = UI2_CSS; document.head.appendChild(st);
  const _u2RenderShop = renderShop;
  renderShop = function () { const r = _u2RenderShop.apply(this, arguments); try { ui2Collection(); ui2Render(false); } catch (e) { try { console.warn("ui2", e); } catch (e2) {} } return r; };
  const bo = $("birdsOv");
  if (bo) bo.addEventListener("click", e => {
    const t = e.target; if (!t || !t.closest || t.closest("#ui2Show")) return;
    const card = t.closest("#birdsGrid .shop-card"), shelf = t.closest(".shop-shelf-item");
    if (card && !t.closest("button")) { const row = ui2FindRow(card.dataset.shopSlot, card.dataset.shopId); if (row) setTimeout(() => ui2Open(row), 0); }
    else if (shelf && shelf.dataset.shopId) { const row = ui2FindRow(shelf.dataset.shopSlot, shelf.dataset.shopId); if (row) setTimeout(() => ui2Open(row), 0); }
  }, false);
  const cb = $("shopConfirmBtn");
  if (cb) cb.addEventListener("click", () => { const s = $("ui2Show"); if (s && !s.hidden) return; const p = typeof SHOP_PENDING !== "undefined" && SHOP_PENDING ? Object.assign({}, SHOP_PENDING) : null;
    if (p) setTimeout(() => { const row = ui2FindRow(p.slot, p.id); if (row && shopOwned(row)) ui2Toast(row); }, 0); }, true);
  const _u2OpenBirds = openBirds; openBirds = function () { try { ui2Close(); } catch (e) {} return _u2OpenBirds.apply(this, arguments); };
  const _u2Back = backBirds; backBirds = function () { try { ui2Close(); } catch (e) {} return _u2Back.apply(this, arguments); };
  const _u2Lv = renderLevelGrid; renderLevelGrid = function () { const r = _u2Lv.apply(this, arguments); try { ui2LevelPath(); } catch (e) {} return r; };
  const lo = $("levelsOv"); if (lo) { let lw = 0; new ResizeObserver(() => { const w = lo.getBoundingClientRect().width; if (!lo.hidden && w && w !== lw) { lw = w; try { ui2LevelPath(); } catch (e) {} } }).observe(lo); }
  const _u2Over = showGameOver; showGameOver = function () { const r = _u2Over.apply(this, arguments); try { ui2AfterOver(); } catch (e) {} return r; };
  const _u2Clear = showClearPanel; showClearPanel = function () { const r = _u2Clear.apply(this, arguments); try { ui2AfterClear(); } catch (e) {} return r; };
  const _u2Daily = renderDaily; renderDaily = function () { const r = _u2Daily.apply(this, arguments); try { ui2Daily(); } catch (e) {} return r; };
  const dc = $("dailyClaimBtn"); if (dc) dc.addEventListener("click", () => { try { ui2CoinFly(dc); } catch (e) {} }, true);
  const watchMo = mo => { const obs = new MutationObserver(() => { try { ui2Boards(mo); } catch (e) {} }); obs.observe(mo, { childList: true }); ui2Boards(mo); };
  const m0 = document.getElementById("moOv"); if (m0) watchMo(m0);
  else { const bodyObs = new MutationObserver(() => { const m = document.getElementById("moOv"); if (m) { bodyObs.disconnect(); watchMo(m); } }); bodyObs.observe(document.body, { childList: true }); }
  window.UI2 = { on: true, open: (slot, id) => ui2Open(ui2FindRow(slot, id)), close: ui2Close, levelPath: ui2LevelPath, onForce: id => { if (id === "overOv") ui2AfterOver(); if (id === "clearOv") ui2AfterClear(); } };
} else { window.UI2 = { on: false }; }
/* ---------- hinder-spawn (Phase 0: Director i src/obstacles.js) ----------
   All gameplay-slump går via RNG-strömmen (seedad per försök).
   Samma seed ⇒ samma hinderföljd (replays, dagliga utmaningar). */
const PIPE_W = 78, CAP_H = 34, CAP_OV = 6;

/* ============================================================
   UPPDATERING
   ============================================================ */
function update(dt) {
  S.time += dt;
  if (S.envBlend < 1) S.envBlend = Math.min(1, S.envBlend + dt / 1.6); // mjuk världsövertoning
  if (S.flapLock > 0) S.flapLock -= dt;
  if (S.shakeT > 0) { S.shakeT -= dt; if (S.shakeT <= 0) S.shake = 0; }

  // moln driver alltid (levande meny-bakgrund)
  for (const cl of S.clouds) {
    cl.x -= (cl.v + (S.state === "playing" ? S.cfg.speed * 0.06 : 4)) * dt;
    if (cl.x < -160) { cl.x = S.W + rand(0, 120); cl.y = rand(30, 300); }
  }
  for (const cl of S.cloudsFront) {
    cl.x -= (cl.v + (S.state === "playing" ? S.cfg.speed * 0.12 : 8)) * dt;
    if (cl.x < -240) { cl.x = S.W + rand(0, 160); cl.y = rand(140, 440); }
  }
  updateAmbient(dt);

  // partiklar + popups alltid
  for (let i = S.particles.length - 1; i >= 0; i--) {
    const p = S.particles[i];
    p.t += dt;
    if (p.t >= p.life) { S.particles.splice(i, 1); continue; }
    p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
    if (p.kind === "bit" || p.kind === "conf") p.vy += 900 * dt;
    if (p.rot != null) p.rot += p.vr * dt;
  }
  if (window.FeedbackFX) FeedbackFX.update(dt);
  else {
    for (let i = S.popups.length - 1; i >= 0; i--) {
      const p = S.popups[i];
      p.t += dt; p.y -= 46 * dt;
      if (p.t > 0.9) S.popups.splice(i, 1);
    }
  }

  if (S.state === "menu" || S.state === "gameover") {
    S.camX += 40 * dt;
    S.bird.y = S.H * 0.44 + Math.sin(S.time * 2.2) * 10;
    S.bird.wing += dt * 7;
    return;
  }
  if (S.state === "paused" || S.state === "gameover") return;

  if (S.state === "ready") {
    S.camX += 45 * dt;
    S.bird.y = S.H * 0.44 + Math.sin(S.time * 3) * 8;
    S.bird.wing += dt * 9;
    S.bird.rot = lerp(S.bird.rot, 0, dt * 8);
    return;
  }

  if (S.state === "clear") {
    S.clearT += dt;
    S.camX += S.cfg.speed * 0.5 * dt;
    S.bird.y += Math.sin(S.time * 4) * 20 * dt;
    S.bird.wing += dt * 14;
    S.bird.rot = lerp(S.bird.rot, -0.15, dt * 5);
    for (const p of S.pipes) p.x -= S.cfg.speed * 0.5 * dt;
    if (S.runMode === "daily") { if (S.clearT > 1.35 && courseOv && courseOv.hidden) Daily.open(); }
    else if (S.runMode === "event") { const eov = $("eventOv"); if (S.clearT > 1.35 && eov && eov.hidden) Events.over(true); }
    else if (S.runMode === "hardcore") { const hov = $("hardcoreOv"); if (S.clearT > 1.35 && hov && hov.hidden) Hardcore.over(true); }
    else if (S.clearT > 1.35 && clearOv.hidden) showClearPanel();
    return;
  }

  if (S.state === "dying") {
    updateCrashMarks(dt); // visuell fall mot marken; påverkar aldrig fysik eller replay-hash
    S.deathT += dt;
    S.bird.vy = Math.min(S.bird.vy + TUNE.gravity * dt, SIMC.PHYS.DEATH_MAX_VY);
    S.bird.y += S.bird.vy * dt;
    S.bird.rot = lerp(S.bird.rot, Math.PI / 2, dt * 6);
    S.bird.wing += dt * 3;
    const gy = S.H - S.groundH;
    if (S.bird.y >= gy - 12) {
      S.bird.y = gy - 12;
      // storomg.3: in 3D the card waits ~0.4 s longer so the crash splash + feathers are seen first (presentation only)
      if (S.deathT > (R3D.active ? 0.75 : 0.35) && overOv.hidden) showGameOver();
    } else if (S.deathT > (R3D.active ? 1.8 : 1.4) && overOv.hidden) showGameOver();
    return;
  }

  if (S.state === "countdown") { // A8: fryst värld under 3-2-1
    S.countdownT -= dt;
    if (S.countdownT <= 0) { S.state = "playing"; LIVE_ACC.acc = 0; hideCountdown(); AudioFX.countdown({ n: 0 }); }
    else showCountdownNum(Math.ceil(S.countdownT));
    return;
  }
  // ---- playing (Gate B: fast tidssteg via ackumulator — samma kod som Sim) ----
  SIMC.accumulate(LIVE_ACC, dt); // shed: slow-mo i stället för spiral (acc ≤ STEP × 5) — B-10: src/sim-core.js
  SIMC.drain(LIVE_ACC, () => S.state === "playing", stepPlaying); // högst 5 fasta steg per bildruta
}

/* Ett fysiksteg. Live: N anrop per frame via ackumulator (fast STEP).
   Sim/test: N anrop med fast dt (1/120) ⇒ fullt reproducerbart. */
function stepPlaying(dt) {
  const c = S.cfg;
  S.ptime += dt; // fysiktid — enda tiden som hashas (visuell S.time är fri)
  if (!S.simMode) S.liveStep = (S.liveStep | 0) + 1; // idea 5 / E2: physics-step counter for receipts (not hashed)
  // Gate B testhake: policystyrd flax per fysiksteg (samma kodväg live + Sim).
  // A4 (audit B P0-2): finns BARA i dev (källfiler) och testbygget; tools/build.mjs tar bort blocket i
  // produktion och Perchance-paketet (och vägrar bygga om något blir kvar).
  if (!S.simMode && !tutorial.hidden && (S.score >= 3 || S.time - (S.playStartT || 0) > 8)) tutorial.hidden = true;
  // A1: ramp kapas vid målet (identiskt i adventure; overdrive behåller maxfart i stället för att tappa 13 %)
  const speed = SIMC.rampSpeed(c, S.score);
  S.curSpeed = speed; // A6: tajminghinder (sten) planerar mot aktuell fart
  const markAdvance = speed * dt;
  S.camX += markAdvance;
  if (!S.simMode) advanceCrashMarkDistance(markAdvance); // live visual-only; never mutated by isolated Sim runs

  // 1) scrolla + uppdatera hinder (ob.t driver alla tajmingfaser deterministiskt)
  SIMC.advanceObstacles(S, speed, dt);

  // 2) vindkraft: zoner som överlappar fågeln i x-led adderar acceleration
  const windA = SIMC.windAccel(S); // + Sky-termik när THERMALS_ON (samma summa ⇒ Sim = live)

  // 3) fågel
  SIMC.integrateBird(S.bird, windA, dt, TUNE); // gravitation + vind, maxfall, position
  S.bird.wing += dt * (S.bird.vy < 0 ? 22 : 12);
  const targetRot = clamp(S.bird.vy / 700, -0.45, 1.35);
  S.bird.rot = lerp(S.bird.rot, targetRot, Math.min(1, dt * (S.bird.vy < 0 ? 18 : 8)));

  SIMC.clampCeiling(S.bird); // takspärr (efter rot ⇒ rot ser vy före spärren, som tidigare)

  // 4) spawn via Director (seedad sekvens — samma seed ⇒ samma hinder)
  const coinSpawnLen = S.pipes.length, coinSpawnCount = S.spawnCount | 0;
  const previousObstacle = S.pipes.length ? S.pipes[S.pipes.length - 1] : null;
  SIMC.maybeSpawn(S);
  const newObstacles = S.pipes.slice(coinSpawnLen);
  if (!S.simMode && window.PlacedCoins) {
    if ((S.spawnCount | 0) !== coinSpawnCount) PlacedCoins.onSpawn(S, newObstacles);
    PlacedCoins.update();
  }
  if ((S.spawnCount | 0) !== coinSpawnCount && window.Creeps)
    Creeps.onSpawn(S, newObstacles, previousObstacle, window.PlacedCoins ? PlacedCoins.list : []);
  if (window.Creeps) Creeps.update(dt, S, speed); // separate presentation/collection layer; never enters S/hash
  // A5 (P1-1): nästa hinder skapas när det senaste når högerkanten (+90 px marginal) och placeras
  // exakt cfg.spacing (± var) efter det — utanför bild, så det konfigurerade avståndet gäller.

  // 5) poäng vid passage
  for (const ob of S.pipes) {
    if (SIMC.isPassed(ob, S.bird)) {
      ob.passed = true;
      S.score++;
      if (S.runMode === "daily") Daily.onPassed(ob);
      if (S.runMode === "hardcore" && !S.simMode) Hardcore.onPassed();
      if (!S.simMode) {
        updateHUD();
        if (window.FeedbackFX) FeedbackFX.pass();
        else { AudioFX.score(); S.popups.push({ x: ob.x + ob.w / 2, y: ob.gapY - ob.gap / 2 - 14, t: 0, txt: "+1" }); }
        sparkle(S.bird.x + 30, S.bird.y - 20);
        if (S.runMode !== "scout") Econ.awardPipe(); // Gate D: även endless ger fjädrar; E9: träning ger inga
        if (S.runMode === "endless" && S.score > 0 && S.score % 25 === 0) {
          if (window.FeedbackFX) FeedbackFX.milestone(S.score + "!");
          else S.popups.push({ x: S.W / 2, y: S.H * 0.3, t: 0, txt: S.score + "!" });
          AudioFX.milestone();
        }
      }
      if (S.runMode === "endless") { refreshEndless(); if (!S.simMode) updateHUD(); }
      else if (S.runMode === "scout" && S.score >= c.target) { Scout.finish(); return; } // E9: practice — no clear/rewards
      else if (!S.overdrive && S.score >= c.target) { levelClear(); return; }
    }
  }
  SIMC.cullObstacles(S);

  // 6) kollision (förlåtande hitbox; varje familj definierar sin egen)
  const br = SIMC.PHYS.BIRD_R;
  const groundY = SIMC.groundY(S);
  if (S.runMode === "scout") { Scout.collide(br, groundY); return; } // E9: non-lethal practice
  if (SIMC.hitsGround(S.bird, br, groundY)) { S.bird.y = groundY - br; gameOver(true); return; }
  if (SIMC.hitsObstacle(S, br)) { gameOver(false); return; }
  if (!S.simMode) AudioFX.nearStep(br); // v2 audio near-miss (live only, after collisions ⇒ never on the death frame; not hashed)
  if (S.runMode === "daily") Daily.track(br); // near-miss marks for the share squares (render/share only)
  if (!S.simMode) {
    try { if (window.GapsSocial) GapsSocial.sample(S.bird.y, S.score); } catch (e) {}
    try {
      if (window.GapsHaptics) {
        for (const ob of S.pipes) {
          if (ob._ghNear || !ob.passed) continue;
          ob._ghNear = 1;
          const c = (ob._aclr != null ? ob._aclr : ob._clr);
          if (c != null && c > 0 && c < 8) GapsHaptics.play("near");
        }
      }
    } catch (e) {}
  }
}

function updateAmbient(dt) {
  const kind = S.world.ambient;
  for (const a of S.ambient) {
    if (kind === "snow") { a.y += (a.sp + 30) * dt; a.x += Math.sin(S.time * 1.5 + a.ph) * 22 * dt; if (a.y > S.H) { a.y = -6; a.x = Math.random() * S.W; } }
    else if (kind === "petals" || kind === "pollen") { a.x -= (14 + a.sp * 0.4) * dt; a.y += Math.sin(S.time * 2 + a.ph) * 14 * dt - 6 * dt; if (a.x < -8) { a.x = S.W + 6; a.y = Math.random() * S.H; } }
    else if (kind === "fireflies" || kind === "sparkle") { a.x += Math.sin(S.time * 0.9 + a.ph) * 16 * dt; a.y += Math.cos(S.time * 0.7 + a.ph) * 12 * dt; }
    else { a.x -= 12 * dt; }
  }
}

/* ============================================================
   RENDER
   ============================================================ */
const _zenith = { k: null, g: null };
const _skyG = { k: null, g: null };
function render() {
  try { Finale.frame(); } catch (e) {} // PRES: målgång/final (presentation only)
  if (R3D.active && r3dRender()) return; // B-11: 3D render path (off by default; 2D below is unchanged)
  const w = S.W, h = S.H;
  // bälte-och-hängslen: fyll hela canvasen (ifall logisk H klippts)
  const offX = S.offX || 0;
  const topCol = skyTopColor();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = topCol;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(S.scale, 0, 0, S.scale, 0, 0);
  ctx.translate(offX, -S.camY); // Gate B: bottenankrad kamera (logiska koordinater); A2: centrerad i x
  // A2 (P1-2): extra himmel ovanför planen fortsätter miljöns ÖVERSTA himmelsfärg (förut: platt
  // bottenfärg ⇒ synligt band). Mjuk zenit-ton uppåt.
  if (S.camY < 0) {
    // A9: gradienten cachas per (färg, kamera) i stället för att skapas varje bildruta
    const zk = topCol + "|" + Math.round(S.camY);
    if (_zenith.k !== zk) {
      const zg = ctx.createLinearGradient(0, S.camY - 40, 0, -30);
      zg.addColorStop(0, shadeHex(topCol, -0.18));
      zg.addColorStop(1, topCol);
      _zenith.k = zk; _zenith.g = zg;
    }
    ctx.fillStyle = _zenith.g;
  } else ctx.fillStyle = topCol;
  ctx.fillRect(-40 - offX, S.camY - 40, w + 80 + 2 * offX, S.viewH + 80);

  // screen shake
  if (S.shake > 0) {
    const m = S.shake * (S.shakeT > 0 ? S.shakeT / 0.45 : 0);
    ctx.translate(rand(-m, m), rand(-m, m));
  }

  // premiumsceneri eller klassisk bakgrund (samma hinder/rör oavsett)
  if (window.Worlds && Worlds.isPremium(S.envId)) {
    Worlds.drawBackground(ctx, S, w, h);
    try { Finale.drawSkyTint(ctx, w); } catch (e) {}
    drawScarfTrail();
    drawObstacles(w, h);
    try { Finale.draw(ctx); } catch (e) {}
    if (window.PlacedCoins) PlacedCoins.draw(ctx);
    if (window.Creeps) Creeps.draw(ctx, S);
    Worlds.drawForeground(ctx, S, w, h);
  } else {
    drawSky(w, h);
    drawSun(w, h);
    drawLightRays(w, h);
    drawDistantBirds(w);
    drawCloudsBehind();
    drawMountains(w, h);
    drawHills(w, h);
    drawTrees(w, h);
    if (VFIX_R) drawCloudsFront(); // v0.9 vfix: front clouds now sit BEHIND the obstacles (never veil a pipe edge)
    try { Finale.drawSkyTint(ctx, w); } catch (e) {}
    drawScarfTrail();
    drawObstacles(w, h);
    try { Finale.draw(ctx); } catch (e) {}
    if (window.PlacedCoins) PlacedCoins.draw(ctx);
    if (window.Creeps) Creeps.draw(ctx, S);
    if (!VFIX_R) drawCloudsFront();
    drawGround(w, h);
    drawForeground(w, h);
  }
  drawAmbientFront(w, h);
  drawCrashMarks();
  try { if (window.GapsSocial) GapsSocial.draw(ctx, S); } catch (e) {}
  try { if (window.DWModesDraw) DWModesDraw(ctx, S); } catch (e) {} // spellägen (?modes=1 only)
  drawBird();
  drawParticles();
  drawPopups();
  drawLighting(w, h);
  // A2: sidomarginaler (bredare skärm än planen) maskas — hinder spawnar utanför planen och får inte synas
  if (offX > 0.5) {
    ctx.fillStyle = "rgba(10,14,32,0.92)";
    ctx.fillRect(-offX - 2, S.camY - 2, offX + 2, S.viewH + 4);
    ctx.fillRect(w, S.camY - 2, offX + 2, S.viewH + 4);
  }
}
/* A2: miljöns översta himmelsfärg (premiumscen via Worlds.skyTop, annars klassisk palett). */
function skyTopColor() {
  try { if (window.Worlds && Worlds.skyTop && Worlds.isPremium(S.envId)) { const c = Worlds.skyTop(S.envId); if (c) return c; } } catch (e) {}
  return S.world.sky[0];
}
function shadeHex(hex, f) {
  const n = parseInt(String(hex).slice(1, 7), 16);
  if (!Number.isFinite(n)) return hex;
  const ch = s => { const v = (n >> s) & 255; return Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f); };
  return "rgb(" + ch(16) + "," + ch(8) + "," + ch(0) + ")";
}

function skyGradient(w, h) {
  const cols = S.world.sky, k = cols.join(",") + "|" + h; // A9: cachad
  if (_skyG.k === k) return _skyG.g;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c));
  _skyG.k = k; _skyG.g = g;
  return g;
}
function drawSky(w, h) {
  ctx.fillStyle = skyGradient(w, h);
  ctx.fillRect(-30, S.camY - 30, w + 60, S.viewH + 60); // täck hela den synliga kameraremsan
  if (S.worldKey === "magic" || S.worldKey === "sunset") drawStars(w, h);
}
function drawStars(w, h) {
  ctx.save();
  const n = S.worldKey === "magic" ? 90 : 30;
  for (let i = 0; i < n; i++) {
    const x = hash(i * 3.7) * w, y = hash(i * 9.1) * h * 0.55;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(S.time * 1.4 + i));
    ctx.globalAlpha = (S.worldKey === "magic" ? 0.9 : 0.4) * tw;
    ctx.fillStyle = "#fff";
    const s = hash(i * 5.3) * 1.8 + 0.6;
    ctx.fillRect(x, y, s, s);
  }
  ctx.restore();
  // norrsken för magi
  if (S.worldKey === "magic") {
    ctx.save();
    ctx.globalAlpha = 0.22 + 0.08 * Math.sin(S.time * 0.8);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#00ffcc"); g.addColorStop(0.5, "#7df9ff"); g.addColorStop(1, "#ff6ec7");
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 12) {
      const y = 120 + Math.sin(x * 0.02 + S.time * 0.7) * 26 + Math.sin(x * 0.05 - S.time * 0.4) * 10;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    for (let x = w; x >= 0; x -= 12) {
      const y = 190 + Math.sin(x * 0.02 + S.time * 0.7) * 26;
      ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
function drawSun(w, h) {
  const s = S.world.sun;
  const x = s.x * w, y = s.y * h;
  const pulse = 1 + 0.04 * Math.sin(S.time * 1.2);
  const gl = ctx.createRadialGradient(x, y, 4, x, y, s.r * 3.2 * pulse);
  gl.addColorStop(0, s.glow); gl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gl;
  ctx.fillRect(x - s.r * 3.2 * pulse, y - s.r * 3.2 * pulse, s.r * 6.4 * pulse, s.r * 6.4 * pulse);
  ctx.fillStyle = s.core;
  ctx.beginPath(); ctx.arc(x, y, s.r, 0, TAU); ctx.fill();
  // mjuk kärna (2.5D-glöd)
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.beginPath(); ctx.arc(x - s.r * 0.18, y - s.r * 0.2, s.r * 0.42, 0, TAU); ctx.fill();
  if (S.worldKey === "magic") { // kratrar på månen
    ctx.fillStyle = "rgba(160,200,220,0.5)";
    ctx.beginPath(); ctx.arc(x - 10, y - 6, 7, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 9, y + 8, 5, 0, TAU); ctx.fill();
  }
}
/* v0.9 vfix (render-only, flag shared with Worlds.VFIX): one consistent wrap (drawCloud wraps modulo W+320). The old
   `x - camX*f % 700` wrapped at 700 inside an 800 span ⇒ the clouds jumped ~100 px every 700/f px of travel. */
const VFIX_R = !!(window.Worlds && window.Worlds.VFIX);
function drawCloudsBehind() {
  for (const cl of S.clouds) drawCloud(VFIX_R ? cl.x - S.camX * 0.08 : cl.x - S.camX * 0.08 % 700, cl.y, cl.s);
}
function drawCloud(x, y, s) {
  x = ((x % (S.W + 320)) + S.W + 320) % (S.W + 320) - 160;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = S.world.cloudShade;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, 8, 46, 16, 0, 0, TAU);
  ctx.ellipse(-30, 10, 26, 12, 0, 0, TAU);
  ctx.ellipse(32, 10, 28, 13, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = S.world.cloud;
  ctx.beginPath();
  ctx.ellipse(0, 0, 44, 17, 0, 0, TAU);
  ctx.ellipse(-28, 3, 24, 12, 0, 0, TAU);
  ctx.ellipse(30, 3, 26, 13, 0, 0, TAU);
  ctx.ellipse(4, -10, 24, 13, 0, 0, TAU);
  ctx.fill();
  // mjuk underbelysning (2.5D-volym)
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath();
  ctx.ellipse(2, -8, 26, 8, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}
/* Mjuka ljusstrålar från solen (solnedgång/magi — subtil stämning). */
function drawLightRays(w, h) {
  if (S.worldKey !== "sunset" && S.worldKey !== "magic") return;
  const s = S.world.sun;
  const x = s.x * w, y = s.y * h;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.05 + 0.015 * Math.sin(S.time * 0.6);
  ctx.fillStyle = "#ffe9a8";
  for (let i = 0; i < 3; i++) {
    const a = 0.5 + i * 0.38 + Math.sin(S.time * 0.12 + i) * 0.03;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(h * 1.2, -70 - i * 26); ctx.lineTo(h * 1.2, 70 + i * 26);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
/* Fjärran fågelsilhuetter (levande himmel — enbart dekor). */
function drawDistantBirds(w) {
  if (S.worldKey !== "meadow" && S.worldKey !== "sunset" && S.worldKey !== "tropic") return;
  ctx.save();
  ctx.strokeStyle = "rgba(43,33,24,0.45)"; ctx.lineWidth = 2; ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const bx = ((hash(i * 13.7 + (VFIX_R ? 0 : S.level)) * (w + 400) - S.camX * 0.05 - S.time * 9) % (w + 400) + w + 400) % (w + 400) - 200;
    const by = 90 + hash(i * 7.3) * 130 + Math.sin(S.time * 0.9 + i * 2) * 8;
    const f = Math.sin(S.time * 7 + i * 2.1) * 4;
    ctx.beginPath();
    ctx.moveTo(bx - 9, by - f); ctx.quadraticCurveTo(bx - 3, by + 1, bx, by);
    ctx.quadraticCurveTo(bx + 3, by + 1, bx + 9, by - f);
    ctx.stroke();
  }
  ctx.restore();
}
function drawCloudsFront() {
  ctx.save();
  ctx.globalAlpha = VFIX_R ? 0.24 : 0.38;
  for (const cl of S.cloudsFront) drawCloud(VFIX_R ? cl.x - S.camX * 0.2 : cl.x - S.camX * 0.2 % 700, cl.y, cl.s);
  ctx.restore();
}
function ridge(baseY, amp, f1, f2, off, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-30, S.H);
  for (let x = -30; x <= S.W + 30; x += 10) {
    const wx = x + off;
    const y = baseY - (Math.abs(Math.sin(wx * f1)) * amp + Math.abs(Math.sin(wx * f2 + 1.7)) * amp * 0.5);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(S.W + 30, S.H);
  ctx.closePath(); ctx.fill();
}
function drawMountains(w, h) {
  const gy = h - S.groundH;
  ridge(gy - 150, 120, 0.004, 0.011, S.camX * 0.08, S.world.farMount);
  // atmosfäriskt dis mellan bergslagren (djup)
  const hz = ctx.createLinearGradient(0, gy - 280, 0, gy - 30);
  hz.addColorStop(0, "rgba(255,255,255,0)");
  hz.addColorStop(1, "rgba(255,255,255,0.16)");
  ctx.fillStyle = hz;
  ctx.fillRect(-30, gy - 280, w + 60, 250);
  if (S.world.mountSnow) {
    ctx.fillStyle = S.world.mountSnow;
    // enkla snötoppar: vita trianglar där berget är högt
    for (let x = -20; x < w + 20; x += 90) {
      const wx = x + S.camX * 0.08;
      const peak = gy - 150 - (Math.abs(Math.sin(wx * 0.004)) * 120 + 30);
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(x - 26, peak + 34); ctx.lineTo(x, peak); ctx.lineTo(x + 26, peak + 34);
      ctx.lineTo(x + 12, peak + 28); ctx.lineTo(x, peak + 34); ctx.lineTo(x - 12, peak + 28);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ridge(gy - 90, 80, 0.006, 0.017, S.camX * 0.16 + 500, S.world.nearMount);
}
function drawHills(w, h) {
  const gy = h - S.groundH;
  ctx.fillStyle = S.world.hillBack;
  ctx.beginPath(); ctx.moveTo(-30, gy + 4);
  for (let x = -30; x <= w + 30; x += 12) {
    const y = gy - 60 - Math.sin((x + S.camX * 0.3) * 0.012) * 26 - Math.sin((x + S.camX * 0.3) * 0.03 + 2) * 8;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w + 30, gy + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = S.world.hillFront;
  ctx.beginPath(); ctx.moveTo(-30, gy + 4);
  for (let x = -30; x <= w + 30; x += 12) {
    const y = gy - 26 - Math.sin((x + S.camX * 0.45) * 0.014 + 1) * 20;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w + 30, gy + 4); ctx.closePath(); ctx.fill();
}

function drawTrees(w, h) {
  const gy = h - S.groundH;
  const span = 2600;
  for (const t of S.trees) {
    let x = (t.x - S.camX * 0.55) % span;
    if (x < -120) x += span;
    if (x > w + 120) continue;
    const y = gy - 26 + (t.v - 0.5) * 14;
    drawTree(x, y, t.s, t.v, Math.sin(S.time * 1.3 + t.x * 0.05) * 0.035);
  }
}
function drawTree(x, y, s, v, sway) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.rotate(sway || 0);
  const kind = S.world.tree;
  if (kind === "palm") {
    ctx.strokeStyle = "#7a5230"; ctx.lineWidth = 9; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(8, -34, 16, -52); ctx.stroke();
    ctx.strokeStyle = "#2fa36b"; ctx.lineWidth = 8;
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI * 0.15 - i * 0.5;
      ctx.beginPath(); ctx.moveTo(16, -52);
      ctx.quadraticCurveTo(16 + Math.cos(a) * 30, -52 + Math.sin(a) * 18 - 8, 16 + Math.cos(a) * 46, -52 + Math.sin(a) * 22 + 8);
      ctx.stroke();
    }
    ctx.fillStyle = "#6b4423";
    ctx.beginPath(); ctx.arc(12, -48, 5, 0, TAU); ctx.arc(22, -47, 5, 0, TAU); ctx.fill();
  } else if (kind === "pine") {
    ctx.fillStyle = "#6b4a33";
    ctx.fillRect(-4, -18, 8, 18);
    const layers = [["#2e7d4f", -58, 30], ["#35945e", -40, 38], ["#3faa6c", -22, 46]];
    for (const [c, ty, hw] of layers) {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(0, ty - 14); ctx.lineTo(-hw / 2, ty + 12); ctx.lineTo(hw / 2, ty + 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath(); ctx.moveTo(0, ty - 14); ctx.lineTo(-hw / 4, ty + 2); ctx.lineTo(0, ty - 2); ctx.lineTo(hw / 4, ty + 2); ctx.closePath(); ctx.fill();
    }
  } else if (kind === "silhouette") {
    ctx.fillStyle = "#2e1f38";
    ctx.fillRect(-4, -46, 8, 46);
    ctx.beginPath(); ctx.arc(0, -56, 26 + v * 8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-18, -46, 16, 0, TAU); ctx.arc(18, -46, 16, 0, TAU); ctx.fill();
  } else if (kind === "crystal") {
    ctx.fillStyle = "#241c4e";
    ctx.fillRect(-5, -30, 10, 30);
    const cols = ["#7df9ff", "#c44f9e", "#b47fe8"];
    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = cols[i + 1];
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.moveTo(i * 14 - 7, -30); ctx.lineTo(i * 14, -58 - v * 14); ctx.lineTo(i * 14 + 7, -30);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fillRect(i * 14 - 1, -52, 2, 18);
    }
  } else { // round — sommar
    ctx.fillStyle = "#6b4423";
    ctx.beginPath();
    ctx.moveTo(-6, 0); ctx.quadraticCurveTo(-4, -30, 2, -40); ctx.lineTo(8, -40);
    ctx.quadraticCurveTo(4, -28, 6, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#3f8f2f";
    ctx.beginPath(); ctx.arc(-16, -48, 22, 0, TAU); ctx.arc(16, -50, 24, 0, TAU); ctx.arc(0, -62, 24, 0, TAU); ctx.fill();
    ctx.fillStyle = "#5cb845";
    ctx.beginPath(); ctx.arc(-10, -56, 15, 0, TAU); ctx.arc(12, -58, 14, 0, TAU); ctx.fill();
    ctx.fillStyle = "#ff7d9e";
    if (v > 0.4) { ctx.beginPath(); ctx.arc(-18, -52, 3, 0, TAU); ctx.arc(14, -44, 3, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

/* --- rör --- */
function drawPipeBody(x, y, wdt, hgt, isTop) {
  if (hgt <= 0) return;
  const pw = S.world.pipe;
  const g = ctx.createLinearGradient(x, 0, x + wdt, 0);
  g.addColorStop(0, S.world.pipeEdge);
  g.addColorStop(0.12, pw[0]);
  g.addColorStop(0.42, pw[1]);
  g.addColorStop(0.62, pw[2]);
  g.addColorStop(0.88, pw[0]);
  g.addColorStop(1, S.world.pipeEdge);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, wdt, hgt);
  // highlight-rand
  ctx.fillStyle = S.world.capLight;
  ctx.fillRect(x + wdt * 0.32, y + 2, wdt * 0.13, hgt - 4);
  // ljuskant från vänster (premium-rim)
  ctx.fillStyle = "rgba(255,255,255,0.30)";
  ctx.fillRect(x + 2, y + 2, 2.5, hgt - 4);
  // skugga mot gapet
  const sg = ctx.createLinearGradient(0, isTop ? y + hgt - 14 : y, 0, isTop ? y + hgt : y + 14);
  sg.addColorStop(0, "rgba(0,0,0,0)");
  sg.addColorStop(1, "rgba(0,0,0,0.35)");
  ctx.fillStyle = sg;
  ctx.fillRect(x, isTop ? y + hgt - 14 : y, wdt, 14);
  // kontur
  ctx.strokeStyle = "rgba(20,20,20,0.55)"; ctx.lineWidth = 2.5;
  ctx.strokeRect(x + 1, y - 2, wdt - 2, hgt + 4);
}
function drawPipeCap(x, y, isTop) {
  const wdt = PIPE_W + CAP_OV * 2;
  const cx = x - CAP_OV;
  const pw = S.world.pipe;
  const g = ctx.createLinearGradient(cx, 0, cx + wdt, 0);
  g.addColorStop(0, S.world.pipeEdge);
  g.addColorStop(0.15, pw[0]);
  g.addColorStop(0.45, pw[1]);
  g.addColorStop(0.65, pw[2]);
  g.addColorStop(1, S.world.pipeEdge);
  ctx.fillStyle = g;
  roundRect(cx, y, wdt, CAP_H, 7); ctx.fill();
  ctx.fillStyle = S.world.capLight;
  roundRect(cx + wdt * 0.3, y + 4, wdt * 0.14, CAP_H - 8, 4); ctx.fill();
  ctx.strokeStyle = "#1d1d1d"; ctx.lineWidth = 3;
  roundRect(cx, y, wdt, CAP_H, 7); ctx.stroke();
  // överkant-glans på manschetten
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  roundRect(cx + 4, y + 2, wdt - 8, 3, 2); ctx.fill();
  // nitar
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath(); ctx.arc(cx + 12, y + CAP_H / 2, 3, 0, TAU); ctx.arc(cx + wdt - 12, y + CAP_H / 2, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath(); ctx.arc(cx + 11, y + CAP_H / 2 - 1, 1.2, 0, TAU); ctx.arc(cx + wdt - 13, y + CAP_H / 2 - 1, 1.2, 0, TAU); ctx.fill();

  // världsdetalj på kanten
  if (S.worldKey === "winter") {
    ctx.fillStyle = "rgba(255,255,255,0.95)"; // snö på ovansidan av caps
    const sy = isTop ? y + CAP_H - 5 : y;
    ctx.fillRect(cx + 2, sy, wdt - 4, 5);
    if (isTop) { // istappar under övre röret
      ctx.fillStyle = "rgba(220,240,255,0.9)";
      for (let ix = cx + 8; ix < cx + wdt - 6; ix += 14) {
        const len = 6 + hash(ix) * 8;
        ctx.beginPath(); ctx.moveTo(ix, y + CAP_H); ctx.lineTo(ix + 4, y + CAP_H); ctx.lineTo(ix + 2, y + CAP_H + len); ctx.closePath(); ctx.fill();
      }
    }
  } else if (S.worldKey === "meadow") {
    ctx.fillStyle = "#2e7d3a"; // liten murgröna
    const vy = isTop ? y + 2 : y + CAP_H - 8;
    ctx.beginPath(); ctx.ellipse(cx + 10, vy + 3, 6, 3.4, 0.4, 0, TAU); ctx.ellipse(cx + wdt - 10, vy + 3, 6, 3.4, -0.4, 0, TAU); ctx.fill();
  } else if (S.worldKey === "magic") {
    // glödande runor (skiktad glöd — ingen shadowBlur, billigt på mobil)
    for (let ix = cx + 16; ix < cx + wdt - 8; ix += 18) {
      ctx.fillStyle = "rgba(125,249,255,0.35)";
      ctx.beginPath(); ctx.arc(ix, y + CAP_H / 2, 5, 0, TAU); ctx.fill();
      ctx.fillStyle = "rgba(225,255,255,0.95)";
      ctx.beginPath(); ctx.arc(ix, y + CAP_H / 2, 2.2, 0, TAU); ctx.fill();
    }
  } else if (S.worldKey === "sunset") {
    ctx.fillStyle = "rgba(255,200,120,0.5)"; // varm kantbelysning
    ctx.fillRect(isTop ? cx + 2 : cx + 2, isTop ? y + 2 : y + 2, wdt - 4, 3);
  }
}
/* Round 3 idea 1 – Sky thermal bands: drawn UNDER the gates, low alpha, shape-coded (chevrons ▲ lift / ▼ sink +
   a solid edge on the side the air pushes towards), never only colour. Static bands; in reduced motion the
   chevrons do not scroll. Render only — physics reads ob.th in Director.thermalA. */
function drawThermals() {
  const rm = reducedMotion(), t = S.time || 0;
  for (const ob of S.pipes) {
    if (!ob.th) continue;
    for (const b of ob.th) {
      const x0 = ob.x + b.x0, x1 = ob.x + b.x1, lift = b.a < 0, h = b.y1 - b.y0;
      if (x1 < -10 || x0 > S.W + 10) continue;
      ctx.save();
      ctx.fillStyle = lift ? "rgba(96,236,196,0.26)" : "rgba(255,170,72,0.27)";
      ctx.fillRect(x0, b.y0, x1 - x0, h);
      // solid edge on the side the air pushes towards (top for lift, bottom for sink)
      ctx.strokeStyle = "rgba(20,30,50,0.28)"; ctx.lineWidth = 1.5; ctx.strokeRect(x0, b.y0, x1 - x0, h); // contrast on light worlds
      ctx.strokeStyle = lift ? "rgba(120,255,214,0.95)" : "rgba(255,186,96,0.95)";
      ctx.lineWidth = 4;
      ctx.beginPath(); const ey = lift ? b.y0 : b.y1; ctx.moveTo(x0, ey); ctx.lineTo(x1, ey); ctx.stroke();
      // chevrons ▲/▼ in one batched path (cheap on slow phones); scroll in the push direction unless reduced motion
      ctx.beginPath(); ctx.rect(x0, b.y0, x1 - x0, h); ctx.clip();
      ctx.strokeStyle = lift ? "rgba(225,255,245,0.85)" : "rgba(255,238,205,0.85)";
      ctx.lineWidth = 3; ctx.lineJoin = "round";
      const step = 34, off = rm ? 0 : ((t * 22) % step) * (lift ? -1 : 1);
      ctx.beginPath();
      for (let cx = x0 + 22; cx < x1 - 8; cx += 46) {
        for (let cy = b.y0 + 16 + off - step; cy < b.y1 + step; cy += step) {
          if (lift) { ctx.moveTo(cx - 8, cy + 5); ctx.lineTo(cx, cy - 4); ctx.lineTo(cx + 8, cy + 5); }
          else { ctx.moveTo(cx - 8, cy - 5); ctx.lineTo(cx, cy + 4); ctx.lineTo(cx + 8, cy - 5); }
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}
function drawObstacles(w, h) {
  if (S.mode === "sky" && S.pipes.some(o => o.th)) drawThermals();
  for (const ob of S.pipes) {
    const fam = window.OBSTACLES[ob.fam] || window.OBSTACLES.classic;
    fam.draw(ctx, ob, S);
  }
  if (S.runMode === "scout" && S.state === "playing") Scout.draw(ctx); // E9 telegraph (practice only)
}
/* Delade rit-hjälpmedel för hindermodulerna (sätts efter definitionerna). */
function roundRect(x, y, wdt, hgt, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + wdt, y, x + wdt, y + hgt, r);
  ctx.arcTo(x + wdt, y + hgt, x, y + hgt, r);
  ctx.arcTo(x, y + hgt, x, y, r);
  ctx.arcTo(x, y, x + wdt, y, r);
  ctx.closePath();
}

/* Rörpar-ritning som återanvänds av rörfamiljerna (classic/drift/pulse). */
function drawPipePair(c, ob, S) {
  if (window.IDENTITY && IDENTITY.V1) return IDENTITY.drawGatePair(c, ob, S); // Dipwing gate language
  const gy = S.H - S.groundH;
  const wdt = ob.w || PIPE_W;
  const gapTop = ob.gapY - ob.gap / 2, gapBot = ob.gapY + ob.gap / 2;
  // mjuk skugga bakom röret
  c.fillStyle = "rgba(0,0,0,0.14)";
  c.fillRect(ob.x + 5, 0, wdt, Math.max(0, gapTop));
  c.fillRect(ob.x + 5, gapBot, wdt, Math.max(0, gy - gapBot));
  // extra djupskugga (2.5D)
  c.fillStyle = "rgba(0,0,0,0.08)";
  c.fillRect(ob.x + 10, 0, wdt, Math.max(0, gapTop));
  c.fillRect(ob.x + 10, gapBot, wdt, Math.max(0, gy - gapBot));
  // mjukt ljus som spiller ut ur gapet
  const gl = c.createLinearGradient(0, gapTop - 10, 0, gapTop);
  gl.addColorStop(0, "rgba(255,255,255,0)");
  gl.addColorStop(1, "rgba(255,255,255,0.20)");
  c.fillStyle = gl; c.fillRect(ob.x, Math.max(0, gapTop - 10), wdt, Math.min(10, gapTop));
  const gl2 = c.createLinearGradient(0, gapBot, 0, gapBot + 10);
  gl2.addColorStop(0, "rgba(255,255,255,0.20)");
  gl2.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = gl2; c.fillRect(ob.x, gapBot, wdt, 10);
  // övre + undre rör med manschetter
  drawPipeBody(ob.x, -4, wdt, gapTop - CAP_H + 4, true);
  drawPipeCap(ob.x, gapTop - CAP_H, true);
  drawPipeBody(ob.x, gapBot + CAP_H, wdt, gy - gapBot - CAP_H + 4, false);
  drawPipeCap(ob.x, gapBot, false);
}
/* Liten vimpel (vindriktning m.m.). dir: -1 = upp, +1 = ner. */
function drawFlag(c, x, y, color, dir) {
  c.save();
  c.fillStyle = color;
  c.strokeStyle = "#2b2118"; c.lineWidth = 1.5;
  c.beginPath();
  if (dir < 0) { c.moveTo(x, y + 12); c.lineTo(x + 18, y + 12); c.lineTo(x, y); }
  else { c.moveTo(x, y); c.lineTo(x + 18, y); c.lineTo(x, y + 12); }
  c.closePath(); c.fill(); c.stroke();
  c.restore();
}

/* Grindstolpar för farofamiljerna (Gate A): smala sidoskenor i världens
   rörpalett som ramar in det säkra gapet. Samma geometri som
   corridorHit i obstacles.js — det ögat ser är det som gäller. */
function drawGate(c, ob, S) {
  if (window.IDENTITY && IDENTITY.V1) return IDENTITY.drawGateRails(c, ob, S);
  const gy = S.H - S.groundH;
  const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
  const pal = S.world.pipe, edge = S.world.pipeEdge;
  for (const rx of [ob.x + 1, ob.x + ob.w - 7]) {
    const g = c.createLinearGradient(rx, 0, rx + 6, 0);
    g.addColorStop(0, edge); g.addColorStop(0.5, pal[0]); g.addColorStop(1, pal[1]);
    c.fillStyle = g;
    c.globalAlpha = 0.9;
    if (top > 0) c.fillRect(rx, 0, 6, top);
    if (bot < gy) c.fillRect(rx, bot, 6, gy - bot);
    c.globalAlpha = 1;
    // ljuslist vid gapets läppar (visar var passagen är)
    c.fillStyle = S.world.capLight;
    c.fillRect(rx, Math.max(0, top - 3), 6, 6);
    c.fillRect(rx, Math.min(gy, bot) - 3, 6, 6);
  }
}
/* Exponeras till hindermodulerna (src/obstacles.js). Sätt efter definition. */
window.FX = { roundRect, drawPipeBody, drawPipeCap, drawPipePair, drawGate, flag: drawFlag, PIPE_W, CAP_H, CAP_OV };

function drawGround(w, h) {
  const gy = h - S.groundH;
  // jord
  const g = ctx.createLinearGradient(0, gy, 0, h);
  g.addColorStop(0, S.world.dirt); g.addColorStop(1, S.world.dirtDark);
  ctx.fillStyle = g;
  ctx.fillRect(-30, gy, w + 60, S.groundH + 30);
  // prickar i jorden (scrollande)
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  const off = S.camX % 56;
  for (let x = -off; x < w + 30; x += 56) {
    ctx.beginPath(); ctx.ellipse(x + 14, gy + 52, 7, 4, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 40, gy + 68, 5, 3, 0, 0, TAU); ctx.fill();
  }
  // gräsremsa
  const gg = ctx.createLinearGradient(0, gy - 4, 0, gy + 24);
  gg.addColorStop(0, S.world.ground); gg.addColorStop(1, S.world.groundDark);
  ctx.fillStyle = gg;
  ctx.fillRect(-30, gy - 4, w + 60, 28);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(-30, gy - 4, w + 60, 4);
  // grässtrån (scrollande)
  ctx.strokeStyle = S.world.groundDark; ctx.lineWidth = 2.5; ctx.lineCap = "round";
  const off2 = S.camX % 34;
  ctx.beginPath();
  for (let x = -off2; x < w + 30; x += 34) {
    const sway = Math.sin(S.time * 2 + x) * 2;
    ctx.moveTo(x, gy - 2); ctx.lineTo(x - 3 + sway, gy - 12);
    ctx.moveTo(x + 7, gy - 2); ctx.lineTo(x + 8 + sway, gy - 14);
    ctx.moveTo(x + 14, gy - 2); ctx.lineTo(x + 18 + sway, gy - 10);
  }
  ctx.stroke();
  // mörk linje överst
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(-30, gy - 5, w + 60, 2.5);
}
function drawForeground(w, h) {
  const gy = h - S.groundH;
  const off = S.camX % 130;
  for (let x = -off; x < w + 40; x += 130) {
    const v = hash(Math.round((x + S.camX) / 130));
    if (S.worldKey === "meadow" || S.worldKey === "tropic") {
      if (v > 0.35) {
        const fx = x + v * 60;
        ctx.fillStyle = v > 0.7 ? "#ff7d9e" : "#ffffff";
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          ctx.beginPath(); ctx.ellipse(fx + Math.cos(a) * 4, gy - 12 + Math.sin(a) * 4, 3.4, 3.4, 0, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = "#ffcf3f";
        ctx.beginPath(); ctx.arc(fx, gy - 12, 3, 0, TAU); ctx.fill();
        ctx.strokeStyle = "#3f8f2f"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(fx, gy - 8); ctx.lineTo(fx, gy - 2); ctx.stroke();
      }
    } else if (S.worldKey === "winter") {
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath(); ctx.ellipse(x + 30, gy - 4, 12, 4, 0, 0, TAU); ctx.fill();
    }
  }
  // mörka förgrundsstrån (närmast kameran, snabb parallax = 2.5D-djup)
  ctx.strokeStyle = "rgba(20,30,20,0.32)"; ctx.lineWidth = 3; ctx.lineCap = "round";
  const off3 = (S.camX * 0.9) % 46;
  ctx.beginPath();
  for (let x = -off3; x < w + 40; x += 46) {
    const hh = 14 + hash(Math.round((x + S.camX * 0.9) / 46)) * 16;
    const sway = Math.sin(S.time * 2.4 + x) * 2;
    ctx.moveTo(x, h + 4); ctx.quadraticCurveTo(x + 4 + sway, h - hh * 0.6, x + 10 + sway, h - hh);
  }
  ctx.stroke();
}
function drawAmbientFront(w, h) {
  ctx.save();
  for (const a of S.ambient) {
    const k = S.world.ambient;
    if (k === "snow") {
      ctx.globalAlpha = 0.9; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(a.x, a.y, a.s, 0, TAU); ctx.fill();
    } else if (k === "petals") {
      ctx.globalAlpha = 0.85; ctx.fillStyle = "#ffb3d1";
      ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.ph + S.time);
      ctx.beginPath(); ctx.ellipse(0, 0, a.s + 1.5, a.s * 0.6, 0, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (k === "pollen") {
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(S.time * 3 + a.ph); ctx.fillStyle = "#fffbe0";
      ctx.beginPath(); ctx.arc(a.x, a.y, a.s * 0.8, 0, TAU); ctx.fill();
    } else if (k === "fireflies" || k === "sparkle") {
      const tw = VFIX_R && reducedMotion() ? 0.75 : 0.4 + 0.6 * Math.abs(Math.sin(S.time * 2.4 + a.ph));
      const glowCol = k === "sparkle" ? "#aef6ff" : "#ffe27a";
      ctx.globalAlpha = tw * 0.35; ctx.fillStyle = glowCol; // skiktad glöd, ingen shadowBlur
      ctx.beginPath(); ctx.arc(a.x, a.y, a.s * 2.2, 0, TAU); ctx.fill();
      ctx.globalAlpha = tw; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(a.x, a.y, a.s * 0.8, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

/* --- fågeln (maskot med personlighet) --- */
/* Identity V1: Tornis (purely visual — the hitbox stays the r = 11 circle at S.bird). */
const _scarfTrail = { pts: [], last: -1 };
function v1Skin() {
  const id = S.birdSkin || "tornis";
  const pal = (window.IDENTITY.BIRD_PAL[id]) ? id : "tornis";
  // render never touches storage: equipped cosmetics are cached in Econ (refreshed on boot/equip/buy)
  const eq = Econ.cosEquipped();
  let scarf = null, trail = null;
  try { scarf = eq.scarf ? Econ.cosmeticDef("scarf", eq.scarf) : null; trail = eq.trail ? Econ.cosmeticDef("trail", eq.trail) : null; } catch (e) {}
  const hat = eq.hat && IDENTITY.HATS[eq.hat] ? eq.hat : null;
  return { pal, scarf: scarf && scarf.col, scarf2: scarf && scarf.col2, hat, trail: trail && trail.col ? trail : null };
}
function drawScarfTrail() {
  if (!(window.IDENTITY && IDENTITY.V1)) return;
  const b = S.bird, rm = reducedMotion();
  if (S.state !== "playing" && S.state !== "countdown" && S.state !== "clear") { _scarfTrail.pts.length = 0; return; }
  if (S.state === "playing" && S.time - _scarfTrail.last >= 0.016) {
    _scarfTrail.last = S.time;
    _scarfTrail.pts.unshift({ y: b.y - 6, cam: S.camX });
    if (_scarfTrail.pts.length > 4) _scarfTrail.pts.length = 4;
  }
  const pts = _scarfTrail.pts; if (pts.length < 2 || rm) return;
  const sk = v1Skin();
  const col = (sk.trail && sk.trail.col) || (sk.scarf) || IDENTITY.BIRD_PAL[sk.pal][5];
  const lowY = S.H * 0.66;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.globalAlpha = b.y > lowY ? 0.22 : 0.35; // spec §8: alpha ≤ 0.35, lower in the bottom third
  const px = p => b.x - 18 - (S.camX - p.cam);
  const lanes = sk.trail && sk.trail.rainbow ? ["#FF5A5A", "#FFA23A", "#FFE04D", "#5ED36A", "#4FA8FF", "#A070FF"] : [col];
  ctx.lineWidth = lanes.length > 1 ? 2.2 : 5;
  for (let l = 0; l < lanes.length; l++) {
    const dy = (l - (lanes.length - 1) / 2) * 2.2;
    ctx.strokeStyle = lanes[l];
    ctx.beginPath();
    ctx.moveTo(b.x - 18, b.y - 6 + dy);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], q = pts[i];
      ctx.quadraticCurveTo(px(a), a.y + dy, (px(a) + px(q)) / 2, (a.y + q.y) / 2 + dy);
    }
    ctx.stroke();
  }
  if (sk.trail && sk.trail.dots) {
    ctx.fillStyle = sk.trail.dots;
    for (let i = 1; i < pts.length; i++) { ctx.beginPath(); ctx.arc(px(pts[i]), pts[i].y + (i % 2 ? 4 : -4), 2.2, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}
function drawBirdV1() {
  const b = S.bird, I = window.IDENTITY, rm = reducedMotion();
  const sk = v1Skin();
  const dead = !b.alive || S.state === "dying" || S.state === "gameover";
  const happy = S.state === "clear";
  const menu = S.state === "menu";
  ctx.save();
  const gy = S.H - S.groundH;
  if (!menu) {
    const hFrac = clamp(1 - (gy - b.y) / 500, 0, 1);
    if (hFrac > 0.02) {
      ctx.globalAlpha = 0.2 * hFrac; ctx.fillStyle = "#1A1433";
      ctx.beginPath(); ctx.ellipse(b.x, gy + 8, lerp(30, 10, hFrac), 6, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    }
  }
  // title screen: a big Tornis gliding in the middle of the scene (visual only)
  let x = b.x, y = b.y, rot = b.rot, scale = 1;
  if (menu) { x = S.W * 0.46; y = S.camY + (S.viewH || S.H) * 0.4 + (rm ? 0 : Math.sin(S.time * TAU / 2.2) * 8); rot = -0.06; scale = 2.3; }
  ctx.translate(x, y);
  ctx.rotate(rot);
  const since = b.flapAt != null ? S.time - b.flapAt : null;
  const wingDeg = dead ? 10 : menu ? (rm ? 0 : Math.sin(S.time * 2.2 * TAU) * 3) : I.wingAngle(since, b.vy, S.time, rm);
  const blink = !dead && !rm && (S.time % 3.7) < 0.12;
  I.drawTornis(ctx, { pal: sk.pal, palId: sk.pal, scarf: sk.scarf, scarf2: sk.scarf2, hat: sk.hat, wingDeg, vy: menu ? 0 : b.vy, t: S.time,
    state: dead ? "dead" : happy ? "happy" : "fly", blink, scale, reduced: rm });
  ctx.restore();
}
function drawBird() {
  if (window.IDENTITY && IDENTITY.V1) return drawBirdV1();
  const b = S.bird;
  /* Phase 1A: kosmetiskt skinn (ENDAST färger/markering — geometri, fysik
     och hitbox r=11 identiska för alla fåglar). */
  const SKIN_DEF = { body: ["#ffe27a", "#ffc93f", "#f59a2e"], belly: "#fff3d0",
    wingBack: "#c85a1a", wing: ["#ff9a3c", "#e86a1e"], tail: "#e88a2e",
    tuft: "#ff9a3c", mark: "arc", markCol: "rgba(200,110,20,0.55)" };
  let sk = SKIN_DEF;
  try { const d = Econ.birdDef(S.birdSkin); if (d && d.body) sk = Object.assign({}, SKIN_DEF, d); } catch (e) {} // IDENTITY_V1=false: non-legacy skins render as Sunny
  ctx.save();
  // mjuk skugga på marken
  const gy = S.H - S.groundH;
  const hFrac = clamp(1 - (gy - b.y) / 500, 0, 1);
  if (hFrac > 0.02) {
    ctx.globalAlpha = 0.22 * hFrac;
    ctx.fillStyle = "#000";
    const sw = lerp(34, 10, hFrac);
    ctx.beginPath(); ctx.ellipse(b.x, gy + 8, sw, 7, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.translate(b.x, b.y);
  ctx.rotate(b.rot);
  // squash-and-stretch (enbart visuellt — hitbox förblir r=11)
  const rise = clamp(-b.vy / 2600, -0.14, 0.22);
  const bounce = S.state === "clear" ? 1 + 0.05 * Math.sin(S.time * 9) : 1;
  ctx.scale(1.14 * (1 - rise * 0.55) * bounce, 1.14 * (1 + rise) * bounce);
  // svans
  const wag = Math.sin(b.wing * 0.9) * 3;
  ctx.fillStyle = sk.tail;
  ctx.strokeStyle = "#2b2118"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, -2); ctx.lineTo(-26, -8 + wag); ctx.lineTo(-23, 0); ctx.lineTo(-26, 6 + wag); ctx.lineTo(-14, 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // kropp
  const bg = ctx.createLinearGradient(0, -16, 0, 16);
  bg.addColorStop(0, sk.body[0]); bg.addColorStop(0.55, sk.body[1]); bg.addColorStop(1, sk.body[2]);
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 13.5, 0, 0, TAU); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = "#2b2118"; ctx.stroke();
  // mage
  ctx.fillStyle = sk.belly;
  ctx.beginPath(); ctx.ellipse(3, 6.5, 9.5, 5.5, 0.1, 0, TAU); ctx.fill();
  // fjäderdetaljer på ryggen (arc = sunny-bågar, wave = lagun-vågor)
  ctx.strokeStyle = sk.markCol; ctx.lineWidth = 1.3;
  if (sk.mark === "wave") {
    for (const dy of [-4, -1]) {
      ctx.beginPath();
      for (let x = -13; x <= 5; x += 2) {
        const y = dy + Math.sin((x + 13) * 0.55) * 1.8;
        if (x === -13) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    ctx.beginPath(); ctx.arc(-3, -4, 10, Math.PI * 1.1, Math.PI * 1.65); ctx.stroke();
    ctx.beginPath(); ctx.arc(-5, -1, 10, Math.PI * 1.1, Math.PI * 1.65); ctx.stroke();
  }
  // vinge (flaxar) — bakre + främre fjäderlager
  const wa = Math.sin(b.wing) * 0.75 - 0.15;
  ctx.save();
  ctx.translate(-3, 1); ctx.rotate(wa * 0.7);
  ctx.fillStyle = sk.wingBack;
  ctx.beginPath(); ctx.ellipse(-8, 4, 10, 5, -0.35, 0, TAU); ctx.fill();
  ctx.lineWidth = 1.8; ctx.strokeStyle = "#2b2118"; ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(-3, 1); ctx.rotate(wa);
  const wg = ctx.createLinearGradient(0, -8, 0, 10);
  wg.addColorStop(0, sk.wing[0]); wg.addColorStop(1, sk.wing[1]);
  ctx.fillStyle = wg;
  ctx.beginPath(); ctx.ellipse(-6, 2, 12, 6.5, -0.25, 0, TAU); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = "#2b2118"; ctx.stroke();
  ctx.strokeStyle = "rgba(43,33,24,0.65)"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-14, -1); ctx.quadraticCurveTo(-7, 3, -1, 1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-13, 3); ctx.quadraticCurveTo(-6, 6, 1, 4); ctx.stroke();
  ctx.restore();
  // kindrodnad
  ctx.fillStyle = "rgba(255,120,120,0.55)";
  ctx.beginPath(); ctx.arc(6, 4, 3.6, 0, TAU); ctx.fill();
  // öga — uttryck efter tillstånd (död = X, clear = glad)
  const dead = !b.alive || S.state === "dying" || S.state === "gameover";
  const happy = S.state === "clear";
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(7.5, -5.5, 6, 0, TAU); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = "#2b2118"; ctx.stroke();
  if (dead) {
    ctx.strokeStyle = "#232323"; ctx.lineWidth = 2; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(5, -8); ctx.lineTo(10.5, -3); ctx.moveTo(10.5, -8); ctx.lineTo(5, -3);
    ctx.stroke();
  } else if (happy) {
    ctx.strokeStyle = "#232323"; ctx.lineWidth = 2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(8.5, -4.5, 3, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  } else {
    const blink = (S.time % 3.7) < 0.12 ? 0.15 : 1; // blinkning = personlighet
    ctx.fillStyle = "#232323";
    ctx.beginPath(); ctx.arc(9, -5.5, 3.1 * blink + 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(10, -6.6, 1.3, 0, TAU); ctx.fill();
  }
  // näbb
  ctx.fillStyle = "#ff6b4a";
  ctx.strokeStyle = "#2b2118"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(13, -1); ctx.lineTo(23, 1.5); ctx.lineTo(13, 4.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ff8c69";
  ctx.beginPath(); ctx.moveTo(13, -1); ctx.lineTo(19, 0.4); ctx.lineTo(13, 1.2); ctx.closePath(); ctx.fill();
  // tofs
  ctx.strokeStyle = "#2b2118"; ctx.lineWidth = 2.2; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-2, -12); ctx.quadraticCurveTo(-4, -18, -8, -19); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(3, -12.5); ctx.quadraticCurveTo(4, -19, 1, -21); ctx.stroke();
  ctx.fillStyle = sk.tuft;
  ctx.beginPath(); ctx.arc(-8, -19, 2.6, 0, TAU); ctx.arc(1, -21, 2.6, 0, TAU); ctx.fill();
  ctx.restore();
}

const CRASH_TINT = { classic: "120,170,90", twin: "120,170,90", drift: "110,160,210", pulse: "230,140,80", wind: "150,200,230",
  weave: "180,130,220", pendulum: "210,170,90", rock: "150,130,110", laser: "240,90,110", blade: "200,200,215", ground: "150,120,80",
  gust: "60,200,160", narrow: "230,200,90", swinglog: "160,100,50", icicle: "180,220,240", coconut: "160,90,40", crystal: "180,120,230", bumble: "240,180,40", lantern: "255,170,80",
  jaws: "240,236,220", slider: "124,232,255", tunnel: "200,140,90", choice: "255,194,58", orbit: "200,210,230", rotor: "232,106,58" };
/* bird plumage for the ground feathers (equipped skin; falls back to Tornis blue/cream). Cached per skin. */
let _plumKey = "", _plum = ["#3B4CC0", "#232B7A", "#4F63E0", "#FFF1DC", "#D9CDB8"];
function crashPlumage() {
  try { const sk = v1Skin(), P = window.IDENTITY && IDENTITY.BIRD_PAL[sk.pal]; if (P && sk.pal !== _plumKey) { _plumKey = sk.pal; _plum = [P[0], P[1], P[2], P[4], "#D9CDB8"]; } } catch (e) {}
  return _plum;
}
function drawCrashMarks() {
  if (!CRASH_MARKS.length) return;
  ctx.save();
  for (let i = 0; i < CRASH_MARKS.length; i++) {
    const m = CRASH_MARKS[i], age = i / Math.max(1, CRASH_MARKS.length - 1);
    const mx = m.x - (CRASH_MARK_DISTANCE - m.dist);
    if (mx < -40 || mx > S.W + 40) continue;
    // Never cover an obstacle: a mark that overlaps an obstacle column fades almost out while it is there.
    let under = false;
    for (const ob of S.pipes) if (mx > ob.x - 18 && mx < ob.x + ob.w + 18) { under = true; break; }
    // Older traces remain visible but settle into the ground/scene instead of accumulating as a dark blob.
    const markA = (0.34 + age * 0.3) * (under ? 0.16 : 1);
    ctx.globalAlpha = markA;
    ctx.save(); ctx.translate(mx, m.y + 7); ctx.rotate(m.rot); ctx.scale(m.spread, m.spread);
    // soft dust ring tinted by what you hit (presentation only)
    const tint = CRASH_TINT[m.kind] || CRASH_TINT.classic;
    const gr = ctx.createRadialGradient(0, 5, 1, 0, 5, 17);
    gr.addColorStop(0, "rgba(" + tint + ",0.30)"); gr.addColorStop(1, "rgba(" + tint + ",0)");
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 5, 17, 5.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(76,83,91,0.22)";
    ctx.beginPath(); ctx.ellipse(0, 5, 11, 3.2, 0, 0, TAU); ctx.fill();
    // premium pass: real-looking contour feathers in the bird's own plumage (asymmetric vane, split barbs,
    // shaded halves, downy base, contact shadow). Position/persistence logic above is unchanged.
    const feather = (x, y, a, len, col, shade) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.fillStyle = "rgba(26,20,51,0.16)"; // contact shadow
      ctx.beginPath(); ctx.moveTo(1, 1.6); ctx.quadraticCurveTo(len * 0.5, -len * 0.18 + 1.6, len + 1, 1.6); ctx.quadraticCurveTo(len * 0.5, len * 0.2 + 1.6, 1, 1.6); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); // leading (wide) half with a split
      ctx.moveTo(1.5, 0); ctx.quadraticCurveTo(len * 0.25, -len * 0.3, len * 0.46, -len * 0.27); ctx.lineTo(len * 0.5, -len * 0.12);
      ctx.lineTo(len * 0.55, -len * 0.25); ctx.quadraticCurveTo(len * 0.86, -len * 0.18, len, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade; ctx.beginPath(); // trailing (narrow) half, darker
      ctx.moveTo(1.5, 0); ctx.lineTo(len, 0); ctx.quadraticCurveTo(len * 0.8, len * 0.15, len * 0.66, len * 0.16); ctx.lineTo(len * 0.62, len * 0.07);
      ctx.lineTo(len * 0.57, len * 0.17); ctx.quadraticCurveTo(len * 0.25, len * 0.2, 1.5, 0); ctx.fill();
      ctx.strokeStyle = "rgba(26,20,51,0.42)"; ctx.lineWidth = 0.8; // soft ink edge
      ctx.beginPath(); ctx.moveTo(1.5, 0); ctx.quadraticCurveTo(len * 0.25, -len * 0.3, len * 0.46, -len * 0.27); ctx.moveTo(len * 0.55, -len * 0.25); ctx.quadraticCurveTo(len * 0.86, -len * 0.18, len, 0);
      ctx.quadraticCurveTo(len * 0.8, len * 0.15, len * 0.66, len * 0.16); ctx.moveTo(len * 0.57, len * 0.17); ctx.quadraticCurveTo(len * 0.25, len * 0.2, 1.5, 0); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.32)"; ctx.lineWidth = 0.5; // barbs
      ctx.beginPath(); for (let k = 1; k <= 5; k++) { const u = k / 6, px = len * u; ctx.moveTo(px, -0.3); ctx.lineTo(px + 2.2, -len * 0.2 * Math.sin(Math.PI * u)); } ctx.stroke();
      ctx.strokeStyle = "rgba(255,250,240,0.9)"; ctx.lineWidth = 0.9; // rachis
      ctx.beginPath(); ctx.moveTo(-1.5, 0.2); ctx.lineTo(len - 0.5, 0); ctx.stroke();
      ctx.fillStyle = "rgba(255,248,236,0.85)"; // downy base
      ctx.beginPath(); ctx.arc(0.5, 0, 1.6, 0, TAU); ctx.arc(-1.2, -0.9, 1.1, 0, TAU); ctx.arc(-1, 1, 1, 0, TAU); ctx.fill();
      ctx.restore();
    };
    const pl = crashPlumage();
    ctx.globalAlpha = under ? markA : Math.min(0.92, markA * 2.2); // feathers read clearly; dust stays soft
    feather(-10, 1, -0.58, 13, pl[0], pl[1]);
    feather(0, -1, 0.22, 17, pl[2], pl[0]);
    feather(3, 4, 0.92, 11, pl[3], pl[4]);
    ctx.restore();
  }
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawParticles() {
  for (const p of S.particles) {
    const k = 1 - p.t / p.life;
    if (p.kind === "puff") {
      ctx.globalAlpha = 0.5 * k;
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + p.t * 2), 0, TAU); ctx.fill();
    } else if (p.kind === "feather" || p.feather) {
      if (typeof R3D !== "undefined" && R3D.active) continue; // premium pass: drawn as a 3D feather (render3d updateFeatherFx)
      ctx.save(); ctx.globalAlpha = k;
      ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
      const fr = Math.max(3, p.r * 1.8);
      ctx.fillStyle = "rgb(" + p.col + ")";
      ctx.beginPath();
      ctx.moveTo(-fr * 0.9, 0);
      ctx.quadraticCurveTo(-fr * 0.15, -fr * 0.62, fr, -fr * 0.08);
      ctx.quadraticCurveTo(fr * 0.22, fr * 0.58, -fr * 0.9, 0);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(55,65,75,0.55)"; ctx.lineWidth = Math.max(0.7, fr * 0.075);
      ctx.beginPath(); ctx.moveTo(-fr * 0.92, 0); ctx.lineTo(fr * 0.94, -fr * 0.04); ctx.stroke();
      ctx.lineWidth = Math.max(0.45, fr * 0.045);
      for (let bi = 0; bi < 5; bi++) {
        const u = 0.12 + bi * 0.15, bx = -fr * 0.9 + fr * 1.8 * u, by = -fr * 0.02 * u;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - fr * 0.19, -fr * (0.22 + 0.12 * Math.sin(u * Math.PI))); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - fr * 0.16, fr * (0.17 + 0.10 * Math.sin(u * Math.PI))); ctx.stroke();
      }
      ctx.restore();
    } else if (p.kind === "conf") {
      ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.5);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
      ctx.fillStyle = "rgb(" + p.col + ")";
      ctx.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
      ctx.restore();
    } else {
      ctx.globalAlpha = k * 0.45; // yttre glöd utan shadowBlur
      ctx.fillStyle = "rgb(" + p.col + ")";
      ctx.beginPath(); ctx.arc(p.x, p.y, (p.r * k + 0.5) * 2, 0, TAU); ctx.fill();
      ctx.globalAlpha = k;
      ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * k * 0.6 + 0.4, 0, TAU); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
function drawPopups() {
  if (window.FeedbackFX) { FeedbackFX.draw(ctx); return; }
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = "900 26px Nunito, sans-serif";
  for (const p of S.popups) {
    const k = 1 - p.t / 0.9;
    ctx.globalAlpha = k;
    if (p.feather) {
      ctx.font = "900 17px Nunito, sans-serif";
      ctx.lineWidth = 4; ctx.strokeStyle = "#123b34";
      ctx.strokeText(p.txt, p.x, p.y);
      ctx.fillStyle = "#8df2dc";
      ctx.fillText(p.txt, p.x, p.y);
      continue;
    }
    ctx.font = "900 26px Nunito, sans-serif";
    ctx.lineWidth = 5; ctx.strokeStyle = "#2b2118";
    ctx.strokeText(p.txt, p.x, p.y);
    ctx.fillStyle = "#ffe27a";
    ctx.fillText(p.txt, p.x, p.y);
  }
  ctx.restore();
}
function drawLighting(w, h) {
  // vinjett
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(10,10,30,0.28)");
  ctx.fillStyle = v;
  ctx.fillRect(-30, S.camY - 30, w + 60, S.viewH + 60);
  // mjukt överljus uppifrån (2.5D-ljussättning)
  const tl = ctx.createLinearGradient(0, S.camY - 30, 0, h * 0.42);
  tl.addColorStop(0, "rgba(255,255,240,0.10)");
  tl.addColorStop(1, "rgba(255,255,240,0)");
  ctx.fillStyle = tl;
  ctx.fillRect(-30, S.camY - 30, w + 60, S.viewH + 60);
  if (S.world.night) {
    ctx.fillStyle = "rgba(20,10,50," + S.world.night * 0.35 + ")";
    ctx.fillRect(-30, S.camY - 30, w + 60, S.viewH + 60);
  }
}

/* ============================================================
   3D render path (B-11, feat/3d-core; ported from feat/3d e326b99). NOT the default renderer.
   Selection: ?render=3d|2d  >  localStorage pfb_render  >  build default ("3d" only in the --3d build,
   GAME_BUILD.channel === "3d"; everything else stays 2D). ?q3d=auto|high|low, ?hitbox=1, ?fps=1.
   The 3D code (src/r3d-sim-adapter.js + src/three-r3d.js + src/render3d.js + src/r3d-studio.js) is lazy-loaded ONLY
   when 3D is selected and only exists in the test and --3d builds. Until it is ready, and whenever it fails (no WebGL,
   context loss, too slow), the normal 2D renderer draws.
   B-11 CONTRACT: physics, RNG, obstacles, collisions, input and timing all come from the shared sim (src/sim-core.js,
   driven by 60-step/80-sim-loop exactly as in 2D). The Three.js renderer never sees S: every frame it gets
   Sim3D.renderView(S) (src/r3d-sim-adapter.js) = DipwingSim.snapshot(S) + copied presentation fields.
   ============================================================ */
const R3D = { want: false, active: false, loading: false, failed: null, quality: "auto", tier: "high",
  hitbox: false, fps: false, autoFallback: true, gov: { buf: [], t0: 0, last: 0, drops: 0 }, events: [] };
function r3dFlag(q, key, def) {
  try { const v = new URLSearchParams(location.search).get(q); if (v != null && v !== "") return v; } catch (e) {}
  try { const s = window.SafeStorage ? SafeStorage.get(key) : null; if (s != null && s !== "") return s; } catch (e) {}
  return def;
}
(function r3dConfig() {
  const ch = (window.GAME_BUILD && GAME_BUILD.channel) || "";
  R3D.want = r3dFlag("render", "pfb_render", ch === "3d" ? "3d" : "2d") === "3d";
  R3D.quality = r3dFlag("q3d", "pfb_r3d_q", "auto");
  R3D.hitbox = r3dFlag("hitbox", "pfb_r3d_hitbox", "0") === "1";
  R3D.fps = r3dFlag("fps", "pfb_r3d_fps", "0") === "1";
  R3D.autoFallback = r3dFlag("r3dfallback", "pfb_r3d_fallback", "1") !== "0";
})();
const _FX2D = {}; // the original 2D gate painters, restored on fallback
function r3dSwapFX(on) {
  const F = window.FX; if (!F) return;
  if (!_FX2D.drawPipePair) { _FX2D.drawPipePair = F.drawPipePair; _FX2D.drawGate = F.drawGate; }
  const noop = function () {};
  F.drawPipePair = on ? noop : _FX2D.drawPipePair; F.drawGate = on ? noop : _FX2D.drawGate; F.r3d = !!on;
}
function r3dLoadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.async = false;
    s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
}
function r3dBootDone() { // stor omgång fb: fade the boot screen into the (3D or fallback) menu
  if (!R3D.bootWait) return; R3D.bootWait = false; try { if (window.DW_BOOT) DW_BOOT.finish(); } catch (e) {}
}
function r3dBootProgress(p) { try { if (window.DW_BOOT) DW_BOOT.progress(p); } catch (e) {} }
function r3dFail(why) {
  R3D.failed = why; try { r3dBootDone(); } catch (e) {} R3D.events.push({ t: Date.now(), ev: "fallback", why });
  // B-15: the 3D UI treatment is presentation-only and must disappear with the renderer.
  try { document.body.classList.remove("r3d-ui"); } catch (e) {}
  if (R3D.active) { R3D.active = false; r3dSwapFX(false); try { window.Render3D && Render3D.dispose(); } catch (e) {} }
  r3dToast(why === "perf" ? "3D är för tungt här – visar 2D" : "3D kunde inte starta – visar 2D");
  r3dSyncChip();
}
function r3dToast(msg) {
  try { const d = document.createElement("div"); d.className = "r3dToast"; d.textContent = msg; d.setAttribute("role", "status");
    d.style.cssText = "position:absolute;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);z-index:90;background:#1A1433e6;color:#fff;font:800 13px Nunito,system-ui,sans-serif;padding:7px 12px;border-radius:10px;pointer-events:none;";
    stage.appendChild(d); setTimeout(() => d.remove(), 3500); } catch (e) {}
}
function r3dStart() {
  if (!R3D.want || R3D.loading || R3D.active) return;
  R3D.loading = true;
  const t0 = performance.now();
  R3D.studio = r3dFlag("studio", "pfb_r3d_studio", "1") !== "0"; // studio/r2 add-on (Green Valley, swift Tornis, 3D pendulum); ?studio=0 = feat/3d look
  // boot screen safety net: if 3D has not drawn within 45 s, show the 2D fallback rather than a loading screen forever
  setTimeout(() => { if (R3D.bootWait && !R3D.active) r3dFail("timeout"); }, 45000);
  (window.Sim3D ? Promise.resolve() : r3dLoadScript("src/r3d-sim-adapter.js")) // B-11: shared-sim adapter first
    .then(() => { r3dBootProgress(0.2); return r3dLoadScript("src/three-r3d.js"); }).then(() => { r3dBootProgress(0.45); return r3dLoadScript("src/render3d.js"); })
    .then(() => r3dBootProgress(0.55))
    .then(() => R3D.studio ? r3dLoadScript("src/r3d-studio.js").catch(() => { R3D.events.push({ t: Date.now(), ev: "studio-load-failed" }); }) : null).then(() => r3dBootProgress(0.68))
    // 3D cosmetics + living menu (t234u–t239u): showcase add-on (menu tree/weather/themes, world seasons, skins, effects, shop 3D previews)
    .then(() => R3D.studio && r3dFlag("showcase", "pfb_r3d_showcase", "1") !== "0" ? r3dLoadScript("src/r3d-showcase.js").catch(() => { R3D.events.push({ t: Date.now(), ev: "showcase-load-failed" }); }) : null).then(() => r3dBootProgress(0.76))
    // chests t321u/t340u: procedural chests + full-screen opening stage, debug only (?chestopen= / ?chestpreview= / ?modelpreview=); never loaded in normal play
    .then(() => R3D.studio && /[?&](chestopen|chestpreview|modelpreview)=/.test(location.search) ? Promise.all([r3dLoadScript("src/r3d-chests.js"), r3dLoadScript("src/r3d-gear-extra.js")]).then(() => /[?&](chestopen|chestpreview)=/.test(location.search) ? r3dLoadScript("src/r3d-chest-stage.js") : null).catch(() => { R3D.events.push({ t: Date.now(), ev: "chests-load-failed" }); }) : null)
    .then(() => R3D.studio && r3dFlag("env", "pfb_r3d_env", "1") !== "0" ? r3dLoadScript("src/r3d-env.js").catch(() => { R3D.events.push({ t: Date.now(), ev: "env-load-failed" }); }) : null).then(() => r3dBootProgress(0.82))
    .then(() => R3D.studio && r3dFlag("events3d", "pfb_r3d_events", "1") !== "0" ? r3dLoadScript("src/r3d-events.js").catch(() => { R3D.events.push({ t: Date.now(), ev: "events-load-failed" }); }) : null)
    // Kryp-arter + husdjur (Martin t322u): TEST FLAG ONLY – the file is not even fetched without ?pets=1 / ?kryp3d=1 / ?krypset= / ?pet=
    .then(() => R3D.studio && /[?&](kryp3d=1|krypset=|pets=1|pet=)/.test(location.search) ? (R3D.audioFX = () => AudioFX, r3dLoadScript("src/pet-equip.js").then(() => r3dLoadScript("src/r3d-kryp.js")).then(() => /[?&]pets=1\b/.test(location.search) ? r3dLoadScript("src/r3d-pet-picker.js") : null).catch(() => { R3D.events.push({ t: Date.now(), ev: "kryp-load-failed" }); })) : null)
    // event collectibles (t367u/t368u): TEST FLAG ONLY – the file is not fetched without ?collect=1 / ?samlad=1
    .then(() => R3D.studio && /[?&](collect=1|samlad=1)\b/.test(location.search) && !/[?&]collect=0\b/.test(location.search) ? (R3D.audioFX = () => AudioFX, r3dLoadScript("src/r3d-collect.js").catch(() => { R3D.events.push({ t: Date.now(), ev: "collect-load-failed" }); })) : null).then(() => {
    R3D.loading = false; R3D.loadMs = Math.round(performance.now() - t0);
    if (!window.Sim3D || !window.DipwingSim) return r3dFail("load");
    if (!window.Render3D || !Render3D.supported()) return r3dFail("nowebgl");
    R3D.tier = R3D.quality === "low" ? "low" : "high";
    const ok = Render3D.init(stage, { quality: R3D.tier, preserve: /[?&]r3dpreserve=1/.test(location.search), onLost: () => r3dFail("contextlost") });
    if (!ok) return r3dFail("init");
    R3D.active = true;
    try { document.body.classList.add("r3d-ui"); } catch (e) {}
    r3dSwapFX(true); r3dResize();
    R3D.events.push({ t: Date.now(), ev: "active", tier: R3D.tier, loadMs: R3D.loadMs });
    r3dSyncChip(); r3dBootProgress(0.9); R3D.bootFrames = 0;
    try { const bo = $("birdsOv"); if (bo && !bo.hidden) r3dShopDecorate(bo); } catch (e) {} // shop opened before 3D was ready → 3D previews now
  }).catch(e => { R3D.loading = false; r3dFail("load"); });
}
function r3dResize() {
  if (!R3D.active) return;
  const r = stage.getBoundingClientRect();
  Render3D.resize(Math.max(1, r.width), Math.max(1, r.height), { viewW: S.viewW || S.W, viewH: S.viewH, offX: S.offX || 0, camY: S.camY });
}
/* Bird pose for the 3D rig — the same inputs drawBirdV1 uses (visual only). */
function r3dBirdPose(rm, V) {
  const b = V.bird, I = window.IDENTITY; // B-11: pose from the render view (copy), never from S
  const dead = !b.alive || V.state === "dying" || V.state === "gameover";
  const menu = V.state === "menu";
  let sk = { pal: "tornis" }; try { sk = v1Skin(); } catch (e) {}
  const pal = (I && I.BIRD_PAL[sk.pal]) || (I && I.BIRD_PAL.tornis);
  let x = b.x, y = b.y, rot = b.rot, scale = 1;
  const perch = menu && !!(window.R3D_SHOWCASE && R3D_SHOWCASE.installed); // t235u: the chosen bird sits on a branch (no hover bob)
  if (menu) { x = V.W * 0.47; y = V.camY + (V.viewH || V.H) * (window.DW_MENU_HERO_Y || 0.405) + (rm || perch ? 0 : Math.sin(V.time * TAU / 2.2) * 8); rot = -0.06; scale = 2.65; } // premium pass: Tornis is the hero (bigger, centred in the open middle)
  const since = b.flapAt != null ? V.time - b.flapAt : null;
  const wingDeg = dead ? 10 : menu ? (rm ? 0 : Math.sin(V.time * 2.2 * TAU) * 3) : (I ? I.wingAngle(since, b.vy, V.time, rm) : 0);
  return { x, y, rot, scale, vy: menu ? 0 : b.vy, wingDeg, since: menu || dead ? null : since, dead, happy: V.state === "clear", menu,
    blink: !dead && !rm && (V.time % 3.7) < 0.12, pal, palId: sk.pal, scarf: sk.scarf, scarf2: sk.scarf2, hat: sk.hat, trail: sk.trail,
    skin: r3dSkinOf(sk.pal), effect: r3dEffectOf(), perch };
}
/* t239u mastery skin + equipped effect cosmetic for the 3D bird (presentation copies; cached reads, never per-frame storage I/O) */
function r3dSkinOf(id) { try { return Mastery.equipped(id); } catch (e) { return "base"; } }
function r3dEffectOf() { try { const id = Econ.cosEquipped().effect, d = id && Econ.cosmeticDef("effect", id); return d ? { id: d.id, puff: d.puff, feather: d.feather, rarity: d.rarity } : null; } catch (e) { return null; } }
/* t234u: shop previews → 3D snapshots (one shared render target on the main renderer; cached per spec) */
window.r3dShopDecorate = function (root) { return r3dShopDecorate(root); }; // Fläkten / species unlock call it via window
function r3dShopDecorate(root) {
  if (!R3D.active || !root || !(window.R3D_SHOWCASE && R3D_SHOWCASE.decorate)) return;
  try { R3D_SHOWCASE.decorate(root, { rm: reducedMotion(), tier: R3D.tier }); } catch (e) { R3D.events.push({ t: Date.now(), ev: "showcase-decorate", msg: String(e && e.message || e) }); }
}
/* stor omgång fb: render copy of the crash impact (screen x follows the course distance, like the crash marks) */
function r3dImpactView() {
  const c = CRASH_IMPACT; if (!c) return null;
  return { id: c.id, x: c.x - (CRASH_MARK_DISTANCE - c.dist), y: c.y, age: (performance.now() - c.t0) / 1000, ground: c.ground };
}
/* Called first in render(). Returns true when the 3D path drew this frame (then the 2D canvas is only an overlay). */
function r3dRender() {
  if (!R3D.active) return false;
  const rm = reducedMotion();
  let V = Sim3D.renderView(S); // B-11: the ONLY thing the Three.js renderer sees (shared-sim snapshot + presentation copy)
  // stor omgång fb (Martin t286u, menu bug): showMenu() leaves the crashed run's S.pipes in place (the 2D painter never draws
  // them in the menu, the 3D renderer did → a wooden pillar through the logo). The menu scene is clean: no obstacles, no Kryp.
  // Presentation copy only — S.pipes itself is untouched (the next run resets it as before).
  const menuScene = V.state === "menu";
  if (menuScene && V.pipes && V.pipes.length) V = Object.assign({}, V, { pipes: [] });
  let shx = 0, shy = 0; // camera shake = visual Math.random (same as the 2D painter), never the game RNG
  if (V.shake > 0 && !rm) { const m = V.shake * (V.shakeT > 0 ? V.shakeT / 0.45 : 0); shx = rand(-m, m); shy = rand(-m, m); }
  Object.assign(Render3D._R.view, { viewW: V.viewW, viewH: V.viewH, offX: V.offX, camY: V.camY });
  let ok = false;
  try {
    ok = Render3D.frame(V, { shx, shy, rm, worldKey: (window.DW_EVENTS && DW_EVENTS.menuWorld && DW_EVENTS.menuWorld(S)) || V.worldKey, // säsongsevent: snöig meny-värld
      gatePal: (window.DW_EVENTS && DW_EVENTS.gatePal && DW_EVENTS.gatePal(S)) || (window.IDENTITY && IDENTITY.worldPal(S)) || { gate: "#C98A4B", band: "#6DBE45", lamp: "#8DF2DC" },
      bird: r3dBirdPose(rm, V), creeps: !menuScene && window.Creeps ? Creeps.visuals() : [], impact: menuScene ? null : r3dImpactView() });
  } catch (e) { R3D.events.push({ t: Date.now(), ev: "error", msg: String(e && e.message || e) }); r3dFail("error"); return false; }
  if (!ok) { r3dFail("frame"); return false; }
  if (R3D.bootWait && ++R3D.bootFrames >= 3) r3dBootDone(); // the 3D menu (world + tree + bird) has drawn → fade in
  r3dOverlay(shx, shy);
  return true;
}
/* 2D overlay on the transparent game canvas: hazard telegraphs (arrows, wind streams, pendulum/laser/saw/rock,
   Weaver guide, thermals, scout line), particles and popups stay exactly as in 2D. Gate pillars/rails are 3D. */
function r3dOverlay(shx, shy) {
  const w = S.W, h = S.H, offX = S.offX || 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(S.scale, 0, 0, S.scale, 0, 0);
  ctx.translate(offX, -S.camY);
  ctx.translate(shx, shy);
  drawObstacles(w, h);
  try { Finale.draw(ctx); } catch (e) {} // PRES: målgång/final on the 3D gates
  if (window.PlacedCoins) PlacedCoins.draw(ctx);
  // Creeps are rendered by the single 3D InstancedMesh when R3D is active.
  drawAmbientFront(w, h);
  drawCrashMarks();
  // storomg.3 (Martin t297u "den här lilla ikonen stör"): the own-best ghost is a flat 2D blob (grey oval + dot) that floats
  // mid-air over the 3D scene and reads as a stray icon. Not drawn in 3D; the 2D fallback keeps it. Presentation only.
  drawParticles();
  drawPopups();
  if (R3D.hitbox) r3dDrawHitboxes(true);
  if (offX > 0.5) {
    ctx.fillStyle = "rgba(10,14,32,0.92)";
    ctx.fillRect(-offX - 2, S.camY - 2, offX + 2, S.viewH + 4);
    ctx.fillRect(w, S.camY - 2, offX + 2, S.viewH + 4);
  }
}
/* Debug: the REAL collision geometry (red), and in 3D the projected 3D gate silhouettes (cyan dashed). */
function r3dDrawHitboxes(with3d) {
  const gy = SIMC.groundY(S), br = SIMC.PHYS.BIRD_R; // B-11: the shared sim's hitbox and ground line
  ctx.save(); ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255,40,60,0.95)"; ctx.fillStyle = "rgba(255,40,60,0.12)";
  for (const ob of S.pipes) {
    const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2, x0 = ob.x + 4, x1 = ob.x + ob.w - 4;
    ctx.fillRect(x0, S.camY, x1 - x0, top + 3 - S.camY); ctx.strokeRect(x0, S.camY, x1 - x0, top + 3 - S.camY);
    ctx.fillRect(x0, bot - 3, x1 - x0, gy - bot + 3); ctx.strokeRect(x0, bot - 3, x1 - x0, gy - bot + 3);
    if (ob.fam === "pendulum") { try { const b = OBSTACLES.pendulum.bob(ob); ctx.beginPath(); ctx.arc(b.x, b.y, ob.bobR - 3, 0, TAU); ctx.stroke(); } catch (e) {} }
  }
  ctx.beginPath(); ctx.moveTo(-40, gy); ctx.lineTo(w0() + 40, gy); ctx.stroke();
  ctx.beginPath(); ctx.arc(S.bird.x, S.bird.y, br, 0, TAU); ctx.stroke();
  if (with3d && R3D.active) {
    ctx.strokeStyle = "rgba(0,240,255,0.95)"; ctx.setLineDash([4, 3]);
    try { for (const g of Render3D.debugBounds()) for (const p of g.pieces) ctx.strokeRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0); } catch (e) {}
    ctx.setLineDash([]);
  }
  ctx.restore();
  function w0() { return S.W; }
}
/* 3D frame governor (quality "auto"): median frame interval over ~2 s of play. > 20 ms (< 50 fps) on "high" ⇒ "low"
   (DPR 1, no ink rims, less decor). Still > 28 ms on "low" ⇒ fall back to 2D (if allowed). Never changes physics. */
function r3dGovernor(ts) {
  const G = R3D.gov, d = G.last ? ts - G.last : 0; G.last = ts;
  if (!R3D.active) return;
  if (R3D.fps) r3dFpsMeter(d);
  if (S.state !== "playing" || !d || d > 250) return;
  if (!G.buf.length) G.t0 = ts;
  G.buf.push(d);
  if (G.buf.length < 120 && !(ts - G.t0 >= 2000 && G.buf.length >= 30)) return;
  const b = G.buf.sort((a, c) => a - c), med = b[b.length >> 1]; G.buf.length = 0;
  R3D.lastMedian = med;
  if (R3D.quality !== "auto") return;
  if (R3D.tier === "high" && med > 20) { R3D.tier = "low"; G.drops++; Render3D.setQuality("low"); R3D.events.push({ t: Date.now(), ev: "tier", tier: "low", med }); r3dSyncChip(); }
  else if (R3D.tier === "low" && med > 28 && R3D.autoFallback) r3dFail("perf");
}
let _fpsEl = null, _fpsBuf = [];
function r3dFpsMeter(d) {
  if (!d) return;
  _fpsBuf.push(d); if (_fpsBuf.length < 30) return;
  const a = _fpsBuf.slice().sort((p, q) => p - q), med = a[a.length >> 1], p95 = a[Math.floor(a.length * 0.95)]; _fpsBuf.length = 0;
  if (!_fpsEl) { _fpsEl = document.createElement("div"); _fpsEl.id = "r3dFps";
    _fpsEl.style.cssText = "position:absolute;right:6px;top:calc(56px + env(safe-area-inset-top));z-index:60;background:#000a;color:#8DF2DC;font:700 10px/1.3 ui-monospace,monospace;padding:3px 6px;border-radius:6px;pointer-events:none;text-align:left;";
    stage.appendChild(_fpsEl); }
  let i = {}; try { i = Render3D.info(); } catch (e) {}
  _fpsEl.textContent = (1000 / med).toFixed(0) + " fps · p95 " + p95.toFixed(1) + " ms · " + (R3D.active ? "3D " + R3D.tier + " dpr " + i.dpr + " · " + i.calls + " calls" : "2D");
}
/* chip in the corner: which renderer is drawing (only when 3D was requested) */
function r3dSyncChip() {
  if (!R3D.want) return;
  let c = document.getElementById("r3dChip");
  if (!c) { c = document.createElement("div"); c.id = "r3dChip"; c.setAttribute("role", "status");
    c.style.cssText = "position:absolute;right:calc(6px + env(safe-area-inset-right));bottom:calc(4px + env(safe-area-inset-bottom));z-index:70;background:#1A1433cc;color:#fff;font:800 10px/1.3 Nunito,system-ui,sans-serif;padding:3px 7px;border-radius:8px;pointer-events:none;";
    stage.appendChild(c); }
  c.textContent = R3D.active ? "3D · " + R3D.tier : R3D.loading ? "3D laddar…" : "2D (3D av: " + (R3D.failed || "–") + ")";
  /* storomg.4: the "3D · high" debug chip overlapped the menu's bottom nav – hide it once 3D runs (text kept for tests; ?r3dchip shows it) */
  c.style.display = (R3D.active && !/[?&]r3dchip/.test(location.search)) ? "none" : "";
}
if (R3D.want) { try { r3dSyncChip(); } catch (e) {} setTimeout(r3dStart, 0); }
window.__R3D = R3D; // read-only status for tests (no game state inside)
/* ============================================================
   SIM — deterministisk testsele (Phase 0).
   Kör samma stepPlaying-kod med fast dt (1/120) och seedad RNG.
   Rör ALDRIG lagring/DOM-sidoeffekter (simMode) och återställer
   allt live-tillstånd efteråt. Används av scratch/tests/phase0-tests.js.
   ============================================================ */
const Sim = {
  FIXED: SIMC.PHYS.STEP, // 1/120 – B-10: src/sim-core.js

  _saved: null,
  save() {
    this._saved = {
      state: S.state, level: S.level, cfg: S.cfg, score: S.score,
      pipes: JSON.stringify(S.pipes), camX: S.camX, time: S.time, ptime: S.ptime,
      viewH: S.viewH, camY: S.camY,
      bird: { ...S.bird }, prevGapY: S.prevGapY,
      spawnLastFam: S.spawnLastFam, spawnCount: S.spawnCount,
      attempt: S.attempt, runSeed: S.runSeed,
      envId: S.envId, prevEnvId: S.prevEnvId, envBlend: S.envBlend,
      shake: S.shake, shakeT: S.shakeT, deathT: S.deathT, clearT: S.clearT,
      particlesN: S.particles.length, popupsN: S.popups.length,
      H: S.H, simMode: S.simMode, simResult: S.simResult,
      runMode: S.runMode, diff: S.diff, overdrive: S.overdrive, tier: ACTIVE_LEVEL_TIER, // Gate D
      flag: window.__DW_SIM
    };
  },
  restore() {
    const s = this._saved;
    S.state = s.state; S.level = s.level; S.cfg = s.cfg; S.score = s.score;
    S.pipes = JSON.parse(s.pipes); S.camX = s.camX; S.time = s.time; S.ptime = s.ptime;
    S.viewH = s.viewH; S.camY = s.camY;
    S.bird = { ...s.bird }; S.prevGapY = s.prevGapY;
    S.spawnLastFam = s.spawnLastFam; S.spawnCount = s.spawnCount;
    S.attempt = s.attempt; S.runSeed = s.runSeed;
    S.envId = s.envId; S.prevEnvId = s.prevEnvId; S.envBlend = s.envBlend;
    S.shake = s.shake; S.shakeT = s.shakeT; S.deathT = s.deathT; S.clearT = s.clearT;
    S.particles.length = s.particlesN; S.popups.length = s.popupsN;
    S.H = s.H; S.simMode = s.simMode; S.simResult = s.simResult;
    S.runMode = s.runMode; S.diff = s.diff; S.overdrive = s.overdrive; setLevelTier(s.tier || 1); // Gate D
    window.__DW_SIM = s.flag;
  },

  // Starta en isolerad körning: {seed, level}. H ignoreras för gameplay
  // (Gate B: logisk spelplan 480x800 gäller överallt) men accepteras av bakåtkompatibilitet.
  begin(seed, level, H, tier) {
    this.save();
    window.__DW_SIM = true;
    S.simMode = true; S.simResult = null;
    S.runMode = "adventure"; S.diff = level; S.overdrive = false; // Gate D
    if (tier != null) setLevelTier(tier);
    S.H = 800; S.viewH = 800; S.camY = 0; // logisk spelplan (rendering används aldrig i Sim)
    S.ptime = 0; S.__stepIdx = 0;
    S.bird.x = S.W * TUNE.birdXfrac;
    setLevel(level);
    // Matcha live showReady(): obstacle unlocks/Director use the local level within the act.
    // Global IDs 1–200 are only for persistence and campaign routing.
    S.diff = (S.cfg && S.cfg.dlv) || S.levelLocal || level; // ★★/★★★ play with a later level's obstacle behaviour
    S.state = "playing";
    S.score = 0; S.pipes = []; S.camX = 0; S.shake = 0;
    S.prevGapY = null; S.spawnLastFam = null; S.spawnCount = 0; // Gate A: null = mittenstart
    S.runSeed = seed >>> 0;
    window.RNG.reset(S.runSeed);
    if (window.Creeps) Creeps.reset(S.runSeed, S.cfg);
    resetBird();
    S.bird.y = S.H * 0.44;
    return this;
  },

  // Ett fysiksteg med ev. flax (samma värden som flap(), utan sidoeffekter).
  // Gate B: S.ptime sköts av stepPlaying (enda källan) — inte här.
  tick(doFlap) {
    if (doFlap) SIMC.flap(S.bird, TUNE);
    stepPlaying(this.FIXED);
  },

  end() { this.restore(); },

  // Kör en fullständig policy-styrd simulering. policy(S) -> bool (flaxa?).
  // Returnerar {result, score, ticks, hash}.
  run(seed, level, H, ticks, policy, tier) {
    this.begin(seed, level, H, tier);
    let t = 0;
    for (; t < ticks; t++) {
      if (S.simResult || S.state !== "playing") break;
      let f = false;
      try { f = !!policy(S); } catch (e) { this.end(); throw e; }
      this.tick(f);
    }
    const out = { result: S.simResult || (S.state === "playing" ? "timeout" : S.state),
      score: S.score, ticks: t, hash: this.hash() };
    this.end();
    return out;
  },

  // Gate B: endast fysiktid (ptime) hashas. B-10: hashen bor i den gemensamma simmodulen (src/sim-core.js)
  // så att 2D-vägen och 3D-adaptern hashar med exakt samma funktion.
  hash() { return SIMC.hash(S); }
};

/* ============================================================
   HUVUDLOOP (Gate B: fast fysiksteg 1/120 via ackumulator)
   ============================================================ */
const LIVE_ACC = SIMC.makeAccumulator(); // { STEP: 1/120, acc: 0 } – B-10: src/sim-core.js
let lastT = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  if (!lastT) lastT = ts;
  let dt = (ts - lastT) / 1000;
  lastT = ts;
  if (S.state === "playing" && S.runMode === "daily" && dt > 0) S.dailyWall = (S.dailyWall || 0) + Math.min(dt, 1); // idea 5: slow-mo check
  if (dt > 0.05) dt = 0.05;
  if (dt <= 0) return;
  if (S.state !== "paused") update(dt);
  render();
  try { AudioFX.frame(); } catch (e) {} // v2: music state + warning cues (glide pack only)
  perfGovernor(ts);
  if (R3D.want) r3dGovernor(ts); // B-11: 3D quality tier / fallback (render only)
}
/* A9: adaptiv upplösning. Mäter verkliga bildrutor under spel; om medianen över ~2 s (120 bildrutor eller 2 s) ligger över
   26 ms (<38 fps) sänks DPR-taket ett steg (2 → 1.5 → 1) och canvasen byggs om. Höjs aldrig under
   sessionen (ingen pendling). Påverkar bara skärpa — aldrig fysik/tajming (fast 1/120-steg). */
const PERF = { last: 0, t0: 0, buf: [], steps: 0 };
function perfGovernor(ts) {
  const d = PERF.last ? ts - PERF.last : 0; PERF.last = ts;
  if (S.state !== "playing" || !d || d > 250) return;
  if (!PERF.buf.length) PERF.t0 = ts;
  PERF.buf.push(d);
  /* beslut efter 120 bildrutor ELLER ~2 s (minst 20 bildrutor) — en riktigt seg enhet (10 fps)
     ska inte behöva vänta 12 s innan skärpan sänks */
  if (PERF.buf.length < 120 && !(ts - PERF.t0 >= 2000 && PERF.buf.length >= 20)) return;
  const b = PERF.buf.sort((a, c) => a - c), med = b[b.length >> 1];
  PERF.buf.length = 0;
  const cur = S.dprCap || 2;
  if (med > 26 && cur > 1 && (window.devicePixelRatio || 1) > 1) {
    S.dprCap = cur >= 2 ? 1.5 : 1; PERF.steps++;
    resize();
  }
}

/* ============================================================
   Stage C — inställningar, coach, tillgänglighet (enbart UI/sparande).
   Rör ALDRIG fysik/RNG/hinder/svårighet eller Classic/Sky-regler.
   ============================================================ */
/* A8 (P2-3) + A9 (P2-2): reducerad rörelse = eget val om spelaren gjort ett, annars systemets
   prefers-reduced-motion. Resultatet cachas (anropas per partikel/flax) och nollställs vid ändring. */
let _rmCache = null;
const _rmMq = (() => { try { return window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null; } catch (e) { return null; } })();
try { if (_rmMq) (_rmMq.addEventListener ? _rmMq.addEventListener("change", () => { _rmCache = null; applyMotionClass(); }) : _rmMq.addListener(() => { _rmCache = null; applyMotionClass(); })); } catch (e) {}
window.DW_reducedMotion = function () { return reducedMotion(); }; // idé 4: Vävarens ledlinje (endast rendering)
function reducedMotion() {
  if (_rmCache !== null) return _rmCache;
  let v = false;
  try {
    const saved = window.SaveV2 ? SaveV2.get("reducedMotion") : false;
    const explicit = window.SaveV2 ? SaveV2.get("reducedMotionExplicit") === true : false;
    v = (explicit || saved === true) ? saved === true : !!(_rmMq && _rmMq.matches);
  } catch (e) { v = false; }
  _rmCache = v; return v;
}
function applyMotionClass() {
  try { document.body.classList.toggle("reduced-motion", reducedMotion()); } catch (e) {}
}
/* Språkbyte: applicera statiskt + rita om aktuell vy. */
function setLang(l) {
  if (!window.I18N) return "sv";
  const lang = I18N.setLang(l);
  try { if (window.SaveV2) SaveV2.set("lang", lang); } catch (e) {}
  try { syncSettingsUI(); } catch (e) {}
  // rita om aktuell vy på det nya språket
  try {
    if (S.state === "menu") { refreshMenu(); if (!menuOv.hidden) showMenu(); }
    else if (S.state === "ready") { if (S.runMode === "endless") showEndless(); else showReady(S.level); }
    else if (!overOv.hidden) showGameOver();
    else if (!clearOv.hidden) showClearPanel();
    if (worldsOv && !worldsOv.hidden) renderWorlds();
    if (!levelsOv.hidden) renderLevelGrid();
    try { if (dailyOv && !dailyOv.hidden) renderDaily(); } catch (e) {}
    try { if (birdsOv && !birdsOv.hidden) renderShop(); } catch (e) {}
  } catch (e) {}
  try { const el = document.getElementById("storageNotice"); if (el && !el.hidden && storageNoticeKey) { storageNoticeDismissed = false; const k = storageNoticeKey; storageNoticeKey = null; showStorageNotice(k); } } catch (e) {}
  if (window.Analytics) Analytics.emit("lang_change", { lang });
  return lang;
}
/* Phase 0: synlig version (inställningar) — från build-manifestet via window.GAME_BUILD. */
function versionText() {
  const b = window.GAME_BUILD || {};
  const v = window.GAME_VERSION || b.version || "?";
  const c = b.commit && b.commit !== "dev" ? " · " + String(b.commit).slice(0, 12) : "";
  const ch = b.channel && b.channel !== "production" ? " · " + b.channel : "";
  return (window.I18N ? I18N.t("version_label") : "Version") + " " + v + c + ch;
}
function syncSettingsUI() {
  try { const vl = document.getElementById("versionLine"); if (vl) vl.textContent = versionText(); } catch (e) {}
  try {
    const lang = (window.I18N ? I18N.lang : "sv");
    const sv = $("langSvBtn"), en = $("langEnBtn");
    if (sv) { sv.style.opacity = lang === "sv" ? "1" : "0.6"; sv.style.borderColor = lang === "sv" ? "#2b2118" : ""; }
    if (en) { en.style.opacity = lang === "en" ? "1" : "0.6"; en.style.borderColor = lang === "en" ? "#2b2118" : ""; }
    const mb = $("motionBtn");
    if (mb) mb.textContent = reducedMotion() ? ("🎞️ " + I18N.t("motion_reduced")) : ("🎞️ " + I18N.t("motion_full"));
    const vs = $("volSlider");
    if (vs) { try { vs.value = String(Math.round(AudioFX.volume * 100)); } catch (e) {} }
    const ms = $("musicSlider");
    if (ms) { try { ms.value = String(Math.round(AudioFX.musicVol * 100)); } catch (e) {} }
    // music row only when the active sound pack has music (legacy pack: none; draft pack: behind ?audio=v1-draft)
    const mr = $("musicRow"); if (mr) mr.hidden = !AudioFX.hasMusic();
    const mss = $("masterSlider"); if (mss) mss.value = String(Math.round(AudioFX.masterVol * 100));
    const lab = $("audioLabRow"); if (lab) lab.hidden = !SoundTest.available();
    try { Events.syncSettings(); } catch (e) {} // säsongsteman på/av
    const pb = $("audioPackBtn"); if (pb) pb.textContent = I18N.t(AudioFX.isGlide() ? "audio_pack_glide" : "audio_pack_legacy");
    try { if (window.GapsUI) GapsUI.syncSettingsExtras(); } catch (e) {}
    const pop = $("popupsBtn");
    if (pop && window.FeedbackFX) {
      const m = FeedbackFX.mode();
      const lab = m === "off" ? "popups_off" : m === "full" ? "popups_full" : "popups_minimal";
      pop.textContent = I18N.t(lab);
    }
  } catch (e) {}
}
function toggleMotion() {
  const v = !reducedMotion();
  try { if (window.SaveV2) { SaveV2.set("reducedMotion", v); SaveV2.set("reducedMotionExplicit", true); } } catch (e) {}
  _rmCache = null;
  applyMotionClass();
  try { syncSettingsUI(); } catch (e) {}
  if (window.Analytics) Analytics.emit("motion_change", { reduced: v });
}
/* Coach-tips per familj: visas en gång per familj, auto-dismiss,
   sett-flaggor sparas i v2 (lokalt, ingen nätverk). */
let _coachTimer = 0;
function familiesIntroducedAt(level) {
  try { return Object.keys(window.OBSTACLE_INTRO || {}).filter(id => window.OBSTACLE_INTRO[id] === level); }
  catch (e) { return []; }
}
function showCoachTip(level) {
  hideCoachTip(false);
  try {
    // Coach marks belong only to the opening tutorial stretch of each act.
    if ((Number(level) || 1) > 10) return;
    if (window.__DW_SIM || S.simMode) return;
    const seen = (window.SaveV2 && SaveV2.get("seenTips")) || {};
    const fresh = familiesIntroducedAt(level).filter(id => !seen[id]);
    if (window.thermalsActive && thermalsActive(S) && !seen.thermal) fresh.unshift("thermal"); // round 3 idea 1
    if (!fresh.length) return;
    const id = fresh[0];
    const el = $("coachTip");
    if (!el) return;
    el.textContent = I18N.t("coach_" + id);
    el.hidden = false;
    if (window.Analytics) Analytics.emit("coach_show", { fam: id, level });
    _coachTimer = setTimeout(() => hideCoachTip(true), 6000);
  } catch (e) {}
}
function hideCoachTip(markSeen) {
  try {
    if (_coachTimer) { clearTimeout(_coachTimer); _coachTimer = 0; }
    const el = $("coachTip");
    if (!el || el.hidden) return;
    el.hidden = true;
    if (markSeen && window.__DW_SIM !== true && !S.simMode) {
      const txt = el.textContent;
      // matcha mot alla coach-strängar (språkoberoende via båda språken)
      for (const L of ["sv", "en"]) {
        const tab = I18N.STRINGS[L] || {};
        for (const k of Object.keys(tab)) {
          if (k.indexOf("coach_") === 0 && tab[k] === txt && window.SaveV2) SaveV2.markTipSeen(k.slice(6));
        }
      }
    }
  } catch (e) {}
}

/* ---------- A3: lagringsnotis ---------- */
let storageNoticeKey = null, storageNoticeDismissed = false;
function showStorageNotice(key) {
  try {
    if (!key || (storageNoticeDismissed && key === storageNoticeKey)) return;
    storageNoticeKey = key; storageNoticeDismissed = false;
    const el = document.getElementById("storageNotice"), tx = document.getElementById("storageNoticeText");
    if (!el || !tx) return;
    tx.textContent = (window.I18N ? I18N.t(key) : key);
    const cb = document.getElementById("storageNoticeClose");
    if (cb) cb.setAttribute("aria-label", (window.I18N && I18N.lang === "en") ? "Close" : "Stäng");
    el.hidden = false;
  } catch (e) {}
}
function storageNoticeKeyNow(saveInfo) {
  const st = window.SafeStorage ? SafeStorage.status() : { mode: "local" };
  if (st.mode !== "local") return "storage_off";
  if (saveInfo && saveInfo.migrationFailed) return "storage_migrate";
  if (st.quotaHit || (st.failedKeys && st.failedKeys.length)) return "storage_quota";
  return null;
}
function initStorageNotice(saveInfo) {
  try {
    const cb = document.getElementById("storageNoticeClose");
    if (cb) cb.addEventListener("click", () => { storageNoticeDismissed = true; const el = document.getElementById("storageNotice"); if (el) el.hidden = true; });
    showStorageNotice(storageNoticeKeyNow(saveInfo));
    if (window.SafeStorage) SafeStorage.onIssue(() => showStorageNotice(storageNoticeKeyNow(saveInfo)));
  } catch (e) {}
}

/* ---------- boot ---------- */
function isFreshPlayer() {
  if (!window.SaveV2) return false;
  try {
    return SaveV2.get("idNew") === true && store.unlocked <= 1 && !store.best(1) && !store.isCleared("classic", 1) &&
      (SaveV2.getFeathers() | 0) === 0 && !Object.keys(SaveV2.get("seenTips") || {}).length;
  } catch (e) { return false; }
}
function boot() {
  // Identity V1: one class switches the whole Dipwing look (flag off ⇒ legacy look, same game)
  try { if (window.IDENTITY && IDENTITY.V1) { document.body.classList.add("id-v1"); } /* premium pass: menu button labels/icons are rendered by dwRefreshMenuChrome (41-icons.js) */ } catch (e) {}
  resize();
  // Stage C: versionerad sparning — migrera v1 → v2, återställ vid korruption
  let saveInfo = null;
  try {
    if (window.SaveV2) {
      saveInfo = SaveV2.load();
      // A page reload abandons an unstarted continue reservation: no charge is committed.
      SaveV2.cancelContinue();
      SaveV2.finishActiveRunWalletKeys();
    }
  } catch (e) {}
  try { store.migrateProgress(); } catch (e) {}
  // språk + rörelse + volym från v2 (sv/full/100 som standard)
  try {
    if (window.I18N && window.SaveV2) I18N.setLang(SaveV2.get("lang") || "en");
    else if (window.I18N) I18N.setLang("en");
  } catch (e) {}
  try { if (window.SaveV2) AudioFX.setVolume(SaveV2.get("soundVol") != null ? SaveV2.get("soundVol") : 1); } catch (e) {}
  try { const mv = window.SaveV2 ? Number(SaveV2.get("musicVol")) : NaN; AudioFX.setMusicVolume(Number.isFinite(mv) ? mv : 0.5); } catch (e) {}
  try { const xv = window.SaveV2 ? SaveV2.get("masterVol") : null; AudioFX.setMasterVolume(xv != null && Number.isFinite(Number(xv)) ? Number(xv) : 1); } catch (e) {}
  applyMotionClass();
  try { if (window.GapsPrefs) GapsPrefs.apply(); } catch (e) {}
  try { validateProgressMapping(); } catch (e) {}
  try { if (window.SaveV2) S.birdSkin = Econ.skin(); } catch (e) {} // Phase 1A: utrustad fågel
  try { if (window.SPECIES && SPECIES.syncFeats) SPECIES.syncFeats(); } catch (e) {}
  try { Econ.cosEquipped(); } catch (e) {} // v0.4: cache equipped cosmetics once (render never reads storage)
  setLevel(1);
  S.selectedLevel = 1;
  S.levelFilterWorld = Progress.worldDefForLevel(1).id;
  resetBird();
  buildGrid();
  showMenu();
  // F2 launch-fit: a brand-new player lands on the level-1 ready card (one tap to fly). The storage
  // notice, rotation veil and first-gesture audio still apply; "Menu" on the card skips it.
  try {
    if (window.GapsUI) {
      const ch = GapsUI.parseIncoming();
      if (ch) { GapsUI.openChallenge(); }
      else if (isFreshPlayer() && !/[?&]land=0(&|$)/.test(location.search)) showReady(1);
    } else if (isFreshPlayer() && !/[?&]land=0(&|$)/.test(location.search)) showReady(1);
  } catch (e) { try { if (isFreshPlayer() && !/[?&]land=0(&|$)/.test(location.search)) showReady(1); } catch (e2) {} }
  syncSettingsUI();
  initStorageNotice(saveInfo);
  if (saveInfo && (saveInfo.migrated || saveInfo.recovered) && window.Analytics)
    Analytics.emit("save_boot", saveInfo.recovered ? { recovered: true } : { migrated: true });
  setTimeout(resize, 60);
  requestAnimationFrame(loop);
  // Remove the inline first-paint loader only after the real menu and language are ready.
  try {
    const loader = document.getElementById("dipwingLoading");
    if (loader && loader.dataset.enabled === "1" && R3D.want && !R3D.failed && window.DW_BOOT) {
      // stor omgång fb (t288u): 3D build — keep the boot screen until the 3D menu has drawn (72-render3d.js finishes it), so
      // the 2D renderer is never visible at start. 2D only appears if 3D truly fails (r3dFail finishes the screen).
      DW_BOOT.progress(0.12); R3D.bootWait = true;
    } else if (loader && loader.dataset.enabled === "1") {
      loader.classList.add("is-leaving");
      const finish = () => { loader.hidden = true; loader.remove(); };
      if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) finish();
      else setTimeout(finish, 230);
    } else if (loader) {
      loader.hidden = true; loader.remove();
    }
  } catch (e) {}
}
if (document.readyState === "complete" || document.readyState === "interactive") boot();
else document.addEventListener("DOMContentLoaded", boot);

// exponera för test/felsökning.
// E1 (production lock): the full writable surface exists only in dev and dist-test. tools/build.mjs strips this
// block from dist/ and the Perchance package, which get the minimal frozen object below instead.
// This is hygiene, NOT anti-cheat: SaveV2 etc. still live in the same JS heap.
if (!window.__dipwing) window.__dipwing = Object.freeze({ prod: true, version: window.GAME_VERSION,
  verifyReceipt: rc => { try { return Daily.verify(rc); } catch (e) { return { ok: false, why: "error" }; } } });

})();
