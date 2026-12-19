/* Tiny presentation + collection layer for airborne plankton.
   It never enters S.pipes, scoring, rewards, coins, physics, or the sim hash. */
(function () {
  "use strict";
  var dots = [], sparks = [], rngState = 1, schedule = [], spawned = 0, chirpCooldown = 0;
  var runCollected = 0, runSpecies = Object.create(null);
  var STORE_KEY = "pfb_creeps_collection_v1";
  var SPECIES = {
    meadow: { id: "gnat", sv: "Knott", en: "Gnats", color: ["#d8fff0", "#a8f5dc", "#fff2b0"] },
    tropic: { id: "water-midge", sv: "Sjömygg", en: "Water midges", color: ["#d6fff5", "#b2f2e4", "#e5f6ff"] },
    sunset: { id: "neon-midge", sv: "Neonmygg", en: "Neon midges", color: ["#fff0bd", "#ffd4ce", "#ffe6f1"] },
    winter: { id: "snow-flea", sv: "Snölopper", en: "Snow fleas", color: ["#effbff", "#d6ecff", "#ffffff"] },
    magic: { id: "star-plankton", sv: "Stjärnplankton", en: "Star plankton", color: ["#f4e7ff", "#d4f3ff", "#fff4cb"] }
  };
  function rand() { rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0; return rngState / 4294967296; }
  function collectionRead() {
    var out = { v: 1, total: 0, bySpecies: {} };
    try {
      var raw = window.SafeStorage ? SafeStorage.get(STORE_KEY) : null;
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.v === 1 && typeof parsed === "object") {
        out.total = Math.max(0, Math.floor(Number(parsed.total) || 0));
        Object.keys(SPECIES).forEach(function (world) {
          var id = SPECIES[world].id;
          out.bySpecies[id] = Math.max(0, Math.floor(Number(parsed.bySpecies && parsed.bySpecies[id]) || 0));
        });
      }
    } catch (e) {}
    return out;
  }
  function collectionWrite(data) {
    try { if (window.SafeStorage) SafeStorage.set(STORE_KEY, JSON.stringify(data)); } catch (e) {}
  }
  function text(key, fallback) {
    try { return window.I18N ? I18N.t(key) : fallback; } catch (e) { return fallback; }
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
    runCollected = 0; runSpecies = Object.create(null);
    var c = cfg && cfg.creep;
    schedule = c && Array.isArray(c.swarmGates) ? c.swarmGates.slice(0, 10).map(Number).filter(function (n) { return n > 0 && Number.isFinite(n); }) : [];
    refreshRunCounter();
  }
  function isTimingOrWarning(ob, S) {
    if (!ob) return false;
    var mod = window.OBSTACLES && window.OBSTACLES[ob.fam];
    if (ob.state === "warn" || ob.warnOn) return true;
    if (mod && mod.timing) return true; // keep the entire gap clear around warning/telegraph families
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
    // Three tiny lights travel through the interpolated safe corridor between consecutive gates.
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
      // Audit 1.0: livelier, freer flight paths (±18–34 px vertical, ±16–24 px horizontal) clamped strictly inside the safe corridor away from pipes & ground.
      var gySafe = (S.H || 800) - (S.groundH || 92) - 26;
      var minY = Math.max(54, top), maxY = Math.min(gySafe, bottom);
      var room = Math.max(0, Math.min(y - minY, maxY - y));
      var ampY = Math.max(Math.min(18, room), Math.min(34, 18 + room * 0.45));
      var ampX = Math.min(24, Math.max(14, gapWidth * 0.14));
      planned.push({ x: x, y: y, baseY: y, baseX: x, minY: minY, maxY: maxY, phase: rand() * Math.PI * 2, path: Math.floor(rand() * 4), amp: ampY, ampX: ampX, fq: 0.75 + rand() * 0.65, ox: 0, variant: Math.floor(rand() * 3),
        color: color[(spawned + i) % color.length], r: 2.1 + rand() * 0.6, age: 0, species: species.id });
    }
    if (dots.length + planned.length > 30) return;
    for (var j = 0; j < planned.length; j++) dots.push(planned[j]);
    spawned++;
  }
  function update(dt, S, speed) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    var reduced = false; try { reduced = !!(window.DW_reducedMotion && window.DW_reducedMotion()); } catch (e) {}
    chirpCooldown = Math.max(0, chirpCooldown - dt);
    var scroll = Math.max(0, Number(speed) || Number(S.curSpeed) || Number(S.cfg && S.cfg.speed) || 0) * dt;
    var eaten = 0, speciesEaten = Object.create(null);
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
      if (S.state === "playing" && S.bird && Math.hypot(S.bird.x - d.x, S.bird.y - d.y) < 20) {
        sparks.push({ x: d.x, y: d.y, t: 0 }); dots.splice(i, 1);
        eaten++; speciesEaten[d.species] = (speciesEaten[d.species] || 0) + 1;
      } else if (d.x < -40) dots.splice(i, 1);
    }
    if (eaten && !S.simMode) {
      runCollected += eaten;
      Object.keys(speciesEaten).forEach(function (id) { runSpecies[id] = (runSpecies[id] || 0) + speciesEaten[id]; });
      var store = collectionRead(); store.total += eaten;
      Object.keys(speciesEaten).forEach(function (id) { store.bySpecies[id] = (store.bySpecies[id] || 0) + speciesEaten[id]; });
      collectionWrite(store); refreshRunCounter();
      // A light beak-snap cue only: no points, Coins, Feathers, combo or item grants.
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
      ctx.globalAlpha = 0.62 * pulse; ctx.fillStyle = d.color;
      ctx.shadowColor = d.color; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 2, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0; ctx.globalAlpha = 0.75; ctx.fillStyle = "#fff";
      ctx.beginPath(); ctx.arc(d.x - 0.5, d.y - 0.7, Math.max(0.6, d.r * 0.35), 0, Math.PI * 2); ctx.fill();
    }
    for (var j = 0; j < sparks.length; j++) {
      var s = sparks[j], a = 1 - s.t / 0.28;
      ctx.globalAlpha = a; ctx.strokeStyle = "#fff8d7"; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(s.x - 4, s.y); ctx.lineTo(s.x + 4, s.y); ctx.moveTo(s.x, s.y - 4); ctx.lineTo(s.x, s.y + 4); ctx.stroke();
    }
    ctx.restore();
  }
  function collection() { return collectionRead(); }
  // Read-only render copy: the 3D renderer consumes this as a single InstancedMesh.
  // Returning coordinates never exposes a mutation path back into the game or sim.
  function visuals() { return dots.slice(0, 30).map(function (d) { return { x: d.x, y: d.y, r: d.r, color: d.color, age: d.age, ph: d.phase, variant: d.variant | 0, dir: d.vx || 0 }; }); }
  function inspect() { return { activeDots: dots.length, scheduledGates: schedule.slice(), swarmCount: spawned, maxDots: 30, runCollected: runCollected, runSpecies: Object.assign({}, runSpecies) }; }
  window.Creeps = Object.freeze({ reset: reset, onSpawn: onSpawn, update: update, draw: draw, visuals: visuals, inspect: inspect, collection: collection, species: SPECIES });
})();
