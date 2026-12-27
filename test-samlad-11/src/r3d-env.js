/* ============================================================
   DIPWING — src/r3d-env.js  (Visual richness Phase B, Martin t246u/t258u)
   CONTRACT: pure VIEW. Never writes S, never calls the game RNG (own lcg/hash),
   never touches input, storage, timing or physics. Decor time = S.time, frozen
   under reduced motion. Settlements sit mid/far behind the gameplay plane —
   no pipe-like silhouettes, no obstacle warning colours, nothing in the flight
   corridor. The waterfall guard list is left empty.
   ============================================================ */
(function () {
"use strict";
const T = window.THREE_R3D; if (!T) return;
const VERSION = "env-b3-polish";

function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function sstep(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
const wrapX = (base, camx, span) => base + span * Math.round((camx - base) / span);

function part(geo, mtx, col) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  if (mtx) g.applyMatrix4(mtx);
  const n = g.getAttribute("position").count, c = new T.Color(col), cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  return g;
}
function merge(parts) {
  let n = 0; for (const p of parts) n += p.getAttribute("position").count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.getAttribute("position").array, o * 3); nor.set(p.getAttribute("normal").array, o * 3); col.set(p.getAttribute("color").array, o * 3); o += p.getAttribute("position").count; p.dispose(); }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.BufferAttribute(nor, 3));
  g.setAttribute("color", new T.BufferAttribute(col, 3));
  g.computeBoundingSphere(); return g;
}
function trs(x, y, z, rx, ry, rz, sx, sy, sz) {
  const m = new T.Matrix4();
  m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz));
  return m;
}
function boxp(w, h, d, x, y, z, col, rx, ry, rz) { return part(new T.BoxGeometry(w, h, d), trs(x, y, z, rx || 0, ry || 0, rz || 0), col); }
function roofPair(w, d, y, col, o) {
  o = o || 1.2; const hd = d * 0.5 + o * 0.4, rise = 5.2;
  return [
    boxp(w + o * 2, 0.7, hd + 0.4, 0, y + rise * 0.45,  hd * 0.42, col,  0.62, 0, 0),
    boxp(w + o * 2, 0.7, hd + 0.4, 0, y + rise * 0.45, -hd * 0.42, col, -0.62, 0, 0)
  ];
}
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function inst(geo, mat, n, parent) {
  const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false;
  if (parent) parent.add(m);
  const c = new T.Color("#ffffff");
  for (let i = 0; i < n; i++) m.setColorAt(i, c);
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return m;
}

/* ---------- reusable house parts (muted palettes, never gate colours) ---------- */
function cottageAt(x, z, wall, roof, wood, chim, yaw) {
  const R = yaw || 0, c = Math.cos(R), s = Math.sin(R);
  const X = (lx, lz) => x + lx * c - lz * s, Z = (lx, lz) => z + lx * s + lz * c;
  return [
    boxp(16, 10, 12, X(0, 0), 5, Z(0, 0), wall, 0, R, 0),
    ...roofPair(16, 12, 10, roof, 1.4).map(g => { g.applyMatrix4(trs(x, 0, z, 0, R, 0)); return g; }),
    boxp(1.7, 4.2, 1.7, X(5.2, 2.4), 14.2, Z(5.2, 2.4), chim, 0, R, 0),
    boxp(2.6, 5.4, 0.35, X(0, 6.15), 2.7, Z(0, 6.15), wood, 0, R, 0)
  ];
}
function cottageWins(x, z, yaw) {
  const R = yaw || 0, c = Math.cos(R), s = Math.sin(R);
  const X = (lx, lz) => x + lx * c - lz * s, Z = (lx, lz) => z + lx * s + lz * c;
  return [{ x: X(-4.1, 6.12), y: 6.3, z: Z(-4.1, 6.12), r: R }, { x: X(4.1, 6.12), y: 6.3, z: Z(4.1, 6.12), r: R }];
}
function farmAt(x, z, wall, roof, wood, chim, yaw) {
  const R = yaw || 0;
  const g = [
    boxp(20, 11, 14, 0, 5.5, 0, wall), boxp(10, 8, 10, 12, 4, 0, wall),
    ...roofPair(20, 14, 11, roof, 1.5), boxp(12, 0.6, 8, 12, 9.2, 0, roof),
    boxp(1.8, 4.4, 1.8, -6, 15.4, 3, chim), boxp(2.8, 6, 0.35, -3, 3, 7.15, wood)
  ];
  const m = trs(x, 0, z, 0, R, 0); for (const p of g) p.applyMatrix4(m); return g;
}
function barnAt(x, z, wall, roof, wood, yaw) {
  const g = [boxp(26, 16, 16, 0, 8, 0, wall), ...roofPair(26, 16, 16, roof, 1.8), boxp(6, 10, 0.4, 0, 5, 8.15, wood)];
  const m = trs(x, 0, z, 0, yaw || 0, 0); for (const p of g) p.applyMatrix4(m); return g;
}
function wallRun(x0, z0, n, ang) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 10 * Math.cos(ang), z = z0 + i * 10 * Math.sin(ang);
    o.push(boxp(10, 3.2, 2.4, x, 1.6, z, "#8A8680", 0, -ang, 0));
    o.push(boxp(4, 1.2, 2.2, x - 2, 3.6, z, "#7A7870", 0, -ang, 0));
  }
  return o;
}
function fenceRun(x0, z0, n) {
  const w = "#7A5A3A", o = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + i * 9;
    o.push(boxp(0.5, 5.2, 0.5, x - 4, 2.6, z0, w), boxp(0.5, 5.2, 0.5, x + 4, 2.6, z0, w), boxp(9, 0.35, 0.35, x, 3.4, z0, w));
  }
  return o;
}
function wellAt(x, z) {
  return [
    part(new T.CylinderGeometry(3.6, 4, 3.2, 8), trs(x, 1.6, z), "#8A8680"),
    part(new T.CylinderGeometry(3.2, 3.2, 0.3, 8), trs(x, 2.6, z), "#6A9A88"),
    boxp(0.4, 5, 0.4, x - 3.4, 5, z, "#6A4A30"), boxp(0.4, 5, 0.4, x + 3.4, 5, z, "#6A4A30"),
    boxp(8, 0.4, 0.4, x, 7.4, z, "#6A4A30")
  ];
}
function wagonAt(x, z, yaw) {
  const wood = "#7A5230", dark = "#3A2A18", hay = "#C4B06A";
  const g = [
    boxp(14, 4, 8, 0, 4.2, 0, wood),
    part(new T.CylinderGeometry(2.4, 2.4, 0.6, 8), trs(-5, 2.4, 4.2, Math.PI / 2, 0, 0), dark),
    part(new T.CylinderGeometry(2.4, 2.4, 0.6, 8), trs(-5, 2.4, -4.2, Math.PI / 2, 0, 0), dark),
    part(new T.CylinderGeometry(2.4, 2.4, 0.6, 8), trs(5, 2.4, 4.2, Math.PI / 2, 0, 0), dark),
    part(new T.CylinderGeometry(2.4, 2.4, 0.6, 8), trs(5, 2.4, -4.2, Math.PI / 2, 0, 0), dark),
    part(new T.IcosahedronGeometry(1, 0), trs(0, 7, 0, 0, 0, 0, 6, 3, 4), hay)
  ];
  const m = trs(x, 0, z, 0, yaw || 0, 0); for (const p of g) p.applyMatrix4(m); return g;
}
function scareAt(x, z) {
  const wood = "#7A5A38", cloth = "#C4A86A", hat = "#4A3A28";
  return [
    boxp(0.7, 10, 0.7, x, 5, z, wood), boxp(8, 0.6, 0.6, x, 8.4, z, wood),
    part(new T.IcosahedronGeometry(1, 0), trs(x, 11.2, z, 0, 0, 0, 1.6, 1.8, 1.6), cloth),
    boxp(3.2, 1, 3.2, x, 12.6, z, hat), boxp(6, 7, 1.2, x, 6.2, z, "#8A5A40")
  ];
}

