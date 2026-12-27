/* Per-level difficulty tiers. A tier is a difficulty selection, not a performance medal.
   Storage is local-only and deliberately separate from legacy world-star records. */
(function () {
  "use strict";
  var KEY = "pfb_level_tiers_v1";
  function read() {
    try {
      var raw = window.SafeStorage ? SafeStorage.get(KEY) : localStorage.getItem(KEY);
      var v = JSON.parse(raw || "{}");
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch (e) { return {}; }
  }
  function write(v) {
    try {
      var raw = JSON.stringify(v);
      return window.SafeStorage ? !!SafeStorage.set(KEY, raw) : (localStorage.setItem(KEY, raw), true);
    } catch (e) { return false; }
  }
  function key(worldId, localLevel) { return String(worldId) + ":" + String(Math.max(1, Math.floor(Number(localLevel) || 1))); }
  function entry(v, worldId, localLevel, create) {
    var k = key(worldId, localLevel);
    if (!v[k] && create) v[k] = { cleared: {} };
    var e = v[k];
    if (e && (!e.cleared || typeof e.cleared !== "object")) e.cleared = {};
    return e || { cleared: {} };
  }
  function isCleared(worldId, localLevel, tier) {
    var e = entry(read(), worldId, localLevel, false);
    return !!e.cleared[String(Math.max(1, Math.min(3, Number(tier) || 1)))];
  }
  // Testversion (src/game/05-test-unlock.js): UI reads see every tier unlocked; records still use the real rule.
  function canSelect(worldId, localLevel, tier) { return window.DW_TEST_UNLOCK === true ? true : realCanSelect(worldId, localLevel, tier); }
  function realCanSelect(worldId, localLevel, tier) {
    var t = Math.max(1, Math.min(3, Math.floor(Number(tier) || 1)));
    if (t === 1) return true;
    return isCleared(worldId, localLevel, t - 1);
  }
  function recordLevel(worldId, localLevel, tier) {
    var t = Math.max(1, Math.min(3, Math.floor(Number(tier) || 1)));
    if (!realCanSelect(worldId, localLevel, t)) return false;
    var v = read(), e = entry(v, worldId, localLevel, true);
    e.cleared[String(t)] = true;
    return write(v);
  }
  function getLevel(worldId, localLevel) {
    var e = entry(read(), worldId, localLevel, false), cleared = e.cleared || {};
    var c1 = !!cleared["1"], c2 = !!cleared["2"], c3 = !!cleared["3"];
    return {
      cleared: { 1: c1, 2: c2, 3: c3 },
      unlocked: { 1: true, 2: c1 || window.DW_TEST_UNLOCK === true, 3: c2 || window.DW_TEST_UNLOCK === true },
      mastered: c1 && c2 && c3
    };
  }
  function migrateLegacyLevelClear(worldId, localLevel) {
    var v = read(), e = entry(v, worldId, localLevel, true);
    if (e.cleared["1"]) return false;
    e.cleared["1"] = true; // Old beaten flags mean only the normal tier was cleared.
    return write(v);
  }
  function migrateLegacyWorldStars(legacy) {
    if (!legacy || typeof legacy !== "object") return 0;
    var old = { meadow: [1, 3], tropic: [4, 5], sunset: [6, 10], winter: [11, 20], magic: [21, Infinity] };
    var migrated = 0;
    Object.keys(old).forEach(function (worldId) {
      var w = legacy[worldId]; if (!w || typeof w !== "object") return;
      var range = old[worldId], levels = w.levels && typeof w.levels === "object" ? w.levels : {};
      Object.keys(levels).forEach(function (raw) {
        var n = Number(raw); if (!Number.isFinite(n) || n < 1) return;
        var local = n >= range[0] && n <= range[1] ? n - range[0] + 1 : n;
        if (local >= 1 && local <= 40 && Object.values(levels[raw] || {}).some(Boolean)) {
          if (migrateLegacyLevelClear(worldId, local)) migrated++;
        }
      });
      // A finite legacy world-complete flag means its former numbered content was cleared.
      if (w.complete && Number.isFinite(range[1])) {
        for (var local = 1; local <= range[1] - range[0] + 1; local++)
          if (migrateLegacyLevelClear(worldId, local)) migrated++;
      }
    });
    return migrated;
  }
  function recordBoss() { return false; }
  function completeWorld() { return false; }
  function get() { return { tier: 1, complete: false, star2: false, star3: false, levels: {}, boss: {} }; }
  window.DipwingStars = Object.freeze({
    key: KEY, recordLevel: recordLevel, isCleared: isCleared, canSelect: canSelect, realCanSelect: realCanSelect,
    getLevel: getLevel, migrateLegacyLevelClear: migrateLegacyLevelClear, migrateLegacyWorldStars: migrateLegacyWorldStars,
    /* Legacy compatibility: boss/world completion is intentionally paused. */
    recordBoss: recordBoss, completeWorld: completeWorld, canSelectWorld: function () { return true; },
    select: function () { return false; }, get: get
  });
})();
