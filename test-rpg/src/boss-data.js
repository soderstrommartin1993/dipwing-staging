/* DIPWING — Data-driven 3D bosses, minibosses & cosmetic boss sets.
   Pure, deterministic data/helpers; loaded only by the 3D/test builds. No simulation or collision ownership. */
(function () {
"use strict";

const LEVELS = {};
for (let w = 1; w <= 8; w++) {
  for (let l = 1; l <= 6; l++) {
    const legacy = l <= 5 ? (w - 1) * 5 + l : null;
    const signature = w === 1 && l === 6;
    const gameLevel = legacy != null ? legacy : signature ? 41 : null;
    LEVELS[`w${w}-l${l}`] = Object.freeze({ id: `w${w}-l${l}`, world: w, level: l,
      legacyLevel: legacy, gameLevel, signature });
  }
}

const WORLD_NAMES = Object.freeze([
  "Green Valley", "Tropic Lagoon", "Sunset Coast", "Neon City",
  "Glacier", "Rimewake", "Arcana Nebula", "Deep Space"
]);
const WORLD_NAMES_SV = Object.freeze([
  "Gröna dalen", "Tropiska lagunen", "Solnedgångskusten", "Neonstaden",
  "Glaciären", "Rimfrost", "Arkaniska nebulosan", "Djupa rymden"
]);

const BASE_RULES = Object.freeze({
  phases: 3, phaseBreak: 1.8, checkpoint: "current-phase", continueAllowed: false,
  warningMin: 1.0, beatMin: 1.15, birdRadius: 11, scrollSpeed: 190
});
const MINI_RULES = Object.freeze({
  phases: 2, phaseBreak: 1.6, checkpoint: "current-phase", continueAllowed: false,
  warningMin: 1.0, beatMin: 1.15, birdRadius: 11, scrollSpeed: 190
});

/* ---------- 1. Sommaräng: Ålmor (nv 40, 3 faser) — preserved for Round 7 backwards compatibility ---------- */
const ALMOR = Object.freeze({
  id: "almor", name: "Ålmor", epithet: "Tidvattenväktaren", worldId: "w1", worldKey: "meadow",
  levelLocal: 40, levelGlobal: 40, isMini: false, setId: "set_tidvatten",
  intro: "En forntida lagunål som vakar över sjön och vattenfallet.",
  body: Object.freeze({ style: "segmented-lagoon-eel", collision: false, plane: "depth" }),
  rules: BASE_RULES,
  phases: Object.freeze([
    Object.freeze({
      id: "water-pillars", title: "Vattenpelare", titleEn: "Water pillars", duration: 14.6, warning: 1.1,
      attacks: Object.freeze({ kind: "pillar", count: 9, firstImpact: 2.45, spacing: 1.36, duration: 0.46,
        rect: Object.freeze({ x0: 126, x1: 180, y0: 420, y1: 708 }),
        pattern: Object.freeze(["water", "cascade", "water", "tall", "cascade", "water", "water", "deep", "water"]),
        lanes: Object.freeze({
          water: Object.freeze({ y0: [378, 488], y1: [708, 708] }),
          tall: Object.freeze({ y0: [360, 372], y1: [708, 708] }),
          cascade: Object.freeze({ y0: [0, 0], y1: [200, 300] }),
          deep: Object.freeze({ y0: [0, 0], y1: [338, 350] })
        }),
        shape: "vertical-columns", symbol: "║" })
    }),
    Object.freeze({
      id: "flying-fish", title: "Flygfiskar", titleEn: "Flying fish", duration: 14.4, warning: 1.0,
      attacks: Object.freeze({ kind: "fish", count: 9, firstImpact: 2.25, spacing: 1.36, duration: 0.44,
        rect: Object.freeze({ x0: 105, x1: 213, y0: 402, y1: 476 }),
        pattern: Object.freeze(["low", "high", "low", "dive", "low", "high", "low", "dive", "low"]),
        lanes: Object.freeze({
          low: Object.freeze({ y0: [360, 440], y1: [708, 708] }),
          high: Object.freeze({ y0: [190, 250], y1: [708, 708] }),
          dive: Object.freeze({ y0: [0, 0], y1: [240, 300] })
        }),
        shape: "fish-chevron", symbol: "≋" })
    }),
    Object.freeze({
      id: "tide-and-tail", title: "Tidvatten och stjärtsvep", titleEn: "Tide and tail sweep", duration: 15.0,
      attacks: Object.freeze({ kind: "sequence", duration: 0.44, items: Object.freeze([
        Object.freeze({ kind: "tide", impactAt: 1.6, warning: 1.2, rect: Object.freeze({ x0: 0, x1: 480, y0: 600, y1: 720 }), shape: "wave-line", symbol: "≈" }),
        Object.freeze({ kind: "sweep", impactAt: 3.05, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 0, y1: 380 }), shape: "horizontal-sweep", symbol: "← →", lane: "upper" }),
        Object.freeze({ kind: "pillar", impactAt: 4.5, warning: 1.1, rect: Object.freeze({ x0: 126, x1: 180, y0: 360, y1: 600 }), shape: "vertical-columns", symbol: "║" }),
        Object.freeze({ kind: "sweep", impactAt: 5.95, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 400, y1: 600 }), shape: "horizontal-sweep", symbol: "← →", lane: "lower" }),
        Object.freeze({ kind: "sweep", impactAt: 7.4, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 0, y1: 380 }), shape: "horizontal-sweep", symbol: "← →", lane: "upper" }),
        Object.freeze({ kind: "pillar", impactAt: 8.85, warning: 1.1, rect: Object.freeze({ x0: 126, x1: 180, y0: 360, y1: 600 }), shape: "vertical-columns", symbol: "║" }),
        Object.freeze({ kind: "sweep", impactAt: 10.3, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 400, y1: 600 }), shape: "horizontal-sweep", symbol: "← →", lane: "lower" }),
        Object.freeze({ kind: "sweep", impactAt: 11.75, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 0, y1: 380 }), shape: "horizontal-sweep", symbol: "← →", lane: "upper" }),
        Object.freeze({ kind: "pillar", impactAt: 13.2, warning: 1.1, rect: Object.freeze({ x0: 126, x1: 180, y0: 360, y1: 600 }), shape: "vertical-columns", symbol: "║" })
      ]) })
    })
  ]),
  weakPoints: Object.freeze({ countPerPhase: 3, y: 300,
    yByPhase: Object.freeze([Object.freeze([330, 320, 330]), Object.freeze([260, 340, 320]), Object.freeze([470, 375, 330])]),
    travelStartX: 438, travelEndX: 153, travelDuration: 1.22,
    starts: Object.freeze([1.55, 5.25, 8.95]), phase3Sequence: Object.freeze([2, 0, 1]),
    shape: "golden-ring", plane: "game" })
});