function farmChunkA() {
  // cottage + walls + well + scarecrow — one merged farmstead
  return merge([
    ...cottageAt(0, 0, "#E8D8C0", "#7A4A3A", "#5A4030", "#8A8078", 0.15),
    ...wallRun(-28, 10, 5, 0.05),
    ...wellAt(18, 8),
    ...scareAt(-16, 12)
  ]);
}
function farmChunkB() {
  return merge([
    ...farmAt(-8, 0, "#E0CDB0", "#6A5340", "#5A4030", "#8A8078", 0),
    ...barnAt(28, -4, "#7A4A42", "#5A4038", "#4A3228", -0.2),
    ...fenceRun(-6, 14, 4),
    ...wagonAt(10, 16, 0.4)
  ]);
}
function villageChunk() {
  return merge([
    ...cottageAt(-30, 8, "#E6D6C2", "#6A4A38", "#5A4030", "#8A8078", 0.2),
    ...cottageAt(0, 0, "#D8C8B0", "#5A4038", "#5A4030", "#8A8078", -0.15),
    ...cottageAt(32, 12, "#EFE4D0", "#7A5340", "#5A4030", "#8A8078", 0.35),
    ...cottageAt(12, -16, "#E0D4C0", "#4A4038", "#5A4030", "#8A8078", 0.05)
  ]);
}
function churchGeo() {
  const stone = "#B8B4A8", stone2 = "#A8A49A", roof = "#4A4550", door = "#4A3220";
  return merge([
    boxp(22, 14, 16, 0, 7, 0, stone), ...roofPair(22, 16, 14, roof, 1.4),
    boxp(8, 28, 8, -8, 14, 0, stone2), part(new T.ConeGeometry(5.2, 12, 6), trs(-8, 34, 0), roof),
    boxp(0.55, 2.6, 0.55, -8, 40.6, 0, "#B8A56A"), boxp(3.2, 7, 0.4, 4, 3.5, 8.15, door)
  ]);
}
function millBodyGeo() {
  const wall = "#D0C0A8", roof = "#6A5340", wood = "#5A4030", stone = "#A8A090";
  return merge([
    boxp(14, 22, 14, 0, 11, 0, wall), part(new T.ConeGeometry(10, 8, 6), trs(0, 26, 0), roof),
    boxp(2.2, 6, 0.35, 0, 3, 7.15, wood), boxp(16, 2, 16, 0, 1, 0, stone)
  ]);
}
function bladeGeo(wide) {
  const wood = wide ? "#6A4A30" : "#D8C8B0", cloth = wide ? "#F4E6C4" : "#DCD6C8", out = [];
  const bw = wide ? 5.2 : 1.1, sw = wide ? 1.1 : 0.45;
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    out.push(boxp(bw, 22, 0.35, s * 12, c * 12, 0, cloth, 0, 0, a));
    out.push(boxp(sw, 24, 0.45, s * 11, c * 11, 0, wood, 0, 0, a));
  }
  return merge(out);
}
function bridgeGeo() {
  // Arched stone bridge with stone parapets and piers
  const st = "#9B968C", st2 = "#7E7A72", cap = "#B4AFA4";
  return merge([
    boxp(34, 2.4, 11, 0, 3.6, 0, st),
    boxp(12, 2.2, 11.2, -13, 2.0, 0, st, 0, 0, 0.24),
    boxp(12, 2.2, 11.2, 13, 2.0, 0, st, 0, 0, -0.24),
    boxp(4.4, 5.2, 11.6, -15, 2.2, 0, st2), boxp(4.4, 5.2, 11.6, 15, 2.2, 0, st2),
    boxp(34, 3.2, 1.3, 0, 5.8, 5.0, st), boxp(34, 3.2, 1.3, 0, 5.8, -5.0, st),
    boxp(35, 0.8, 1.7, 0, 7.6, 5.0, cap), boxp(35, 0.8, 1.7, 0, 7.6, -5.0, cap)
  ]);
}
function pastureChunk() {
  // Wooden fenced pasture with grazing sheep and spotted cows (1 merged draw call)
  const w = "#7E5A38", w2 = "#68482B", o = [];
  for (let i = 0; i < 6; i++) {
    const x = -25 + i * 10;
    o.push(boxp(0.6, 4.4, 0.6, x, 2.2, 12, w), boxp(0.6, 4.4, 0.6, x, 2.2, -12, w));
    if (i < 5) {
      o.push(boxp(10.2, 0.45, 0.4, x + 5, 3.2, 12, w2), boxp(10.2, 0.45, 0.4, x + 5, 1.8, 12, w2));
      o.push(boxp(10.2, 0.45, 0.4, x + 5, 3.2, -12, w2), boxp(10.2, 0.45, 0.4, x + 5, 1.8, -12, w2));
    }
  }
  for (const sx of [-25, 25]) {
    o.push(boxp(0.4, 0.45, 24, sx, 3.2, 0, w2), boxp(0.4, 0.45, 24, sx, 1.8, 0, w2));
  }
  const sheep = (x, z, yaw) => {
    const g = [
      part(new T.IcosahedronGeometry(1, 1), trs(0, 2.7, 0, 0, 0, 0, 2.5, 1.8, 1.7), "#F5F2EA"),
      part(new T.IcosahedronGeometry(1, 0), trs(2.4, 2.3, 0, 0, 0, 0, 1.1, 0.9, 0.9), "#2C2826"),
      boxp(0.45, 2.0, 0.45, -1.2, 1.0, 0.8, "#2C2826"), boxp(0.45, 2.0, 0.45, -1.2, 1.0, -0.8, "#2C2826"),
      boxp(0.45, 2.0, 0.45, 1.2, 1.0, 0.8, "#2C2826"), boxp(0.45, 2.0, 0.45, 1.2, 1.0, -0.8, "#2C2826")
    ];
    const m = trs(x, 0, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  const cow = (x, z, yaw, spot) => {
    const g = [
      boxp(6.4, 3.4, 3.0, 0, 4.1, 0, "#F4F0E8"),
      boxp(2.4, 2.4, 3.15, -1.2, 4.4, 0, spot), boxp(2.0, 2.0, 3.15, 1.6, 3.7, 0, spot),
      boxp(2.2, 2.0, 2.0, 4.0, 3.4, 0, "#E8DFD2", 0, 0, -0.35),
      boxp(0.35, 0.9, 0.35, 3.8, 4.7, 0.8, "#D4C6A8"), boxp(0.35, 0.9, 0.35, 3.8, 4.7, -0.8, "#D4C6A8"),
      boxp(0.65, 2.6, 0.65, -2.3, 1.3, 1.0, "#3A302A"), boxp(0.65, 2.6, 0.65, -2.3, 1.3, -1.0, "#3A302A"),
      boxp(0.65, 2.6, 0.65, 2.2, 1.3, 1.0, "#3A302A"), boxp(0.65, 2.6, 0.65, 2.2, 1.3, -1.0, "#3A302A")
    ];
    const m = trs(x, 0, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  o.push(...sheep(-15, 4, 0.4), ...sheep(-6, -3, -0.8), ...sheep(3, 5, 2.1));
  o.push(...cow(13, -2, -0.5, "#6A4228"), ...cow(-10, -5, 1.1, "#3A2C26"));
  return merge(o);
}
function jungleHutChunk() {
  // Stilted tropical jungle hut with warm conical thatched roof & ladder
  const post = "#6B4828", wall = "#B88C54", thatch = "#D4A858", thatch2 = "#BA8C40", door = "#3A2414";
  const hut = (x, z, s, yaw) => {
    const g = [
      boxp(0.9 * s, 6 * s, 0.9 * s, -5 * s, 3 * s, 4 * s, post), boxp(0.9 * s, 6 * s, 0.9 * s, 5 * s, 3 * s, 4 * s, post),
      boxp(0.9 * s, 6 * s, 0.9 * s, -5 * s, 3 * s, -4 * s, post), boxp(0.9 * s, 6 * s, 0.9 * s, 5 * s, 3 * s, -4 * s, post),
      boxp(13 * s, 0.9 * s, 11 * s, 0, 5.8 * s, 0, post),
      boxp(10.5 * s, 7.5 * s, 9 * s, 0, 9.8 * s, 0, wall),
      boxp(2.4 * s, 5.2 * s, 0.4 * s, 0, 8.6 * s, 4.6 * s, door),
      part(new T.ConeGeometry(9.6 * s, 8.2 * s, 8), trs(0, 17.2 * s, 0), thatch),
      part(new T.ConeGeometry(10.6 * s, 2.6 * s, 8), trs(0, 13.8 * s, 0), thatch2),
      boxp(0.45 * s, 7 * s, 0.45 * s, -1.2 * s, 3.0 * s, 6.2 * s, post, -0.35, 0, 0),
      boxp(0.45 * s, 7 * s, 0.45 * s, 1.2 * s, 3.0 * s, 6.2 * s, post, -0.35, 0, 0)
    ];
    const m = trs(x, 0, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  return merge([...hut(-12, 2, 1.15, 0.2), ...hut(16, -5, 0.92, -0.25)]);
}
function bambooBridgeGeo() {
  // Arched bamboo footbridge with lashed corner posts and handrails
  const b1 = "#C8A654", b2 = "#A68438", rope = "#6A5030", o = [];
  for (let i = -5; i <= 5; i++) {
    const u = i / 5, y = 4.6 - u * u * 3.2;
    o.push(boxp(2.5, 0.7, 9.2, i * 2.9, y, 0, i % 2 ? b1 : b2, 0, 0, -u * 0.24));
  }
  for (const sx of [-15, -5, 5, 15]) {
    const u = sx / 15, y = 4.6 - u * u * 3.2;
    o.push(boxp(0.65, 6.4, 0.65, sx, y + 2.2, 4.4, b2), boxp(0.65, 6.4, 0.65, sx, y + 2.2, -4.4, b2));
  }
  o.push(boxp(31, 0.45, 0.45, 0, 7.6, 4.4, rope), boxp(31, 0.45, 0.45, 0, 7.6, -4.4, rope));
  return merge(o);
}
function cliffVillageChunk() {
  // Terraced coastal cliffside village with warm dusk stucco walls & terracotta roofs
  const rock = "#3A283E", rock2 = "#4B334D", roof = "#7E3A3C", roof2 = "#964844", wood = "#342028";
  const o = [
    boxp(66, 10, 26, 0, 5, -4, rock), boxp(46, 16, 20, -6, 8, -8, rock2), boxp(28, 22, 16, 10, 11, -10, rock)
  ];
  const house = (x, y, z, w, h, d, wall, rf, yaw) => {
    const g = [
      boxp(w, h, d, 0, h * 0.5, 0, wall),
      ...roofPair(w, d, h, rf, 1.0),
      boxp(2.2, 4.4, 0.35, 0, 2.2, d * 0.5 + 0.15, wood)
    ];
    const m = trs(x, y, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  o.push(...house(-22, 10, 2, 14, 10, 10, "#C98B6E", roof, 0.12));
  o.push(...house(-4, 16, -4, 16, 12, 11, "#D8A27E", roof2, -0.08));
  o.push(...house(14, 22, -8, 15, 13, 10, "#BA7E6A", roof, 0.15));
  o.push(...house(26, 10, 4, 13, 9, 10, "#CF9676", roof2, -0.18));
  return merge(o);
}
function sunsetLighthouseGeo() {
  const rock = "#3A283E", white = "#F0DFC8", band = "#B84C44", dark = "#2A1C2C", glow = "#FFE498";
  return merge([
    part(new T.CylinderGeometry(10, 14, 8, 8), trs(0, 4, 0), rock),
    part(new T.CylinderGeometry(4.2, 6.2, 34, 10), trs(0, 25, 0), white),
    part(new T.CylinderGeometry(5.5, 5.8, 6.5, 10), trs(0, 16, 0), band),
    part(new T.CylinderGeometry(4.7, 5.0, 6.5, 10), trs(0, 30, 0), band),
    part(new T.CylinderGeometry(5.4, 4.8, 2.2, 10), trs(0, 42.5, 0), dark),
    part(new T.CylinderGeometry(3.6, 3.6, 6.2, 8), trs(0, 46.5, 0), glow),
    part(new T.ConeGeometry(4.8, 5.5, 8), trs(0, 52.2, 0), band)
  ]);
}
function iceBlockChunk() {
  // Faceted glacial frost/ice crystal formations
  const c1 = "#B8E8FF", c2 = "#E4F6FF", c3 = "#8CCCE8";
  return merge([
    part(new T.ConeGeometry(5.5, 16, 5), trs(0, 8, 0, 0.08, 0.2, -0.06), c1),
    part(new T.ConeGeometry(4.2, 12, 5), trs(-6.2, 5.5, 2.2, -0.1, 0.7, 0.28), c2),
    part(new T.ConeGeometry(3.8, 10.5, 5), trs(5.8, 5.0, -1.8, 0.14, 1.3, -0.24), c3),
    part(new T.IcosahedronGeometry(1, 0), trs(0, 2.2, 2.5, 0, 0.5, 0, 7.5, 2.8, 5.2), c2)
  ]);
}
function reindeerHerdGeo() {
  const deer = (x, z, yaw, s) => {
    const body = "#7A5840", chest = "#D8CFC4", leg = "#4E3828", ant = "#C8B498";
    const g = [
      part(new T.IcosahedronGeometry(1, 1), trs(0, 6.8, 0, 0, 0, 0, 5.2, 2.5, 2.2), body),
      part(new T.IcosahedronGeometry(1, 0), trs(3.8, 7.8, 0, 0, 0, 0, 2.2, 2.0, 1.8), chest),
      part(new T.CylinderGeometry(0.9, 1.1, 4.4, 5), trs(5.2, 9.8, 0, 0, 0, -0.42), body),
      part(new T.IcosahedronGeometry(1, 0), trs(7.0, 11.4, 0, 0, 0, 0, 1.8, 1.2, 1.1), body),
      part(new T.ConeGeometry(0.38, 4.2, 4), trs(6.2, 13.8, 1.0, 0.35, 0, -0.25), ant),
      part(new T.ConeGeometry(0.38, 4.2, 4), trs(6.2, 13.8, -1.0, -0.35, 0, -0.25), ant),
      boxp(0.55, 5.4, 0.55, -3.2, 2.7, 1.0, leg), boxp(0.55, 5.4, 0.55, -3.2, 2.7, -1.0, leg),
      boxp(0.55, 5.4, 0.55, 3.0, 2.7, 1.0, leg), boxp(0.55, 5.4, 0.55, 3.0, 2.7, -1.0, leg)
    ];
    const m = trs(x, 0, z, 0, yaw, 0, s, s, s); for (const p of g) p.applyMatrix4(m); return g;
  };
  return merge([...deer(-10, 3, 0.35, 1.05), ...deer(6, -3, -0.45, 0.92), ...deer(16, 4, 2.6, 0.78)]);
}
function wizardTowerGeo() {
  const st = "#7A68B8", st2 = "#6452A4", roof = "#3E2678", trim = "#9AF6FF", win = "#FFF0A0";
  return merge([
    part(new T.CylinderGeometry(6.2, 8.2, 26, 8), trs(0, 13, 0), st),
    part(new T.CylinderGeometry(7.6, 6.6, 6.0, 8), trs(0, 28, 0), st2),
    part(new T.ConeGeometry(9.2, 18, 8), trs(0.9, 39.5, 0, 0, 0, -0.1), roof),
    part(new T.IcosahedronGeometry(1, 0), trs(2.2, 49.5, 0, 0, 0, 0, 2.4), trim),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = i / 8 * 6.28; return boxp(2.6, 1.1, 1.1, Math.cos(a) * 10.5, 34 + Math.sin(a) * 1.6, Math.sin(a) * 10.5, trim, 0, -a, 0.15); }),
    boxp(3.0, 5.2, 0.8, 0, 16, 7.3, win), boxp(2.4, 4.0, 0.8, -4.0, 27.5, 6.2, trim), boxp(2.4, 4.0, 0.8, 4.0, 27.5, 6.2, win)
  ]);
}
function floatingCrystalGeo() {
  return merge([
    part(new T.ConeGeometry(3.8, 12, 5), trs(0, 6, 0), "#8CF0FF"),
    part(new T.ConeGeometry(3.8, 8, 5), trs(0, -4, 0, Math.PI, 0, 0), "#B48CFF"),
    part(new T.ConeGeometry(2.0, 7, 4), trs(4.2, 2.5, 1.2, 0.2, 0, -0.35), "#FF8EE4"),
    part(new T.ConeGeometry(1.8, 6, 4), trs(-3.8, 1.8, -1.0, -0.2, 0, 0.35), "#D8FAFF")
  ]);
}
function wispGeo() {
  return merge([
    part(new T.IcosahedronGeometry(1, 1), trs(0, 0, 0, 0, 0, 0, 3.2, 3.2, 3.2), "#A8F6FF"),
    part(new T.ConeGeometry(2.2, 6.5, 5), trs(0, -4.2, 0, Math.PI, 0, 0), "#D69CFF")
  ]);
}
function winQuad() { return boxp(2.3, 2.3, 0.28, 0, 0, 0, "#FFE7A0"); }
function fishGeo() {
  return merge([
    part(new T.IcosahedronGeometry(1, 0), trs(0, 0, 0, 0, 0, 0, 3.2, 1.4, 1.6), "#6A9A8A"),
    part(new T.ConeGeometry(1.2, 2.4, 4), trs(-3.2, 0, 0, 0, 0, Math.PI / 2), "#5A8A7A")
  ]);
}

/* Winter */
function cabinChunk() {
  const wall = "#6A4A32", roof = "#E8EEF4", wood = "#4A3220", chim = "#6A6460";
  const cab = (x, z, s, yaw) => {
    const g = [
      boxp(16 * s, 10 * s, 12 * s, 0, 5 * s, 0, wall),
      boxp(18 * s, 0.8 * s, 8 * s, 0, 11.2 * s, 3.2 * s, roof, 0.7, 0, 0),
      boxp(18 * s, 0.8 * s, 8 * s, 0, 11.2 * s, -3.2 * s, roof, -0.7, 0, 0),
      boxp(1.6 * s, 3.6 * s, 1.6 * s, 4 * s, 14 * s, 2 * s, chim),
      boxp(2.4 * s, 5 * s, 0.3, 0, 2.6 * s, 6.1 * s, wood),
      boxp(2.8 * s, 2.8 * s, 0.35, -4.4 * s, 6.0 * s, 6.15 * s, "#FFD268"),
      boxp(2.8 * s, 2.8 * s, 0.35, 4.4 * s, 6.0 * s, 6.15 * s, "#FFD268")
    ];
    const m = trs(x, 0, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  const aframe = (x, z, yaw) => {
    const g = [
      boxp(14, 2, 16, 0, 1, 0, wall),
      boxp(18, 0.7, 12, 0, 9, 3.5, roof, 0.85, 0, 0),
      boxp(18, 0.7, 12, 0, 9, -3.5, roof, -0.85, 0, 0),
      boxp(1.4, 3, 1.4, 3, 14, 0, chim)
    ];
    const m = trs(x, 0, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  return merge([...cab(-22, 4, 1, 0.2), ...cab(18, -6, 0.9, -0.15), ...aframe(40, 10, 0.3)]);
}
function frozenLakeGeo() {
  const ice = "#B8D8EC", crack = "#6A92A8", bank = "#A8B8C0";
  const o = [part(new T.CylinderGeometry(90, 100, 1.2, 12), trs(0, 0.4, 0), ice)];
  for (let i = 0; i < 5; i++) o.push(boxp(30 + i * 8, 0.2, 0.7, (i - 2) * 12, 0.9, (i % 2) * 10 - 8, crack, 0, i * 0.5, 0));
  // shoreline stones
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * 6.28;
    o.push(part(new T.IcosahedronGeometry(1, 0), trs(Math.cos(a) * 96, 1.2, Math.sin(a) * 70, 0, 0, 0, 5, 2.2, 4), i % 2 ? bank : "#B8C8C0"));
  }
  return merge(o);
}
function farPeakGeo() {
  return merge([
    part(new T.ConeGeometry(1, 2.2, 6), trs(0, 1.1, 0), "#8AA0B8"),
    part(new T.ConeGeometry(0.45, 0.7, 6), trs(0, 2.15, 0), "#F2F6FA"),
    part(new T.ConeGeometry(0.7, 1.4, 6), trs(0.7, 0.7, -0.2), "#7A90A8"),
    part(new T.ConeGeometry(0.28, 0.45, 6), trs(0.7, 1.4, -0.2), "#EEF3F8")
  ]);
}

/* Tropik */
function lighthouseGeo() {
  const stone = "#E4D4B8", cap = "#4A4A52", band = "#8A7A62", lantern = "#D8C8A0";
  return merge([
    boxp(18, 6, 18, 0, 3, 0, stone),
    part(new T.CylinderGeometry(5.5, 7.5, 36, 8), trs(0, 24, 0), stone),
    part(new T.CylinderGeometry(6.2, 6.2, 2.2, 8), trs(0, 42, 0), band),
    part(new T.CylinderGeometry(4.2, 4.2, 6, 8), trs(0, 46, 0), lantern),
    part(new T.ConeGeometry(6, 7, 8), trs(0, 52.5, 0), cap),
    boxp(2.4, 6, 0.4, 0, 3, 9.1, "#6A4A30")
  ]);
}
function harborChunk() {
  const wood = "#7A5A3A", hull = "#5A4A3A", sail = "#E4DCC8";
  const pier = [
    boxp(60, 1.2, 10, 0, 0.8, 0, wood),
    ...[-24, -8, 8, 24].map(x => boxp(1.2, 6, 1.2, x, -2, 4, wood)),
    ...[-24, -8, 8, 24].map(x => boxp(1.2, 6, 1.2, x, -2, -4, wood))
  ];
  const boat = (x, z, yaw) => {
    const g = [
      part(new T.BoxGeometry(16, 3, 6), trs(0, 2, 0), hull),
      part(new T.ConeGeometry(3.2, 8, 4), trs(6, 2, 0, 0, 0, Math.PI / 2), hull),
      boxp(0.4, 14, 0.4, -2, 9, 0, wood),
      boxp(8, 10, 0.25, 1, 10, 0, sail, 0, 0, 0.15)
    ];
    const m = trs(x, 1.5, z, 0, yaw, 0); for (const p of g) p.applyMatrix4(m); return g;
  };
  return merge([...pier, ...boat(10, 14, 0.4), ...boat(-16, 18, -0.2)]);
}
function isleGeo() {
  return merge([
    part(new T.IcosahedronGeometry(1, 0), trs(0, 2, 0, 0, 0, 0, 28, 6, 18), "#E4D4A0"),
    part(new T.IcosahedronGeometry(1, 0), trs(8, 4, -2, 0.2, 0.4, 0, 12, 5, 8), "#C8B47A"),
    part(new T.ConeGeometry(3, 10, 5), trs(-6, 10, 2), "#2A6A38"),
    part(new T.ConeGeometry(2.2, 7, 5), trs(4, 8, -4), "#347A44")
  ]);
}

/* Sunset — PRES (t277u): harbour/industrial town skyline instead of the farm village + mills.
   Warehouses with sawtooth roofs, a gasholder, a water tower and thin chimneys; no gate-like silhouettes (chimneys
   are a fraction of a gate's width, and nothing stands in the flight band). Local coords; windows/neon/smoke are
   separate instanced layers (offsets below). */
const IND_WINS = [[-40, 10, 13.2], [-28, 10, 13.2], [-16, 10, 13.2], [22, 16, 11.2], [34, 16, 11.2], [46, 16, 11.2], [22, 8, 11.2], [46, 8, 11.2], [-6, 26, 9.2], [-6, 18, 9.2]];
const IND_NEON = [[-28, 17.5, 13.4, 0], [34, 23.5, 11.4, 1]];
const IND_STACKS = [[8, 62], [62, 52]];
function industryChunk() {
  const wall = "#5A3E4A", wall2 = "#4A3444", roof = "#2E1E2C", steel = "#3A3446", rustc = "#6A3A34", band = "#C8BEB4";
  const g = [];
  // long warehouse, sawtooth roof
  g.push(boxp(44, 16, 24, -28, 8, 0, wall));
  for (let i = 0; i < 4; i++) g.push(part(new T.CylinderGeometry(1, 1, 1, 3), trs(-44 + 5.5 + i * 11, 16 + 2.4, 0, -Math.PI / 2, 0, 0, 6.2, 24.2, 4.8), roof));
  // taller hall
  g.push(boxp(36, 22, 20, 34, 11, -2, wall2), boxp(37, 1.4, 21, 34, 22.4, -2, roof));
  // office block
  g.push(boxp(14, 30, 16, -6, 15, -4, "#4E3A48"), boxp(15, 1.2, 17, -6, 30.4, -4, roof));
  // gasholder + water tower
  g.push(part(new T.CylinderGeometry(13, 13, 18, 12), trs(-70, 9, -14), steel), part(new T.CylinderGeometry(13.4, 13.4, 1.2, 12), trs(-70, 18.4, -14), roof));
  g.push(boxp(0.8, 22, 0.8, 74, 11, 8, steel), boxp(0.8, 22, 0.8, 82, 11, 8, steel), boxp(0.8, 22, 0.8, 74, 11, 16, steel), boxp(0.8, 22, 0.8, 82, 11, 16, steel));
  g.push(part(new T.CylinderGeometry(6.5, 6.5, 8, 10), trs(78, 26, 12), steel), part(new T.ConeGeometry(7, 4, 10), trs(78, 32, 12), roof));
  // thin chimneys (r ≈ 2: ~1/20 of a gate's width at this depth) with light bands
  for (const [x, h] of IND_STACKS) {
    g.push(part(new T.CylinderGeometry(1.8, 2.3, h, 8), trs(x, h / 2, -10), rustc));
    g.push(part(new T.CylinderGeometry(2.0, 2.0, 2, 8), trs(x, h * 0.78, -10), band), part(new T.CylinderGeometry(2.0, 2.0, 2, 8), trs(x, h * 0.9, -10), band));
  }
  return merge(g);
}
function neonQuad() { return boxp(9, 3, 0.4, 0, 0, 0, "#FFFFFF"); }
function harborWaterTex() {
  return canvasTex(64, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#3A2A52"); g.addColorStop(0.5, "#4A3058"); g.addColorStop(1, "#3A2A52");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = lcg(31);
    for (let i = 0; i < 70; i++) {
      x.fillStyle = r() > 0.55 ? "rgba(255,170,110,0.55)" : (r() > 0.5 ? "rgba(255,120,150,0.35)" : "rgba(200,160,255,0.3)");
      x.fillRect(Math.floor(r() * w), Math.floor(r() * h), 6 + Math.floor(r() * 22), 1 + Math.floor(r() * 2));
    }
  });
}
function silBirdGeo() {
  return merge([
    part(new T.IcosahedronGeometry(1, 0), trs(0, 0, 0, 0, 0, 0, 2.4, 1.1, 1.2), "#1A1218"),
    part(new T.ConeGeometry(0.8, 3.2, 4), trs(2.2, 0.1, 0, 0, 0, Math.PI / 2), "#1A1218"),
    boxp(5.5, 0.25, 2.2, 0, 0.2, 0, "#1A1218", 0.15, 0, 0)
  ]);
}

/* Magi */
function floatIsleGeo() {
  return merge([
    part(new T.ConeGeometry(1, 1.6, 6), trs(0, -0.7, 0, Math.PI, 0, 0, 22, 28, 18), "#3A2C72"),
    part(new T.CylinderGeometry(18, 18, 5, 7), trs(0, 2.5, 0, 0, 0, 0, 1, 1, 0.8), "#5A4AB0"),
    part(new T.IcosahedronGeometry(1, 0), trs(6, 8, 0, 0, 0, 0, 6, 4, 5), "#4A3A88")
  ]);
}
function castleGeo() {
  const stone = "#6A5A9A", roof = "#3A2A68", light = "#C8B8FF";
  return merge([
    boxp(36, 22, 28, 0, 11, 0, stone),
    boxp(12, 36, 12, -16, 18, 8, stone), boxp(12, 32, 12, 16, 16, -6, stone),
    part(new T.ConeGeometry(8, 12, 6), trs(-16, 42, 8), roof),
    part(new T.ConeGeometry(8, 10, 6), trs(16, 38, -6), roof),
    boxp(8, 10, 0.5, 0, 5, 14.2, "#4A3A70")
  ]);
}
function crystalSpireGeo() {
  return merge([
    part(new T.ConeGeometry(3.2, 22, 5), trs(0, 11, 0), "#7FE8FF"),
    part(new T.ConeGeometry(2, 14, 5), trs(3.2, 8, 1, 0, 0, 0.35), "#B79BFF"),
    part(new T.ConeGeometry(1.6, 10, 5), trs(-2.4, 6, -1, 0, 0, -0.3), "#9AF0FF")
  ]);
}
function glowFloraGeo() {
  return merge([
    part(new T.CylinderGeometry(0.5, 0.7, 5, 5), trs(0, 2.5, 0), "#5A4A90"),
    part(new T.IcosahedronGeometry(1, 0), trs(0, 6, 0, 0, 0, 0, 2.4, 1.6, 2.4), "#FF8AD4"),
    part(new T.ConeGeometry(1.2, 4, 4), trs(2.4, 3, 0, 0, 0, 0.4), "#9DF2FF")
  ]);
}

function waterTex() {
  return canvasTex(64, 256, (x, w, h) => {
    // centre flow + darker bank edges so the stream reads clearly
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#628A6C"); g.addColorStop(0.14, "#5A939E");
    g.addColorStop(0.5, "#8BC2CC"); g.addColorStop(0.86, "#5A939E"); g.addColorStop(1, "#628A6C");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = lcg(9);
    for (let i = 0; i < 90; i++) {
      x.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.9)" : "rgba(70,140,180,0.75)";
      x.fillRect(8 + Math.floor(r() * (w - 16)), Math.floor(r() * h), 2 + Math.floor(r() * 4), 14 + Math.floor(r() * 48));
    }
    // PRES 7: broken foam along both banks (shoreline) and a few riffles in the current
    for (let i = 0; i < 60; i++) { const side = r() < 0.5, px = side ? 5 + r() * 6 : w - 11 + r() * 6; x.fillStyle = "rgba(255,255,255," + (0.45 + r() * 0.45) + ")"; x.fillRect(px, r() * h, 2 + r() * 3, 6 + r() * 18); }
    for (let i = 0; i < 14; i++) { x.fillStyle = "rgba(235,250,255,0.7)"; x.fillRect(16 + r() * (w - 40), r() * h, 8 + r() * 10, 1); }
  });
}
/* PRES 7 (t282u): water. seaTex = depth colour across the water body (light sky-reflecting horizon → deep middle →
   shallow turquoise toward the shore) with soft ripple bands; glintTex = sparse sun glints on transparent (additive overlay,
   scrolled against the base for shimmer); foamTex = broken shoreline foam that tiles along x. */
function seaTex(stops, seed) {
  return canvasTex(128, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = lcg(seed || 3);
    for (let i = 0; i < 140; i++) { const y = r() * h, k = y / h; x.fillStyle = r() > 0.4 ? "rgba(255,255,255," + (0.1 + 0.22 * k) + ")" : "rgba(10,40,70," + (0.08 + 0.1 * k) + ")"; x.fillRect(r() * w, y, (8 + r() * 30) * (0.4 + k), 1 + Math.floor(k * 2)); }
  });
}
function glintTex(seed) {
  return canvasTex(128, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h); const r = lcg(seed || 5);
    for (let i = 0; i < 46; i++) { const px = r() * w, py = r() * h, L = 3 + r() * 10, a = 0.45 + r() * 0.55; x.fillStyle = "rgba(255,255,255," + a + ")"; x.fillRect(px, py, L, 1); if (r() < 0.25) x.fillRect(px + L * 0.4, py - 1, L * 0.25, 3); }
  });
}
function foamTex() {
  return canvasTex(256, 32, (x, w, h) => {
    x.clearRect(0, 0, w, h); const r = lcg(17);
    for (let i = 0; i < 90; i++) { const px = r() * w, py = 8 + r() * 16, rw = 6 + r() * 26; x.fillStyle = "rgba(255,255,255," + (0.5 + r() * 0.5) + ")"; x.beginPath(); x.ellipse(px, py, rw, 1.5 + r() * 2.5, 0, 0, 6.29); x.fill(); }
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.6, "rgba(255,255,255,0.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
}
function waterFx(G, mesh, glintCol, rep, op) { // glint overlay sharing the water mesh's geometry
  const tx = glintTex(7); tx.wrapS = tx.wrapT = 1000; tx.repeat.set(rep[0], rep[1]);
  const m = new T.Mesh(mesh.geometry, new T.MeshBasicMaterial({ map: tx, color: glintCol, transparent: true, opacity: op, depthWrite: false, blending: T.AdditiveBlending, fog: true }));
  m.rotation.copy(mesh.rotation); m.renderOrder = 1; G.add(m); return m;
}
function smokeTex() {
  return canvasTex(64, 64, (x) => {
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "rgba(230,230,230,0.7)"); g.addColorStop(0.55, "rgba(210,210,210,0.22)"); g.addColorStop(1, "rgba(210,210,210,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  });
}
function skyTex(stops) {
  return canvasTex(2, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    for (let i = 0; i < stops.length; i++) g.addColorStop(i / (stops.length - 1), stops[i]);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
}
/* PRES (t277u): soft curtain aurora. Fine vertical rays with blurred edges, a bright lower hem that fades upward
   and a violet fringe on top; tiles horizontally (no visible seam, no hard trapezoids). */
function auroraTex() {
  return canvasTex(512, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const r = lcg(19);
    try { x.filter = "blur(3px)"; } catch (e) {}
    for (let i = 0; i < 150; i++) {
      const gx = r() * w, gw = 3 + r() * 14, a = 0.05 + r() * 0.11, hem = 0.74 + r() * 0.14, violet = r() < 0.22;
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(150,110,255,0)");
      g.addColorStop(Math.max(0.05, hem - 0.5), violet ? "rgba(170,120,255," + (a * 0.55).toFixed(3) + ")" : "rgba(120,200,255," + (a * 0.25).toFixed(3) + ")");
      g.addColorStop(hem - 0.06, "rgba(100,255,190," + a.toFixed(3) + ")");
      g.addColorStop(hem, "rgba(190,255,215," + (a * 1.35).toFixed(3) + ")");
      g.addColorStop(Math.min(1, hem + 0.1), "rgba(100,255,180,0)");
      g.addColorStop(1, "rgba(100,255,180,0)");
      x.fillStyle = g;
      for (const ox of [0, -w, w]) { const L = gx - gw / 2 + ox; if (L < w && L + gw > 0) x.fillRect(L, 0, gw, h); }
    }
    try { x.filter = "none"; } catch (e) {}
  });
}
/* curtain ribbon: N columns × 3 rows; the folds are animated per frame (updateAurora) */
function auroraGeo(N) {
  const pos = new Float32Array((N + 1) * 3 * 3), uv = new Float32Array((N + 1) * 3 * 2), idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j < 3; j++) { const k = i * 3 + j; uv[k * 2] = i / N * 3; uv[k * 2 + 1] = j / 2; }
  for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("uv", new T.BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
function updateAurora(mesh, camx, camy, t, rm, layer) {
  const P = mesh.geometry.getAttribute("position"), N = mesh.userData.N, W = 13000, z0 = layer ? -6600 : -5400;
  const tt = rm ? 0 : t, ph = layer ? 2.1 : 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N, x = camx + (u - 0.5) * W;
    const fold = Math.sin(u * 13 + tt * 0.21 + ph) * 330 + Math.sin(u * 5.3 - tt * 0.13 + ph) * 520;
    const hem = Math.sin(u * 9.1 + tt * 0.27 + ph) * 110 + Math.sin(u * 3.7 - tt * 0.18) * 70;
    const drape = Math.sin(u * 6.4 + tt * 0.16 + ph) * 160;
    const y0 = camy + (layer ? 620 : 420) + hem, H = layer ? 1700 : 2100;
    P.setXYZ(i * 3, x, y0, z0 + fold);
    P.setXYZ(i * 3 + 1, x + drape * 0.5, y0 + H * 0.45, z0 + fold * 0.8);
    P.setXYZ(i * 3 + 2, x + drape, y0 + H, z0 + fold * 0.55);
  }
  P.needsUpdate = true;
}
function streamRibbon(len, width, amp, seed) {
  const rnd = lcg(seed), N = 32, pos = [], nor = [], uv = [], col = [], pts = [];
  const C = new T.Color("#7EC8E0");
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    // starts near (z≈0) and winds clearly across +x while receding
    pts.push([amp * Math.sin(t * Math.PI * 1.7 + 0.2) + (rnd() - 0.5) * 8, 0.6, -t * len]);
  }
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1;
    const nx = -dz / L * width * 0.5, nz = dx / L * width * 0.5;
    const q = [[a[0] - nx, a[1], a[2] - nz], [a[0] + nx, a[1], a[2] + nz], [b[0] - nx, b[1], b[2] - nz], [b[0] + nx, b[1], b[2] + nz]];
    const u0 = i / N * 5, u1 = (i + 1) / N * 5;
    const tri = (p0, p1, p2, ua, va, ub, vb, uc, vc) => {
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      let nx_ = ay * bz - az * by, ny = az * bx - ax * bz, nz_ = ax * by - ay * bx;
      const nl = Math.hypot(nx_, ny, nz_) || 1; nx_ /= nl; ny /= nl; nz_ /= nl;
      for (const [p, u, v] of [[p0, ua, va], [p1, ub, vb], [p2, uc, vc]]) {
        pos.push(p[0], p[1], p[2]); nor.push(nx_, ny, nz_); uv.push(u, v); col.push(C.r, C.g, C.b);
      }
    };
    tri(q[0], q[1], q[2], 0, u0, 1, u0, 0, u1);
    tri(q[1], q[3], q[2], 1, u0, 1, u1, 0, u1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.userData.pts = pts; return g;
}

/* ---------- runtime ---------- */
const ENV = { shared: false, groups: {}, built: {}, stamp: {}, err: null, skyCache: {}, flash: 0, nextFlash: 0, mats: {}, fx: null };
const HAZE = new T.Color("#CFE6F5");
/* PRES P1-4: dominant tones of the new backdrops (harbour town, aurora curtain). Read by the contrast audit
   (stor-omgang-pres-evidence/contrast/audit.mjs) and mirrored in PIPE_SKINS.BG_BACKDROP for tests/obst-contrast.mjs. */
const BACKDROP_TONES = { sunset: ["#3A2A52", "#4A3058", "#5A3E4A", "#4E3646", "#6A4A5A", "#4A3A48", "#4A5A78", "#FF6FA8", "#6FE8E0", "#FFD27A"], winter: ["#64FFBE", "#AA80FF"] };
const EVO_TINT = { meadow: "#FFD9A0", tropic: "#FFC08A", sunset: "#FF8A6A", winter: "#C8C8FF", magic: "#D0A0FF" };
const NEXT_WORLD = { meadow: "tropic", tropic: "sunset", sunset: "winter", winter: "magic", magic: "meadow" };
const WORLD_TOD_SKY = { magic: { dawn: [["#121A44", "#244278", "#4886A4", "#9AD8D6"], "#3A688C"], dusk: [["#0D1438", "#1E3468", "#386894", "#7BB8C8"], "#2E527C"] } };
const FOG_DEF = { meadow: [1400, 9500], tropic: [1500, 11800], winter: [1500, 11600], sunset: [1900, 13200], magic: [1500, 11000] };
const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler(), _c = new T.Color(), _v = new T.Vector3(), _fog = new T.Color();

function hazeCol(d, amt, fogCol) {
  const t = sstep((d - 1000) / 2400);
  const a = Math.min(0.82, t * (amt == null ? 0.75 : amt));
  return _c.set("#ffffff").lerp(fogCol || HAZE, a).multiplyScalar(1 - 0.22 * t);
}

function mats() {
  if (ENV.mats.vc) return ENV.mats;
  ENV.mats.vc = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  ENV.mats.win = new T.MeshBasicMaterial({ color: "#FFE7A0", transparent: true, opacity: 0.2, depthWrite: false, fog: true });
  ENV.mats.smoke = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.5, fog: true });
  ENV.mats.rain = new T.MeshBasicMaterial({ color: "#CFE3F5", transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  ENV.mats.flash = new T.MeshBasicMaterial({ color: "#DDEEFF", transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide });
  ENV.mats.aurora = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide });
  ENV.mats.glow = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, fog: true });
  ENV.mats.sea = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.92 });
  ENV.mats.cloud = new T.MeshLambertMaterial({ color: "#E8E4F6", transparent: true, opacity: 0.55, depthWrite: false, fog: true });
  return ENV.mats;
}

function ensureShared(R) {
  if (ENV.shared) return;
  const M = mats();
  const G = new T.Group(); G.name = "envRich:fx"; R.bg.add(G); ENV.fx = G;
  ENV.smokTex = smokeTex(); M.smoke.map = ENV.smokTex;
  ENV.wtex = waterTex(); ENV.wtex.wrapS = ENV.wtex.wrapT = 1000;
  ENV.atex = auroraTex(); ENV.atex.wrapS = 1000; M.aurora.map = ENV.atex;
  ENV.rain = inst(new T.BoxGeometry(1, 1, 1), M.rain, 120, G);
  ENV.rainItems = [];
  const rr = lcg(hash("env:rainitems"));
  for (let i = 0; i < 120; i++) ENV.rainItems.push({ u: rr() * 2 - 1, v: rr() * 2 - 1, d: 280 + rr() * 900, s: rr(), ph: rr() * 6 });
  ENV.flashMesh = new T.Mesh(new T.PlaneGeometry(18000, 9000), M.flash); G.add(ENV.flashMesh);
  ENV.aurora = new T.Group(); ENV.aurora.visible = false; G.add(ENV.aurora);
  ENV.auroraLayers = [0, 1].map(k => { const m = new T.Mesh(auroraGeo(72), k ? M.aurora.clone() : M.aurora); m.userData.N = 72; m.frustumCulled = false; ENV.aurora.add(m); return m; });
  ENV.auroraLayers[1].material.map = ENV.atex.clone(); ENV.auroraLayers[1].material.map.needsUpdate = true;
  ENV.shared = true;
}

function guardAdd(mesh) {
  const ST = window.R3D_STUDIO, GV = ST && ST.GV;
  if (GV && GV.guardMeshes && mesh && mesh.isInstancedMesh && GV.guardMeshes.indexOf(mesh) < 0) GV.guardMeshes.push(mesh);
}

function showOnly(key) {
  for (const k in ENV.groups) if (ENV.groups[k]) ENV.groups[k].visible = k === key;
}

/* ----- Sommaräng ----- */
function buildMeadow(R) {
  if (ENV.built.meadow) return;
  ensureShared(R);
  const ST = window.R3D_STUDIO, GV = ST && ST.GV, M = mats();
  const parent = (GV && GV.group) || R.bg;
  const G = new T.Group(); G.name = "envRich:meadow"; parent.add(G); ENV.groups.meadow = G;
  const W = ENV.meadow = {};
  W.farmA = { m: inst(farmChunkA(), M.vc, 6, G), items: [] };
  W.farmB = { m: inst(farmChunkB(), M.vc, 5, G), items: [] };
  W.village = { m: inst(villageChunk(), M.vc, 4, G), items: [] };
  W.pasture = { m: inst(pastureChunk(), M.vc, 4, G), items: [] };
  W.church = new T.Mesh(churchGeo(), M.vc); G.add(W.church);
  W.mill = new T.Group(); G.add(W.mill);
  W.mill.add(new T.Mesh(millBodyGeo(), M.vc));
  W.blades = new T.Mesh(bladeGeo(true), M.vc); W.blades.position.set(0, 20, 7.6); W.mill.add(W.blades);
  const sgrp = new T.Group(); G.add(sgrp); W.streamG = sgrp;
  const sgeo = streamRibbon(1600, 110, 200, 17);
  W.stream = new T.Mesh(sgeo, new T.MeshBasicMaterial({ map: ENV.wtex, color: "#6EC4E4", transparent: true, opacity: 1, depthWrite: false }));
  sgrp.add(W.stream); W.streamPts = sgeo.userData.pts;
  W.streamGlint = waterFx(sgrp, W.stream, "#FFF6D8", [1, 6], 0.55); W.streamGlint.position.y = 0.3;
  W.bridge = new T.Mesh(bridgeGeo(), M.vc); sgrp.add(W.bridge);
  W.windows = inst(winQuad(), M.win.clone(), 48, G); ENV.winMats = ENV.winMats || []; ENV.winMats.push(W.windows.material);
  W.smoke = inst(new T.PlaneGeometry(1, 1), M.smoke, 16, G); W.smokeItems = [];
  W.fish = inst(fishGeo(), M.vc, 4, G); W.fishItems = [];
  W.winItems = [];
  for (const m of [W.fish, W.smoke]) guardAdd(m);
  ENV.built.meadow = true;
}

function restampMeadow(level, seed) {
  const W = ENV.meadow; if (!W) return;
  const h = hash("env:meadow:" + level + ":" + ((seed || 0) >>> 0));
  if (ENV.stamp.meadow === h) return; ENV.stamp.meadow = h;
  const rnd = lcg(h);
  const open = 60 + rnd() * 60;
  // Midground cottages, red barns, pastures with livestock, stone bridge, and spinning windmill — cleanly spaced behind the play corridor
  W.farmA.items = [
    { bx: open + 150, d: 820 + rnd() * 40, s: 4.15 + rnd() * 0.2, r: (rnd() - 0.5) * 0.25, ph: rnd() * 6, c: rnd() },
    { bx: open + 820, d: 1440 + rnd() * 90, s: 2.55 + rnd() * 0.25, r: (rnd() - 0.5) * 0.35, ph: rnd() * 6, c: rnd() },
    { bx: open - 540, d: 1520 + rnd() * 80, s: 2.6 + rnd() * 0.2, r: (rnd() - 0.5) * 0.35, ph: rnd() * 6, c: rnd() }
  ];
  W.farmB.items = [
    { bx: open + 300, d: 860 + rnd() * 30, s: 4.6 + rnd() * 0.2, r: 0.05, ph: rnd() * 6, c: rnd(), y: 90 },
    { bx: open + 1240, d: 1580 + rnd() * 80, s: 2.5 + rnd() * 0.2, r: (rnd() - 0.5) * 0.35, ph: rnd() * 6, c: rnd() }
  ];
  W.pasture.items = [
    { bx: open - 105, d: 700 + rnd() * 25, s: 3.9, r: 0.08, ph: rnd() * 6, c: 0.2 },
    { bx: open + 520, d: 1020 + rnd() * 50, s: 2.55, r: -0.1, ph: rnd() * 6, c: 0.4 },
    { bx: open - 720, d: 1040 + rnd() * 50, s: 2.45, r: 0.12, ph: rnd() * 6, c: 0.6 }
  ];
  const millBx = open + 170 + (rnd() - 0.5) * 20;
  const vx = open + 520, vd = 1540 + rnd() * 60;
  W.village.items = [
    { bx: vx, d: vd, s: 2.95 + rnd() * 0.15, r: (rnd() - 0.5) * 0.2, ph: rnd() * 6, c: rnd(), village: 1 },
    { bx: vx + 340, d: vd + 60, s: 2.8 + rnd() * 0.15, r: (rnd() - 0.5) * 0.25, ph: rnd() * 6, c: rnd(), village: 1 }
  ];
  W.church.userData = { P: 4000, bx: vx - 120, d: 1740 + rnd() * 60 };
  W.church.scale.setScalar(3.4);
  W.mill.userData = { P: 3600, bx: open - 150, d: 820 + rnd() * 20 };
  W.mill.scale.setScalar(6.2);
  W.mill.rotation.y = 0;
  W.streamG.userData = { P: 4000, bx: open + 80 };
  W.streamG.rotation.y = (rnd() - 0.5) * 0.05;
  W.bridge.position.set(16, 70, -500);
  W.bridge.scale.setScalar(5.2);
  W.bridge.rotation.y = 0.14;
  // windows + chimneys from chunk local offsets (approx)
  W.winItems = [];
  const addWins = (items, locals, span) => {
    for (const it of items) for (const w of locals) W.winItems.push({ host: it, lx: w[0], ly: w[1], lz: w[2], span });
  };
  addWins(W.farmA.items, [[-4, 6.3, 6], [4, 6.3, 6]], 3600);
  addWins(W.farmB.items, [[-14, 7, 7], [-2, 7, 7], [10, 6, 5]], 3600);
  addWins(W.village.items, [[-34, 6.3, 14], [-4, 6.3, 6], [28, 6.3, 18], [8, 6.3, -10]], 4200);
  W.winItems.push({ host: { bx: W.church.userData.bx, d: W.church.userData.d, s: 3.25, r: 0, P: 4000 }, lx: -5, ly: 8, lz: 8.1, span: 4000 });
  W.winItems.push({ host: { bx: W.church.userData.bx, d: W.church.userData.d, s: 3.25, r: 0, P: 4000 }, lx: 5, ly: 8, lz: 8.1, span: 4000 });
  W.winItems.push({ host: { bx: W.mill.userData.bx, d: W.mill.userData.d, s: 2.4, r: 0, P: 3600 }, lx: -3.6, ly: 10, lz: 7.1, span: 3600 });
  W.smokeItems = [];
  W.farmA.items.concat(W.farmB.items).forEach(it => {
    for (let k = 0; k < 2; k++) W.smokeItems.push({ host: it, k, ph: rnd() * 6, span: 3600, hy: 16 });
  });
  W.fishItems = [0, 1, 2, 3].map(() => ({ u: 0.18 + rnd() * 0.6, ph: rnd() * 6.28, v: 1.2 + rnd() * 0.8 }));
}

// Height of the rolling background hills (studio gfx3Hills, half-ellipsoid domes) at world (x, z); floorY if none.
const _hm = new T.Matrix4(), _hp = new T.Vector3(), _hq = new T.Quaternion(), _hs = new T.Vector3();
function liftOntoHills(g, floorY) {
  let best = floorY, root = g;
  while (root.parent) root = root.parent;
  const x = g.position.x, z = g.position.z;
  root.traverse(h => {
    if (h.name !== "gfx3Hills" || !h.isInstancedMesh || !h.visible) return;
    for (let i = 0; i < h.count; i++) {
      h.getMatrixAt(i, _hm); _hm.decompose(_hp, _hq, _hs);
      const dx = x - _hp.x, dz = z - _hp.z;
      const ang = 2 * Math.atan2(_hq.y, _hq.w), c = Math.cos(ang), s = Math.sin(ang);
      const lx = (dx * c + dz * s) / (Math.abs(_hs.x) || 1), lz = (-dx * s + dz * c) / (Math.abs(_hs.z) || 1);
      const k2 = lx * lx + lz * lz;
      if (k2 >= 1) continue;
      // 1.04: the dome is lumpy (+/-10 %); +3 keeps the base just above the surface
      const y = _hp.y + Math.abs(_hs.y) * Math.sqrt(1 - k2) * 1.04 + 3;
      if (y > best) best = y;
    }
  });
  const lift = Math.max(0, best - floorY);
  g.position.y = floorY + lift;
  return lift;
}

function placeInst(slot, gy, camx, span, lo, fogCol) {
  const m = slot.m, items = slot.items || [];
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (lo && it.c > 0.55 && !it.village) continue;
    if (lo && it.village && (i % 2)) continue;
    const x = wrapX(it.bx, camx, span || 3600);
    _p.set(x, -gy + (it.y || 0), -it.d);
    _e.set(0, it.r || 0, 0); _q.setFromEuler(_e);
    const s = it.s || 1; _s.set(s, s, s);
    _m.compose(_p, _q, _s); m.setMatrixAt(n, _m);
    if (m.instanceColor) m.setColorAt(n, hazeCol(it.d, it.village ? 0.85 : 0.7, fogCol));
    n++;
  }
  m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return n;
}

function placeWindows(items, mesh, gy, camx, lo) {
  let n = 0;
  for (const w of items) {
    const it = w.host;
    if (lo && it.c != null && it.c > 0.55 && !it.village) continue;
    const x = wrapX(it.bx, camx, w.span || 3600);
    const s = it.s || 1, r = it.r || 0, c = Math.cos(r), si = Math.sin(r);
    const lx = w.lx * s, lz = w.lz * s;
    _p.set(x + lx * c - lz * si, -gy + w.ly * s, -it.d + lx * si + lz * c);
    _e.set(0, r, 0); _q.setFromEuler(_e); _s.set(s, s, s);
    _m.compose(_p, _q, _s); mesh.setMatrixAt(n++, _m);
  }
  mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
}

function updateMeadow(R, S, o) {
  const W = ENV.meadow; if (!W) return;
  const camx = R.bgCam.position.x, gy = S.H - S.groundH, t = o.rm ? 0 : (S.time || 0), lo = R.quality === "low";
  const fogCol = R.bg.fog && R.bg.fog.color;
  placeInst(W.farmA, gy, camx, 3600, lo, fogCol);
  placeInst(W.farmB, gy, camx, 3600, lo, fogCol);
  placeInst(W.village, gy, camx, 4200, lo, fogCol);
  placeInst(W.pasture, gy, camx, 3600, lo, fogCol);
  const placeG = (g) => {
    const x = wrapX(g.userData.bx, camx, g.userData.P || 4000);
    g.position.set(x, -gy, -g.userData.d); g.visible = true;
  };
  placeG(W.church); placeG(W.mill);
  // Vindkvarn (Martin t730u): the mill base stood on the flat floor plane (y = -gy) while the gfx2 rolling hills
  // (gfx3Hills) rise above that plane, so the tower and the lower sails sank into the hill. Stand it on the hill surface.
  // Visual placement only.
  W.millLift = liftOntoHills(W.mill, -gy);
  W.streamG.position.set(wrapX(W.streamG.userData.bx, camx, W.streamG.userData.P), -gy + 3.6, -70);
  if (ENV.wtex) ENV.wtex.offset.y = o.rm ? 0 : (t * 0.14) % 1;
  if (W.streamGlint) { const gt = W.streamGlint.material.map; gt.offset.set(o.rm ? 0 : (t * 0.03) % 1, o.rm ? 0 : (t * 0.09) % 1); W.streamGlint.material.opacity = o.rm ? 0.4 : 0.42 + 0.16 * Math.sin(t * 2.3); W.streamGlint.visible = !lo; }
  W.blades.rotation.z = o.rm ? 0.4 : t * (0.75 + 1.05 * (ENV.streak || 0));
  placeWindows(W.winItems, W.windows, gy, camx, lo);

  const sm = W.smoke;
  if (lo || o.rm) { sm.count = 0; sm.visible = false; }
  else {
    let n = 0; _q.identity();
    for (const it of W.smokeItems) {
      const life = (t * 0.22 + it.ph) % 1, host = it.host;
      const x = wrapX(host.bx, camx, it.span || 3600);
      const rise = life * 22, s = (5 + it.k * 2.5) * (0.5 + life);
      _p.set(x + 4 * (host.s || 1), -gy + (it.hy || 16) * (host.s || 1) + rise, -host.d + 3);
      _s.set(s, s * 1.2, 1); _m.compose(_p, _q, _s); sm.setMatrixAt(n++, _m);
    }
    sm.count = n; sm.visible = n > 0; sm.instanceMatrix.needsUpdate = true;
  }
  const fm = W.fish, pts = W.streamPts;
  if (lo || !pts || !pts.length) { fm.count = 0; fm.visible = false; }
  else {
    const sx = W.streamG.position.x, sy = W.streamG.position.y, sz = W.streamG.position.z, yaw = W.streamG.rotation.y, cy = Math.cos(yaw), syy = Math.sin(yaw);
    let n = 0;
    for (const f of W.fishItems) {
      const u = f.u, idx = Math.min(pts.length - 2, Math.floor(u * (pts.length - 1))), tt = u * (pts.length - 1) - idx;
      const a = pts[idx], b = pts[idx + 1];
      const lx = a[0] + (b[0] - a[0]) * tt, lz = a[2] + (b[2] - a[2]) * tt;
      const jump = o.rm ? 0 : Math.max(0, Math.sin(t * f.v + f.ph)) * 12;
      _p.set(sx + lx * cy + lz * syy, sy + 2 + jump, sz + -lx * syy + lz * cy);
      _e.set(0, yaw + Math.atan2(b[0] - a[0], -(b[2] - a[2])), jump ? -0.4 : 0.2); _q.setFromEuler(_e);
      _s.set(1, 1, 1); _m.compose(_p, _q, _s); fm.setMatrixAt(n++, _m);
    }
    fm.count = n; fm.visible = n > 0; fm.instanceMatrix.needsUpdate = true;
  }
}

/* ----- Vinter ----- */
function buildWinter(R) {
  if (ENV.built.winter) return;
  ensureShared(R);
  const M = mats(), G = new T.Group(); G.name = "envRich:winter"; R.bg.add(G); ENV.groups.winter = G;
  const W = ENV.winter = {};
  W.cabins = { m: inst(cabinChunk(), M.vc, 6, G), items: [] };
  W.iceblocks = { m: inst(iceBlockChunk(), M.vc, 6, G), items: [] };
  W.herd = { m: inst(reindeerHerdGeo(), M.vc, 4, G), items: [] };
  W.lake = new T.Mesh(frozenLakeGeo(), M.vc); G.add(W.lake);
  W.peaks = { m: inst(farPeakGeo(), M.vc, 6, G), items: [] };
  W.windows = inst(winQuad(), M.win.clone(), 28, G); ENV.winMats = ENV.winMats || []; ENV.winMats.push(W.windows.material);
  W.smoke = inst(new T.PlaneGeometry(1, 1), M.smoke, 14, G); W.smokeItems = []; W.winItems = [];
  for (const m of [W.herd.m, W.smoke]) guardAdd(m);
  ENV.built.winter = true;
}
function restampWinter(level, seed) {
  const W = ENV.winter; if (!W) return;
  const h = hash("env:winter:" + level + ":" + ((seed || 0) >>> 0));
  if (ENV.stamp.winter === h) return; ENV.stamp.winter = h;
  const rnd = lcg(h), open = 40 + rnd() * 60;
  W.cabins.items = [
    { bx: open - 120, d: 780 + rnd() * 30, s: 4.45 + rnd() * 0.2, r: (rnd() - 0.5) * 0.2, ph: rnd() * 6, c: 0.2 },
    { bx: open + 360, d: 1380 + rnd() * 80, s: 2.85 + rnd() * 0.2, r: (rnd() - 0.5) * 0.25, ph: rnd() * 6, c: 0.35 },
    { bx: open - 520, d: 1620 + rnd() * 90, s: 2.9 + rnd() * 0.2, r: (rnd() - 0.5) * 0.3, ph: rnd() * 6, c: 0.5, village: 1 }
  ];
  W.iceblocks.items = [
    { bx: open - 175, d: 740 + rnd() * 35, s: 2.65, r: 0.3, ph: rnd() * 6, c: 0.2 },
    { bx: open - 320, d: 900 + rnd() * 50, s: 2.2, r: 1.4, ph: rnd() * 6, c: 0.4 },
    { bx: open + 680, d: 940 + rnd() * 50, s: 2.4, r: 2.5, ph: rnd() * 6, c: 0.6 },
    { bx: open - 760, d: 880 + rnd() * 50, s: 2.1, r: 0.9, ph: rnd() * 6, c: 0.7 }
  ];
  W.herd.items = [
    { bx: open + 300, d: 760 + rnd() * 20, s: 5.6, r: 0.1, ph: rnd() * 6, c: 0.2, y: 150 },
    { bx: open + 560, d: 980 + rnd() * 45, s: 2.0, r: -0.2, ph: rnd() * 6, c: 0.5 }
  ];
  W.lake.userData = { P: 4200, bx: open + 20, d: 1120 + rnd() * 60 };
  W.lake.scale.set(1.55, 1, 1.25);
  W.peaks.items = [0, 1, 2, 3, 4].map((i) => ({ bx: open + (i - 2) * 420 + rnd() * 80, d: 3600 + i * 480 + rnd() * 200, s: 160 + rnd() * 80, r: (rnd() - 0.5) * 0.3, c: rnd(), y: 80 + rnd() * 40 }));
  W.winItems = [];
  for (const it of W.cabins.items) {
    W.winItems.push({ host: it, lx: -4, ly: 6, lz: 6, span: 3800 });
    W.winItems.push({ host: it, lx: 18, ly: 6, lz: 4, span: 3800 });
  }
  W.smokeItems = W.cabins.items.map((it, k) => ({ host: it, k: 0, ph: rnd() * 6, span: 3800, hy: 18 }));
}
function updateWinter(R, S, o) {
  const W = ENV.winter; if (!W) return;
  const camx = R.bgCam.position.x, gy = S.H - S.groundH, t = o.rm ? 0 : (S.time || 0), lo = R.quality === "low";
  const fogCol = R.bg.fog && R.bg.fog.color;
  placeInst(W.cabins, gy, camx, 3800, lo, fogCol);
  placeInst(W.iceblocks, gy, camx, 3800, lo, fogCol);
  placeInst(W.herd, gy, camx, 3800, lo, fogCol);
  W.lake.position.set(wrapX(W.lake.userData.bx, camx, W.lake.userData.P), -gy + 0.6, -W.lake.userData.d);
  // stor omgång fb (t286u): the six-sided cone "peaks" read as cheap low-poly cones in front of the new noise-ridged
  // winter range (r3d-studio ridge) — the range itself now carries the alpine silhouette, so the cones are retired.
  W.peaks.m.count = 0; W.peaks.m.visible = false;
  placeWindows(W.winItems, W.windows, gy, camx, lo);
  const sm = W.smoke;
  if (lo || o.rm) { sm.count = 0; sm.visible = false; }
  else {
    let n = 0; _q.identity();
    for (const it of W.smokeItems) {
      const life = (t * 0.18 + it.ph) % 1, host = it.host, x = wrapX(host.bx, camx, it.span);
      const rise = life * 24, s = 6 * (0.5 + life);
      _p.set(x + 4 * (host.s || 1), -gy + 18 * (host.s || 1) + rise, -host.d + 3);
      _s.set(s, s * 1.2, 1); _m.compose(_p, _q, _s); sm.setMatrixAt(n++, _m);
    }
    sm.count = n; sm.visible = n > 0; sm.instanceMatrix.needsUpdate = true;
  }
}

/* ----- Tropik ----- */
function buildTropic(R) {
  if (ENV.built.tropic) return;
  ensureShared(R);
  const M = mats(), G = new T.Group(); G.name = "envRich:tropic"; R.bg.add(G); ENV.groups.tropic = G;
  const W = ENV.tropic = {};
  W.light = new T.Mesh(lighthouseGeo(), M.vc); G.add(W.light);
  W.harbor = { m: inst(harborChunk(), M.vc, 4, G), items: [] };
  W.huts = { m: inst(jungleHutChunk(), M.vc, 5, G), items: [] };
  W.bbridge = { m: inst(bambooBridgeGeo(), M.vc, 4, G), items: [] };
  W.isles = { m: inst(isleGeo(), M.vc, 5, G), items: [] };
  const seaGeo = new T.PlaneGeometry(4200, 2800, 1, 1);
  W.seaTex = seaTex(["#D8F6FA", "#7FCFE0", "#1E8FBE", "#0E6A96", "#2FB0C8", "#9AEEE4"], 11); W.seaTex.wrapS = 1000;
  W.sea = new T.Mesh(seaGeo, new T.MeshLambertMaterial({ map: W.seaTex, color: "#FFFFFF", transparent: true, opacity: 0.95 }));
  W.sea.rotation.x = -Math.PI / 2; G.add(W.sea);
  W.seaGlint = waterFx(G, W.sea, "#FFFBE8", [10, 7], 0.7);
  W.foamTex = foamTex(); W.foamTex.wrapS = 1000; W.foamTex.repeat.set(9, 1);
  W.foam = new T.Mesh(new T.PlaneGeometry(4200, 60), new T.MeshBasicMaterial({ map: W.foamTex, transparent: true, opacity: 0.85, depthWrite: false })); W.foam.rotation.x = -Math.PI / 2; G.add(W.foam);
  W.windows = inst(winQuad(), M.win.clone(), 8, G); ENV.winMats = ENV.winMats || []; ENV.winMats.push(W.windows.material);
  W.fish = inst(fishGeo(), M.vc, 5, G); W.fishItems = []; W.winItems = [];
  for (const m of [W.harbor.m, W.huts.m, W.bbridge.m, W.fish]) guardAdd(m);
  ENV.built.tropic = true;
}
function restampTropic(level, seed) {
  const W = ENV.tropic; if (!W) return;
  const h = hash("env:tropic:" + level + ":" + ((seed || 0) >>> 0));
  if (ENV.stamp.tropic === h) return; ENV.stamp.tropic = h;
  const rnd = lcg(h), open = 40 + rnd() * 60;
  W.light.userData = { P: 4400, bx: open + 360, d: 1850 + rnd() * 120 };
  W.light.scale.setScalar(2.85);
  W.huts.items = [
    { bx: open - 150, d: 980 + rnd() * 30, s: 8.4 + rnd() * 0.15, r: 0.12, ph: rnd() * 6, c: 0.2 },
    { bx: open + 420, d: 1220 + rnd() * 60, s: 2.95 + rnd() * 0.2, r: -0.15, ph: rnd() * 6, c: 0.4 },
    { bx: open - 620, d: 1300 + rnd() * 60, s: 2.95 + rnd() * 0.2, r: 0.18, ph: rnd() * 6, c: 0.55 }
  ];
  W.bbridge.items = [
    { bx: open + 360, d: 980 + rnd() * 20, s: 7.2, r: 0.0, ph: rnd() * 6, c: 0.2, y: 70 },
    { bx: open + 740, d: 940 + rnd() * 45, s: 2.55, r: -0.1, ph: rnd() * 6, c: 0.5 }
  ];
  W.harbor.items = [
    { bx: open + 240, d: 1380 + rnd() * 70, s: 2.2 + rnd() * 0.2, r: (rnd() - 0.5) * 0.18, ph: rnd() * 6, c: 0.3 },
    { bx: open + 940, d: 1620 + rnd() * 90, s: 2.1 + rnd() * 0.2, r: (rnd() - 0.5) * 0.25, ph: rnd() * 6, c: 0.6 }
  ];
  W.isles.items = [0, 1, 2, 3].map(i => ({ bx: open + i * 380 + rnd() * 80, d: 2400 + i * 280 + rnd() * 120, s: 1.6 + rnd() * 0.5, r: rnd() * 6.28, c: rnd(), y: 4 }));
  W.sea.userData = { P: 5000, bx: open, hue: (rnd() - 0.5) * 0.04, gd: rnd() < 0.5 ? 1 : -1 };
  W.sea.material.color.set("#FFFFFF").lerp(new T.Color().setHSL(0.52 + W.sea.userData.hue * 2, 0.6, 0.72), 0.2); // seeded tint per level
  W.winItems = [{ host: { bx: W.light.userData.bx, d: W.light.userData.d, s: 2.4, r: 0, P: 4400 }, lx: 0, ly: 46, lz: 4.3, span: 4400 }];
  W.fishItems = [0, 1, 2, 3, 4].map(() => ({ bx: open + rnd() * 400, d: 1200 + rnd() * 400, ph: rnd() * 6, v: 1 + rnd() }));
}
function updateTropic(R, S, o) {
  const W = ENV.tropic; if (!W) return;
  const camx = R.bgCam.position.x, gy = S.H - S.groundH, t = o.rm ? 0 : (S.time || 0), lo = R.quality === "low";
  const fogCol = R.bg.fog && R.bg.fog.color;
  W.light.position.set(wrapX(W.light.userData.bx, camx, W.light.userData.P), -gy, -W.light.userData.d);
  placeInst(W.harbor, gy, camx, 4000, lo, fogCol);
  placeInst(W.huts, gy, camx, 4000, lo, fogCol);
  placeInst(W.bbridge, gy, camx, 4000, lo, fogCol);
  placeInst(W.isles, gy, camx, 5200, lo, fogCol);
  W.sea.position.set(wrapX(W.sea.userData.bx, camx, 5000), -gy + 0.2, -2000);
  if (ENV.wtex) ENV.wtex.offset.y = o.rm ? 0 : (t * 0.08) % 1;
  W.seaTex.offset.x = o.rm ? 0 : (t * 0.004) % 1;
  W.seaGlint.position.set(W.sea.position.x, -gy + 0.5, -2000); W.seaGlint.material.map.offset.set(o.rm ? 0 : (t * 0.012 * W.sea.userData.gd) % 1, o.rm ? 0 : (t * 0.02) % 1);
  W.seaGlint.material.opacity = o.rm ? 0.55 : 0.5 + 0.22 * Math.sin(t * 1.7); W.seaGlint.visible = !lo;
  // shoreline foam at the near edge of the sea: drifts along, breathes in and out with the swell
  const sw = o.rm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 0.9);
  W.foam.position.set(W.sea.position.x, -gy + 0.8, -600 - 14 * sw); W.foam.scale.set(1, 0.8 + 0.5 * sw, 1); W.foamTex.offset.x = o.rm ? 0 : (t * 0.01) % 1; W.foam.material.opacity = 0.55 + 0.35 * sw;
  placeWindows(W.winItems, W.windows, gy, camx, lo);
  const fm = W.fish;
  if (lo) { fm.count = 0; fm.visible = false; }
  else {
    let n = 0;
    for (const f of W.fishItems) {
      const jump = o.rm ? 0 : Math.max(0, Math.sin(t * f.v + f.ph)) * 14;
      const x = wrapX(f.bx, camx, 4000);
      _p.set(x, -gy + 2 + jump, -f.d); _e.set(0, f.ph, jump ? -0.4 : 0.2); _q.setFromEuler(_e); _s.set(1.2, 1.2, 1.2);
      _m.compose(_p, _q, _s); fm.setMatrixAt(n++, _m);
    }
    fm.count = n; fm.visible = n > 0; fm.instanceMatrix.needsUpdate = true;
  }
}

