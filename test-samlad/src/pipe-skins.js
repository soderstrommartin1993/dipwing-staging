/* ============================================================
   DIPWING — src/pipe-skins.js  (review/stor-omgang-obst, Martin t260u/t261u)
   World-themed pipe looks. Visual only: the silhouette and hitbox stay
   identity.js drawGatePair (pillars [x,x+w], bands 22 px × w+12, lanterns).
   Two variants per world, chosen from seeded fields (no extra RNG).
     meadow  wood | moss
     tropic  bamboo | coral
     sunset  sandstone | terracotta
     winter  ice | frost
     magic   crystal | amethyst
   High-quality 3D decorations live in render3d.js and read PIPE_SKINS.
   ============================================================ */
(function () {
"use strict";
const TAU = Math.PI * 2;
const SKINS = {
  meadow: ["wood", "moss"],
  tropic: ["bamboo", "coral"],
  sunset: ["sandstone", "terracotta"],
  winter: ["ice", "frost"],
  magic: ["crystal", "amethyst"]
};
const C = { ink: "#1A1433" };
function shade(hex, f) {
  const n = parseInt(String(hex || "#888888").replace("#", ""), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
function rr(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function worldKey(S) {
  return (S && (S.worldKey || (S.world && (S.world.key || S.world.id)) || (S.cfg && S.cfg.worldKey))) || "meadow";
}
function variant(ob, S) {
  const list = SKINS[worldKey(S)] || SKINS.meadow;
  const n = (Math.imul(((ob && ob.ph * 10000) | 0) ^ ((ob && ob.w) || 78) * 17 ^ ((ob && ob.gap) || 0) * 3, 2654435761) >>> 0);
  return list[n % list.length];
}
/* Per-skin palette (gate body, band, lamp). Falls back to the world's identity palette. */
const PAL = {
  wood:        { gate: "#8B5A2B", band: "#3D6B28", lamp: "#8DF2DC", ink: "#2B2118" },
  moss:        { gate: "#6E7A62", band: "#4A7A38", lamp: "#C8F59B", ink: "#2B2118" },
  bamboo:      { gate: "#C6B15A", band: "#5A8F3A", lamp: "#FFF3C4", ink: "#3A2E16" },
  coral:       { gate: "#E0896A", band: "#FF8C69", lamp: "#FFF3C4", ink: "#5A2A22" },
  sandstone:   { gate: "#D2A36A", band: "#C47A3A", lamp: "#FFE38A", ink: "#4A2E22" },
  terracotta:  { gate: "#C45C32", band: "#E0A04A", lamp: "#FFE38A", ink: "#3A1C14" },
  ice:         { gate: "#C8E8FF", band: "#F4FBFF", lamp: "#7CFFB2", ink: "#3A5A70" },
  frost:       { gate: "#E8F4FF", band: "#FFFFFF", lamp: "#B8FFF0", ink: "#4A6580" },
  crystal:     { gate: "#6B4C9A", band: "#B47FE8", lamp: "#FFE38A", ink: "#1A1433" },
  amethyst:    { gate: "#3A1E6A", band: "#D4A6FF", lamp: "#FFE38A", ink: "#1A0A28" }
};
function palOf(skin, S) {
  const base = (window.IDENTITY && IDENTITY.worldPal && IDENTITY.worldPal(S)) || { gate: "#C98A4B", band: "#6DBE45", lamp: "#8DF2DC" };
  const p = PAL[skin] || PAL.wood;
  return { gate: p.gate, band: p.band, lamp: p.lamp || base.lamp, ink: p.ink || C.ink };
}


/* ---------- contrast guard (BANOR_granskning P1-4): skins must read on night and snow skies ----------
   WCAG relative luminance of the skin body vs every background tone of the world (sky stops, fog, ground).
   If the worst ratio is < 3:1 the gate gets an edge treatment: on light backdrops (snow/day) an ink rim plus
   an ink halo; on dark backdrops (night/dusk) a light rim (band lifted toward white) plus a near-black halo.
   Pure presentation: never touches hitbox, silhouette or sim. */
function lum(hex) {
  const n = parseInt(String(hex || "#888888").replace("#", "").slice(0, 6), 16);
  const ch = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
}
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/* 2D backdrop tones per world (sky stops + ground + front hill, mirrors src/game/00-core.js WORLDS) */
const BG2D = {
  meadow: ["#5fb4ef", "#a5ddf9", "#e8f9e8", "#fef9e2", "#7ed957", "#5da93c"],
  tropic: ["#2fb9e6", "#7fe7d2", "#d8f7c9", "#fff6c9", "#f2df9e", "#2fa36b"],
  sunset: ["#3b2d5e", "#8a3f6e", "#e86a5a", "#ff9a5a", "#ffd97a", "#6b4a3a", "#4a3350"],
  winter: ["#8fb4dd", "#c4d9ef", "#eaf3fb", "#ffffff", "#f4f8fc", "#c2d6ea"],
  magic:  ["#12082e", "#3a1a63", "#7a2f8f", "#c44f9e", "#2c2350"]
};
/* Extra backdrops the environment pass is adding (night per world, snow day). Used by tests/obst-contrast.mjs. */
const BG_NIGHT = ["#05030B", "#0b0f2e", "#12082e", "#1e1838"];
const BG_SNOW = ["#ffffff", "#f4fbff", "#eaf6ff", "#e6f2ff"];
/* PRES (P1-4 verification): the new 3D backdrops — Solnedgång harbour town (water, warehouses, quay, cranes, neon,
   lit windows) and the Vinter aurora curtain. Test-only list (tests/obst-contrast.mjs); runtime guard is unchanged. */
const BG_BACKDROP = {
  sunset: ["#3A2A52", "#4A3058", "#5A3E4A", "#4E3646", "#6A4A5A", "#4A3A48", "#4A5A78", "#FF6FA8", "#6FE8E0", "#FFD27A"],
  winter: ["#64FFBE", "#AA80FF", "#070B1C", "#141C3A"]
};
const GUARD_MIN = 3;
function contrastGuard(skin, bg) {
  const p = PAL[skin] || PAL.wood;
  const tones = (bg || []).filter(Boolean);
  if (!tones.length) return { ok: true, min: 21, mode: "none", rim: p.ink, halo: null };
  const min = Math.min.apply(null, tones.map(h => ratio(p.gate, h)));
  const bgL = tones.reduce((a, h) => a + lum(h), 0) / tones.length;
  const darkBg = bgL < 0.18;
  // two-tone edge (same idea as the r2.2 halo): a rim and an opposite halo, so on any tone of a gradient sky
  // at least one of the two lines is >= 3:1, and rim vs halo is itself high contrast.
  const rim = darkBg ? shade(p.band, 0.55) : C.ink;
  const halo = darkBg ? "#05030B" : "#FFF4DC";
  const edge = Math.min.apply(null, tones.map(h => Math.max(ratio(rim, h), ratio(halo, h))));
  return { ok: min >= GUARD_MIN, min: +min.toFixed(2), mode: darkBg ? "dark" : "light", rim, halo,
    rimRatio: +edge.toFixed(2), rimHalo: +ratio(rim, halo).toFixed(2) };
}
function worldGuard(world, bg) {
  const list = SKINS[world] || SKINS.meadow;
  const g = list.map(s => contrastGuard(s, bg));
  const worst = g.reduce((a, b) => (b.min < a.min ? b : a));
  return Object.assign({ skins: list, perSkin: g }, worst);
}

/* ---------- 2D fills (clipped to the already-traced rounded-rect path) ---------- */
function fillWood(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.28)); g.addColorStop(0.18, shade(pal.gate, 0.18));
  g.addColorStop(0.45, pal.gate); g.addColorStop(0.72, shade(pal.gate, -0.08)); g.addColorStop(1, shade(pal.gate, -0.35));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.strokeStyle = "rgba(40,24,10,0.28)"; c.lineWidth = 1.2; c.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const yy = y + 10 + i * (h / 7);
    c.beginPath(); c.moveTo(x + 6, yy); c.quadraticCurveTo(x + w * 0.5, yy + (i % 2 ? 5 : -4), x + w - 6, yy);
    c.stroke();
  }
  // knots
  c.fillStyle = "rgba(50,28,10,0.35)";
  for (const [kx, ky, kr] of [[x + w * 0.35, y + h * 0.28, 5], [x + w * 0.62, y + h * 0.62, 4]]) {
    if (ky < y || ky > y + h) continue;
    c.beginPath(); c.ellipse(kx, ky, kr, kr * 0.7, 0.3, 0, TAU); c.fill();
    c.strokeStyle = "rgba(80,45,16,0.5)"; c.lineWidth = 1; c.stroke();
  }
  c.restore();
}
function fillMoss(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.22)); g.addColorStop(0.4, pal.gate); g.addColorStop(1, shade(pal.gate, -0.3));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  // mortar / block lines
  c.strokeStyle = "rgba(30,30,24,0.22)"; c.lineWidth = 1.4;
  for (let row = 0; row < Math.ceil(h / 36); row++) {
    const yy = y + row * 36;
    c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy); c.stroke();
    const off = (row % 2) * (w / 2);
    c.beginPath(); c.moveTo(x + off, yy); c.lineTo(x + off, yy + 36); c.stroke();
  }
  // moss clumps
  const clumps = [[0.2, 0.15, 11], [0.7, 0.22, 9], [0.4, 0.55, 12], [0.15, 0.8, 8], [0.75, 0.72, 10]];
  for (const [u, v, r] of clumps) {
    const cx = x + u * w, cy = y + v * h;
    if (cy < y || cy > y + h) continue;
    c.fillStyle = "rgba(70,130,50,0.72)"; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
    c.fillStyle = "rgba(160,210,80,0.45)"; c.beginPath(); c.arc(cx - 2, cy - 3, r * 0.45, 0, TAU); c.fill();
  }
  c.restore();
}
function fillBamboo(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.25)); g.addColorStop(0.22, shade(pal.gate, 0.28));
  g.addColorStop(0.5, pal.gate); g.addColorStop(0.85, shade(pal.gate, -0.12)); g.addColorStop(1, shade(pal.gate, -0.38));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  const seg = 38;
  for (let yy = y + (Math.abs((y / seg) | 0) * seg) - 4; yy < y + h + 8; yy += seg) {
    // node ring
    c.fillStyle = shade(pal.gate, -0.32);
    c.fillRect(x, yy, w, 5);
    c.fillStyle = shade(pal.gate, 0.2);
    c.fillRect(x, yy + 1, w, 1.5);
    c.fillStyle = "rgba(40,30,10,0.35)";
    c.fillRect(x, yy + 4, w, 1.2);
  }
  // vertical fibers
  c.strokeStyle = "rgba(80,60,16,0.18)"; c.lineWidth = 1;
  for (const u of [0.22, 0.4, 0.62, 0.8]) { c.beginPath(); c.moveTo(x + u * w, y); c.lineTo(x + u * w, y + h); c.stroke(); }
  c.restore();
}
function fillCoral(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.2)); g.addColorStop(0.35, shade(pal.gate, 0.15)); g.addColorStop(1, shade(pal.gate, -0.28));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  for (let i = 0; i < 9; i++) {
    const cx = x + 10 + (i * 37) % (w - 16), cy = y + 16 + (i * 53) % Math.max(20, h - 20);
    const r = 6 + (i % 4) * 2;
    c.fillStyle = i % 2 ? "rgba(255,200,170,0.35)" : "rgba(160,50,50,0.28)";
    c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,0.18)"; c.beginPath(); c.arc(cx - 2, cy - 2, r * 0.35, 0, TAU); c.fill();
  }
  c.restore();
}
function fillSandstone(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.18)); g.addColorStop(0.5, pal.gate); g.addColorStop(1, shade(pal.gate, -0.3));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  const layers = ["rgba(180,110,50,0.18)", "rgba(255,220,160,0.16)", "rgba(140,80,40,0.14)"];
  for (let i = 0; i < Math.ceil(h / 14); i++) {
    c.fillStyle = layers[i % layers.length];
    c.fillRect(x, y + i * 14, w, 7 + (i % 3));
  }
  c.fillStyle = "rgba(90,50,20,0.2)";
  for (let i = 0; i < 8; i++) c.fillRect(x + 8 + (i * 19) % (w - 16), y + 12 + (i * 41) % Math.max(10, h - 16), 3, 2);
  c.restore();
}
function fillTerracotta(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, 0.12)); g.addColorStop(0.35, shade(pal.gate, 0.22));
  g.addColorStop(0.55, pal.gate); g.addColorStop(1, shade(pal.gate, -0.32));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.strokeStyle = "rgba(80,20,10,0.28)"; c.lineWidth = 1.4;
  for (let i = 0; i < Math.ceil(h / 28); i++) {
    const yy = y + 10 + i * 28;
    c.beginPath(); c.moveTo(x + 8, yy); c.lineTo(x + w - 8, yy); c.stroke();
    // incised motif
    c.beginPath(); c.arc(x + w * 0.5, yy + 10, 5, 0, TAU); c.stroke();
  }
  c.fillStyle = "rgba(255,220,160,0.18)"; c.fillRect(x + 8, y + 6, 5, Math.max(0, h - 12));
  c.restore();
}
function fillIce(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.12)); g.addColorStop(0.25, "#FFFFFF"); g.addColorStop(0.5, pal.gate);
  g.addColorStop(0.8, shade(pal.gate, -0.08)); g.addColorStop(1, shade(pal.gate, -0.25));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.strokeStyle = "rgba(80,130,180,0.35)"; c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(x + w * 0.2, y); c.lineTo(x + w * 0.45, y + h * 0.4); c.lineTo(x + w * 0.3, y + h);
  c.moveTo(x + w * 0.7, y); c.lineTo(x + w * 0.55, y + h * 0.55); c.lineTo(x + w * 0.75, y + h);
  c.stroke();
  c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(x + 8, y + 4, 6, Math.max(0, h - 8));
  c.restore();
}
function fillFrost(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, -0.08)); g.addColorStop(0.4, "#FFFFFF"); g.addColorStop(1, shade(pal.gate, -0.18));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.fillStyle = "rgba(200,220,240,0.4)";
  for (let i = 0; i < 10; i++) {
    const cx = x + 8 + (i * 29) % (w - 12), cy = y + 10 + (i * 47) % Math.max(12, h - 12);
    c.beginPath(); c.arc(cx, cy, 4 + (i % 3), 0, TAU); c.fill();
  }
  c.restore();
}
function fillCrystal(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, 0.15)); g.addColorStop(0.35, shade(pal.gate, 0.35));
  g.addColorStop(0.55, pal.gate); g.addColorStop(1, shade(pal.gate, -0.25));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.fillStyle = "rgba(255,230,160,0.18)";
  c.beginPath(); c.moveTo(x + w * 0.15, y); c.lineTo(x + w * 0.5, y + h * 0.2); c.lineTo(x + w * 0.35, y + h); c.lineTo(x, y + h); c.fill();
  c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(x + w * 0.2, y); c.lineTo(x + w * 0.55, y + h * 0.35); c.lineTo(x + w * 0.4, y + h); c.stroke();
  c.fillStyle = "rgba(255,255,255,0.22)"; c.fillRect(x + 7, y + 4, 5, Math.max(0, h - 8));
  c.restore();
}
function fillAmethyst(c, x, y, w, h, pal) {
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(pal.gate, 0.2)); g.addColorStop(0.4, shade(pal.gate, 0.4));
  g.addColorStop(0.6, pal.gate); g.addColorStop(1, shade(pal.gate, -0.2));
  c.fillStyle = g; c.fill();
  c.save(); c.clip();
  c.strokeStyle = "rgba(220,180,255,0.35)"; c.lineWidth = 1.3;
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.moveTo(x + 4, y + i * (h / 5)); c.lineTo(x + w * 0.5, y + i * (h / 5) + 16); c.lineTo(x + w - 4, y + i * (h / 5));
    c.stroke();
  }
  c.fillStyle = "rgba(255,227,138,0.16)"; c.fillRect(x + w * 0.35, y, w * 0.2, h);
  c.restore();
}
const FILL = { wood: fillWood, moss: fillMoss, bamboo: fillBamboo, coral: fillCoral, sandstone: fillSandstone,
  terracotta: fillTerracotta, ice: fillIce, frost: fillFrost, crystal: fillCrystal, amethyst: fillAmethyst };