/* Helper to build validated, exploit-proof 2-phase miniboss & 3-phase main boss definitions */
function freezePhase(p) { return Object.freeze(p); }
function makeMiniBoss(cfg) {
  return Object.freeze({
    id: cfg.id, name: cfg.name, epithet: cfg.epithet, worldId: cfg.worldId, worldKey: cfg.worldKey,
    levelLocal: 20, levelGlobal: cfg.levelGlobal, isMini: true, setId: cfg.setId,
    intro: cfg.intro,
    body: Object.freeze({ style: cfg.bodyStyle, collision: false, plane: "depth" }),
    rules: MINI_RULES,
    phases: Object.freeze([
      freezePhase({
        id: cfg.p1.id, title: cfg.p1.title, titleEn: cfg.p1.titleEn, duration: 12.2, warning: 1.1,
        attacks: Object.freeze({
          kind: cfg.p1.kind, count: 7, firstImpact: 2.35, spacing: 1.42, duration: 0.44,
          rect: Object.freeze({ x0: 122, x1: 186, y0: 400, y1: 708 }),
          pattern: Object.freeze(cfg.p1.pattern || ["low", "top", "tall", "low", "deep", "low", "top"]),
          lanes: Object.freeze({
            low: Object.freeze({ y0: [380, 465], y1: [708, 708] }),
            tall: Object.freeze({ y0: [345, 365], y1: [708, 708] }),
            top: Object.freeze({ y0: [0, 0], y1: [215, 290] }),
            deep: Object.freeze({ y0: [0, 0], y1: [340, 360] })
          }),
          shape: cfg.p1.shape || "vertical-columns", symbol: cfg.p1.symbol || "║"
        })
      }),
      freezePhase({
        id: cfg.p2.id, title: cfg.p2.title, titleEn: cfg.p2.titleEn, duration: 12.4, warning: 1.05,
        attacks: Object.freeze({
          kind: cfg.p2.kind, count: 7, firstImpact: 2.25, spacing: 1.42, duration: 0.44,
          rect: Object.freeze({ x0: 102, x1: 214, y0: 360, y1: 708 }),
          pattern: Object.freeze(cfg.p2.pattern || ["low", "high", "low", "dive", "low", "deep", "low"]),
          lanes: Object.freeze({
            low: Object.freeze({ y0: [375, 445], y1: [708, 708] }),
            high: Object.freeze({ y0: [210, 265], y1: [708, 708] }),
            dive: Object.freeze({ y0: [0, 0], y1: [230, 295] }),
            deep: Object.freeze({ y0: [0, 0], y1: [345, 365] })
          }),
          shape: cfg.p2.shape || "horizontal-sweep", symbol: cfg.p2.symbol || "≋"
        })
      })
    ]),
    weakPoints: Object.freeze({
      countPerPhase: 3, y: 310,
      yByPhase: Object.freeze([Object.freeze([320, 315, 330]), Object.freeze([280, 340, 440])]),
      travelStartX: 438, travelEndX: 153, travelDuration: 1.22,
      starts: Object.freeze([1.45, 4.7, 8.55]),
      shape: "golden-ring", plane: "game"
    })
  });
}