/* ----- Solnedgång (PRES t277u: hamn-/industristad) ----- */
function buildSunset(R) {
  if (ENV.built.sunset) return;
  ensureShared(R);
  const M = mats(), G = new T.Group(); G.name = "envRich:sunset"; R.bg.add(G); ENV.groups.sunset = G;
  const W = ENV.sunset = {};
  W.town = { m: inst(cliffVillageChunk(), M.vc, 5, G), items: [] };
  W.light = new T.Mesh(sunsetLighthouseGeo(), M.vc); G.add(W.light);
  W.mill = new T.Group(); G.add(W.mill);
  W.mill.add(new T.Mesh(millBodyGeo(), M.vc));
  W.blades = new T.Mesh(bladeGeo(), M.vc); W.blades.position.set(0, 20, 7.6); W.mill.add(W.blades);
  W.birds = inst(silBirdGeo(), M.vc, 10, G); W.birdItems = [];
  W.windows = inst(winQuad(), M.win.clone(), 40, G); ENV.winMats = ENV.winMats || []; ENV.winMats.push(W.windows.material);
  W.neonMat = new T.MeshBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.9, depthWrite: false, fog: true });
  W.neon = inst(neonQuad(), W.neonMat, 8, G);
  W.smoke = inst(new T.PlaneGeometry(1, 1), M.smoke, 12, G); W.smokeItems = [];
  ENV.htex = ENV.htex || harborWaterTex(); ENV.htex.wrapS = ENV.htex.wrapT = 1000;
  W.sea = new T.Mesh(new T.PlaneGeometry(5600, 900, 1, 1), new T.MeshLambertMaterial({ map: ENV.htex, color: "#FFFFFF", emissive: new T.Color("#2A1A30"), transparent: true, opacity: 0.96 }));
  W.sea.rotation.x = -Math.PI / 2; G.add(W.sea);
  W.seaGlint = waterFx(G, W.sea, "#FFC890", [14, 1.2], 0.6); // warm reflections of the dusk sky and the town lights
  W.winItems = []; W.neonItems = [];
  for (const m of [W.town.m, W.birds, W.smoke, W.neon]) guardAdd(m);
  ENV.built.sunset = true;
}
function restampSunset(level, seed) {
  const W = ENV.sunset; if (!W) return;
  const h = hash("env:sunset:" + level + ":" + ((seed || 0) >>> 0));
  if (ENV.stamp.sunset === h) return; ENV.stamp.sunset = h;
  const rnd = lcg(h), open = 40 + rnd() * 60;
  // Terraced cliffside villages, coastal lighthouse, and coastal windmill silhouetted against the golden sunset
  W.town.items = [
    { bx: open + 140, d: 900 + rnd() * 30, s: 4.05 + rnd() * 0.2, r: (rnd() - 0.5) * 0.12, ph: rnd() * 6, c: 0.2 },
    { bx: open + 740, d: 1520 + rnd() * 90, s: 2.85 + rnd() * 0.2, r: (rnd() - 0.5) * 0.16, ph: rnd() * 6, c: 0.4, village: 1 },
    { bx: open - 560, d: 1620 + rnd() * 90, s: 2.8 + rnd() * 0.2, r: (rnd() - 0.5) * 0.16, ph: rnd() * 6, c: 0.5, village: 1 }
  ];
  W.light.userData = { P: 4000, bx: open - 140, d: 860 + rnd() * 30 };
  W.light.scale.setScalar(4.15);
  W.mill.userData = { P: 4000, bx: open + 195, d: 820 + rnd() * 25 };
  W.mill.scale.setScalar(4.7);
  W.winItems = []; W.neonItems = []; W.smokeItems = [];
  const CLIFF_WINS = [[-22, 16, 7.2], [-4, 23, 1.8], [14, 29, -2.8], [26, 15, 9.2]];
  for (const it of W.town.items) {
    CLIFF_WINS.forEach(p => W.winItems.push({ host: it, lx: p[0], ly: p[1], lz: p[2], span: 4000 }));
  }
  W.winItems.push({ host: { bx: W.light.userData.bx, d: W.light.userData.d, s: 2.75, r: 0 }, lx: 0, ly: 46, lz: 3.8, span: 4000 });
  W.sea.userData = { P: 5600, bx: open };
  W.birdItems = [0, 1, 2, 3, 4, 5, 6, 7].map(() => ({ bx: open + rnd() * 600, d: 1800 + rnd() * 900, y: 220 + rnd() * 180, ph: rnd() * 6, v: 18 + rnd() * 14, s: 1.4 + rnd() * 0.6 }));
}
const NEON_COL = ["#FF6FA8", "#6FE8E0"];
function updateSunset(R, S, o) {
  const W = ENV.sunset; if (!W) return;
  const camx = R.bgCam.position.x, gy = S.H - S.groundH, t = o.rm ? 0 : (S.time || 0), lo = R.quality === "low";
  const fogCol = R.bg.fog && R.bg.fog.color;
  placeInst(W.town, gy, camx, 4000, lo, fogCol);
  W.light.position.set(wrapX(W.light.userData.bx, camx, W.light.userData.P), -gy, -W.light.userData.d);
  W.mill.position.set(wrapX(W.mill.userData.bx, camx, W.mill.userData.P), -gy, -W.mill.userData.d);
  W.blades.rotation.z = o.rm ? 0.5 : t * (0.65 + 0.95 * (ENV.streak || 0));
  placeWindows(W.winItems, W.windows, gy, camx, lo);
  // harbour basin in front of the quay (ground level, d ≈ 1160–1460)
  W.sea.position.set(wrapX(W.sea.userData.bx, camx, 5600), -gy + 0.6, -1480);
  if (ENV.htex) ENV.htex.offset.y = o.rm ? 0 : (t * 0.05) % 1;
  if (W.seaGlint) { W.seaGlint.position.set(W.sea.position.x, -gy + 0.9, -1480); W.seaGlint.material.map.offset.set(o.rm ? 0 : (t * 0.006) % 1, o.rm ? 0 : (t * 0.03) % 1); W.seaGlint.material.opacity = o.rm ? 0.45 : 0.4 + 0.2 * Math.sin(t * 1.3); W.seaGlint.visible = !lo; }
  // neon signs: pink/teal, a rare soft flicker (reduced motion: steady)
  let nn = 0;
  for (const w of W.neonItems) {
    const it = w.host; if (lo && it.village) continue;
    const x = wrapX(it.bx, camx, w.span), s = it.s || 1, r = it.r || 0, c = Math.cos(r), si = Math.sin(r), lx = w.lx * s, lz = w.lz * s;
    _p.set(x + lx * c - lz * si, -gy + w.ly * s, -it.d + lx * si + lz * c); _e.set(0, r, 0); _q.setFromEuler(_e);
    const fl = t && Math.sin(t * 0.9 + w.ph) > 0.93 ? 0.55 : 1; _s.set(s, s * fl, s);
    _m.compose(_p, _q, _s); W.neon.setMatrixAt(nn, _m); W.neon.setColorAt(nn, _c.set(NEON_COL[w.col])); nn++;
  }
  W.neon.count = nn; W.neon.visible = nn > 0; W.neon.instanceMatrix.needsUpdate = true; if (W.neon.instanceColor) W.neon.instanceColor.needsUpdate = true;
  const amb = ENV.amb; W.neonMat.opacity = amb && amb.tod === "day" ? 0.55 : 0.92;
  // chimney smoke (off on low tier / reduced motion)
  const sm = W.smoke;
  if (lo || o.rm) { sm.count = 0; sm.visible = false; }
  else {
    let n = 0; _q.identity();
    for (const it of W.smokeItems) {
      const life = (t * 0.16 + it.ph) % 1, host = it.host, s = host.s || 1;
      const x = wrapX(host.bx, camx, it.span) + it.lx * s - life * 18 * s, rise = life * 30 * s, sz = (4 + life * 9) * s;
      _p.set(x, -gy + it.hy * s + rise, -host.d - 10 * s); _s.set(sz, sz * 1.15, 1); _m.compose(_p, _q, _s); sm.setMatrixAt(n++, _m);
    }
    sm.count = n; sm.visible = n > 0; sm.instanceMatrix.needsUpdate = true;
  }
  const bm = W.birds;
  if (lo) { bm.count = 0; bm.visible = false; }
  else {
    let n = 0;
    for (const b of W.birdItems) {
      const x = wrapX(b.bx - (o.rm ? 0 : t * b.v), camx, 3600);
      const flap = o.rm ? 0 : Math.sin(t * 6 + b.ph) * 0.35;
      _p.set(x, -gy + b.y + Math.sin(t * 0.6 + b.ph) * 10, -b.d);
      _e.set(flap, b.ph, 0); _q.setFromEuler(_e); _s.set(b.s, b.s, b.s);
      _m.compose(_p, _q, _s); bm.setMatrixAt(n++, _m);
    }
    bm.count = n; bm.visible = n > 0; bm.instanceMatrix.needsUpdate = true;
  }
}

