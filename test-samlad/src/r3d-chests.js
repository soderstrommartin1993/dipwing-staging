/* ============================================================
   DIPWING — src/r3d-chests.js · procedural 3D chests + rarity reveal FX (Martin t321u). PRESENTATION ONLY.
   Four low-poly chests (Fjäderkista · Silverkista · Guldkista · Mästarkista), one idle animation, one open animation and a
   reveal whose beams / rings / sparks / feather storm scale with the item rarity (Vanlig … Legendarisk).
   Nothing here touches the sim, RNG, economy, save or shop. It is NOT wired to any chest logic: it only draws.
   Reuse (no new assets, no textures): R.featherGeo (the crash-feather mesh), L.glowTex (the shared radial glow), the menu
   foreground scene lights, the vertex-coloured merge pattern of the
   studio/showcase (1 draw call per material group). A flat 4-point sparkle (spun, like the showcase skin glints) for sparks.
   Entry points (R3D_CHESTS.openStage(host, {tier, items, …}) is added by src/r3d-chest-stage.js):
     1. In-game debug: ?chestopen=<tier>&items=<n>&rarity=<max> (alias ?chestpreview=<tier>&rarity=) opens the full-screen
        opening stage, src/r3d-chest-stage.js (t340u; the old menu-perch preview is gone). 3D build only, lazy, zero cost otherwise.
     2. R3D_CHESTS.create({T, quality, rm, glowTex?, featherGeo?}) → controller to add to any THREE scene (the prototype).
     3. R3D_CHESTS.standalone(T, hostElement, {tiers, quality}) → own renderer, camera, lights and loop (the prototype page).
   Reduced motion: no shake, no flash, no beam pulse, no orbit/bob; open = lid snaps open and the glow/item fade in (0.4 s).
   Low tier: halves sparks, feathers and rings; drops the halo, the glint stars and the gem/rivet detail.
   ============================================================ */