function makeMainBoss(cfg) {
  const s3 = cfg.p3;
  return Object.freeze({
    id: cfg.id, name: cfg.name, epithet: cfg.epithet, worldId: cfg.worldId, worldKey: cfg.worldKey,
    levelLocal: 40, levelGlobal: cfg.levelGlobal, isMini: false, setId: cfg.setId,
    intro: cfg.intro,
    body: Object.freeze({ style: cfg.bodyStyle, collision: false, plane: "depth" }),
    rules: BASE_RULES,
    phases: Object.freeze([
      freezePhase({
        id: cfg.p1.id, title: cfg.p1.title, titleEn: cfg.p1.titleEn, duration: 14.6, warning: 1.1,
        attacks: Object.freeze({
          kind: cfg.p1.kind, count: 9, firstImpact: 2.40, spacing: 1.36, duration: 0.45,
          rect: Object.freeze({ x0: 120, x1: 186, y0: 410, y1: 708 }),
          pattern: Object.freeze(cfg.p1.pattern || ["low", "top", "low", "tall", "top", "low", "deep", "low", "tall"]),
          lanes: Object.freeze({
            low: Object.freeze({ y0: [375, 475], y1: [708, 708] }),
            tall: Object.freeze({ y0: [348, 368], y1: [708, 708] }),
            top: Object.freeze({ y0: [0, 0], y1: [210, 295] }),
            deep: Object.freeze({ y0: [0, 0], y1: [340, 358] })
          }),
          shape: cfg.p1.shape || "vertical-columns", symbol: cfg.p1.symbol || "║"
        })
      }),
      freezePhase({
        id: cfg.p2.id, title: cfg.p2.title, titleEn: cfg.p2.titleEn, duration: 14.4, warning: 1.0,
        attacks: Object.freeze({
          kind: cfg.p2.kind, count: 9, firstImpact: 2.25, spacing: 1.36, duration: 0.44,
          rect: Object.freeze({ x0: 102, x1: 214, y0: 380, y1: 490 }),
          pattern: Object.freeze(cfg.p2.pattern || ["low", "high", "low", "dive", "low", "high", "low", "deep", "low"]),
          lanes: Object.freeze({
            low: Object.freeze({ y0: [365, 445], y1: [708, 708] }),
            high: Object.freeze({ y0: [195, 255], y1: [708, 708] }),
            dive: Object.freeze({ y0: [0, 0], y1: [235, 295] }),
            deep: Object.freeze({ y0: [0, 0], y1: [342, 360] })
          }),
          shape: cfg.p2.shape || "horizontal-sweep", symbol: cfg.p2.symbol || "≋"
        })
      }),
      freezePhase({
        id: s3.id, title: s3.title, titleEn: s3.titleEn, duration: 15.0,
        attacks: Object.freeze({ kind: "sequence", duration: 0.44, items: Object.freeze([
          Object.freeze({ kind: "tide", impactAt: 1.6, warning: 1.2, rect: Object.freeze({ x0: 0, x1: 480, y0: 600, y1: 720 }), shape: "wave-line", symbol: "≈" }),
          Object.freeze({ kind: s3.sweepKind || "sweep", impactAt: 3.05, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 0, y1: 380 }), shape: "horizontal-sweep", symbol: "← →", lane: "upper" }),
          Object.freeze({ kind: s3.colKind || "pillar", impactAt: 4.5, warning: 1.1, rect: Object.freeze({ x0: 124, x1: 184, y0: 355, y1: 600 }), shape: "vertical-columns", symbol: "║" }),
          Object.freeze({ kind: s3.sweepKind || "sweep", impactAt: 5.95, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 395, y1: 600 }), shape: "horizontal-sweep", symbol: "← →", lane: "lower" }),
          Object.freeze({ kind: s3.sweepKind || "sweep", impactAt: 7.4, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 0, y1: 380 }), shape: "horizontal-sweep", symbol: "← →", lane: "upper" }),
          Object.freeze({ kind: s3.colKind || "pillar", impactAt: 8.85, warning: 1.1, rect: Object.freeze({ x0: 124, x1: 184, y0: 355, y1: 600 }), shape: "vertical-columns", symbol: "║" }),
          Object.freeze({ kind: s3.sweepKind || "sweep", impactAt: 10.3, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 395, y1: 600 }), shape: "horizontal-sweep", symbol: "← →", lane: "lower" }),
          Object.freeze({ kind: s3.sweepKind || "sweep", impactAt: 11.75, warning: 1.0, rect: Object.freeze({ x0: 0, x1: 480, y0: 0, y1: 380 }), shape: "horizontal-sweep", symbol: "← →", lane: "upper" }),
          Object.freeze({ kind: s3.colKind || "pillar", impactAt: 13.2, warning: 1.1, rect: Object.freeze({ x0: 124, x1: 184, y0: 355, y1: 600 }), shape: "vertical-columns", symbol: "║" })
        ]) })
      })
    ]),
    weakPoints: Object.freeze({
      countPerPhase: 3, y: 300,
      yByPhase: Object.freeze([Object.freeze([320, 315, 430]), Object.freeze([265, 340, 320]), Object.freeze([470, 375, 325])]),
      travelStartX: 438, travelEndX: 153, travelDuration: 1.22,
      starts: Object.freeze([1.55, 5.25, 8.95]), phase3Sequence: Object.freeze([2, 0, 1]),
      shape: "golden-ring", plane: "game"
    })
  });
}

/* ---------- All 5 Minibosses (level 20 per world) & 4 new Main Bosses (level 40 per world) ---------- */
const MEADOW_MINI = makeMiniBoss({
  id: "meadow-mini", name: "Kvarngäddan", epithet: "Bäckens väktare",
  worldId: "w1", worldKey: "meadow", levelGlobal: 20, setId: "set_tidvatten",
  bodyStyle: "river-pike", intro: "En snabb strömgädda som bevakar kvarnbäcken.",
  p1: { id: "stream-jets", title: "Strömvirvlar", titleEn: "Stream jets", kind: "pillar", shape: "vertical-columns", symbol: "║" },
  p2: { id: "pike-leaps", title: "Gäddsprång", titleEn: "Pike leaps", kind: "fish", shape: "fish-chevron", symbol: "≋" }
});

const TROPIC_MINI = makeMiniBoss({
  id: "tropic-mini", name: "Palmgripen", epithet: "Lagunens spejare",
  worldId: "w2", worldKey: "tropic", levelGlobal: 60, setId: "set_djungel",
  bodyStyle: "jungle-raptor", intro: "En smidig djungelspejare som susar genom palmkronorna.",
  p1: { id: "bamboo-shoots", title: "Bambuskott", titleEn: "Bamboo shoots", kind: "vine", shape: "vertical-columns", symbol: "║" },
  p2: { id: "fruit-drop", title: "Kokosregn", titleEn: "Fruit drop", kind: "fruit", shape: "falling-orb", symbol: "●" }
});