/* ----- Magi ----- */
function buildMagic(R) {
  if (ENV.built.magic) return;
  ensureShared(R);
  const M = mats(), G = new T.Group(); G.name = "envRich:magic"; R.bg.add(G); ENV.groups.magic = G;
  const W = ENV.magic = {};
  W.isles = { m: inst(floatIsleGeo(), M.vc, 6, G), items: [] };
  W.towers = { m: inst(wizardTowerGeo(), M.vc, 5, G), items: [] };
  const mgGlow = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, fog: true });
  W.crystals = { m: inst(floatingCrystalGeo(), mgGlow, 8, G), items: [] };
  W.wisps = { m: inst(wispGeo(), mgGlow, 8, G), items: [] };
  W.castle = new T.Mesh(castleGeo(), M.vc); G.add(W.castle);
  W.spires = { m: inst(crystalSpireGeo(), M.glow, 8, G), items: [] };
  W.flora = { m: inst(glowFloraGeo(), M.glow, 14, G), items: [] };
  W.cloud = new T.Mesh(new T.PlaneGeometry(5000, 2200), M.cloud); W.cloud.rotation.x = -Math.PI / 2; G.add(W.cloud);
  // extra falls into the cloud sea (texture shared with stream)
  W.falls = inst(new T.PlaneGeometry(28, 420), new T.MeshBasicMaterial({ map: ENV.wtex, transparent: true, opacity: 0.55, depthWrite: false }), 3, G);
  W.fallItems = [];
  W.windows = inst(winQuad(), M.win.clone(), 8, G); ENV.winMats = ENV.winMats || []; ENV.winMats.push(W.windows.material);
  W.winItems = [];
  for (const m of [W.towers.m, W.crystals.m, W.wisps.m, W.flora.m]) guardAdd(m);
  ENV.built.magic = true;
}
function restampMagic(level, seed) {
  const W = ENV.magic; if (!W) return;
  const h = hash("env:magic:" + level + ":" + ((seed || 0) >>> 0));
  if (ENV.stamp.magic === h) return; ENV.stamp.magic = h;
  const rnd = lcg(h), open = 40 + rnd() * 60;
  W.towers.items = [
    { bx: open - 125, d: 760 + rnd() * 25, s: 4.7 + rnd() * 0.15, r: 0.12, c: 0.2, y: 0, ph: rnd() * 6 },
    { bx: open + 360, d: 1360 + rnd() * 70, s: 2.75 + rnd() * 0.2, r: -0.18, c: 0.4, y: 0, ph: rnd() * 6 },
    { bx: open - 620, d: 1480 + rnd() * 80, s: 2.8 + rnd() * 0.2, r: 0.22, c: 0.55, y: 0, ph: rnd() * 6 }
  ];
  W.crystals.items = [0, 1, 2, 3, 4, 5].map(i => ({
    bx: open + (i - 2) * 260 + (rnd() - 0.5) * 60, d: 920 + (i % 3) * 180 + rnd() * 60,
    s: 3.3 + rnd() * 0.7, r: rnd() * 6.28, c: i / 6, y: 110 + (i % 3) * 48 + rnd() * 26, ph: rnd() * 6
  }));
  W.wisps.items = [0, 1, 2, 3, 4, 5].map(i => ({
    bx: open + (i - 2.5) * 220 + (rnd() - 0.5) * 50, d: 780 + (i % 3) * 130 + rnd() * 50,
    s: 1.5 + rnd() * 0.5, r: 0, c: i / 6, y: 55 + (i % 3) * 35 + rnd() * 20, ph: rnd() * 6
  }));
  W.isles.items = [0, 1, 2, 3, 4].map(i => ({
    bx: open + (i - 2) * 260 + rnd() * 60, d: 2000 + (i % 3) * 400 + rnd() * 120,
    s: 1.1 + rnd() * 0.5, r: rnd() * 6.28, c: rnd(), y: 280 + rnd() * 220, ph: rnd() * 6
  }));
  W.castle.userData = { P: 4800, bx: open + 40, d: 2500 + rnd() * 160, y: 420 + rnd() * 80 };
  W.castle.scale.setScalar(2.3);
  W.spires.items = [0, 1, 2, 3, 4, 5].map(i => ({ bx: open + (i - 2) * 200 + rnd() * 80, d: 1800 + rnd() * 900, s: 2.0 + rnd() * 1.2, r: rnd() * 6, c: rnd(), y: 300 + rnd() * 260, ph: rnd() * 6 }));
  W.flora.items = [0, 1, 2, 3, 4, 5, 6, 7].map(i => {
    const host = W.isles.items[i % W.isles.items.length];
    return { bx: host.bx + (rnd() - 0.5) * 40, d: host.d, s: 1.6 + rnd() * 0.8, r: rnd() * 6, c: rnd(), y: host.y + 14, ph: rnd() * 6 };
  });
  W.cloud.userData = { P: 6000, bx: open };
  W.fallItems = [0, 1, 2].map(i => {
    const host = W.isles.items[i];
    return { bx: host.bx, d: host.d, y: host.y - 80, s: 1 };
  });
  W.winItems = [
    { host: { bx: W.castle.userData.bx, d: W.castle.userData.d, s: 2.3, r: 0, y: W.castle.userData.y }, lx: -8, ly: 14, lz: 14.2, span: 4800 },
    { host: { bx: W.castle.userData.bx, d: W.castle.userData.d, s: 2.3, r: 0, y: W.castle.userData.y }, lx: 8, ly: 14, lz: 14.2, span: 4800 },
    { host: { bx: W.castle.userData.bx, d: W.castle.userData.d, s: 2.3, r: 0, y: W.castle.userData.y }, lx: -16, ly: 24, lz: 8, span: 4800 }
  ];
}
function updateMagic(R, S, o) {
  const W = ENV.magic; if (!W) return;
  const camx = R.bgCam.position.x, gy = S.H - S.groundH, t = o.rm ? 0 : (S.time || 0), lo = R.quality === "low";
  const fogCol = R.bg.fog && R.bg.fog.color;
  // floating islands bob gently
  const bob = (it) => (o.rm ? 0 : Math.sin(t * 0.45 + (it.ph || 0)) * 8);
  const placeBob = (slot, span) => {
    const m = slot.m, items = slot.items || []; let n = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (lo && it.c > 0.6) continue;
      const x = wrapX(it.bx, camx, span);
      _p.set(x, -gy + (it.y || 0) + bob(it), -it.d);
      _e.set(0, it.r || 0, 0); _q.setFromEuler(_e);
      const s = it.s || 1; _s.set(s, s, s);
      _m.compose(_p, _q, _s); m.setMatrixAt(n, _m);
      if (m.instanceColor) m.setColorAt(n, hazeCol(it.d, 0.65, fogCol));
      n++;
    }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  };
  placeInst(W.towers, gy, camx, 4200, lo, fogCol);
  placeBob(W.crystals, 3800);
  if (lo) { W.wisps.m.count = 0; W.wisps.m.visible = false; }
  else {
    let wn = 0;
    for (const it of W.wisps.items) {
      const x = wrapX(it.bx + (o.rm ? 0 : Math.sin(t * 0.6 + it.ph) * 26), camx, 3600);
      const y = -gy + it.y + (o.rm ? 0 : Math.sin(t * 1.3 + it.ph) * 14);
      _p.set(x, y, -it.d); _q.identity(); _s.setScalar(it.s); _m.compose(_p, _q, _s); W.wisps.m.setMatrixAt(wn++, _m);
    }
    W.wisps.m.count = wn; W.wisps.m.visible = wn > 0; W.wisps.m.instanceMatrix.needsUpdate = true;
  }
  placeBob(W.isles, 4800);
  W.castle.position.set(wrapX(W.castle.userData.bx, camx, W.castle.userData.P), -gy + W.castle.userData.y + (o.rm ? 0 : Math.sin(t * 0.4) * 6), -W.castle.userData.d);
  placeBob(W.spires, 5000);
  if (lo) { W.flora.m.count = 0; W.flora.m.visible = false; }
  else placeBob(W.flora, 4800);
  W.cloud.position.set(wrapX(W.cloud.userData.bx, camx, 6000), -gy + 160, -2800);
  let fn = 0;
  for (const f of W.fallItems) {
    const x = wrapX(f.bx, camx, 4800);
    _p.set(x, -gy + f.y, -f.d + 8); _q.identity(); _s.set(f.s, f.s, 1);
    _m.compose(_p, _q, _s); W.falls.setMatrixAt(fn++, _m);
  }
  W.falls.count = fn; W.falls.visible = fn > 0; W.falls.instanceMatrix.needsUpdate = true;
  if (ENV.wtex) ENV.wtex.offset.y = o.rm ? 0 : (t * 0.2) % 1;
  // windows need y offset from floating castle
  let n = 0;
  for (const w of W.winItems) {
    const it = w.host, x = wrapX(it.bx, camx, w.span || 4800), s = it.s || 1;
    _p.set(x + w.lx * s, -gy + (it.y || 0) + w.ly * s + (o.rm ? 0 : Math.sin(t * 0.4) * 6), -it.d + w.lz * s);
    _e.set(0, 0, 0); _q.setFromEuler(_e); _s.set(s, s, s);
    _m.compose(_p, _q, _s); W.windows.setMatrixAt(n++, _m);
  }
  W.windows.count = n; W.windows.visible = n > 0; W.windows.instanceMatrix.needsUpdate = true;
  if (W.flora.m.material) W.flora.m.material.opacity = o.rm ? 0.8 : Math.min(1, 0.7 + 0.22 * (ENV.streak || 0) + 0.18 * Math.sin(t * (1.4 + 1.2 * (ENV.streak || 0))));
  if (W.crystals && W.crystals.m && W.crystals.m.material) W.crystals.m.material.opacity = Math.min(1, 0.86 + 0.14 * (ENV.streak || 0));
}

