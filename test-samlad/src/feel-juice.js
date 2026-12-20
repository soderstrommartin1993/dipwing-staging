/* ============================================================
   DIPWING — src/feel-juice.js
   Presentation-only game feel. Never writes sim-core, hitboxes,
   physics, RNG or scoring. Honours mute (via callers), the
   haptics setting, and prefers-reduced-motion / in-game reduced
   motion: shake, flashes and intense bursts are skipped or
   strongly toned down.
   ============================================================ */
(function () {
"use strict";

function rm() {
  try {
    if (window.DW_reducedMotion && DW_reducedMotion()) return true;
    return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (e) { return false; }
}
function live() {
  try { return !(window.__DW_SIM || (window.S && S.simMode)); } catch (e) { return true; }
}

const juice = {
  flapT: 0,
  flashT: 0,
  flashA: 0,
  shake: 0,
  shakeT: 0,
  bits: [],
  rings: [],
  uiBound: false
};

function canvasEl() {
  return document.getElementById("gameCanvas");
}

function pushBit(x, y, col, n, spd) {
  if (rm() || juice.bits.length > 80) return;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const v = spd * (0.55 + Math.random() * 0.7);
    juice.bits.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20,
      t: 0, life: 0.28 + Math.random() * 0.16, r: 1.6 + Math.random() * 1.8, col
    });
  }
}

function flash(a) {
  if (rm()) return;
  juice.flashA = Math.max(juice.flashA, a);
  juice.flashT = 0.09;
}

function shake(mag, dur) {
  if (rm()) return;
  juice.shake = Math.max(juice.shake, mag);
  juice.shakeT = Math.max(juice.shakeT, dur);
}

const api = {
  flap() {
    if (!live()) return;
    juice.flapT = rm() ? 0.04 : 0.12;
    try {
      const S = window.S; if (!S || !S.bird) return;
      if (!rm()) pushBit(S.bird.x - 16, S.bird.y + 6, "255,236,190", 3, 55);
    } catch (e) {}
  },
  coin(x, y) {
    if (!live()) return;
    const S = window.S || {};
    const px = x == null ? ((S.bird && S.bird.x) || 80) : x;
    const py = y == null ? ((S.bird && S.bird.y) || 200) : y;
    pushBit(px, py, "255,214,90", rm() ? 0 : 7, 90);
    if (!rm()) juice.rings.push({ x: px, y: py, t: 0, life: 0.28, col: "255,220,120", r0: 8, r1: 28 });
  },
  speedRing(x, y) {
    if (!live()) return;
    const S = window.S || {};
    const px = x == null ? ((S.bird && S.bird.x) || 80) : x;
    const py = y == null ? ((S.bird && S.bird.y) || 200) : y;
    if (!rm()) {
      juice.rings.push({ x: px, y: py, t: 0, life: 0.34, col: "140,230,255", r0: 10, r1: 46 });
      juice.rings.push({ x: px, y: py, t: 0, life: 0.42, col: "255,255,255", r0: 6, r1: 32 });
      pushBit(px, py, "170,235,255", 8, 120);
    }
  },
  crash() {
    if (!live()) return;
    flash(0.28);
    shake(5, 0.18);
    try {
      const b = window.S && S.bird;
      if (b && !rm()) pushBit(b.x, b.y, "255,180,140", 8, 110);
    } catch (e) {}
  },
  bossEnter() {
    if (!live()) return;
    flash(0.18);
    shake(4, 0.22);
  },
  bossHit(x, y) {
    if (!live()) return;
    flash(0.22);
    shake(6, 0.16);
    const S = window.S || {};
    const px = x == null ? ((S.bird && S.bird.x) || 80) : x;
    const py = y == null ? ((S.bird && S.bird.y) || 200) : y;
    pushBit(px, py, "255,230,140", 9, 130);
    if (!rm()) juice.rings.push({ x: px, y: py, t: 0, life: 0.3, col: "255,210,90", r0: 10, r1: 40 });
  },
  reward() {
    if (!live() || rm()) return;
    try {
      const S = window.S || {};
      pushBit((S.W || 390) * 0.5, ((S.camY || 0) + (S.H || 800) * 0.32), "255,220,120", 12, 100);
    } catch (e) {}
  },
  update(dt) {
    dt = Math.max(0, Math.min(0.05, Number(dt) || 0));
    if (juice.flapT > 0) juice.flapT = Math.max(0, juice.flapT - dt);
    if (juice.flashT > 0) {
      juice.flashT -= dt;
      if (juice.flashT <= 0) { juice.flashT = 0; juice.flashA = 0; }
    }
    if (juice.shakeT > 0) {
      juice.shakeT -= dt;
      if (juice.shakeT <= 0) { juice.shake = 0; juice.shakeT = 0; }
    }
    for (let i = juice.bits.length - 1; i >= 0; i--) {
      const p = juice.bits[i];
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 180 * dt;
      if (p.t >= p.life) juice.bits.splice(i, 1);
    }
    for (let i = juice.rings.length - 1; i >= 0; i--) {
      juice.rings[i].t += dt;
      if (juice.rings[i].t >= juice.rings[i].life) juice.rings.splice(i, 1);
    }
  },
  draw(ctx) {
    if (!ctx || !live()) return;
    const reduced = rm();
    ctx.save();
    if (!reduced && juice.shake > 0 && juice.shakeT > 0) {
      const m = juice.shake * (juice.shakeT / 0.22);
      ctx.translate((Math.random() * 2 - 1) * m, (Math.random() * 2 - 1) * m);
    }
    for (const r of juice.rings) {
      const u = Math.min(1, r.t / r.life);
      const rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - u, 2));
      ctx.globalAlpha = (1 - u) * 0.7;
      ctx.strokeStyle = "rgba(" + r.col + ",0.95)";
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of juice.bits) {
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(" + p.col + ",0.95)";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * a, 0, Math.PI * 2); ctx.fill();
    }
    if (!reduced && juice.flapT > 0) {
      try {
        const b = window.S && S.bird;
        if (b) {
          const k = juice.flapT / 0.12;
          ctx.globalAlpha = 0.22 * k;
          ctx.strokeStyle = "rgba(255,244,210,0.9)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(b.x - 6, b.y + 2, 16 + (1 - k) * 10, 7 + (1 - k) * 4, -0.4, 0, Math.PI * 2);
          ctx.stroke();
        }
      } catch (e) {}
    }
    ctx.restore();
    if (!reduced && juice.flashA > 0 && juice.flashT > 0) {
      const cv = canvasEl();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = juice.flashA * (juice.flashT / 0.09);
      ctx.fillStyle = "#fff6d8";
      ctx.fillRect(0, 0, (cv && cv.width) || 800, (cv && cv.height) || 1200);
      ctx.restore();
    }
  },
  bindUi() {
    if (juice.uiBound) return;
    juice.uiBound = true;
    const press = (ev) => {
      const t = ev.target && ev.target.closest && ev.target.closest("button, .btn, .iconbtn, .wbtn, .chip, .pill");
      if (!t || t.disabled) return;
      t.classList.add("feel-press");
      clearTimeout(t._feelPressT);
      t._feelPressT = setTimeout(() => t.classList.remove("feel-press"), 140);
      try { if (window.GapsHaptics) GapsHaptics.play("click"); } catch (e) {}
    };
    document.addEventListener("pointerdown", press, { capture: true, passive: true });
  }
};