const TROPIC_BOSS = makeMainBoss({
  id: "tropic-boss", name: "Koralia", epithet: "Tempelväktaren",
  worldId: "w2", worldKey: "tropic", levelGlobal: 80, setId: "set_djungel",
  bodyStyle: "temple-guardian", intro: "Djungelns uråldriga tempelväktare bland lianer och tropiska vindar.",
  p1: { id: "vine-whips", title: "Lianpiskor", titleEn: "Vine whips", kind: "vine", shape: "vertical-columns", symbol: "║" },
  p2: { id: "fruit-stones", title: "Frukt- och stenras", titleEn: "Falling fruit & stone", kind: "fruit", shape: "falling-orb", symbol: "●" },
  p3: { id: "tropical-cyclone", title: "Tropisk virvelvind", titleEn: "Tropical whirlwind", sweepKind: "cyclone", colKind: "vine" }
});

const SUNSET_MINI = makeMiniBoss({
  id: "sunset-mini", name: "Klippfalken", epithet: "Kvällsglödens spejare",
  worldId: "w3", worldKey: "sunset", levelGlobal: 100, setId: "set_solglod",
  bodyStyle: "cliff-falcon", intro: "En glödande klippfalk som dyker mot solnedgången.",
  p1: { id: "ember-plumes", title: "Glödstötar", titleEn: "Ember plumes", kind: "ember", shape: "falling-orb", symbol: "✦" },
  p2: { id: "cliff-dives", title: "Klippsvep", titleEn: "Cliff sweeps", kind: "dive", shape: "horizontal-sweep", symbol: "← →" }
});

const SUNSET_BOSS = makeMainBoss({
  id: "sunset-boss", name: "Solvik", epithet: "Glödväktaren",
  worldId: "w3", worldKey: "sunset", levelGlobal: 120, setId: "set_solglod",
  bodyStyle: "solar-guardian", intro: "Solnedgångens klippväktare med glödklot, dyksvep och värmeuppvind.",
  p1: { id: "ember-orbs", title: "Glödklot", titleEn: "Ember orbs", kind: "ember", shape: "falling-orb", symbol: "✦" },
  p2: { id: "solar-dives", title: "Dyksvep", titleEn: "Dive sweeps", kind: "dive", shape: "horizontal-sweep", symbol: "← →" },
  p3: { id: "thermal-updraft", title: "Värmeuppvind", titleEn: "Thermal updraft", sweepKind: "dive", colKind: "ember" }
});

const WINTER_MINI = makeMiniBoss({
  id: "winter-mini", name: "Rimuggla", epithet: "Snöfallets väktare",
  worldId: "w4", worldKey: "winter", levelGlobal: 140, setId: "set_frostkrona",
  bodyStyle: "frost-owl", intro: "En tyst rimuggla som styr istappar och köldbyar.",
  p1: { id: "icicle-rain", title: "Istappsregn", titleEn: "Icicle rain", kind: "icicle", shape: "vertical-columns", symbol: "▼" },
  p2: { id: "frost-gusts", title: "Köldbyar", titleEn: "Frost gusts", kind: "icewave", shape: "horizontal-sweep", symbol: "≋" }
});

const WINTER_BOSS = makeMainBoss({
  id: "winter-boss", name: "Borealis", epithet: "Frostväktaren",
  worldId: "w4", worldKey: "winter", levelGlobal: 160, setId: "set_frostkrona",
  bodyStyle: "frost-leviathan", intro: "Vinterns isväktare med fallande istappar, isvågor och snöbyar.",
  p1: { id: "falling-icicles", title: "Fallande istappar", titleEn: "Falling icicles", kind: "icicle", shape: "vertical-columns", symbol: "▼" },
  p2: { id: "ice-waves", title: "Isvågor", titleEn: "Ice waves", kind: "icewave", shape: "horizontal-sweep", symbol: "≋" },
  p3: { id: "blizzard-squalls", title: "Snöbyar", titleEn: "Blizzard squalls", sweepKind: "icewave", colKind: "icicle" }
});

const MAGIC_MINI = makeMiniBoss({
  id: "magic-mini", name: "Kristallmal", epithet: "Runornas spejare",
  worldId: "w5", worldKey: "magic", levelGlobal: 180, setId: "set_runstjarna",
  bodyStyle: "crystal-moth", intro: "En lysande kristallmal som väver runbågar i mörkret.",
  p1: { id: "crystal-shards", title: "Kristallskärvor", titleEn: "Crystal shards", kind: "crystal", shape: "vertical-columns", symbol: "◆" },
  p2: { id: "rune-arcs", title: "Runbågar", titleEn: "Rune arcs", kind: "rune", shape: "horizontal-sweep", symbol: "✧" }
});

const MAGIC_BOSS = makeMainBoss({
  id: "magic-boss", name: "Astralis", epithet: "Stjärnväktaren",
  worldId: "w5", worldKey: "magic", levelGlobal: 200, setId: "set_runstjarna",
  bodyStyle: "star-guardian", intro: "Magins run- och stjärnväktare med runstrålar, kristaller och portalsvep.",
  p1: { id: "rune-beams", title: "Runstrålar", titleEn: "Rune beams", kind: "rune", shape: "vertical-columns", symbol: "║" },
  p2: { id: "floating-crystals", title: "Svävande kristaller", titleEn: "Floating crystals", kind: "crystal", shape: "falling-orb", symbol: "◆" },
  p3: { id: "portal-sweeps", title: "Portalsvep", titleEn: "Portal sweeps", sweepKind: "portal", colKind: "rune" }
});