function applyAmbience(R, S, o) {
  const L = window.DW_LIVING; if (!L || !L.levelAmbience) return null;
  // merge (säsongsevent): an event course owns sky/fog/light/weather – time of day must not overwrite the event sky
  if (window.DW_EVENTS && DW_EVENTS.courseNow && DW_EVENTS.courseNow()) {
    ENV.amb = null; ENV.wxKind = null; ENV.wantSunPos = null; ENV.flash = 0;
    if (ENV.aurora) ENV.aurora.visible = false;
    if (ENV.flashMesh) { ENV.flashMesh.material.opacity = 0; ENV.flashMesh.visible = false; }
    return null;
  }
  const amb = L.levelAmbience(S.worldKey || R.worldKey, S.level || 0, ((S.level || 0) * 7919) >>> 0);
  const tod = amb.todMod, wx = amb.wxMod, W = R.world;
  ENV.amb = amb;
  ENV.wxKind = wx.kind; ENV.cloudSpeed = wx.cloudSpeed; ENV.sway = wx.sway; ENV.wetOn = wx.wet;

  const wk0 = S.worldKey || R.worldKey, wsky = WORLD_TOD_SKY[wk0] && WORLD_TOD_SKY[wk0][amb.tod];
  if (wsky) { // stor-polish gfx: world identity survives time of day (Magi dawn/dusk stay violet-magical, not a meadow sunrise)
    const ck = wk0 + ":" + amb.tod; if (!ENV.skyCache[ck]) ENV.skyCache[ck] = skyTex(wsky[0]);
    R.bg.background = ENV.skyCache[ck];
  } else if (tod.sky) {
    if (!ENV.skyCache[amb.tod]) ENV.skyCache[amb.tod] = skyTex(tod.sky);
    R.bg.background = ENV.skyCache[amb.tod];
  } else if (ENV.baseSky) {
    R.bg.background = ENV.baseSky;
  }
  const d = FOG_DEF[S.worldKey || R.worldKey] || [900, 11000];
  R.bg.fog.near = d[0] * tod.fogNear * wx.fogNear;
  R.bg.fog.far = d[1] * tod.fogFar * wx.fogFar;
  if (tod.fog) {
    _c.set(wsky ? wsky[1] : tod.fog);
    if (wx.skyDim < 1) _c.multiplyScalar(0.85 + 0.15 * wx.skyDim);
    R.bg.fog.color.copy(_c);
  } else if (ENV.baseFog) {
    R.bg.fog.color.copy(ENV.baseFog);
  }
  if (W) {
    if (tod.sun) { W.sun.material.color.set(tod.sun); W.glow.material.color.set(tod.sun); }
    else if (ENV.baseSun) { W.sun.material.color.copy(ENV.baseSun); if (ENV.baseGlow) W.glow.material.color.copy(ENV.baseGlow); }
    if (tod.light) W.sunL.color.set(tod.light);
    else if (ENV.baseLight) W.sunL.color.copy(ENV.baseLight);
    if (tod.hemi) { W.hemi.color.set(tod.hemi[0]); W.hemi.groundColor.set(tod.hemi[1]); }
    else if (ENV.baseHemi) { W.hemi.color.copy(ENV.baseHemi); W.hemi.groundColor.copy(ENV.baseHemiG); }
    const baseI = ENV.sunInt0 != null ? ENV.sunInt0 : 2.2;
    W.sunL.intensity = baseI * tod.lightI * wx.lightI;
    if (W.stars) {
      W.stars.visible = tod.stars > 0.05 || !!ENV.baseStars;
      W.stars.material.opacity = tod.stars > 0.05 ? 0.25 + 0.7 * tod.stars : (o.rm ? 0.8 : 0.7);
    }
    if (W.groundPlane && ENV.baseGround) {
      W.groundPlane.material.color.copy(ENV.baseGround).multiplyScalar(tod.ground * (wx.wet ? 0.88 : 1));
      if (wx.wet) W.groundPlane.material.color.lerp(_c.set("#6A8A9A"), 0.12);
    }
  }
  ENV.wantSunPos = tod.sunPos; ENV.wantSunR = tod.sunR;
  // PRES P1-3 (t277u): the world evolves over the level — warm "golden hour" light creeps in, the sun gains a little
  // strength, windows light up near the end and the last 20 % lean the haze toward the next world's colour.
  // Presentation only (reads DW_FINALE.progress(), a pure function of score/target); recomputed from the base every frame.
  const pr = window.DW_FINALE && DW_FINALE.progress ? DW_FINALE.progress() : 0, wk = S.worldKey || R.worldKey;
  ENV.evo = 0;
  if (pr > 0) {
    const e = sstep(pr), nx = sstep((pr - 0.8) / 0.2);
    R.bg.fog.color.lerp(_c.set(EVO_TINT[wk] || "#FFD9A0"), 0.28 * e);
    if (W) { W.sunL.color.lerp(_c.set(EVO_TINT[wk] || "#FFD9A0"), 0.35 * e); W.hemi.color.lerp(_c, 0.22 * e); if (W.glow) W.glow.material.color.lerp(_c, 0.3 * e); }
    const np = ENV.api && ENV.api._lib && ENV.api._lib.palFor && ENV.api._lib.palFor(NEXT_WORLD[wk] || "meadow");
    if (np && np.fog && nx > 0) R.bg.fog.color.lerp(_c.set(np.fog), 0.22 * nx);
    if (W) { W.sunL.intensity *= 1 + 0.12 * e; if (tod.sunPos) ENV.wantSunPos = [tod.sunPos[0], tod.sunPos[1] + 0.05 * e]; }
    ENV.evo = +e.toFixed(3);
  }
  // Team Top 3: World Mood Journey (lv 1..40: morning -> golden hour -> boss twilight at 20 & 40) + Streak reactivity (0 extra draw calls)
  const lvLoc = Math.max(1, Math.min(40, (S.levelLocal || (((S.level || 1) - 1) % 40) + 1) | 0));
  const journey = (lvLoc - 1) / 39; // 0..1 across world
  const bossDusk = (S.bossActive || lvLoc === 20 || lvLoc === 40) ? 1 : sstep((journey - 0.65) / 0.35) * 0.75;
  const golden = Math.sin(Math.min(1, journey * 1.15) * Math.PI) * 0.55;
  const streak = Math.max(0, Math.min(1, Number(S.streak) || 0));
  ENV.streak = streak;
  ENV.journey = +journey.toFixed(3);
  if (golden > 0.02) {
    R.bg.fog.color.lerp(_c.set("#FFD49E"), 0.18 * golden);
    if (W && W.sunL) W.sunL.color.lerp(_c.set("#FFE0B2"), 0.22 * golden);
  }
  if (bossDusk > 0.02) {
    const duskCol = wk === "winter" ? "#46628A" : wk === "tropic" ? "#7C4D6E" : wk === "magic" ? "#2E1C5A" : "#5A3B6E";
    R.bg.fog.color.lerp(_c.set(duskCol), 0.28 * bossDusk);
    if (W && W.sunL) {
      W.sunL.color.lerp(_c.set("#FF9E7A"), 0.30 * bossDusk);
      W.sunL.intensity *= (1 - 0.14 * bossDusk);
    }
    if (W && W.hemi) W.hemi.color.lerp(_c.set("#9E88C8"), 0.22 * bossDusk);
  }
  if (streak > 0.02 && W && W.sunL) {
    W.sunL.intensity *= (1 + 0.08 * streak);
    if (W.glow) W.glow.material.color.lerp(_c.set("#FFF0B8"), 0.22 * streak);
  }
  const op0 = amb.tod === "day" ? 0.12 : amb.tod === "dawn" ? 0.32 : Math.max(0.55, tod.window);
  const op = Math.min(0.96, Math.max(op0, 0.12 + 0.55 * sstep((pr - 0.6) / 0.4)) + 0.22 * bossDusk + 0.24 * streak);
  if (ENV.winMats) for (const m of ENV.winMats) { m.opacity = op; m.color.set(streak > 0.35 ? "#FFD06B" : (amb.tod === "night" || bossDusk > 0.4 ? "#FFD89A" : "#FFE7A0")); }

  const t = o.rm ? 0 : (S.time || 0);
  if (wx.flash && !o.rm) {
    if (ENV.nextFlash === 0) ENV.nextFlash = t + 2;
    if (t >= ENV.nextFlash) { ENV.flash = 1; ENV.nextFlash = t + 6 + (hash("flash:" + amb.key + ":" + Math.floor(t * 10)) % 800) / 100; }
    if (ENV.flash > 0) {
      ENV.flash *= 0.82;
      if (W) W.sunL.intensity += 3.2 * ENV.flash;
      if (ENV.flashMesh) { ENV.flashMesh.visible = ENV.flash > 0.04; ENV.flashMesh.material.opacity = 0.32 * ENV.flash; }
    } else if (ENV.flashMesh) { ENV.flashMesh.material.opacity = 0; ENV.flashMesh.visible = false; }
  } else if (ENV.flashMesh) { ENV.flashMesh.material.opacity = 0; ENV.flashMesh.visible = false; }

  // northern lights: winter night, or magic aurora weather
  const aurOn = (S.worldKey || R.worldKey) === "winter" || amb.weather === "aurora";
  if (ENV.aurora) {
    ENV.aurora.visible = !!aurOn;
    if (aurOn) {
      const camx = R.bgCam.position.x, camy = R.bgCam.position.y;
      // PRES: soft curtains that fold and breathe slowly (reduced motion: still folds, no movement)
      ENV.auroraLayers.forEach((m, k) => {
        updateAurora(m, camx, camy, t, o.rm, k);
        m.material.opacity = o.rm ? (k ? 0.32 : 0.55) : (k ? 0.28 : 0.5) + 0.1 * Math.sin(t * 0.19 + k * 1.7);
        if (m.material.map && !o.rm) m.material.map.offset.x = (t * (k ? -0.004 : 0.006)) % 1;
      });
    }
  }
  return amb;
}