(function () {
"use strict";
const CH = window.R3D_CHESTS = { VERSION: "chests-1.1", installed: false, stats: {} };
const TIERS = ["feather", "silver", "gold", "master"];
const NAMES = { feather: "Fjäderkista", silver: "Silverkista", gold: "Guldkista", master: "Mästarkista" };
const RARS = ["common", "uncommon", "rare", "epic", "mythic", "legendary"];
const RNAMES = { common: "Vanlig", uncommon: "Ovanlig", rare: "Sällsynt", epic: "Episk", mythic: "Mytisk", legendary: "Legendarisk" };
/* reveal intensity per rarity. col = beam/ring/spark colour (matches the shop-card rarity borders), acc = secondary; beam = peak opacity, h/w = beam size (chest units);
   rings = shock rings; n = sparks (high tier); storm = golden feather storm; embers = rising embers; flash = one soft flash (never strobes) */
const RFX = {
  common:    { col: "#E4D6B4", acc: "#FFFFFF", beam: 0,    h: 0,   w: 0,  rings: 0, n: 4,  storm: 0,  embers: 0, flash: 0 },
  uncommon:  { col: "#5FD67F", acc: "#C9FFD8", beam: 0.34, h: 150, w: 22, rings: 1, n: 8,  storm: 0,  embers: 0, flash: 0.22 },
  rare:      { col: "#4F9CFF", acc: "#BFE0FF", beam: 0.5,  h: 190, w: 26, rings: 1, n: 14, storm: 0,  embers: 0, flash: 0.34 },
  epic:      { col: "#B07CFF", acc: "#E6D2FF", beam: 0.66, h: 230, w: 30, rings: 2, n: 20, storm: 0,  embers: 0, flash: 0.46 },
  mythic:    { col: "#FF8636", acc: "#FFE0B0", beam: 0.8,  h: 270, w: 36, rings: 2, n: 28, storm: 0,  embers: 1, flash: 0.58 },
  legendary: { col: "#FFD23F", acc: "#FFFFFF", beam: 0.92, h: 320, w: 44, rings: 3, n: 30, storm: 1,  embers: 0, flash: 0.7 }
};
/* chest look (colours are authored, vertex-coloured; nothing is a texture) */
const LOOK = {
  feather: { wood: "#C48A4E", woodD: "#8E5A2E", lid: "#D49A5C", metal: "#6B4423", metalH: "#8A5E34", rope: "#EAD9A6", glow: "#FFB36B", gloss: 0.12 },
  silver:  { wood: "#6C5648", woodD: "#4A3A32", lid: "#7B6456", metal: "#CDD8E4", metalH: "#FFFFFF", rope: "#9FB3C8", glow: "#BFE3FF", gloss: 0.3 },
  gold:    { wood: "#F0B431", woodD: "#B97A18", lid: "#FFC83F", metal: "#FFE27A", metalH: "#FFF6C8", rope: "#FFE9A0", glow: "#FFD76A", gloss: 0.45 },
  master:  { wood: "#3B2472", woodD: "#221447", lid: "#4A2D8E", metal: "#8F7BE0", metalH: "#D9CCFF", rope: "#B8A4FF", glow: "#B58CFF", gloss: 0.28 }
};
const W = 64, D = 42, HB = 26, LH = 14, OPEN = 1.95;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sstep = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const outBack = x => { x = clamp(x, 0, 1); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ------------------------------------------------------------------ kit: everything that needs a THREE namespace */
function makeKit(T, deps) {
  deps = deps || {};
  const M4 = () => new T.Matrix4(), _e = new T.Euler(), _q = new T.Quaternion(), _v = new T.Vector3(), _s = new T.Vector3();
  function trs(x, y, z, rx, ry, rz, sx, sy, sz) { const m = M4(); _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    m.compose(_v.set(x, y, z), _q, _s.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz)); return m; }
  const BASE = {}; const base = (k, f) => BASE[k] || (BASE[k] = f());
  const box = () => base("box", () => new T.BoxGeometry(1, 1, 1)), cyl = n => base("cyl" + n, () => new T.CylinderGeometry(1, 1, 1, n)), ico = () => base("ico", () => new T.IcosahedronGeometry(1, 0)),
    sph = () => base("sph", () => new T.SphereGeometry(1, 8, 6)), cone = n => base("cone" + n, () => new T.ConeGeometry(1, 1, n));
  /* accumulator: merges transformed, vertex-coloured, flat-shaded parts into one geometry (1 draw call) */
  function Acc() { const P = [], N = [], C = [], c = new T.Color(); return {
    add(geo, m, col, shade) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); if (!g.getAttribute("normal")) g.computeVertexNormals(); else g.computeVertexNormals();
      const p = g.getAttribute("position"), n = g.getAttribute("normal"); c.set(col);
      for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; C.push(c.r * k, c.g * k, c.b * k); } g.dispose(); },
    addGeo(g, col, shade) { this.add(g, M4(), col, shade); },
    get empty() { return !P.length; },
    build() { const o = new T.BufferGeometry(); o.setAttribute("position", new T.Float32BufferAttribute(P, 3)); o.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); o.setAttribute("color", new T.Float32BufferAttribute(C, 3)); o.computeBoundingSphere(); return o; } }; }
  /* half-arch (lid) along x: profile from the back hinge (z=0) over the top to the front (z=d); open at the bottom, flat end caps */
  function arch(x0, x1, d, h, n, y0) { const P = [], z = i => d / 2 * (1 - Math.cos(Math.PI * i / n)), y = i => (y0 || 0) + h * Math.sin(Math.PI * i / n);
    for (let i = 0; i < n; i++) { const p0 = [x0, y(i), z(i)], p1 = [x1, y(i), z(i)], q0 = [x0, y(i + 1), z(i + 1)], q1 = [x1, y(i + 1), z(i + 1)];
      P.push(...p0, ...q1, ...p1, ...p0, ...q0, ...q1);
      const c0 = [0, y0 || 0, d / 2];
      P.push(x1, c0[1], c0[2], x1, y(i), z(i), x1, y(i + 1), z(i + 1)); P.push(x0, c0[1], c0[2], x0, y(i + 1), z(i + 1), x0, y(i), z(i)); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; }
  /* flat annulus facing +z (rings, arcane circle) */
  function annulus(n, r0, r1) { const P = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, c = Math.cos, s = Math.sin;
    P.push(c(a) * r0, s(a) * r0, 0, c(a) * r1, s(a) * r1, 0, c(b) * r1, s(b) * r1, 0, c(a) * r0, s(a) * r0, 0, c(b) * r1, s(b) * r1, 0, c(b) * r0, s(b) * r0, 0); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); return g; }
  /* vertical light beam: 3 columns × 5 rows, alpha 0 at the edges and fading to 0 at the top (vertex alpha, normal blending so it also reads on white sky) */
  function beamGeo() { const P = [], C = [], idx = [], cols = [-1, 0, 1], rows = 5;
    for (let r = 0; r < rows; r++) { const v = r / (rows - 1); for (let c = 0; c < 3; c++) { const half = 0.45 + 0.55 * v; P.push(cols[c] * half, v, 0); const a = (c === 1 ? 1 : 0) * Math.pow(1 - v, 1.15) * (r === 0 ? 0.55 : 1); C.push(1, 1, 1, a); } }
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < 2; c++) { const a = r * 3 + c, b = a + 1, d = a + 3, e = d + 1; idx.push(a, b, d, b, e, d); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); g.setAttribute("color", new T.Float32BufferAttribute(C, 4)); g.setIndex(idx); return g; }
  /* tiny glyph (rune) made of 2–3 thin bars; unit square, returned as [x0,y0,x1,y1] segments */
  const GLYPHS = [[[0, -1, 0, 1], [-0.7, 0.2, 0.7, 0.2]], [[-0.7, -1, 0, 1], [0, 1, 0.7, -1], [-0.4, -0.2, 0.4, -0.2]], [[-0.8, 0, 0, 1], [0, 1, 0.8, 0], [0.8, 0, 0, -1], [0, -1, -0.8, 0]],
    [[-0.7, 1, -0.7, -1], [-0.7, 0, 0.7, 1], [-0.7, 0, 0.7, -1]], [[0, 1, 0, -1], [-0.7, 0.6, 0, 0], [0.7, 0.6, 0, 0]], [[-0.8, -0.8, 0.8, -0.8], [0, -0.8, 0, 0.9], [-0.5, 0.5, 0.5, 0.5]]];
  function glyph(acc, gi, x, y, z, s, col, ry) { for (const [a, b, c, d] of GLYPHS[gi % GLYPHS.length]) { const dx = (c - a) * s, dy = (d - b) * s, len = Math.hypot(dx, dy) + 0.8;
    acc.add(box(), trs(x + ((a + c) / 2) * s * Math.cos(ry || 0), y + ((b + d) / 2) * s, z + ((a + c) / 2) * s * -Math.sin(ry || 0), 0, ry || 0, Math.atan2(dy, dx), len, 1.15, 1.2), col); } }
  const glowT = deps.glowTex || (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; })();
  const glowTex = typeof glowT === "function" ? glowT() : glowT;
  /* the contour feather: the game's own mesh when given (R.featherGeo), otherwise a compact copy with the same silhouette (standalone) */
  const featherGeo = deps.featherGeo || (() => { const N = 10, pos = [], col = [], wU = u => 0.44 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.98)), 0.62) * (u > 0.8 ? 1 - (u - 0.8) * 2.2 : 1),
      wL = u => 0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u)), 0.7) * (u > 0.78 ? 1 - (u - 0.78) * 2.6 : 1), X = u => -0.9 + 1.9 * u, Z = u => 0.13 * Math.sin(Math.PI * u);
    const quad = (a, b, c, d, ca, cb) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); col.push(...ca, ...ca, ...cb, ...ca, ...cb, ...cb); };
    for (let i = 0; i < N; i++) { const u0 = 0.1 + 0.9 * i / N, u1 = 0.1 + 0.9 * (i + 1) / N; quad([X(u0), 0, Z(u0)], [X(u1), 0, Z(u1)], [X(u1) + 0.1, wU(u1), Z(u1) - 0.06], [X(u0) + 0.1, wU(u0), Z(u0) - 0.06], [0.82, 0.82, 0.86], [1, 1, 1]);
      quad([X(u0), 0, Z(u0)], [X(u0) + 0.08, -wL(u0), Z(u0) - 0.05], [X(u1) + 0.08, -wL(u1), Z(u1) - 0.05], [X(u1), 0, Z(u1)], [0.74, 0.74, 0.8], [0.9, 0.9, 0.94]); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); return g; })();
  const starGeo = deps.starGeo || (() => { const P = [], n = 8; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, ra = i % 2 ? 0.3 : 1, rb = i % 2 ? 1 : 0.3; P.push(0, 0, 0, Math.cos(a) * ra, Math.sin(a) * ra, 0, Math.cos(b) * rb, Math.sin(b) * rb, 0); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P, 3)); return g; })(); // flat 4-point sparkle, faces the camera
  const glowMat = (col, op) => new T.MeshBasicMaterial({ color: new T.Color(col), map: glowTex, transparent: true, opacity: op == null ? 0.5 : op, depthWrite: false, fog: false });
  const flatMat = (col, op, extra) => new T.MeshBasicMaterial(Object.assign({ color: new T.Color(col), transparent: true, opacity: op == null ? 1 : op, depthWrite: false, side: T.DoubleSide, fog: false }, extra || {}));

  /* ---------------- geometry per tier ---------------- */
  function buildTier(tier, hi) {
    const L = LOOK[tier], R = rng(tier.length * 977 + 13), body = Acc(), bodyG = Acc(), lid = Acc(), lidG = Acc();
    const grad = k0 => (x, y) => k0 + (1 - k0) * clamp(y / (HB + LH), 0, 1); // darker at the foot, lighter at the lid: reads as a lit volume
    const gloss = L.gloss, bodyShade = (x, y, z) => 0.8 + 0.2 * clamp(y / HB, 0, 1) + gloss * 0.35 * Math.max(0, z / (D / 2)) * Math.max(0, 1 - Math.abs(y - HB * 0.72) / 9) + 0.03 * Math.sin(x * 1.9 + y * 0.6);
    const lidShade = (x, y, z) => 0.82 + 0.3 * clamp(y / LH, 0, 1) * (0.55 + gloss) + 0.03 * Math.sin(x * 1.7);
    // ---- plinth, body, planks
    body.add(box(), trs(0, 1.6, 0, 0, 0, 0, W + 3, 3.2, D + 3), L.woodD);
    body.add(box(), trs(0, 3.2 + (HB - 3.2) / 2, 0, 0, 0, 0, W, HB - 3.2, D), L.wood, bodyShade);
    for (const gy of [HB * 0.4, HB * 0.7]) body.add(box(), trs(0, gy, 0, 0, 0, 0, W + 0.4, 0.9, D + 0.4), L.woodD);
    // ---- lid
    lid.add(arch(-W / 2, W / 2, D, LH, hi ? 12 : 7), M4().identity(), L.lid, lidShade);
    lid.add(box(), trs(0, 0.6, D / 2, 0, 0, 0, W + 0.4, 1.4, D + 0.4), L.woodD); // lid skirt
    // ---- tier specific
    const strap = (x, w, col, infl) => { const i = infl || 0.8; body.add(box(), trs(x, HB / 2 + 0.8, 0, 0, 0, 0, w, HB + 1.2, D + i * 2), col); lid.add(arch(x - w / 2, x + w / 2, D + i * 2, LH + i, hi ? 12 : 7, 0), trs(0, 0, -i, 0, 0, 0, 1, 1, 1), col, (xx, yy) => 0.86 + 0.3 * clamp(yy / LH, 0, 1)); };
    const lock = (col, plate) => { lid.add(box(), trs(0, -1.2, D + 0.6, 0, 0, 0, 10, 8.4, 2.4), col); body.add(box(), trs(0, HB - 4.6, D / 2 + 1.6, 0, 0, 0, 11, 11, 2.6), plate); body.add(cyl(8), trs(0, HB - 4, D / 2 + 3.1, Math.PI / 2, 0, 0, 1.5, 1, 1.5), "#1A1228"); body.add(box(), trs(0, HB - 6.2, D / 2 + 3.1, 0, 0, 0, 1.1, 3.2, 1), "#1A1228"); };
    if (tier === "feather") {
      for (const x of [-20, 20]) strap(x, 6.5, L.metal);                                            // leather straps over the lid and down the front
      for (let i = 0; i < 9; i++) { const a = i / 9; body.add(cyl(6), trs(-W / 2 + 6 + a * (W - 12), HB * 0.2, D / 2 + 1.2, 0, 0, (i % 2 ? 0.55 : -0.55) + Math.PI / 2, 1.5, 6.4, 1.5), L.rope); } // twisted rope band: alternating short strands
      for (const sx of [-1, 1]) { body.add(cyl(6), trs(sx * (W / 2 + 2.4), HB * 0.62, 0, 0, 0, 0, 1.6, 7, 1.6), L.rope); body.add(sph(), trs(sx * (W / 2 + 2.4), HB * 0.62 - 3.6, 0, 0, 0, 0, 2.4), L.rope); body.add(sph(), trs(sx * (W / 2 + 2.4), HB * 0.62 + 3.6, 0, 0, 0, 0, 2.4), L.rope); }
      lid.add(box(), trs(0, -1.4, D + 0.8, 0, 0, 0, 7, 7, 2.6), L.rope); lid.add(sph(), trs(0, -4.6, D + 2.2, 0, 0, 0, 2.4), L.rope); // rope latch
      body.add(cyl(14), trs(0, HB * 0.52, D / 2 + 1.7, Math.PI / 2, 0, 0, 7.4, 1.6, 7.4), "#FF6B4A"); // coral emblem plate (the swift's scarf colour); feather mesh is added as a separate mesh
    } else if (tier === "silver") {
      for (const x of [-21, 0, 21]) strap(x, 7.2, L.metal);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { body.add(box(), trs(sx * (W / 2 - 1.5), 3.4, sz * (D / 2 - 1.5), 0, 0, 0, 7, 6.8, 7), L.metalH); body.add(box(), trs(sx * (W / 2 - 1.5), HB - 1, sz * (D / 2 - 1.5), 0, 0, 0, 6.6, 3, 6.6), L.metal); }
      body.add(box(), trs(0, 3.3, 0, 0, 0, 0, W + 3.6, 1.4, D + 3.6), L.metal); // silver base rail
      lock(L.metalH, L.metal);
      if (hi) for (const x of [-21, 0, 21]) for (const y of [8, 17]) body.add(sph(), trs(x, y, D / 2 + 1.8, 0, 0, 0, 1.1), L.metalH);
      lid.add(box(), trs(0, LH + 0.3, D / 2, 0, 0, 0, W + 0.8, 1.5, 3.4), L.metalH); // ridge cap
    } else if (tier === "gold") {
      for (const x of [-22, 22]) strap(x, 7.6, "#B87814", 1.0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) body.add(box(), trs(sx * (W / 2 - 1.4), HB / 2 + 1, sz * (D / 2 - 1.4), 0, 0, 0, 6.2, HB + 1.5, 6.2), "#E09A20");
      body.add(box(), trs(0, 3.3, 0, 0, 0, 0, W + 3.6, 1.6, D + 3.6), "#FFE9A0"); body.add(box(), trs(0, HB - 0.2, 0, 0, 0, 0, W + 2.4, 1.6, D + 2.4), "#FFE9A0"); // polished rails
      lock("#FFE27A", "#FFD24A");
      lid.add(box(), trs(0, LH + 0.4, D / 2, 0, 0, 0, W + 0.6, 1.8, 3.8), "#FFF1B0");
      const spikes = hi ? 7 : 4; for (let i = 0; i < spikes; i++) lid.add(cone(4), trs(-W / 2 + 6 + i * (W - 12) / (spikes - 1), LH + 3.4, D / 2, 0, Math.PI / 4, 0, 3.4, 5.4, 3.4), "#FFE27A"); // crown ridge
      const gem = (g, x, y, z, s, col) => g.add(ico(), trs(x, y, z, 0.3, 0.6, 0, s, s * 1.2, s * 0.9), col, (X, Y) => 0.75 + 0.35 * clamp((Y - y) / s * 0.5 + 0.5, 0, 1));
      gem(bodyG, 0, HB - 4.2, D / 2 + 4.4, 2.6, "#FF3A57"); gem(lidG, 0, LH * 0.9, D * 0.52, 3.8, "#FF3A57");
      if (hi) { for (const [x, c] of [[-22, "#3E86FF"], [22, "#3EE07A"]]) { gem(bodyG, x, HB * 0.55, D / 2 + 4.2, 2.6, c); gem(lidG, x, LH * 0.82, D * 0.6, 2.4, c); }
        for (const sx of [-1, 1]) gem(bodyG, sx * (W / 2 + 0.6), HB * 0.55, 0, 2.4, "#FFD23F"); }
    } else { // master: obsidian + violet trim, runes
      for (const x of [-21, 21]) strap(x, 6.4, L.metal, 0.9);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { body.add(cone(4), trs(sx * (W / 2 - 1.4), HB + 2.2, sz * (D / 2 - 1.4), 0, Math.PI / 4, 0, 4.6, 7, 4.6), L.metalH); body.add(box(), trs(sx * (W / 2 - 1.4), 3, sz * (D / 2 - 1.4), 0, 0, 0, 6.4, 6, 6.4), L.metal); }
      body.add(box(), trs(0, 3.2, 0, 0, 0, 0, W + 3.6, 1.4, D + 3.6), L.metal);
      lock(L.metalH, L.metal);
      const rc = "#C9A8FF"; const nG = hi ? 5 : 3;
      for (let i = 0; i < nG; i++) glyph(bodyG, i + 1, -W / 2 + 9 + i * (W - 18) / (nG - 1), HB * 0.46, D / 2 + 1.5, 3.1, i % 2 ? "#8FE9FF" : rc, 0);
      for (const sx of [-1, 1]) for (let k = 0; k < (hi ? 2 : 1); k++) glyph(bodyG, 2 + k * 2 + (sx > 0 ? 1 : 0), sx * (W / 2 + 0.9), HB * 0.46, (k ? 9 : -9), 3, rc, sx * Math.PI / 2);
      for (let i = 0; i < (hi ? 3 : 2); i++) glyph(lidG, i * 2, -18 + i * 18, LH * 0.62 + 0.2, D * 0.5 - (i === 1 ? 1 : 3), 2.6, i % 2 ? "#8FE9FF" : rc, 0); // runes on the lid (flat, read at the tilt)
      lidG.add(ico(), trs(0, LH * 0.95 + 4.2, D * 0.5, 0, 0.5, 0, 4.4, 8, 4.4), "#C9A8FF", (X, Y) => 0.85 + 0.3 * clamp((Y - LH) / 10, 0, 1)); // arcane crystal
    }
    const out = { body: body.build(), lid: lid.build(), bodyG: bodyG.empty ? null : bodyG.build(), lidG: lidG.empty ? null : lidG.build() };
    out.lid.userData = {}; return out;
  }
  return { T, trs, M4, Acc, box, cyl, ico, sph, cone, arch, annulus, beamGeo, glyph, glowTex, featherGeo, starGeo, glowMat, flatMat, buildTier, LOOK };
}