const ALL_BOSS_DATA = [
  MEADOW_MINI, ALMOR,
  TROPIC_MINI, TROPIC_BOSS,
  SUNSET_MINI, SUNSET_BOSS,
  WINTER_MINI, WINTER_BOSS,
  MAGIC_MINI, MAGIC_BOSS
];

const BOSS_ORDER = Object.freeze(ALL_BOSS_DATA.map(b => b.id));
const BOSSES_MAP = {};
const LEVEL_TO_BOSS = {};
for (const b of ALL_BOSS_DATA) {
  BOSSES_MAP[b.id] = Object.freeze({
    id: b.id, name: b.name, epithet: b.epithet,
    worldId: b.worldId, worldKey: b.worldKey,
    levelLocal: b.levelLocal, levelGlobal: b.levelGlobal,
    isMini: !!b.isMini, setId: b.setId,
    bodyStyle: b.body.style, data: b
  });
  LEVEL_TO_BOSS[b.levelGlobal] = b.id;
}
const BOSSES = Object.freeze(BOSSES_MAP);

function getBoss(id) { return BOSSES[String(id || "almor")] || null; }
function getBossForLevel(globalLevel) {
  const id = LEVEL_TO_BOSS[Number(globalLevel)];
  return id ? BOSSES[id] : null;
}

/* ---------- 5 Exclusive Cosmetic Boss Sets (100% cosmetic, earn-only, never sold in shop) ---------- */
const BOSS_SETS = Object.freeze([
  Object.freeze({
    id: "set_tidvatten", worldKey: "meadow", nameSv: "Tidvattenset", nameEn: "Tide Set",
    miniBossId: "meadow-mini", mainBossId: "almor",
    glowColor: "#54e8d2", glowColor2: "#ffe184",
    scarf: Object.freeze({ id: "boss_tidvatten_scarf", slot: "scarf", setId: "set_tidvatten", bossId: "meadow-mini", earnOnly: true, rarity: "epic", col: "#25b8b0", col2: "#b8fff2", nameSv: "Tidvattenshalsduk", nameEn: "Tide Scarf" }),
    hat:   Object.freeze({ id: "boss_tidvatten_hat",   slot: "hat",   setId: "set_tidvatten", bossId: "almor",       earnOnly: true, rarity: "legendary", col: "#54e8d2", col2: "#f5c96b", crownStyle: "tide", nameSv: "Lagunkrona", nameEn: "Lagoon Crown" }),
    trail: Object.freeze({ id: "boss_tidvatten_trail", slot: "trail", setId: "set_tidvatten", bossId: "almor",       earnOnly: true, rarity: "legendary", col: "#54e8d2", col2: "#fff2b5", nameSv: "Tidvattenspår", nameEn: "Tide Wing Trail" })
  }),
  Object.freeze({
    id: "set_djungel", worldKey: "tropic", nameSv: "Djungelset", nameEn: "Jungle Set",
    miniBossId: "tropic-mini", mainBossId: "tropic-boss",
    glowColor: "#46df7e", glowColor2: "#ffd24d",
    scarf: Object.freeze({ id: "boss_djungel_scarf", slot: "scarf", setId: "set_djungel", bossId: "tropic-mini", earnOnly: true, rarity: "epic", col: "#28a85a", col2: "#f4d35e", nameSv: "Lianhalsduk", nameEn: "Vine Scarf" }),
    hat:   Object.freeze({ id: "boss_djungel_hat",   slot: "hat",   setId: "set_djungel", bossId: "tropic-boss", earnOnly: true, rarity: "legendary", col: "#f4c842", col2: "#2fd16c", crownStyle: "temple", nameSv: "Tempelkrona", nameEn: "Temple Crown" }),
    trail: Object.freeze({ id: "boss_djungel_trail", slot: "trail", setId: "set_djungel", bossId: "tropic-boss", earnOnly: true, rarity: "legendary", col: "#46df7e", col2: "#ffe066", nameSv: "Tropikspår", nameEn: "Tropic Wing Trail" })
  }),
  Object.freeze({
    id: "set_solglod", worldKey: "sunset", nameSv: "Solglödsset", nameEn: "Sunfire Set",
    miniBossId: "sunset-mini", mainBossId: "sunset-boss",
    glowColor: "#ff7e36", glowColor2: "#ffe066",
    scarf: Object.freeze({ id: "boss_solglod_scarf", slot: "scarf", setId: "set_solglod", bossId: "sunset-mini", earnOnly: true, rarity: "epic", col: "#e85428", col2: "#ffcf5c", nameSv: "Glödhalsduk", nameEn: "Ember Scarf" }),
    hat:   Object.freeze({ id: "boss_solglod_hat",   slot: "hat",   setId: "set_solglod", bossId: "sunset-boss", earnOnly: true, rarity: "legendary", col: "#ff8c38", col2: "#ffe375", crownStyle: "solar", nameSv: "Solglödskrona", nameEn: "Solar Crown" }),
    trail: Object.freeze({ id: "boss_solglod_trail", slot: "trail", setId: "set_solglod", bossId: "sunset-boss", earnOnly: true, rarity: "legendary", col: "#ff7e36", col2: "#fff099", nameSv: "Solglödsspår", nameEn: "Sunfire Wing Trail" })
  }),
  Object.freeze({
    id: "set_frostkrona", worldKey: "winter", nameSv: "Frostkronset", nameEn: "Frostcrown Set",
    miniBossId: "winter-mini", mainBossId: "winter-boss",
    glowColor: "#78e2ff", glowColor2: "#d8f4ff",
    scarf: Object.freeze({ id: "boss_frostkrona_scarf", slot: "scarf", setId: "set_frostkrona", bossId: "winter-mini", earnOnly: true, rarity: "epic", col: "#3ca7e8", col2: "#dff8ff", nameSv: "Rimfrosthalsduk", nameEn: "Rime Scarf" }),
    hat:   Object.freeze({ id: "boss_frostkrona_hat",   slot: "hat",   setId: "set_frostkrona", bossId: "winter-boss", earnOnly: true, rarity: "legendary", col: "#8ae8ff", col2: "#ffffff", crownStyle: "frost", nameSv: "Frostkrona", nameEn: "Frost Crown" }),
    trail: Object.freeze({ id: "boss_frostkrona_trail", slot: "trail", setId: "set_frostkrona", bossId: "winter-boss", earnOnly: true, rarity: "legendary", col: "#78e2ff", col2: "#a8ffe8", nameSv: "Norrskensspår", nameEn: "Aurora Wing Trail" })
  }),
  Object.freeze({
    id: "set_runstjarna", worldKey: "magic", nameSv: "Runstjärneset", nameEn: "Runestar Set",
    miniBossId: "magic-mini", mainBossId: "magic-boss",
    glowColor: "#b878ff", glowColor2: "#ffe47a",
    scarf: Object.freeze({ id: "boss_runstjarna_scarf", slot: "scarf", setId: "set_runstjarna", bossId: "magic-mini", earnOnly: true, rarity: "epic", col: "#7d4ce0", col2: "#ffd966", nameSv: "Runhalsduk", nameEn: "Rune Scarf" }),
    hat:   Object.freeze({ id: "boss_runstjarna_hat",   slot: "hat",   setId: "set_runstjarna", bossId: "magic-boss", earnOnly: true, rarity: "legendary", col: "#b878ff", col2: "#ffe47a", crownStyle: "star", nameSv: "Stjärnkrona", nameEn: "Star Crown" }),
    trail: Object.freeze({ id: "boss_runstjarna_trail", slot: "trail", setId: "set_runstjarna", bossId: "magic-boss", earnOnly: true, rarity: "legendary", col: "#b878ff", col2: "#fff2a6", nameSv: "Stjärnfallsspår", nameEn: "Starfall Wing Trail" })
  })
]);