function placeSunOverride(R, S) {
  if (!ENV.wantSunPos || !R.world || !R.world.sun || !R.view || !R.bgCam) return;
  const W = R.world, v = R.view, P = ENV.wantSunPos, DC = 760, sd = 9000;
  const visW = v.viewW * (DC + sd) / DC, camx = R.bgCam.position.x;
  const sx = camx + (P[0] - 0.5) * visW;
  const syGame = S.camY + P[1] * v.viewH;
  const sy3 = R.bgCam.position.y + (-syGame - R.bgCam.position.y) * (DC + sd) / DC;
  const pal = ENV.api && ENV.api._lib && ENV.api._lib.palFor && ENV.api._lib.palFor(R.worldKey);
  const palR = (pal && pal.sunR) || 300;
  const r = palR * (ENV.wantSunR || 1);
  W.sun.position.set(sx, sy3, -sd); W.sun.scale.setScalar(r);
  W.glow.position.set(sx, sy3, -sd + 10); W.glow.scale.setScalar(r * 7);
}

function updateWeatherFX(R, S, o) {
  if (!ENV.shared) return;
  const camx = R.bgCam.position.x, camy = R.bgCam.position.y, t = o.rm ? 0 : (S.time || 0), lo = R.quality === "low";
  if (ENV.flashMesh) ENV.flashMesh.position.set(camx, camy + 1800, -6000);
  const kind = ENV.wxKind, raining = (kind === "rain" || kind === "snow") && !o.rm;
  const rmsh = ENV.rain;
  if (!raining) { rmsh.count = 0; rmsh.visible = false; }
  else {
    const n = lo ? 50 : 110, v = R.view, DC = 760, GG = window.R3D_STUDIO && R3D_STUDIO.GG, cam = R.bgCam;
    const dt = Math.min(0.08, Math.max(0.008, (S.time || 0) - (ENV.prevT || (S.time || 0)) || 0.016));
    let shown = 0;
    for (let i = 0; i < n; i++) {
      const p = ENV.rainItems[i];
      if (kind === "rain") { p.v -= (1.5 + 0.5 * p.s) * dt; p.u -= 0.2 * dt; }
      else { p.v -= (0.22 + 0.15 * p.s) * dt; p.u += Math.sin((S.time || 0) * 0.8 + p.ph) * 0.05 * dt; }
      if (p.v < -1.15) { p.v = 1.12; p.u = ((p.u % 2) + 2) % 2 - 1; }
      if (p.u < -1.2) p.u = 1.15; if (p.u > 1.2) p.u = -1.15;
      const visW = v.viewW * (DC + p.d) / DC, visH = v.viewH * (DC + p.d) / DC;
      const x = camx + p.u * visW * 0.55, y = camy + p.v * visH * 0.55, z = -p.d;
      let sc = 1;
      if (GG && GG.rects && GG.rects.length && cam) {
        _v.set(x, y, z).project(cam);
        for (const r of GG.rects) if (_v.x > r[0] - 0.03 && _v.x < r[1] + 0.03 && _v.y > r[2] - 0.03 && _v.y < r[3] + 0.03) { sc = 0.0001; break; }
      }
      _p.set(x, y, z); _q.identity();
      if (kind === "rain") { _e.set(0, 0, -0.18); _q.setFromEuler(_e); _s.set(0.9 * sc, (14 + 8 * p.s) * sc, 0.9 * sc); }
      else { _s.set((2 + 2 * p.s) * sc, (2 + 2 * p.s) * sc, (2 + 2 * p.s) * sc); }
      _m.compose(_p, _q, _s); rmsh.setMatrixAt(shown++, _m);
    }
    rmsh.material.color.set(kind === "snow" ? "#FFFFFF" : "#CFE3F5");
    rmsh.count = shown; rmsh.visible = shown > 0; rmsh.instanceMatrix.needsUpdate = true;
  }
  ENV.prevT = S.time || 0;
}