/* ------------------------------------------------------------------ the chest controller */
function create(opts) {
  opts = opts || {}; const T = opts.T || window.THREE_R3D; if (!T) throw new Error("R3D_CHESTS.create: no THREE");
  const K = opts.kit || makeKit(T, { glowTex: opts.glowTex, featherGeo: opts.featherGeo });
  const hiQ = () => ch.quality !== "low";
  const ch = { quality: opts.quality === "low" ? "low" : "high", rm: !!opts.rm, tier: "feather", state: "idle", t: 0, a: 0, rar: "legendary", revealed: false, onReveal: opts.onReveal || null, seed: opts.seed || 20261205, charge: 0, fxK: 1 };
  const root = ch.group = new T.Group(); root.name = "dw-chest";
  const model = new T.Group(), lidPivot = new T.Group(), fx = new T.Group(); root.add(model); root.add(fx); fx.position.set(0, HB + 4, 28);
  ch.itemAnchor = new T.Group(); fx.add(ch.itemAnchor); model.rotation.set(0.36, -0.5, 0); model.userData.base = { rx: 0.36, ry: -0.5 };
  lidPivot.position.set(0, HB, -D / 2); model.add(lidPivot);
  const solid = new T.MeshLambertMaterial({ vertexColors: true }), glowSolid = new T.MeshBasicMaterial({ vertexColors: true, fog: false });
  const mats = [solid, glowSolid]; let parts = null, extras = [];
  const own = m => (mats.push(m), m);
  /* shared always-present FX pieces (built once per controller; hidden until used) */
  const shadow = new T.Mesh(new T.PlaneGeometry(1, 1), own(K.glowMat("#150E24", 0.38))); shadow.scale.set(W * 1.9, D * 1.1, 1); shadow.position.set(0, 0.4, 0); shadow.rotation.x = -Math.PI / 2 + 0.36; model.add(shadow);
  const halo = new T.Mesh(new T.PlaneGeometry(1, 1), own(K.glowMat("#FFFFFF", 0))); halo.position.set(0, HB * 0.7, -10); halo.scale.set(150, 120, 1); fx.add(halo); halo.position.set(0, -2, -20);
  const inner = new T.Mesh(new T.PlaneGeometry(1, 1), own(K.glowMat("#FFFFFF", 0))); inner.scale.set(W - 12, D - 10, 1); inner.rotation.x = -Math.PI / 2; inner.position.set(0, HB - 1.5, 0); lidPivot.parent.add(inner); // light pool in the open chest
  const flash = new T.Mesh(new T.PlaneGeometry(1, 1), own(K.glowMat("#FFFFFF", 0))); flash.scale.set(130, 130, 1); fx.add(flash); flash.visible = false;
  const beam = new T.Mesh(K.beamGeo(), own(K.flatMat("#FFFFFF", 0, { vertexColors: true }))); beam.visible = false; fx.add(beam);
  const core = new T.Mesh(beam.geometry, own(K.flatMat("#FFFFFF", 0, { vertexColors: true }))); core.visible = false; fx.add(core);
  const rings = []; const ringG = K.annulus(28, 0.86, 1);
  for (let i = 0; i < 3; i++) { const m = new T.Mesh(ringG, own(K.flatMat("#FFFFFF", 0))); m.rotation.x = -0.95; m.visible = false; fx.add(m); rings.push(m); }
  const sparkMat = own(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, fog: false }));
  const NS = 32, sparks = new T.InstancedMesh(K.starGeo, sparkMat, NS); sparks.frustumCulled = false; sparks.count = 0; sparks.visible = false; fx.add(sparks);
  const featherMat = own(new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 1, side: T.DoubleSide, depthWrite: false, fog: false }));
  const NF = 28, storm = new T.InstancedMesh(K.featherGeo, featherMat, NF); storm.frustumCulled = false; storm.count = 0; storm.visible = false; fx.add(storm);
  const itemMat = own(new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, fog: false }));
  const item = new T.Mesh(K.featherGeo, itemMat); item.scale.setScalar(26); item.rotation.set(0, 0, Math.PI / 2 - 0.2); item.visible = false; ch.itemAnchor.add(item); ch.itemMesh = item; ch.itemAnchor.position.set(0, 66, 0);
  const itemHalo = new T.Mesh(new T.PlaneGeometry(1, 1), own(K.glowMat("#FFFFFF", 0))); itemHalo.scale.set(80, 80, 1); itemHalo.position.z = -2; ch.itemAnchor.add(itemHalo);
  const orbitMat = own(new T.MeshBasicMaterial({ color: 0xc9a8ff, vertexColors: true, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false, fog: false }));
  const orbit = new T.InstancedMesh(K.featherGeo, orbitMat, 6); orbit.frustumCulled = false; orbit.visible = false; orbit.count = 0; model.add(orbit);
  const arcane = new T.Mesh(K.annulus(36, 0.9, 1), own(K.flatMat("#B58CFF", 0.55))); arcane.rotation.x = -Math.PI / 2; arcane.scale.set(W * 0.92, W * 0.92, 1); arcane.position.set(0, 0.8, 0); arcane.visible = false; model.add(arcane);
  const glintMat = own(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  const glints = new T.InstancedMesh(K.starGeo, glintMat, 3); glints.frustumCulled = false; glints.visible = false; fx.add(glints);
  const emblem = new T.Mesh(K.featherGeo, own(new T.MeshBasicMaterial({ color: 0xfff1dc, vertexColors: true, side: T.DoubleSide, fog: false }))); emblem.visible = false; model.add(emblem);
  const sparkState = Array.from({ length: NS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, t0: 0, s: 1, hue: 0 })), featherState = Array.from({ length: NF }, () => ({ th: 0, w: 1, u0: 0, r: 20, sp: 1, tw: 0 }));
  const D4 = new T.Object3D(), tmpC = new T.Color(), tmpC2 = new T.Color();

  ch.setTier = function (tier) {
    if (!TIERS.includes(tier)) tier = "feather"; ch.tier = tier;
    if (parts) { for (const p of parts) { p.parent && p.parent.remove(p); p.geometry && p.geometry.dispose(); } }
    const g = K.buildTier(tier, hiQ()); parts = [];
    const add = (geo, mat, par) => { if (!geo) return null; const m = new T.Mesh(geo, mat); par.add(m); parts.push(m); return m; };
    add(g.body, solid, model); add(g.bodyG, glowSolid, model); add(g.lid, solid, lidPivot); add(g.lidG, glowSolid, lidPivot);
    const L = K.LOOK[tier]; inner.material.color.set(L.glow); halo.material.color.set(L.glow);
    emblem.visible = tier === "feather"; if (emblem.visible) { emblem.scale.set(6.2, 6.2, 6.2); emblem.position.set(0, HB * 0.52, D / 2 + 3.2); emblem.rotation.set(0, 0, Math.PI / 2 - 0.5); }
    orbit.visible = tier === "master"; arcane.visible = tier === "master"; glints.visible = (tier === "gold" || tier === "silver") && hiQ();
    ch.tris = triCount(root); return ch;
  };
  ch.setQuality = function (q) { q = q === "low" ? "low" : "high"; if (q === ch.quality) return ch; ch.quality = q; return ch.setTier(ch.tier); };
  ch.setReducedMotion = function (b) { ch.rm = !!b; if (ch.rm) { model.rotation.set(model.userData.base.rx, model.userData.base.ry, 0); model.position.y = 0; } return ch; };
  /* open the chest and reveal an item of the given rarity (visual only; the caller decides what the item is and fires onReveal's attach if it wants its own model) */
  ch.open = function (rarity, cb) { if (!RFX[rarity]) rarity = "common"; if (ch.state !== "idle") ch.reset(true); ch.rar = rarity; ch.state = "opening"; ch.a = 0; ch.revealed = false; if (cb) ch.onReveal = cb; return ch; };
  ch.reset = function (instant) { ch.state = "idle"; ch.a = 0; ch.revealed = false; ch.closing = instant ? 0 : 0.4; ch.closeFrom = ch.lidAng || 0; if (instant) { ch.lidAng = 0; lidPivot.rotation.x = 0; hideFx(); } return ch; };
  function hideFx() { flash.visible = beam.visible = core.visible = sparks.visible = storm.visible = item.visible = false; sparks.count = storm.count = 0; for (const r of rings) r.visible = false; inner.material.opacity = 0; itemHalo.material.opacity = 0; itemMat.opacity = 0; }
  function triCount(o) { let n = 0; o.traverse(m => { if (m.isMesh && m.visible) { const g = m.geometry, per = (g.index ? g.index.count : g.getAttribute("position").count) / 3; n += per * (m.isInstancedMesh ? m.count || 1 : 1); } }); return Math.round(n); }
  ch.fxState = function () { return { rm: ch.rm, state: ch.state, flash: flash.visible, rings: rings.filter(r => r.visible).length, storm: storm.visible, beam: beam.visible && beam.material.opacity > 0.01, item: itemMat.opacity, lid: +ch.lidAng.toFixed(2), bobY: +model.position.y.toFixed(3), rotZ: +model.rotation.z.toFixed(3) }; };
  ch.info = function () { let draws = 0; root.traverse(m => { if (m.isMesh && m.visible) draws++; }); return { tier: ch.tier, quality: ch.quality, state: ch.state, tris: triCount(root), draws, rarity: ch.rar }; };

  function burst(rar) { const f = RFX[rar], lo = !hiQ(), rr = rng(ch.seed + rar.length * 31 + ch.tier.length);
    tmpC.set(f.col); beam.material.color.copy(tmpC); halo.material.color.copy(tmpC); flash.material.color.copy(tmpC2.set(f.acc)); itemHalo.material.color.copy(tmpC); item.material.color.copy(tmpC.set(f.col).lerp(tmpC2.set("#FFFFFF"), 0.25));
    for (const r of rings) r.material.color.copy(tmpC.set(f.col)); inner.material.color.set(f.col);
    const n = Math.round(f.n * (lo ? 0.5 : 1)); sparks.count = n; sparks.visible = n > 0; sparkMat.color.set(f.acc);
    for (let i = 0; i < n; i++) { const s = sparkState[i], a = rr() * Math.PI * 2, sp = 22 + rr() * 60 * (0.5 + 0.5 * f.beam); s.x = (rr() - 0.5) * 24; s.y = 0; s.z = (rr() - 0.5) * 8; s.vx = Math.cos(a) * sp * 0.55; s.vy = 40 + rr() * 70 * (0.6 + f.beam * 0.6); s.vz = Math.sin(a) * sp * 0.3; s.life = 1.0 + rr() * 1.3; s.s = 0.9 + rr() * 1.3; s.t0 = rr() * 0.12;
      sparks.setColorAt && sparks.setColorAt(i, tmpC.set(f.col).lerp(tmpC2.set(f.acc), rr())); }
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    storm.count = f.storm ? (lo ? 12 : NF) : 0; storm.visible = !!f.storm; featherMat.color.set("#FFD23F");
    for (let i = 0; i < storm.count; i++) { const s = featherState[i]; s.th = rr() * Math.PI * 2; s.w = (1.4 + rr() * 1.4) * (rr() < 0.5 ? 1 : -1); s.u0 = rr() * 0.5; s.r = 16 + rr() * 30; s.sp = 0.55 + rr() * 0.7; s.tw = rr() * 6; }
    if (f.embers) { storm.count = lo ? 8 : 16; storm.visible = true; featherMat.color.set("#FF9A4A"); for (let i = 0; i < storm.count; i++) { const s = featherState[i]; s.th = rr() * Math.PI * 2; s.w = (0.6 + rr()) * (rr() < 0.5 ? 1 : -1); s.u0 = rr() * 0.4; s.r = 10 + rr() * 26; s.sp = 0.5 + rr() * 0.6; s.tw = rr() * 6; } }
    beam.visible = core.visible = f.beam > 0; core.material.color.copy(tmpC.set(f.acc)); flash.visible = f.flash > 0 && !ch.rm; item.visible = true;
    ch.revealed = true; if (ch.onReveal) { try { ch.onReveal(rar, ch); } catch (e) {} }
  }

  ch.update = function (dt) {
    dt = clamp(dt || 0, 0, 0.1); ch.t += dt; const t = ch.t, rm = ch.rm, B = model.userData.base;
    // ---- idle life
    if (!rm) { model.position.y = Math.sin(t * 1.5) * 1.1; model.rotation.y = B.ry + Math.sin(t * 0.55) * 0.045; model.rotation.x = B.rx + Math.sin(t * 0.9) * 0.012; }
    const L = K.LOOK[ch.tier], idleGlow = 0.55 + 0.45 * (rm ? 0.6 : Math.sin(t * 2.1) * 0.5 + 0.5);
    glowSolid.color.setScalar(rm ? 0.9 : 0.78 + 0.22 * Math.sin(t * 2.3)); // gems / runes pulse
    if (ch.tier === "master") { arcane.material.opacity = 0.32 + (rm ? 0.1 : 0.14 * Math.sin(t * 1.8)); if (!rm) arcane.rotation.z = t * 0.25;
      const n = hiQ() ? 6 : 3; orbit.count = n; for (let i = 0; i < n; i++) { const a = t * 0.8 * (rm ? 0 : 1) + i / n * Math.PI * 2 + 0.4, r = 46 + (i % 2) * 6;
        D4.position.set(Math.cos(a) * r, 34 + Math.sin(a * 2 + i) * 4 + (i % 3) * 5, Math.sin(a) * r * 0.62); D4.rotation.set(0.4, -a + Math.PI / 2, Math.PI / 2 - 0.5 + Math.sin(t * 1.3 + i) * 0.15); D4.scale.setScalar(10); D4.updateMatrix(); orbit.setMatrixAt(i, D4.matrix); }
      orbit.instanceMatrix.needsUpdate = true; }
    if (glints.visible) { const ph = (t * 0.45) % 1; for (let i = 0; i < 3; i++) { const u = (ph + i / 3) % 1, k = Math.sin(Math.PI * u), x = [-W * 0.3, W * 0.08, W * 0.34][i], y = [HB * 0.78, HB + LH * 0.7, HB * 0.5][i];
      D4.position.set(x, y + 4, 24 + i * 4); D4.rotation.set(0, 0, t * 0.8 * (rm ? 0 : 1) + i); D4.scale.setScalar(rm ? 0 : 5.2 * k); D4.updateMatrix(); glints.setMatrixAt(i, D4.matrix); } glints.instanceMatrix.needsUpdate = true; glintMat.opacity = 0.95; }
    // ---- closing
    if (ch.closing > 0 && ch.state === "idle") { ch.closing = Math.max(0, ch.closing - dt); const u = ch.closing / 0.4; ch.lidAng = ch.closeFrom * (rm ? 0 : u * u); lidPivot.rotation.x = -ch.lidAng; if (ch.closing === 0) hideFx(); else { const k = u; inner.material.opacity *= 0.9; beam.material.opacity *= 0.85 * k + 0.1; core.material.opacity *= 0.85 * k + 0.1; itemMat.opacity *= 0.85; itemHalo.material.opacity *= 0.85; } }
    if (ch.charge > 0) glowSolid.color.setScalar(Math.min(1.6, glowSolid.color.r + ch.charge * 0.7)); // stage: tap-to-charge glow (visual only)
    if (ch.state === "idle") { halo.material.opacity = Math.max((ch.tier === "feather" ? 0 : 0.08 + 0.1 * idleGlow) * (hiQ() ? 1 : 0), ch.charge * 0.6); return; }
    // ---- opening / open
    ch.a += dt; const a = ch.a, f = RFX[ch.rar], tB = rm ? 0.12 : 0.62;
    if (!rm && a < 0.35) { const k = a / 0.35; model.rotation.z = Math.sin(a * 62) * 0.028 * k; model.position.y += -1.2 * k; halo.material.opacity = 0.18 + 0.4 * k; lidPivot.rotation.x = -0.06 * k; }
    else { model.rotation.z = 0; }
    const u = rm ? (a >= 0.1 ? 1 : 0) : clamp((a - 0.35) / 0.5, 0, 1); ch.lidAng = rm ? (u ? OPEN : 0) : outBack(u) * OPEN; if (a >= (rm ? 0.1 : 0.35)) lidPivot.rotation.x = -ch.lidAng;
    if (!ch.revealed && a >= tB) burst(ch.rar);
    if (!ch.revealed) return; ch.state = "open";
    const r = a - tB, fade = rm ? clamp(r / 0.4, 0, 1) : 1;
    inner.material.opacity = 0.75 * sstep(r / (rm ? 0.4 : 0.3)) * (rm ? 0.8 : 0.85 + 0.15 * Math.sin(t * 3));
    const settle = rm ? 0.65 : 1 - 0.55 * sstep((r - 4.5) / 2.5); // the beam eases down to 45 % after a few seconds
    if (beam.visible) { const g = rm ? 1 : sstep(r / 0.5); beam.scale.set(f.w * (rm ? 1 : 0.7 + 0.3 * g), f.h * (rm ? 1 : 0.15 + 0.85 * g), 1); const pu = rm ? 0.85 : 0.92 + 0.08 * Math.sin(t * 4.5); beam.material.opacity = Math.min(1, f.beam * 1.3) * settle * fade * pu; core.scale.set(beam.scale.x * 0.38, beam.scale.y * 0.9, 1); core.material.opacity = Math.min(1, f.beam * 1.1) * settle * fade * pu; }
    halo.material.opacity = (0.28 + 0.3 * f.beam) * fade * settle + (rm ? 0 : 0.04 * Math.sin(t * 3)); halo.scale.set(150 + f.beam * 90, 120 + f.beam * 70, 1);
    if (flash.visible) { const k = clamp(r / 0.45, 0, 1); flash.material.opacity = f.flash * (1 - k) * (1 - k); flash.scale.setScalar(110 + 150 * k); if (k >= 1) flash.visible = false; }
    for (let i = 0; i < rings.length; i++) { const R = rings[i], on = i < Math.round(f.rings * (hiQ() ? 1 : 0.5)) && !rm, k = clamp((r - i * 0.16) / 0.9, 0, 1); R.visible = on && k > 0 && k < 1; if (R.visible) { R.material.opacity = 0.8 * (1 - k) * (1 - k); R.scale.setScalar(16 + (50 + i * 22 + f.beam * 40) * (1 - Math.pow(1 - k, 2))); } }
    if (rm) { for (const R of rings) R.visible = false; }
    // sparks
    if (sparks.visible) { let alive = 0; for (let i = 0; i < sparks.count; i++) { const s = sparkState[i], tt = r - s.t0; if (rm) { const k = fade; D4.position.set(s.x + s.vx * 0.5, 14 + s.vy * 0.5, s.z); D4.rotation.set(0, 0, i); D4.scale.setScalar(s.s * 2.4 * k * (i % 2 ? 1 : 0.7)); }
        else if (tt < 0 || tt > s.life) { D4.scale.setScalar(0); D4.position.set(0, 0, 0); } else { const k = tt / s.life; D4.position.set(s.x + s.vx * tt, s.y + s.vy * tt - 38 * tt * tt, s.z + s.vz * tt); D4.rotation.set(0, 0, tt * 2.5 + i); D4.scale.setScalar(s.s * 3.4 * Math.sin(Math.PI * Math.pow(k, 0.7))); alive++; }
        D4.updateMatrix(); sparks.setMatrixAt(i, D4.matrix); } sparks.instanceMatrix.needsUpdate = true; }
    // feather storm (legendary) / embers (mythic)
    if (storm.visible && !rm) { const dur = f.storm ? 5.2 : 3.2, k0 = clamp(1 - (r - dur) / 1.0, 0, 1);
      for (let i = 0; i < storm.count; i++) { const s = featherState[i], tt = r - s.u0, u = clamp(tt * s.sp / (f.storm ? 3.6 : 2.6), 0, 1), th = s.th + s.w * tt * (f.storm ? 1 : 0.6), rad = s.r * (0.3 + 0.9 * u) * (f.storm ? 1.1 : 0.8);
        const vis = tt > 0 && tt < dur ? 1 : 0, sc = vis * k0 * (f.storm ? 12 : 3) * Math.sin(Math.PI * Math.min(1, u * 1.15));
        D4.position.set(Math.cos(th) * rad, 6 + u * (f.storm ? 150 : 120), Math.sin(th) * rad * 0.7); D4.rotation.set(Math.sin(th) * 0.5, th + Math.PI / 2, (f.storm ? Math.PI / 2 : 0) - 0.5 + Math.sin(tt * 3 + s.tw) * 0.5 + (f.storm ? 0 : tt * 4)); D4.scale.setScalar(Math.max(0.001, sc)); D4.updateMatrix(); storm.setMatrixAt(i, D4.matrix); }
      storm.instanceMatrix.needsUpdate = true; if (r > dur + 1) storm.visible = false; }
    else if (storm.visible && rm) { storm.visible = false; }
    // the item floats up, then bobs
    const iu = rm ? 1 : sstep(r / 0.9), ia = ch.itemAnchor; ia.position.y = (rm ? 66 : 10 + 56 * (1 - Math.pow(1 - iu, 3))) + (rm ? 0 : Math.sin(t * 2.2) * 2.4);
    item.rotation.y = rm ? 0 : t * 1.3; item.scale.setScalar(26 + (ch.rar === "legendary" ? 8 : ch.rar === "common" ? -6 : 0)); itemMat.opacity = fade * iu; itemHalo.material.opacity = 0.42 * fade * iu * (rm ? 0.8 : 0.85 + 0.15 * Math.sin(t * 3.1));
    if (ch.fxK < 1) { const k = Math.max(0, ch.fxK); beam.material.opacity *= k; core.material.opacity *= k; halo.material.opacity *= k; inner.material.opacity *= 0.4 + 0.6 * k; itemMat.opacity *= k * k; itemHalo.material.opacity *= k * k; } // stage: dim the reveal FX while item cards sit above the chest
  };
  ch.dispose = function () { root.traverse(o => { if (o.geometry && o.geometry !== K.featherGeo && o.geometry !== K.starGeo) o.geometry.dispose(); }); for (const m of mats) m.dispose(); root.parent && root.parent.remove(root); };
  ch.setTier(opts.tier || "feather"); ch.setReducedMotion(ch.rm); ch.lidAng = 0; hideFx();
  ch.NAMES = NAMES; ch.RNAMES = RNAMES; ch.kit = K;
  return ch;
}