function cosmeticDef(slot, id) {
  if (!slot || !id) return null;
  for (const s of BOSS_SETS) {
    if (s[slot] && s[slot].id === id) return s[slot];
  }
  return null;
}

function rewardsForBoss(bossId) {
  const out = [];
  for (const s of BOSS_SETS) {
    if (s.miniBossId === bossId) out.push(s.scarf);
    if (s.mainBossId === bossId) out.push(s.hat, s.trail);
  }
  return out;
}

function activeBossSet(equipped) {
  if (!equipped || typeof equipped !== "object") return null;
  for (const s of BOSS_SETS) {
    if (equipped.scarf === s.scarf.id && equipped.hat === s.hat.id && equipped.trail === s.trail.id) {
      return s;
    }
  }
  return null;
}

/* ---------- Deterministic timeline & validation (supports all 10 bosses, default = "almor") ---------- */
function rng(seed) {
  let s = Number(seed) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function bossObj(bossId) {
  const b = getBoss(bossId || "almor");
  return b ? b.data : ALMOR;
}

const WORLD_DIFF_SCALE = Object.freeze({ meadow: 1.00, tropic: 0.96, sunset: 0.92, winter: 0.88, magic: 0.84 });
const TIER_DIFF_SCALE = Object.freeze({ 1: 1.00, 2: 0.93, 3: 0.86 });
const MIN_SCALED_WARNING = 0.72;
const MIN_SCALED_SPACING = 0.95;
function bossDiffScale(bossId, starTier) {
  const B = bossObj(bossId);
  const ws = WORLD_DIFF_SCALE[B.worldKey] || 1.0;
  const t = Math.max(1, Math.min(3, Math.floor(Number(starTier) || 1)));
  const ts = TIER_DIFF_SCALE[t] || 1.0;
  return Number((ws * ts).toFixed(4));
}

function makeTimeline(phaseNo, seed, mercy, bossId, starTier) {
  const B = bossObj(bossId);
  const maxP = B.phases.length;
  const pIdx = Math.max(0, Math.min(maxP - 1, (Number(phaseNo) || 1) - 1));
  const p = B.phases[pIdx];
  const sc = bossDiffScale(bossId, starTier);
  const scaled = sc < 0.9999;
  const rnd = rng((Number(seed) >>> 0) ^ ((pIdx + 1) * 0x9e3779b9));
  let base;
  if (p.attacks.kind === "sequence") {
    const items = p.attacks.items;
    let prevOrig = items.length ? items[0].impactAt : 0;
    let prevScaled = prevOrig;
    base = items.map((a, i) => {
      const w = scaled ? Math.max(MIN_SCALED_WARNING, a.warning * (1 - (1 - sc) * 0.55)) : a.warning;
      let imp = a.impactAt;
      const spSc = 1 - (1 - sc) * 0.25;
      if (scaled && i > 0) {
        const gap = Math.max(MIN_SCALED_SPACING + 0.05, (a.impactAt - prevOrig) * spSc);
        imp = prevScaled + gap;
        prevOrig = a.impactAt;
        prevScaled = imp;
      } else if (i === 0) {
        prevOrig = a.impactAt;
        prevScaled = imp;
      }
      return Object.assign({}, a, { id: `p${pIdx + 1}-a${i + 1}`, impactAt: imp, warning: w, duration: p.attacks.duration,
        rect: Object.assign({}, a.rect) });
    });
  } else {
    const a = p.attacks;
    const spSc = 1 - (1 - sc) * 0.40;
    const effSpacing = scaled ? Math.max(MIN_SCALED_SPACING + 0.06, a.spacing * spSc) : a.spacing;
    const effWarning = scaled ? Math.max(MIN_SCALED_WARNING, p.warning * sc) : p.warning;
    const jitA = scaled ? 0.04 : 0.10;
    base = Array.from({ length: a.count }, (_, i) => {
      const rect = Object.assign({}, a.rect); let lane;
      const r = rnd();
      if (a.pattern) {
        lane = a.pattern[i % a.pattern.length];
        const L = a.lanes[lane], pick = rg => Math.round(rg[0] + r * (rg[1] - rg[0]));
        rect.y0 = pick(L.y0); rect.y1 = pick(L.y1);
      }
      return { id: `p${pIdx + 1}-a${i + 1}`, kind: a.kind, impactAt: a.firstImpact + i * effSpacing + (rnd() - 0.5) * jitA,
        warning: effWarning, duration: a.duration, rect, shape: a.shape, symbol: a.symbol, lane };
    });
  }
  const jitB = scaled ? 0.03 : 0.08;
  let lastImp = -Infinity;
  const attacks = base.map(a => {
    let imp = Number((a.impactAt + (rnd() - 0.5) * jitB).toFixed(3));
    if (scaled && Number.isFinite(lastImp) && imp - lastImp < MIN_SCALED_SPACING) {
      imp = Number((lastImp + MIN_SCALED_SPACING).toFixed(3));
    }
    lastImp = imp;
    const baseDur = a.duration || 0.44;
    const dur = scaled ? Number(Math.max(0.32, baseDur * sc).toFixed(3)) : baseDur;
    return Object.assign({}, a, {
      warning: Number(a.warning.toFixed(3)),
      impactAt: imp,
      duration: dur
    });
  });
  return attacks;
}
function makeWeakPoints(phaseNo, bossId, starTier) {
  const B = bossObj(bossId);
  const w = B.weakPoints;
  const maxP = B.phases.length;
  const p = Math.max(1, Math.min(maxP, Number(phaseNo) || 1));
  const ph = B.phases[p - 1];
  const sc = bossDiffScale(bossId, starTier);
  const scaled = sc < 0.9999;
  const anchor = (ph && ph.attacks && typeof ph.attacks.firstImpact === "number") ? ph.attacks.firstImpact : (ph && ph.attacks && ph.attacks.items && ph.attacks.items[0] ? ph.attacks.items[0].impactAt : 2.25);
  const seq = (p === 3 && w.phase3Sequence) ? w.phase3Sequence : [0, 1, 2];
  const spSc = 1 - (1 - sc) * 0.40;
  const travel = scaled ? Number((w.travelDuration * spSc).toFixed(3)) : w.travelDuration;
  const expPad = scaled ? Number((0.6 * spSc).toFixed(3)) : 0.6;
  return w.starts.map((origBornAt, i) => {
    const bornAt = scaled ? Number(Math.max(0.6, anchor + (origBornAt - anchor) * spSc + (w.travelDuration - travel)).toFixed(3)) : origBornAt;
    return {
      id: `p${p}-w${seq[i]}`, order: seq[i], bornAt, reachAt: Number((bornAt + travel).toFixed(3)),
      expireAt: Number((bornAt + travel + expPad).toFixed(3)),
      y: (w.yByPhase && w.yByPhase[p - 1] && w.yByPhase[p - 1][i]) || w.y,
      x0: w.travelStartX, x1: w.travelEndX, collected: false, missed: false
    };
  });
}
function checkpointAfterDeath(phase, deathsInPhase) {
  return { phase: Math.max(1, Math.min(3, Number(phase) || 1)),
    deathsInPhase: Math.max(0, Number(deathsInPhase) || 0), restart: true };
}
function worldTwoUnlocked(w1SignatureCleared, bossBeaten, originalUnlockedLegacy) {
  // Preserve previously unlocked progression, but new saves require both the signature flight and boss victory.
  return Number(originalUnlockedLegacy || 1) >= 6 || (!!w1SignatureCleared && !!bossBeaten);
}
function worldOneComplete(sixRegularFlightsCleared, bossBeaten) {
  return !!sixRegularFlightsCleared && !!bossBeaten;
}
function migrateLegacyProgress(rawKeys, migratedAt, bossSave) {
  const raw = rawKeys || {};
  const parse = key => { try { const v = raw[key]; const x = typeof v === "string" ? JSON.parse(v) : (v || {}); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch (e) { return {}; } };
  // V1 keys are the live progression mirrors. V2 (or its last-known-good backup) is a
  // recovery source for exports/older installs where those mirrors are absent or stale.
  const v2Primary = parse("pfb_save_v2");
  const v2Backup = parse("pfb_save_v2_backup");
  const v2 = Object.assign({}, v2Backup, v2Primary);
  const bestC = parse("pfb_best_v1"), bestS = parse("pfb_best_sky_v1");
  const clearC = parse("pfb_cleared_v1"), clearS = parse("pfb_cleared_sky_v1");
  const medals = parse("pfb_medals_v1"), records = {};
  const v2BestC = v2.best || {}, v2BestS = v2.bestSky || {};
  const v2ClearC = v2.cleared || {}, v2ClearS = v2.clearedSky || {};
  const v2Medals = v2.medals || {};
  const n0 = v => Math.max(0, Number(v) || 0);
  for (const entry of Object.values(LEVELS)) {
    const n = entry.legacyLevel; if (n == null) continue;
    records[entry.id] = {
      classic: { best: Math.max(n0(bestC && bestC[n]), n0(v2BestC[n])),
        cleared: !!(clearC && clearC[n]) || !!v2ClearC[n],
        medal: Math.max(n0(medals && medals.classic && medals.classic[n]), n0(v2Medals.classic && v2Medals.classic[n])) },
      sky: { best: Math.max(n0(bestS && bestS[n]), n0(v2BestS[n])),
        cleared: !!(clearS && clearS[n]) || !!v2ClearS[n],
        medal: Math.max(n0(medals && medals.sky && medals.sky[n]), n0(v2Medals.sky && v2Medals.sky[n])) }
    };
  }
  const originalUnlockedLegacy = Math.max(1, Number(raw.pfb_unlocked_v1) || 1, Number(v2.unlocked) || 1);
  return { version: 1, mappingVersion: "omg7-v3", migrated: true,
    migratedAt: migratedAt || new Date().toISOString(), originalUnlockedLegacy,
    unlockedLegacy: originalUnlockedLegacy, records, boss: bossSave && typeof bossSave === "object" ? bossSave : {} };
}

/* 7a (REVIEW_7 B1): validator for the boss script in its NATIVE format (kind + rect object). Called by boss.js
   before every fight. Combines DipwingSim.validateBossAttacks with plane/passage rules. */
const PLANE = Object.freeze({ w: 480, h: 800, ceil: 24, floor: 708, tideFloor: 600, minPassage: 66 });

function validateTimeline(attacks, Sim, bossId, starTier) {
  const B = bossObj(bossId);
  const sc = bossDiffScale(bossId, starTier);
  const scaled = sc < 0.9999;
  const minWarn = scaled ? MIN_SCALED_WARNING : B.rules.warningMin;
  const minBeat = scaled ? MIN_SCALED_SPACING : B.rules.beatMin;
  const errors = [];
  if (!Array.isArray(attacks) || !attacks.length) return ["empty timeline"];
  const tide = attacks.find(a => a.kind === "tide");
  const tideAt = tide ? Number(tide.impactAt) : Infinity;
  for (let i = 0; i < attacks.length; i++) {
    const a = attacks[i], id = String(a && a.id || ("attack-" + i));
    const w = Number(a && a.warning);
    if (!Number.isFinite(w) || w < minWarn - 1e-6 || w > 1.5) errors.push(id + ": warning must be " + minWarn + "–1.5 s");
    const r = a && a.rect;
    if (!r) { errors.push(id + ": missing rect"); continue; }
    const x0 = Number(r.x0), x1 = Number(r.x1), y0 = Number(r.y0), y1 = Number(r.y1);
    if (!(x0 >= 0 && x1 <= PLANE.w && x0 < x1 && y0 >= 0 && y1 <= PLANE.h && y0 < y1)) errors.push(id + ": rect outside game plane");
    if (a.kind === "tide") continue;
    const floor = Number(a.impactAt) >= tideAt ? PLANE.tideFloor : PLANE.floor;
    const above = Math.max(0, Math.min(y0, floor) - PLANE.ceil), below = Math.max(0, floor - Math.max(y1, PLANE.ceil));
    if (Math.max(above, below) < PLANE.minPassage) errors.push(id + ": no readable gap (≥ " + PLANE.minPassage + " px) at the bird's column");
  }
  const sorted = attacks.slice().sort((p, q) => Number(p.impactAt) - Number(q.impactAt));
  for (let i = 1; i < sorted.length; i++) if (Number(sorted[i].impactAt) - Number(sorted[i - 1].impactAt) < minBeat - 1e-6) errors.push(String(sorted[i].id) + ": beats < " + minBeat + " s apart");
  if (Sim && Sim.validateBossAttacks) {
    const norm = attacks.filter(a => a.kind !== "tide").map(a => ({ id: a.id, kind: "rect", warning: a.warning, impactAt: a.impactAt, x0: a.rect.x0, x1: a.rect.x1, y0: a.rect.y0, y1: a.rect.y1 }));
    for (const e of Sim.validateBossAttacks(norm)) if (!/beats/.test(e) && !(scaled && /warning < 1\.0s/.test(e))) errors.push(e);
  }
  return errors;
}

function validateWeakPoints(phaseNo, attacks, bossId, starTier) {
  const errors = [];
  for (const w of makeWeakPoints(phaseNo, bossId, starTier)) for (const a of attacks) {
    if (a.kind === "tide") { if (w.y + 11 >= PLANE.tideFloor && w.expireAt >= a.impactAt) errors.push(w.id + ": below the tide"); continue; }
    const overlapT = w.reachAt - 0.15 <= a.impactAt + a.duration && w.expireAt >= a.impactAt;
    if (overlapT && w.y + 11 > a.rect.y0 && w.y - 11 < a.rect.y1) errors.push(w.id + ": inside " + a.id);
  }
  return errors;
}

window.DipwingBossData = Object.freeze({
  VERSION: "boss-data-registry-2",
  BOSSES, BOSS_ORDER, getBoss, getBossForLevel,
  BOSS_SETS, cosmeticDef, rewardsForBoss, activeBossSet,
  LEVELS: Object.freeze(LEVELS), WORLD_NAMES, WORLD_NAMES_SV, ALMOR,
  WORLD_DIFF_SCALE, TIER_DIFF_SCALE, bossDiffScale,
  makeTimeline, makeWeakPoints, validateTimeline, validateWeakPoints,
  PLANE, checkpointAfterDeath, worldTwoUnlocked, worldOneComplete, migrateLegacyProgress
});
})();
