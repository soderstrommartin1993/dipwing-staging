/* ============================================================
   DIPWING — src/gaps-trailer.js
   A short in-game trailer (~12 s) that uses only existing art
   and typography — zero extra media bytes. Muted by default;
   the player starts it from the menu. Presentation only.
   ============================================================ */
(function () {
"use strict";
const DURATION = 12;
let running = false, raf = 0, started = 0, cv, ctx;

function ensureCanvas() {
  let el = document.getElementById("gapsTrailerOv");
  if (el) return el;
  el = document.createElement("div");
  el.id = "gapsTrailerOv";
  el.hidden = true;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.style.cssText = "position:absolute;inset:0;z-index:80;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#0a0e20;";
  el.innerHTML = '<canvas id="gapsTrailerCv" width="390" height="844" style="width:min(100%,390px);height:auto;max-height:100%;border-radius:16px;"></canvas>' +
    '<button type="button" class="btn secondary" id="gapsTrailerSkip" data-i18n="trailer_skip" style="position:absolute;bottom:24px;min-height:44px;width:auto;padding:10px 20px;">Hoppa över</button>';
  const host = document.getElementById("stage") || document.body;
  host.appendChild(el);
  const skip = el.querySelector("#gapsTrailerSkip");
  if (skip) skip.onclick = () => { if (window.AudioFX) AudioFX.click(); api.stop(); };
  return el;
}

function frame(now) {
  if (!running) return;
  const t = (now - started) / 1000;
  if (t >= DURATION) { api.stop(); return; }
  const w = cv.width, h = cv.height;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  const ink = "#1A1433", cream = "#FFF8EC", tornis = "#3B4CC0", coral = "#FF6B4A";
  if (t < 3.2) { g.addColorStop(0, "#2b3a67"); g.addColorStop(1, "#0a0e20"); }
  else if (t < 7.5) { g.addColorStop(0, "#7ec8e3"); g.addColorStop(1, "#cfe889"); }
  else { g.addColorStop(0, tornis); g.addColorStop(1, "#232B7A"); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * (0.42 + Math.sin(t * 2.2) * 0.02));
  ctx.rotate(-0.25 + Math.sin(t * 3) * 0.06);
  ctx.fillStyle = tornis;
  ctx.beginPath(); ctx.ellipse(0, 0, 38, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#FFF1DC";
  ctx.beginPath(); ctx.ellipse(-6, 6, 16, 10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = coral;
  ctx.beginPath(); ctx.moveTo(10, 8); ctx.quadraticCurveTo(28, 28, 8, 34); ctx.quadraticCurveTo(22, 16, 10, 8); ctx.fill();
  ctx.fillStyle = "#FFB830";
  ctx.beginPath(); ctx.arc(28, -4, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  if (t > 2.2 && t < 8) {
    ctx.globalAlpha = Math.min(1, (t - 2.2) * 2) * Math.min(1, (8 - t) * 2);
    ctx.fillStyle = "#C98A4B";
    for (let i = 0; i < 3; i++) {
      const x = ((t * 80 + i * 140) % (w + 80)) - 40;
      ctx.fillRect(x, 0, 36, h * 0.32);
      ctx.fillRect(x, h * 0.62, 36, h * 0.4);
    }
    ctx.globalAlpha = 1;
  }

  ctx.textAlign = "center";
  ctx.fillStyle = cream;
  if (t < 3.5) {
    ctx.globalAlpha = Math.min(1, t * 1.4) * Math.min(1, (3.5 - t) * 2);
    ctx.font = "800 64px 'Baloo 2', system-ui, sans-serif";
    ctx.fillText("dipwing", w / 2, h * 0.22);
    ctx.font = "600 22px Nunito, system-ui, sans-serif";
    const tag = (window.I18N && I18N.t("brand_tagline_plain")) || "Tap. Dip. Glide.";
    ctx.fillText(tag, w / 2, h * 0.22 + 36);
  } else if (t < 8.2) {
    ctx.globalAlpha = Math.min(1, (t - 3.5) * 2) * Math.min(1, (8.2 - t) * 2);
    ctx.font = "800 28px 'Baloo 2', system-ui, sans-serif";
    ctx.fillStyle = ink;
    ctx.fillText((window.I18N && I18N.t("trailer_line_worlds")) || "", w / 2, h * 0.86);
  } else {
    ctx.globalAlpha = Math.min(1, (t - 8.2) * 2);
    ctx.font = "800 48px 'Baloo 2', system-ui, sans-serif";
    ctx.fillText("dipwing", w / 2, h * 0.5);
    ctx.font = "600 20px Nunito, system-ui, sans-serif";
    ctx.fillText((window.I18N && I18N.t("trailer_line_end")) || "", w / 2, h * 0.5 + 36);
  }
  ctx.globalAlpha = 1;
  raf = requestAnimationFrame(frame);
}

const api = {
  DURATION,
  playing() { return running; },
  start() {
    const el = ensureCanvas();
    cv = el.querySelector("#gapsTrailerCv");
    if (!cv) return;
    const r = (el.getBoundingClientRect && el.getBoundingClientRect()) || { width: 390, height: 844 };
    cv.width = 390; cv.height = 844;
    ctx = cv.getContext("2d");
    el.hidden = false;
    running = true;
    started = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    try { if (window.GapsPrefs) GapsPrefs.set("trailerSeen", true); } catch (e) {}
    try { if (window.Analytics) Analytics.emit("trailer_start", {}); } catch (e) {}
    try { if (window.I18N) I18N.applyStatic(el); } catch (e) {}
  },
  stop() {
    running = false;
    cancelAnimationFrame(raf);
    const el = document.getElementById("gapsTrailerOv");
    if (el) el.hidden = true;
    try { if (window.Analytics) Analytics.emit("trailer_end", {}); } catch (e) {}
  }
};
window.GapsTrailer = api;
})();