/* ------------------------------------------------------------------ standalone (own renderer/camera/lights/loop) — for the economy prototype */
function standalone(T, host, opts) {
  opts = opts || {}; T = T || window.THREE_R3D; const tiers = opts.tiers || [opts.tier || "feather"];
  const rm = opts.rm != null ? !!opts.rm : (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } })();
  const cv = document.createElement("canvas"); cv.style.cssText = "display:block;width:100%;height:100%;touch-action:manipulation"; host.appendChild(cv);
  const gl = new T.WebGLRenderer({ canvas: cv, antialias: opts.quality !== "low", alpha: true, powerPreference: "low-power", preserveDrawingBuffer: !!opts.preserve }); gl.setClearColor(0x000000, 0); gl.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(); scene.add(new T.HemisphereLight(0xffffff, 0x444444, 1.5)); const sun = new T.DirectionalLight(0xffffff, 2.0); sun.position.set(-0.6, 1, 0.9); scene.add(sun); const rim = new T.DirectionalLight(0xffffff, 1.4); rim.position.set(0.7, 0.4, -1); scene.add(rim);
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000); cam.position.set(0, 0, 1000);
  const kit = makeKit(T, {}), chests = tiers.map(t => { const c = create({ T, kit, tier: t, quality: opts.quality, rm }); scene.add(c.group); return c; });
  const scale = opts.scale || 1; let raf = 0, last = performance.now(), dead = false;
  function layout() { const w = host.clientWidth || 320, h = host.clientHeight || 320, dpr = Math.min(window.devicePixelRatio || 1, opts.quality === "low" ? 1 : 2); gl.setPixelRatio(dpr); gl.setSize(w, h, false);
    const n = chests.length, cols = opts.cols || (n > 2 ? 2 : n), rows = Math.ceil(n / cols), cs = scale * (n > 1 ? 0.95 : 1.5), cellW = 108 * cs, cellH = 72 * cs, head = 190 * cs;
    const reqW = cols * cellW + 30, reqH = rows * cellH + head, worldH = Math.max(reqH, reqW * h / w), worldW = worldH * w / h;
    cam.left = -worldW / 2; cam.right = worldW / 2; cam.top = worldH / 2; cam.bottom = -worldH / 2; cam.updateProjectionMatrix();
    const y0 = -worldH / 2 + (worldH - reqH) * 0.5 + 26 * cs;
    chests.forEach((c, i) => { const col = i % cols, row = Math.floor(i / cols); c.group.position.set((col - (cols - 1) / 2) * cellW, y0 + (rows - 1 - row) * cellH, 0); c.group.scale.setScalar(cs); }); }
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(layout) : null; ro && ro.observe(host); addEventListener("resize", layout); layout();
  function loop() { if (dead) return; const now = performance.now(); const dt = (now - last) / 1000; last = now; for (const c of chests) c.update(dt); gl.render(scene, cam); raf = requestAnimationFrame(loop); }
  const api = { chests, renderer: gl, scene, camera: cam, kit, start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } return api; }, stop() { cancelAnimationFrame(raf); raf = 0; return api; },
    open(i, rarity, cb) { chests[i || 0].open(rarity, cb); return api; }, reset(i) { chests[i || 0].reset(); return api; }, setTier(i, t) { chests[i].setTier(t); return api; }, setQuality(q) { chests.forEach(c => c.setQuality(q)); return api; }, setReducedMotion(b) { chests.forEach(c => c.setReducedMotion(b)); return api; },
    step(dt) { for (const c of chests) c.update(dt); gl.render(scene, cam); return api; }, layout,
    dispose() { dead = true; cancelAnimationFrame(raf); ro && ro.disconnect(); removeEventListener("resize", layout); chests.forEach(c => c.dispose()); gl.dispose(); cv.remove(); } };
  return api.start();
}

/* ------------------------------------------------------------------ the old menu-perch preview (t321u) was removed in t340u: chests no longer sit on the mountain branch.
   ?chestpreview= / ?chestopen= now open the full-screen opening stage (src/r3d-chest-stage.js). install() is kept as a no-op for API compatibility. */
function install() {}
Object.assign(CH, { TIERS, NAMES, RARITIES: RARS, RARITY_NAMES: RNAMES, RARITY_FX: RFX, LOOK, dims: { W, D, HB, LH }, makeKit, create, standalone, install });
})();
