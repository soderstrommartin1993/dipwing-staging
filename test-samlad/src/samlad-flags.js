/* SPE-77 samlad testversion: ONE switch for the combined test build (Martin t361u/t362u).
   ?samlad=1 (or a build made with DW_SAMLAD=1 -> GAME_BUILD.samlad) turns on qp, social, modes, pets, eggs, news kryp3d and collect (event collectibles + reward ladder, t367u/t368u) (feedback1: detailed 3D Kryp species instead of glow dots) together
   by adding their own existing query flags before any module reads location.search. An explicit value (e.g. pets=0) wins.
   ?samlad=0 turns the switch off. No other behaviour; without the switch nothing changes. */
(function () {
  "use strict";
  try {
    var q = location.search || "", on = /[?&]samlad=1\b/.test(q) || !!(window.GAME_BUILD && window.GAME_BUILD.samlad === true);
    if (/[?&]samlad=0\b/.test(q)) on = false;
    window.DW_SAMLAD = on;
    if (!on) return;
    var p = new URLSearchParams(q), keys = ["qp", "social", "modes", "pets", "eggs", "news", "kryp3d", "collect"], changed = false;
    for (var i = 0; i < keys.length; i++) if (!p.has(keys[i])) { p.set(keys[i], "1"); changed = true; }
    if (changed) history.replaceState(history.state, "", location.pathname + "?" + p.toString() + location.hash);
  } catch (e) {}
})();
