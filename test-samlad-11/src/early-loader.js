/* First-paint language + 3D loader. External file so staging CSP (script-src 'self') can run it.
   A 3D build may bake data-enabled="1" on #dipwingLoading; this script also enables the
   overlay for ?render=3d or localStorage pfb_render=3d. */
(function () {
  var loader = document.getElementById("dipwingLoading");
  var showLoader = !!(loader && loader.getAttribute("data-enabled") === "1");
  try {
    showLoader = showLoader
      || new URLSearchParams(location.search).get("render") === "3d"
      || localStorage.getItem("pfb_render") === "3d";
  } catch (e) {}
  if (loader && showLoader) loader.setAttribute("data-enabled", "1");
  else if (loader) { loader.hidden = true; if (loader.parentNode) loader.parentNode.removeChild(loader); }
  var lang = "";
  try {
    var raw = localStorage.getItem("pfb_save_v2");
    if (raw) { var save = JSON.parse(raw); if (save && (save.lang === "sv" || save.lang === "en")) lang = save.lang; }
  } catch (e) {}
  if (!lang) {
    try { lang = /^sv/i.test((navigator.languages && navigator.languages[0]) || navigator.language || "") ? "sv" : "en"; }
    catch (e) { lang = "sv"; }
  }
  document.documentElement.lang = lang;
  var label = document.getElementById("dipwingLoadingText");
  if (label) label.textContent = lang === "en" ? "Loading…" : "Laddar…";
  window.__dipwingInitialLanguage = lang;
  /* stor omgång fb (t288u/t291u): boot screen API. Progress comes from the real loading steps (72-render3d.js reports
     each lazy 3D script, renderer init and the first drawn 3D frames); the screen stays at least MIN_MS and then fades
     straight into the 3D menu. Rotating playful lines. Presentation only. */
  var SV = ["Gör banan redo…", "Lägger ut hinder…", "Putsar fjädrarna…", "Tar bort landningsbanan…", "Värmer upp vingarna…", "Knyter scarfen…", "Räknar molnen…", "Kollar vindriktningen…", "Väcker Tornis…"];
  var EN = ["Getting the course ready…", "Placing obstacles…", "Preening feathers…", "Removing the runway…", "Warming up the wings…", "Tying the scarf…", "Counting clouds…", "Checking the wind…", "Waking Tornis…"];
  var lines = lang === "en" ? EN : SV, li = 0, t0 = Date.now(), MIN_MS = 1200, prog = 0.04, done = false, rot = null;
  var fill = document.getElementById("dipwingLoadingFill"), bird = document.getElementById("dipwingLoadingBird"), bar = document.getElementById("dipwingLoadingBar");
  function paint() { var p = Math.round(Math.max(4, Math.min(100, prog * 100))); if (fill) fill.style.width = p + "%"; if (bird) bird.style.left = Math.min(92, Math.max(4, p - 3)) + "%"; if (bar) bar.setAttribute("aria-valuenow", String(p)); }
  if (label && loader && showLoader) {
    label.textContent = lines[0];
    rot = setInterval(function () { if (done) return; li = (li + 1) % lines.length; label.classList.add("swap"); setTimeout(function () { label.textContent = lines[li]; label.classList.remove("swap"); }, 200); }, 1100);
  }
  window.DW_BOOT = {
    active: !!(loader && showLoader),
    progress: function (p) { if (done) return; p = Number(p) || 0; if (p > prog) { prog = Math.min(0.99, p); paint(); } },
    finish: function (cb) {
      if (done || !loader || !loader.isConnected) { if (cb) cb(); return; } done = true; prog = 1; paint();
      var wait = Math.max(0, MIN_MS - (Date.now() - t0));
      setTimeout(function () {
        if (rot) clearInterval(rot);
        var rm = false; try { rm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
        loader.classList.add("is-leaving");
        setTimeout(function () { loader.hidden = true; if (loader.parentNode) loader.parentNode.removeChild(loader); if (cb) cb(); }, rm ? 200 : 400);
      }, wait + 180);
    },
    elapsed: function () { return Date.now() - t0; }
  };
  paint();
  // gentle creep while scripts download so the bar never looks frozen (never passes the next real milestone by much)
  var creep = setInterval(function () { if (done) { clearInterval(creep); return; } if (prog < 0.3) { prog += 0.01; paint(); } }, 250);
})();