function hookFeedback() {
  const FX = window.FeedbackFX;
  if (FX && !FX.__feelJuice) {
    const coins = FX.coins.bind(FX);
    FX.coins = function (n, x, y) {
      const r = coins(n, x, y);
      try { api.coin(x, y); } catch (e) {}
      return r;
    };
    FX.__feelJuice = true;
  }
  const A = window.AudioFX;
  if (A && !A.__feelJuice) {
    const play = A.play.bind(A);
    A.play = function (cue, opts) {
      const r = play(cue, opts);
      try {
        if (cue === "unlock" || cue === "fanfare" || cue === "medal" || cue === "worldComplete" || cue === "record") api.reward();
        if (cue === "hit") api.crash();
      } catch (e) {}
      return r;
    };
    A.__feelJuice = true;
  }
}

function hookLoop() {
  if (window.__feelJuiceLoop) return;
  window.__feelJuiceLoop = true;
  let last = performance.now();
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try { api.update(dt); } catch (e) {}
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const cv = canvasEl();
  if (cv && cv.getContext) {
    const ctx = cv.getContext("2d");
    if (ctx && !ctx.__feelJuiceDraw) {
      const wrap = () => { try { api.draw(ctx); } catch (e) {} };
      /* Draw after the game frame by patching requestAnimationFrame is too invasive.
         Instead, draw on a dedicated overlay canvas stacked above the game canvas. */
      ctx.__feelJuiceDraw = true;
      void wrap;
    }
  }
  ensureOverlay();
}

function ensureOverlay() {
  if (document.getElementById("feelJuiceOv")) return;
  const stage = document.getElementById("stage") || document.body;
  const ov = document.createElement("canvas");
  ov.id = "feelJuiceOv";
  ov.setAttribute("aria-hidden", "true");
  ov.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;";
  stage.appendChild(ov);
  const drawOv = () => {
    const src = canvasEl();
    if (!src) { requestAnimationFrame(drawOv); return; }
    if (ov.width !== src.width || ov.height !== src.height) { ov.width = src.width; ov.height = src.height; }
    const ctx = ov.getContext("2d");
    ctx.clearRect(0, 0, ov.width, ov.height);
    try {
      const S = window.S;
      if (S && S.scale) {
        ctx.setTransform(S.scale, 0, 0, S.scale, (S.offX || 0) * S.scale, -(S.camY || 0) * S.scale);
      }
      api.draw(ctx);
    } catch (e) {}
    requestAnimationFrame(drawOv);
  };
  requestAnimationFrame(drawOv);
}

function boot() {
  try { api.bindUi(); } catch (e) {}
  try { hookFeedback(); } catch (e) {}
  try { hookLoop(); } catch (e) {}
}

window.FeelJuice = api;
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
setTimeout(boot, 0);
})();