function paintPillar(c, x, y, w, h, r, skin, pal) {
  if (h < 2 || w < 2) return;
  rr(c, x, y, w, h, r);
  (FILL[skin] || fillWood)(c, x, y, w, h, pal);
  c.strokeStyle = pal.ink; c.lineWidth = 3; c.lineJoin = "round";
  rr(c, x, y, w, h, r); c.stroke();
}

/* Decorative icicles at the band corners (visual only, outside the playable centre). */
function drawIcicles(c, x, top, w, pal, ice) {
  if (!ice) return;
  c.save();
  const tips = [x + 8, x + w - 8];
  for (const tx of tips) {
    const h = 16;
    const g = c.createLinearGradient(tx, top, tx, top + h);
    g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, pal.gate);
    c.fillStyle = g; c.strokeStyle = pal.ink; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(tx - 4, top); c.lineTo(tx + 4, top); c.lineTo(tx, top + h); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "rgba(255,255,255,0.5)";
    c.beginPath(); c.moveTo(tx - 1.2, top + 2); c.lineTo(tx, top + h - 4); c.lineTo(tx - 0.2, top + 2); c.fill();
  }
  c.restore();
}

function drawPair(c, ob, S) {
  // When the 3D renderer is drawing the pillars, skip the solid 2D fill so the 3D materials show.
  // Telegraph overlays (drift arrows, pulse glyphs, weave marks) still paint after this returns.
  if (window.__R3D && window.__R3D.active) return;
  const skin = variant(ob, S);
  const pal = palOf(skin, S);
  const gy = S.H - S.groundH;
  const w = ob.w || 78, x = ob.x;
  const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
  const BAND = 22, OV = 6, ice = (skin === "ice" || skin === "frost");
  c.save();
  c.fillStyle = "rgba(26,20,51,0.16)";
  rr(c, x + 6, -30, w, top + 30, 18); c.fill();
  rr(c, x + 6, bot, w, gy - bot + 30, 18); c.fill();
  if (top > -20) paintPillar(c, x, -30, w, top + 30, 18, skin, pal);
  if (bot < gy + 20) paintPillar(c, x, bot, w, gy - bot + 40, 18, skin, pal);
  // gloss
  c.strokeStyle = "rgba(255,255,255,0.28)"; c.lineWidth = 5; c.lineCap = "round";
  c.beginPath();
  if (top - 40 > 10) { c.moveTo(x + 13, 10); c.lineTo(x + 13, top - 40); }
  if (gy - 10 > bot + 40) { c.moveTo(x + w - 15, bot + 40); c.lineTo(x + w - 15, gy - 10); }
  c.stroke();
  // end bands
  c.fillStyle = pal.band; c.strokeStyle = pal.ink; c.lineWidth = 3;
  if (top > 0) { rr(c, x - OV, top - BAND, w + OV * 2, BAND, 11); c.fill(); c.stroke(); }
  if (bot < gy) { rr(c, x - OV, bot, w + OV * 2, BAND, 11); c.fill(); c.stroke(); }
  c.fillStyle = "rgba(255,255,255,0.35)";
  if (top > 0) { rr(c, x - OV + 6, top - BAND + 3, w + OV * 2 - 12, 4, 2); c.fill(); }
  if (bot < gy) { rr(c, x - OV + 6, bot + 3, w + OV * 2 - 12, 4, 2); c.fill(); }
  if (top > 0) drawIcicles(c, x - OV, top, w + OV * 2, pal, ice);
  // contrast guard edge (night/snow): outline pillars when the body is < 3:1 against the world's sky/ground
  const cg = contrastGuard(skin, BG2D[worldKey(S)] || BG2D.meadow);
  if (!cg.ok) {
    for (const [col, lw] of [[cg.halo, 5], [cg.rim, 2.5]]) {
      c.strokeStyle = col; c.lineWidth = lw;
      if (top > -20) { rr(c, x, -30, w, top + 30 - BAND, 18); c.stroke(); }
      if (bot < gy + 20) { rr(c, x, bot + BAND, w, gy - bot + 40 - BAND, 18); c.stroke(); }
    }
  }
  // lanterns + rim highlight at the gap (readability)
  const cx = x + w / 2;
  c.save();
  c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = 2;
  if (top > 0) { c.beginPath(); c.moveTo(x + 8, top - 2); c.lineTo(x + w - 8, top - 2); c.stroke(); }
  if (bot < gy) { c.beginPath(); c.moveTo(x + 8, bot + 2); c.lineTo(x + w - 8, bot + 2); c.stroke(); }
  c.restore();
  for (const ly of [top - BAND / 2, bot + BAND / 2]) {
    if (ly < 0 || ly > gy) continue;
    c.globalAlpha = 0.35; c.fillStyle = pal.lamp; c.beginPath(); c.arc(cx, ly, 8, 0, TAU); c.fill();
    c.globalAlpha = 1; c.beginPath(); c.arc(cx, ly, 4, 0, TAU); c.fill();
    c.strokeStyle = pal.ink; c.lineWidth = 1.5; c.stroke();
  }
  c.restore();
}

