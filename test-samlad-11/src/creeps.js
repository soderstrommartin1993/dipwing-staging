/* Tiny presentation + collection layer for airborne plankton (Kryp).
   It never enters S.pipes, scoring, rewards, coins, physics, or the sim hash.
   Rule: Kryp are eaten and collected in Kryp-album — Kryp are NEVER pets. */
(function () {
  "use strict";
  var dots = [], sparks = [], rngState = 1, schedule = [], spawned = 0, chirpCooldown = 0;
  var runCollected = 0, runGolden = 0, runSpecies = Object.create(null), creepFrac = 0;
  function activeCreepMul(S) {
    try {
      if (!S || !window.Vingtrad || !Vingtrad.getStats) return 1;
      var vt = Vingtrad.getStats(S.runMode, S.hardcore);
      return (vt && vt.active && vt.creepMul > 1) ? vt.creepMul : 1;
    } catch (e) { return 1; }
  }
  var STORE_KEY = "pfb_creeps_collection_v1";
  var SPECIES = {
    meadow: { id: "gnat", world: "meadow", sv: "Knott", en: "Gnats", worldSv: "Sommaräng", worldEn: "Summer Meadow", descSv: "Dansar i ljumma sommarsvärmar över ängen.", descEn: "Dances in warm summer swarms across the meadow.", color: ["#d8fff0", "#a8f5dc", "#fff2b0"], accent: "#7be8b5" },
    tropic: { id: "water-midge", world: "tropic", sv: "Sjömygg", en: "Water midges", worldSv: "Tropik", worldEn: "Tropics", descSv: "Glittrar i lagunens fuktiga dimma.", descEn: "Shimmers in the humid lagoon mist.", color: ["#d6fff5", "#b2f2e4", "#e5f6ff"], accent: "#58e0d8" },
    sunset: { id: "neon-midge", world: "sunset", sv: "Neonmygg", en: "Neon midges", worldSv: "Solnedgång", worldEn: "Sunset", descSv: "Lyser som små gnistor i kvällsglöden.", descEn: "Glows like tiny embers in the dusk light.", color: ["#fff0bd", "#ffd4ce", "#ffe6f1"], accent: "#ff9b6a" },
    winter: { id: "snow-flea", world: "winter", sv: "Snölopper", en: "Snow fleas", worldSv: "Vinter", worldEn: "Winter", descSv: "Hoppar frostigt bland iskristallerna.", descEn: "Hops briskly through frost and snow.", color: ["#effbff", "#d6ecff", "#ffffff"], accent: "#9ed6ff" },
    magic: { id: "star-plankton", world: "magic", sv: "Stjärnplankton", en: "Star plankton", worldSv: "Magi", worldEn: "Magic", descSv: "Svävar som stjärnstoft i nattluften.", descEn: "Drifts like stardust in the enchanted night.", color: ["#f4e7ff", "#d4f3ff", "#fff4cb"], accent: "#cfa8ff" }
  };
  /* Unika kryp-arter = det som 3D-ritningen (r3d-kryp.js) visar. Valet är en ren funktion av prickens
     egen fas (samma formel som r3d-kryp.js), så det som syns är det som samlas. Ingen ny slumpdragning,
     inga ändrade positioner. Gyllene = v % 25 === 0 (4 %), samma som den gyllene 3D-ritningen. */
  var KINDS = {
    ladybug: { id: "ladybug", world: "meadow", sv: "Nyckelpiga", en: "Ladybug", gene: "pat", target: "prick", tier: "ovanlig", cost: 2, accent: "#ff8a7a" },
    butterfly: { id: "butterfly", world: "meadow", sv: "Fjäril", en: "Butterfly", gene: "pat", target: "band", tier: "ovanlig", cost: 2, accent: "#ffc07a" },
    bee: { id: "bee", world: "meadow", sv: "Humla", en: "Bumblebee", gene: "pat", target: "slat", tier: "ovanlig", cost: 2, accent: "#ffe070" },
    beetle: { id: "beetle", world: "tropic", sv: "Skalbagge", en: "Beetle", gene: "c2", target: "moss", tier: "vanlig", cost: 3, accent: "#7fffd8" },
    firefly: { id: "firefly", world: "sunset", sv: "Eldfluga", en: "Firefly", gene: "c1", target: "barnsten", tier: "vanlig", cost: 3, accent: "#e4ff6a" },
    icemoth: { id: "icemoth", world: "winter", sv: "Iskristallmal", en: "Ice crystal moth", gene: "wing", target: "bred", tier: "vanlig", cost: 3, accent: "#bfefff" },
    wisp: { id: "wisp", world: "magic", sv: "Irrbloss", en: "Wisp", gene: "scarf", target: "korall", tier: "vanlig", cost: 3, accent: "#9dffe6" },
    golden: { id: "golden", world: "all", sv: "Gyllene kryp", en: "Golden gnat", gene: null, target: null, tier: "gyllene", cost: 1, accent: "#ffd859" }
  };
  var KIND_ORDER = ["ladybug", "butterfly", "bee", "beetle", "firefly", "icemoth", "wisp", "golden"];
  var WORLD_KINDS = { meadow: ["ladybug", "butterfly", "bee"], tropic: ["beetle"], sunset: ["firefly"], winter: ["icemoth"], magic: ["wisp"] };
  var WORLD_SV = { meadow: "Sommaräng", tropic: "Tropik", sunset: "Solnedgång", winter: "Vinter", magic: "Magi", all: "Alla världar" };
  var WORLD_EN = { meadow: "Summer Meadow", tropic: "Tropics", sunset: "Sunset", winter: "Winter", magic: "Magic", all: "All worlds" };
  function phaseV(ph) { return Math.floor(((Number(ph) || 0) / 6.283185307) * 1000) % 1000; }
  function kindOf(ph, world) {
    var v = phaseV(ph);
    if (v % 25 === 0) return "golden";
    var list = WORLD_KINDS[world] || WORLD_KINDS.meadow;
    return list[v % list.length];
  }
  function dropChances() { // exakt över v = 0..999, per värld där arten finns
    var out = {};
    Object.keys(WORLD_KINDS).forEach(function (w) {
      var c = {}, list = WORLD_KINDS[w];
      for (var v = 0; v < 1000; v++) { var k = v % 25 === 0 ? "golden" : list[v % list.length]; c[k] = (c[k] || 0) + 1; }
      Object.keys(c).forEach(function (k) { (out[k] = out[k] || {})[w] = c[k] / 10; });
    });
    return out;
  }
  var MAT_KEY = "pfb_creeps_material_v1";
  var MILESTONES = [
    { id: "total_10", kind: "total", target: 10, coins: 25, sv: "10 kryp uppätna", en: "10 gnats eaten" },
    { id: "total_30", kind: "total", target: 30, coins: 50, sv: "30 kryp uppätna", en: "30 gnats eaten" },
    { id: "total_75", kind: "total", target: 75, coins: 100, sv: "75 kryp uppätna", en: "75 gnats eaten" },
    { id: "total_150", kind: "total", target: 150, coins: 175, sv: "150 kryp uppätna", en: "150 gnats eaten" },
    { id: "gold_1", kind: "golden", target: 1, coins: 40, sv: "1 gyllene kryp", en: "1 golden gnat" },
    { id: "gold_5", kind: "golden", target: 5, coins: 100, sv: "5 gyllene kryp", en: "5 golden gnats" }
  ];
  function rand() { rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0; return rngState / 4294967296; }
  function collectionRead() {
    var out = { v: 1, total: 0, goldenTotal: 0, bySpecies: {}, goldenBySpecies: {}, claimed: {} };
    Object.keys(SPECIES).forEach(function (world) {
      var id = SPECIES[world].id;
      out.bySpecies[id] = 0;
      out.goldenBySpecies[id] = 0;
    });
    out.byKind = null;
    try {
      var raw = window.SafeStorage ? SafeStorage.get(STORE_KEY) : null;
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.v === 1 && typeof parsed === "object") {
        out.total = Math.max(0, Math.floor(Number(parsed.total) || 0));
        out.goldenTotal = Math.max(0, Math.floor(Number(parsed.goldenTotal) || 0));
        Object.keys(SPECIES).forEach(function (world) {
          var id = SPECIES[world].id;
          out.bySpecies[id] = Math.max(0, Math.floor(Number(parsed.bySpecies && parsed.bySpecies[id]) || 0));
          out.goldenBySpecies[id] = Math.max(0, Math.floor(Number(parsed.goldenBySpecies && parsed.goldenBySpecies[id]) || 0));
        });
        if (parsed.byKind && typeof parsed.byKind === "object") {
          out.byKind = {};
          KIND_ORDER.forEach(function (k) { out.byKind[k] = Math.max(0, Math.floor(Number(parsed.byKind[k]) || 0)); });
        }
        if (parsed.claimed && typeof parsed.claimed === "object") {
          Object.keys(parsed.claimed).forEach(function (k) { if (parsed.claimed[k]) out.claimed[k] = true; });
        }
      }
    } catch (e) {}
    if (!out.byKind) out.byKind = legacyKinds(out);
    return out;
  }
  /* Äldre album räknade per värld. Tropik, Solnedgång, Vinter och Magi har en art var, så de flyttas rakt över.
     Sommarängens Knott delas lika på Nyckelpiga, Fjäril och Humla (de visades lika ofta). Gyllene räknas för sig. */
  function legacyKinds(col) {
    var k = {}; KIND_ORDER.forEach(function (id) { k[id] = 0; });
    var nonGold = function (sp) { return Math.max(0, (col.bySpecies[sp] | 0) - ((col.goldenBySpecies && col.goldenBySpecies[sp]) | 0)); };
    var g = nonGold("gnat");
    k.ladybug = Math.ceil(g / 3); k.butterfly = Math.floor(g / 3); k.bee = g - k.ladybug - k.butterfly;
    k.beetle = nonGold("water-midge"); k.firefly = nonGold("neon-midge"); k.icemoth = nonGold("snow-flea"); k.wisp = nonGold("star-plankton");
    k.golden = col.goldenTotal | 0;
    return k;
  }
  function materialRead() { return materialStore().used; }
  /* testlänk: relikbonus ligger i samma materialnyckel som förbrukat (bonus per art), inget andra DNA-system. */
  function materialStore() {
    var used = {}, bonus = {}; KIND_ORDER.forEach(function (k) { used[k] = 0; bonus[k] = 0; });
    try {
      var raw = window.SafeStorage ? SafeStorage.get(MAT_KEY) : null;
      var p = raw ? JSON.parse(raw) : null;
      if (p && p.v === 1) {
        if (p.used && typeof p.used === "object") KIND_ORDER.forEach(function (k) { used[k] = Math.max(0, Math.floor(Number(p.used[k]) || 0)); });
        if (p.bonus && typeof p.bonus === "object") KIND_ORDER.forEach(function (k) { bonus[k] = Math.max(0, Math.floor(Number(p.bonus[k]) || 0)); });
      }
    } catch (e) {}
    return { used: used, bonus: bonus };
  }
  function materialStoreWrite(st) {
    try { if (window.SafeStorage) SafeStorage.set(MAT_KEY, JSON.stringify({ v: 1, used: st.used, bonus: st.bonus })); return true; } catch (e) { return false; }
  }
  /* Relik (utrustning): 10 % / 20 % mer DNA-material från uppätna kryp, av samma art som åts.
     Bråkdelar sparas per art (relicFrac) så att även små mängder blir hela material med tiden. */
  var relicFrac = {};
  function relicRate() {
    try { return window.Utrustning && typeof Utrustning.dnaBonus === "function" ? Math.max(0, Number(Utrustning.dnaBonus()) || 0) : 0; } catch (e) { return 0; }
  }
  function relicBonus(kindCounts) {
    var rate = relicRate(); if (!(rate > 0)) return 0;
    var st = materialStore(), add = 0;
    Object.keys(kindCounts).forEach(function (k) {
      if (!KINDS[k]) return;
      relicFrac[k] = (relicFrac[k] || 0) + (kindCounts[k] | 0) * rate;
      var whole = Math.floor(relicFrac[k] + 1e-9);
      if (whole > 0) { relicFrac[k] -= whole; st.bonus[k] = (st.bonus[k] | 0) + whole; add += whole; }
    });
    if (add > 0) materialStoreWrite(st);
    return add;
  }
  /* Lager = insamlade (livstid, albumet) + relikbonus minus förbrukade. Albumets siffror och milstolpar ändras aldrig av förbrukning eller bonus. */
  function material() {
    var col = collectionRead(), mst = materialStore(), used = mst.used, ch = dropChances(), out = {};
    KIND_ORDER.forEach(function (k) {
      var def = KINDS[k], got = col.byKind[k] | 0, bon = mst.bonus[k] | 0;
      out[k] = { id: k, sv: def.sv, en: def.en, world: def.world, worldSv: WORLD_SV[def.world], worldEn: WORLD_EN[def.world], gene: def.gene, target: def.target, tier: def.tier, cost: def.cost,
        accent: def.accent, collected: got, bonus: bon, used: used[k] | 0, stock: Math.max(0, got + bon - (used[k] | 0)), drop: ch[k] || {} };
    });
    return out;
  }
  function useMaterial(kind, n) {
    if (!KINDS[kind]) return { ok: false, reason: "unknown" };
    n = Math.max(1, Math.floor(Number(n) || 1));
    var m = material()[kind];
    if (m.stock < n) return { ok: false, reason: "material", stock: m.stock };
    var mst = materialStore(); mst.used[kind] = (mst.used[kind] | 0) + n;
    if (!materialStoreWrite(mst)) return { ok: false, reason: "storage" };
    return { ok: true, kind: kind, n: n, stock: m.stock - n };
  }
  function collectionWrite(data) {
    try { if (window.SafeStorage) SafeStorage.set(STORE_KEY, JSON.stringify(data)); } catch (e) {}
  }
  function milestoneProgress(m, col) {
    if (!col) col = collectionRead();
    return m.kind === "golden" ? (col.goldenTotal | 0) : (col.total | 0);
  }
  function milestones() {
    var col = collectionRead();
    return MILESTONES.map(function (m) {
      var prog = milestoneProgress(m, col);
      var claimed = !!(col.claimed && col.claimed[m.id]);
      return { id: m.id, kind: m.kind, target: m.target, coins: m.coins, sv: m.sv, en: m.en, prog: prog, ready: prog >= m.target && !claimed, claimed: claimed };
    });
  }
  function unclaimedMilestoneCount() {
    return milestones().filter(function (m) { return m.ready; }).length;
  }
  function claimMilestone(id) {
    var m = MILESTONES.find(function (x) { return x.id === id; });
    if (!m) return { ok: false, reason: "unknown" };
    var col = collectionRead();
    if (col.claimed && col.claimed[id]) return { ok: false, reason: "claimed" };
    var prog = milestoneProgress(m, col);
    if (prog < m.target) return { ok: false, reason: "locked" };
    var paid = window.SaveV2 ? SaveV2.earnCoins(m.coins, "kryp-album:" + id, "kryp-album") : { ok: false, reason: "wallet" };
    if (!paid.ok && !paid.duplicate) return { ok: false, reason: paid.reason || "wallet" };
    col.claimed[id] = true;
    collectionWrite(col);
    return { ok: true, coins: m.coins };
  }
  function refreshRunCounter() {
    var el = document.getElementById("creepRunCount");
    if (!el) return;
    var english = !!(window.I18N && I18N.lang === "en");
    var prev = Number(el.getAttribute("data-n") || 0);
    el.innerHTML = '<span class="ck-star" aria-hidden="true">✦</span>' + (english ? "Gnats" : "Kryp") + " <b>" + runCollected + "</b>";
    el.setAttribute("data-n", String(runCollected));
    el.hidden = false;
    if (runCollected > prev) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); clearTimeout(el._bumpT); el._bumpT = setTimeout(function () { el.classList.remove("bump"); }, 260); }
    el.setAttribute("aria-label", (english ? "Air plankton collected this run: " : "Kryp uppätna denna runda: ") + runCollected);
    el.title = english ? "Air plankton collected" : "Kryp uppätna";
  }
  function reset(seed, cfg) {
    dots = []; sparks = []; rngState = (Number(seed) >>> 0) || 1; spawned = 0; chirpCooldown = 0;
    runCollected = 0; runGolden = 0; runSpecies = Object.create(null); creepFrac = 0;
    var c = cfg && cfg.creep;
    schedule = c && Array.isArray(c.swarmGates) ? c.swarmGates.slice(0, 10).map(Number).filter(function (n) { return n > 0 && Number.isFinite(n); }) : [];
    refreshRunCounter();
  }
  function isTimingOrWarning(ob, S) {
    if (!ob) return false;
    var mod = window.OBSTACLES && window.OBSTACLES[ob.fam];
    if (ob.state === "warn" || ob.warnOn) return true;
    if (mod && mod.timing) return true;
    if (mod && typeof mod.warningVisible === "function") {
      try { if (mod.warningVisible(ob, S)) return true; } catch (e) {}
    }
    if (mod && typeof mod.phase === "function") {
      try { if (mod.phase(ob) === "warn") return true; } catch (e) {}
    }
    return false;
  }
  function coinNear(coins, x, y) {
    for (var i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (!c || c.collected || c.missed) continue;
      var radius = Math.max(0, Number(c.radius) || 9) + 18;
      if (Math.hypot(x - Number(c.x), y - Number(c.y)) < radius) return true;
    }
    return false;
  }
  function onSpawn(S, newObstacles, previousObstacle, placedCoins) {
    var gate = Number(S.spawnCount) || 0;
    if (!schedule.includes(gate) || dots.length >= 30 || !newObstacles || newObstacles.length !== 1) return;
    var left = previousObstacle, right = newObstacles[0];
    if (!left || !right || left.fam === "weave" || right.fam === "weave" || left.twin || right.twin) return;
    if (isTimingOrWarning(left, S) || isTimingOrWarning(right, S)) return;
    var gapWidth = right.x - (left.x + left.w);
    if (gapWidth < 120) return;
    var edge = 18;
    var topL = left.gapY - left.gap / 2 + edge, botL = left.gapY + left.gap / 2 - edge;
    var topR = right.gapY - right.gap / 2 + edge, botR = right.gapY + right.gap / 2 - edge;
    if (botL <= topL || botR <= topR) return;
    var species = SPECIES[S.worldKey] || SPECIES.meadow;
    var color = species.color, coins = Array.isArray(placedCoins) ? placedCoins : [];
    var planned = [];
    for (var i = 0; i < 3; i++) {
      var fx = (i + 1) / 4, x = left.x + left.w + gapWidth * fx;
      var top = topL + (topR - topL) * fx, bottom = botL + (botR - botL) * fx;
      if (bottom - top < 24) return;
      var center = (top + bottom) / 2;
      var spread = Math.max(4, Math.min(18, (bottom - top) * 0.20));
      var y = Math.max(top, Math.min(bottom, center + (rand() - 0.5) * spread * 2));
      if (coinNear(coins, x, y)) {
        var alternatives = [center, top + (bottom - top) * 0.32, top + (bottom - top) * 0.68];
        y = alternatives.find(function (candidate) { return !coinNear(coins, x, candidate); });
        if (y == null) return;
      }
      var gySafe = (S.H || 800) - (S.groundH || 92) - 26;
      var minY = Math.max(54, top), maxY = Math.min(gySafe, bottom);
      var room = Math.max(0, Math.min(y - minY, maxY - y));
      var ampY = Math.max(Math.min(18, room), Math.min(34, 18 + room * 0.45));
      var ampX = Math.min(24, Math.max(14, gapWidth * 0.14));
      var isGold = rand() < 0.08;
      var dot = { x: x, y: y, baseY: y, baseX: x, minY: minY, maxY: maxY, phase: rand() * Math.PI * 2, path: Math.floor(rand() * 4), amp: ampY, ampX: ampX, fq: 0.75 + rand() * 0.65, ox: 0, variant: Math.floor(rand() * 3),
        color: isGold ? "#ffd859" : color[(spawned + i) % color.length], r: isGold ? 2.8 : (2.1 + rand() * 0.6), age: 0, species: species.id, golden: isGold };
      dot.kind = kindOf(dot.phase, SPECIES[S.worldKey] ? S.worldKey : "meadow");
      dot.golden = dot.kind === "golden";
      if (dot.golden) { dot.color = "#ffd859"; dot.r = 2.8; } else if (isGold) { dot.color = color[(spawned + i) % color.length]; dot.r = 2.1 + ((phaseV(dot.phase) % 7) / 7) * 0.6; }
      planned.push(dot);
    }
    if (dots.length + planned.length > 30) return;
    for (var j = 0; j < planned.length; j++) dots.push(planned[j]);
    spawned++;
  }
  function update(dt, S, speed) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    var reduced = false; try { reduced = !!(window.DW_reducedMotion && window.DW_reducedMotion()); } catch (e) {}
    chirpCooldown = Math.max(0, chirpCooldown - dt); var dkFirst = null;
    var scroll = Math.max(0, Number(speed) || Number(S.curSpeed) || Number(S.cfg && S.cfg.speed) || 0) * dt;
    var eaten = 0, goldenEaten = 0, speciesEaten = Object.create(null), goldSpecies = Object.create(null), kindEaten = Object.create(null);
    for (var i = dots.length - 1; i >= 0; i--) {
      var d = dots[i]; d.x -= scroll; d.age += dt;
      if (!reduced) {
        var w = d.age * 2.1 * (d.fq || 1) + d.phase, ay = d.amp == null ? 20 : d.amp, ax = d.ampX == null ? Math.min(22, ay * 0.75) : d.ampX, nx, ny;
        if (d.path === 1) { nx = Math.sin(w) * ax; ny = Math.sin(2 * w) * ay * 0.85; }
        else if (d.path === 2) { nx = Math.sin(w * 0.65) * ax * 0.9; ny = Math.sin(w * 1.15) * ay * 0.7 + Math.cos(w * 0.45) * ay * 0.3; }
        else if (d.path === 3) { nx = Math.cos(w * 1.2) * ax * 0.85; ny = Math.sin(w * 0.8) * ay * 0.95; }
        else { nx = Math.cos(w) * ax * 0.85; ny = Math.sin(w) * ay * 0.9; }
        d.x += nx - (d.ox || 0); d.ox = nx;
        var rawY = d.baseY + ny;
        d.y = (d.minY != null && d.maxY != null && d.maxY > d.minY) ? Math.max(d.minY, Math.min(d.maxY, rawY)) : rawY;
        d.vx = Math.cos(w);
      }
      // Utrustning: en utrustad amulett drar närliggande kryp mjukt mot fågeln (bara krypens presentationslager;
      // rör inte hinder, fysik eller träffytor).
      if (S.state === "playing" && S.bird && window.Utrustning && Utrustning.krypPull) {
        var pullR = 0; try { pullR = Utrustning.krypPull() || 0; } catch (eP) { pullR = 0; }
        if (pullR > 0) {
          var pdx = S.bird.x - d.x, pdy = S.bird.y - d.y, pd = Math.hypot(pdx, pdy);
          if (pd > 1 && pd < pullR) { var step = Math.min(pd, 70 * dt * (1 - pd / pullR) + 20 * dt); d.x += pdx / pd * step; d.y += pdy / pd * step; if (d.baseY != null) d.baseY += pdy / pd * step; }
        }
      }
      if (S.state === "playing" && S.bird && Math.hypot(S.bird.x - d.x, S.bird.y - d.y) < 20) {
        sparks.push({ x: d.x, y: d.y, t: 0, gold: !!d.golden }); dots.splice(i, 1);
        eaten++; speciesEaten[d.species] = (speciesEaten[d.species] || 0) + 1;
        var dk = d.kind || (d.golden ? "golden" : null); if (dk) kindEaten[dk] = (kindEaten[dk] || 0) + 1; var dkFirst = dkFirst || dk;
        if (d.golden) { goldenEaten++; goldSpecies[d.species] = (goldSpecies[d.species] || 0) + 1; }
      } else if (d.x < -40) dots.splice(i, 1);
    }
    if (eaten && !S.simMode) {
      var cMul = activeCreepMul(S), extra = 0;
      if (cMul > 1) { creepFrac += eaten * (cMul - 1); extra = Math.floor(creepFrac + 1e-9); creepFrac -= extra; }
      var counted = eaten + extra;
      var firstSp = Object.keys(speciesEaten)[0];
      if (extra > 0 && firstSp) speciesEaten[firstSp] = (speciesEaten[firstSp] || 0) + extra;
      if (extra > 0 && dkFirst) kindEaten[dkFirst] = (kindEaten[dkFirst] || 0) + extra;
      runCollected += counted; runGolden += goldenEaten;
      Object.keys(speciesEaten).forEach(function (id) { runSpecies[id] = (runSpecies[id] || 0) + speciesEaten[id]; });
      var store = collectionRead(); store.total += counted; store.goldenTotal += goldenEaten;
      Object.keys(kindEaten).forEach(function (id) { store.byKind[id] = (store.byKind[id] || 0) + kindEaten[id]; });
      Object.keys(speciesEaten).forEach(function (id) { store.bySpecies[id] = (store.bySpecies[id] || 0) + speciesEaten[id]; });
      Object.keys(goldSpecies).forEach(function (id) { store.goldenBySpecies[id] = (store.goldenBySpecies[id] || 0) + goldSpecies[id]; });
      collectionWrite(store); relicBonus(kindEaten); refreshRunCounter();
      if (chirpCooldown <= 0 && window.AudioFX) { try { AudioFX.play("chirp"); } catch (e) {} chirpCooldown = 0.18; }
    }
    for (var j = sparks.length - 1; j >= 0; j--) { sparks[j].t += dt; if (sparks[j].t > 0.28) sparks.splice(j, 1); }
  }
  function draw(ctx, S) {
    if (!ctx || !S) return;
    var reduced = false; try { reduced = !!(window.DW_reducedMotion && window.DW_reducedMotion()); } catch (e) {}
    ctx.save();
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i], pulse = reduced ? 1 : 0.78 + Math.sin(d.age * 4 + d.phase) * 0.16;
      ctx.globalAlpha = (d.golden ? 0.88 : 0.62) * pulse; ctx.fillStyle = d.color;
      ctx.shadowColor = d.golden ? "#ffb800" : d.color; ctx.shadowBlur = d.golden ? 12 : 8;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 2, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.globalAlpha = 0.8; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(d.x - 0.5, d.y - 0.7, Math.max(0.6, d.r * 0.35), 0, Math.PI * 2); ctx.fill();
    }
    for (var j = sparks.length - 1; j >= 0; j--) {
      var s = sparks[j], a = 1 - s.t / 0.28;
      ctx.globalAlpha = a; ctx.strokeStyle = s.gold ? "#ffd859" : "#fff8d7"; ctx.lineWidth = s.gold ? 2.4 : 1.8;
      ctx.beginPath(); ctx.moveTo(s.x - 5, s.y); ctx.lineTo(s.x + 5, s.y); ctx.moveTo(s.x, s.y - 5); ctx.lineTo(s.x, s.y + 5); ctx.stroke();
    }
    ctx.restore();
  }
  function collection() { return collectionRead(); }
  function visuals() { return dots.slice(0, 30).map(function (d) { return { x: d.x, y: d.y, r: d.r, color: d.color, age: d.age, ph: d.phase, variant: d.variant | 0, dir: d.vx || 0, golden: !!d.golden, kind: d.kind || null }; }); }
  function inspect() { return { activeDots: dots.length, scheduledGates: schedule.slice(), swarmCount: spawned, maxDots: 30, runCollected: runCollected, runGolden: runGolden, runSpecies: Object.assign({}, runSpecies) }; }
  function petCollectNearest(S, maxDist) {
    if (!dots.length || !S || !S.bird) return null;
    var bx = S.bird.x, by = S.bird.y, lim = maxDist || 260, bestIdx = -1, bestD = lim * lim;
    for (var i = 0; i < dots.length; i++) {
      var d = dots[i];
      if (d.x < 12 || d.x > S.W - 12) continue;
      var dx = d.x - bx, dy = d.y - by, d2 = dx * dx + dy * dy;
      if (d2 <= bestD) { bestD = d2; bestIdx = i; }
    }
    if (bestIdx < 0) return null;
    var target = dots[bestIdx];
    dots.splice(bestIdx, 1);
    sparks.push({ x: target.x, y: target.y, t: 0, gold: !!target.golden });
    if (!S.simMode) {
      var pMul = activeCreepMul(S), pExtra = 0;
      if (pMul > 1) { creepFrac += (pMul - 1); pExtra = Math.floor(creepFrac + 1e-9); creepFrac -= pExtra; }
      var pCnt = 1 + pExtra;
      runCollected += pCnt;
      if (target.golden) runGolden += 1;
      runSpecies[target.species] = (runSpecies[target.species] || 0) + pCnt;
      var store = collectionRead();
      store.total += pCnt;
      if (target.golden) store.goldenTotal += 1;
      store.bySpecies[target.species] = (store.bySpecies[target.species] || 0) + pCnt;
      var tk = target.kind || (target.golden ? "golden" : null); if (tk) store.byKind[tk] = (store.byKind[tk] || 0) + pCnt;
      if (tk) { var pk = {}; pk[tk] = pCnt; relicBonus(pk); }
      if (target.golden) store.goldenBySpecies[target.species] = (store.goldenBySpecies[target.species] || 0) + 1;
      collectionWrite(store); refreshRunCounter();
      if (window.AudioFX) { try { AudioFX.play("chirp"); } catch (e) {} }
    }
    return { kind: "creep", x: target.x, y: target.y, golden: !!target.golden };
  }
  window.Creeps = Object.freeze({ kinds: KINDS, kindOrder: KIND_ORDER, kindOf: kindOf, material: material, useMaterial: useMaterial, materialKey: MAT_KEY, reset: reset, onSpawn: onSpawn, update: update, draw: draw, visuals: visuals, inspect: inspect, collection: collection, species: SPECIES, milestones: milestones, claimMilestone: claimMilestone, unclaimedMilestoneCount: unclaimedMilestoneCount, petCollectNearest: petCollectNearest });
})();