function captureBase(R, key) {
  const W = R.world;
  ENV.baseSkyWorld = key;
  ENV.baseSky = R.bg.background;
  ENV.baseFog = R.bg.fog.color.clone();
  ENV.sunInt0 = W && W.sunL ? W.sunL.intensity : 2.2;
  if (W) {
    ENV.baseSun = W.sun.material.color.clone();
    ENV.baseGlow = W.glow.material.color.clone();
    ENV.baseLight = W.sunL.color.clone();
    ENV.baseHemi = W.hemi.color.clone();
    ENV.baseHemiG = W.hemi.groundColor.clone();
    ENV.baseGround = W.groundPlane.material.color.clone();
    ENV.baseStars = !!W.stars.visible;
    W.sun.userData.baseR = W.sun.scale.x || 300;
  }
}

const BUILD = {
  meadow: { build: buildMeadow, restamp: restampMeadow, update: updateMeadow },
  winter: { build: buildWinter, restamp: restampWinter, update: updateWinter },
  tropic: { build: buildTropic, restamp: restampTropic, update: updateTropic },
  sunset: { build: buildSunset, restamp: restampSunset, update: updateSunset },
  magic:  { build: buildMagic,  restamp: restampMagic,  update: updateMagic }
};

function ensureWorld(R, key) {
  const B = BUILD[key]; if (!B) return;
  if (!ENV.built[key]) B.build(R);
}