function drawRails(c, ob, S) {
  if (window.__R3D && window.__R3D.active) return;
  const skin = variant(ob, S);
  const pal = palOf(skin, S);
  const gy = S.H - S.groundH;
  const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
  c.save();
  c.strokeStyle = pal.ink; c.lineWidth = 2;
  for (const rx of [ob.x + 1, ob.x + ob.w - 9]) {
    c.fillStyle = pal.gate;
    if (top > 0) { rr(c, rx, -10, 8, top + 10, 4); c.fill(); c.stroke(); }
    if (bot < gy) { rr(c, rx, bot, 8, gy - bot + 10, 4); c.fill(); c.stroke(); }
    c.fillStyle = pal.band;
    if (top > 0) { rr(c, rx - 2, top - 8, 12, 8, 4); c.fill(); c.stroke(); }
    if (bot < gy) { rr(c, rx - 2, bot, 12, 8, 4); c.fill(); c.stroke(); }
  }
  c.restore();
}

/* Bake a 128×256 repeating pillar texture for 3D MeshLambert map (sRGB). */
function bakeTexture(skin) {
  const pal = PAL[skin] || PAL.wood;
  const cnv = document.createElement("canvas"); cnv.width = 128; cnv.height = 256;
  const c = cnv.getContext("2d");
  const dummy = { beginPath() {}, moveTo() {}, arcTo() {}, closePath() {} };
  // paint a full-rect "pillar" so the texture tiles along the height
  c.save();
  (FILL[skin] || fillWood)(c, 0, 0, 128, 256, pal);
  // the fill functions call c.fill() on the current path; ensure a rect path first
  c.restore();
  // Re-paint properly with a clip rect (fill* also call fill() on current path — set a rect)
  c.beginPath(); c.rect(0, 0, 128, 256); c.closePath();
  (FILL[skin] || fillWood)(c, 0, 0, 128, 256, pal);
  // cylinder-style side shading multiply so the box still reads as a rounded pipe
  const g = c.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, "rgba(0,0,0,0.32)"); g.addColorStop(0.18, "rgba(0,0,0,0.04)");
  g.addColorStop(0.32, "rgba(255,255,255,0.22)"); g.addColorStop(0.5, "rgba(255,255,255,0.04)");
  g.addColorStop(0.85, "rgba(0,0,0,0.08)"); g.addColorStop(1, "rgba(0,0,0,0.38)");
  c.fillStyle = g; c.fillRect(0, 0, 128, 256);
  return cnv;
}

window.PIPE_SKINS = { SKINS, PAL, worldKey, variant, palOf, drawPair, drawRails, bakeTexture, shade, lum, ratio, contrastGuard, worldGuard, GUARD_MIN, BG2D, BG_NIGHT, BG_SNOW, BG_BACKDROP };
})();