function onPalette(R, key) {
  if (ENV.baseSkyWorld !== key) captureBase(R, key);
  ensureShared(R);
  if (BUILD[key]) { ensureWorld(R, key); showOnly(key); }
  else showOnly(null);
}

function update(R, S, o) {
  const key = S.worldKey || R.worldKey;
  applyAmbience(R, S, o);
  const B = BUILD[key];
  if (B) {
    ensureWorld(R, key);
    showOnly(key);
    B.restamp(S.level || 0, ((S.level || 0) * 7919) >>> 0);
    B.update(R, S, o);
  } else showOnly(null);
  updateWeatherFX(R, S, o);
  placeSunOverride(R, S);
}

function install(API) {
  const R = API._R, H = API._H; ENV.api = API;
  const prevSet = H.setWorldPalette, prevUpd = H.updateWorld;
  H.setWorldPalette = function (key) { prevSet(key); try { onPalette(R, key); } catch (e) { ENV.err = String(e && e.message || e); } };
  H.updateWorld = function (S, o) { prevUpd(S, o); try { update(R, S, o); } catch (e) { ENV.err = String(e && e.message || e); } };
  ENV.installed = true;
}

function info() {
  const key = ENV.amb && ENV.amb.world;
  const counts = {};
  const W = key && ENV[key];
  if (W) {
    for (const k of Object.keys(W)) {
      const s = W[k];
      if (s && s.m && s.m.isInstancedMesh) counts[k] = s.m.count;
      else if (s && s.isInstancedMesh) counts[k] = s.count;
    }
  }
  counts.rain = ENV.rain ? ENV.rain.count : 0;
  return { version: VERSION, installed: !!ENV.installed, built: { ...ENV.built }, amb: ENV.amb && { tod: ENV.amb.tod, weather: ENV.amb.weather, key: ENV.amb.key }, evo: ENV.evo || 0, counts, err: ENV.err };
}

/* Landmark & settlement clearings for ALL 5 worlds: [worldX, halfWidth, depth, depthPad]. Pure function of camx. */
function clearings(key, camx) {
  const G = ENV.groups[key], W = ENV[key];
  if (!G || !G.visible || !W) return null;
  const out = [];
  const addItems = (slot, span, hw, dp, front, onlyFirst) => {
    if (!slot || !slot.items) return;
    slot.items.forEach((it, i) => { if (onlyFirst && i > 0) return; out.push([wrapX(it.bx, camx, span), hw, it.d, dp || 280, front || 0]); });
  };
  const addMesh = (obj, hw, dp, front) => {
    const u = obj && obj.userData;
    if (u && u.P) out.push([wrapX(u.bx, camx, u.P), hw, u.d, dp || 280, front || 0]);
  };
  if (key === "meadow") {
    addMesh(W.mill, 230, 260, 420); addMesh(W.church, 180, 300);
    addItems(W.farmA, 3600, 170, 300); addItems(W.farmB, 3600, 280, 300, 520, true); addItems(W.farmB, 3600, 165, 300);
    addItems(W.village, 4200, 210, 320); addItems(W.pasture, 3600, 170, 280);
    if (W.streamG && W.streamG.userData && W.bridge) out.push([wrapX(W.streamG.userData.bx, camx, W.streamG.userData.P) + 16, 210, 70 - W.bridge.position.z, 240, 640]);
  } else if (key === "tropic") {
    addMesh(W.light, 150, 280);
    addItems(W.huts, 4000, 240, 300, 620, true); addItems(W.huts, 4000, 165, 300);
    addItems(W.bbridge, 4000, 220, 280, 560, true); addItems(W.bbridge, 4000, 140, 260);
    addItems(W.harbor, 4000, 180, 300);
  } else if (key === "sunset") {
    addMesh(W.light, 230, 340); addMesh(W.mill, 240, 340);
    addItems(W.town, 4000, 300, 360);
  } else if (key === "winter") {
    addItems(W.cabins, 3800, 230, 320); addItems(W.iceblocks, 3800, 115, 240); addItems(W.herd, 3800, 210, 260, 560, true); addItems(W.herd, 3800, 125, 240);
  } else if (key === "magic") {
    addItems(W.towers, 4200, 250, 360);
  }
  return out.length ? out : null;
}
window.R3D_ENV = { VERSION, install, info, clearings, weatherHidesSeason: () => ENV.wxKind === "rain" || ENV.wxKind === "snow", _ENV: ENV };
})();
