/* ============================================================
   DIPWING — src/r3d-studio.js  (Visual Studio round 2 add-on for the 3D PROTOTYPE, branch studio/r2)
   Loaded after src/render3d.js only when the 3D path is active and ?studio != 0.
   Adds, render-only:
     1. Tornis as a COMMON SWIFT (tornseglare): variant "A" (sickle, recommended) or "B" (mascot), merged meshes.
     2. Modular equipment on a socket rig derived from each bird's body plan (+ studio gear preview, visual only).
     3. Green Valley world kit (meadow worldKey): layered ridges, waterfall, forest, meadow, light, ambient life.
     4. Pendulum obstacle family drawn in 3D (same OBSTACLES.pendulum.bob() the collision uses; 2D painter muted
        only while this add-on draws, restored on fallback).
   CONTRACT: reads S and the pose only. Never writes S, never calls the game RNG (own lcg), never touches input,
   storage (except reading two preview flags), timing or physics. Decor time = S.time (frozen under reduced motion).
   ============================================================ */
(function () {
"use strict";
const T = window.THREE_R3D; if (!T) return;
const VERSION = "studio-r3-polish";
const INK = 0x1A1433;
const flag = (q, k, d) => { try { const v = new URLSearchParams(location.search).get(q); if (v != null && v !== "") return v; } catch (e) {}
  try { const s = window.localStorage.getItem(k); if (s != null && s !== "") return s; } catch (e) {} return d; };
const CFG = { variant: "A", gear: flag("gear", "pfb_studio_gear", "off") }; // Martin 2026-11-14: Tornis A "Sickle" chosen; B archived (dipwing-visual-studio/character/archive/)

/* ---------- geometry helpers (self-contained: also used by the studio lab pages) ---------- */
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function bez(p0, p1, p2, p3, n) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t;
  o.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); } return o; }
/* flat slab between two polylines (x,y), thickness along z */
function slabPos(lead, trail, depth) {
  const pos = [], h = depth / 2; const P = (p, z) => [p[0], p[1], z];
  const tri = (a, c, b) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  for (let i = 0; i < lead.length - 1; i++) { const a = lead[i], b = lead[i + 1], c = trail[i + 1], d = trail[i];
    tri(P(a, h), P(d, h), P(b, h)); tri(P(b, h), P(d, h), P(c, h)); tri(P(a, -h), P(b, -h), P(d, -h)); tri(P(b, -h), P(c, -h), P(d, -h));
    for (const [u, v] of [[a, b], [c, d]]) { tri(P(u, h), P(v, h), P(v, -h)); tri(P(u, h), P(v, -h), P(u, -h)); } }
  for (const [u, v] of [[trail[0], lead[0]], [lead[lead.length - 1], trail[trail.length - 1]]]) { tri(P(u, h), P(v, h), P(v, -h)); tri(P(u, h), P(v, -h), P(u, -h)); }
  return pos;
}
/* a "part" = non-indexed positions + normals + one colour, already transformed */
function part(geo, mtx, col) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  if (mtx) g.applyMatrix4(mtx);
  const n = g.getAttribute("position").count, c = new T.Color(col), cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  return g;
}
function slabPart(lead, trail, depth, mtx, col) { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(slabPos(lead, trail, depth), 3)); g.computeVertexNormals(); return part(g, mtx, col); }
function merge(parts) {
  let n = 0; for (const p of parts) n += p.getAttribute("position").count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.getAttribute("position").array, o * 3); nor.set(p.getAttribute("normal").array, o * 3); col.set(p.getAttribute("color").array, o * 3); o += p.getAttribute("position").count; p.dispose(); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("normal", new T.BufferAttribute(nor, 3)); g.setAttribute("color", new T.BufferAttribute(col, 3));
  g.computeBoundingSphere(); return g;
}
/* Foliage shading: warm sunlit tops, cooler undersides, slight AO toward the trunk.
   Skips bark, snow and other non-leaf vertices so trunks/caps stay as authored. */
function isFoliageVert(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx > 0.82 && mn > 0.7) return false;
  if (r > g + 0.04 && g > b - 0.02 && r > 0.22 && g < 0.5 && mx - mn < 0.45) return false;
  if (mx - mn < 0.07 && mx < 0.5) return false;
  return true;
}
/* gfx2 (Martin t369u "träden ser enkla och plastiga ut, buskarna är gröna klumpar"): shared ORGANIC builders for every
   world kit. lumpy(): a smooth 3-octave displacement along the radial direction (keyed on position, so split vertices move
   together) turns smooth icosa crowns into irregular leaf clusters with their own lit bumps and shaded dips; jaggedCone():
   conifer tiers with alternating branch tips / notches and drooping tips instead of a smooth cone. Presentation only. */
function gfxNoise(x, y, z, s) { return Math.sin(x * 1.9 + s) * Math.sin(y * 2.3 + s * 1.3) * Math.sin(z * 2.1 + s * 0.7) + 0.5 * Math.sin(x * 4.3 + y * 3.1 + z * 3.7 + s * 2.1) + 0.25 * Math.sin(x * 8.9 - y * 7.3 + z * 6.1 + s); }
function lumpy(geo, amt, seed) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.getAttribute("position"); seed = seed || 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + amt * gfxNoise(x, y, z, seed);
    const flatBot = y < 0 ? (0.80 + 0.20 * (1 + y)) : 1.0; // soft sculpted crown underside
    p.setXYZ(i, x * k, y * k * flatBot, z * k);
  }
  g.computeVertexNormals();
  // Weld/average normals across vertices sharing the same position so non-indexed geometry shades silky-smooth instead of chunky low-poly facets!
  const n = g.getAttribute("normal"), acc = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = Math.round(p.getX(i) * 200) + "," + Math.round(p.getY(i) * 200) + "," + Math.round(p.getZ(i) * 200);
    let a = acc.get(key);
    if (!a) { a = [0, 0, 0]; acc.set(key, a); }
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
  }
  for (let i = 0; i < p.count; i++) {
    const key = Math.round(p.getX(i) * 200) + "," + Math.round(p.getY(i) * 200) + "," + Math.round(p.getZ(i) * 200);
    const a = acc.get(key), len = Math.hypot(a[0], a[1], a[2]) || 1;
    n.setXYZ(i, a[0] / len, a[1] / len, a[2] / len);
  }
  n.needsUpdate = true;
  return g;
}
function jaggedCone(n, seed) {
  const g = new T.ConeGeometry(1, 1, n * 2, 3), p = g.getAttribute("position"), step = Math.PI / n; seed = seed || 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const k = Math.round(Math.atan2(x, z) / step), tip = (k & 1) === 0, h = 0.5 - y;
    // Slightly fuller, softer stylized bough scallops instead of sharp paper-cone points
    const f = tip ? (1.02 + 0.08 * Math.sin(k * 2.7 + seed)) : 0.76;
    const bell = 1.0 + 0.10 * Math.sin(h * Math.PI);
    const dy = tip ? -0.09 * h * h : 0.04 * h;
    p.setXYZ(i, x * f * bell, y + dy, z * f * bell);
  }
  g.computeVertexNormals();
  return g;
}
/* gfx2 terrain (Martin 20:37): soft rolling hills on the valley floor between the play ground and the first ridge, in every
   world. Visual only, in the BACKGROUND scene (collision and the ground line live in the sim/fg and are untouched). Lumpy
   half-domes with baked base occlusion (darker at the foot, lighter crowns), tinted every frame by the live floor colour so
   time of day / world palette carry over. One instanced draw; low tier halves the count. */
let HILL_GEO = null;
function hillGeo() {
  if (HILL_GEO) return HILL_GEO;
  const g = lumpy(new T.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0.10, 5.5), p = g.getAttribute("position"), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const y = Math.max(0, p.getY(i));
    const patch = gfxNoise(p.getX(i) * 2.6, y * 1.4, p.getZ(i) * 2.6, 2.7);
    const k = 0.70 + 0.40 * Math.sqrt(y) + 0.08 * patch;
    c[i * 3] = k * (0.98 + 0.04 * y);
    c[i * 3 + 1] = k * 1.01;
    c[i * 3 + 2] = k * (0.92 - 0.03 * y);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(c, 3)); return (HILL_GEO = g);
}
function floorHills(G, seed) {
  const rnd = lcg(seed), items = [];
  // Forest Refinement V2: broader, softer rolling meadow swells & natural valley undulations (d = 120..800)
  for (let i = 0; i < 34; i++) {
    const band = i < 12 ? 0 : (i < 24 ? 1 : 2);
    const d = band === 0 ? (125 + rnd() * 175) : (band === 1 ? (300 + rnd() * 230) : (510 + rnd() * 280));
    const w = band === 0 ? (195 + rnd() * 220) : (band === 1 ? (260 + rnd() * 290) : (320 + rnd() * 340));
    const h = band === 0 ? (18 + rnd() * 22) : (band === 1 ? (32 + rnd() * 34) : (48 + rnd() * 44));
    items.push({ bx: rnd() * 3600, d, w, h, ds: 0.52 + rnd() * 0.34, c: 0.84 + rnd() * 0.26, r: rnd() * 6 });
  }
  const m = new T.InstancedMesh(hillGeo(), new T.MeshLambertMaterial({ vertexColors: true }), items.length); m.frustumCulled = false; m.name = "gfx3Hills"; G.add(m);
  items.forEach((it, k) => m.setColorAt(k, new T.Color(it.c, it.c, it.c * 0.97))); m.instanceColor.needsUpdate = true;
  const mm = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), pp = new T.Vector3(), sc = new T.Vector3();
  return (camx, gy, lo, floorCol) => { let n = 0; if (floorCol) m.material.color.copy(floorCol);
    items.forEach((it, k) => { if (lo && k % 2) return; e.set(0, it.r, 0); q.setFromEuler(e); pp.set(wrapX(it.bx, camx, 3600), -gy - 2.0, -it.d); sc.set(it.w, it.h, it.w * it.ds); mm.compose(pp, q, sc); m.setMatrixAt(n++, mm); });
    m.count = n; m.instanceMatrix.needsUpdate = true; };
}
/* gfx2 depth: one extra, very distant atmospheric range behind the farthest ridge in every world (paler, softer, mostly
   carried by fog) so the background reads as foreground / midground / background / far distance. Appended LAST to the
   ridge list so every index other code relies on (E.ridges[3], [4], the haze on [0]/[1]) is unchanged. */
function farRange(a) { const [P, cols, base, amp, depth, seed, c0, c1, snowAt, jag] = a;
  const C0 = new T.Color(c0).lerp(new T.Color(c1), 0.55).lerp(new T.Color("#DCE6F0"), 0.25), C1 = new T.Color(c1).lerp(new T.Color("#EEF3F8"), 0.3);
  return ridge(P * 1.37, Math.round(cols * 0.8), base + amp * 0.3, amp * 1.3, depth * 1.32, seed + 101, "#" + C0.getHexString(), "#" + C1.getHexString(), snowAt == null ? null : snowAt + amp * 0.3, jag); }
function shadeFoliage(geo, topAmt, underAmt, aoAmt) {
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const p = geo.getAttribute("position"), n = geo.getAttribute("normal"), c = geo.getAttribute("color");
  if (!c) return geo;
  let y0 = 1e9, y1 = -1e9, rMax = 1;
  for (let i = 0; i < p.count; i++) {
    if (!isFoliageVert(c.getX(i), c.getY(i), c.getZ(i))) continue;
    const y = p.getY(i), rad = Math.hypot(p.getX(i), p.getZ(i));
    if (y < y0) y0 = y; if (y > y1) y1 = y; if (rad > rMax) rMax = rad;
  }
  const yh = Math.max(0.001, y1 - y0);
  topAmt = topAmt == null ? 0.28 : topAmt;
  underAmt = underAmt == null ? 0.32 : underAmt;
  aoAmt = aoAmt == null ? 0.28 : aoAmt;
  for (let i = 0; i < p.count; i++) {
    let r = c.getX(i), g = c.getY(i), b = c.getZ(i);
    if (!isFoliageVert(r, g, b)) continue;
    const yn = (p.getY(i) - y0) / yh, ny = n.getY(i);
    const sun = sstep(ny * 0.65 + yn * 0.45);
    const under = sstep(-ny * 0.8 + (1 - yn) * 0.4);
    const ao = sstep(1 - Math.hypot(p.getX(i), p.getZ(i)) / rMax) * (1 - yn) * aoAmt;
    r = Math.max(0, Math.min(1, r * (1 + sun * topAmt * 0.95 - under * underAmt - ao)));
    g = Math.max(0, Math.min(1, g * (1 + sun * topAmt * 0.55 - under * underAmt * 0.85 - ao * 0.8)));
    b = Math.max(0, Math.min(1, b * (1 + sun * topAmt * 0.22 - under * underAmt * 0.4 - ao * 0.55)));
    c.setXYZ(i, r, g, b);
  }
  c.needsUpdate = true;
  return geo;
}
function todTint(S) {
  const L = window.DW_LIVING;
  if (!L || !L.levelAmbience || !S) return _todWhite;
  const a = L.levelAmbience(S.worldKey || "meadow", S.level || 0, ((S.level || 0) * 7919) >>> 0);
  const k = a && a.tod;
  if (k === "dawn") return _todDawn;
  if (k === "dusk") return _todDusk;
  if (k === "night") return _todNight;
  return _todWhite;
}
const _todWhite = new T.Color("#ffffff"), _todDawn = new T.Color("#FFE4C8"), _todDusk = new T.Color("#FFC8A8"), _todNight = new T.Color("#9AACC8");
function windSway() { return (window.R3D_ENV && R3D_ENV._ENV && R3D_ENV._ENV.sway) || 1; }
const M4 = () => new T.Matrix4();
function trs(x, y, z, rx, ry, rz, sx, sy, sz) { const m = M4(); m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz)); return m; }
/* tapered ellipsoid (torpedo): unit sphere, y/z shrink toward the rear */
function torpedo(seg, rings, L, H, W, taperRear, taperFront) {
  const g = new T.SphereGeometry(1, seg, rings), p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); const f = x < 0 ? 1 - taperRear * x * x : 1 - taperFront * x * x;
    p.setXYZ(i, x * L, p.getY(i) * H * f, p.getZ(i) * W * f); }
  g.computeVertexNormals(); return g;
}
/* AO:BEGIN – baked in Blender 4.5.16 LTS (character/blender/bake_tornis.py); [vertexCount, base64 bytes]. Regenerate with embed_ao.py */
const TORNIS_AO = {"body": [1812, "///////////7//fz/+/z////////////////////////////////////////////////////6/ff+//j2+er69Oz5+PP67PP8+8E79cE+/8E+wQA//8E+wQE///3/wT3//v7+/f3///7//P7//////v////////7///////////3/+v3+///////0/vj9//jh8uTx+eXq4e7k4fPALsAv7cABAgADAAAAAAABAAA7wTTBADD4+e778/D69/r48Pj//f/+/v////7///////v//vr99fL3wTX//v/++v/6//7///7t+vj5/Pfw7cAq9sAALsAuwAAAAAEBAAAAAAAAAgAuwAAAAAEm7+HywCD25Pnl4fj/+v77+f7+//z///74/cE/+sE3wDrAIfr//f/+/f/////////8/v/+///AO8A8/sAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAArwDbAADj46v3p9vz/+//6/v/+//3///7BO+n8++j92T7SATz////9/v/////////////////AP/7///7AAAAAPMAAAAAAAAAAAAAAAAAAADzAADz6wD/APf//+//8/////v/+///9//7///3UOME3+ME9wT/BPP///v/+/v/////////////////////////APvf9/vXAAAAANsAAADbAADb+wD/ANv7////////////////////////7//////7AN/z3//z+/P/9//////////////////////////////7///75/8A//8AAO8A3wAA7wAAAAAA++//6wD///////v/////////////////+///////9//////////////////////////////7////////+///////APsA//8AAAAAAAAAAAAAAAAA+wD/AAD///////v/////////////////////////////////////////////////////AP//AAD/AAD//wD///////////////////////v///v////////7///////7//v7////////////7/PP9xzT+/fj99Pr8/MA7/MA9+/b8wDb//v7//P////v///z7/sA/98A9/fr9wD3+/fv+/Pv8/sc9+cYmzQkPFg037/brxDXAOMA3+cAywAAAAAA++v/7wD/7/8A//8AAMcAxwAA5wDrAADr498U498YNMNcwzRYLHhUfEhU1xDjDCjnAPcA8/sAAACTAACX/wDbANPPAPvX+9PPAAAAAJcA6wDrAADzFN8o188kbERIRExIPHBYcJNQ5yDnKBzrAPv/////qwDfAPvnp98A478A46O/owC7AKPvp9v79wD/APv/JNcc4+ckbDybQFCfYKNQp3RU5ywEJCQA//f/+wD3v/sA++cAAJsAnwAAmwAAAAAA+8vzwwD3+/8A//8AKOMk3wAop1iAYFB4SFgsUDQwBCAUJBgU9wDzAATrAOsA8+sAAAAAAAAAAAAAAAAA8wDnAADnAPsA++sAKAAcAAwYTDwwPCw0GBQIEBAI4wgEAOMEAAAAAAAA4wAEBN8EFAgEGBAQPExIOEQsMCQgJBQUJBQYJBwoNDhAQFBcVFwsXAAwLDwINCgIDAgIEAgICAgABAgABAAQCAAQFAgAEAwENCgkKAggYFAATCwAHAAMAAgMABDLEAzPAATXBNPfAASHBOOLCADnAIvfBADXAOPTDAQMAMMIABwAGAwEBAC7BAiv8wD7AOP7///////70/v3///7+9P/2/v7+/v/+///APvn7/vnBAAEALcI3wDrAADn+/v79///////////////////////////////////9///+//7ANsA3+sA+wT7////////////////////+///AP//XOOjYJt4UHRIPEwQUBgISAgQUBRIWEx0WICfXKffl+uf48OfWHxMfHw8LEwkTDgcDBwMLBwQDCQAICgAHBAsDAAoJAwgEBQYSCBAJCBAeFB0ZFyH55u/m5/Dh6+Ap3SDNFgkVFQkDBwEFBQIBAQACAgAABQAFAQAEAAAAAAACAAEAAAAEAgcEAgYVCxEMCRUt5t0cGRcKCQgKCwgCBwQJCAMAAgECAgEAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAABAgIBAQIHBAkDAwgKCQkIBwoBAQIAAQABAgECAgEBAD7BAD7AAD7AP//AAD7APf3AAD/APv/AAD/APv/AAAAAP8ACAgEAAQICAQEAAwEAAQEAAQAAAAEBAQE/wD/AAD/////////////////////////////////AP8A//8AAAQAAAAACAAABAAEAAD/AAD//wD/////////////////AP//AAD/AAD7AAD7AAD3AAD7AAjzFAz7BAD3AAgEAAAAEAAEIBAMIBAADBgE"], "wingL": [228, "FO8w8+soKHjT13jbALu3AEi703Rw08uA7//v///zz9v//9v/z///09P//8fH//vH///////////////////////7///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////7////////////////////////////////////////////////////////////////fDwcgJs0////+/vz"], "wingR": [228, "DDTX00DDCO8o7+80SL+/SMNI03Rwz2TT18v//8v/8//z///v0///0//X/8fT/8v/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////n1BEhzCn////////"], "tail": [72, "GP8g//8gCAz//wzfHP//IBz/vwQcu58Eh4OHh0iH/8fP///DCOsI2/8IHBz//xz/AL+jABC//yQg//8kg4tch4+Hv///t9f/"]};
/* AO:END */
/* apply baked AO to a non-indexed vertex-coloured geometry (colour × (0.62 + 0.38·AO)); skipped if the vertex count does not match */
function applyAO(g, key) { const e = TORNIS_AO[key], C = g.getAttribute("color"); if (!e || !C || C.count !== e[0]) return false;
  const b = atob(e[1]); for (let i = 0; i < C.count; i++) { const k = 0.62 + 0.38 * b.charCodeAt(i) / 255; C.setXYZ(i, C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k); } C.needsUpdate = true; return true; }
const MAT = new Map();
function vc(kind) { // vertex-coloured shared materials
  if (!MAT.has(kind)) MAT.set(kind, kind === "basic" ? new T.MeshBasicMaterial({ vertexColors: true }) :
    kind === "lamD" ? new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }) : new T.MeshLambertMaterial({ vertexColors: true }));
  return MAT.get(kind);
}
function lam(hex, extra) { const k = "L" + hex + (extra ? JSON.stringify(extra) : ""); if (!MAT.has(k)) MAT.set(k, new T.MeshLambertMaterial(Object.assign({ color: new T.Color(hex) }, extra || {}))); return MAT.get(k); }
function basic(hex, extra) { const k = "B" + hex + (extra ? JSON.stringify(extra) : ""); if (!MAT.has(k)) MAT.set(k, new T.MeshBasicMaterial(Object.assign({ color: new T.Color(hex) }, extra || {}))); return MAT.get(k); }
/* inverted-hull ink outline: normals pushed out in the vertex shader, one program per width */
function hullMat(w, col) {
  const k = "H" + w + "|" + (col || INK);
  if (!MAT.has(k)) { const m = new T.MeshBasicMaterial({ color: new T.Color(col == null ? INK : col), side: T.BackSide });
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = vec3(position) + normal * " + w.toFixed(3) + ";"); };
    m.customProgramCacheKey = () => "dwhull" + w.toFixed(3); MAT.set(k, m); }
  return MAT.get(k);
}
/* wing material: Lambert × vertex colour, emissive = 0.55 × vertex colour (self-lit underside) – lets wing items merge into the wing mesh */
function wingVC() { if (!MAT.has("wingVC")) { const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: new T.Color(0.55, 0.55, 0.55) });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = emissive * vColor.rgb;"); };
  m.customProgramCacheKey = () => "dwwingvc"; MAT.set("wingVC", m); } return MAT.get("wingVC"); }
/* reverse triangle winding of a non-indexed geometry (needed after a mirroring transform so the BackSide ink hull stays behind) */
function flipWinding(g) { for (const k of ["position", "normal", "color"]) { const a = g.getAttribute(k); if (!a) continue; const v = a.array;
  for (let i = 0; i < v.length; i += 9) for (let j = 0; j < 3; j++) { const t = v[i + 3 + j]; v[i + 3 + j] = v[i + 6 + j]; v[i + 6 + j] = t; } a.needsUpdate = true; } return g; }
function withHull(geo, mat, w, parent, name) {
  const g = new T.Group(); if (name) g.name = name; const m = new T.Mesh(geo, mat); g.add(m);
  const h = new T.Mesh(geo, hullMat(w)); h.userData.hull = true; g.add(h); parent.add(g); return { g, m, h };
}

/* ============================================================
   1. TORNIS – COMMON SWIFT. Units = game px, origin = hitbox centre (r = 11), +x forward, y up, z = near side.
   Silhouette follows the original 2D drawing (identity.js, × 0.84): body ±20, beak tip ≈ 24.8, fork ≈ −31,
   near-wing tip far back-up. Variant A = sickle swift (recommended); B = mascot swift (bigger head/eyes).
   ============================================================ */
const PLANS = {
  tornisA: { kind: "swift", L: 20.5, H: 8.6, W: 7.8, tr: 0.62, tf: 0.18, headR: 7.4, head: [12.6, 1.8], eyeR: 3.7, eyeK: 0.62, beak: 4.6,
    span: 46, chordRoot: 10.5, sickle: 1.0, tailL: 15, fork: 0.62, tailSpread: 7.5, throat: true, brow: 0.18, anat: { elbow: 0.32, wrist: 0.58, primaries: 4, fLen: 0.7, fWid: 0.22, fanBack: 0.35 } },
  glod: { kind: "robin", L: 17.5, H: 11, W: 10.5, tr: 0.3, tf: 0.12, headR: 9, head: [11, 3.4], eyeR: 3.6, eyeK: 0.6, beak: 4.2,
    span: 30, chordRoot: 14, sickle: 0.1, tailL: 10, fork: 0.15, tailSpread: 5, throat: false, brow: 0.1, anat: { elbow: 0.4, wrist: 0.66, primaries: 5, fLen: 0.8, fWid: 0.24, fanBack: 0.65 } },
  frost: { kind: "tern", L: 21, H: 7.6, W: 7.2, tr: 0.7, tf: 0.15, headR: 6.6, head: [13, 1.6], eyeR: 3.0, eyeK: 0.6, beak: 7.5,
    span: 48, chordRoot: 9, sickle: 0.45, tailL: 21, fork: 0.85, tailSpread: 9, throat: false, brow: 0.05, anat: { elbow: 0.36, wrist: 0.62, primaries: 4, fLen: 0.8, fWid: 0.22, fanBack: 0.5 } },
  /* t264u / t265u species plans. All stay inside the existing arcade bounds (beak tip <= 27 px, hitbox r = 11). */
  rodhake: { kind: "robin", L: 16.8, H: 11.2, W: 10.6, tr: 0.28, tf: 0.12, headR: 8.6, head: [10.6, 3.2], eyeR: 3.5, eyeK: 0.62, beak: 3.6,
    span: 29, chordRoot: 13.5, sickle: 0.08, tailL: 9.5, fork: 0.12, tailSpread: 5.4, throat: false, brow: 0.12, beakStyle: "short",
    feat: { breast: true }, anat: { elbow: 0.42, wrist: 0.66, primaries: 5, fLen: 0.78, fWid: 0.24, fanBack: 0.66 } },
  kungsfiskare: { kind: "kingfisher", L: 17.2, H: 10.2, W: 10.0, tr: 0.35, tf: 0.14, headR: 8.4, head: [11.2, 2.4], eyeR: 3.4, eyeK: 0.64, beak: 8.2,
    span: 28, chordRoot: 12, sickle: 0.12, tailL: 8, fork: 0.08, tailSpread: 4.2, throat: false, brow: 0.16, beakStyle: "needle",
    feat: {}, anat: { elbow: 0.4, wrist: 0.64, primaries: 5, fLen: 0.72, fWid: 0.26, fanBack: 0.6 } },
  lunnefagel: { kind: "puffin", L: 16.4, H: 11.4, W: 11.0, tr: 0.26, tf: 0.12, headR: 8.2, head: [10.4, 3.0], eyeR: 3.3, eyeK: 0.66, beak: 5.8,
    span: 30, chordRoot: 13, sickle: 0.06, tailL: 7.5, fork: 0.1, tailSpread: 5, throat: false, brow: 0.08, beakStyle: "puffin",
    feat: { cheek: true }, anat: { elbow: 0.42, wrist: 0.66, primaries: 5, fLen: 0.74, fWid: 0.26, fanBack: 0.62 } },
  papegoja: { kind: "parrot", L: 17.0, H: 11.0, W: 10.8, tr: 0.3, tf: 0.13, headR: 8.8, head: [10.8, 3.1], eyeR: 3.5, eyeK: 0.6, beak: 5.2,
    span: 32, chordRoot: 13.5, sickle: 0.18, tailL: 12, fork: 0.2, tailSpread: 4.4, throat: false, brow: 0.1, beakStyle: "hook",
    feat: { cheek: true }, anat: { elbow: 0.4, wrist: 0.65, primaries: 5, fLen: 0.82, fWid: 0.24, fanBack: 0.58 } },
  kolibri: { kind: "hummingbird", L: 14.2, H: 8.0, W: 7.4, tr: 0.4, tf: 0.16, headR: 6.2, head: [10.8, 1.8], eyeR: 2.6, eyeK: 0.58, beak: 8.6,
    span: 22, chordRoot: 8, sickle: 0.2, tailL: 8, fork: 0.55, tailSpread: 5, throat: true, brow: 0.06, beakStyle: "needle",
    feat: {}, anat: { elbow: 0.34, wrist: 0.6, primaries: 4, fLen: 0.62, fWid: 0.2, fanBack: 0.45 } },
  flamingo: { kind: "flamingo", L: 16.0, H: 9.2, W: 7.6, tr: 0.45, tf: 0.16, headR: 5.8, head: [12.2, 4.6], eyeR: 2.6, eyeK: 0.58, beak: 5.4,
    span: 34, chordRoot: 10, sickle: 0.22, tailL: 9, fork: 0.12, tailSpread: 4.2, throat: false, brow: 0.04, beakStyle: "down",
    feat: { longNeck: true }, anat: { elbow: 0.38, wrist: 0.64, primaries: 5, fLen: 0.86, fWid: 0.2, fanBack: 0.5 } },
  uggla: { kind: "owl", L: 16.5, H: 12.0, W: 11.6, tr: 0.22, tf: 0.12, headR: 9.6, head: [9.6, 3.8], eyeR: 4.6, eyeK: 0.7, beak: 3.2,
    span: 34, chordRoot: 14, sickle: 0.05, tailL: 8, fork: 0.05, tailSpread: 6.2, throat: false, brow: 0.22, beakStyle: "short", tailStyle: "fan",
    feat: { tufts: true }, anat: { elbow: 0.44, wrist: 0.68, primaries: 6, fLen: 0.8, fWid: 0.28, fanBack: 0.7 } },
  kristalluggla: { kind: "owl", L: 16.5, H: 12.0, W: 11.6, tr: 0.22, tf: 0.12, headR: 9.6, head: [9.6, 3.8], eyeR: 4.6, eyeK: 0.7, beak: 3.2,
    span: 34, chordRoot: 14, sickle: 0.05, tailL: 8, fork: 0.05, tailSpread: 6.2, throat: false, brow: 0.22, beakStyle: "short", tailStyle: "fan",
    feat: { tufts: true, crystals: true }, anat: { elbow: 0.44, wrist: 0.68, primaries: 6, fLen: 0.8, fWid: 0.28, fanBack: 0.7 } },
  skuggkraka: { kind: "crow", L: 18.4, H: 9.0, W: 8.6, tr: 0.5, tf: 0.16, headR: 7.2, head: [11.6, 2.0], eyeR: 2.8, eyeK: 0.58, beak: 5.6,
    span: 36, chordRoot: 11, sickle: 0.35, tailL: 13, fork: 0.18, tailSpread: 5.2, throat: false, brow: 0.2, beakStyle: "hook", tailStyle: "ragged",
    feat: {}, anat: { elbow: 0.36, wrist: 0.62, primaries: 5, fLen: 0.9, fWid: 0.22, fanBack: 0.48 } },
  kungsorn: { kind: "eagle", L: 19.0, H: 10.4, W: 10.2, tr: 0.4, tf: 0.14, headR: 7.8, head: [11.8, 2.6], eyeR: 3.2, eyeK: 0.6, beak: 5.8,
    span: 42, chordRoot: 13, sickle: 0.28, tailL: 12, fork: 0.1, tailSpread: 6.4, throat: false, brow: 0.24, beakStyle: "hook", tailStyle: "fan",
    feat: { browRidge: true }, anat: { elbow: 0.38, wrist: 0.64, primaries: 6, fLen: 1.02, fWid: 0.24, fanBack: 0.55 } },
  havsorn: { kind: "eagle", L: 19.4, H: 10.6, W: 10.4, tr: 0.42, tf: 0.14, headR: 8.0, head: [12.0, 2.5], eyeR: 3.2, eyeK: 0.6, beak: 6.2,
    span: 43, chordRoot: 13.2, sickle: 0.26, tailL: 12.5, fork: 0.08, tailSpread: 6.8, throat: false, brow: 0.22, beakStyle: "hook", tailStyle: "fan",
    feat: { browRidge: true, whiteTail: true }, anat: { elbow: 0.38, wrist: 0.64, primaries: 6, fLen: 1.04, fWid: 0.25, fanBack: 0.55 } },
  gripfagel: { kind: "griffin", L: 19.2, H: 11.0, W: 10.6, tr: 0.38, tf: 0.14, headR: 8.0, head: [11.6, 2.8], eyeR: 3.3, eyeK: 0.6, beak: 5.8,
    span: 42, chordRoot: 13.4, sickle: 0.24, tailL: 12, fork: 0.12, tailSpread: 6, throat: false, brow: 0.2, beakStyle: "hook",
    feat: { tufts: true, ruff: true, browRidge: true }, anat: { elbow: 0.38, wrist: 0.64, primaries: 6, fLen: 1.0, fWid: 0.26, fanBack: 0.58 } },
  tunderfagel: { kind: "thunder", L: 19.6, H: 9.2, W: 8.4, tr: 0.55, tf: 0.16, headR: 7.2, head: [12.2, 2.0], eyeR: 3.2, eyeK: 0.6, beak: 5.0,
    span: 44, chordRoot: 11, sickle: 0.55, tailL: 15, fork: 0.5, tailSpread: 7, throat: false, brow: 0.14, beakStyle: "hook",
    feat: { crest: true, lightning: true }, anat: { elbow: 0.34, wrist: 0.6, primaries: 5, fLen: 0.95, fWid: 0.2, fanBack: 0.4 } },
  draktrana: { kind: "dragoncrane", L: 18.0, H: 9.0, W: 8.0, tr: 0.5, tf: 0.16, headR: 6.4, head: [12.4, 4.2], eyeR: 2.8, eyeK: 0.58, beak: 5.6,
    span: 40, chordRoot: 11, sickle: 0.3, tailL: 14, fork: 0.22, tailSpread: 5.6, throat: false, brow: 0.1, beakStyle: "hook",
    feat: { longNeck: true, horns: true }, anat: { elbow: 0.36, wrist: 0.62, primaries: 5, fLen: 0.95, fWid: 0.22, fanBack: 0.48 } },
  regnbagsparadis: { kind: "paradise", L: 16.8, H: 9.4, W: 8.2, tr: 0.4, tf: 0.15, headR: 7.0, head: [11.0, 2.4], eyeR: 3.0, eyeK: 0.6, beak: 4.4,
    span: 32, chordRoot: 11, sickle: 0.25, tailL: 16, fork: 0.7, tailSpread: 8, throat: true, brow: 0.08, beakStyle: "short", tailStyle: "plumes",
    feat: { crest: true }, anat: { elbow: 0.36, wrist: 0.62, primaries: 5, fLen: 0.88, fWid: 0.22, fanBack: 0.52 } },
  fenix: { kind: "phoenix", L: 18.6, H: 9.8, W: 9.0, tr: 0.48, tf: 0.15, headR: 7.4, head: [12.0, 2.4], eyeR: 3.2, eyeK: 0.6, beak: 5.0,
    span: 40, chordRoot: 12, sickle: 0.4, tailL: 16, fork: 0.55, tailSpread: 7.4, throat: true, brow: 0.12, beakStyle: "hook", tailStyle: "fire",
    feat: { crest: true, fire: true }, anat: { elbow: 0.36, wrist: 0.62, primaries: 6, fLen: 0.98, fWid: 0.22, fanBack: 0.5 } },
  isfagel: { kind: "phoenix", L: 18.6, H: 9.8, W: 9.0, tr: 0.48, tf: 0.15, headR: 7.4, head: [12.0, 2.4], eyeR: 3.2, eyeK: 0.6, beak: 5.0,
    span: 40, chordRoot: 12, sickle: 0.4, tailL: 16, fork: 0.55, tailSpread: 7.4, throat: true, brow: 0.12, beakStyle: "hook", tailStyle: "ice",
    feat: { crest: true, ice: true, crystals: true }, anat: { elbow: 0.36, wrist: 0.62, primaries: 6, fLen: 0.98, fWid: 0.22, fanBack: 0.5 } },
  stjarnfagel: { kind: "star", L: 18.0, H: 9.4, W: 8.6, tr: 0.5, tf: 0.16, headR: 7.2, head: [11.8, 2.2], eyeR: 3.1, eyeK: 0.6, beak: 4.6,
    span: 38, chordRoot: 11.5, sickle: 0.38, tailL: 15, fork: 0.6, tailSpread: 7, throat: true, brow: 0.1, beakStyle: "short", tailStyle: "star",
    feat: { crest: true, stars: true }, anat: { elbow: 0.36, wrist: 0.62, primaries: 5, fLen: 0.92, fWid: 0.22, fanBack: 0.48 } }
};
const BIRD_PLAN = { tornis: "tornisA", sunny: "tornisA", guld: "tornisA", natt: "tornisA",
  neon: "tornisA", kosmos: "tornisA", lagoon: "tornisA", ang: "tornisA", glod: "glod", frost: "frost",
  atelier: "tornisA", solglimt: "tornisA", havsbris: "tornisA", ember: "tornisA", lonn: "tornisA", polar: "tornisA",
  rodhake: "rodhake", rodhake_sno: "rodhake", rodhake_skymning: "rodhake",
  kungsfiskare: "kungsfiskare", kungsfiskare_jade: "kungsfiskare", kungsfiskare_sol: "kungsfiskare",
  lunnefagel: "lunnefagel", lunnefagel_skymning: "lunnefagel", lunnefagel_is: "lunnefagel",
  papegoja: "papegoja", papegoja_solros: "papegoja", papegoja_natt: "papegoja",
  kolibri: "kolibri", kolibri_rubin: "kolibri", kolibri_smaragd: "kolibri",
  flamingo: "flamingo", flamingo_korall: "flamingo", flamingo_skymning: "flamingo",
  uggla: "uggla", uggla_sno: "uggla", uggla_skogsbrun: "uggla",
  kristalluggla: "kristalluggla", kristalluggla_ametist: "kristalluggla", kristalluggla_is: "kristalluggla",
  skuggkraka: "skuggkraka", skuggkraka_mane: "skuggkraka", skuggkraka_ember: "skuggkraka",
  kungsorn: "kungsorn", kungsorn_sol: "kungsorn", kungsorn_berg: "kungsorn",
  havsorn: "havsorn", havsorn_storm: "havsorn", havsorn_midnatt: "havsorn",
  gripfagel: "gripfagel", gripfagel_sand: "gripfagel", gripfagel_sol: "gripfagel",
  tunderfagel: "tunderfagel", tunderfagel_natt: "tunderfagel", tunderfagel_sol: "tunderfagel",
  draktrana: "draktrana", draktrana_ember: "draktrana", draktrana_sjon: "draktrana",
  regnbagsparadis: "regnbagsparadis", regnbagsparadis_skymning: "regnbagsparadis", regnbagsparadis_natt: "regnbagsparadis",
  fenix: "fenix", isfagel: "isfagel", stjarnfagel: "stjarnfagel" };

function wingOutline(p) {
  const S = p.span, c = p.chordRoot, k = p.sickle;
  // leading edge: shoulder → bows forward → sweeps back to a sharp tip; trailing edge: concave sickle
  const tip = [-S * (0.45 + 0.3 * k), S];
  const lead = bez([c * 0.45, 0], [c * 0.6 + 2 * k, S * 0.32], [-S * (0.08 + 0.12 * k), S * 0.82], tip, 9);
  const trail = bez([-c * 0.55, 0], [-c * 0.7, S * 0.28], [-S * (0.2 + 0.25 * k), S * (0.62 + 0.1 * k)], tip, 9);
  return { lead, trail };
}
/* ---------- B-12 wing anatomy: joints (shoulder → elbow → wrist) and primary feathers, in the 2D outline space (x = chord, y = span) ---------- */
function edgeAt(poly, u) { for (let i = 0; i < poly.length - 1; i++) { const a = poly[i], b = poly[i + 1]; if (u <= b[1] || i === poly.length - 2) { const k = (u - a[1]) / ((b[1] - a[1]) || 1); return [a[0] + (b[0] - a[0]) * k, u, b[0] - a[0], b[1] - a[1]]; } } return poly[poly.length - 1]; }
function wingJoints(p, lead, trail) { const S = p.span, A = p.anat || {}, uE = S * (A.elbow || 0.36), uW = S * (A.wrist || 0.64);
  const mid = u => (edgeAt(lead, u)[0] + edgeAt(trail, u)[0]) / 2; return { uE, uW, xE: mid(uE), xW: mid(uW), dE: S * 0.07, dW: S * 0.06 }; }
function featherSpec(p, lead, trail) { const A = p.anat || {}, n = A.primaries || 4, S = p.span, out = [];
  for (let k = 0; k < n; k++) { const u = S * (0.6 + 0.36 * k / Math.max(1, n - 1)), te = edgeAt(trail, u), le = edgeAt(lead, u), chord = Math.max(2.5, le[0] - te[0]);
    const tl = Math.hypot(te[2], te[3]) || 1, tx = te[2] / tl, ty = te[3] / tl, back = A.fanBack == null ? 0.55 : A.fanBack; // edge direction rotated toward the trailing side
    let dx = tx * (1 - back) - back, dy = ty * (1 - back) + 0.15 * back; const dl = Math.hypot(dx, dy); dx /= dl; dy /= dl;
    const L = chord * (A.fLen || 0.75) * (1 - 0.25 * k / n) + 2, w = chord * (A.fWid || 0.26) + 0.8;
    out.push({ root: [te[0] + chord * 0.12, u], dir: [dx, dy], L, w, u }); }
  return out; }
function featherGeo(f, k, col, mirror) { const [rx, ry] = f.root, [dx, dy] = f.dir, px = -dy, py = dx, L = f.L, w = f.w;
  const a0 = [rx - dx * L * 0.35 + px * w / 2, ry - dy * L * 0.35 + py * w / 2], b0 = [rx - dx * L * 0.35 - px * w / 2, ry - dy * L * 0.35 - py * w / 2], tip = [rx + dx * L * 0.65, ry + dy * L * 0.65];
  const c = new T.Color(col).multiplyScalar(0.84 - 0.03 * k);
  const g = slabPart([a0, tip], [b0, tip], 0.6, trs(0, 0, -0.35 - 0.12 * k), "#" + c.getHexString()); g.rotateX(Math.PI / 2); if (mirror) { g.scale(1, 1, -1); flipWinding(g); } return g; }

/* ============================================================
   SPECIES SHAPES (t261u quality pass): every species must read as a black silhouette alone.
   Per-plan overrides (SHAPE) tune the shared body; speciesParts() adds the species-defining geometry (beaks, necks, crests,
   tails, face discs, brows, legs) as ONE extra vertex-coloured mesh. Render-only: hitbox stays r = 11 (sim-core).
   vis.s = visual scale on the menu perch / shop, vis.play = in-flight visual scale (kept close to 1 so the bird keeps covering its
   hitbox and the beak tip stays inside the 27 px envelope). perch = per-species seat (pitch, leg length, one leg tucked).
   ============================================================ */
const SHAPE = {
  rodhake: { vis: { s: 0.86, play: 0.98 }, beakStyle: "none", perch: { pitch: 0.55 }, tailTilt: 0.55 },
  kungsfiskare: { vis: { s: 0.84, play: 0.98 }, beakStyle: "none", headR: 9.4, head: [10.8, 2.8], L: 15.6, beak: 12.5, tailL: 6, perch: { pitch: 0.5, leg: 2.4 } },
  lunnefagel: { vis: { s: 0.9, play: 1 }, beakStyle: "none", headCol: 0, headS: [1, 1.04, 0.96], perch: { pitch: 0.78 }, tailL: 5.5 },
  papegoja: { vis: { s: 1, play: 1 }, beakStyle: "parrot", tailL: 21, fork: 0.02, tailSpread: 3.2, tailPlate: 3.4, tailTilt: -0.25, perch: { pitch: 0.7 } },
  kolibri: { vis: { s: 0.56, play: 0.86 }, beakStyle: "none", beak: 11, perch: { pitch: 0.55, leg: 1.6 } },
  flamingo: { vis: { s: 0.88, play: 0.96 }, head: [13.2, 15.4], headR: 4.8, beakStyle: "flamingo", beak: 6.2, tailL: 6, perch: { pitch: 0.18, leg: 17, oneLeg: true } },
  uggla: { vis: { s: 1.06, play: 1 }, head: [8.2, 6.4], headR: 10.2, headS: [0.86, 0.92, 1.08], eyeR: 4.4, eyeK: 0.42, eyeFwd: 1, irisCol: 5, beakStyle: "owl",
    tailL: 6, perch: { pitch: 1.05, leg: 2.6 } },
  kristalluggla: { vis: { s: 1.06, play: 1 }, head: [8.2, 6.4], headR: 10.2, headS: [0.86, 0.92, 1.08], eyeR: 4.4, eyeK: 0.42, eyeFwd: 1, irisCol: 6, beakStyle: "owl",
    tailL: 6, perch: { pitch: 1.05, leg: 2.6 } },
  skuggkraka: { vis: { s: 1.02, play: 1 }, L: 19.4, H: 8.2, W: 7.6, headR: 6.8, head: [12.4, 2.4], headS: [1.16, 0.86, 0.9], beakStyle: "crow", beak: 7.4,
    tailL: 15, fork: -0.25, tailSpread: 4.2, perch: { pitch: 0.48 } },
  kungsorn: { vis: { s: 1.3, play: 1.06 }, beakStyle: "eagle", W: 11.4, headS: [1.08, 0.94, 1], irisCol: "#C88A1A", tailL: 12, fork: -0.1, perch: { pitch: 0.82, leg: 3.8 } },
  havsorn: { vis: { s: 1.34, play: 1.06 }, beakStyle: "eagle", W: 11.6, headCol: "#F4F1E6", headS: [1.08, 0.94, 1], irisCol: "#E0B020", tailL: 11, fork: -0.3, tailCol: "#F4F1E6",
    perch: { pitch: 0.82, leg: 3.8 } },
  gripfagel: { vis: { s: 1.3, play: 1.04 }, beakStyle: "eagle", L: 20.5, H: 11.8, W: 11.4, head: [12.6, 4.2], headCol: "#F6EEDC", irisCol: "#E0A020", tailL: 4, perch: { pitch: 0.4, leg: 3 } },
  tunderfagel: { vis: { s: 1.2, play: 1.04 }, beakStyle: "eagle", tailL: 7, perch: { pitch: 0.7 } },
  draktrana: { vis: { s: 1.06, play: 0.98 }, head: [12.8, 11.4], headR: 5.6, beakStyle: "dagger", beak: 7.6, tailL: 6, perch: { pitch: 0.24, leg: 13 } },
  regnbagsparadis: { vis: { s: 1, play: 1 }, tailL: 8, perch: { pitch: 0.7 } },
  fenix: { vis: { s: 1.18, play: 1.02 }, beakStyle: "eagle", tailL: 7, perch: { pitch: 0.7 } },
  isfagel: { vis: { s: 1.16, play: 1.02 }, beakStyle: "eagle", tailL: 7, perch: { pitch: 0.7 } },
  stjarnfagel: { vis: { s: 1.1, play: 1 }, beakStyle: "none", tailL: 7, perch: { pitch: 0.7 } }
};
for (const id in SHAPE) if (PLANS[id]) Object.assign(PLANS[id], SHAPE[id]);
const VIS_PLAY_MIN = 0.85, VIS_PLAY_MAX = 1.08; // in-flight visual scale clamp (readability of the r = 11 hitbox)
function visScale(planId, where) { const p = PLANS[planId], v = p && p.vis; if (!v) return 1; return where === "play" ? Math.min(VIS_PLAY_MAX, Math.max(VIS_PLAY_MIN, v.play || 1)) : (v.s || 1); }

/* ---- geometry helpers (all vertex coloured, merged into one mesh per bird) ---- */
const _spUp = new T.Vector3(0, 1, 0), _spQ = new T.Quaternion(), _spA = new T.Vector3(), _spB = new T.Vector3();
function sEll(x, y, z, sx, sy, sz, col, rx, ry, rz, seg) { return part(new T.SphereGeometry(1, seg ? seg[0] : 7, seg ? seg[1] : 5), trs(x, y, z, rx || 0, ry || 0, rz || 0, sx, sy, sz), col); }
function sCone(x, y, z, r, h, col, rx, ry, rz, n) { return part(new T.ConeGeometry(r, h, n || 5), trs(x, y, z, rx || 0, ry || 0, rz || 0), col); }
/* cone from point a pointing to point b (base radius r at a) */
function sSpike(a, b, r, col, n) { _spA.set(a[0], a[1], a[2]); _spB.set(b[0], b[1], b[2]); const d = _spB.clone().sub(_spA), L = d.length() || 0.01; _spQ.setFromUnitVectors(_spUp, d.normalize());
  const m = new T.Matrix4().compose(_spA.clone().addScaledVector(d, L / 2), _spQ, new T.Vector3(1, 1, 1)), g = part(new T.ConeGeometry(r, L, n || 5), m, col); if (r < 1.3) g.userData.thin = true; return g; }
/* tube along points (tapered radius r0 → r1), one open cylinder per segment + small joint balls */
function sTube(pts, r0, r1, col, sides) { const out = [], n = pts.length - 1;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[i + 1]; _spA.set(a[0], a[1], a[2]); _spB.set(b[0], b[1], b[2]); const d = _spB.clone().sub(_spA), L = d.length() || 0.01;
    _spQ.setFromUnitVectors(_spUp, d.clone().normalize()); const ra = r0 + (r1 - r0) * i / n, rb = r0 + (r1 - r0) * (i + 1) / n;
    out.push(part(new T.CylinderGeometry(rb, ra, L, sides || 6, 1, true), new T.Matrix4().compose(_spA.clone().addScaledVector(d, 0.5), _spQ, new T.Vector3(1, 1, 1)), col));
    if (i < n - 1 && rb > 1.2) out.push(part(new T.SphereGeometry(rb, 5, 3), trs(b[0], b[1], b[2]), col)); }
  if (r0 < 1.4) for (const g of out) g.userData.thin = true;
  return out; }
/* flat ribbon in the x-y plane: centreline pts [[x,y],...], width w0 → w1, thickness d, at depth z (double-sided material) */
function sRibbon(pts, w0, w1, d, col, z, rx, ry) { const lead = [], trail = [], n = pts.length - 1;
  for (let i = 0; i <= n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const w = (w0 + (w1 - w0) * i / n) / 2; lead.push([pts[i][0] - ty * w, pts[i][1] + tx * w]); trail.push([pts[i][0] + ty * w, pts[i][1] - tx * w]); }
  const g = slabPart(lead, trail, d, trs(0, 0, z || 0, rx || 0, ry || 0, 0), col); g.userData.thin = true; return g; } // thin = no ink hull (perf)
/* wavy flame tongue: centreline from base along an arc with a sine wobble, wide base → pointed tip */
function sFlame(x, y, len, ang, w, col, z, wob, ph, ry) { const pts = []; for (let i = 0; i <= 4; i++) { const u = i / 4, a = ang + Math.sin(u * 5.5 + (ph || 0)) * (wob || 0.18) * u;
    pts.push([x + Math.cos(a) * len * u, y + Math.sin(a) * len * u + Math.sin(u * Math.PI) * len * 0.06]); }
  return sRibbon(pts, w, 0.05, 0.7, col, z, 0, ry || 0); }
const sBez = (p0, p1, p2, p3, n) => bez(p0, p1, p2, p3, n);
function sStar(x, y, z, r, col) { const out = []; for (let i = 0; i < 5; i++) { const a = Math.PI / 2 + i * Math.PI * 2 / 5; out.push(sSpike([x, y, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], r * 0.32, col, 4)); } return out; }

/* species-defining geometry. Units = game px, rig space (+x forward, y up, z near side). */
function speciesParts(p, pal, planId) {
  const [body, dark, wing, far, belly, acc, iris] = pal, out = [], hx = p.head[0], hy = p.head[1], hR = p.headR, push = a => { if (Array.isArray(a)) out.push(...a); else out.push(a); };
  const Y = "#F2C230", Yd = "#C8901A", BL = "#1A1433";
  const hookBeak = (len, deep, col, colTip) => { // raptor beak: deep base, upper mandible curving down into a hook (side profile reads)
    const bx = hx + hR * 0.78, by = hy - hR * 0.12;
    const up = sBez([0, deep * 0.55], [len * 0.55, deep * 0.62], [len * 1.02, deep * 0.2], [len * 0.9, -deep * 0.55], 5), lo = sBez([0, -deep * 0.5], [len * 0.4, -deep * 0.42], [len * 0.7, -deep * 0.3], [len * 0.86, -deep * 0.5], 5);
    push(slabPart(up.map(q => [bx + q[0], by + q[1]]), lo.map(q => [bx + q[0], by + q[1]]), hR * 0.42, null, col));
    push(sCone(bx + len * 0.88, by - deep * 0.42, 0, hR * 0.1, deep * 0.5, colTip || col, 0, 0, Math.PI - 0.35, 4));
    push(sEll(bx - 0.2, by + deep * 0.05, 0, deep * 0.35, deep * 0.5, hR * 0.32, colTip === BL ? col : Yd, 0, 0, 0, [5, 4])); // cere
  };
  const brows = (col, k) => { for (const z of [1, -1]) push(slabPart([[hx - hR * 0.1, hy + hR * 0.5], [hx + hR * 0.9, hy + hR * 0.28]], [[hx - hR * 0.1, hy + hR * 0.18], [hx + hR * 0.92, hy + hR * 0.08]], hR * 0.34 * (k || 1), trs(0, 0, z * hR * 0.6), col)); };
  const tufts = (col, h, spread) => { for (const z of [1, -1]) push(sSpike([hx - hR * 0.1, hy + hR * 0.6, z * hR * (spread || 0.55)], [hx - hR * 0.35, hy + hR * 0.6 + h, z * hR * ((spread || 0.55) + 0.28)], hR * 0.26, col, 4)); };
  switch (planId) {
    case "rodhake": { // round robin: orange-red face + breast, thin beak, cocked tail (shape from SHAPE)
      push(sEll(hx + hR * 0.35, hy - hR * 0.25, 0, hR * 0.72, hR * 0.8, hR * 0.86, acc));
      push(sEll(3.4, -p.H * 0.12, 0, p.L * 0.44, p.H * 0.58, p.W * 0.86, acc));
      push(sCone(hx + hR * 0.98, hy - hR * 0.15, 0, hR * 0.16, p.beak, dark, 0, 0, -Math.PI / 2, 5));
      break; }
    case "kungsfiskare": { // big head, long dagger beak, stubby tail
      push(sCone(hx + hR * 0.8 + p.beak * 0.5, hy - hR * 0.2, 0, hR * 0.3, p.beak, BL, 0, 0, -Math.PI / 2, 6));
      push(sEll(hx + hR * 0.2, hy - hR * 0.42, 0, hR * 0.55, hR * 0.32, hR * 0.95, belly)); // orange cheek band
      push(sEll(hx - hR * 0.1, hy - hR * 0.1, 0, hR * 0.28, hR * 0.22, hR * 1.02, "#FFFFFF")); // white neck flash
      break; }
    case "lunnefagel": { // tuxedo: black back/hood, white face + chest; big striped triangular beak
      push(sEll(hx + hR * 0.42, hy - hR * 0.05, 0, hR * 0.62, hR * 0.72, hR * 0.88, "#F6F4EE"));        // white face disc
      push(sEll(4, -p.H * 0.18, 0, p.L * 0.42, p.H * 0.66, p.W * 0.82, "#F6F4EE"));                    // white chest
      const bx = hx + hR * 0.78, by = hy - hR * 0.12, L = 8.6, Hh = hR * 0.78;
      push(slabPart([[bx, by + Hh], [bx + L * 0.55, by + Hh * 0.62], [bx + L, by - Hh * 0.05]], [[bx, by - Hh * 0.92], [bx + L * 0.55, by - Hh * 0.62], [bx + L, by - Hh * 0.1]], hR * 0.42, null, "#E8562A"));
      push(slabPart([[bx - 0.2, by + Hh * 1.02], [bx + L * 0.22, by + Hh * 0.92]], [[bx - 0.2, by - Hh * 0.95], [bx + L * 0.22, by - Hh * 0.86]], hR * 0.46, null, "#4A5A78")); // grey-blue base
      push(slabPart([[bx + L * 0.3, by + Hh * 0.86], [bx + L * 0.38, by + Hh * 0.8]], [[bx + L * 0.3, by - Hh * 0.8], [bx + L * 0.38, by - Hh * 0.76]], hR * 0.47, null, "#F6C23A"));  // yellow stripe
      push(slabPart([[bx + L * 0.52, by + Hh * 0.68], [bx + L * 0.58, by + Hh * 0.6]], [[bx + L * 0.52, by - Hh * 0.64], [bx + L * 0.58, by - Hh * 0.58]], hR * 0.45, null, "#F6C23A"));
      break; }
    case "papegoja": { // big curved beak, cheek patch, long pointed tail (SHAPE)
      const bx = hx + hR * 0.74, by = hy - hR * 0.28;
      const up = sBez([0, hR * 0.5], [hR * 0.8, hR * 0.62], [hR * 1.15, hR * 0.05], [hR * 0.75, -hR * 0.72], 6), lo = sBez([0, -hR * 0.3], [hR * 0.25, -hR * 0.3], [hR * 0.5, -hR * 0.4], [hR * 0.62, -hR * 0.62], 6);
      push(slabPart(up.map(q => [bx + q[0], by + q[1]]), lo.map(q => [bx + q[0], by + q[1]]), hR * 0.56, null, "#3A3440"));
      push(sEll(bx + hR * 0.1, by - hR * 0.42, 0, hR * 0.3, hR * 0.22, hR * 0.36, "#F2E6C8"));
      for (const z of [1, -1]) push(sEll(hx + hR * 0.36, hy - hR * 0.05, z * hR * 0.6, hR * 0.42, hR * 0.4, hR * 0.34, "#FFF4D8")); // bare cheek patches
      push(sEll(-2, p.H * 0.4, 0, p.L * 0.4, p.H * 0.35, p.W * 0.95, acc));                   // bright shoulder
      break; }
    case "kolibri": { // tiny: needle beak + glittering gorget
      push(sTube([[hx + hR * 0.8, hy - hR * 0.12, 0], [hx + hR * 0.8 + p.beak * 0.55, hy - hR * 0.2, 0], [hx + hR * 0.8 + p.beak, hy - hR * 0.42, 0]], hR * 0.12, hR * 0.04, BL, 5));
      push(sEll(hx + hR * 0.25, hy - hR * 0.62, 0, hR * 0.66, hR * 0.5, hR * 0.9, acc));
      break; }
    case "flamingo": { // long S-neck from the breast to the small high head, bent beak (black tip)
      const n0 = [p.L * 0.55, p.H * 0.35, 0], neck = sBez([n0[0], n0[1]], [p.L * 1.15, p.H * 0.55], [p.L * 0.05, hy * 0.72], [hx - hR * 0.55, hy - hR * 0.3], 8).map(q => [q[0], q[1], 0]);
      push(sTube(neck, 2.6, 1.9, body, 6));
      const bx = hx + hR * 0.7, by = hy - hR * 0.1;
      const up = [[bx, by + hR * 0.55], [bx + 3.4, by + hR * 0.4], [bx + 5.0, by - 0.4], [bx + 4.4, by - 4.2]], lo = [[bx, by - hR * 0.5], [bx + 2.6, by - hR * 0.5], [bx + 3.4, by - 1.8], [bx + 3.6, by - 4.4]];
      push(slabPart(up, lo, hR * 0.55, null, "#F6E6E0"));
      push(slabPart(up.slice(2), lo.slice(2), hR * 0.57, null, BL));
      push(sEll(-p.L * 0.55, p.H * 0.3, 0, p.L * 0.32, p.H * 0.32, p.W * 0.8, dark)); // black-edged wing tuck
      break; }
    case "uggla": case "kristalluggla": { // flat facial disc, big forward eyes (eyeFwd), ear tufts, small hooked beak, upright (perch pitch)
      const disc = planId === "uggla" ? "#F0DDB8" : "#F4FBFF", rim = planId === "uggla" ? dark : "#6A90C0";
      push(sEll(hx + hR * 0.66, hy - hR * 0.06, 0, hR * 0.24, hR * 0.86, hR * 1.02, rim, 0, 0, 0, [9, 6]));
      push(sEll(hx + hR * 0.72, hy - hR * 0.06, 0, hR * 0.22, hR * 0.78, hR * 0.94, disc, 0, 0, 0, [9, 6]));
      push(sCone(hx + hR * 0.98, hy - hR * 0.3, 0, hR * 0.13, hR * 0.5, "#3A2A18", 0, 0, Math.PI - 0.2, 4));
      tufts(planId === "uggla" ? dark : "#9AD8FF", hR * 0.9, 0.5);
      push(sEll(2.5, -p.H * 0.2, 0, p.L * 0.4, p.H * 0.62, p.W * 0.9, belly)); // streaked chest
      if (planId === "kristalluggla") { // crystal crown + shoulder shards
        for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45; push(sSpike([hx - hR * 0.2, hy + hR * 0.55, Math.sin(a) * hR * 0.5], [hx - hR * 0.5 - Math.abs(a) * 1.5, hy + hR * (1.3 + (i % 2) * 0.4), Math.sin(a) * hR * 0.9], 1.1, i % 2 ? "#7FE8FF" : "#C8F4FF", 4)); }
        for (const z of [1, -1]) for (let i = 0; i < 3; i++) push(sSpike([-1 - i * 3, p.H * 0.6, z * p.W * 0.8], [-3 - i * 3.6, p.H * 1.3 + (i % 2), z * p.W * 1.25], 1.0, "#9AE8FF", 4));
      }
      break; }
    case "skuggkraka": { // sleek, flat-headed, heavy straight beak, throat hackles, wedge tail (SHAPE fork < 0)
      const bx = hx + hR * 0.82, by = hy - hR * 0.12;
      push(slabPart([[bx, by + hR * 0.42], [bx + p.beak * 0.6, by + hR * 0.3], [bx + p.beak, by - hR * 0.1]], [[bx, by - hR * 0.48], [bx + p.beak * 0.6, by - hR * 0.3], [bx + p.beak, by - hR * 0.14]], hR * 0.44, null, "#1E1E26"));
      for (let i = 0; i < 4; i++) push(sSpike([hx + hR * 0.2 - i * 1.2, hy - hR * 0.6, (i % 2 ? 1 : -1) * 1.2], [hx - hR * 0.4 - i * 1.6, hy - hR * 1.25 - i * 0.6, (i % 2 ? 1 : -1) * 1.8], 0.9, dark, 4));
      push(sEll(hx - hR * 0.3, hy + hR * 0.62, 0, hR * 0.7, hR * 0.22, hR * 0.6, far)); // flat crown
      break; }
    case "kungsorn": case "havsorn": { // big raptor: heavy brows, hooked yellow beak, broad shoulders, feathered trousers
      const white = planId === "havsorn";
      hookBeak(white ? 7.4 : 6.6, hR * 0.72, Y, white ? Y : BL);
      brows(white ? "#E8E2D0" : dark, 1.15);
      for (const z of [1, -1]) push(sEll(1.5, p.H * 0.52, z * p.W * 0.62, p.L * 0.36, p.H * 0.42, p.W * 0.42, white ? body : wing, 0, 0, 0, [6, 4])); // shoulders
      for (const z of [1, -1]) push(sEll(-1.5, -p.H * 0.82, z * p.W * 0.4, 3.6, 3.4, 3.0, white ? body : dark, 0, 0, 0, [6, 4]));                      // trousers
      if (!white) push(sEll(hx - hR * 0.55, hy + hR * 0.25, 0, hR * 0.7, hR * 0.66, hR * 0.98, "#D8A040"));                              // golden nape
      else push(sEll(hx - hR * 0.75, hy - hR * 0.15, 0, hR * 0.6, hR * 0.86, hR * 0.96, "#F4F1E6"));                                     // white hood into the neck
      break; }
    case "gripfagel": { // eagle head + lion body: mane ruff, haunches, forepaws, long tail with a tuft
      hookBeak(6.4, hR * 0.72, Y, BL);
      brows("#C8B898", 1.1);
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; push(sSpike([hx - hR * 0.85, hy - hR * 0.35, 0], [hx - hR * 1.25 - Math.cos(a) * 1.2, hy - hR * 0.35 + Math.sin(a) * hR * 1.05, Math.cos(a) * hR * 1.05], 2.4, i % 2 ? "#F6EEDC" : "#E0CBA0", 3)); }
      for (const z of [1, -1]) { push(sEll(-p.L * 0.55, -p.H * 0.35, z * p.W * 0.55, 5.2, 5.6, 3.6, body, 0, 0, 0, [5, 4]));                           // haunch
        push(sTube([[p.L * 0.35, -p.H * 0.45, z * p.W * 0.5], [p.L * 0.45, -p.H * 1.05, z * p.W * 0.55]], 2.1, 1.8, body, 4));             // foreleg
        push(sEll(p.L * 0.5, -p.H * 1.12, z * p.W * 0.55, 2.3, 1.3, 2.0, "#A87030", 0, 0, 0, [5, 3])); }                                                   // paw
      const tail = sBez([-p.L * 0.95, -p.H * 0.1], [-p.L * 1.5, -p.H * 0.4], [-p.L * 1.55, -p.H * 1.9], [-p.L * 1.25, -p.H * 2.4], 6).map(q => [q[0], q[1], 0]);
      push(sTube(tail, 1.3, 0.9, body, 4)); const tt = tail[tail.length - 1]; push(sEll(tt[0], tt[1] - 1.2, 0, 2.2, 3.0, 2.2, "#7A5020"));
      break; }
    case "tunderfagel": { // storm raptor: tall zig-zag crest swept back, lightning streamer tail
      hookBeak(6.0, hR * 0.66, "#E8E0FF", BL);
      brows(BL, 1.05);
      for (let i = 0; i < 4; i++) push(sRibbon([[hx - hR * 0.1 - i * 1.6, hy + hR * 0.62], [hx - hR * 0.6 - i * 2.4, hy + hR * (1.5 + 0.25 * (3 - i))], [hx - hR * 0.2 - i * 3.0, hy + hR * (1.9 + 0.3 * (3 - i))], [hx - hR * 1.2 - i * 3.6, hy + hR * (2.6 + 0.3 * (3 - i))]], 2.4, 0.2, 0.9, i % 2 ? "#FFE38A" : iris, (i - 1.5) * 0.9));
      for (let k = 0; k < 3; k++) { const z = (k - 1) * 1.4, s = 1 - Math.abs(k - 1) * 0.18, x0 = -p.L * 0.9;
        push(sRibbon([[x0, 0], [x0 - 8 * s, 4 + k], [x0 - 12 * s, 2 + k], [x0 - 20 * s, 8 + k], [x0 - 25 * s, 5 + k]], 3.6, 0.3, 0.8, k === 1 ? "#FFE38A" : wing, z, 0.28, (k - 1) * 0.42)); }
      break; }
    case "draktrana": { // dragon crane: long neck with a spine mane, antler horns, barbels, long trailing tail plumes
      const neck = sBez([p.L * 0.55, p.H * 0.35], [p.L * 0.95, p.H * 0.8], [hx - 1.5, hy * 0.55], [hx - hR * 0.5, hy - hR * 0.3], 5).map(q => [q[0], q[1], 0]);
      push(sTube(neck, 2.8, 2.0, body, 6));
      for (let i = 1; i < neck.length; i++) push(sSpike([neck[i][0] - 1.2, neck[i][1] + 1.2, 0], [neck[i][0] - 3.6, neck[i][1] + 2.6, 0], 1.0, acc, 4));
      push(sCone(hx + hR * 0.82 + p.beak * 0.48, hy - hR * 0.15, 0, hR * 0.24, p.beak, "#D8C060", 0, 0, -Math.PI / 2, 5));
      for (const z of [1, -1]) { push(sSpike([hx - hR * 0.1, hy + hR * 0.6, z * hR * 0.4], [hx - hR * 0.9, hy + hR * 2.0, z * hR * 0.8], 0.7, "#E8D8A0", 4));
        push(sSpike([hx - hR * 0.5, hy + hR * 1.2, z * hR * 0.58], [hx - hR * 0.1, hy + hR * 1.7, z * hR * 0.9], 0.45, "#E8D8A0", 4));
        push(sRibbon([[hx + hR * 0.8, hy - hR * 0.5], [hx + hR * 0.4, hy - hR * 1.6], [hx + hR * 1.1, hy - hR * 2.6]], 0.7, 0.15, 0.5, acc, z * hR * 0.3)); }
      for (let k = 0; k < 2; k++) push(sRibbon(sBez([-p.L * 0.85, 0.4], [-p.L * 1.4, 3 + k * 2], [-p.L * 1.7, -5 - k * 2], [-p.L * 2.3, -2 + k * 3], 7), 3.6, 0.5, 0.7, k ? acc : wing, (k - 0.5) * 1.6, 0, (k - 0.5) * 0.6));
      break; }
    case "regnbagsparadis": { // two long tail wires ending in racket discs, rainbow flank plumes, small crest
      const cols = ["#FF4A6A", "#FFB830", "#FFE38A", "#7CFFB2", "#4AA8FF", "#9A6CFF"];
      for (let i = 0; i < 4; i++) push(sFlame(-p.L * 0.45, -p.H * 0.2 + i * 0.6, 10 + (i % 2) * 2.5, Math.PI + 0.25 - i * 0.16, 3.6, cols[i + (i > 1 ? 2 : 0)], (i - 1.5) * 1.2, 0.14, i));
      for (const z of [1, -1]) { const w = sBez([-p.L * 0.9, 0.5], [-p.L * 1.5, 2 + z], [-p.L * 1.9, -6], [-p.L * 2.4, -9 + z * 2], 5).map((q, j) => [q[0], q[1], z * (1.2 + j * 1.3)]);
        push(sTube(w, 0.45, 0.35, BL, 4)); const e = w[w.length - 1]; push(sEll(e[0], e[1], e[2], 2.4, 2.4, 0.6, z > 0 ? "#4AA8FF" : "#FF4A6A", 0, 0, 0, [8, 4])); }
      for (let i = 0; i < 3; i++) push(sSpike([hx - hR * 0.2, hy + hR * 0.7, (i - 1) * 1.2], [hx - hR * 0.9 - i * 0.6, hy + hR * 1.4 + i * 0.25, (i - 1) * 2], 0.8, "#FFE38A", 4));
      break; }
    case "fenix": case "isfagel": { // phoenix: flame (or ice shard) tail plumes + flame crest
      const ice = planId === "isfagel";
      hookBeak(5.6, hR * 0.6, ice ? "#E8F8FF" : "#FFD45E", ice ? "#3A78B0" : "#7A1808");
      const fc = ice ? ["#FFFFFF", "#B8E8FF", "#7CFFB2", "#5AA8E8", "#E8F8FF"] : ["#FFE8A0", "#FFB830", "#FF7A2A", "#E03A1A", "#FFD45E"];
      for (let i = 0; i < 7; i++) { const c = Math.abs(i - 3), a = Math.PI - 1.3 + c * 0.22, len = (ice ? 17 : 22) + (3 - c) * 2.6, ry = (i - 3) * 0.3;
        if (ice) push(sSpike([-p.L * 0.8, 0.5, (i - 3) * 0.9], [-p.L * 0.8 + Math.cos(a) * len * Math.cos(ry), 0.5 + Math.sin(a) * len, (i - 3) * 0.9 + Math.cos(a) * len * Math.sin(ry) * -1], 2.0, fc[i % 5], 4));
        else push(sFlame(-p.L * 0.8, 0.5, len, a, 5.4 - c * 0.5, fc[(i + c) % 5], (i - 3) * 0.9, 0.34, i, ry)); }
      for (let i = 0; i < 3; i++) { if (ice) push(sSpike([hx - hR * 0.2, hy + hR * 0.6, (i - 1) * 1.4], [hx - hR * (0.9 + i * 0.3), hy + hR * (1.7 + (1 - Math.abs(i - 1)) * 0.5), (i - 1) * 2.2], 1.1, fc[i], 4));
        else { const L = hR * (1.4 + (1 - Math.abs(i - 1)) * 0.6), a = Math.PI / 2 + 0.45 + i * 0.3; push(sSpike([hx - hR * 0.2, hy + hR * 0.55, (i - 1) * 1.4], [hx - hR * 0.2 + Math.cos(a) * L, hy + hR * 0.55 + Math.sin(a) * L, (i - 1) * 2.0], 1.2, fc[i + 1], 3)); } }
      break; }
    case "stjarnfagel": { // star bird: long flowing tail ribbons ending in stars, crescent crest
      for (const k of [-1, 0, 1]) { const pts = sBez([-p.L * 0.8, 0.5], [-p.L * 1.3, 4 + k * 2], [-p.L * 1.7, -4 + k * 3], [-p.L * 2.1, k * 4], 7);
        push(sRibbon(pts, 3.0, 0.6, 0.6, k ? wing : "#F8F0C8", k * 1.2, 0, k * 0.34)); const e = pts[pts.length - 1], ez = k * 1.2 - e[0] * Math.sin(k * 0.34), ex = e[0] * Math.cos(k * 0.34); push(sStar(ex, e[1], ez, 3.4, iris)); }
      push(sRibbon(sBez([hx - hR * 0.1, hy + hR * 0.8], [hx - hR * 0.2, hy + hR * 1.9], [hx - hR * 1.4, hy + hR * 2.1], [hx - hR * 1.6, hy + hR * 1.2], 6), 1.4, 2.6, 0.9, iris, 0));
      push(sCone(hx + hR * 0.98, hy - hR * 0.15, 0, hR * 0.18, p.beak, "#E8D07A", 0, 0, -Math.PI / 2, 5));
      break; }
  }
  return out;
}

function makeSwift(pal, planId, opts) {
  opts = opts || {};
  const p = PLANS[planId] || PLANS.tornisA;
  const [body, dark, wing, far, belly, scarf, iris] = pal;
  const root = new T.Group(), rig = new T.Group(); root.add(rig); root.name = "studioBird:" + planId;
  /* opts.hi = reference tessellation (for the optimisation report); default = optimised game mesh (~1.3–1.5k tris) */
  const sp0 = !!(p.vis); // species pass: species bodies are one step coarser so their silhouette parts fit inside the Tornis per-bird budget
  const hi = !!opts.hi, seg = hi ? [16, 11] : sp0 ? [12, 9] : [14, 10], hseg = hi ? [12, 8] : sp0 ? [10, 7] : [10, 8], sseg = hi ? [10, 7] : sp0 ? [7, 5] : [8, 6];
  // --- merged body: torpedo + head + belly + throat + beak (1 mesh + 1 hull)
  const parts = [];
  parts.push(part(torpedo(seg[0], seg[1], p.L, p.H, p.W, p.tr, p.tf), trs(-1.5, 0, 0), body));
  const hS = p.headS || [1, 1, 1], hCol = p.headCol == null ? body : (typeof p.headCol === "number" ? pal[p.headCol] : p.headCol);
  parts.push(part(new T.SphereGeometry(1, hseg[0], hseg[1]), trs(p.head[0], p.head[1], 0, 0, 0, 0, p.headR * hS[0], p.headR * 0.92 * hS[1], p.headR * 0.95 * hS[2]), hCol));
  // pale throat patch (common swift) / belly band (Tornis cream) — pushed slightly out so it reads
  if (p.throat) parts.push(part(new T.SphereGeometry(1, sseg[0], sseg[1]), trs(p.head[0] + p.headR * 0.42, p.head[1] - p.headR * 0.52, 0, 0, 0, 0.25, p.headR * 0.62, p.headR * 0.42, p.headR * 0.72), belly));
  parts.push(part(torpedo(hi ? 12 : 10, hi ? 8 : 7, p.L * 0.72, p.H * 0.62, p.W * 0.78, p.tr * 1.2, p.tf), trs(1.6, -p.H * 0.36, 0), belly));
  const beakStyle = p.beakStyle || "cone";
  if (beakStyle === "cone" || beakStyle === "short" || beakStyle === "needle") {
    const br = beakStyle === "needle" ? p.headR * 0.16 : p.headR * 0.26;
    const beakG = new T.ConeGeometry(br, p.beak, 6); beakG.rotateZ(-Math.PI / 2);
    const by = p.head[1] - p.headR * (beakStyle === "needle" ? 0.1 : 0.18);
    parts.push(part(beakG, trs(p.head[0] + p.headR * 0.86 + p.beak * 0.42, by, 0), beakStyle === "needle" ? "#2A2038" : "#3A2E4F"));
  }
  const bodyGeo = merge(parts); const ao = planId === "tornisA" && !hi && !opts.noAO; if (ao) applyAO(bodyGeo, "body");
  const bodyM = withHull(bodyGeo, vc("lam"), 0.55, rig, "body");
  // species pass: species-defining geometry as one double-sided mesh (kept out of bakeBird so its winding never matters)
  let shape = null; const spx = speciesParts(p, pal, planId);
  if (spx.length) { const solid = spx.filter(g => !g.userData.thin); shape = withHull(merge(spx), vc("lamD"), 0.4, rig, "speciesShape");
    if (solid.length) shape.h.geometry = merge(solid); else { shape.g.remove(shape.h); shape.h = null; } } // ink hull only on the solid parts (beaks, heads, ruffs); thin plumes/ribbons/spikes carry none
  // --- eyes (unlit, merged per eye; big and expressive: white, iris, pupil, glint, brow)
  const eyes = [], eyeParts = [];
  const eyeFwd = p.eyeFwd || 0, irisC = p.irisCol == null ? iris : (typeof p.irisCol === "number" ? pal[p.irisCol] : p.irisCol);
  const eyeG = new T.Group(); eyeG.position.set(p.head[0] + p.headR * (0.38 + 0.5 * eyeFwd), p.head[1] + p.headR * (0.2 - 0.1 * eyeFwd), 0); rig.add(eyeG); eyes.push(eyeG);
  for (const zs of [1, -1]) {
    const ez = zs * p.headR * p.eyeK;
    const ep = [];
    if (hi) {
      ep.push(part(new T.SphereGeometry(1, 12, 9), trs(0, 0, 0, 0, 0, 0, p.eyeR, p.eyeR * 1.08, p.eyeR * 0.62), "#FFFFFF"));
      ep.push(part(new T.SphereGeometry(1, 10, 7), trs(p.eyeR * 0.28, 0.1, zs * p.eyeR * 0.34, 0, 0, 0, p.eyeR * 0.6, p.eyeR * 0.66, p.eyeR * 0.36), irisC));
      ep.push(part(new T.SphereGeometry(1, 8, 6), trs(p.eyeR * 0.42, 0.1, zs * p.eyeR * 0.5, 0, 0, 0, p.eyeR * 0.32, p.eyeR * 0.36, p.eyeR * 0.22), "#1A1433"));
      ep.push(part(new T.SphereGeometry(1, 6, 4), trs(p.eyeR * 0.55, p.eyeR * 0.4, zs * p.eyeR * 0.6, 0, 0, 0, p.eyeR * 0.13), "#FFFFFF"));
    } else { // optimised: white ellipsoid + flat iris/pupil discs + ico glint (≈ 230 tris per eye instead of ≈ 440)
      ep.push(part(new T.SphereGeometry(1, 10, 7), trs(0, 0, 0, 0, 0, 0, p.eyeR, p.eyeR * 1.08, p.eyeR * 0.62), "#FFFFFF"));
      ep.push(part(new T.CylinderGeometry(1, 1, 1, 12), trs(p.eyeR * 0.26, 0.1, zs * p.eyeR * 0.5, Math.PI / 2, 0, 0, p.eyeR * 0.6, p.eyeR * 0.3, p.eyeR * 0.66), irisC));
      ep.push(part(new T.CylinderGeometry(1, 1, 1, 10), trs(p.eyeR * 0.36, 0.1, zs * p.eyeR * 0.62, Math.PI / 2, 0, 0, p.eyeR * 0.33, p.eyeR * 0.2, p.eyeR * 0.37), "#1A1433"));
      ep.push(part(new T.IcosahedronGeometry(1, 0), trs(p.eyeR * 0.5, p.eyeR * 0.38, zs * p.eyeR * 0.7, 0, 0, 0, p.eyeR * 0.14), "#FFFFFF"));
    }
    const eg = merge(ep); if (eyeFwd) eg.rotateY(zs * Math.PI / 2 * 0.85 * eyeFwd); eg.translate(0, 0, ez); eyeParts.push(eg);
    /* PRES 8 (species QA): the brow used to be a 0.8-thick vertical plate — seen from the front it read as an "antenna"
       rod sticking out of the head (eagles, robin, kingfisher, crow) or floating above it (owls). Now a broad, low bar
       (wide across the head, thin in height) that is shrink-wrapped onto the head ellipsoid just above the eye. */
    const bw = p.eyeR * 0.5, bH = p.eyeR * (0.2 + p.brow * 0.5), bRise = p.brow * 1.8;
    const bl = [[-p.eyeR * 0.95, p.eyeR * 1.0 + bH], [p.eyeR * 0.95, p.eyeR * (1.0 + bRise) + bH]], bt = [[-p.eyeR * 0.95, p.eyeR * 0.98], [p.eyeR * 0.95, p.eyeR * (0.98 + bRise)]];
    const bg = slabPart(bl, bt, bw * 2, trs(0, 0, zs * p.eyeR * 0.3), "#1A1433");
    if (eyeFwd) bg.rotateY(zs * Math.PI / 2 * 0.85 * eyeFwd); bg.translate(0, 0, ez);
    { const hx = p.head[0] - eyeG.position.x, hy = p.head[1] - eyeG.position.y, ra = p.headR * hS[0], rb = p.headR * 0.92 * hS[1], rc = p.headR * 0.95 * hS[2];
      const nr = (x, y, z) => Math.hypot((x - hx) / ra, (y - hy) / rb, z / rc);
      const top = nr(0, p.eyeR * 1.08, ez), rMax = Math.max(1.04, top + 0.06), rMin = Math.min(0.99, rMax - 0.05), pa = bg.getAttribute("position");
      for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), r = nr(x, y, z), k = r > rMax ? rMax / r : r < rMin ? rMin / r : 1;
        if (k !== 1) pa.setXYZ(i, hx + (x - hx) * k, hy + (y - hy) * k, z * k); }
      pa.needsUpdate = true; bg.computeVertexNormals(); }
    eyeParts.push(bg);
  }
  eyeG.add(new T.Mesh(merge(eyeParts), vc("basic"))); // r2.2: both eyes merged (was 2 meshes)
  // --- wings: long pointed sickle slabs, pivot at the shoulder, span along +z (near) / −z (far)
  const { lead, trail } = wingOutline(p);
  const wingGeoFor = (col, mirror) => { const g = slabPart(lead, trail, 1.3, null, col); g.rotateX(Math.PI / 2); if (mirror) { g.scale(1, 1, -1); flipWinding(g); } return g; };
  const FS = featherSpec(p, lead, trail); // B-12: primary feathers (separate slabs, skinned individually)
  // the camera mostly sees the UNDERSIDE of the raised near wing (as the 2D drawing does) → self-lit wing material so it keeps the wing colour
  const wingMat = () => wingVC();
  const wings = [];
  for (const zs of [1, -1]) {
    const piv = new T.Group(); piv.position.set(0.6, p.H * 0.55, zs * p.W * 0.55); rig.add(piv); // B-12: shoulder on the back, behind the head (the wing is now seen face-on)
    const wg = new T.Group(); piv.add(wg);
    if (FW_PLANS[planId] && !opts.slab) { piv.matrixAutoUpdate = false; wings.push(piv); continue; } // B-12b: feather wing (built below), pivot follows the forearm
    let wgeo = wingGeoFor(zs > 0 ? wing : far, zs < 0); if (ao) applyAO(wgeo, zs > 0 ? "wingL" : "wingR");
    const slabN = wgeo.getAttribute("position").count, fparts = FS.map((f, k) => featherGeo(f, k, zs > 0 ? wing : far, zs < 0));
    const fRanges = []; let at = slabN; for (const g of fparts) { const n = g.getAttribute("position").count; fRanges.push([at, n]); at += n; }
    wgeo = merge([wgeo, ...fparts]);
    const wh = withHull(wgeo, wingMat(zs > 0 ? wing : far), 0.6, wg, "wing");
    wh.m.frustumCulled = wh.h.frustumCulled = false; // B-12: vertices move every frame (CPU skin) – never cull on the rest-pose bounds
    wh.m.userData.skinInfo = { side: zs, span: p.span, joints: wingJoints(p, lead, trail), feathers: FS.map((f, k) => ({ range: fRanges[k], root: f.root, u: f.u })) };
    wings.push(piv);
  }
  // --- tail: characteristic fork, two blades (vertical spread reads from the side, slight z splay)
  const tail = new T.Group(); tail.position.set(-p.L * 0.86, 0.4, 0); rig.add(tail);
  const tl = p.tailL, sp = p.tailSpread, nd = tl * (1 - p.fork);
  const up = slabPart([[0, 2], [-tl, sp]], [[0, 0], [-nd, 0.6]], 1.6, trs(0, 0, 0, 0.0, 0.12, 0), dark);
  const dn = slabPart([[0, 0], [-nd, -0.6]], [[0, -2], [-tl, -sp]], 1.6, trs(0, 0, 0, 0.0, -0.12, 0), dark);
  if (p.tailCol) { for (const g of [up, dn]) { const c = new T.Color(p.tailCol), a = g.getAttribute("color"); for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b); } }
  const tparts = [up, dn];
  if (p.tailPlate) { // PRES 8: long graduated tail (parrot) — a tapered horizontal plate so it reads as one wedge from above/front, not two sticks
    const w0 = p.tailPlate, tlp = tl * 0.98;
    const pl = slabPart([[0.5, w0], [-tlp * 0.45, w0 * 0.86], [-tlp * 0.8, w0 * 0.42], [-tlp, 0.25]], [[0.5, -w0], [-tlp * 0.45, -w0 * 0.86], [-tlp * 0.8, -w0 * 0.42], [-tlp, -0.25]], 1.1, trs(0, 0.3, 0, Math.PI / 2, 0, 0), dark);
    if (p.tailCol) { const c = new T.Color(p.tailCol), a = pl.getAttribute("color"); for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b); }
    tparts.push(pl);
  }
  const tgeo = merge(tparts); if (p.tailTilt) tgeo.rotateZ(p.tailTilt); if (ao) applyAO(tgeo, "tail"); withHull(tgeo, vc("lamD"), 0.55, tail, "tail");
  // --- sockets derived from the plan (same names as render3d.js, plus back2/trail/fx)
  const sock = {};
  const mk = (name, parent, x, y, z) => { const o = new T.Object3D(); o.name = "socket:" + name; o.position.set(x, y, z); parent.add(o); sock[name] = o; return o; };
  const neckX = p.head[0] - p.headR * 0.65, nf = 1 - p.tf * Math.pow((neckX + 1.5) / p.L, 2) * (neckX > -1.5 ? 1 : 0);
  const metrics = { headR: p.headR, eyeR: p.eyeR, eyeZ: p.headR * p.eyeK, neckY: p.H * nf * 0.98, neckZ: p.W * nf * 0.98, bodyH: p.H, chord: p.chordRoot, span: p.span, tailL: p.tailL };
  mk("head", rig, p.head[0] - 0.5, p.head[1] + p.headR * 0.86, 0);
  mk("eyes", rig, p.head[0] + p.headR * 0.38, p.head[1] + p.headR * 0.2, 0);
  mk("neck", rig, neckX, p.head[1] * 0.35, 0).rotation.z = 0.32;
  mk("back", rig, -5, p.H * 0.88, 0);
  mk("tail", tail, -2.5, 0.6, p.W * 0.32);
  // wing band socket: centre of the chord at ~56 % span, oriented along the local chord (lead[5] ↔ trail[5])
  const la = lead[5], ta = trail[5], bandLen = Math.hypot(la[0] - ta[0], la[1] - ta[1]) * 1.25, bandRot = Math.atan2(la[1] - ta[1], la[0] - ta[0]);
  metrics.bandLen = bandLen;
  let fw = null;
  if (FW_PLANS[planId] && !opts.slab) { // B-12b: band on the forearm (both sockets authored on the near side; the far pivot gets the mirrored forearm frame)
    const fb = FW_PLANS[planId].bones; metrics.bandLen = 9.5;
    mk("wingL", wings[0].children[0], -1.4, 0.9, fb.fore * 0.55).rotation.y = Math.PI / 2; mk("wingR", wings[1].children[0], -1.4, 0.9, fb.fore * 0.55).rotation.y = Math.PI / 2;
    fw = buildFeatherWings({ rig, plan: planId }, pal); fw.sock = [[wings[0], 1], [wings[1], -1]]; poseFeather(fw, { phi: 0, w: 0, profile: FLIGHT_BASE[planId] || FLIGHT_BASE.tornisA });
  } else {
  mk("wingL", wings[0].children[0], (la[0] + ta[0]) / 2, 0, (la[1] + ta[1]) / 2).rotation.y = -bandRot;
  mk("wingR", wings[1].children[0], (la[0] + ta[0]) / 2, 0, -(la[1] + ta[1]) / 2).rotation.y = bandRot; }
  mk("trail", rig, -p.L - 2, 0, 0);
  mk("fx", rig, 0, 0, 0);
  const hulls = []; root.traverse(o => { if (o.userData.hull) hulls.push(o); });
  return { root, rig, parts: { body: bodyM, eyes, wingL: wings[0], wingR: wings[1], tail, shape: shape && shape.g }, sockets: sock, metrics, hulls, equip: {}, plan: planId, p, fw, vis: { s: visScale(planId, "perch"), play: visScale(planId, "play") } };
}
function triCount(obj, withHulls) { let t = 0; obj.traverse(o => { if (o.isMesh && (withHulls || !o.userData.hull)) { const g = o.geometry, per = (g.index ? g.index.count : g.getAttribute("position").count) / 3; t += per * (o.isInstancedMesh ? Math.max(0, o.count || 0) : 1); } }); return Math.round(t); }
function meshCount(obj, withHulls) { let n = 0; obj.traverse(o => { if (o.isMesh && (withHulls || !o.userData.hull)) n++; }); return n; }

/* ---------- 2. equipment, authored once in socket space, sized by the bird's metrics ---------- */
const cyl = (n) => new T.CylinderGeometry(1, 1, 1, n || 12);
const ITEMS = {
  straw: { slot: "head", build(m) { const k = m.headR / 7.4, g = [];
    g.push(part(cyl(14), trs(0, 0.6 * k, 0, 0, 0, 0, 8.6 * k, 1.1 * k, 8.6 * k), "#F2D14B"));
    g.push(part(cyl(12), trs(0, 3.4 * k, 0, 0, 0, 0, 4.4 * k, 5 * k, 4.4 * k), "#F2D14B"));
    g.push(part(cyl(12), trs(0, 1.9 * k, 0, 0, 0, 0, 4.6 * k, 1.6 * k, 4.6 * k), "#FF6B4A")); return merge(g); } },
  beanie: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([part(new T.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), trs(0, -1 * k, 0, 0, 0, 0, 6.8 * k, 6.2 * k, 6.8 * k), "#4AA8FF"),
    part(new T.SphereGeometry(1, 8, 6), trs(0, 5.6 * k, 0, 0, 0, 0, 2.4 * k), "#FFFFFF")]); } },
  crown: { slot: "head", build(m) { const k = m.headR / 7.4, g = [part(cyl(10), trs(0, 1.6 * k, 0, 0, 0, 0, 5 * k, 3 * k, 5 * k), "#F2C14E")];
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.push(part(new T.ConeGeometry(1, 1, 4), trs(Math.cos(a) * 4.2 * k, 4.8 * k, Math.sin(a) * 4.2 * k, 0, 0, 0, 1.5 * k, 3.8 * k, 1.5 * k), "#F2C14E")); }
    g.push(part(new T.SphereGeometry(1, 6, 4), trs(5 * k, 1.8 * k, 0, 0, 0, 0, 1.3 * k), "#FF6B4A")); return merge(g); } },
  propeller: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([part(new T.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), trs(0, -0.6 * k, 0, 0, 0, 0, 5.6 * k, 4.2 * k, 5.6 * k), "#FF6B4A"),
    part(cyl(6), trs(0, 4.4 * k, 0, 0, 0, 0, 0.7 * k, 3 * k, 0.7 * k), "#FFB830"), part(new T.BoxGeometry(1, 1, 1), trs(0, 6.2 * k, 0, 0, 0.6, 0, 12 * k, 0.6 * k, 2.2 * k), "#FFB830")]); } },
  /* goggles: lens rings sit ON the eyes (eye socket z = ±eyeZ, lens radius from eyeR) – fixes the "too low on Glöd" bug of v0.1 */
  goggles: { slot: "eyes", build(m) { const g = [], r = m.eyeR * 1.12;
    for (const zs of [1, -1]) { g.push(part(cyl(14), trs(0, 0, zs * (m.eyeZ + m.eyeR * 0.55), Math.PI / 2, 0, 0, r, 1.1, r), "#8A5A2B"));
      g.push(part(cyl(14), trs(0, 0, zs * (m.eyeZ + m.eyeR * 0.62), Math.PI / 2, 0, 0, r * 0.74, 1.1, r * 0.74), "#8DF2DC")); }
    g.push(part(cyl(16), trs(-m.headR * 0.45, 0, 0, 0, 0, 0, m.headR * 0.92, 1.4, m.headR * 1.02), "#5B3A1A")); return merge(g); } },
  backpack: { slot: "back", build(m) { const k = m.bodyH / 8.6; return merge([part(new T.BoxGeometry(1, 1, 1), trs(0, 2.2 * k, 0, 0, 0, 0, 9 * k, 4.6 * k, 7.5 * k), "#FF6B4A"),
    part(new T.BoxGeometry(1, 1, 1), trs(2.6 * k, 3.6 * k, 0, 0, 0, 0, 4 * k, 2.6 * k, 7.9 * k), "#FFB830"),
    part(cyl(8), trs(-4.8 * k, 2.6 * k, 0, Math.PI / 2, 0, 0, 1.6 * k, 7.6 * k, 1.6 * k), "#C9D2FF")]); } },
  wingband: { slot: "wing", build(m) { return merge([part(new T.BoxGeometry(1, 1, 1), trs(0, 0, 0, 0, 0, 0, 3.4, 2.6, m.bandLen), "#FFD45E")]); } },
  /* tail ribbon: bigger bow + two streamers (v0.1 ribbon was too small to read at gameplay scale) */
  ribbon: { slot: "tail", build(m) { const g = [];
    g.push(part(new T.SphereGeometry(1, 8, 6), trs(0, 0, 0, 0, 0, 0, 3.2, 3.2, 3.2), "#FF6B4A"));
    for (const s of [1, -1]) { g.push(part(new T.ConeGeometry(1, 1, 4), trs(2.2, s * 4.6, 0, 0, 0, s * 1.15, 4.2, 8.0, 2.0), "#FF6B4A"));
      g.push(slabPart([[0, s * 1.2], [-9, s * 6], [-17, s * 8.5]], [[0, s * -0.8], [-9, s * 2.4], [-16, s * 4.2]], 1.4, null, "#FFB830")); }
    return merge(g); } },
  hat_beret: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([
    part(new T.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), trs(0.6 * k, -0.4 * k, 0, 0, 0, -0.15, 7.4 * k, 3.4 * k, 7.4 * k), "#5B3A6A"),
    part(new T.SphereGeometry(1, 6, 4), trs(6.2 * k, 2.2 * k, 0, 0, 0, 0, 1.3 * k), "#F2C14E")]); } },
  hat_cap: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([
    part(new T.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), trs(0, -0.4 * k, 0, 0, 0, 0, 6.4 * k, 4.2 * k, 6.4 * k), "#2E6BD6"),
    part(new T.BoxGeometry(1, 1, 1), trs(5.6 * k, 0.2 * k, 0, 0, 0, 0.15, 6.4 * k, 0.8 * k, 5.6 * k), "#2E6BD6")]); } },
  hat_flower: { slot: "head", build(m) { const k = m.headR / 7.4, g = [part(new T.SphereGeometry(1, 8, 6), trs(0, 5.4 * k, 0, 0, 0, 0, 1.6 * k), "#FFE38A")];
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.push(part(new T.SphereGeometry(1, 8, 6), trs(Math.cos(a) * 2.6 * k, 5.2 * k, Math.sin(a) * 2.6 * k, 0, 0, 0, 1.7 * k, 1.1 * k, 1.7 * k), "#FF8C69")); }
    return merge(g); } },
  hat_leaf: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([
    part(new T.SphereGeometry(1, 8, 6), trs(0, 5.6 * k, 0, 0.4, 0, 0.4, 3.4 * k, 1.1 * k, 5.2 * k), "#D4562A"),
    part(cyl(6), trs(0, 3.6 * k, 0, 0, 0, 0, 0.45 * k, 3.2 * k, 0.45 * k), "#8A5A2B")]); } },
  hat_star: { slot: "head", build(m) { const k = m.headR / 7.4, g = [];
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; g.push(part(new T.ConeGeometry(1, 1, 4), trs(Math.cos(a) * 1.2 * k, 6.2 * k, Math.sin(a) * 1.2 * k, 0, a, 0, 1.5 * k, 4.2 * k, 1.5 * k), "#FFE38A")); }
    g.push(part(new T.SphereGeometry(1, 6, 4), trs(0, 5.4 * k, 0, 0, 0, 0, 1.5 * k), "#F2C14E")); return merge(g); } },
  hat_wreath: { slot: "head", build(m) { const k = m.headR / 7.4, g = [part(cyl(16), trs(0, 3.8 * k, 0, 0, 0, 0, 5.8 * k, 1.3 * k, 5.8 * k), "#3E9A2E")];
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.push(part(new T.SphereGeometry(1, 6, 4), trs(Math.cos(a) * 5.6 * k, 4.2 * k, Math.sin(a) * 5.6 * k, 0, 0, 0, 1.15 * k), i % 2 ? "#F2C14E" : "#FF6B4A")); }
    return merge(g); } },
  hat_acorn: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([
    part(new T.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), trs(0, 2.4 * k, 0, Math.PI, 0, 0, 4.2 * k, 3.6 * k, 4.2 * k), "#C9921A"),
    part(cyl(12), trs(0, 4.4 * k, 0, 0, 0, 0, 4.6 * k, 1.4 * k, 4.6 * k), "#8A5A2B")]); } },
  hat_hood: { slot: "head", build(m) { const k = m.headR / 7.4; return merge([
    part(new T.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 1.6), trs(0, 1.2 * k, -0.6 * k, 0.15, 0, 0, 7.2 * k, 7.4 * k, 7.2 * k), "#4F7FB8")]); } },
  /* Solskärm (hat_sunvisor, sommarvind premium): open sun visor = band around the head + a wide forward brim with a pale edge.
     Open top, so it reads differently from hat_cap (closed dome). Merged into one geometry → baked into the body mesh (mesh budget unchanged). */
  hat_sunvisor: { slot: "head", build(m) { const k = m.headR / 7.4, g = [];
    g.push(part(new T.CylinderGeometry(1, 1.06, 1, 14, 1, true), trs(0, 1.3 * k, 0, 0, 0, 0, 6.3 * k, 3.0 * k, 6.3 * k), "#FF8A3D"));
    g.push(part(new T.CylinderGeometry(1.07, 1.07, 1, 14, 1, true), trs(0, 2.45 * k, 0, 0, 0, 0, 6.3 * k, 0.7 * k, 6.3 * k), "#FFF4C2"));
    g.push(part(new T.SphereGeometry(1, 14, 6), trs(6.4 * k, 0.1 * k, 0, 0, 0, 0.10, 5.6 * k, 0.55 * k, 6.6 * k), "#FFB830"));
    g.push(part(new T.SphereGeometry(1, 14, 6), trs(6.9 * k, -0.05 * k, 0, 0, 0, 0.10, 5.7 * k, 0.32 * k, 6.9 * k), "#FFE9A8"));
    for (const zs of [1, -1]) g.push(part(new T.SphereGeometry(1, 6, 4), trs(3.2 * k, 0.9 * k, zs * 5.9 * k, 0, 0, 0, 1.0 * k, 0.8 * k, 0.6 * k), "#FFF4C2"));
    return merge(g); } },
  /* Iskrona (hat_icecrown, vinterljus premium): ice crown = pale frosted band + 7 thin six-sided ice shards of alternating
     height, leaning outward, white tips and a small front crystal. Clearly not the gold crown (5 short 4-sided points, red jewel). */
  hat_icecrown: { slot: "head", build(m) { const k = m.headR / 7.4, g = [
    part(cyl(12), trs(0, 1.2 * k, 0, 0, 0, 0, 5.2 * k, 2.4 * k, 5.2 * k), "#9FD8F5"),
    part(cyl(12), trs(0, 2.5 * k, 0, 0, 0, 0, 5.35 * k, 0.6 * k, 5.35 * k), "#EAF8FF")];
    const N = 7;
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, tall = i % 2 === 0, h = (tall ? 6.4 : 4.3) * k, r = 4.3 * k;
      const lean = 0.22, cx = Math.cos(a), cz = Math.sin(a);
      g.push(part(new T.CylinderGeometry(0.12, 1, 1, 6), trs(cx * r + cx * lean * h * 0.5, 2.4 * k + h * 0.5, cz * r + cz * lean * h * 0.5, cz * lean, 0, -cx * lean, 1.25 * k, h, 1.25 * k), tall ? "#7CC8F0" : "#BFE6FF"));
      g.push(part(new T.ConeGeometry(1, 1, 6), trs(cx * (r + lean * h) , 2.4 * k + h + 0.9 * k, cz * (r + lean * h), cz * lean, 0, -cx * lean, 0.55 * k, 1.9 * k, 0.55 * k), "#F4FCFF")); }
    g.push(part(new T.SphereGeometry(1, 6, 4), trs(5.3 * k, 1.3 * k, 0, 0, 0, 0, 0.9 * k, 1.3 * k, 0.9 * k), "#EAF8FF"));
    return merge(g); } }
};
const GEAR_PRESETS = { off: [], hat: ["straw", "goggles"], full: ["straw", "goggles", "backpack", "wingband", "ribbon"], crown: ["crown", "ribbon"], prop: ["propeller", "goggles", "backpack"] };
function equipItem(bird, id) {
  const def = ITEMS[id]; if (!def) return null;
  const slots = def.slot === "wing" ? ["wingL", "wingR"] : [def.slot]; const out = [];
  for (const sl of slots) { const geo = def.build(bird.metrics); const grp = withHull(geo, vc("lam"), 0.45, bird.sockets[sl], "item:" + id).g;
    if (sl === "wingR") grp.scale.y = -1; out.push(grp); bird.hulls.push(...grp.children.filter(c => c.userData.hull)); }
  if (def.also && !bird.__also) { bird.__also = 1; for (const a of def.also) if (ITEMS[a]) out.push(...(equipItem(bird, a) || [])); bird.__also = 0; } // event costumes: head piece + back piece
  return out;
}
/* Long scarves: monet.js marks 11 scarves long: true and every event scarf (event-collect.js) is long: true, but the render
   path only hands the studio the scarf colours (col, col2). Each long scarf's colour pair is unique in the catalogs, so the
   pair is looked up here (read-only) and the tails get SCARF_LONG_K × length. Geometry only; colours unchanged. */
const SCARF_LONG_K = 1.6;
let _longPairs = null;
function scarfLongK(col, col2) {
  if (!_longPairs) { _longPairs = new Set();
    const add = list => { try { for (const d of list || []) if (d && d.long && d.col) _longPairs.add(String(d.col).toLowerCase() + "|" + String(d.col2 || "").toLowerCase()); } catch (e) {} };
    try { add(window.MONET && MONET.COSMETICS && MONET.COSMETICS.scarf); } catch (e) {}
    try { add(window.DW_COLLECT && DW_COLLECT.CATALOG && DW_COLLECT.CATALOG.cat && DW_COLLECT.CATALOG.cat.scarf); } catch (e) {}
    if (!_longPairs.size) _longPairs = null; }
  return _longPairs && _longPairs.has(String(col || "").toLowerCase() + "|" + String(col2 || "").toLowerCase()) ? SCARF_LONG_K : 1;
}
function buildScarf(bird, col, col2) {
  const m = bird.metrics, g = new T.Group(); g.name = "scarf";
  const ring = [part(cyl(14), trs(0, 0, 0, 0, 0, Math.PI / 2, m.neckY + 1.2, 4.2, m.neckZ + 1.2), col)];
  if (col2) ring.push(part(cyl(14), trs(0, 0, 0, 0, 0, Math.PI / 2, m.neckY + 1.35, 1.4, m.neckZ + 1.35), col2));
  withHull(merge(ring), vc("lam"), 0.45, g);
  const tails = new T.Group(); tails.name = "scarfTails"; tails.position.set(-1.5, m.neckY * 0.6, m.neckZ * 0.7); g.add(tails);
  const tm = new T.Mesh(scarfTailsGeo(col, col2, scarfLongK(col, col2)), vc("lam")); tm.frustumCulled = false; tails.add(tm); // B-12b: volumetric ribbons (see poseScarfTails)
  return g;
}

/* ============================================================
   B-12 FLIGHT ANIMATION (shared by every bird, render-only). Root cause of the "shrinking wings" (checkpoints/B12.md):
   the old rig swung one rigid wing slab about the body's long axis, i.e. towards/away from the near-orthographic side
   camera, so its projected length followed sin(elevation): 27→58 px on Tornis (min/max 0.47), far wing 0.25.
   New system: the wing plane stays facing the camera (constant small lean), the stroke is a rotation in that plane from
   the shoulder, the hand bends at the elbow and the wrist (fold on the upstroke, lag behind the motion), primary feathers
   rotate individually with a phase offset, the body bobs/pitches with the stroke. Bone lengths never change; only the
   deliberate upstroke/dive fold shortens the span. Inputs: the flap event (B.since restarting), B.vy, S.time — the same
   presentation copy the old pose used. Never touches S, physics or the hitbox (the rig is a child of the bird root).
   Each bird has its own flight character (FLIGHT table). Reduced motion: one soft beat per tap, smaller amplitude, no bob,
   no feather flutter, no idle/glide oscillation, static menu pose.
   ============================================================ */
const FLIGHT_DEFAULTS = { twist0: 0.3 }; // constant feathering; 0.5 cost 7 % projected span (metric 19 nov)
const FLIGHT_BASE = {
  // tip elevation above horizontal-back (deg) for the stroke top/bottom, glide and dive; hz = wingbeats/s; beats per tap;
  // dsf = downstroke share of the cycle; fold (0..1 of foldE/foldW rad) on the upstroke; lag = hand lag (rad); feather = primary flutter (rad)
  // These flight values are restored to the approved O2 feather-wing motion. Keep the approved Tornis stroke at 100° (66° / −34°).
  tornisA: { top: 66, bot: -34, glide: 18, dive: 6, hz: 9, beats: 2, dsf: 0.55, foldE: 0.10, foldW: 0.10, diveFold: 0.85, lag: 0.06, feather: 0.06,
    tilt: 0.08, twist: 0.03, bob: 0.35, pitch: 0.03, glideOsc: 0.025, glideFold: 0.22, spread: 0.04 }, // swift: approved O2 flight profile
  glod: { top: 70, bot: -32, glide: 22, dive: 2, hz: 11, beats: 3, dsf: 0.55, foldE: 0.30, foldW: 0.42, diveFold: 0.92, lag: 0.12, feather: 0.10,
    tilt: 0.06, twist: 0.05, bob: 0.8, pitch: 0.06, glideOsc: 0.02, glideFold: 0.30, spread: 0.09 },    // robin: O2 glide/fold profile restored
  frost: { top: 66, bot: -26, glide: 30, dive: 8, hz: 4.8, beats: 2, dsf: 0.56, foldE: 0.18, foldW: 0.26, diveFold: 0.65, lag: 0.16, feather: 0.1,
    tilt: 0.08, twist: 0.05, bob: 0.5, pitch: 0.045, glideOsc: 0.03, glideFold: 0.08, spread: 0.06 },  // tern: O2 glide/fold profile restored
  rodhake: { top: 70, bot: -32, glide: 22, dive: 2, hz: 11.2, beats: 3, dsf: 0.55, foldE: 0.30, foldW: 0.42, diveFold: 0.92, lag: 0.12, feather: 0.10, tilt: 0.06, twist: 0.05, bob: 0.85, pitch: 0.06, glideOsc: 0.02, glideFold: 0.30, spread: 0.09 },
  kungsfiskare: { top: 64, bot: -28, glide: 16, dive: 4, hz: 8.2, beats: 2, dsf: 0.56, foldE: 0.22, foldW: 0.3, diveFold: 0.8, lag: 0.1, feather: 0.08, tilt: 0.05, twist: 0.04, bob: 0.45, pitch: 0.04, glideOsc: 0.02, glideFold: 0.2, spread: 0.07 },
  lunnefagel: { top: 62, bot: -26, glide: 18, dive: 3, hz: 7.2, beats: 2, dsf: 0.55, foldE: 0.26, foldW: 0.34, diveFold: 0.85, lag: 0.12, feather: 0.08, tilt: 0.05, twist: 0.04, bob: 0.55, pitch: 0.045, glideOsc: 0.02, glideFold: 0.24, spread: 0.08 },
  papegoja: { top: 68, bot: -30, glide: 20, dive: 4, hz: 9.2, beats: 3, dsf: 0.55, foldE: 0.28, foldW: 0.36, diveFold: 0.88, lag: 0.12, feather: 0.1, tilt: 0.06, twist: 0.05, bob: 0.6, pitch: 0.05, glideOsc: 0.025, glideFold: 0.26, spread: 0.08 },
  kolibri: { top: 72, bot: -36, glide: 28, dive: 8, hz: 16, beats: 4, dsf: 0.5, foldE: 0.12, foldW: 0.16, diveFold: 0.55, lag: 0.04, feather: 0.06, tilt: 0.04, twist: 0.04, bob: 0.25, pitch: 0.03, glideOsc: 0.04, glideFold: 0.12, spread: 0.05 },
  flamingo: { top: 60, bot: -22, glide: 26, dive: 6, hz: 5.6, beats: 2, dsf: 0.56, foldE: 0.2, foldW: 0.28, diveFold: 0.7, lag: 0.14, feather: 0.08, tilt: 0.05, twist: 0.04, bob: 0.4, pitch: 0.04, glideOsc: 0.02, glideFold: 0.16, spread: 0.06 },
  uggla: { top: 58, bot: -20, glide: 24, dive: 2, hz: 5.2, beats: 2, dsf: 0.58, foldE: 0.32, foldW: 0.4, diveFold: 0.9, lag: 0.14, feather: 0.07, tilt: 0.04, twist: 0.04, bob: 0.3, pitch: 0.03, glideOsc: 0.015, glideFold: 0.28, spread: 0.1 },
  kristalluggla: { top: 58, bot: -20, glide: 24, dive: 2, hz: 5.2, beats: 2, dsf: 0.58, foldE: 0.32, foldW: 0.4, diveFold: 0.9, lag: 0.14, feather: 0.07, tilt: 0.04, twist: 0.04, bob: 0.3, pitch: 0.03, glideOsc: 0.015, glideFold: 0.28, spread: 0.1 },
  skuggkraka: { top: 64, bot: -28, glide: 20, dive: 6, hz: 7.4, beats: 2, dsf: 0.55, foldE: 0.2, foldW: 0.28, diveFold: 0.8, lag: 0.12, feather: 0.09, tilt: 0.07, twist: 0.05, bob: 0.4, pitch: 0.045, glideOsc: 0.025, glideFold: 0.18, spread: 0.06 },
  kungsorn: { top: 62, bot: -24, glide: 28, dive: 6, hz: 5.0, beats: 2, dsf: 0.57, foldE: 0.22, foldW: 0.3, diveFold: 0.72, lag: 0.16, feather: 0.08, tilt: 0.06, twist: 0.05, bob: 0.35, pitch: 0.04, glideOsc: 0.02, glideFold: 0.14, spread: 0.07 },
  havsorn: { top: 62, bot: -24, glide: 28, dive: 6, hz: 4.9, beats: 2, dsf: 0.57, foldE: 0.22, foldW: 0.3, diveFold: 0.72, lag: 0.16, feather: 0.08, tilt: 0.06, twist: 0.05, bob: 0.35, pitch: 0.04, glideOsc: 0.02, glideFold: 0.14, spread: 0.07 },
  gripfagel: { top: 64, bot: -26, glide: 26, dive: 6, hz: 5.3, beats: 2, dsf: 0.56, foldE: 0.24, foldW: 0.32, diveFold: 0.75, lag: 0.15, feather: 0.09, tilt: 0.06, twist: 0.05, bob: 0.4, pitch: 0.045, glideOsc: 0.02, glideFold: 0.16, spread: 0.08 },
  tunderfagel: { top: 68, bot: -32, glide: 22, dive: 8, hz: 8.4, beats: 2, dsf: 0.54, foldE: 0.16, foldW: 0.22, diveFold: 0.8, lag: 0.1, feather: 0.1, tilt: 0.08, twist: 0.05, bob: 0.4, pitch: 0.05, glideOsc: 0.03, glideFold: 0.16, spread: 0.05 },
  draktrana: { top: 60, bot: -24, glide: 26, dive: 6, hz: 5.5, beats: 2, dsf: 0.56, foldE: 0.2, foldW: 0.28, diveFold: 0.74, lag: 0.14, feather: 0.08, tilt: 0.05, twist: 0.04, bob: 0.38, pitch: 0.04, glideOsc: 0.02, glideFold: 0.16, spread: 0.06 },
  regnbagsparadis: { top: 66, bot: -28, glide: 22, dive: 5, hz: 7.2, beats: 2, dsf: 0.55, foldE: 0.22, foldW: 0.3, diveFold: 0.82, lag: 0.12, feather: 0.1, tilt: 0.06, twist: 0.05, bob: 0.45, pitch: 0.045, glideOsc: 0.025, glideFold: 0.2, spread: 0.07 },
  fenix: { top: 70, bot: -30, glide: 24, dive: 8, hz: 6.6, beats: 2, dsf: 0.55, foldE: 0.2, foldW: 0.28, diveFold: 0.78, lag: 0.12, feather: 0.12, tilt: 0.07, twist: 0.05, bob: 0.45, pitch: 0.05, glideOsc: 0.03, glideFold: 0.18, spread: 0.07 },
  isfagel: { top: 68, bot: -28, glide: 26, dive: 6, hz: 6.2, beats: 2, dsf: 0.55, foldE: 0.2, foldW: 0.28, diveFold: 0.76, lag: 0.13, feather: 0.1, tilt: 0.06, twist: 0.05, bob: 0.4, pitch: 0.045, glideOsc: 0.025, glideFold: 0.16, spread: 0.06 },
  stjarnfagel: { top: 66, bot: -28, glide: 24, dive: 6, hz: 7.0, beats: 2, dsf: 0.55, foldE: 0.18, foldW: 0.26, diveFold: 0.8, lag: 0.11, feather: 0.11, tilt: 0.06, twist: 0.05, bob: 0.42, pitch: 0.045, glideOsc: 0.03, glideFold: 0.16, spread: 0.06 }
};
const FLIGHT_BIRD = { // individual flight character per skin; species baselines live in FLIGHT_BASE
  tornis: {}, sunny: { hz: 8.4, glideOsc: 0.032 }, guld: { hz: 7.8, top: 62, bot: 2, lag: 0.08 }, natt: { hz: 7, lag: 0.1, feather: 0.09, bob: 0.3 },
  neon: { hz: 10.5, beats: 3, top: 54, bot: 10, lag: 0.04 }, kosmos: { hz: 6.6, beats: 2, glideOsc: 0.05, top: 62, bot: 0, feather: 0.08 },
  lagoon: { hz: 8, lag: 0.09, bot: 2 }, ang: { hz: 9.6, glideOsc: 0.035, spread: 0.05 },
  glod: { hz: 11.4, beats: 3, lag: 0.15, feather: 0.12, bob: 0.95, pitch: 0.07 }, // species glide/fold values live in FLIGHT_BASE.glod
  frost: { hz: 4.4, beats: 2, lag: 0.2, feather: 0.08, bob: 0.42, glideOsc: 0.018, spread: 0.045 }, // tern: slow, broad strokes and long glides
  atelier: { hz: 8.6, glideOsc: 0.03 }, solglimt: { hz: 9.2, bob: 0.4 }, havsbris: { hz: 8.2, lag: 0.09 },
  ember: { hz: 9.0, feather: 0.1 }, lonn: { hz: 8.8, spread: 0.05 }, polar: { hz: 7.6, lag: 0.1 },
  rodhake: { hz: 11.0, beats: 3, bob: 0.9 }, rodhake_sno: { hz: 10.4, bob: 0.7 }, rodhake_skymning: { hz: 10.8, lag: 0.13 },
  kungsfiskare: { hz: 8.0 }, kungsfiskare_jade: { hz: 8.1 }, kungsfiskare_sol: { hz: 8.4, bob: 0.5 },
  lunnefagel: { hz: 7.0 }, lunnefagel_skymning: { hz: 7.1 }, lunnefagel_is: { hz: 6.8, lag: 0.14 },
  papegoja: { hz: 9.0, beats: 3 }, papegoja_solros: { hz: 9.3 }, papegoja_natt: { hz: 8.6, lag: 0.13 },
  kolibri: { hz: 16.4, beats: 4, bob: 0.2 }, kolibri_rubin: { hz: 16.8, beats: 4 }, kolibri_smaragd: { hz: 16.0, beats: 4 },
  flamingo: { hz: 5.5 }, flamingo_korall: { hz: 5.6 }, flamingo_skymning: { hz: 5.4, lag: 0.15 },
  uggla: { hz: 5.0, lag: 0.15 }, uggla_sno: { hz: 4.8 }, uggla_skogsbrun: { hz: 5.1 },
  kristalluggla: { hz: 5.0, feather: 0.09 }, kristalluggla_ametist: { hz: 5.1 }, kristalluggla_is: { hz: 4.9 },
  skuggkraka: { hz: 7.3 }, skuggkraka_mane: { hz: 7.0, glideOsc: 0.03 }, skuggkraka_ember: { hz: 7.6, feather: 0.11 },
  kungsorn: { hz: 4.9, lag: 0.17 }, kungsorn_sol: { hz: 5.1 }, kungsorn_berg: { hz: 4.8 },
  havsorn: { hz: 4.8, lag: 0.17 }, havsorn_storm: { hz: 5.0 }, havsorn_midnatt: { hz: 4.7 },
  gripfagel: { hz: 5.2, lag: 0.16 }, gripfagel_sand: { hz: 5.3 }, gripfagel_sol: { hz: 5.4, bob: 0.45 },
  tunderfagel: { hz: 8.5, feather: 0.12 }, tunderfagel_natt: { hz: 8.2 }, tunderfagel_sol: { hz: 8.8 },
  draktrana: { hz: 5.4 }, draktrana_ember: { hz: 5.6, feather: 0.1 }, draktrana_sjon: { hz: 5.3 },
  regnbagsparadis: { hz: 7.1, feather: 0.12 }, regnbagsparadis_skymning: { hz: 7.0 }, regnbagsparadis_natt: { hz: 6.8, glideOsc: 0.035 },
  fenix: { hz: 6.7, feather: 0.14, bob: 0.5 }, isfagel: { hz: 6.2, lag: 0.14 }, stjarnfagel: { hz: 7.0, feather: 0.13, glideOsc: 0.035 }
};
/* 6b (Martin t161u, "the wingbeat could be calmed down a bit"): one global calm factor on the visual flight timing for all
   species. Wingbeat frequency −25 %, body bob/pitch and primary flutter −20 %. The approved stroke angles (Tornis 66°/−34°)
   and beats per tap are unchanged, so a tap still enters the downstroke in the same frame. Never touches S or physics. */
const FLIGHT_CALM = { hz: 0.75, body: 0.8 };
const D2R = Math.PI / 180, TAU2 = Math.PI * 2;
const sstep = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
function flightParams(b, palId, rm) {
  const k = palId + "|" + b.plan + "|" + (rm ? 1 : 0); if (b._flk === k) return b._flp;
  const P = Object.assign({}, FLIGHT_DEFAULTS, FLIGHT_BASE[b.plan] || FLIGHT_BASE.tornisA, FLIGHT_BIRD[palId] || {});
  P.hz *= FLIGHT_CALM.hz; P.bob *= FLIGHT_CALM.body; P.pitch *= FLIGHT_CALM.body; P.feather *= FLIGHT_CALM.body; // 6b: calmer wingbeat for every species (visual timing only)
  const sk = b.p.sickle, sweep = Math.atan2(b.p.span * (0.45 + 0.3 * sk), b.p.span) / D2R; // tip direction vs. span axis (sickle)
  const th = e => (90 - e - sweep) * D2R; // tip elevation → stroke angle (rotation in the wing plane, 0 = span axis up)
  if (rm) { const m = (P.top + P.bot) / 2, a = (P.top - P.bot) / 2 * 0.6; P.top = m + a; P.bot = m - a; P.hz *= 0.75; P.beats = 1; P.bob = 0; P.pitch = 0; P.feather = 0; P.glideOsc = 0; P.lag *= 0.6; }
  P.thTop = th(P.top); P.thBot = th(P.bot); P.thGlide = th(P.glide); P.thDive = th(P.dive);
  P.mean = (P.thTop + P.thBot) / 2; P.amp = (P.thBot - P.thTop) / 2;
  // phase on the downstroke where the stroke passes the glide angle: a tap starts there, so the pose is continuous
  const c = Math.max(-1, Math.min(1, -(P.thGlide - P.mean) / P.amp)); P.phi0 = Math.acos(c) / TAU2 * 2 * P.dsf; // g = phi/(2 dsf) on the downstroke
  b._flk = k; b._flp = P; return P;
}
function strokeAt(P, phi) { // phi ∈ [0,1): 0 = top; downstroke takes dsf of the cycle. Returns angle, upstroke fold 0..1, normalised velocity −1..1
  const f = phi - Math.floor(phi), g = f < P.dsf ? 0.5 * f / P.dsf : 0.5 + 0.5 * (f - P.dsf) / (1 - P.dsf);
  const th = P.mean - P.amp * Math.cos(TAU2 * g), dg = f < P.dsf ? 0.5 / P.dsf : 0.5 / (1 - P.dsf);
  const vel = Math.sin(TAU2 * g) * dg * P.dsf * 2; // dθ/dφ / (π·amp/dsf), +1 ≈ peak downstroke speed
  const fold = g > 0.5 ? Math.pow(Math.sin(Math.PI * (g - 0.5) * 2), 2) : 0;
  return { th, fold, vel, g };
}
const QGP = new T.Quaternion().setFromEuler(new T.Euler(0.24, -0.3, 0)).invert(); // gameplay rig yaw/bank: the wing plane is defined in the bird-root frame
const _qa = new T.Quaternion(), _qb = new T.Quaternion(), _ex = new T.Vector3(1, 0, 0), _ey = new T.Vector3(0, 1, 0), _ez = new T.Vector3(0, 0, 1);
function wingQuat(out, side, th, tilt, twist) { // root-space orientation: Rz(th) · Rx(±tilt) · Ry(±twist) · Rx(∓π/2)  (span axis → +y, lean towards/away from the camera)
  out.setFromAxisAngle(_ez, th); _qa.setFromAxisAngle(_ex, side * tilt); out.multiply(_qa); _qa.setFromAxisAngle(_ey, side * twist); out.multiply(_qa);
  _qa.setFromAxisAngle(_ex, -side * Math.PI / 2); out.multiply(_qa); return out.premultiply(QGP); }
function skinWing(mesh, aE, aW, bE, fAng) { // CPU skin in the wing-geometry frame (x = chord, z = ±span, y = normal); angles are tip-forward positive
  const info = mesh.userData.skinInfo; if (!info) return; const geo = mesh.geometry, pa = geo.getAttribute("position"), na = geo.getAttribute("normal");
  let sk = mesh.userData.skin;
  if (!sk || sk.geo !== geo) { // (re)build after baking: base pose + per-vertex span weights + feather index
    const n = pa.count, J = info.joints, sd = info.side, base = pa.array.slice(), nb = na.array.slice(), wE = new Float32Array(n), wW = new Float32Array(n), fk = new Int8Array(n).fill(-1);
    for (const [k, f] of info.feathers.entries()) for (let i = f.range[0]; i < f.range[0] + f.range[1]; i++) fk[i] = k;
    for (let i = 0; i < n; i++) { const u = fk[i] >= 0 ? info.feathers[fk[i]].u : sd * base[i * 3 + 2]; wE[i] = sstep((u - J.uE + J.dE) / (2 * J.dE)); wW[i] = sstep((u - J.uW + J.dW) / (2 * J.dW)); }
    sk = mesh.userData.skin = { geo, base, nb, wE, wW, fk, n }; }
  const J = info.joints, sd = info.side, P = pa.array, N = na.array, B = sk.base, NB = sk.nb, zE = sd * J.uE, zW = sd * J.uW;
  for (let i = 0; i < sk.n; i++) {
    let x = B[i * 3], y = B[i * 3 + 1], z = B[i * 3 + 2], nx = NB[i * 3], ny = NB[i * 3 + 1], nz = NB[i * 3 + 2], c, s, t;
    const k = sk.fk[i];
    if (k >= 0) { const f = info.feathers[k], a = sd * fAng[k], rx = f.root[0], rz = sd * f.root[1]; c = Math.cos(a); s = Math.sin(a); // feather about its own root (in-plane)
      const dx = x - rx, dz = z - rz; x = rx + dx * c + dz * s; z = rz - dx * s + dz * c; t = nx * c + nz * s; nz = -nx * s + nz * c; nx = t; }
    const ww = sk.wW[i], we = sk.wE[i];
    if (ww > 0) { const a = sd * aW * ww; c = Math.cos(a); s = Math.sin(a); const dx = x - J.xW, dz = z - zW; x = J.xW + dx * c + dz * s; z = zW - dx * s + dz * c; t = nx * c + nz * s; nz = -nx * s + nz * c; nx = t; }
    if (we > 0) { let a = sd * aE * we; c = Math.cos(a); s = Math.sin(a); let dx = x - J.xE, dz = z - zE; x = J.xE + dx * c + dz * s; z = zE - dx * s + dz * c; t = nx * c + nz * s; nz = -nx * s + nz * c; nx = t;
      a = sd * bE * we; c = Math.cos(a); s = Math.sin(a); dz = z - zE; const y2 = y * c - dz * s; z = zE + y * s + dz * c; y = y2; t = ny * c - nz * s; nz = ny * s + nz * c; ny = t; } // out-of-plane camber at the elbow
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; N[i * 3] = nx; N[i * 3 + 1] = ny; N[i * 3 + 2] = nz;
  }
  pa.needsUpdate = true; na.needsUpdate = true;
}
const wingMeshOf = piv => { let m = null; piv.traverse(n => { if (!m && n.isMesh && !n.userData.hull && n.userData.skinInfo) m = n; }); return m; };
/* state machine (presentation only): continuous cycle counter, flap weight w, smoothed dive/dead blends */
function flyPose(bird, B, t, rm) {
  const P = flightParams(bird, B.palId, rm), F = bird.fly || (bird.fly = { cyc: 0, end: 0, w: 0, wl: 0, dive: 0, dead: 0, last: null, tp: null });
  let dt = F.tp == null ? 0 : t - F.tp; if (dt < 0 || dt > 0.5) { dt = 0; F.w = F.wl = 0; F.cyc = F.end = Math.floor(F.cyc); } dt = Math.min(dt, 0.05); F.tp = t;
  const menu = !!B.menu, dead = !!B.dead;
  const tap = !menu && !dead && B.since != null && (F.last == null || B.since < F.last - 1e-4); F.last = menu || dead ? null : B.since;
  if (tap) { if (F.wl < 0.05 && F.cyc >= F.end) { F.cyc = Math.floor(F.cyc) + 1 + P.phi0; F.end = Math.floor(F.cyc) + P.beats; } // from glide: enter the downstroke at the glide angle (continuous)
    else F.end = Math.max(F.end, (F.cyc >= F.end ? F.cyc : Math.ceil(F.cyc)) + P.beats - (F.cyc >= F.end ? 0 : 1)); } // mid-beat or fading: keep the phase, add beats
  const hover = menu && !rm, hz = hover ? P.hz * 0.4 : P.hz;
  if (hover && F.cyc + 1 > F.end) F.end = Math.floor(F.cyc) + 2;
  const active = F.cyc < F.end;
  if (active) F.cyc = Math.min(F.end, F.cyc + dt * hz); // beats end on the stroke top (zero velocity), then w eases the top pose into the glide pose
  F.wl = active ? Math.min(1, F.wl + dt / 0.05) : Math.max(0, F.wl - dt / (rm ? 0.1 : 0.16)); F.w = sstep(F.wl);
  const diveT = dead || menu ? 0 : sstep(((B.vy || 0) - 260) / 200); F.dive += (diveT - F.dive) * Math.min(1, dt * 12); if (dt === 0) F.dive = diveT;
  F.dead += ((dead ? 1 : 0) - F.dead) * Math.min(1, dt * 10); if (dt === 0) F.dead = dead ? 1 : 0;
  const osc = rm ? 0 : P.glideOsc * Math.sin(t * TAU2 * 0.55);
  // base (glide ↔ dive ↔ dead) pose
  const thBase = P.thGlide + osc + (P.thDive - P.thGlide) * F.dive + (125 * D2R - P.thGlide) * F.dead;
  const foldBase = P.glideFold + (P.diveFold - P.glideFold) * F.dive + (0.35 - P.glideFold) * F.dead;
  const st = strokeAt(P, F.cyc), amp = hover ? 0.7 : 1, w = F.w * (1 - F.dead);
  const thS = P.mean + (st.th - P.mean) * amp + (hover ? (P.thGlide - P.mean) * 0.4 : 0);
  const th = thBase + (thS - thBase) * w, fold = foldBase + (st.fold * amp - foldBase) * w, vel = st.vel * w * amp;
  const tilt = P.tilt + 0.03 * w * Math.sin(TAU2 * st.g), twist = P.twist0 - P.twist * vel; // twist0: constant feathering about the span axis (slimmer, shaded planform; span length unaffected)
  const aE = -P.foldE * fold + P.lag * 0.4 * vel, aW = -P.foldW * fold + P.lag * 0.6 * vel, bE = 0.04 + 0.03 * w * Math.cos(TAU2 * st.g);
  const nF = (bird.p.anat && bird.p.anat.primaries) || 4, fAng = [];
  for (let k = 0; k < nF; k++) { const c = k - (nF - 1) / 2; fAng.push(P.spread * c * (1 - fold * 0.8) - 0.05 * fold * k + P.feather * w * Math.sin(TAU2 * (F.cyc - 0.08 * k)) + P.lag * 0.5 * vel * (k + 1) / nF + (rm ? 0 : 0.012 * (1 - w) * Math.sin(t * 7.3 + k * 1.7))); }
  if (bird.fw) { // B-12b feather wing: same state machine (phase, flap weight, dive, dead, hover, reduced motion)
    poseFeather(bird.fw, { phi: F.cyc, w: F.w, dive: F.dive, dead: F.dead, amp: amp * (rm ? 0.6 : 1), rm, t, glideOsc: osc, profile: P });
    const g = bird.fw.out.g; bird.flyBob = P.bob * 2 * w * -Math.cos(TAU2 * g) * amp * (rm ? 0 : 1); bird.flyPitch = P.pitch * w * Math.sin(TAU2 * (g - 0.1)) * amp * (rm ? 0 : 1);
    F.out = { th, fold: bird.fw.out.fold, w, dive: F.dive, cyc: F.cyc, tap, vel: bird.fw.out.vel, elev: bird.fw.out.elev }; return; }
  const wl = bird.parts.wingL, wr = bird.parts.wingR, farOff = 24 * D2R;
  wingQuat(wl.quaternion, 1, th, tilt, twist); wingQuat(wr.quaternion, -1, th + farOff, tilt * 0.8, twist);
  const ml = bird.wingMeshL || (bird.wingMeshL = wingMeshOf(wl)), mr = bird.wingMeshR || (bird.wingMeshR = wingMeshOf(wr));
  if (ml) skinWing(ml, aE, aW, bE, fAng); if (mr) skinWing(mr, aE, aW, bE, fAng);
  // body follows the stroke: lift on the downstroke, slight nose-up (applied on the root, after the game's position/rotation)
  bird.flyBob = P.bob * w * -Math.cos(TAU2 * st.g) * amp; bird.flyPitch = P.pitch * w * Math.sin(TAU2 * st.g) * amp;
  F.out = { th, fold, w, dive: F.dive, cyc: F.cyc, tap };
}
/* ============================================================
   B-12b FEATHER WING (shared approved feather rig with species-specific plans for Tornis, Glöd and Frost; render-only).
   Replaces the B-12 slab wing (one flat sickle slab + 4 slab primaries, read as "two stiff triangles") with an anatomical rig:
     shoulder (elevation · sweep · pronation) → humerus → ELBOW (flex · dihedral) → forearm → WRIST (flex · dihedral · supination) → hand
   53 feathers per wing, all instances of ONE closed feather blade. Tornis keeps its approved table; Glöd and Frost use their own proportions/bone lengths,
   8 greater / 6 primary / 7 median / 8 lesser coverts (rounded tips, thin ink), 4 scapulars over the wing root; + 3 bone sleeves.
   Draw calls: feathers + feather hull + sleeves + sleeve hull = 4 (B-12 wings were 4). Hulls are bird.hulls ⇒ hidden on the
   low quality tier (−50 % feather triangles). Per-instance iShape = (load bend, sickle curve, ±width (− = rounded covert), ink/len).
   Driven by the B-12 flight state machine (flyPose: phase, flap weight, dive, dead, hover, reduced motion); never touches S.
   ============================================================ */
const FW_PLANS = {
  // Tornis: the already-approved long sickle swift rig. Keep this profile unchanged.
  tornisA: { bones: { hum: 4.6, fore: 8.2, hand: 9.6 }, shoulder: [0.6, 4.6, 4.3], feathers: {} },
  // Glöd: robin-like body plan – shorter, broader, rounder wing with a broad covert layer.
  glod: { bones: { hum: 4.8, fore: 8.0, hand: 8.4 }, shoulder: [0.4, 5.2, 5.0],
    feathers: { primaryLength: 0.78, primaryWidth: 1.28, primaryFanX: 1.35, primaryCurve: 0.58, secondaryLength: 1.12, secondaryWidth: 1.16, covertLength: 1.08, covertWidth: 1.12, coverStack: 0.32 },
    articulation: { baseYaw: -18, sweepF: -16, elbowE: 18, elbowF: 70, wristE: -25, wristF: -98, pron: 8, foldMax: 0.82, fanBoost: 0.28, bend: 0.16, elbowUp: 38, handDown: 52 } },
  // Frost: tern-like body plan – longer, narrower, swept wing with extended outer primaries.
  frost: { bones: { hum: 5.0, fore: 9.5, hand: 10.8 }, shoulder: [0.8, 4.0, 3.7],
    feathers: { primaryLength: 1.16, primaryWidth: 0.82, primaryFanX: -0.45, primaryCurve: 1.22, secondaryLength: 0.98, secondaryWidth: 0.9, covertLength: 0.9, covertWidth: 0.92, coverStack: 0.08 },
    articulation: { baseYaw: -28, sweepF: -28, elbowE: 16, elbowF: 54, wristE: -25, wristF: -76, pron: 11, foldMax: 0.56, fanBoost: 0.12, bend: 0.1, elbowUp: 24, handDown: 36 } },
  rodhake: { bones: { hum: 4.7, fore: 7.8, hand: 8.2 }, shoulder: [0.4, 5.1, 5.0],
    feathers: { primaryLength: 0.76, primaryWidth: 1.26, primaryFanX: 1.3, primaryCurve: 0.56, secondaryLength: 1.1, secondaryWidth: 1.14, covertLength: 1.06, covertWidth: 1.1, coverStack: 0.3 },
    articulation: { baseYaw: -18, sweepF: -16, elbowE: 18, elbowF: 70, wristE: -25, wristF: -98, pron: 8, foldMax: 0.82, fanBoost: 0.28, bend: 0.16, elbowUp: 38, handDown: 52 } },
  kungsfiskare: { bones: { hum: 4.4, fore: 7.2, hand: 7.6 }, shoulder: [0.5, 5.0, 4.8],
    feathers: { primaryLength: 0.72, primaryWidth: 1.22, primaryFanX: 1.1, primaryCurve: 0.5, secondaryLength: 1.06, secondaryWidth: 1.12, covertLength: 1.02, covertWidth: 1.08, coverStack: 0.28 },
    articulation: { baseYaw: -16, sweepF: -14, elbowE: 16, elbowF: 64, wristE: -22, wristF: -90, pron: 8, foldMax: 0.78, fanBoost: 0.24, bend: 0.14, elbowUp: 34, handDown: 48 } },
  lunnefagel: { bones: { hum: 4.6, fore: 7.6, hand: 8.0 }, shoulder: [0.4, 5.2, 5.1],
    feathers: { primaryLength: 0.74, primaryWidth: 1.24, primaryFanX: 1.2, primaryCurve: 0.52, secondaryLength: 1.08, secondaryWidth: 1.14, covertLength: 1.04, covertWidth: 1.1, coverStack: 0.3 },
    articulation: { baseYaw: -17, sweepF: -15, elbowE: 17, elbowF: 66, wristE: -24, wristF: -92, pron: 8, foldMax: 0.8, fanBoost: 0.26, bend: 0.15, elbowUp: 36, handDown: 50 } },
  papegoja: { bones: { hum: 4.8, fore: 8.0, hand: 8.6 }, shoulder: [0.45, 5.1, 5.0],
    feathers: { primaryLength: 0.82, primaryWidth: 1.2, primaryFanX: 1.15, primaryCurve: 0.62, secondaryLength: 1.1, secondaryWidth: 1.12, covertLength: 1.06, covertWidth: 1.1, coverStack: 0.28 },
    articulation: { baseYaw: -18, sweepF: -16, elbowE: 18, elbowF: 68, wristE: -24, wristF: -94, pron: 8, foldMax: 0.8, fanBoost: 0.26, bend: 0.15, elbowUp: 36, handDown: 50 } },
  kolibri: { bones: { hum: 3.4, fore: 5.8, hand: 6.2 }, shoulder: [0.3, 4.0, 3.8],
    feathers: { primaryLength: 0.62, primaryWidth: 1.05, primaryFanX: 0.8, primaryCurve: 0.48, secondaryLength: 0.92, secondaryWidth: 1.0, covertLength: 0.9, covertWidth: 0.98, coverStack: 0.2 },
    articulation: { baseYaw: -14, sweepF: -12, elbowE: 14, elbowF: 58, wristE: -18, wristF: -80, pron: 6, foldMax: 0.6, fanBoost: 0.16, bend: 0.1, elbowUp: 28, handDown: 40 } },
  flamingo: { bones: { hum: 4.8, fore: 8.8, hand: 9.4 }, shoulder: [0.6, 4.4, 4.2],
    feathers: { primaryLength: 0.96, primaryWidth: 0.95, primaryFanX: 0.2, primaryCurve: 0.9, secondaryLength: 1.02, secondaryWidth: 1.0, covertLength: 0.96, covertWidth: 0.98, coverStack: 0.14 },
    articulation: { baseYaw: -22, sweepF: -20, elbowE: 16, elbowF: 60, wristE: -26, wristF: -84, pron: 9, foldMax: 0.68, fanBoost: 0.16, bend: 0.12, elbowUp: 28, handDown: 42 } },
  uggla: { bones: { hum: 5.0, fore: 8.2, hand: 8.6 }, shoulder: [0.3, 5.4, 5.4],
    feathers: { primaryLength: 0.84, primaryWidth: 1.32, primaryFanX: 1.5, primaryCurve: 0.5, secondaryLength: 1.16, secondaryWidth: 1.2, covertLength: 1.12, covertWidth: 1.18, coverStack: 0.36 },
    articulation: { baseYaw: -16, sweepF: -14, elbowE: 20, elbowF: 72, wristE: -22, wristF: -100, pron: 8, foldMax: 0.86, fanBoost: 0.32, bend: 0.18, elbowUp: 40, handDown: 54 } },
  kristalluggla: { bones: { hum: 5.0, fore: 8.2, hand: 8.6 }, shoulder: [0.3, 5.4, 5.4],
    feathers: { primaryLength: 0.84, primaryWidth: 1.32, primaryFanX: 1.5, primaryCurve: 0.5, secondaryLength: 1.16, secondaryWidth: 1.2, covertLength: 1.12, covertWidth: 1.18, coverStack: 0.36 },
    articulation: { baseYaw: -16, sweepF: -14, elbowE: 20, elbowF: 72, wristE: -22, wristF: -100, pron: 8, foldMax: 0.86, fanBoost: 0.32, bend: 0.18, elbowUp: 40, handDown: 54 } },
  skuggkraka: { bones: { hum: 4.8, fore: 8.6, hand: 9.4 }, shoulder: [0.55, 4.5, 4.4],
    feathers: { primaryLength: 1.02, primaryWidth: 0.92, primaryFanX: -0.1, primaryCurve: 1.05, secondaryLength: 1.0, secondaryWidth: 0.96, covertLength: 0.94, covertWidth: 0.96, coverStack: 0.12 },
    articulation: { baseYaw: -24, sweepF: -22, elbowE: 16, elbowF: 62, wristE: -26, wristF: -86, pron: 10, foldMax: 0.68, fanBoost: 0.16, bend: 0.12, elbowUp: 28, handDown: 42 } },
  kungsorn: { bones: { hum: 5.2, fore: 9.2, hand: 10.2 }, shoulder: [0.5, 4.8, 4.8],
    feathers: { primaryLength: 1.16, primaryWidth: 0.84, primaryFanX: 1.9, primaryCurve: 0.8, secondaryLength: 1.08, secondaryWidth: 1.06, covertLength: 1.02, covertWidth: 1.04, coverStack: 0.18 },
    articulation: { baseYaw: -22, sweepF: -20, elbowE: 18, elbowF: 64, wristE: -26, wristF: -88, pron: 9, foldMax: 0.72, fanBoost: 0.2, bend: 0.13, elbowUp: 32, handDown: 46 } },
  havsorn: { bones: { hum: 5.3, fore: 9.4, hand: 10.4 }, shoulder: [0.5, 4.8, 4.9],
    feathers: { primaryLength: 1.16, primaryWidth: 0.84, primaryFanX: 1.9, primaryCurve: 0.8, secondaryLength: 1.1, secondaryWidth: 1.08, covertLength: 1.04, covertWidth: 1.06, coverStack: 0.18 },
    articulation: { baseYaw: -22, sweepF: -20, elbowE: 18, elbowF: 64, wristE: -26, wristF: -88, pron: 9, foldMax: 0.72, fanBoost: 0.2, bend: 0.13, elbowUp: 32, handDown: 46 } },
  gripfagel: { bones: { hum: 5.2, fore: 9.2, hand: 10.0 }, shoulder: [0.45, 5.0, 5.0],
    feathers: { primaryLength: 1.06, primaryWidth: 1.14, primaryFanX: 0.5, primaryCurve: 0.9, secondaryLength: 1.1, secondaryWidth: 1.1, covertLength: 1.06, covertWidth: 1.08, coverStack: 0.22 },
    articulation: { baseYaw: -20, sweepF: -18, elbowE: 18, elbowF: 66, wristE: -24, wristF: -90, pron: 9, foldMax: 0.74, fanBoost: 0.22, bend: 0.14, elbowUp: 34, handDown: 48 } },
  tunderfagel: { bones: { hum: 4.8, fore: 8.8, hand: 10.2 }, shoulder: [0.7, 4.4, 4.1],
    feathers: { primaryLength: 1.12, primaryWidth: 0.86, primaryFanX: -0.3, primaryCurve: 1.18, secondaryLength: 0.98, secondaryWidth: 0.92, covertLength: 0.92, covertWidth: 0.94, coverStack: 0.1 },
    articulation: { baseYaw: -26, sweepF: -26, elbowE: 16, elbowF: 56, wristE: -26, wristF: -78, pron: 10, foldMax: 0.6, fanBoost: 0.14, bend: 0.1, elbowUp: 26, handDown: 38 } },
  draktrana: { bones: { hum: 5.0, fore: 9.0, hand: 10.0 }, shoulder: [0.6, 4.5, 4.3],
    feathers: { primaryLength: 1.04, primaryWidth: 0.98, primaryFanX: 0.1, primaryCurve: 1.0, secondaryLength: 1.04, secondaryWidth: 1.0, covertLength: 0.98, covertWidth: 1.0, coverStack: 0.14 },
    articulation: { baseYaw: -22, sweepF: -20, elbowE: 16, elbowF: 60, wristE: -25, wristF: -84, pron: 9, foldMax: 0.68, fanBoost: 0.16, bend: 0.12, elbowUp: 28, handDown: 42 } },
  regnbagsparadis: { bones: { hum: 4.6, fore: 8.0, hand: 8.8 }, shoulder: [0.5, 4.6, 4.4],
    feathers: { primaryLength: 0.9, primaryWidth: 1.05, primaryFanX: 0.6, primaryCurve: 0.85, secondaryLength: 1.04, secondaryWidth: 1.06, covertLength: 1.0, covertWidth: 1.02, coverStack: 0.2 },
    articulation: { baseYaw: -20, sweepF: -18, elbowE: 17, elbowF: 64, wristE: -24, wristF: -88, pron: 8, foldMax: 0.72, fanBoost: 0.22, bend: 0.13, elbowUp: 32, handDown: 46 } },
  fenix: { bones: { hum: 5.0, fore: 8.8, hand: 10.0 }, shoulder: [0.55, 4.7, 4.5],
    feathers: { primaryLength: 1.08, primaryWidth: 1.0, primaryFanX: 0.2, primaryCurve: 1.1, secondaryLength: 1.04, secondaryWidth: 1.02, covertLength: 0.98, covertWidth: 1.0, coverStack: 0.16 },
    articulation: { baseYaw: -22, sweepF: -20, elbowE: 17, elbowF: 62, wristE: -25, wristF: -86, pron: 9, foldMax: 0.7, fanBoost: 0.18, bend: 0.12, elbowUp: 30, handDown: 44 } },
  isfagel: { bones: { hum: 5.0, fore: 8.8, hand: 10.0 }, shoulder: [0.55, 4.7, 4.5],
    feathers: { primaryLength: 1.08, primaryWidth: 1.0, primaryFanX: 0.2, primaryCurve: 1.1, secondaryLength: 1.04, secondaryWidth: 1.02, covertLength: 0.98, covertWidth: 1.0, coverStack: 0.16 },
    articulation: { baseYaw: -22, sweepF: -20, elbowE: 17, elbowF: 62, wristE: -25, wristF: -86, pron: 9, foldMax: 0.7, fanBoost: 0.18, bend: 0.12, elbowUp: 30, handDown: 44 } },
  stjarnfagel: { bones: { hum: 4.8, fore: 8.6, hand: 9.8 }, shoulder: [0.55, 4.6, 4.4],
    feathers: { primaryLength: 1.04, primaryWidth: 0.96, primaryFanX: 0.15, primaryCurve: 1.08, secondaryLength: 1.02, secondaryWidth: 1.0, covertLength: 0.96, covertWidth: 0.98, coverStack: 0.14 },
    articulation: { baseYaw: -23, sweepF: -21, elbowE: 16, elbowF: 60, wristE: -25, wristF: -84, pron: 9, foldMax: 0.68, fanBoost: 0.16, bend: 0.12, elbowUp: 28, handDown: 42 } }
};
const FW_P = { baseYaw: -24, sweepE: 0, sweepF: -22, elbowE: 20, elbowF: 64, wristE: -30, wristF: -88, pron: 9, foldMax: 0.7,
  fanBoost: 0.18, bend: 0.12, elbowUp: 30, handDown: 44 }; // articulation only; stroke/flight values live in FLIGHT_BASE + FLIGHT_BIRD
function fwUnit() { // feather blade: length +x (0..1), vanes ±z (outer narrower), normal +y, closed diamond section (raised rachis, cupped vanes)
  const N = 6, pos = [], col = [], idx = [];
  const prof = u => { const b = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)), 0.7); const tip = u > 0.72 ? Math.pow(1 - (u - 0.72) / 0.28, 0.85) : 1; return 0.5 * b * tip + 0.04 * (1 - u); };
  for (let i = 0; i <= N; i++) { const u = i / N, w = prof(u), h = 0.03 * (1 - u * 0.8) + 0.004, cup = -0.018 * w, sh = 1 - 0.22 * u;
    pos.push(u, cup, w * 0.62, u, h, 0, u, cup, -w, u, -h * 0.25, 0);
    col.push(0.78 * sh, 0.78 * sh, 0.82 * sh, 1.12 * sh, 1.12 * sh, 1.1 * sh, 0.72 * sh, 0.72 * sh, 0.76 * sh, 0.9 * sh, 0.9 * sh, 0.92 * sh); }
  for (let i = 0; i < N; i++) { const a = i * 4, b = a + 4; for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; idx.push(a + j, b + j, a + k, a + k, b + j, b + k); } }
  idx.push(0, 1, 2, 0, 2, 3);
  const g = new T.BufferGeometry(); g.setIndex(idx); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
// rounded covert tip: widen the blade toward a semicircular end (factor = round profile / blade profile), only when iShape.z < 0
const FW_GLSL = "attribute vec4 iShape;\nfloat fwProf(float u){ float b = pow(sin(3.14159265 * min(1.0, 0.12 + u * 0.95)), 0.7); float tp = u > 0.72 ? pow(max(0.0, 1.0 - (u - 0.72) / 0.28), 0.85) : 1.0; return 0.5 * b * tp + 0.04 * (1.0 - u); }\n"
  + "float fwRound(float u){ float r = u < 0.5 ? 0.5 : 0.5 * sqrt(max(0.0, 1.0 - pow((u - 0.5) / 0.5, 2.0))); return clamp(r / max(fwProf(u), 0.02), 1.0, 2.6); }\n";
const FW_BEND = "float fu = clamp(position.x, 0.0, 1.0); vec3 transformed = vec3(position); transformed.z *= abs(iShape.z) * (iShape.z < 0.0 ? fwRound(fu) : 1.0); transformed.y += iShape.x * fu * fu; transformed.z += iShape.y * fu * fu;";
function fwMat(hull) {
  const k = "fw" + (hull || "fill"); if (MAT.has(k)) return MAT.get(k);
  const m = hull ? new T.MeshBasicMaterial({ color: new T.Color(INK), side: T.BackSide }) : new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: new T.Color(0.42, 0.42, 0.42) });
  m.onBeforeCompile = s => {
    s.vertexShader = FW_GLSL + s.vertexShader.replace("#include <begin_vertex>", FW_BEND + (hull ? " transformed += normalize(vec3(normal.x, normal.y, normal.z / max(abs(iShape.z), 0.05))) * " + hull.toFixed(3) + " * iShape.w;" : ""));
    if (!hull) { s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(vec3(normal.x, normal.y, normal.z / max(abs(iShape.z), 0.05)));");
      s.fragmentShader = s.fragmentShader.replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = emissive * vColor.rgb;"); } };
  m.customProgramCacheKey = () => "dw-b12b-" + k; MAT.set(k, m); return m;
}
function fwSleeveMat(hull) { const k = "fwS" + (hull || "fill"); if (MAT.has(k)) return MAT.get(k);
  let m; if (hull) { m = new T.MeshBasicMaterial({ color: new T.Color(INK), side: T.BackSide }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = vec3(position) + normal * " + hull.toFixed(3) + ";"); }; m.customProgramCacheKey = () => "dw-b12b-" + k; }
  else m = new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color(0.12, 0.12, 0.16) });
  MAT.set(k, m); return m; }
function fwTable(profile) { // bone 0 hum / 1 fore / 2 hand / −1 body · t along bone · x chord offset · y layer · gE/gF angle from the bone toward the trailing side (deg) extended/folded
  const F = [], L = (a, b, k) => a + (b - a) * k, Q = profile || {};
  for (let k = 0; k < 10; k++) { const q = k / 9; F.push({ type: "P", k, bone: 2, t: 0.12 + 0.88 * Math.pow(q, 0.85), x: -0.35, y: -0.05 * k, gE: L(44, 5, Math.pow(q, 0.9)), gF: L(14, 2, q), L: L(14, 30, Math.pow(q, 0.75)) - (k === 9 ? 1.4 : 0), wr: L(0.24, 0.15, q), sh: 0.62, tw: L(14, 44, q), curve: -0.07, bendK: L(0.4, 1, q) }); }
  for (let k = 0; k < 8; k++) { const q = k / 7; F.push({ type: "S", k, bone: 1, t: 1 - 0.95 * q, x: -0.35, y: 0.02 * k, gE: L(78, 98, q), gF: L(70, 92, q), L: L(8.6, 7.6, q), wr: 0.38, sh: 0.72, tw: 6, curve: 0.02, bendK: 0.25 }); }
  for (let k = 0; k < 2; k++) F.push({ type: "T", k, bone: 0, t: 0.75 - 0.45 * k, x: -0.4, y: 0.25, gE: 104 + 8 * k, gF: 112, L: 7.4 - k, wr: 0.42, sh: 0.78, tw: 0, curve: 0.04, bendK: 0.1 });
  for (let k = 0; k < 8; k++) { const q = k / 7; F.push({ type: "GC", k, bone: 1, t: 1 - 0.95 * q, x: 0.35, y: 0.55, gE: L(84, 98, q), gF: L(78, 94, q), L: 5.0, wr: 0.62, sh: 0.92, tw: 0, curve: 0.03, bendK: 0.05 }); }
  for (let k = 0; k < 6; k++) { const q = k / 5; F.push({ type: "PC", k, bone: 2, t: 0.08 + 0.7 * q, x: 0.25, y: 0.5, gE: L(62, 22, q), gF: L(18, 6, q), L: L(5.6, 6.6, q), wr: 0.42, sh: 0.86, tw: 0, curve: -0.03, bendK: 0.05 }); }
  for (let k = 0; k < 7; k++) { const q = k / 6, onHum = q > 0.72; F.push({ type: "MC", k, bone: onHum ? 0 : 1, t: onHum ? 0.9 - (q - 0.72) * 2 : 0.95 - q * 1.2, x: 1.05, y: 0.9, gE: L(88, 100, q), gF: L(84, 98, q), L: 3.7, wr: 0.66, sh: 1.0, tw: 0, curve: 0.03, bendK: 0 }); }
  for (let k = 0; k < 8; k++) { const q = k / 7, b = q < 0.2 ? 2 : q < 0.72 ? 1 : 0, t = b === 2 ? 0.45 - q * 2 : b === 1 ? 1 - (q - 0.2) / 0.52 * 0.95 : 1 - (q - 0.72) / 0.28 * 0.9;
    F.push({ type: "LC", k, bone: b, t, x: 1.6, y: 1.15, gE: L(72, 100, q), gF: L(50, 98, q), L: 2.9, wr: 0.72, sh: 1.08, tw: 0, curve: 0, bendK: 0 }); }
  for (let k = 0; k < 4; k++) F.push({ type: "SC", k, bone: -1, t: 0, x: 2.0 - k * 2.4, y: 1.2 + 0.1 * k, gE: 0, gF: 0, L: 7.5 - k * 0.6, wr: 0.42, sh: 0.86, tw: 0, curve: 0.02, bendK: 0 });
  // Species-specific planforms use the same approved articulated feather rig, but distinct proportions.
  // Keep the 53-feather layer count stable; only geometry tables and bone lengths differ by species.
  for (const f of F) {
    if (f.type === "P") {
      const q = f.k / 9;
      f.L *= Q.primaryLength == null ? 1 : Q.primaryLength;
      f.wr *= Q.primaryWidth == null ? 1 : Q.primaryWidth;
      f.x += (Q.primaryFanX || 0) * (q - 0.5);
      f.curve *= Q.primaryCurve == null ? 1 : Q.primaryCurve;
    } else if (f.type === "S" || f.type === "T") {
      f.L *= Q.secondaryLength == null ? 1 : Q.secondaryLength;
      f.wr *= Q.secondaryWidth == null ? 1 : Q.secondaryWidth;
    } else {
      f.L *= Q.covertLength == null ? 1 : Q.covertLength;
      f.wr *= Q.covertWidth == null ? 1 : Q.covertWidth;
      f.y += (Q.coverStack || 0) * (f.k / 7);
    }
  }
  return F;
}
function buildFeatherWings(b, pal) {
  const A = FW_PLANS[b.plan]; if (!A) return null;
  const F = fwTable(A.feathers), nW = F.length, n = nW * 2, geo = fwUnit();
  const sg = new T.CylinderGeometry(1, 1, 1, 7, 1, false); sg.rotateX(Math.PI / 2); sg.setAttribute("color", new T.Float32BufferAttribute(new Float32Array(sg.getAttribute("position").count * 3).fill(1), 3));
  const fill = new T.InstancedMesh(geo, fwMat(0), n), hull = new T.InstancedMesh(geo, fwMat(0.55), n);
  const IBA = fill.instanceMatrix.constructor, shape = new IBA(new Float32Array(n * 4), 4); geo.setAttribute("iShape", shape);
  const [body, dark, wing, far] = pal.map(h => new T.Color(h)), C = new T.Color();
  for (let s = 0; s < 2; s++) for (let i = 0; i < nW; i++) { const f = F[i], j = s * nW + i, cov = /C$/.test(f.type);
    const base = f.type === "P" ? dark.clone().lerp(wing, 0.25) : f.type === "S" || f.type === "T" ? dark.clone().lerp(wing, 0.55) : f.type === "SC" ? body.clone() : wing.clone();
    C.copy(base).multiplyScalar(f.sh * 1.05); if (s === 1) C.multiplyScalar(0.62).lerp(far, 0.25); fill.setColorAt(j, C);
    shape.array[j * 4 + 2] = cov ? -f.wr : f.wr; shape.array[j * 4 + 3] = (cov ? 0.45 : 1) / f.L; }
  fill.instanceColor.needsUpdate = true;
  const sleeves = new T.InstancedMesh(sg, fwSleeveMat(0), 6), shull = new T.InstancedMesh(sg, fwSleeveMat(0.45), 6);
  for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) { C.copy(wing).multiplyScalar(1.02); if (s === 1) C.multiplyScalar(0.62).lerp(far, 0.25); sleeves.setColorAt(s * 3 + k, C); }
  sleeves.instanceColor.needsUpdate = true;
  for (const m of [fill, hull, sleeves, shull]) { m.frustumCulled = false; m.instanceMatrix.setUsage(35048); /* DynamicDrawUsage */ }
  hull.userData.hull = shull.userData.hull = true; hull.renderOrder = shull.renderOrder = -1;
  const g = new T.Group(); g.name = "featherWings"; g.add(shull, sleeves, hull, fill); b.rig.add(g);
  const M = []; for (let i = 0; i < 8; i++) M.push(new T.Matrix4());
  return b.fw = { F, nW, n, fill, hull, sleeves, shull, shape, group: g, M, A, P: Object.assign({}, FW_P, A.articulation || {}), planId: b.plan, out: null };
}
const _fm = []; for (let i = 0; i < 8; i++) _fm.push(new T.Matrix4()); const _fe = new T.Euler();
function fwRot(out, rx, ry, rz) { _fe.set(rx, ry, rz, "XYZ"); return out.makeRotationFromEuler(_fe); }
function fwConjZ(out, m) { const a = m.elements, o = out.elements; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { const i = r + 4 * c; o[i] = (r === 2) !== (c === 2) ? -a[i] : a[i]; } return out; }
function fwStroke(phi, dsf) { const f = phi - Math.floor(phi), g = f < dsf ? 0.5 * f / dsf : 0.5 + 0.5 * (f - dsf) / (1 - dsf), up = g > 0.5 ? (g - 0.5) * 2 : 0;
  return { g, c: Math.cos(TAU2 * g), vel: Math.sin(TAU2 * g), fold: g > 0.5 ? Math.pow(Math.sin(Math.PI * Math.pow(up, 0.8)), 1.3) : 0 }; }
/* s = { phi, w (flap weight), dive, dead, amp (hover/rm amplitude), rm, t, lag (per-bird scale), flutter (per-bird scale), glideOsc } */
function poseFeather(fw, s) {
  const P = fw.P || FW_P, Q = s.profile || FLIGHT_BASE[fw.planId] || FLIGHT_BASE.tornisA;
  const D = D2R, w = s.w * (1 - (s.dead || 0)), amp = s.amp == null ? 1 : s.amp;
  const st = fwStroke(s.phi, Q.dsf), sL = fwStroke(s.phi - 0.07, Q.dsf), sL2 = fwStroke(s.phi - 0.13, Q.dsf);
  const mid = (Q.top + Q.bot) / 2, half = (Q.top - Q.bot) / 2 * amp;
  const lag = (Q.lag == null ? 0.06 : Q.lag) / 0.06;
  // flap pose
  const fE = mid + half * st.c, fF = st.fold * P.foldMax * Math.min(1, amp + 0.2), fV = st.vel * amp, fVL = sL.vel * amp * lag, fVL2 = sL2.vel * amp * lag;
  // base pose: glide ↔ dive ↔ dead
  const dv = s.dive || 0, dd = s.dead || 0;
  const bE = (Q.glide + (s.glideOsc || 0) * 40) * (1 - dv) + Q.dive * dv, bF = Q.glideFold * (1 - dv) + Q.diveFold * dv;
  const elev = (bE * (1 - dd) + 40 * dd) * (1 - w) + fE * w, fold = (bF * (1 - dd) + 0.45 * dd) * (1 - w) + fF * w;
  const vel = fV * w, velL = fVL * w, velL2 = fVL2 * w;
  const sweep = P.sweepE + (P.sweepF - P.sweepE) * fold, elbow = P.elbowE + (P.elbowF - P.elbowE) * fold, wrist = P.wristE + (P.wristF - P.wristE) * fold;
  const upF = st.fold * w; // upstroke-only inverted V (wrist leads up, hand trails down): reads as a bent wing from the side
  const elbowDih = P.elbowUp * upF + 6 * velL + 10 * dd + (Q.foldE || 0) * 20 * velL,
    wristDih = -P.handDown * upF + 14.4 * velL2 - 20 * dd + (Q.foldW || 0) * 16 * velL2;
  const pron = -P.pron * vel + 6 * fold + (Q.twist || 0) / D, handTwist = -P.pron * 0.8 * velL + 24 * upF + (Q.tilt || 0) / D;
  const fan = 1 + P.fanBoost * Math.max(0, vel);
  const A = fw.A, Bn = A.bones, SH = A.shoulder, M = fw.M, X = _fm;
  const base = M[0].makeTranslation(SH[0], SH[1], SH[2]).multiply(X[7].makeRotationY(P.baseYaw * D)); // Q.tilt / Q.twist are applied once through pron / handTwist below
  const sh = M[1].copy(base).multiply(fwRot(X[0], -elev * D, sweep * D, pron * D));
  const el = M[2].copy(sh).multiply(X[0].makeTranslation(0, 0, Bn.hum)).multiply(fwRot(X[1], -elbowDih * D, elbow * D, 0));
  const wr = M[3].copy(el).multiply(X[0].makeTranslation(0, 0, Bn.fore)).multiply(fwRot(X[1], -wristDih * D, wrist * D, handTwist * D));
  const body = M[5].identity(), bones = [sh, el, wr], blen = [Bn.hum, Bn.fore, Bn.hand];
  const F = fw.F, nW = fw.nW, SA = fw.shape.array, fm = X[2], loc = X[3], tmp = X[4], fr = X[5];
  const flut = s.rm ? 0 : (Q.feather == null ? 0.015 : Q.feather * 0.25);
  for (let i = 0; i < nW; i++) { const f = F[i];
    let par;
    if (f.bone < 0) { par = body; loc.makeTranslation(SH[0] + f.x, SH[1] + f.y + Math.max(0, elev) * 0.012, SH[2] - 1.6).multiply(fwRot(tmp, -(Math.max(-10, elev) * 0.22 + 6) * D, 0, (-6 + 2 * fold) * D)).multiply(tmp.makeRotationY(Math.PI - 0.08 * f.k)); }
    else { par = bones[f.bone];
      const gam = f.type === "P" ? f.gE * fan + (f.gF - f.gE * fan) * fold : f.gE + (f.gF - f.gE) * fold;
      const fl = f.type === "P" ? flut * Math.sin((s.t || 0) * 41 + f.k * 1.9) : 0;
      const spreadFan = f.type === "P" ? ((f.k - 4.5) / 4.5) * (Q.spread || 0) : 0;
      loc.makeTranslation(f.x, f.y, f.t * blen[f.bone]).multiply(fwRot(tmp, 0, -Math.PI / 2 - gam * D, 0)).multiply(X[6].makeRotationX(f.tw * fold * D + fl + spreadFan)); }
    fm.multiplyMatrices(par, loc).multiply(tmp.makeScale(f.L, f.L, f.L));
    const bend = -P.bend * f.bendK * (0.65 * velL + 0.35 * velL2) * (s.rm ? 0.5 : 1) + 0.03 * f.bendK * fold;
    SA[i * 4] = SA[(nW + i) * 4] = bend; SA[i * 4 + 1] = f.curve; SA[(nW + i) * 4 + 1] = -f.curve;
    fw.fill.setMatrixAt(i, fm); fw.hull.setMatrixAt(i, fm); fwConjZ(fr, fm); fw.fill.setMatrixAt(nW + i, fr); fw.hull.setMatrixAt(nW + i, fr); }
  const rad = [1.45, 1.05, 0.7];
  for (let k = 0; k < 3; k++) { fm.copy(bones[k]).multiply(tmp.makeTranslation(0.45, 0.25, blen[k] / 2)).multiply(X[6].makeScale(rad[k], rad[k] * 0.7, blen[k] + 0.6));
    fw.sleeves.setMatrixAt(k, fm); fw.shull.setMatrixAt(k, fm); fwConjZ(fr, fm); fw.sleeves.setMatrixAt(3 + k, fr); fw.shull.setMatrixAt(3 + k, fr); }
  for (const m of [fw.fill, fw.hull, fw.sleeves, fw.shull]) m.instanceMatrix.needsUpdate = true; fw.shape.needsUpdate = true;
  // wing sockets (wing band) ride on the forearm
  if (fw.sock) for (const [o, sd] of fw.sock) { if (sd > 0) o.matrix.copy(el); else fwConjZ(o.matrix, el); o.matrixWorldNeedsUpdate = true; }
  return fw.out = { phi: s.phi, g: st.g, elev, fold, vel, elbow, wrist, sweep, w };
}

/* B-12b: volumetric scarf tails (was 3 flat boxes = a flat strip from above): two tapered ribbons with a lens-shaped section,
   twisting along their length; CPU-posed chain (pitch + sideways sway + twist) – one mesh, ≈ 170 triangles. Render-only. */
/* 3D cosmetics pass (Martin t238u "halsdukarna lite mer synbara och längre"): ~1.65× longer, wider tails with 9 segments and
   a stronger, speed-driven flutter (secondary motion, visual only). Tail roots unchanged, so the hitbox/bird bounds are not. */
const SCARF_TAILS = [{ z: 0.8, len: 23, w: 5.2, th: 1.7, ph: 0 }, { z: -0.7, len: 18, w: 4.4, th: 1.5, ph: 1.7 }];
const SCARF_NR = 9;
function scarfTailsGeo(col, col2, lenK) {
  const RING = 6, NR = SCARF_NR, pos = [], nrm = [], colA = [], idx = [], meta = []; const c1 = new T.Color(col), c2 = new T.Color(col2 || col);
  SCARF_TAILS.forEach((tl, ti) => { const v0 = pos.length / 3;
    for (let r = 0; r < NR; r++) { const s = r / (NR - 1), w = tl.w * (lenK > 1 ? 1.08 : 1) * (1 - 0.3 * s) / 2, th = tl.th * (1 - 0.45 * s) / 2, cc = ti === 1 && col2 ? c2 : c1, sh = 1 - 0.12 * s;
      for (let k = 0; k < RING; k++) { const a = k / RING * Math.PI * 2, ly = Math.cos(a) * w, lz = Math.sin(a) * th; let ny = Math.cos(a) / w, nz = Math.sin(a) / th; const l = Math.hypot(ny, nz); ny /= l; nz /= l;
        pos.push(0, ly, lz); nrm.push(0, ny, nz); colA.push(cc.r * sh, cc.g * sh, cc.b * sh); meta.push(ti, r, ly, lz, ny, nz); } }
    for (let r = 0; r < NR - 1; r++) for (let k = 0; k < RING; k++) { const a = v0 + r * RING + k, b = v0 + r * RING + (k + 1) % RING, c = a + RING, d = b + RING; idx.push(a, c, b, b, c, d); }
    const e = v0 + (NR - 1) * RING; for (let k = 1; k < RING - 1; k++) idx.push(e, e + k, e + k + 1); });
  const g = new T.BufferGeometry(); g.setIndex(idx); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nrm, 3)); g.setAttribute("color", new T.Float32BufferAttribute(colA, 3));
  g.userData.scarf = { meta: new Float32Array(meta), NR, lenK: lenK || 1 }; return g;
}
const _sm = new T.Matrix4(), _se = new T.Euler(), _sp = [];
function poseScarfTails(sc, t, vy, rm, fo) {
  const m = sc && sc.children[0]; if (!m || !m.geometry.userData.scarf) return; const G = m.geometry, S = G.userData.scarf, P = G.getAttribute("position").array, N = G.getAttribute("normal").array, NR = S.NR, me = S.meta, e = _sm.elements;
  const lift = -Math.max(-0.2, Math.min(0.3, (vy || 0) / 1400)), beat = fo ? fo.vel || 0 : 0;
  const wind = STUDIO.scarfWind == null ? 1 : STUDIO.scarfWind, k6 = 6 / (NR - 1); // per-segment terms scaled so the 9-segment chain keeps the 6-segment curvature
  SCARF_TAILS.forEach((tl, ti) => { let x = 0, y = 0, z = tl.z, a = 0, yw = 0; const seg = tl.len * (S.lenK || 1) / (NR - 1);
    for (let r = 0; r < NR; r++) { const s = r / (NR - 1), wv = rm ? 0 : wind;
      // long scarves: the extra length streams backward (smaller droop per segment) so the tails stay behind the bird
      a += (r ? 0.03 * k6 * (S.lenK > 1 ? 0.55 : 1) : -0.66 + (S.lenK > 1 ? 0.30 : 0) - (STUDIO.scarfDroop || 0)) + lift * (r ? 0.25 * k6 : 1) + wv * Math.sin(t * 2.4 * TAU2 - r * 0.75 + tl.ph) * (0.05 + 0.08 * s) * k6 + wv * 0.03 * beat * k6;
      yw = wv * Math.sin(t * 1.8 * TAU2 - r * 0.7 + tl.ph) * 0.5 * s + (ti ? 0.22 : -0.32) * s;
      const tw = 0.9 * s * (ti ? -1 : 1) + wv * Math.sin(t * 2.9 * TAU2 - r * 0.8 + tl.ph) * 0.4 * s;
      _se.set(tw, yw, a, "ZYX"); _sm.makeRotationFromEuler(_se); _sp[r] = [x, y, z];
      const vb = (ti * NR + r) * 6; for (let v = vb; v < vb + 6; v++) { const ly = me[v * 6 + 2], lz = me[v * 6 + 3], ny = me[v * 6 + 4], nz = me[v * 6 + 5];
        P[v * 3] = x + e[4] * ly + e[8] * lz; P[v * 3 + 1] = y + e[5] * ly + e[9] * lz; P[v * 3 + 2] = z + e[6] * ly + e[10] * lz;
        N[v * 3] = e[4] * ny + e[8] * nz; N[v * 3 + 1] = e[5] * ny + e[9] * nz; N[v * 3 + 2] = e[6] * ny + e[10] * nz; }
      x -= e[0] * seg; y -= e[1] * seg; z -= e[2] * seg; } });
  G.getAttribute("position").needsUpdate = G.getAttribute("normal").needsUpdate = true;
}
/* ---------- pose (same inputs as render3d.js updateBird: identity.wingAngle degrees, vy, rot, blink…) ---------- */
function poseSwift(bird, B, t, rm) {
  bird.rig.rotation.set(B.menu && !rm ? 0.28 + Math.sin(t * 0.6) * 0.1 : 0.24, B.menu && !rm ? -0.4 + Math.sin(t * 0.5) * 0.25 : -0.3, 0);
  // B-12: wings from the shared flight system (replaces the 120 ms elevation flick about the body axis, see FLIGHT above)
  flyPose(bird, B, t, rm);
  bird.parts.tail.rotation.z = rm ? 0 : Math.sin(t * 3.1) * 0.05 - Math.max(-0.2, Math.min(0.25, B.vy / 2400));
  for (const e of bird.parts.eyes) e.scale.y = B.dead ? 0.15 : B.blink ? 0.12 : B.happy ? 0.55 : 1;
  poseScarfTails(bird.root.getObjectByName("scarfTails"), t, B.vy, rm, bird.fly && bird.fly.out); // B-12b volumetric tails
  const pr = bird.root.getObjectByName("item:propeller"); if (pr) pr.rotation.y = rm ? 0.6 : t * 14;
}

/* ============================================================
   3. GREEN VALLEY world kit (bg perspective scene; camera = render3d.js bgCam, DC = 760)
   ============================================================ */
const GV = { built: false };
function periodicNoise(P, seed, terms) { const r = lcg(seed), ks = []; for (let i = 0; i < terms; i++) ks.push([1 + Math.floor(r() * (2 + i * 3)), r() * Math.PI * 2, 1 / (1 + i * 0.9)]);
  return x => { let v = 0, n = 0; for (const [k, ph, a] of ks) { v += Math.sin(x / P * Math.PI * 2 * k + ph) * a; n += a; } return v / n; }; }
/* a periodic ridge strip: x ∈ [−1.5P, 1.5P], top = base + amp·noise, vertex colours bottom→top, optional snow above snowY
   stor omgång fb (Martin t286u "bergen ser extremt dåliga och billiga ut"): real art pass. Before: ~30 columns per period and
   one or two triangle bands ⇒ low-poly cones with hard facets. Now: a fine silhouette (≈ 56 px columns on the far range)
   from seeded massifs + RIDGED multi-octave noise (natural, broken crest lines, never a cone), an 8-row grid down the face
   whose depth is displaced by a second ridged noise (spurs/ribs and couloirs that catch the key light → soft shading with
   smooth normals), a noisy snow line that runs further down the couloirs, rock tint on the ribs, and aerial perspective
   (the foot of every layer fades toward a pale haze). mountainMat adds world-space rock/strata/snow micro-detail in the
   fragment shader (sharp at DPR 3, no texture download). Still exactly periodic per P (integer frequencies, per-period
   index) so the wrap never pops. Same signature, same userData (tops for tree placement). Presentation only. */
function ridgedP(u, ks) { let v = 0, n = 0; for (const [k, ph, a] of ks) { const r = 1 - Math.abs(Math.sin(Math.PI * (k * u + ph))); v += r * r * a; n += a; } return v / n; }
/* stor-polish gfx (Martin t298u "bergen är platta, målad kuliss med grå textur, inget djup"): mountain ranges (amp ≥ 250)
   are now REAL relief, not a curtain. Each range is a heightfield that runs from the crest (z = −depth, same silhouette,
   same `tops` for tree/landmark placement) DOWN A RECEDING FRONT SLOPE toward the camera (frontD ≈ 1.2·amp, capped so it
   never reaches the next layer), with ridged spurs that wander diagonally down the face and couloirs between them.
   Smooth normals from the real geometry drive a baked key light from the sun side (lit flank warm, shadow flank cool),
   steepness picks rock vs. slope colour, snow settles only on upward-facing faces above a noisy line, cavities darken
   (cheap AO from the spur field) and aerial perspective thickens toward the foot and with layer distance. Hills (amp <
   250) keep the old curtain (trees and landmarks sit on their crest). Still exactly periodic per P. Presentation only. */
let RIDGE_LO = false;
const RIDGE_SUN = new T.Vector3(0.62, 0.58, 0.52).normalize();
const RIDGE_SUNL = new T.Vector3(-0.7, 0.55, 0.45).normalize(), RIDGE_U = { uSunL: { value: 0 } }; // two baked key lights (sun right / sun left, e.g. dawn); the shader blends by where the sky sun sits
const RIDGE_TONES = { sunset: ["#FFA060", 0.5, 0.2], magic: ["#C4B0FF", 0.45, 0.2] }; let RIDGE_TONE = ["#FFE6C0", 0.2, 0.34]; // dusk/night worlds: warm sun / cool moon rim on the lit flanks, less fog wash
function ridgeSun(key) { RIDGE_TONE = RIDGE_TONES[key] || ["#FFE6C0", 0.2, 0.34]; }
function ridge(P, cols, base, amp, depth, seed, c0, c1, snowAt, jag) {
  const mtn = amp >= 250, nz = periodicNoise(P, seed, 6), C0 = new T.Color(c0), C1 = new T.Color(c1), SN = new T.Color("#FFFFFF"), SNs = new T.Color("#B9C8E4");
  const Np = mtn ? Math.max(96, Math.round(cols * (RIDGE_LO ? 1.2 : 1.8))) : Math.max(36, Math.round(cols * 0.9)), N = 3 * Np, x0 = -1.5 * P, dx = P / Np, tops = [];
  const pr = lcg(seed * 977 + 13), peaks = [];
  if (mtn) { const n = (amp >= 600 ? 4 : 2) + Math.floor(pr() * 3); for (let k = 0; k < n; k++) peaks.push([pr(), 0.025 + pr() * (pr() < 0.4 ? 0.03 : 0.07), amp * (0.18 + pr() * 0.42), pr() < 0.5 ? 1 : 0]); }
  const alp = mtn && snowAt != null; if (alp) for (const q of peaks) { q[1] *= 0.75; q[3] = 1; q[2] *= 1.15; }
  const pk = u => { let v = 0; for (const [c, w, h, sharp] of peaks) { let d = Math.abs(u - c); d = Math.min(d, 1 - d) / w; v += h * (sharp ? Math.pow(Math.max(0, 1 - d * 0.5), 2.2) * (1 - 0.15 * Math.min(1, d)) : Math.exp(-d * d * 0.35)); } return v; };
  const kr = lcg(seed * 31 + 7), oct = (list) => list.map((k, i) => [k, kr(), Math.pow(0.55, i)]);
  const crestK = oct(mtn ? [5, 11, 23, 43, 79, 131] : [4, 9, 17, 31]), ribK = oct(mtn ? [7, 13, 27, 47] : [6, 13]);
  const jagAt = j => jag ? jag * 0.35 * ((((j * 7919) % 13) / 13) - 0.5) : 0;
  for (let i = 0; i <= N; i++) { const j = i % Np, u = j / Np, x = x0 + i * dx;
    const vDip = mtn ? (0.64 + 0.36 * (0.5 + 0.5 * Math.sin(u * Math.PI * 4 + seed * 0.7) * Math.cos(u * Math.PI * 2 - seed * 0.4))) : 1.0;
    const y = base + (amp * (0.5 + 0.5 * nz(x)) * (mtn ? 0.74 : 0.9) + pk(u) * (mtn ? 1.12 : 1.0) + amp * (mtn ? 0.28 : 0.12) * ridgedP(u, crestK)) * vDip + jagAt(j); tops.push([x, y]); }
  const jit = j => ((((j * 2654435761) >>> 0) % 1000) / 1000 - 0.5);
  const pos = [], col = [], idx = [], c = new T.Color();
  let maxTop = -Infinity; for (const q of tops) maxTop = Math.max(maxTop, q[1]);
  if (!mtn) { // hills: unchanged curtain (crest-planted trees, landmarks)
    const bot = base - 900, R = 4;
    for (let i = 0; i <= N; i++) { const j = i % Np, u = j / Np, [x, top] = tops[i], rib = ridgedP(u, ribK) - 0.45;
      for (let r = 0; r <= R; r++) { const t = Math.pow(r / R, 1.55), y = top - t * (top - bot), relief = amp * 0.25 * rib * (1 - t * 0.7) * Math.min(1, (top - y) / 60 + 0.25);
        pos.push(x, y, -depth - 50 * (1 - t) + 40 * t + relief); c.copy(C1).lerp(C0, Math.min(1, t * 1.25)); c.offsetHSL(0, 0, rib * 0.05); c.lerp(C1.clone().lerp(new T.Color("#EEF4FA"), 0.25), Math.max(0, t - 0.45) * 0.6); col.push(c.r, c.g, c.b);
        if (i < N && r < R) { const a0 = i * (R + 1) + r, b0 = a0 + R + 1; idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1); } } }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, mountainMat(1.0, 0.5)); m.frustumCulled = false; m.userData = { P, depth, tops, base, amp, alp, front: 0 }; return m;
  }
  // ---- mountains: heightfield crest → receding front slope → short skirt
  const R = RIDGE_LO ? 9 : 15, frontD = Math.min(amp * 1.2, depth * 0.22), floorY = base - amp * 0.08, plat = 40;
  const spurK = oct([4, 9, 17, 29, 47]).map((q, i) => [q[0], q[1], q[2], (kr() - 0.5) * (1.2 + i * 0.5)]); // [k, phase, amp, drift per unit slope]
  const spur = (u, s) => { let v = 0, n = 0; for (const [k, ph, a, dr] of spurK) { const r = 1 - Math.abs(Math.sin(Math.PI * (k * u + ph + dr * s))); v += r * r * a; n += a; } return v / n; };
  const W = Np + 0;
  const H = (i, s) => { const j = i % Np, u = j / Np, top = tops[i][1], e = Math.pow(1 - s, 1.7), env = Math.sin(Math.PI * Math.min(1, s * 1.35)) * (1 - s * 0.4);
    return floorY + (top - floorY) * e + amp * 0.62 * (spur(u, s) - 0.42) * env; };
  const Rr = R + 1; // + skirt row
  for (let i = 0; i <= N; i++) { const x = tops[i][0];
    for (let r = 0; r <= R; r++) { const s = Math.pow(r / R, 1.25), dz = plat * Math.min(1, r) + s * (frontD - plat); pos.push(x, r === 0 ? tops[i][1] : H(i, s), -depth - 50 + dz); }
    pos.push(x, base - 900, -depth - 50 + frontD); }
  for (let i = 0; i < N; i++) for (let r = 0; r < Rr; r++) { const a0 = i * (Rr + 1) + r, b0 = a0 + Rr + 1; idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nrm = g.getAttribute("normal"), nv = new T.Vector3();
  const far = depth > 5500 ? 0.68 : depth > 4000 ? 0.85 : 1.0; // aerial perspective: farther ranges flatten in contrast
  const ROCK = C0.clone().lerp(new T.Color("#6A6058"), 0.3), HAZE = C1.clone().lerp(new T.Color("#EEF4FA"), 0.45), COOL = C0.clone().lerp(new T.Color("#4E62A0"), 0.55), WARM = new T.Color(RIDGE_TONE[0]);
  const snowEff = snowAt != null ? Math.min(snowAt, base + (maxTop - base) * 0.55) : null;
  const colL = [];
  for (let i = 0; i <= N; i++) { const j = i % Np, u = j / Np;
    for (let r = 0; r <= Rr; r++) { const k = i * (Rr + 1) + r, y = pos[k * 3 + 1], t = Math.min(1, r / R), s = Math.pow(t, 1.25);
      nv.fromBufferAttribute(nrm, k); if (r === Rr) nv.set(0, 0, 1);
      for (const SUN of [RIDGE_SUN, RIDGE_SUNL]) {
      const up = Math.max(0, nv.y), steep = 1 - up, lit = Math.max(0, nv.dot(SUN)), cav = r > 0 && r < Rr ? spur(u, s) : 0.6; // cav < 0.4: couloir
      const hgt = Math.min(1, Math.max(0, (y - floorY) / (maxTop - floorY + 1)));
      c.copy(C0).lerp(C1, Math.pow(hgt, 0.8)); // low → foot colour, high → crest colour
      c.lerp(ROCK, Math.min(1, steep * 0.6) * (0.4 + hgt * 0.6));
      // snow on upward faces above the noisy line (runs lower in couloirs)
      if (snowEff != null) { const line = snowEff + jit(j + 7) * amp * 0.08 - (0.5 - cav) * amp * 0.25; if (y > line) { const kk = Math.min(1, (y - line) / (amp * 0.05 + 10)) * Math.min(1, Math.max(0, (up - 0.28) * 2.6)); c.lerp(SN, kk * 0.95); } }
      // baked key light (sun side vs shadow side) + cavity AO
      const sh = 0.34 + 1.0 * lit, ao = 0.74 + 0.26 * Math.min(1, cav * 1.6);
      c.multiplyScalar(1 + (sh * ao - 1) * far); c.lerp(WARM, lit * lit * RIDGE_TONE[1] * far); c.lerp(COOL, (1 - lit) * 0.34 * far);
      c.lerp(HAZE, Math.max(0, s - 0.62) * 1.2 + (r === Rr ? 0.5 : 0)); // valley mist at the foot
      (SUN === RIDGE_SUN ? col : colL).push(Math.min(1, c.r), Math.min(1, c.g), Math.min(1, c.b)); } } }
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.setAttribute("colorL", new T.Float32BufferAttribute(colL, 3));
  const m = new T.Mesh(g, mountainMat(alp ? 0.2 : RIDGE_TONE[2], 0.22, true)); m.frustumCulled = false; m.userData = { P, depth, tops, base, amp, alp, front: frontD }; return m;
}
/* PRES 7 (t282u): atmospheric haze bands in front of the two far ridges (valley mist, tinted with the live fog colour every
   frame so time of day / world evolution carry over) and a per-level ridge phase so each level shows another stretch of the
   range (the strips stay periodic: a constant shift, no pop while flying). */
let _hazeTex = null;
function hazeTex() { return _hazeTex || (_hazeTex = canvasTex(4, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.3)"); g.addColorStop(0.85, "rgba(255,255,255,0.8)"); g.addColorStop(1, "rgba(255,255,255,0.9)"); x.fillStyle = g; x.fillRect(0, 0, w, h); })); }
function addHaze(G, ridges) { return [0, 1].map(k => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: hazeTex(), transparent: true, depthWrite: false, opacity: k ? 0.26 : 0.34, fog: false })); m.frustumCulled = false; m.userData.ridge = ridges[k]; G.add(m); return m; }); }
function placeRidges(ridges, haze, camx, S, R, visW) {
  { const E = window.R3D_ENV && R3D_ENV._ENV, sp = E && E.wantSunPos, want = sp && sp[0] < 0.45 ? 1 : 0; RIDGE_U.uSunL.value += (want - RIDGE_U.uSunL.value) * 0.08; }
  const lv = (S.level || 0) >>> 0;
  ridges.forEach((r, k) => { const ph = (((lv * 7919 + k * 104729) >>> 0) % 997) / 997 * r.userData.P; r.position.x = wrapX(ph, camx, r.userData.P); });
  if (!haze) return; const fc = R.bg && R.bg.fog && R.bg.fog.color;
  for (const h of haze) { const u = h.userData.ridge.userData, d = u.depth - 600 - (u.front || 0) * 0.6, H = (u.amp || 300) * 0.3 + 180; h.position.set(camx, u.base - 120 + H / 2, -d); h.scale.set(visW(d) * 1.4 + 2000, H, 1); if (fc) h.material.color.copy(fc); h.material.opacity = (h === haze[0] ? 0.34 : 0.26) * (u.alp ? 0.5 : u.front ? 0.6 : 1); }
}
/* PRES 7: mountain layers keep ~60 % of their form through the distance fog (the haze bands carry the aerial perspective at
   their foot) — before, the fog washed the far peaks and snow caps out to a flat pale band. */
/* PRES 7b: alpine (snow-capped) layers keep more of their value (fog × 0.24) so the near/far ranges separate in winter. */
function mountainMat(k, detail, two) { k = k == null ? 0.42 : k; detail = detail == null ? 1 : detail; const key = "mtn" + k + ":" + detail + (two ? ":2" : ""); if (MAT.has(key)) return MAT.get(key); const m = new T.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => {
    if (two) { sh.uniforms.uSunL = RIDGE_U.uSunL; sh.vertexShader = "attribute vec3 colorL;\nuniform float uSunL;\n" + sh.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\n  vColor.rgb = mix(vColor.rgb, colorL, uSunL);"); }
    sh.vertexShader = "varying vec3 vDwW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vDwW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    // stor omgång fb: world-space micro detail — value-noise rock mottling, faint tilted strata, brighter sparkle-free snow
    sh.fragmentShader = "varying vec3 vDwW;\nfloat dwH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat dwN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dwH(i), dwH(i + vec2(1.0, 0.0)), f.x), mix(dwH(i + vec2(0.0, 1.0)), dwH(i + vec2(1.0, 1.0)), f.x), f.y); }\nfloat dwF(vec2 p){ return dwN(p) * 0.55 + dwN(p * 2.13 + 7.1) * 0.28 + dwN(p * 4.71 + 3.3) * 0.17; }\n" +
      sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  { vec2 wp = vDwW.xy * vec2(0.010, 0.016); float n = dwF(wp); float n2 = dwN(vDwW.xy * vec2(0.045, 0.07));\n    float strata = 0.5 + 0.5 * sin(vDwW.y * 0.09 + vDwW.x * 0.012 + n * 5.0);\n    float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); float snow = smoothstep(0.78, 0.9, lum);\n    float d = " + detail.toFixed(2) + ";\n    diffuseColor.rgb *= mix(1.0 + d * ((n - 0.5) * 0.22 + (n2 - 0.5) * 0.08 - strata * 0.05), 1.0 + d * (n - 0.5) * 0.06, snow); }")
      .replace("#include <fog_fragment>", "#ifdef USE_FOG\n  #ifdef FOG_EXP2\n    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );\n  #else\n    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );\n  #endif\n  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * " + k.toFixed(2) + " );\n#endif"); };
  m.customProgramCacheKey = () => "dw-mtn3-" + k.toFixed(2) + ":" + detail.toFixed(2) + (two ? ":2" : ""); MAT.set(key, m); return m; }

function groundMat(kind) { // world-space floor detail so the valley/beach/snow/harbour isn't a flat colour slab
  const key = "gnd:" + kind; if (MAT.has(key)) return MAT.get(key);
  const m = new T.MeshLambertMaterial();
  const sc = kind === "tropic" ? "0.007" : kind === "winter" ? "0.005" : kind === "sunset" ? "0.006" : kind === "magic" ? "0.008" : "0.011";
  const body = {
    tropic: "float blade = 0.5 + 0.5 * sin(vDwW.x * 0.20 + vDwW.z * 0.05 + n * 3.6); float glade = dwF(vDwW.xz * 0.0030 + vec2(2.4, 5.1)); diffuseColor.rgb *= 0.86 + 0.22 * n + blade * 0.05; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.48, 0.26), smoothstep(0.20, 0.62, 1.0 - glade) * 0.40); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.80, 0.32), smoothstep(0.56, 0.88, glade * 0.7 + n * 0.3) * 0.32); float sand = smoothstep(0.68, 0.94, n * 0.75 + n2 * 0.25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.82, 0.58), sand * 0.26);",
    winter: "float drift = 0.5 + 0.5 * sin(vDwW.x * 0.014 + vDwW.z * 0.018 + n * 4.2); float hollow = dwF(vDwW.xz * 0.0032 + vec2(1.9, 4.3)); diffuseColor.rgb *= 0.88 + 0.14 * drift + 0.06 * n; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.66, 0.92), smoothstep(0.24, 0.76, (1.0 - hollow) * 0.65 + (1.0 - drift) * 0.35) * 0.46); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 1.00), smoothstep(0.62, 0.94, drift * 0.6 + n * 0.4) * 0.26);",
    sunset: "float med = 0.5 + 0.5 * sin(vDwW.x * 0.016 + vDwW.z * 0.011 + n * 3.2); diffuseColor.rgb *= 0.90 + 0.16 * n + med * 0.06; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.72, 0.34), smoothstep(0.54, 0.90, n) * 0.28); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.46, 0.24), smoothstep(0.14, 0.46, 1.0 - n) * 0.24);",
    magic: "float moss = dwF(vDwW.xz * 0.0034 + vec2(4.2, 1.5)); diffuseColor.rgb *= 0.84 + 0.24 * n; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.30, 0.34), smoothstep(0.26, 0.72, moss) * 0.48); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.22, 0.54), smoothstep(0.54, 0.92, 1.0 - moss) * 0.34); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.80, 0.78), smoothstep(0.74, 0.98, n * 0.7 + n2 * 0.3) * 0.22);",
    meadow: "float blade = 0.5 + 0.5 * sin(vDwW.x * 0.24 + vDwW.z * 0.06 + n * 3.4); float glade = dwF(vDwW.xz * 0.0028 + vec2(3.1, 1.7)); diffuseColor.rgb *= 0.84 + 0.24 * n + blade * 0.055; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.46, 0.20), smoothstep(0.22, 0.62, 1.0 - glade) * 0.34); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.76, 0.34), smoothstep(0.58, 0.88, glade * 0.7 + n * 0.3) * 0.28); float soilEdge = smoothstep(-95.0, -8.0, vDwW.z + (n2 - 0.5) * 42.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.32, 0.18), soilEdge * 0.44);"
  }[kind] || "diffuseColor.rgb *= 0.92 + 0.14 * n;";
  m.onBeforeCompile = sh => {
    sh.vertexShader = "varying vec3 vDwW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vDwW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vDwW;\nfloat dwH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat dwN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dwH(i), dwH(i + vec2(1.0, 0.0)), f.x), mix(dwH(i + vec2(0.0, 1.0)), dwH(i + vec2(1.0, 1.0)), f.x), f.y); }\nfloat dwF(vec2 p){ return dwN(p) * 0.55 + dwN(p * 2.13 + 7.1) * 0.28 + dwN(p * 4.71 + 3.3) * 0.17; }\n" +
      sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n  { vec2 wp = vDwW.xz * " + sc + "; float n = dwF(wp); float n2 = dwN(vDwW.xz * " + sc + " * 4.2);\n    " + body + " }");
    sh.customProgramCacheKey = () => "dw-gnd-" + kind;
  };
  m.customProgramCacheKey = () => "dw-gnd-" + kind; MAT.set(key, m); return m;
}
function ridgeHeightAt(m, xWorld) { const { P, tops } = m.userData; const lx = xWorld - m.position.x; const x0 = tops[0][0], dx = tops[1][0] - x0; const i = Math.max(0, Math.min(tops.length - 2, Math.floor((lx - x0) / dx)));
  const u = (lx - tops[i][0]) / dx; return tops[i][1] + (tops[i + 1][1] - tops[i][1]) * u; }
function canvasTex(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
function buildGV(R) {
  RIDGE_LO = R.quality === "low"; ridgeSun("meadow"); const bg = R.bg, rnd = lcg(0x6A11E7), G = new T.Group(); G.name = "greenValley"; bg.add(G); GV.group = G;
  const gy = 708; // S.H − S.groundH (800 − 92); ground top in three-y = −gy
  GV.sky = canvasTex(2, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#7AADD8"); g.addColorStop(0.35, "#C8D8E8"); g.addColorStop(0.58, "#E8D4B0"); g.addColorStop(0.78, "#F3C98A"); g.addColorStop(1, "#F8E0B0"); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  // layers (P = period, must exceed the visible width at that depth)
  GV.far1 = ridge(9000, 90, -gy + 260, 920, 6200, 11, "#AFC3DC", "#C9D8EA", -gy + 980, 64); G.add(GV.far1);
  GV.far2 = ridge(7000, 80, -gy + 125, 620, 4600, 23, "#8BAEBC", "#AEC8D8", -gy + 650, 42); G.add(GV.far2);
  GV.mid1 = ridge(5200, 70, -gy + 45, 360, 2600, 37, "#6E925C", "#94B27C", null, 0); G.add(GV.mid1);
  GV.mid2 = ridge(3600, 60, -gy - 4, 285, 1500, 41, "#5C8248", "#80A460", null, 0); G.add(GV.mid2);
  GV.near = ridge(2400, 48, -gy - 20, 108, 620, 53, "#4C763D", "#66904E", null, 0); G.add(GV.near);
  GV.ridges = [GV.far1, GV.far2, GV.mid1, GV.mid2, GV.near]; GV.haze = RIDGE_LO ? [] : addHaze(G, GV.ridges);
  GV.ultra = farRange([9000, 90, -gy + 290, 980, 6200, 11, "#AFC3DC", "#C9D8EA", -gy + 1050, 68]); G.add(GV.ultra); GV.ridges.push(GV.ultra); GV.hills = floorHills(G, 0x4111); // gfx3
  /* ---- FLORA (Landscape Overhaul 3.0: Giant trees in ALL 5 depth planes + horizon forest silhouettes). */
  // V3 Atmospheric Perspective: soft woodland blue-green haze (never chalky pale bone-grey)
  const HAZE = new T.Color("#9BB9C6"), hzOf = L => !L ? 0.02 : (L === GV.near ? 0.09 : (L === GV.mid2 ? 0.24 : (L === GV.mid1 ? 0.42 : 0.56)));
  const inst = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; G.add(m); return m; };
  const flat = new T.MeshLambertMaterial({ flatShading: true }), flatVC = new T.MeshLambertMaterial({ flatShading: false, vertexColors: true });
  // Vegetation Art Quality V4: 3 distinct broadleaf + 2 distinct conifer dual-mesh AAA models (textured bark + alpha-cutout leaf/needle cards with transferred spherical normals)
  const buildSPEC = () => (window.R3D_VEG && R3D_VEG.buildV4MeadowSpecies)
    ? R3D_VEG.buildV4MeadowSpecies(RIDGE_LO)
    : { matureOak: { geo: part(new T.SphereGeometry(1, 8, 6), trs(0, 1.2, 0), "#3A7431"), crownW: 40, crownH: 40 } };
  const SPEC = buildSPEC(), SPEC_LO = (!RIDGE_LO && R.quality !== "low") ? (RIDGE_LO = true, (() => { const S2 = buildSPEC(); RIDGE_LO = false; return S2; })()) : SPEC; // gfx2 r4: high tier keeps full crowns only on the near grove
  GV.trees = []; GV.spec = {};
  const pick = (r, w) => { let s = 0; for (const k in w) s += w[k]; let x = r * s; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return Object.keys(w)[0]; };
  // Vegetationsspecialist: periodic X/Z spatial clearance so trees never clip into each other or bushes,
  // plus significantly larger grand hero & background trees for genuine fairytale scale and depth.
  const clearFit = (placed, span, bx, d, rad) => {
    for (const p of placed) {
      let dx = Math.abs(((bx - p.bx) % span + span) % span);
      if (dx > span * 0.5) dx = span - dx;
      const dz = Math.abs(d - p.d), rSum = rad + p.r;
      if (dx < rSum && dz < rSum * 0.92) return false;
    }
    return true;
  };
  // Kronavstand: halva kronbredden = halva geometrins bredd x kronans skala (crownW) x instansens skala.
  const geoSpanXZ = (g) => { if (!g) return 0; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; return bb ? Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) : 0; };
  const meadowCrownR = (sp, s) => { const def = SPEC[sp] || {}; const w = geoSpanXZ(def.foliageGeo || def.geo) || 2.4; return 0.5 * w * (def.crownW || 42) * s * 0.50; };
  const nearSpecies = (placed, span, bx, d, rad) => {
    const ex = new Set();
    const lim = rad * 2.5;
    for (const p of placed) {
      let dx = Math.abs(((bx - p.bx) % span + span) % span);
      if (dx > span * 0.5) dx = span - dx;
      if (dx < lim && Math.abs(d - p.d) < lim * 0.95) ex.add(p.sp);
    }
    return ex;
  };
  const addTrees = (n, layer, dMin, dMax, sMin, sMax, w, minGap) => {
    // Forest Refinement V2: natural Grove + Sunlit Clearing composition with dramatic Hero / Medium / Young scale hierarchy!
    const span = layer ? layer.userData.P : 3600, nTot = Math.round(n * 1.25);
    const nGroves = Math.max(4, Math.floor(nTot / 5));
    const groves = [], placed = [];
    // Deliberate groves separated by generous sunlit open clearings (~38% open meadow)
    for (let g = 0; g < nGroves; g++) {
      groves.push({
        bx: ((g + 0.14 + rnd() * 0.44) * (span / nGroves)) % span,
        d: dMin + (0.18 + rnd() * 0.64) * (dMax - dMin),
        spreadX: (span / nGroves) * 0.24
      });
    }
    const heroSp = ["matureOak", "ancientOak", "tallBeech", "nordicSpruce", "scotsPine"].filter(k => w[k]);
    const picker = (window.R3D_VEG && R3D_VEG.createAntiRepeatPicker) ? R3D_VEG.createAntiRepeatPicker(w, rnd) : { pick: () => pick(rnd(), w) };
    for (let i = 0; i < nTot; i++) {
      const isHero = i < nGroves + Math.max(2, Math.floor(nGroves * 0.35));
      const isSolitaryHero = isHero && i >= nGroves;
      const isYoung = !isHero && (i % 3 === 0);
      // Dramatic height hierarchy: Hero trees 1.24x–1.50x, Medium 0.88x–1.12x, Young saplings 0.58x–0.80x
      const tierMul = isHero ? (1.24 + rnd() * 0.26) : (isYoung ? (0.58 + rnd() * 0.22) : (0.88 + rnd() * 0.24));
      const s = (sMin + rnd() * (sMax - sMin)) * tierMul;
      const rad = minGap * (isHero ? 0.66 : (isYoung ? 0.42 : 0.54)) * (0.80 + 0.20 * (s / Math.max(1, sMax * 1.4)));
      const gr = groves[i % nGroves];
      let bx = 0, d = 0, ok = false, chosenSp = null, chosenRad = rad;
      for (let t = 0; t < 28; t++) {
        if (isSolitaryHero) {
          // Iconic solitary hero tree standing in an open clearing between groves
          const gA = groves[i % nGroves], gB = groves[(i + 1) % nGroves];
          const mid = (gA.bx + ((gB.bx - gA.bx + span) % span) * (0.45 + rnd() * 0.14)) % span;
          bx = (mid + (rnd() - 0.5) * 90 + span) % span;
          d = dMin + (0.22 + rnd() * 0.56) * (dMax - dMin);
        } else if (t < 18) {
          // Clustered naturally inside a grove around its hero tree
          const spread = isHero ? gr.spreadX * 0.25 : gr.spreadX * (0.65 + rnd() * 0.55);
          bx = (gr.bx + (rnd() - 0.5) * 2 * spread + span) % span;
          d = Math.max(dMin, Math.min(dMax, gr.d + (rnd() - 0.5) * (dMax - dMin) * 0.48));
        } else {
          bx = rnd() * span;
          d = dMin + rnd() * (dMax - dMin);
        }
        {
          const nearT = nearSpecies(placed, span, bx, d, rad);
          const spT = (isHero && heroSp.length && rnd() < 0.78) ? heroSp[Math.floor(rnd() * heroSp.length)] : picker.pick(nearT);
          const radC = Math.max(rad * 0.55, meadowCrownR(spT, s));
          if (clearFit(placed, span, bx, d, radC)) { ok = true; chosenSp = spT; chosenRad = radC; break; }
        }
      }
      if (!ok) continue;
      const sp = chosenSp;
      placed.push({ bx, d, r: chosenRad, sp });
      GV.trees.push({ layer, sp, d, bx, s, ph: rnd() * 6.28, c: rnd(), lean: (rnd() - 0.5) * 0.09 });
    }
  };
  // Vegetation Art Quality V4: 3 broadleaf + 2 conifer AAA species, natural grove/clearing composition & clear flight corridor
  addTrees(11, null,    305, 525, 1.28, 1.88, { matureOak: 6, ancientOak: 3, tallBeech: 5, nordicSpruce: 4, scotsPine: 4 }, 168);
  addTrees(21, GV.near, 560, 830, 1.78, 2.70, { matureOak: 6, ancientOak: 4, tallBeech: 5, nordicSpruce: 5, scotsPine: 4 }, 212);
  addTrees(27, GV.mid2, 1340, 1760, 2.95, 4.55, { matureOak: 6, ancientOak: 4, tallBeech: 5, nordicSpruce: 5, scotsPine: 4 }, 320);
  addTrees(29, GV.mid1, 2360, 2840, 4.45, 6.85, { matureOak: 6, ancientOak: 4, tallBeech: 5, nordicSpruce: 5, scotsPine: 4 }, 420);
  addTrees(30, GV.far2, 4300, 4800, 7.10, 10.40, { matureOak: 6, ancientOak: 3, tallBeech: 5, nordicSpruce: 5, scotsPine: 4 }, 520);
  const v4BarkMat  = (window.R3D_VEG && R3D_VEG.createV4BarkMat)    ? R3D_VEG.createV4BarkMat({ amp: 0.065, freq: 1.35, invH: 0.44 }) : new T.MeshLambertMaterial({ vertexColors: true });
  const v4BroadMat = (window.R3D_VEG && R3D_VEG.createV4FoliageMat) ? R3D_VEG.createV4FoliageMat({ tex: "broadleaf", amp: 0.065, freq: 1.35, invH: 0.44 }) : new T.MeshLambertMaterial({ vertexColors: true });
  const v4ConMat   = (window.R3D_VEG && R3D_VEG.createV4FoliageMat) ? R3D_VEG.createV4FoliageMat({ tex: "conifer",   amp: 0.065, freq: 1.35, invH: 0.44 }) : new T.MeshLambertMaterial({ vertexColors: true });
  const leafMat = v4BroadMat;
  const groundWindMat = (window.R3D_VEG && R3D_VEG.createFoliageMat) ? R3D_VEG.createFoliageMat({ amp: 0.20, freq: 1.85, invH: 0.35, sss: 0.14 }) : new T.MeshLambertMaterial({ vertexColors: true });
  GV.contactAO = (!RIDGE_LO && window.R3D_VEG && R3D_VEG.createContactShadowMesh) ? R3D_VEG.createContactShadowMesh(G, GV.trees.length, { color: "#1B2E1E", opacity: 0.48 }) : null;
  for (const k in SPEC) { const all = GV.trees.filter(t => t.sp === k); if (!all.length) continue; const split = false;
    for (const far of split ? [false, true] : [false]) { const list = split ? all.filter(t => (t.layer !== null && t.layer !== GV.near) === far) : all; if (!list.length) continue;
      const def = far ? SPEC_LO[k] : SPEC[k];
      const fMat = def.foliageType === "conifer" ? v4ConMat : v4BroadMat;
      const m = inst(def.foliageGeo || def.geo, fMat, list.length);
      const trunkMesh = def.trunkGeo ? inst(def.trunkGeo, v4BarkMat, list.length) : null;
      GV.spec[far ? k + "~far" : k] = { mesh: m, trunkMesh, list, def: SPEC[k] };
      list.forEach((t, i) => {
        const c = new T.Color("#ffffff");
        if (window.R3D_VEG && R3D_VEG.applyInstanceTint) R3D_VEG.applyInstanceTint(c, rnd, { hSpread: 0.032, sSpread: 0.09, lSpread: 0.10 });
        else c.offsetHSL((t.ph - 3) * 0.012, (t.c - 0.5) * 0.08, (t.c - 0.5) * 0.08);
        t.col = c.lerp(HAZE, hzOf(t.layer) * 0.54);
        m.setColorAt(i, t.col);
        if (trunkMesh) { t.tcol = new T.Color("#ffffff").lerp(HAZE, hzOf(t.layer) * 0.42); trunkMesh.setColorAt(i, t.tcol); }
      });
      m.instanceColor.needsUpdate = true;
      if (trunkMesh) trunkMesh.instanceColor.needsUpdate = true;
    } }
  // V3: Every tree species now embeds its own sculpted curved dark-bark trunk + buttress roots; keep GV.trunk as 0-count placeholder for compatibility
  GV.trunk = inst(new T.BufferGeometry(), new T.MeshLambertMaterial({ vertexColors: true }), 1);
  GV.trunk.count = 0; GV.trunk.visible = false;
  GV.trunkCol = () => new T.Color("#4B301D");
  // bushes: plain, berry (red dots) and flowering (pink) shrubs at the meadow edge
  // gfx2: separate leaf clusters around each bush (5 small lumpy clumps, light tips / dark inner) + a dark core for depth
  // Audit 1.0 (Del 1): sculpted leafy shrubs built from radiating leaf-fans & woody twigs (no geometric sphere blobs!)
  let k2 = 0;
  const shrubFan = (seed, cols) => {
    const q = lcg(0xB05 + seed), o = [];
    // woody inner twigs
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + q() * 0.5; o.push(part(new T.CylinderGeometry(0.06, 0.1, 0.85, 4), trs(Math.cos(a) * 0.25, 0.22, Math.sin(a) * 0.25, (q() - 0.5) * 0.5, a, (q() - 0.5) * 0.7), "#4D331E")); }
    // radiating jagged foliage blades (outer + upper tiers)
    const nBlades = RIDGE_LO ? 10 : 16;
    for (let i = 0; i < nBlades; i++) {
      const a = (i / nBlades) * 6.28 + (q() - 0.5) * 0.35, tier = i % 3;
      const len = 0.95 + q() * 0.55 - tier * 0.14, wid = 0.42 + q() * 0.22;
      const pitch = 0.22 + tier * 0.38 + (q() - 0.5) * 0.18;
      o.push(slabPart([[0, 0], [len * 0.45, wid], [len, 0.08]], [[0, 0], [len * 0.5, -wid * 0.25], [len, 0.08]], 0.12,
        trs(Math.cos(a) * 0.18, 0.05 + tier * 0.26, Math.sin(a) * 0.18, 0, -a, pitch), cols[i % cols.length]));
    }
    return o;
  };
  const dots = (col, n, r) => { const o = []; const q = lcg(n * 31 + 7); for (let i = 0; i < n; i++) { const a = q() * 6.28, e = 0.2 + q() * 0.9; o.push(part(new T.IcosahedronGeometry(1, 0), trs(Math.cos(a) * r * Math.cos(e), 0.35 + Math.sin(e) * r * 0.75, Math.sin(a) * r * Math.cos(e), 0, 0, 0, 0.17), col)); } return o; };
  const bushG = {
    plain: shadeFoliage(merge(shrubFan(11, ["#356E2C", "#4B8E3B", "#5EA648", "#74BA56", "#2B5B24"]))),
    berry: shadeFoliage(merge([...shrubFan(29, ["#2E6428", "#428236", "#549642", "#68AA4E"]), ...dots("#D9383E", 10, 1.05)])),
    bloom: shadeFoliage(merge([...shrubFan(47, ["#3B7630", "#519240", "#66AA4E", "#78BC5C"]), ...dots("#F89FC6", 9, 1.08), ...dots("#FFF6DC", 4, 0.98)])),
  };
  // Strict depth band (260..420) separated from foreground flowers (55..230) and near trees (540..760), with periodic spacing
  // Landscape Overhaul 3.0: Horizon Forest Silhouettes (1 instanced draw) + Sculpted Mossy Rock Formations (1 instanced draw)
  if (window.R3D_VEG && R3D_VEG.createHorizonForestGeo) {
    const _hH = { part, merge, trs, lumpy, jaggedCone, slabPart, cy, cone, ico, shadeFoliage };
    const hfGeo = R3D_VEG.createHorizonForestGeo("meadow", _hH);
    GV.horizonItems = [];
    for (let i = 0; i < 56; i++) {
      const isFar1 = i >= 28;
      const L = isFar1 ? GV.far1 : GV.far2;
      GV.horizonItems.push({ L, bx: rnd() * L.userData.P, d: isFar1 ? (5780 + rnd() * 380) : (4360 + rnd() * 320), s: isFar1 ? (15 + rnd() * 8) : (11 + rnd() * 6), r: rnd() * 6.28, c: rnd() });
    }
    GV.horizonForest = inst(hfGeo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: false }), GV.horizonItems.length);
    GV.horizonItems.forEach((it, i) => GV.horizonForest.setColorAt(i, new T.Color("#FFFFFF").lerp(HAZE, it.L === GV.far1 ? 0.66 : 0.48).multiplyScalar(0.92 + it.c * 0.12)));
    GV.horizonForest.instanceColor.needsUpdate = true;
    if (!RIDGE_LO) {
      const rfGeo = R3D_VEG.createRockFormationGeo("meadow", _hH);
      GV.rockFormItems = [];
      for (let i = 0; i < 22; i++) GV.rockFormItems.push({ bx: rnd() * 3600, d: 85 + rnd() * 440, s: 1.05 + rnd() * 1.15, r: rnd() * 6.28, c: rnd() });
      GV.rockForm = inst(rfGeo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: false }), GV.rockFormItems.length);
      GV.rockFormItems.forEach((it, i) => GV.rockForm.setColorAt(i, new T.Color("#FFFFFF").multiplyScalar(0.88 + it.c * 0.20)));
      GV.rockForm.instanceColor.needsUpdate = true;
      if (R3D_VEG.createForestFloorPropsGeo) {
        const stGeo = R3D_VEG.createForestFloorPropsGeo("meadow", _hH);
        GV.stumpItems = [];
        for (let i = 0; i < 20; i++) GV.stumpItems.push({ bx: (i + 0.15 + rnd() * 0.7) * (3600 / 20), d: 85 + rnd() * 340, s: 1.15 + rnd() * 0.75, r: rnd() * 6.28, c: rnd() });
        GV.stumps = inst(stGeo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: false }), GV.stumpItems.length);
        GV.stumpItems.forEach((it, i) => GV.stumps.setColorAt(i, new T.Color("#FFFFFF").multiplyScalar(0.90 + it.c * 0.18)));
        GV.stumps.instanceColor.needsUpdate = true;
      }
    }
    if (R3D_VEG.createFloatingFeathers) GV.feathers = R3D_VEG.createFloatingFeathers(G, "meadow", _hH, { low: RIDGE_LO });
  }
  const bushPlaced = [];
  GV.bushes = []; for (const k of ["plain", "berry", "bloom"]) { const n = k === "plain" ? 38 : 22, items = [];
    for (let i = 0; i < n; i++) {
      const s = 9.0 + rnd() * 9.5, rad = 24 + s * 1.1;
      let bx = 0, d = 0, ok = false;
      for (let t = 0; t < 28; t++) {
        bx = rnd() * 3600; d = 95 + rnd() * 350;
        if (!clearFit(bushPlaced, 3600, bx, d, rad)) continue;
        let hitTrunk = false;
        for (const tr of GV.trees) {
          const spanT = tr.layer ? tr.layer.userData.P : 3600;
          let dx = Math.abs(((bx - tr.bx) % spanT + spanT) % spanT);
          if (dx > spanT * 0.5) dx = spanT - dx;
          const dz = Math.abs(d - tr.d);
          const need = rad * 0.72 + Math.max(14, meadowCrownR(tr.sp, tr.s) * 0.34);
          if (dx < need && dz < need * 0.9) { hitTrunk = true; break; }
        }
        if (!hitTrunk) { ok = true; break; }
      }
      if (ok) { bushPlaced.push({ bx, d, r: rad }); items.push({ d, bx, s }); }
    }
    const m = inst(bushG[k], groundWindMat, Math.max(1, items.length)); items.forEach((b, i) => m.setColorAt(i, new T.Color("#FFFFFF").lerp(HAZE, 0.06))); m.instanceColor.needsUpdate = true; GV.bushes.push({ m, items }); }
  // gfx2: soft contact shadows under every bush and near-grove tree (radial-gradient decal, ONE instanced draw)
  { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, "rgba(0,0,0,0.85)"); g.addColorStop(0.45, "rgba(0,0,0,0.5)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const tex = new T.CanvasTexture(c), geo = new T.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    GV.cshadow = inst(geo, new T.MeshBasicMaterial({ map: tex, color: new T.Color("#1C2A12"), transparent: true, opacity: 0.42, depthWrite: false }), 96); GV.cshadow.renderOrder = -1; }
  // meadow texture: soft patches of lighter/darker grass on the valley floor (one instanced draw)
  GV.patchItems = []; for (let i = 0; i < 52; i++) GV.patchItems.push({ d: 60 + rnd() * 600, bx: rnd() * 3600, w: 36 + rnd() * 120, l: 16 + rnd() * 48, c: i % 5 });
  GV.patches = inst(new T.CylinderGeometry(1, 1, 0.35, 12), new T.MeshLambertMaterial({}), GV.patchItems.length);
  // PRES (t277u): patches are a soft ±4–7 % shade of the live ground colour (material colour follows the ground each frame)
  GV.patchItems.forEach((p2, i) => { const f = [0.94, 0.97, 1.04, 1.07, 0.96][p2.c]; GV.patches.setColorAt(i, new T.Color(f * 0.985, f, f * 0.975)); }); GV.patches.instanceColor.needsUpdate = true;
  // ferns at the forest foot (fan of 5 fronds)
  const fr = []; for (let k = 0; k < 5; k++) fr.push(slabPart([[0, 0], [0.5, 0.6], [1.6, 1.1]], [[0, 0], [0.7, 0.3], [1.6, 1.1]], 0.05, trs(0, 0, 0, 0, k * 1.256, 0), "#4F9A44"));
  GV.fernItems = []; { const fp = []; for (let i = 0; i < 80; i++) { let bx = 0, d = 0, ok = false; for (let t = 0; t < 14; t++) { bx = rnd() * 3600; d = 80 + rnd() * 400; if (clearFit(fp, 3600, bx, d, 18)) { ok = true; break; } } if (ok) { fp.push({ bx, d, r: 18 }); GV.fernItems.push({ d, bx, s: 11 + rnd() * 9, r: rnd() * 6 }); } } }
  GV.ferns = inst(merge(fr), new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), GV.fernItems.length);
  // wildflower species (stem + head, vertex coloured): daisy, buttercup, poppy, lupine spike, cornflower
  const stem = h => part(new T.CylinderGeometry(0.06, 0.08, h, 3), trs(0, h / 2, 0), "#4E8F3A");
  const petals = (col, n, r, cy) => [part(new T.ConeGeometry(r * 1.35, 0.14, Math.min(n, 6), 1), trs(0, cy, 0, 0.25, 0, 0.1), col)]; // flat petal disc (≤6 segments, 2n tris) – optimised from n icosahedra
  const FL = {
    daisy: merge([stem(1.6), ...petals("#FFFFFF", 7, 0.42, 1.65), part(new T.ConeGeometry(0.24, 0.2, 4), trs(0, 1.76, 0), "#FFC93C")]),
    buttercup: merge([stem(1.3), ...petals("#FFD83A", 5, 0.32, 1.35), part(new T.ConeGeometry(0.15, 0.16, 4), trs(0, 1.42, 0), "#E8A80F")]),
    poppy: merge([stem(1.9), ...petals("#F0442E", 4, 0.48, 1.95), part(new T.ConeGeometry(0.17, 0.2, 4), trs(0, 2.04, 0), "#2B2118")]),
    lupine: merge([stem(1.2), ...[0, 1, 2, 3].map(k => part(new T.ConeGeometry(0.34 - k * 0.06, 0.55, 4), trs(0, 1.4 + k * 0.38, 0), k % 2 ? "#8E6BD8" : "#A47FE6"))]),
    cornflower: merge([stem(1.5), ...petals("#4C7EE8", 8, 0.3, 1.55)])
  };
  // optimisation: flowers are merged into mixed PATCH geometries (8–9 flowers each, 2 variants) → 2 instanced draws instead of 5
  const patchOf = (mix, seed) => { const q = lcg(seed), o = []; mix.forEach(k => { const g = FL[k].clone(); g.scale(1, 0.85 + q() * 0.4, 1); g.rotateY(q() * 6.28); g.translate((q() - 0.5) * 9, 0, (q() - 0.5) * 6); o.push(g); }); return merge(o); };
  const PV = [patchOf(["daisy", "daisy", "buttercup", "buttercup", "daisy", "cornflower", "buttercup", "daisy"], 7), patchOf(["poppy", "lupine", "poppy", "daisy", "lupine", "cornflower", "poppy", "buttercup", "lupine"], 13)];
  GV.flowers = PV.map((geo, vi) => { const n = vi ? 112 : 164, items = []; for (let i = 0; i < n; i++) { const near = i < n * 0.60; items.push({ d: near ? 30 + rnd() * 155 : 155 + rnd() * 285, bx: rnd() * 3200, s: (near ? 7.2 : 5.8) + rnd() * 3.8, ph: rnd() * 6 }); }
    return { m: inst(geo, groundWindMat, items.length), items, k: "patch" + vi }; });
  // meadow grass clumps (tall dense grass tufts) + a meandering stream ribbon toward the waterfall pool
  GV.grassItems = []; for (let i = 0; i < 230; i++) GV.grassItems.push({ d: 32 + Math.pow(rnd(), 1.65) * 520, bx: rnd() * 3600, s: 8.0 + rnd() * 7.5, r: rnd() * 3 });
  const gb = [];
  const gCols = ["#3A5A32", "#5A7A40", "#6A8A48", "#8A9A52", "#4A6A38"];
  for (let k = 0; k < 7; k++) {
    const x = (k - 3) * 0.22, h = 0.75 + (k % 3) * 0.22, tip = gCols[k % gCols.length], mid = gCols[(k + 2) % gCols.length];
    gb.push(part(new T.ConeGeometry(0.1, h, 3), trs(x, h * 0.55, (k % 2) * 0.12, 0, k * 0.4, (k - 3) * 0.18), mid));
    gb.push(part(new T.ConeGeometry(0.05, h * 0.45, 3), trs(x, h * 0.85, (k % 2) * 0.12, 0, k * 0.4, (k - 3) * 0.18), tip));
  }
  GV.grass = inst(shadeFoliage(merge(gb), 0.22, 0.25, 0.2), groundWindMat, GV.grassItems.length);
  // mossy field stones (one instanced draw, low on the ground, irregular — not pipe-like)
  const rockParts = [];
  const rq0 = lcg(211);
  for (let i = 0; i < 4; i++) {
    const col = i === 2 ? "#6A8A58" : (i === 3 ? "#5A7A4A" : (i % 2 ? "#8A8A80" : "#9A958A"));
    rockParts.push(part(new T.IcosahedronGeometry(1, 0), trs((rq0() - 0.5) * 1.2, 0.25 + rq0() * 0.2, (rq0() - 0.5) * 1.0, rq0(), rq0(), rq0(), 0.7 + rq0() * 0.6, 0.35 + rq0() * 0.3, 0.55 + rq0() * 0.5), col));
  }
  GV.rockItems = []; for (let i = 0; i < 120; i++) GV.rockItems.push({ d: 42 + rnd() * 450, bx: rnd() * 3600, s: (i < 32 ? 17 : 10) + rnd() * 15, r: rnd() * 6.28, c: rnd() });
  GV.rocks = inst(merge(rockParts), new T.MeshLambertMaterial({ vertexColors: true, flatShading: false }), GV.rockItems.length);
  GV.rockItems.forEach((rk, i) => GV.rocks.setColorAt(i, new T.Color("#ffffff").offsetHSL(0, 0, (rk.c - 0.5) * 0.1))); GV.rocks.instanceColor.needsUpdate = true;
  // waterfall: cliff + falling water (scrolling texture) + mist + pool, on the mid2 layer (one per period)

  const WF = GV.wf = new T.Group(); G.add(WF); WF.userData.P = 7200; WF.userData.d = 1700; WF.userData.bx = 900;
  /* PRES 7b (art review): the cliff was nine flat grey icosahedra (read as placeholders). Now smooth, noise-displaced
     rock masses stepped into ledges either side of a notch, coloured per vertex: warm/cool grey variation, moss on the
     up-facing ledges, dark wet streaks where the water runs, darker foot; plants and moss cushions on the ledges and a
     foam skirt at the foot. Still one draw (merged, vertex colours, soft Lambert shading). */
  const rockM = new T.MeshLambertMaterial({ vertexColors: true });
  const rp = []; const rr = lcg(77);
  const cA = new T.Color("#B5A48C"), cB = new T.Color("#918F8A"), cMoss = new T.Color("#7DAA4C"), cMoss2 = new T.Color("#5E8E3A"), cWet = new T.Color("#4E5450"), _vc = new T.Color();
  const rockBlob = (x, y, z, sx, sy, sz, seed) => {
    const g = new T.SphereGeometry(1, 12, 9), a = g.getAttribute("position"), q = lcg(seed), f1 = 2 + q() * 1.5, f2 = 5 + q() * 3, o1 = q() * 9, o2 = q() * 9;
    for (let i = 0; i < a.count; i++) { const vx = a.getX(i), vy = a.getY(i), vz = a.getZ(i);
      let r = 1 + 0.13 * Math.sin(f1 * vx + o1) * Math.cos(f1 * 0.8 * vz + vy * 2.1) + 0.05 * Math.sin(f2 * (vx + vz) + o2) * Math.sin(f2 * vy);
      if (vy > 0.55) r *= 1 - (vy - 0.55) * 0.55; // flatter tops → ledges
      a.setXYZ(i, vx * r, vy * r, vz * r); }
    g.computeVertexNormals();
    const pg = part(g, trs(x, y, z, (q() - 0.5) * 0.25, q() * 6.28, (q() - 0.5) * 0.2, sx, sy, sz), "#A0988C");
    const pa = pg.getAttribute("position"), na = pg.getAttribute("normal"), ca = pg.getAttribute("color");
    for (let i = 0; i < pa.count; i++) { const px = pa.getX(i), py = pa.getY(i), pz = pa.getZ(i), ny = na.getY(i);
      const n1 = 0.5 + 0.5 * Math.sin(px * 0.031 + py * 0.017 + seed) * Math.cos(pz * 0.05 - py * 0.023);
      _vc.copy(cA).lerp(cB, n1);
      const strata = 0.5 + 0.5 * Math.sin(py * 0.09 + Math.sin(px * 0.02) * 2); _vc.multiplyScalar(0.9 + 0.12 * strata);
      if (ny > 0.32) _vc.lerp(n1 > 0.5 ? cMoss : cMoss2, Math.min(1, (ny - 0.32) * 2.2) * (0.7 + 0.3 * n1));
      const wet = Math.max(0, 1 - Math.abs(px) / 95) * (py < 600 ? 1 : 0) * (0.55 + 0.45 * Math.sin(px * 0.21 + py * 0.004));
      if (wet > 0) _vc.lerp(cWet, Math.min(0.75, wet));
      if (py < 90) _vc.multiplyScalar(0.78 + 0.22 * py / 90);
      ca.setXYZ(i, _vc.r, _vc.g, _vc.b); }
    rp.push(pg);
  };
  // Forest Refinement V2: low, wide, geologically grounded mossy hillside rock outcrop & gentle woodland brook cascade
  // (replaces the old 630-unit vertical boulder tower that clashed behind upper pipes!)
  const RB = [
    [-230, 34, -8, 185, 62, 110], [235, 38, -6, 195, 66, 112],
    [-138, 72, -16, 155, 76, 98], [142, 76, -14, 160, 78, 98],
    [-72, 116, -10, 118, 56, 86], [76, 118, -10, 116, 56, 86],
    [0, 66, -42, 106, 88, 66], [0, 128, -26, 92, 42, 68],
    [-98, 22, 44, 92, 34, 62], [104, 24, 42, 96, 36, 62],
    [-310, 18, 10, 130, 38, 86], [315, 20, 8, 135, 40, 88]
  ];
  RB.forEach((b, i) => rockBlob(b[0], b[1], b[2], b[3], b[4], b[5], 101 + i * 37));
  // Grounded mossy cushions, ferns & meadow wildflowers nestled into the stepped granite ledges
  const pl = [];
  RB.forEach((b, i) => { if (i === 6 || i === 7) return; const n = i < 4 ? 4 : 3; for (let k = 0; k < n; k++) {
    const px = b[0] + (rr() - 0.5) * b[3] * 1.15, py = b[1] + b[4] * 0.72 - rr() * 5, pz = b[2] + b[5] * (0.12 + rr() * 0.42); if (Math.abs(px) < 62 && py < 165) continue;
    if (rr() < 0.52) pl.push(part(lumpy(new T.SphereGeometry(1, 8, 6), 0.16, 70 + i * 7 + k), trs(px, py + 5, pz, 0, rr() * 6, 0, 22 + rr() * 14, 11 + rr() * 6, 16 + rr() * 10), rr() < 0.5 ? "#56883B" : "#467632"));
    else for (let j = 0; j < 4; j++) pl.push(part(new T.ConeGeometry(2.4, 16 + rr() * 14, 3), trs(px + (j - 1.5) * 4, py + 8, pz + (rr() - 0.5) * 6, (rr() - 0.5) * 0.5, 0, (j - 1.5) * 0.28), j % 2 ? "#6BA048" : "#568A3A"));
    if (rr() < 0.3) pl.push(part(new T.IcosahedronGeometry(1, 0), trs(px + 6, py + 15, pz + 4, 0, 0, 0, 3.0), rr() < 0.5 ? "#F4E27A" : "#F2B8D8")); } });
  // Foam skirt at the foot of the woodland cascade
  for (let k = 0; k < 9; k++) pl.push(part(lumpy(new T.SphereGeometry(1, 8, 6), 0.15, 200 + k), trs((k - 4) * 18 + (rr() - 0.5) * 10, 4 + rr() * 6, 134 + (rr() - 0.5) * 24, 0, rr() * 6, 0, 22 + rr() * 12, 7 + rr() * 5, 16 + rr() * 8), k % 3 ? "#F2FAFC" : "#DCEFF6"));
  for (const g of pl) rp.push(g);
  const cliff = new T.Mesh(merge(rp), rockM); WF.add(cliff); GV.wfCliff = cliff;
  GV.waterTex = canvasTex(64, 256, (x, w, h) => { const bg = x.createLinearGradient(0, 0, w, 0); bg.addColorStop(0, "#7FBCDD"); bg.addColorStop(0.5, "#A8DBF0"); bg.addColorStop(1, "#7FBCDD"); x.fillStyle = bg; x.fillRect(0, 0, w, h); const r = lcg(5);
    for (let i = 0; i < 110; i++) { const k = r(); x.fillStyle = k > 0.55 ? "rgba(255,255,255,0.92)" : k > 0.25 ? "rgba(225,245,255,0.75)" : "rgba(70,140,185,0.6)"; x.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1 + Math.floor(r() * 4), 16 + Math.floor(r() * 70)); }
    for (let i = 0; i < 30; i++) { x.fillStyle = "rgba(255,255,255,0.95)"; x.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2 + r() * 3, 3 + r() * 5); } });
  GV.waterTex.wrapS = GV.waterTex.wrapT = 1000;
  GV.waterTex.repeat.set(1, 2);
  const fallGeo = fallGeoP;
  const fall = new T.Mesh(fallGeo(68, 118, 155, 22), new T.MeshBasicMaterial({ map: GV.waterTex, color: "#FFFFFF", transparent: true, opacity: 0.94 })); fall.position.set(0, 74, 112); WF.add(fall); GV.wfFall = fall;
  GV.waterTex2 = GV.waterTex.clone(); GV.waterTex2.needsUpdate = true; GV.waterTex2.repeat.set(1.6, 1.3);
  const sheet = new T.Mesh(fallGeo(46, 92, 148, 25), new T.MeshBasicMaterial({ map: GV.waterTex2, color: "#FFFFFF", transparent: true, opacity: 0.32, depthWrite: false })); sheet.position.set(4, 76, 116); WF.add(sheet); GV.wfSheet = sheet;
  const lip = new T.Mesh(lumpy(new T.SphereGeometry(1, 8, 6), 0.14, 99), new T.MeshLambertMaterial({ color: "#F4FBFF", emissive: new T.Color("#5A7A8A") })); lip.scale.set(44, 8, 16); lip.position.set(0, 152, 118); WF.add(lip); GV.wfLip = lip;
  const poolTex = canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, "#2E7FA8"); g.addColorStop(0.45, "#4FA8CF"); g.addColorStop(0.8, "#8FD6EE"); g.addColorStop(0.93, "#D8F4FB"); g.addColorStop(1, "#FFFFFF"); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = lcg(41); for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = 10 + r() * 46; x.fillStyle = "rgba(255,255,255," + (0.25 + r() * 0.4) + ")"; x.fillRect(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + r() * 6, 1); } });
  const pool = new T.Mesh(new T.CylinderGeometry(150, 170, 6, 24), [new T.MeshLambertMaterial({ color: "#6FB8D8" }), new T.MeshLambertMaterial({ map: poolTex, color: "#FFFFFF" }), new T.MeshLambertMaterial({ color: "#6FB8D8" })]); pool.position.set(0, -8, 150); WF.add(pool); GV.wfPool = pool;
  GV.ringTex = canvasTex(64, 64, (x) => { x.strokeStyle = "rgba(255,255,255,0.9)"; x.lineWidth = 3; x.beginPath(); x.arc(32, 32, 27, 0, 6.29); x.stroke(); x.strokeStyle = "rgba(255,255,255,0.35)"; x.lineWidth = 2; x.beginPath(); x.arc(32, 32, 21, 0, 6.29); x.stroke(); });
  GV.ringI = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: GV.ringTex, transparent: true, depthWrite: false, opacity: 0.8, blending: T.AdditiveBlending }), 3); GV.ringI.frustumCulled = false; for (let k = 0; k < 3; k++) GV.ringI.setColorAt(k, new T.Color(1, 1, 1)); WF.add(GV.ringI);
  GV.mistTex = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  // perf: mist puffs, sun shafts and the distant flock are single instanced draws (proxies hold the per-item transform)
  GV.mistI = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: GV.mistTex, transparent: true, depthWrite: false, opacity: 0.7 }), 9); GV.mistI.frustumCulled = false; WF.add(GV.mistI);
  GV.mist = []; for (let i = 0; i < 9; i++) { const m = new T.Object3D(); m.position.set((i - 4) * 32, 10, 170); m.userData.ph = i / 9 + (i * 0.37 % 0.2); GV.mist.push(m); }
  // reeds + cattails and lily pads around the waterfall pool, ducks on it
  const rd = []; const rq = lcg(91); for (let i = 0; i < 26; i++) { const a = rq() * 6.28, r = 150 + rq() * 30, h = 26 + rq() * 26; rd.push(part(new T.CylinderGeometry(0.8, 1.4, h, 3), trs(Math.cos(a) * r, h / 2, 150 + Math.sin(a) * r * 0.45, (rq() - 0.5) * 0.2, 0, (rq() - 0.5) * 0.25), "#5E9A3E"));
    if (i % 3 === 0) rd.push(part(new T.CylinderGeometry(2.2, 2.2, 8, 5), trs(Math.cos(a) * r, h + 2, 150 + Math.sin(a) * r * 0.45), "#6B4423")); }
  for (let i = 0; i < 7; i++) { const a = rq() * 6.28, r = 40 + rq() * 90; rd.push(part(new T.CylinderGeometry(9, 9, 1, 8), trs(Math.cos(a) * r, -3.5, 150 + Math.sin(a) * r * 0.5), "#5FA456")); if (i % 2) rd.push(part(new T.IcosahedronGeometry(1, 0), trs(Math.cos(a) * r + 3, -1.5, 150 + Math.sin(a) * r * 0.5, 0, 0, 0, 3), "#F6C1E0")); }
  GV.wfReeds = new T.Mesh(merge(rd), flatVC.clone()); // private fade material: must not dim shared bushes, ducks, deer or rabbits
  WF.add(GV.wfReeds);
  const duckG = merge([part(new T.IcosahedronGeometry(1, 1), trs(0, 0, 0, 0, 0, 0, 9, 5, 6), "#F4F1E6"), part(new T.IcosahedronGeometry(1, 1), trs(7, 6, 0, 0, 0, 0, 3.6), "#3C8A55"),
    part(new T.ConeGeometry(1.4, 4, 4), trs(11.5, 5.6, 0, 0, 0, -Math.PI / 2), "#F2A33A"), part(new T.ConeGeometry(3, 5, 4), trs(-9, 3, 0, 0, 0, Math.PI / 2.4), "#E6E1D2")]);
  GV.ducks = new T.InstancedMesh(duckG, flatVC, 3); GV.ducks.frustumCulled = false; WF.add(GV.ducks); GV.duckItems = [0, 1, 2].map(i => ({ ph: i * 2.1, r: 50 + i * 30 }));
  /* ---- FAUNA (ambient only, background scene: never in the gameplay plane, never collides, small and low-contrast) ---- */
  // deer grazing at the meadow/forest edge (head dips and rises), rabbits hopping, butterflies over the flowers
  const deerG = merge([part(new T.IcosahedronGeometry(1, 1), trs(0, 13, 0, 0, 0, 0, 11, 6, 5), "#B9773F"), part(new T.IcosahedronGeometry(1, 0), trs(0, 10.5, 0, 0, 0, 0, 9, 3.4, 4.2), "#F1E4CC"),
    ...[[-7, 2.4], [-6, -2.4], [7, 2.4], [6.5, -2.4]].map(([x, z]) => part(new T.CylinderGeometry(0.9, 0.7, 12, 4), trs(x, 6, z), "#8E5A2E")), part(new T.ConeGeometry(2, 4, 4), trs(-11, 15, 0, 0, 0, 1.2), "#F1E4CC")]);
  const headG = merge([part(new T.CylinderGeometry(1.6, 2.4, 9, 5), trs(0, 4.5, 0), "#B9773F"), part(new T.IcosahedronGeometry(1, 0), trs(1.6, 9.6, 0, 0, 0, 0, 3.6, 2.6, 2.4), "#B9773F"),
    part(new T.IcosahedronGeometry(1, 0), trs(4.6, 9.2, 0, 0, 0, 0, 1.1), "#2B2118"), part(new T.ConeGeometry(1.1, 3.4, 3), trs(0, 12.6, 1.4, 0.3, 0, 0), "#8E5A2E"), part(new T.ConeGeometry(1.1, 3.4, 3), trs(0, 12.6, -1.4, -0.3, 0, 0), "#8E5A2E")]);
  GV.deerBody = new T.InstancedMesh(deerG, flatVC, 3); GV.deerHead = new T.InstancedMesh(headG, flatVC, 3); GV.deerBody.frustumCulled = GV.deerHead.frustumCulled = false; G.add(GV.deerBody); G.add(GV.deerHead);
  GV.deer = []; for (let i = 0; i < 3; i++) GV.deer.push({ bx: 300 + i * 46 + rnd() * 30, d: 470 + rnd() * 60, ph: rnd() * 6, flip: i === 1 ? -1 : 1, s: 0.85 + rnd() * 0.2 });
  const rabG = merge([part(new T.IcosahedronGeometry(1, 1), trs(0, 3.4, 0, 0, 0, 0, 4.2, 3.3, 3), "#C9B9A2"), part(new T.IcosahedronGeometry(1, 0), trs(3.8, 5.4, 0, 0, 0, 0, 2.3), "#C9B9A2"),
    part(new T.ConeGeometry(0.8, 4.5, 4), trs(3.4, 8.6, 0.8, 0.2, 0, -0.2), "#BBA990"), part(new T.ConeGeometry(0.8, 4.5, 4), trs(3.4, 8.6, -0.8, -0.2, 0, -0.2), "#BBA990"), part(new T.IcosahedronGeometry(1, 0), trs(-4.2, 4, 0, 0, 0, 0, 1.3), "#FFFFFF")]);
  GV.rabbits = new T.InstancedMesh(rabG, flatVC, 4); GV.rabbits.frustumCulled = false; G.add(GV.rabbits); GV.rabItems = [0, 1, 2, 3].map(i => ({ bx: rnd() * 1600, d: 120 + rnd() * 200, ph: rnd() * 6, v: 9 + rnd() * 8 }));
  const bfly = new T.BufferGeometry(); bfly.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, -1, 0.2, 1.4, 1, 0.3, 1.2, 0, 0, 0, 1, 0.3, -1.2, -1, 0.2, -1.4], 3)); bfly.computeVertexNormals();
  GV.bflies = new T.InstancedMesh(bfly, new T.MeshBasicMaterial({ side: T.DoubleSide }), 14); GV.bflies.frustumCulled = false; G.add(GV.bflies);
  const bc = ["#FFD84A", "#FFFFFF", "#FF9F5A", "#8EC5FF", "#F6A6C8"]; GV.bfItems = [];
  for (let i = 0; i < 14; i++) { GV.bfItems.push({ bx: rnd() * 1500, d: 90 + rnd() * 240, y: 8 + rnd() * 30, ph: rnd() * 6, v: 6 + rnd() * 8, f: 9 + rnd() * 5 }); GV.bflies.setColorAt(i, new T.Color(bc[i % bc.length])); }
  GV.bflies.instanceColor.needsUpdate = true;
  // clouds: soft flat-shaded puffs far behind, high in the sky
  GV.cloudItems = []; for (let i = 0; i < 9; i++) GV.cloudItems.push({ d: 3600 + rnd() * 2400, bx: rnd() * 30000, y: 900 + rnd() * 1300, s: 1.6 + rnd() * 1.6, v: 4 + rnd() * 6 });
  GV.clouds = inst(cloudGeo(), new T.MeshLambertMaterial({ color: "#FFFFFF", emissive: new T.Color("#7a8a9a"), vertexColors: true }), GV.cloudItems.length * 5);
  // sun shafts (additive, very faint, behind everything in the play band)
  GV.shaftTex = canvasTex(8, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,250,225,0.9)"); g.addColorStop(1, "rgba(255,250,225,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  GV.shaftI = inst(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: GV.shaftTex, transparent: true, depthWrite: false, opacity: 0.05, blending: T.AdditiveBlending, fog: false }), 3);
  GV.shafts = []; for (let i = 0; i < 3; i++) GV.shafts.push(new T.Object3D());
  // distant birds (V shapes) and pollen motes
  GV.flock = []; const vG = merge([part(new T.BoxGeometry(1, 1, 1), trs(-5, 2, 0, 0, 0, 0.5, 11, 1.6, 1), "#3B4A66"), part(new T.BoxGeometry(1, 1, 1), trs(5, 2, 0, 0, 0, -0.5, 11, 1.6, 1), "#3B4A66")]);
  GV.flockI = inst(vG, vc("basic"), 7);
  for (let i = 0; i < 7; i++) { const m = new T.Object3D(); GV.flock.push({ m, d: 2200 + i * 40, bx: rnd() * 6000, y: 300 + rnd() * 260, ph: rnd() * 6, v: 30 + rnd() * 20 }); }
  const mp = new Float32Array(70 * 3); GV.motes = []; for (let i = 0; i < 70; i++) GV.motes.push({ bx: rnd() * 1600, y: rnd() * 600, d: 140 + rnd() * 400, ph: rnd() * 6 });
  const mg = new T.BufferGeometry(); mg.setAttribute("position", new T.BufferAttribute(mp, 3)); mg.setAttribute("color", new T.BufferAttribute(new Float32Array(70 * 4).fill(1), 4)); // B-12 P2: per-mote alpha
  GV.moteP = new T.Points(mg, new T.PointsMaterial({ color: "#FFF6C8", size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false, vertexColors: true })); GV.moteP.frustumCulled = false; G.add(GV.moteP);
  // perf: double-sided transparent materials would render in two passes (back+front) – one pass is visually identical for these flat cards
  G.traverse(n => { const m = n.material; if (m && m.side === T.DoubleSide) m.forceSinglePass = true; });
  // B-13: near/mid foreground instance groups are screened against the flight opening. Sky/weather layers stay exempt.
  // 6b (Martin t161u, "trees blur out and disappear"): the ridge trees (species crowns + trunks) are static background
  // scenery behind the gameplay plane. Screening them shrank ~80 % of all trees every frame (the approach zones of the
  // gates on screen cover most of the ridge band), so trees visibly shrank away and vanished. They are now exempt, the
  // same as the world kits, which never screened their trees; fauna, ground cover, motes and set-pieces stay guarded.
  const gvGapExempt = new Set([GV.clouds, GV.shaftI, GV.flockI, GV.mistI, GV.ringI, GV.trunk, GV.grass, GV.rocks, GV.patches, GV.contactAO, GV.cshadow, GV.ferns, GV.horizonForest, GV.rockForm, GV.stumps, GV.feathers && GV.feathers.mesh, ...(GV.flowers||[]).map(f => f.m), ...(GV.bushes||[]).map(b => b.m), ...Object.values(GV.spec).map(s => s.mesh), ...Object.values(GV.spec).map(s => s.trunkMesh)].filter(Boolean));
  GV.guardMeshes = []; G.traverse(n => { if (n.isInstancedMesh && n.name !== "gfx3Hills" && !gvGapExempt.has(n)) GV.guardMeshes.push(n); });
  // Fixed waterfall components are not InstancedMesh; guard each component independently so the entire set-piece
  // does not disappear just because one small piece approaches an opening.
  GV.guardStatic = []; // Background landmark: waterfall must remain visible through gate openings.
  GV.guardStaticGains = GV.guardStatic.map(() => 1);
  GV.guardStats = { checked: 0, hits: 0, hardHides: 0, staticChecked: 0, staticHits: 0 };
  GV.built = true;
}
const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler(), _c0 = new T.Color(), _m2 = new T.Matrix4();
const wrapX = (base, camx, span) => base + span * Math.round((camx - base) / span);
/* B-12 P2 (background pop, root cause in checkpoints/B12.md): (1) motes wrapped horizontally with a fixed 1600 span and
   vertically with a modulo band whose ends lie inside the view → they jumped in view; now the horizontal span always exceeds
   the visible width at the mote's depth and the band ends are faded with a per-point alpha window (bandA). (2) The gap guard
   hid fauna/motes/set-pieces in ONE frame when they touched the gap margin; now it fades them out ahead of time in a wider
   approach zone (GG.near) and keeps the old instant hide only as a safety fallback (GG.stats.hard). */
const moteSpan = (visW, d) => Math.max(1600, visW(d) + 400);
const bandA = u => { u = u - Math.floor(u); const e = Math.min(u, 1 - u); return sstep((e - 0.02) / 0.13); }; // 0 at the wrap seam of a 0..1 band
function updateGV(R, S, o) {
  const cam = R.bgCam, camx = cam.position.x, t = o.rm ? 0 : (S.time || 0), v = R.view, DC = 760, gy = S.H - S.groundH;
  const visW = d => v.viewW * (DC + d) / DC;
  placeRidges(GV.ridges, GV.haze, camx, S, R, visW);
  if (GV.hills) { const gp = R.world && R.world.groundPlane; GV.hills(camx, gy, R.quality === "low", gp && gp.material && gp.material.color); } // gfx2
  let i = 0;
  const lo = R.quality === "low"; // low tier: fewer trees/flowers/animals (instancing count), same look
  // Keep clearings around all settlements, windmills, pastures, and bridges across all tree layers
  const CL = window.R3D_ENV && R3D_ENV.clearings ? R3D_ENV.clearings("meadow", camx) : null;
  const cleared = (tr, x) => { if (!CL) return false; for (const c of CL) { if (Math.abs(x - c[0]) >= c[1]) continue; if (Math.abs(tr.d - c[2]) < (c[3] || 320)) return true; if (c[4] && tr.d < c[2] && c[2] - tr.d < c[4]) return true; } return false; };
  if (window.R3D_VEG && R3D_VEG.setTime) R3D_VEG.setTime(t, o.rm ? 0 : windSway());
  let aoN = 0;
  for (const k in GV.spec) { const S2 = GV.spec[k], m = S2.mesh, tm = S2.trunkMesh, def = S2.def; let n = 0;
    for (const tr of S2.list) { if (lo && (tr.c > 0.55)) continue; const L = tr.layer, span = L ? L.userData.P : 3600, x = wrapX(tr.bx, camx, span), s = tr.s;
      const sink = L === GV.far2 ? (46 * s * 0.24) : (L === GV.mid1 ? (32 * s * 0.22) : (L === GV.mid2 ? 14 : (L === GV.near ? 7 : 0)));
      const base = L ? ridgeHeightAt(L, x) - sink : -gy;
      if (cleared(tr, x)) { _q.identity(); _p.set(0, -1e5, 0); _s.setScalar(0.0001); _m.compose(_p, _q, _s); m.setMatrixAt(n, _m); if (tm) tm.setMatrixAt(n, _m); if (GV.contactAO && aoN < GV.trees.length) GV.contactAO.setMatrixAt(aoN++, _m); n++; continue; }
      _e.set(0, tr.ph, tr.lean * 0.72); _q.setFromEuler(_e);
      _p.set(x, base, -tr.d); _s.set(def.crownW * s, def.crownH * s, def.crownW * s); _m.compose(_p, _q, _s);
      m.setMatrixAt(n, _m); m.setColorAt(n, _c0.copy(tr.col).multiply(todTint(S)));
      if (tm) { tm.setMatrixAt(n, _m); tm.setColorAt(n, _c0.copy(tr.tcol || tr.col).multiply(todTint(S))); }
      if (GV.contactAO && aoN < GV.trees.length) { _q.identity(); _p.set(x + 6 * s, base + 5, -tr.d); _s.set(def.crownW * s * 1.95, 1, def.crownW * s * 1.35); _m.compose(_p, _q, _s); GV.contactAO.setMatrixAt(aoN++, _m); }
      n++; }
    m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    if (tm) { tm.count = n; tm.instanceMatrix.needsUpdate = true; tm.instanceColor.needsUpdate = true; } }
  if (GV.contactAO) { GV.contactAO.count = aoN; GV.contactAO.instanceMatrix.needsUpdate = true; }
  if (GV.horizonForest) { let hn = 0; for (let hi = 0; hi < GV.horizonItems.length; hi++) { if (lo && hi % 2) continue; const it = GV.horizonItems[hi], x = wrapX(it.bx, camx, it.L.userData.P), base = ridgeHeightAt(it.L, x) - 18; _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, base, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); GV.horizonForest.setMatrixAt(hn++, _m); } GV.horizonForest.count = hn; GV.horizonForest.instanceMatrix.needsUpdate = true; }
  if (GV.rockForm) { let rn = 0; for (let ri = 0; ri < GV.rockFormItems.length; ri++) { if (lo && ri % 2) continue; const it = GV.rockFormItems[ri], x = wrapX(it.bx, camx, 3600); _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, -gy - 2, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); GV.rockForm.setMatrixAt(rn++, _m); } GV.rockForm.count = rn; GV.rockForm.instanceMatrix.needsUpdate = true; }
  if (GV.stumps) { let sn = 0; for (let si = 0; si < GV.stumpItems.length; si++) { if (lo && si % 2) continue; const it = GV.stumpItems[si], x = wrapX(it.bx, camx, 3600); _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, -gy - 1, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); GV.stumps.setMatrixAt(sn++, _m); } GV.stumps.count = sn; GV.stumps.instanceMatrix.needsUpdate = true; }
  _q.identity(); if (GV.trunk) GV.trunk.count = 0;
  for (const B of GV.bushes) { let n = 0; B.items.forEach((b, k) => { if (lo && k % 2) return; const x = wrapX(b.bx, camx, 3600); _p.set(x, -gy + b.s * 0.3, -b.d); _s.set(b.s * 1.3, b.s, b.s); _m.compose(_p, _q, _s); B.m.setMatrixAt(n++, _m); }); B.m.count = n; B.m.instanceMatrix.needsUpdate = true; }
  if (GV.cshadow) { let n = 0; const sh = GV.cshadow; _q.identity(); // gfx2 contact shadows (bushes + near trees)
    for (const B of GV.bushes) B.items.forEach((b, k) => { if ((lo && k % 2) || n >= 96) return; _p.set(wrapX(b.bx, camx, 3600) + b.s * 0.25, -gy + 0.35, -b.d + 0.5); _s.set(b.s * 3.0, 1, b.s * 2.2); _m.compose(_p, _q, _s); sh.setMatrixAt(n++, _m); });
    for (const k in GV.spec) { const def = GV.spec[k].def; for (const tr of GV.spec[k].list) { if (tr.layer !== GV.near || (lo && tr.c > 0.6) || n >= 96) continue; const x = wrapX(tr.bx, camx, tr.layer.userData.P);
      _p.set(x + def.crownW * tr.s * 0.15, ridgeHeightAt(tr.layer, x) - 5, -tr.d + 1); _s.set(def.crownW * tr.s * 1.5, 1, def.crownW * tr.s * 0.9); _m.compose(_p, _q, _s); sh.setMatrixAt(n++, _m); } }
    sh.count = n; sh.instanceMatrix.needsUpdate = true; }
  { const gp = R.world && R.world.groundPlane; if (gp && gp.material && gp.material.color) GV.patches.material.color.copy(gp.material.color); }
  GV.patchItems.forEach((p2, k) => { const x = wrapX(p2.bx, camx, 3600); _p.set(x, -gy + 0.15, -p2.d); _s.set(p2.w, 0.18, p2.l); _m.compose(_p, _q, _s); GV.patches.setMatrixAt(k, _m); }); GV.patches.instanceMatrix.needsUpdate = true;
  if (GV.rocks) { let rn = 0; GV.rockItems.forEach((rk, k) => { if (lo && k % 2) return; const x = wrapX(rk.bx, camx, 3600); _e.set(0, rk.r, 0); _q.setFromEuler(_e); _p.set(x, -gy + 1.2, -rk.d); _s.set(rk.s, rk.s * 0.7, rk.s * 0.85); _m.compose(_p, _q, _s); GV.rocks.setMatrixAt(rn++, _m); }); GV.rocks.count = rn; GV.rocks.instanceMatrix.needsUpdate = true; _q.identity(); }
  GV.fernItems.forEach((f, k) => { const x = wrapX(f.bx, camx, 3600); _e.set(0, f.r, 0); _q.setFromEuler(_e); _p.set(x, ridgeHeightAt(GV.near, x) - 6, -f.d); _s.setScalar(f.s); _m.compose(_p, _q, _s); GV.ferns.setMatrixAt(k, _m); });
  GV.ferns.visible = !lo; GV.flowers[1].m.visible = !lo; GV.bushes[2].m.visible = !lo; GV.ducks.visible = !lo; // low tier drops whole draws
  GV.ferns.count = GV.fernItems.length; GV.ferns.instanceMatrix.needsUpdate = true; _q.identity();
  for (const F of GV.flowers) { let n = 0; F.items.forEach((f, k) => { if (lo && k % 2) return; const x = wrapX(f.bx, camx, 3200); _e.set(0, f.ph, Math.sin(t * 1.6 + f.ph) * 0.12); _q.setFromEuler(_e); _p.set(x, -gy, -f.d); _s.setScalar(f.s); _m.compose(_p, _q, _s); F.m.setMatrixAt(n++, _m); });
    F.m.count = n; F.m.instanceMatrix.needsUpdate = true; }
  _q.identity();
  // fauna
  GV.duckItems.forEach((dk, k) => { const a = dk.ph + t * 0.12; _e.set(0, -a - Math.PI / 2, Math.sin(t * 1.4 + k) * 0.04); _q.setFromEuler(_e); _p.set(Math.cos(a) * dk.r, -2 + Math.sin(t * 1.7 + k) * 0.6, 150 + Math.sin(a) * dk.r * 0.45); _s.setScalar(1); _m.compose(_p, _q, _s); GV.ducks.setMatrixAt(k, _m); });
  GV.ducks.instanceMatrix.needsUpdate = true; _q.identity();
  GV.deer.forEach((d, k) => { const x = wrapX(d.bx, camx, 2600), cyc = (t * 0.25 + d.ph) % 1;
    const hz = cyc < 0.55 ? -1.25 + Math.sin(t * 6 + k) * 0.05 : (cyc < 0.62 ? -1.25 + (cyc - 0.55) / 0.07 * 1.25 : 0.05 * Math.sin(t * 2)); // graze, lift, look around
    _q.identity(); _p.set(x, ridgeHeightAt(GV.near, x) - 10, -d.d); _s.set(d.s * d.flip, d.s, d.s); _m.compose(_p, _q, _s); GV.deerBody.setMatrixAt(k, _m);
    _e.set(0, 0, hz); _q.setFromEuler(_e); _p.set(9, 15, 0); _s.set(1, 1, 1); _m2.compose(_p, _q, _s); _m.multiply(_m2); GV.deerHead.setMatrixAt(k, _m); });
  GV.deerBody.count = GV.deerHead.count = lo ? 2 : 3; GV.deerBody.instanceMatrix.needsUpdate = GV.deerHead.instanceMatrix.needsUpdate = true; _q.identity();
  GV.rabItems.forEach((r, k) => { const x = wrapX(r.bx + t * r.v, camx, 1600), hop = Math.abs(Math.sin(t * 3.2 + r.ph)); _p.set(x, -gy + hop * 7, -r.d); _e.set(0, 0, (hop - 0.5) * 0.3); _q.setFromEuler(_e); _s.setScalar(1.1); _m.compose(_p, _q, _s); GV.rabbits.setMatrixAt(k, _m); });
  GV.rabbits.count = lo ? 2 : 4; GV.rabbits.instanceMatrix.needsUpdate = true; _q.identity();
  GV.bfItems.forEach((b, k) => { const x = wrapX(b.bx + Math.sin(t * 0.3 + b.ph) * 60 + t * b.v, camx, 1500), y = -gy + b.y + Math.sin(t * 1.3 + b.ph) * 6;
    const flap = 0.25 + Math.abs(Math.sin(t * b.f + b.ph)); _e.set(0.3, Math.sin(t * 0.5 + b.ph), 0); _q.setFromEuler(_e); _p.set(x, y, -b.d); _s.set(2.6, 2.6, 2.6 * flap); _m.compose(_p, _q, _s); GV.bflies.setMatrixAt(k, _m); });
  GV.bflies.count = lo ? 6 : 14; GV.bflies.instanceMatrix.needsUpdate = true; _q.identity();
  GV.grassItems.forEach((g, k) => { const x = wrapX(g.bx, camx, 3600); _e.set(0, g.r, Math.sin(t * 1.3 + g.bx) * 0.08); _q.setFromEuler(_e); _p.set(x, -gy, -g.d); _s.set(g.s * 1.4, g.s * 1.6, g.s); _m.compose(_p, _q, _s); GV.grass.setMatrixAt(k, _m); });
  GV.grass.instanceMatrix.needsUpdate = true; _q.identity();
  // waterfall
  // PRES 7: placement varies per level (seeded offset along the range + size), kept clear of the mill's landmark spot
  const lvh = (((S.level || 0) * 2654435761) >>> 0) / 4294967296, wfs = 0.86 + 0.24 * ((lvh * 7) % 1);
  const WF = GV.wf; let wbx = WF.userData.bx + (lvh - 0.5) * 900, wx = wrapX(wbx, camx, WF.userData.P);
  if (CL) for (const c of CL) if (Math.abs(wx - c[0]) < 460) { wbx += 920; wx = wrapX(wbx, camx, WF.userData.P); }
  WF.scale.setScalar(wfs); WF.position.set(wx, ridgeHeightAt(GV.mid2, wx) - 40, -WF.userData.d);
  GV.waterTex.offset.y = (t * 0.9) % 1; GV.waterTex2.offset.set((t * 0.05) % 1, (t * 1.45) % 1);
  GV.mist.forEach((m, k) => { const u = o.rm ? 0.5 : (t * 0.22 + m.userData.ph) % 1, s = (60 + 90 * u) * (0.9 + 0.2 * Math.sin(k * 2.1)) * Math.min(1, Math.sin(Math.PI * u) * 2.2 + 0.05); m.position.y = 6 + u * 120; m.scale.set(s * 1.5, s, 1); m.updateMatrix(); GV.mistI.setMatrixAt(k, m.matrix); });
  GV.mistI.material.opacity = 0.5 + 0.12 * Math.sin(t * 0.6); GV.mistI.instanceMatrix.needsUpdate = true;
  for (let k = 0; k < 3; k++) { const u = o.rm ? 0.4 + k * 0.2 : (t * 0.35 + k / 3) % 1, sc = 40 + 170 * u; _q.identity(); _p.set((k - 1) * 22, -4.5, 150 + 10); _s.set(sc * 1.6, 1, sc * 0.8); _m.compose(_p, _q, _s); GV.ringI.setMatrixAt(k, _m); GV.ringI.setColorAt(k, _c0.setScalar(Math.sin(Math.PI * u) * 0.9)); }
  GV.ringI.instanceMatrix.needsUpdate = true; GV.ringI.instanceColor.needsUpdate = true; GV.ringI.material.opacity = 0.55; GV.ringI.visible = !lo;
  GV.wfLip.scale.set(50 + Math.sin(t * 3) * 2.5, 10, 18);
  // clouds
  const puffs = [[0, 0, 70, 30], [-55, -8, 44, 22], [58, -6, 48, 24], [10, 18, 42, 22], [-20, 10, 36, 18]];
  GV.cloudItems.forEach((c, k) => { const x = wrapX(c.bx - t * c.v * 3, camx, visW(c.d) + 1600); for (let j = 0; j < 5; j++) { const p = puffs[j]; _p.set(x + p[0] * c.s, -gy + c.y + p[1] * c.s, -c.d); _s.set(p[2] * c.s, p[3] * c.s, p[2] * 0.5 * c.s); _m.compose(_p, _q, _s); GV.clouds.setMatrixAt(k * 5 + j, _m); } });
  GV.clouds.instanceMatrix.needsUpdate = true;
  // Dipwing 4.0 Block 3B: Warm dapple sunbeams streaming through the upper meadow canopy (skipped on Low, frozen on rm)
  GV.shaftI.visible = !lo;
  if (!lo) {
    const sd = 7000, sx = camx + 0.28 * visW(sd), syv = cam.position.y + v.viewH * 0.42 * (DC + sd) / DC;
    GV.shaftI.material.color.set("#FFF0B8");
    GV.shafts.forEach((m, k) => { m.position.set(sx - 1100 - k * 680, syv - 2350, -sd + 50); m.rotation.z = -0.48 - k * 0.12; m.scale.set(540 + k * 210, 5400, 1); m.updateMatrix(); GV.shaftI.setMatrixAt(k, m.matrix); });
    GV.shaftI.material.opacity = o.rm ? 0.085 : 0.08 + 0.03 * Math.sin(t * 0.35);
    GV.shaftI.instanceMatrix.needsUpdate = true;
  }
  if (GV.cshadow) GV.cshadow.visible = false; // superseded by GV.contactAO
  if (GV.patches) GV.patches.visible = false; // superseded by procedural groundMat
  if (GV.rocks) GV.rocks.visible = false;     // superseded by sculpted GV.rockForm
  if (GV.wfSheet) GV.wfSheet.visible = false; // merged visually into GV.wfFall
  if (GV.ferns) GV.ferns.visible = false;     // superseded by GPU-swaying bushes + grass
  if (GV.ducks) GV.ducks.visible = !lo;
  if (GV.rabbits) GV.rabbits.visible = !lo;
  if (GV.bflies) GV.bflies.visible = !lo;
  if (GV.flockI) GV.flockI.visible = !lo;
  if (GV.mistI) GV.mistI.visible = !lo;
  if (GV.wfLip) GV.wfLip.visible = !lo;
  if (GV.feathers) GV.feathers.update(t, camx, gy, visW, o.rm);
  // flock and motes
  GV.flock.forEach(f => { const x = wrapX(f.bx - t * f.v, camx, visW(f.d) + 800); f.m.position.set(x, cam.position.y + f.y * (DC + f.d) / DC * 0.6, -f.d); f.m.scale.set(1.4, 1 + 0.6 * Math.sin(t * 6 + f.ph), 1); f.m.updateMatrix(); GV.flockI.setMatrixAt(GV.flock.indexOf(f), f.m.matrix); }); GV.flockI.instanceMatrix.needsUpdate = true;
  const mp = GV.moteP.geometry.getAttribute("position");
  const ma = GV.moteP.geometry.getAttribute("color");
  GV.motes.forEach((m, k) => { const x = wrapX(m.bx + Math.sin(t * 0.4 + m.ph) * 20 - t * 6, camx, moteSpan(visW, m.d)), u = (m.y + t * 8) / 600; mp.setXYZ(k, x, -gy + 40 + 600 * (u - Math.floor(u)), -m.d); ma.setW(k, bandA(u)); });
  mp.needsUpdate = true; ma.needsUpdate = true;
  updateGVGapGuard(R, S);
}

/* ============================================================
   3b. WORLD KITS – Tropik, Vinter, Solnedgång, Magi (Martin 2026-11-14: approved plan, order Tropik → Vinter → Solnedgång → Magi).
   Same rules as Green Valley: background scene only (never the gameplay plane), one instanced draw per species / ground-cover
   kind / animal kind, low tier drops whole draws + cuts instance counts, reduced motion freezes all motion (t = 0).
   Species geometry is authored in game px with true vertex colours; per-instance colour = small brightness jitter.
   ============================================================ */
/* stor-polish gfx: soft cumulus puff (was a 20-face flat-shaded icosahedron = faceted low-poly blobs). Smooth sphere,
   flattened base, baked top-lit → cool underside gradient. Same instancing (5 puffs per cloud), same draw count. */
let _cloudGeo = null;
function cloudGeo() { if (_cloudGeo) return _cloudGeo; const g = new T.IcosahedronGeometry(1, 2), p = g.getAttribute("position"), col = [];
  for (let i = 0; i < p.count; i++) { let y = p.getY(i); if (y < -0.3) y = -0.3 + (y + 0.3) * 0.25; p.setY(i, y); const k = Math.min(1, Math.max(0, (y + 0.36) / 1.3)); col.push(0.80 + 0.2 * k, 0.83 + 0.17 * k, 0.9 + 0.1 * k); }
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return (_cloudGeo = g); }
const KIT = { built: {}, cur: null };
const vcp = (g, mtx, col) => part(g, mtx, col);
let LODQ = 0; // r3 LOD: 1 while building the far-grove version of a species (fewer radial / trunk segments)
const lodN = n => LODQ ? Math.max(3, Math.round(n / 2)) : n;
let ICO_SEED = 0; const ico = (d) => lumpy(new T.IcosahedronGeometry(1, LODQ ? 1 : Math.max(1, d || 0)), 0.16, (ICO_SEED += 1.7)), cone = (n) => (n || 6) >= 6 && !LODQ ? jaggedCone(Math.max(6, n), (ICO_SEED += 1.3)) : new T.ConeGeometry(1, 1, lodN(n || 6)), cy = (n) => new T.CylinderGeometry(1, 1, 1, lodN(n || 6));
function flatLeaf(len, w, col, mtx) { const P = [0, 0, 0, len * 0.45, w, 0, len, 0, 0, 0, 0, 0, len, 0, 0, len * 0.45, -w * 0.35, 0]; const Q = P.slice();
  for (let i = 0; i < 18; i += 9) { const t = [Q[i + 3], Q[i + 4], Q[i + 5]]; Q[i + 3] = Q[i + 6]; Q[i + 4] = Q[i + 7]; Q[i + 5] = Q[i + 8]; Q[i + 6] = t[0]; Q[i + 7] = t[1]; Q[i + 8] = t[2]; }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(P.concat(Q), 3)); g.computeVertexNormals(); return part(g, mtx, col); } // LOD leaf: 2 tris per face, both faces
const leaf = (len, w, col, mtx) => LODQ ? flatLeaf(len, w, col, mtx) : slabPart([[0, 0], [len * 0.45, w], [len, 0]], [[0, 0], [len * 0.45, -w * 0.35], [len, 0]], 0.6, mtx, col);
function curveTrunk(h, r0, r1, bend, segs, col) { const o = []; if (LODQ) segs = Math.max(2, Math.ceil(segs / 2)); for (let i = 0; i < segs; i++) { const a = i / segs, b = (i + 1) / segs, x0 = bend * a * a, x1 = bend * b * b, y0 = h * a, y1 = h * b, L = Math.hypot(x1 - x0, y1 - y0), ang = Math.atan2(x1 - x0, y1 - y0);
  o.push(vcp(new T.CylinderGeometry(r0 + (r1 - r0) * b, r0 + (r1 - r0) * a, L * 1.04, lodN(6)), trs((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, -ang), col)); } return o; }
const SPECIES = {
  /* ---- Tropik (Audit 1.0: 4 distinct tall arched palm archetypes + lobed monstera) ---- */
  palm: () => {
    const h = 76, bend = 16, o = curveTrunk(h, 1.7, 3.2, bend, 8, "#8F6036");
    if (!LODQ) for (let i = 1; i < 7; i++) { const u = i / 7; o.push(vcp(cy(6), trs(bend * u * u, h * u, 0, 0, 0, -Math.atan2(2 * bend * u, h), 3.0 - u * 1.1, 1.15, 3.0 - u * 1.1), "#6B4524")); }
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * 6.28, len = 31 + (i % 3) * 4.5, col = i % 3 === 0 ? "#1B6834" : (i % 2 ? "#2B8A46" : "#40A654");
      o.push(leaf(len * 0.62, 5.2, col, trs(bend, h, 0, 0, -a, 0.26 - (i % 3) * 0.14)));
      const ox = bend + Math.cos(a) * len * 0.56, oz = Math.sin(a) * len * 0.56, oy = h + Math.sin(0.26 - (i % 3) * 0.14) * len * 0.56;
      o.push(leaf(len * 0.56, 3.8, col, trs(ox, oy, oz, 0, -a, -0.52 - (i % 2) * 0.18)));
    }
    for (let i = 0; i < 4; i++) o.push(vcp(ico(0), trs(bend + Math.cos(i * 1.6) * 2.2, h - 2.6, Math.sin(i * 1.6) * 2.2, 0, 0, 0, 2.0), "#5C3C20"));
    return shadeFoliage(merge(o));
  },
  palmLean: () => {
    const h = 68, bend = 27, o = curveTrunk(h, 1.6, 3.0, bend, 7, "#9B6C40");
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.28, len = 28 + (i % 3) * 4, col = i % 2 ? "#267E42" : "#3A9C50";
      o.push(leaf(len, 4.8, col, trs(bend, h, 0, 0, -a, -0.20 - (i % 3) * 0.22)));
    }
    for (let i = 0; i < 3; i++) o.push(vcp(ico(0), trs(bend + Math.cos(i * 2.1) * 1.9, h - 2.2, Math.sin(i * 2.1) * 1.9, 0, 0, 0, 1.8), "#684628"));
    return shadeFoliage(merge(o));
  },
  palmTwin: () => {
    const o = [...curveTrunk(72, 1.6, 2.9, 15, 7, "#8D5E34"), ...curveTrunk(54, 1.35, 2.4, -13, 6, "#9A6A3E")];
    for (const [bx, by, sc] of [[15, 72, 1.06], [-13, 54, 0.86]]) {
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; o.push(leaf((26 + (i % 3) * 3.5) * sc, 4.5 * sc, i % 2 ? "#227A3E" : "#3B9E52", trs(bx, by, 0, 0, -a, -0.16 - (i % 3) * 0.2))); }
    }
    return shadeFoliage(merge(o));
  },
  palmYoung: () => {
    const o = [vcp(cy(6), trs(0, 8, 0, 0, 0, 0, 2.4, 16, 2.4), "#7B5230")];
    for (let i = 0; i < 11; i++) { const a = i / 11 * 6.28; o.push(leaf(21 + (i % 3) * 3, 5.0, i % 3 === 0 ? "#1D7038" : "#34984A", trs(0, 14 + (i % 2) * 2, 0, 0, -a, 0.35 - (i % 3) * 0.25))); }
    return shadeFoliage(merge(o));
  },
  banana: () => { const o = [vcp(cy(6), trs(0, 12, 0, 0, 0, 0, 2.0, 24, 2.0), "#5E8A3A")];
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; o.push(leaf(23, 6.2, i % 2 ? "#3A9642" : "#52B450", trs(0, 21 + (i % 3) * 2, 0, 0, -a, 0.45 + (i % 2) * 0.32))); } return shadeFoliage(merge(o)); },
  monstera: () => { const o = [];
    // Audit 1.0: fanned tropical leaves instead of flat ico blobs
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, tier = i % 3;
      o.push(leaf(13 + tier * 2.5, 4.8, i % 2 ? "#1A8246" : "#2AA056", trs(Math.cos(a) * 2.2, 2 + tier * 3.2, Math.sin(a) * 2.2, 0, -a, 0.38 - tier * 0.14))); }
    return shadeFoliage(merge(o)); },
  treefern: () => { const o = curveTrunk(26, 1.2, 1.6, 2, 3, "#5A4030"); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; o.push(leaf(15, 2.6, i % 2 ? "#2E7A38" : "#429A44", trs(2, 26, 0, 0, -a, -0.15))); } return shadeFoliage(merge(o)); },
  bamboo: () => { const o = []; for (let i = 0; i < 5; i++) { const x = (i - 2) * 2.6, h = 40 + (i * 37 % 13); o.push(vcp(cy(5), trs(x, h / 2, (i % 2) * 2, 0, 0, (i - 2) * 0.03, 0.9, h, 0.9), i % 2 ? "#8CBF4A" : "#A2CC58"));
    for (let j = 0; j < 3; j++) o.push(leaf(8, 1.4, j % 2 ? "#4E8A34" : "#5FAE3E", trs(x, h * (0.55 + j * 0.15), 0, 0, i + j * 2, 0.5))); } return shadeFoliage(merge(o)); },
  /* ---- Vinter (V3 Sculpted: sweeping snow-laden spruce boughs, compact blue-spruce sapling, curved dark winter alder) ---- */
  snowspruce: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedConiferTierGeo) {
      const bW = { color: "#442E20", darkColor: "#2C1D14", lightColor: "#5C402D" };
      const o = [
        V.createSculptedTubeGeo([[0, -3, 0], [0.4, 8, 0], [0.8, 24, -0.3], [0.2, 46, 0]], [3.2, 2.5, 1.7, 0.7], LODQ ? 5 : 7, Object.assign({ rootFlare: 0.40, seed: 3.1 }, bW)),
        ...V.createButtressRoots(Object.assign({ count: 4, rBase: 3.2, spread: 6.4, height: 4.5, seed: 1.4 }, bW))
      ];
      const tiers = [
        [0.4, 9, 17.5, 14, 7, 1.1], [-0.5, 18.5, 15.0, 13.5, 6, 3.6], [0.6, 28, 12.2, 13, 6, 6.2],
        [-0.3, 37, 9.0, 12, 5, 8.9], [0.2, 45, 5.6, 11.5, 5, 11.4]
      ];
      for (let i = 0; i < tiers.length; i++) {
        const [cx, cy, rx, ry, bg, sd] = tiers[i];
        o.push(V.createSculptedConiferTierGeo({ cx, cy, cz: 0, rx, ry, boughs: bg, droop: 0.22, seed: sd, uSteps: LODQ ? 3 : 5, vSteps: LODQ ? 12 : 16, underCol: "#12382C", midCol: "#1C503E", tipCol: "#D6ECF7" }));
      }
      return shadeFoliage(merge(o), 0.14, 0.16, 0.14);
    }
    const o = [vcp(cy(5), trs(0, 7, 0, 0, 0, 0.03, 2.2, 14, 2.2), "#4C3322")];
    for (let i = 0; i < 5; i++) { const r = 17 - i * 2.8, y = 10 + i * 9.6; o.push(vcp(jaggedCone(5, 31 + i), trs(0, y + 5, 0, 0, i, 0, r, 13.5, r), "#1E5240")); }
    return shadeFoliage(merge(o), 0.18, 0.22, 0.2);
  },
  frostpine: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedConiferTierGeo) {
      const bW = { color: "#483224", darkColor: "#302016", lightColor: "#624633" };
      const o = [
        V.createSculptedTubeGeo([[0, -2, 0], [0.2, 6, 0], [0.4, 16, 0], [0.0, 26, 0]], [2.0, 1.5, 1.0, 0.45], 5, Object.assign({ rootFlare: 0.34, seed: 5.1 }, bW)),
        V.createSculptedConiferTierGeo({ cx: 0, cy: 6.5, cz: 0, rx: 11.2, ry: 12.5, boughs: 6, droop: 0.20, seed: 2.4, uSteps: 4, vSteps: LODQ ? 10 : 14, underCol: "#1E4C46", midCol: "#2E6A60", tipCol: "#E0F2FC" }),
        V.createSculptedConiferTierGeo({ cx: 0.2, cy: 15.5, cz: 0, rx: 8.2, ry: 11.2, boughs: 5, droop: 0.18, seed: 5.8, uSteps: 4, vSteps: LODQ ? 10 : 14, underCol: "#245850", midCol: "#397A6E", tipCol: "#EDF7FF" }),
        V.createSculptedConiferTierGeo({ cx: 0, cy: 23.0, cz: 0, rx: 4.8, ry: 9.2, boughs: 5, droop: 0.12, seed: 9.1, uSteps: 3, vSteps: 10, underCol: "#2B645A", midCol: "#43897C", tipCol: "#F4FAFF" })
      ];
      return shadeFoliage(merge(o), 0.14, 0.16, 0.14);
    }
    return shadeFoliage(merge([vcp(cy(4), trs(0, 4.5, 0, 0, 0, 0, 1.3, 9, 1.3), "#523828"), vcp(jaggedCone(5, 51), trs(0, 13, 0, 0, 0.3, 0, 10.5, 14, 10.2), "#2F665D")]), 0.2, 0.22, 0.2);
  },
  barebirch: () => {
    // V3: Graceful curved dark-barked frosted winter woodland tree (zero straight white bone poles!)
    const V = window.R3D_VEG;
    if (V && V.createSculptedTubeGeo) {
      const bW = { color: "#4D3B32", darkColor: "#332620", lightColor: "#6B5549" };
      const o = [
        V.createSculptedTubeGeo([[0, -2, 0], [0.6, 8, 0.2], [1.6, 18, -0.2], [0.8, 28, 0.1], [-0.4, 34, 0]], [2.2, 1.7, 1.3, 0.9, 0.45], 6, Object.assign({ rootFlare: 0.38, seed: 7.4 }, bW)),
        ...V.createButtressRoots(Object.assign({ count: 4, rBase: 2.2, spread: 4.6, height: 3.5, seed: 2.1 }, bW)),
        V.createCurvedBranch([1.2, 15, 0], [-4.5, 21, 1.5], [-8.8, 26, 2.2], 0.95, 0.32, 3, 4, bW),
        V.createCurvedBranch([1.4, 19, -0.2], [6.2, 24, -1.2], [10.4, 29, -1.8], 0.90, 0.30, 3, 4, bW),
        V.createCurvedBranch([0.8, 25, 0], [-2.5, 30, -2.5], [-5.2, 34, -3.5], 0.72, 0.26, 3, 4, bW)
      ];
      return merge(o);
    }
    return merge([vcp(cy(5), trs(0, 17, 0, 0, 0, 0.04, 1.3, 34, 1.3), "#4D3B32")]);
  },
  deadtree: () => { const o = curveTrunk(28, 1.4, 2.6, -3, 3, "#5A473D"); o.push(vcp(cy(3), trs(-6, 22, 0, 0, 0, 0.9, 0.6, 14, 0.6), "#5A473D"), vcp(cy(3), trs(4, 25, 0, 0, 0, -0.7, 0.5, 11, 0.5), "#5A473D"));
    for (let i = 0; i < 5; i++) o.push(vcp(cone(4), trs(-9 + i * 2.2, 25.5 - (i % 2), 0, Math.PI, 0, 0, 0.5, 3.2 + (i % 3), 0.5), "#BFE8FF")); return merge(o); },
  /* ---- Solnedgång (V3 Sculpted: curved trunks, buttress roots & sweeping golden-rimmed canopies) ---- */
  acacia: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedCanopyGeo) {
      const bS = { color: "#36222E", darkColor: "#22141E", lightColor: "#4F3340" };
      const o = [
        V.createSculptedTubeGeo([[0, -3, 0], [1.4, 11, 0.2], [4.2, 23, -0.2], [6.2, 34, 0]], [3.1, 2.4, 1.85, 1.2], 6, Object.assign({ rootFlare: 0.42, seed: 2.3 }, bS)),
        ...V.createButtressRoots(Object.assign({ count: 4, rBase: 3.1, spread: 6.2, height: 4.5, seed: 1.1 }, bS)),
        V.createCurvedBranch([4.5, 24, 0], [-2.5, 30, 1.5], [-9.5, 35, 2.5], 1.25, 0.55, 3, 4, bS),
        V.createCurvedBranch([5.2, 26, -0.2], [11.5, 32, -1.0], [17.5, 36.5, -1.5], 1.25, 0.55, 3, 4, bS),
        V.createSculptedCanopyGeo({ cx: 6, cy: 38.5, cz: 0, rx: 24, ry: 6.5, rz: 13, leanX: 2.5, profile: "shelf", lobes: 5, lobeAmp: 0.14, seed: 4.2, uSteps: 6, vSteps: LODQ ? 10 : 14, underCol: "#2B1B36", midCol: "#4A304E", sunCol: "#B46C5E" }),
        V.createSculptedCanopyGeo({ cx: -8, cy: 35.5, cz: 2, rx: 12.5, ry: 4.8, rz: 9.5, leanX: -1.5, profile: "shelf", lobes: 4, lobeAmp: 0.14, seed: 7.8, uSteps: 5, vSteps: 10, underCol: "#281933", midCol: "#422B4A", sunCol: "#9C5B58" })
      ];
      return shadeFoliage(merge(o), 0.18, 0.20, 0.16);
    }
    return shadeFoliage(merge(curveTrunk(34, 1.4, 2.4, 6, 4, "#2A1B32")), 0.35, 0.28, 0.2);
  },
  cypress: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedCanopyGeo) {
      const bS = { color: "#28192A", darkColor: "#1A101C", lightColor: "#3D283E" };
      const o = [
        V.createSculptedTubeGeo([[0, -2, 0], [0.2, 6, 0], [0.4, 14, 0]], [1.8, 1.35, 0.9], 5, Object.assign({ rootFlare: 0.35, seed: 4.1 }, bS)),
        V.createSculptedCanopyGeo({ cx: 0, cy: 34, cz: 0, rx: 7.8, ry: 27, rz: 7.4, leanX: 1.2, profile: "teardrop", lobes: 5, lobeAmp: 0.11, seed: 6.3, uSteps: 7, vSteps: LODQ ? 10 : 12, underCol: "#231630", midCol: "#3A2648", sunCol: "#8C545E" })
      ];
      return shadeFoliage(merge(o), 0.18, 0.20, 0.16);
    }
    return shadeFoliage(merge([vcp(cy(5), trs(0, 4, 0, 0, 0, 0, 1.3, 8, 1.3), "#22162A")]), 0.35, 0.26, 0.2);
  },
  windpine: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedCanopyGeo) {
      const bS = { color: "#32202E", darkColor: "#20131E", lightColor: "#4C3242" };
      const o = [
        V.createSculptedTubeGeo([[0, -3, 0], [2.2, 14, 0], [6.8, 30, 0.2], [12.0, 45, 0]], [3.2, 2.5, 1.9, 1.2], 6, Object.assign({ rootFlare: 0.44, seed: 8.2 }, bS)),
        ...V.createButtressRoots(Object.assign({ count: 4, rBase: 3.2, spread: 6.4, height: 4.8, seed: 3.3 }, bS)),
        V.createCurvedBranch([6.5, 29, 0], [2.0, 32, -1.2], [-2.5, 35, -2.0], 1.15, 0.48, 3, 4, bS),
        V.createCurvedBranch([10.5, 40, 0.2], [16.5, 43, 1.2], [22.0, 46, 2.0], 1.10, 0.46, 3, 4, bS),
        V.createSculptedCanopyGeo({ cx: 12.5, cy: 48, cz: 0, rx: 19, ry: 7.2, rz: 12.5, leanX: 3.5, profile: "shelf", lobes: 5, lobeAmp: 0.15, seed: 10.4, uSteps: 6, vSteps: LODQ ? 10 : 14, underCol: "#291A35", midCol: "#4A2F4D", sunCol: "#B86E60" }),
        V.createSculptedCanopyGeo({ cx: -1.5, cy: 36, cz: -2, rx: 11.5, ry: 4.8, rz: 9.0, leanX: 2.0, profile: "shelf", lobes: 4, lobeAmp: 0.14, seed: 13.1, uSteps: 5, vSteps: 10, underCol: "#241730", midCol: "#3E2845", sunCol: "#9A5B5A" })
      ];
      return shadeFoliage(merge(o), 0.18, 0.20, 0.16);
    }
    return shadeFoliage(merge(curveTrunk(46, 1.5, 2.7, 11, 5, "#281A30")), 0.35, 0.26, 0.2);
  },
  olive: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedCanopyGeo) {
      const bS = { color: "#423032", darkColor: "#2C1E22", lightColor: "#5A4446" };
      const o = [
        V.createSculptedTubeGeo([[0, -2, 0], [0.8, 5, 0.2], [2.0, 12, -0.1]], [2.7, 2.0, 1.35], 6, Object.assign({ rootFlare: 0.42, seed: 11.2 }, bS)),
        ...V.createButtressRoots(Object.assign({ count: 4, rBase: 2.7, spread: 5.0, height: 3.4, seed: 4.5 }, bS)),
        V.createSculptedCanopyGeo({ cx: 1.5, cy: 17.5, cz: 0, rx: 12.2, ry: 7.6, rz: 10.2, leanX: 1.2, profile: "umbrella", lobes: 5, lobeAmp: 0.16, seed: 15.1, uSteps: 6, vSteps: LODQ ? 10 : 12, underCol: "#3B3448", midCol: "#554B60", sunCol: "#8C6F72" })
      ];
      return shadeFoliage(merge(o), 0.16, 0.18, 0.16);
    }
    return shadeFoliage(merge(curveTrunk(12, 1.4, 2.4, 2, 2, "#3A2A30")), 0.3, 0.26, 0.22);
  },
  sheaf: () => { const o = []; for (let i = 0; i < 7; i++) o.push(vcp(cy(3), trs((i - 3) * 0.8, 9, 0, 0, 0, (i - 3) * 0.08, 0.35, 18, 0.35), "#C9964A")); o.push(vcp(cy(6), trs(0, 7, 0, 0, 0, 0, 2.4, 1.4, 2.4), "#8A6234")); return merge(o); },
  /* ---- Solnedgång: hamn-/industristad (PRES t277u) — rigid props (no wind sway) ---- */
  lamppost: () => merge([vcp(cy(5), trs(0, 11, 0, 0, 0, 0, 0.5, 22, 0.5), "#2A2030"), vcp(cy(4), trs(2.3, 21.6, 0, 0, 0, Math.PI / 2, 0.32, 4.8, 0.32), "#2A2030"),
    vcp(new T.BoxGeometry(2.8, 1.1, 1.9), trs(4.6, 21.1, 0), "#2A2030"), vcp(new T.BoxGeometry(2.2, 0.8, 1.5), trs(4.6, 20.3, 0), "#FFE08A"), vcp(new T.BoxGeometry(2.4, 1.2, 2.4), trs(0, 0.6, 0), "#2A2030")]),
  warehouse: () => { const o = [vcp(new T.BoxGeometry(40, 16, 24), trs(0, 8, 0), "#6A4A5A"), vcp(new T.BoxGeometry(40.4, 1.4, 24.4), trs(0, 16.4, 0), "#3A2836")];
    for (let i = 0; i < 4; i++) o.push(vcp(new T.CylinderGeometry(1, 1, 1, 3), trs(-15 + i * 10, 17 + 2.6, 0, -Math.PI / 2, 0, 0, 5.8, 24.2, 5.2), i % 2 ? "#33232F" : "#2E1E2C"));
    for (let i = 0; i < 5; i++) o.push(vcp(new T.BoxGeometry(4.2, 3.2, 0.5), trs(-14 + i * 7, 10.5, 12.2), i === 2 ? "#FFC870" : "#FFE6A0"));
    o.push(vcp(new T.BoxGeometry(9, 9, 0.5), trs(13, 4.5, 12.2), "#2A1E2A")); return merge(o); },
  smokestack: () => merge([vcp(new T.BoxGeometry(14, 8, 14), trs(0, 4, 0), "#3E2C3A"), vcp(cy(8), trs(0, 40, 0, 0, 0, 0, 3.6, 72, 3.6), "#6A3A34"),
    vcp(cy(8), trs(0, 58, 0, 0, 0, 0, 3.75, 3.4, 3.75), "#D8CFC4"), vcp(cy(8), trs(0, 70, 0, 0, 0, 0, 3.75, 3.4, 3.75), "#D8CFC4"), vcp(cy(8), trs(0, 76.4, 0, 0, 0, 0, 4.1, 1.4, 4.1), "#2A1E2A")]),
  /* ---- Magi (Dipwing 4.0: calm twilight bioluminescent palette + Form 2 spiral/dome mushroom) ---- */
  magictree: () => {
    const V = window.R3D_VEG;
    if (V && V.createSculptedCanopyGeo) {
      const bM = { color: "#2E1F58", darkColor: "#1D123B", lightColor: "#46317A" };
      const o = [
        V.createSculptedTubeGeo([[0, -4, 0], [2.4, 18, 0.6], [7.2, 38, -0.4], [11.5, 58, 0.2]], [4.6, 3.6, 2.6, 1.6], 7, Object.assign({ rootFlare: 0.48, fluteAmp: 0.10, seed: 16.4 }, bM)),
        ...V.createButtressRoots(Object.assign({ count: 5, rBase: 4.6, spread: 9.2, height: 7.0, seed: 2.8 }, bM)),
        V.createCurvedBranch([6.5, 36, 0], [-4.5, 44, 3.2], [-14.0, 49, 5.0], 1.6, 0.65, 4, 5, bM),
        V.createCurvedBranch([9.2, 46, -0.4], [18.5, 52, -3.0], [26.0, 56, -4.5], 1.5, 0.60, 4, 5, bM),
        V.createSculptedCanopyGeo({ cx: 11.5, cy: 64, cz: 0, rx: 18.5, ry: 11.5, rz: 15.5, leanX: 2.8, profile: "umbrella", lobes: 5, lobeAmp: 0.16, seed: 18.2, uSteps: 7, vSteps: LODQ ? 10 : 14, underCol: "#3E348C", midCol: "#6A62D6", sunCol: "#9EEBFF" }),
        V.createSculptedCanopyGeo({ cx: -14, cy: 52, cz: 5, rx: 11.5, ry: 6.8, rz: 9.8, leanX: -1.8, profile: "shelf", lobes: 4, lobeAmp: 0.15, seed: 22.5, uSteps: 5, vSteps: 10, underCol: "#343D8A", midCol: "#5A76DC", sunCol: "#82E6FF" }),
        V.createSculptedCanopyGeo({ cx: 25, cy: 58, cz: -4, rx: 11.0, ry: 6.5, rz: 9.5, leanX: 2.2, profile: "shelf", lobes: 4, lobeAmp: 0.15, seed: 26.1, uSteps: 5, vSteps: 10, underCol: "#4A348E", midCol: "#826CE2", sunCol: "#B4F0FF" })
      ];
      return shadeFoliage(merge(o), 0.16, 0.18, 0.14);
    }
    return shadeFoliage(merge(curveTrunk(62, 1.9, 3.8, 12, 6, "#271A4E")), 0.35, 0.2, 0.15);
  },
  crystaltree: () => { const o = [vcp(cy(5), trs(0, 8, 0, 0, 0, 0, 1.8, 16, 1.8), "#322762")];
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, r = 3.2 + (i % 3) * 2.4; o.push(vcp(cone(4), trs(Math.cos(a) * r, 22 + (i % 4) * 5, Math.sin(a) * r, Math.sin(a) * 0.42, 0, Math.cos(a) * 0.42, 2.3 + (i % 2) * 0.8, 18 + (i % 3) * 6, 2.3 + (i % 2) * 0.8), i % 3 === 0 ? "#86EAFF" : (i % 2 ? "#6CD8F8" : "#9A7CE8"))); }
    o.push(vcp(cone(5), trs(0, 40, 0, 0, 0, 0, 3.2, 24, 3.2), "#D6F4FF")); return shadeFoliage(merge(o), 0.35, 0.2, 0.15); },
  mushroom: () => { // Dipwing 4.0 Form 2: Medium spiral/dome twilight mushroom (replaces loud hot-pink lollipop)
    const o = curveTrunk(24, 1.2, 2.1, 3.5, 4, "#C8BCE8");
    o.push(vcp(new T.CylinderGeometry(9.2, 2.0, 2.2, 8), trs(3.2, 22.8, 0), "#78ECFF"));
    o.push(vcp(new T.SphereGeometry(1, 9, 5, 0, 6.29, 0, 1.65), trs(3.2, 23.2, 0, 0, 0, -0.08, 10.6, 8.2, 10.6), "#6246C4"));
    for (let i = 0; i < 4; i++) o.push(vcp(ico(0), trs(3.2 + Math.cos(i * 1.57) * 5.8, 28.2, Math.sin(i * 1.57) * 5.8, 0, 0, 0, 1.15), "#9CF4FF"));
    return merge(o);
  },
  spiralvine: () => { const o = []; for (let i = 0; i < 9; i++) { const a = i * 0.9, y = i * 4; o.push(vcp(cy(4), trs(Math.cos(a) * 3, y + 2, Math.sin(a) * 3, 0, -a, 0.5, 1.2, 6, 1.2), "#5A4AB0")); }
    o.push(vcp(ico(0), trs(0, 38, 0, 0, 0, 0, 7, 5, 7), "#8F7BFF")); return shadeFoliage(merge(o), 0.25, 0.2, 0.15); },
  lilystone: () => merge([vcp(new T.CylinderGeometry(6, 3, 3, 7), trs(0, 22, 0), "#4B3C95"), vcp(new T.CylinderGeometry(6.2, 6.2, 0.6, 7), trs(0, 23.8, 0), "#6FE8C8"), vcp(cone(5), trs(0, 18.5, 0, Math.PI, 0, 0, 3, 5, 3), "#3A2F7A")])
};
/* ground cover / small props (vertex coloured, instanced, on the meadow floor) */
const GROUND = {
  hibiscus: () => merge([vcp(ico(0), trs(0, 3, 0, 0, 0, 0, 5, 4, 4), "#2F9E5A"), ...[0, 1, 2, 3, 4].map(i => vcp(cone(5), trs(Math.cos(i * 1.3) * 3.6, 5 + (i % 2), Math.sin(i * 1.3) * 3, 0, 0, Math.PI / 2, 1.2, 1.4, 1.2), i % 2 ? "#FF4F7A" : "#FF7A3C"))]),
  paradise: () => { const o = []; for (let i = 0; i < 3; i++) { const x = (i - 1) * 2.4; o.push(vcp(cy(3), trs(x, 4, 0, 0, 0, 0, 0.3, 8, 0.3), "#3F8A3A"), vcp(cone(4), trs(x + 1.2, 8.3, 0, 0, 0, -1.3, 0.9, 3.4, 0.9), "#FF8A1C"), vcp(cone(4), trs(x + 1.6, 9, 0, 0, 0, -0.8, 0.5, 2, 0.5), "#3E6BFF")); } return merge(o); },
  beachgrass: () => merge([0, 1, 2, 3, 4].map(i => vcp(cone(3), trs((i - 2) * 0.9, 3, 0, 0, i, (i - 2) * 0.22, 0.5, 6.5, 0.5), i % 2 ? "#A8B46A" : "#8A9A54"))),
  shells: () => merge([vcp(ico(0), trs(0, 0.4, 0, 0, 0, 0, 1.4, 0.6, 1.1), "#FFE3D2"), vcp(ico(0), trs(3, 0.3, 1.5, 0, 1, 0, 1, 0.5, 0.8), "#F5C1D0"), vcp(ico(0), trs(-2.6, 0.4, -1, 0, 2, 0, 1.2, 0.7, 1), "#E7DCC8")]),
  drift: () => merge([vcp(ico(1), trs(0, 1.2, 0, 0, 0, 0, 12.5, 4.4, 7.2), "#F6FBFF"), vcp(ico(0), trs(7.5, 1.0, 1.6, 0, 0.6, 0, 7.5, 3.4, 5.2), "#DCECF8"), vcp(ico(0), trs(-6.8, 0.8, -1.2, 0, 1.2, 0, 6.8, 3.0, 4.8), "#E8F4FC")]),
  frozenreed: () => merge([0, 1, 2, 3].map(i => vcp(cy(3), trs((i - 1.5) * 1.1, 4.5, (i % 2) * 0.6, 0, 0, (i - 1.5) * 0.1, 0.25, 9, 0.25), i % 2 ? "#C9D6CC" : "#AFC2BC"))),
  holly: () => merge([vcp(ico(0), trs(0, 3, 0, 0, 0, 0, 4.5, 3.6, 4), "#1F5E3C"), ...[0, 1, 2, 3, 4, 5].map(i => vcp(ico(0), trs(Math.cos(i) * 3.4, 4 + (i % 2), Math.sin(i) * 3, 0, 0, 0, 0.8), "#E0283F")), vcp(cone(7), trs(0, 5.8, 0, 0, 0, 0, 3.6, 1.6, 3.4), "#F4F9FF")]),
  icecrystal: () => merge([vcp(cone(4), trs(0, 2.2, 0, 0, 0, 0.2, 1, 4.4, 1), "#BFEFFF"), vcp(cone(4), trs(1.6, 1.4, 0.4, 0, 0, -0.5, 0.7, 2.8, 0.7), "#E3F8FF")]),
  lavender: () => merge([0, 1, 2, 3, 4, 5].map(i => vcp(cy(3), trs((i - 2.5) * 1.6, 3, 0, 0, 0, (i - 2.5) * 0.05, 0.5, 6, 0.5), i % 2 ? "#8E6BD8" : "#A383E6")).concat([vcp(ico(0), trs(0, 0.8, 0, 0, 0, 0, 5, 1.6, 2), "#3A5E3A")])),
  wheat: () => merge([0, 1, 2, 3, 4].map(i => vcp(cy(3), trs((i - 2) * 0.9, 4, 0, 0, 0, (i - 2) * 0.1, 0.3, 8, 0.3), "#D9A848")).concat([0, 1, 2, 3, 4].map(i => vcp(ico(0), trs((i - 2) * 0.9 + (i - 2) * 0.8, 8.4, 0, 0, 0, 0, 0.6, 1.4, 0.6), "#F0C460")))),
  duskpoppy: () => merge([0, 1, 2].map(i => vcp(cy(3), trs((i - 1) * 2, 2.6, 0, 0, 0, 0, 0.25, 5.2, 0.25), "#3A5E3A")).concat([0, 1, 2].map(i => vcp(cone(5), trs((i - 1) * 2, 5.4, 0, Math.PI, 0, 0, 1.3, 0.8, 1.3), "#FF4A3A")))),
  haybale: () => merge([vcp(new T.CylinderGeometry(4, 4, 6, 10), trs(0, 4, 0, Math.PI / 2, 0, 0), "#D9AE58"), vcp(new T.CylinderGeometry(4.05, 4.05, 1, 10), trs(0, 4, 0, Math.PI / 2, 0, 0), "#B88A3C")]),
  crate: () => merge([vcp(new T.BoxGeometry(5, 5, 5), trs(0, 2.5, 0), "#7A5A3E"), vcp(new T.BoxGeometry(5.2, 0.6, 5.2), trs(0, 4.2, 0), "#5E4430"), vcp(new T.BoxGeometry(4, 4, 4), trs(5.2, 2, 1, 0, 0.4, 0), "#6E5038"), vcp(new T.BoxGeometry(3.6, 3.6, 3.6), trs(0.6, 6.8, 0.3, 0, 0.7, 0), "#806040")]),
  bollard: () => merge([vcp(cy(8), trs(0, 1.8, 0, 0, 0, 0, 1.2, 3.6, 1.2), "#2A2630"), vcp(cy(8), trs(0, 3.8, 0, 0, 0, 0, 1.7, 0.8, 1.7), "#2A2630"), vcp(cy(8), trs(0, 2.6, 0, 0, 0, 0, 1.25, 0.5, 1.25), "#C8A040")]),
  barrel: () => merge([vcp(cy(8), trs(0, 2.6, 0, 0, 0, 0, 1.8, 5.2, 1.8), "#3E6A72"), vcp(cy(8), trs(0, 1.3, 0, 0, 0, 0, 1.86, 0.4, 1.86), "#2A4A52"), vcp(cy(8), trs(0, 3.9, 0, 0, 0, 0, 1.86, 0.4, 1.86), "#2A4A52"),
    vcp(cy(8), trs(4, 2.6, 0.8, 0, 0, 0, 1.8, 5.2, 1.8), "#8A4A3A"), vcp(cy(8), trs(4, 3.9, 0.8, 0, 0, 0, 1.86, 0.4, 1.86), "#5E3028")]),
  quayweed: () => merge([0, 1, 2, 3].map(i => vcp(cone(3), trs((i - 1.5) * 0.8, 2, (i % 2) * 0.5, 0, i, (i - 1.5) * 0.25, 0.4, 4, 0.4), i % 2 ? "#5A6A48" : "#4A5A3E"))),
  glowmoss: () => merge([vcp(new T.CylinderGeometry(6, 6, 0.4, 8), trs(0, 0.2, 0, 0, 0, 0, 1, 1, 0.6), "#3FD6B0"), vcp(new T.CylinderGeometry(3, 3, 0.5, 6), trs(4, 0.3, 1, 0, 0, 0, 1, 1, 0.6), "#6FF0D0")]),
  bellflower: () => merge([0, 1, 2].map(i => vcp(cy(3), trs((i - 1) * 1.8, 3, 0, 0, 0, (i - 1) * 0.2, 0.22, 6, 0.22), "#5A7AC8")).concat([0, 1, 2].map(i => vcp(cone(5), trs((i - 1) * 1.8 + (i - 1) * 0.6, 6, 0, 0, 0, 0, 1.1, 1.6, 1.1), "#FFD0FF")))),
  shard: () => merge([vcp(cone(4), trs(0, 3, 0, 0, 0, 0.15, 1.2, 6, 1.2), "#9DF2FF"), vcp(cone(4), trs(1.8, 1.8, 0.6, 0, 0, -0.4, 0.8, 3.6, 0.8), "#C79BFF")])
};
/* animals (vertex coloured; one instanced draw per kind) */
const ANIMALS = {
  parrot: () => merge([vcp(ico(1), trs(0, 0, 0, 0, 0, 0, 4.2, 2.2, 2), "#E8402E"), vcp(ico(0), trs(4, 1, 0, 0, 0, 0, 1.8), "#E8402E"), vcp(cone(4), trs(5.8, 0.6, 0, 0, 0, -1.6, 0.7, 1.6, 0.7), "#F2C14E"),
    slabPart([[0, 0], [-2, 7], [-5, 6]], [[-3, 0], [-4, 4], [-5, 6]], 0.4, trs(1, 1, 0, Math.PI / 2, 0, 0), "#2F7FE8"), slabPart([[0, 0], [-2, -7], [-5, -6]], [[-3, 0], [-4, -4], [-5, -6]], 0.4, trs(1, 1, 0, Math.PI / 2, 0, 0), "#2F7FE8"),
    vcp(cone(4), trs(-6, -0.4, 0, 0, 0, Math.PI / 2, 1, 5, 0.6), "#2F7FE8")]),
  turtle: () => merge([vcp(new T.SphereGeometry(1, 8, 4, 0, 6.29, 0, 1.6), trs(0, 0, 0, 0, 0, 0, 6, 3.4, 4.6), "#5F8A3E"), vcp(ico(0), trs(6.4, 1, 0, 0, 0, 0, 1.6, 1.3, 1.3), "#8CA866"),
    ...[[3.5, 3.5], [3.5, -3.5], [-3.5, 3.5], [-3.5, -3.5]].map(([x, z]) => vcp(ico(0), trs(x, 0.2, z, 0, 0, 0, 1.6, 0.6, 1.1), "#8CA866"))]),
  crab: () => merge([vcp(ico(0), trs(0, 1.4, 0, 0, 0, 0, 3, 1.4, 2.2), "#E8543A"), vcp(ico(0), trs(0.5, 2.2, 3, 0, 0, 0, 1.2), "#F06A4A"), vcp(ico(0), trs(0.5, 2.2, -3, 0, 0, 0, 1.2), "#F06A4A"),
    ...[-1.6, 0, 1.6].map(x => vcp(cy(3), trs(x, 0.6, 0, Math.PI / 2, 0, 0, 0.25, 6, 0.25), "#C8402A"))]),
  dragonfly: () => merge([vcp(cy(4), trs(0, 0, 0, 0, 0, Math.PI / 2, 0.35, 6, 0.35), "#2FB8E8"), slabPart([[0, 0], [1, 4], [-1, 4.2]], [[0, 0], [-1, 4.2], [-1, 4.2]], 0.1, trs(1, 0.2, 0, Math.PI / 2, 0, 0), "#DDF6FF"),
    slabPart([[0, 0], [1, -4], [-1, -4.2]], [[0, 0], [-1, -4.2], [-1, -4.2]], 0.1, trs(1, 0.2, 0, Math.PI / 2, 0, 0), "#DDF6FF")]),
  fish: () => merge([vcp(ico(0), trs(0, 0, 0, 0, 0, 0, 4, 1.8, 1.2), "#FF9F3A"), vcp(cone(3), trs(-4.4, 0, 0, 0, 0, Math.PI / 2, 1.6, 2.4, 0.4), "#FFB85A")]),
  reindeer: () => merge([vcp(ico(1), trs(0, 13, 0, 0, 0, 0, 10, 5.6, 4.8), "#8A6A50"), vcp(ico(0), trs(0, 10.6, 0, 0, 0, 0, 8, 3, 4), "#E6DCCB"),
    ...[[-6.5, 2.2], [-5.5, -2.2], [6.5, 2.2], [6, -2.2]].map(([x, z]) => vcp(cy(4), trs(x, 5.5, z, 0, 0, 0, 0.9, 11, 0.9), "#5A4232")),
    vcp(cy(5), trs(9, 17, 0, 0, 0, -0.6, 1.8, 8, 1.8), "#8A6A50"), vcp(ico(0), trs(13, 21, 0, 0, 0, 0, 3.4, 2.4, 2.2), "#8A6A50"), vcp(ico(0), trs(16, 20.6, 0, 0, 0, 0, 0.9), "#2B2118"),
    ...[1, -1].map(s => vcp(cy(3), trs(12, 26, s * 1.6, s * 0.3, 0, 0.3, 0.4, 8, 0.4), "#D9C4A0")), ...[1, -1].map(s => vcp(cy(3), trs(10.6, 28, s * 2.4, s * 0.6, 0, 1.1, 0.35, 5, 0.35), "#D9C4A0"))]),
  hare: () => merge([vcp(ico(1), trs(0, 3.4, 0, 0, 0, 0, 4.2, 3.3, 3), "#FFFFFF"), vcp(ico(0), trs(3.8, 5.4, 0, 0, 0, 0, 2.3), "#F4F6FA"), vcp(cone(4), trs(3.4, 8.6, 0.8, 0.2, 0, -0.2, 0.8, 4.5, 0.8), "#E8ECF2"),
    vcp(cone(4), trs(3.4, 8.6, -0.8, -0.2, 0, -0.2, 0.8, 4.5, 0.8), "#E8ECF2"), vcp(ico(0), trs(4.8, 6, 1.2, 0, 0, 0, 0.4), "#2B2118")]),
  owl: () => merge([vcp(ico(1), trs(0, 4, 0, 0, 0, 0, 3.4, 4.6, 3), "#F4F6FA"), vcp(ico(1), trs(0.4, 9, 0, 0, 0, 0, 3, 2.8, 2.8), "#FFFFFF"), vcp(ico(0), trs(2.6, 9.4, 1.2, 0, 0, 0, 0.8), "#F2C14E"), vcp(ico(0), trs(2.6, 9.4, -1.2, 0, 0, 0, 0.8), "#F2C14E"),
    ...[0, 1, 2].map(i => vcp(ico(0), trs(-0.5 + i, 3 + i * 1.4, 2.6, 0, 0, 0, 0.5), "#9AA0A8"))]),
  robin: () => merge([vcp(ico(1), trs(0, 2.2, 0, 0, 0, 0, 2.6, 2, 1.8), "#7A5A44"), vcp(ico(0), trs(1.2, 1.8, 0, 0, 0, 0, 1.8, 1.5, 1.6), "#E8603A"), vcp(ico(0), trs(2.2, 3.4, 0, 0, 0, 0, 1.3), "#7A5A44"), vcp(cone(3), trs(3.6, 3.3, 0, 0, 0, -1.57, 0.4, 1, 0.4), "#E8B04A")]),
  fox: () => merge([vcp(ico(1), trs(0, 7, 0, 0, 0, 0, 7, 3.4, 3), "#D9703A"), vcp(ico(0), trs(7.4, 8.4, 0, 0, 0, 0, 2.8, 2.4, 2.2), "#D9703A"), vcp(cone(4), trs(10.4, 7.8, 0, 0, 0, -1.57, 1, 2.6, 1), "#F4E6D6"),
    ...[1, -1].map(s => vcp(cone(3), trs(7.2, 11.2, s * 1.1, 0, 0, 0, 0.8, 2.4, 0.6), "#B85A2A")), vcp(cone(5), trs(-9, 7.6, 0, 0, 0, Math.PI / 2 + 0.3, 2.2, 8, 2.2), "#D9703A"), vcp(ico(0), trs(-12.6, 6.6, 0, 0, 0, 0, 1.3), "#F4E6D6"),
    ...[[-4, 1.4], [-4, -1.4], [4, 1.4], [4, -1.4]].map(([x, z]) => vcp(cy(3), trs(x, 2.6, z, 0, 0, 0, 0.6, 5.2, 0.6), "#3A2420"))]),
  bat: () => merge([vcp(ico(0), trs(0, 0, 0, 0, 0, 0, 1.6, 1.2, 1.2), "#2A1A33"), slabPart([[0, 0], [-1, 5], [1.5, 7]], [[0, 0], [2, 3], [1.5, 7]], 0.2, trs(0, 0, 0, Math.PI / 2, 0, 0), "#2A1A33"),
    slabPart([[0, 0], [-1, -5], [1.5, -7]], [[0, 0], [2, -3], [1.5, -7]], 0.2, trs(0, 0, 0, Math.PI / 2, 0, 0), "#2A1A33")]),
  crane: () => merge([vcp(cy(4), trs(0, 0, 0, 0, 0, Math.PI / 2, 0.8, 10, 0.8), "#3A2A48"), slabPart([[0, 0], [-2, 9], [2, 10]], [[0, 0], [3, 4], [2, 10]], 0.2, trs(0, 0, 0, Math.PI / 2, 0, 0), "#3A2A48"),
    slabPart([[0, 0], [-2, -9], [2, -10]], [[0, 0], [3, -4], [2, -10]], 0.2, trs(0, 0, 0, Math.PI / 2, 0, 0), "#3A2A48")]),
  gull: () => merge([vcp(cy(4), trs(0, 0, 0, 0, 0, Math.PI / 2, 0.9, 7, 0.9), "#F2F0EC"), vcp(cone(3), trs(4.2, 0.1, 0, 0, 0, -Math.PI / 2, 0.35, 1.4, 0.35), "#E8B04A"),
    slabPart([[0, 0], [-1.6, 8], [1.2, 9.5]], [[0, 0], [2.4, 3.6], [1.2, 9.5]], 0.2, trs(0, 0, 0, Math.PI / 2, 0, 0), "#C8C8D0"),
    slabPart([[0, 0], [-1.6, -8], [1.2, -9.5]], [[0, 0], [2.4, -3.6], [1.2, -9.5]], 0.2, trs(0, 0, 0, Math.PI / 2, 0, 0), "#C8C8D0")]),
  gullsit: () => merge([vcp(ico(1), trs(0, 3.4, 0, 0, 0, 0.2, 3.4, 2.2, 2), "#F4F2EE"), vcp(ico(1), trs(-0.4, 4.2, 0, 0, 0, 0.2, 3, 1.4, 2.1), "#A8A8B4"), vcp(ico(0), trs(2.6, 6, 0, 0, 0, 0, 1.4), "#F4F2EE"),
    vcp(cone(3), trs(4.2, 5.9, 0, 0, 0, -Math.PI / 2, 0.35, 1.5, 0.35), "#E8B04A"), vcp(cone(3), trs(-3.6, 3.6, 0, 0, 0, Math.PI / 2 + 0.3, 0.9, 2.2, 0.6), "#2A2630")]),
  moth: () => merge([vcp(ico(0), trs(0, 0, 0, 0, 0, 0, 1, 0.6, 0.6), "#FFF6C8"), slabPart([[0, 0], [-1, 3], [1.5, 3.4]], [[0, 0], [1.6, 1.6], [1.5, 3.4]], 0.1, trs(0, 0, 0, Math.PI / 2, 0, 0), "#C7F6FF"),
    slabPart([[0, 0], [-1, -3], [1.5, -3.4]], [[0, 0], [1.6, -1.6], [1.5, -3.4]], 0.1, trs(0, 0, 0, Math.PI / 2, 0, 0), "#C7F6FF")]),
  moondeer: () => merge([vcp(ico(1), trs(0, 13, 0, 0, 0, 0, 10, 5, 4.4), "#CFC6FF"), ...[[-6.5, 2], [-5.5, -2], [6.5, 2], [6, -2]].map(([x, z]) => vcp(cy(4), trs(x, 5.5, z, 0, 0, 0, 0.8, 11, 0.8), "#B5A8F0")),
    vcp(cy(5), trs(9, 17.5, 0, 0, 0, -0.5, 1.6, 8, 1.6), "#CFC6FF"), vcp(ico(0), trs(12.6, 21.4, 0, 0, 0, 0, 3.2, 2.2, 2), "#E4DEFF"), ...[1, -1].map(s => vcp(cone(4), trs(11.4, 26, s * 1.4, s * 0.3, 0, -0.3, 0.6, 6, 0.6), "#9DF2FF"))]),
  jelly: () => merge([vcp(new T.SphereGeometry(1, 10, 5, 0, 6.29, 0, 1.6), trs(0, 0, 0, 0, 0, 0, 5, 4, 5), "#FFB8F0"), ...[0, 1, 2, 3, 4].map(i => vcp(cy(3), trs(Math.cos(i * 1.26) * 2.6, -3.4, Math.sin(i * 1.26) * 2.6, 0, 0, 0, 0.25, 6, 0.25), "#FFD6FF"))])
};
// Graphics Overhaul 2.0 (Fas 3): merge 8-10 distinct species per world + rich ground flora from R3D_VEG
if (window.R3D_VEG && R3D_VEG.buildExtraSpecies) {
  const _ex = R3D_VEG.buildExtraSpecies({ part, merge, trs, lumpy, jaggedCone, slabPart, shadeFoliage, ico, cy, cone, getLOD: () => LODQ });
  for (const k of ["banyan", "banana", "frangipani", "giantKapok", "acacia", "acaciaYoung", "giantAcacia", "baobab", "olive", "savannaShrub", "deadAcacia", "aloeTree", "snowspruce", "ancientSpruce", "tallSpruce", "windSpruce", "frostOak", "dwarfBirch", "snowJuniper", "worldTree", "crystalForest", "mushroomCluster", "giantMushroom", "floatCrownTree", "moonWillow", "runeOak", "crystalPine"]) {
    if (_ex[k]) SPECIES[k] = _ex[k];
  }
  for (const k of ["savannaGrass", "graniteRock", "dryBush", "coralRock", "icicleCluster", "snowBoulder", "floatRock", "glowFern"]) {
    if (_ex[k]) GROUND[k] = _ex[k];
  }
}
// Vegetation Art Quality V4: World-Specific Dual-Mesh Species (Tropic, Sunset, Winter, Magic)
if (window.R3D_VEG && R3D_VEG.buildV4WorldSpecies) {
  const _v4W = R3D_VEG.buildV4WorldSpecies();
  for (const k in _v4W) SPECIES[k] = () => _v4W[k](!!LODQ);
}
/* ---- per-world kit data (Graphics Overhaul 2.0: 5-layer depth, synced key light, 8-10 species/world) ---- */
const KITS = {
  tropic: { sky: ["#1B92DC", "#5AD2DA", "#B6EED6", "#FFEBA8"], fog: ["#BEEAE4", 1500, 11800], floor: "#6CB654", hemi: ["#FFF8E4", "#3E9A6A"], sun: ["#FFF4D4", 2.30], key: [-0.46, 0.78, 0.58],
    ridges: [[9000, 90, -420, 720, 6200, 61, "#5EA8A4", "#96D2CA", null, 38], [7000, 80, -560, 510, 4600, 62, "#2E846C", "#5CB096", null, 0], [5200, 70, -635, 390, 2600, 63, "#20764A", "#48A66A", null, 0],
      [3600, 60, -692, 290, 1500, 64, "#2A8E54", "#54B670", null, 0], [2400, 48, -716, 125, 620, 65, "#389A50", "#64BE6C", null, 0]],
    species: { palm: 1, palmLean: 1, palmTwin: 1, palmYoung: 1, banana: 1, monstera: 1, treefern: 1, bamboo: 1, banyan: 1, giantKapok: 1, frangipani: 1 },
    groves: [
      [32, -1, 210, 480, 1.25, 2.10, { banana: 5, monstera: 4, frangipani: 5, palmYoung: 4, treefern: 4, palmLean: 4, banyan: 3, giantKapok: 2, palm: 3 }, 104],
      [42, 4, 535, 800, 1.80, 2.95, { giantKapok: 4, banyan: 4, banana: 4, frangipani: 4, palmLean: 4, palm: 4, palmTwin: 3, bamboo: 3 }, 152],
      [52, 3, 1340, 1740, 3.30, 5.30, { giantKapok: 4, banyan: 4, palmLean: 4, palm: 4, palmTwin: 3, frangipani: 3, bamboo: 3, treefern: 2 }, 238],
      [54, 2, 2380, 2820, 5.00, 7.80, { giantKapok: 4, banyan: 4, palmLean: 4, palm: 4, palmTwin: 3, bamboo: 2 }, 325],
      [44, 1, 4320, 4780, 7.60, 11.40, { giantKapok: 4, banyan: 4, palm: 4, palmTwin: 3 }, 435]
    ],
    ground: [["hibiscus", 155, 28, 320, 1.75, 2.90, 1], ["paradise", 135, 30, 320, 1.75, 2.85, 1], ["beachgrass", 165, 28, 340, 1.70, 2.80], ["coralRock", 92, 32, 300, 1.75, 2.85, 1], ["shells", 58, 32, 230, 1.35, 2.15, 1]],
    fauna: [["crab", "crab", 3, 1, { d: [80, 190] }], ["parrot", "flyer", 3, 1, { d: [1100, 1800], y: [260, 440], v: 26 }], ["dragonfly", "flyer", 6, 3, { d: [90, 250], y: [12, 36], v: 10, small: 1 }], ["fish", "jumper", 3, 1, {}]],
    set: "lagoon", clouds: ["#FFFFFF", "#a5c8d8"], motes: ["petal", 45, 20, "#FFD8E8"] },
  winter: { sky: ["#4A86C8", "#8ABAE8", "#D6E8F8", "#F8DCCE"], fog: ["#D8E8F8", 1500, 11600], floor: "#C8DFF5", hemi: ["#EEF6FF", "#6286B4"], sun: ["#FFF4E8", 2.08], key: [-0.46, 0.72, 0.56],
    // Dipwing 4.0: Grand snow-capped alpine peaks, varied Nordic forest (old spruce, saplings, frost oaks, white birches, frozen bushes) + crystal ice & warm cabins
    ridges: [[9000, 90, -405, 830, 6200, 71, "#7292BC", "#A6C2DE", -210, 56], [7000, 80, -545, 580, 4600, 72, "#89A6C8", "#C2D8EE", -380, 0], [5200, 70, -625, 445, 2600, 73, "#AAC6E2", "#D8EBF8", null, 0],
      [3600, 60, -685, 325, 1500, 74, "#C0D8EE", "#E6F2FC", null, 0], [2400, 48, -712, 155, 620, 75, "#CEE2F4", "#EEF7FF", null, 0]],
    species: { snowspruce: 1, ancientSpruce: 1, tallSpruce: 1, frostpine: 1, windSpruce: 1, barebirch: 1, frostOak: 1, dwarfBirch: 1, snowJuniper: 1, deadtree: 1 },
    groves: [
      [28, -1, 220, 480, 1.20, 2.00, { snowJuniper: 5, dwarfBirch: 5, frostOak: 4, barebirch: 4, frostpine: 4, windSpruce: 3, ancientSpruce: 2, snowspruce: 2 }, 112],
      [38, 4, 535, 800, 1.80, 2.95, { frostOak: 4, ancientSpruce: 4, dwarfBirch: 4, windSpruce: 4, barebirch: 4, tallSpruce: 3, frostpine: 3, snowspruce: 2, deadtree: 2 }, 158],
      [48, 3, 1340, 1740, 3.30, 5.20, { ancientSpruce: 4, frostOak: 4, windSpruce: 4, tallSpruce: 4, barebirch: 3, dwarfBirch: 3, frostpine: 3, snowspruce: 2 }, 242],
      [48, 2, 2380, 2820, 5.00, 7.70, { ancientSpruce: 4, frostOak: 4, tallSpruce: 4, windSpruce: 4, barebirch: 3, snowspruce: 2 }, 330],
      [42, 1, 4320, 4780, 7.60, 11.40, { ancientSpruce: 4, frostOak: 4, tallSpruce: 4, windSpruce: 3, barebirch: 3 }, 440]
    ],
    ground: [["drift", 95, 36, 385, 1.55, 2.95], ["icicleCluster", 72, 42, 350, 1.45, 2.35], ["snowBoulder", 42, 55, 360, 1.30, 2.15, 1], ["frozenreed", 76, 48, 350, 1.35, 2.10, 1], ["icecrystal", 62, 42, 340, 1.35, 2.20, 1]],
    fauna: [["reindeer", "grazer", 2, 1, { d: [470, 540] }], ["hare", "hopper", 3, 2, { d: [120, 320] }], ["owl", "perch", 1, 1, { tree: "deadtree" }], ["robin", "hopper", 4, 0, { d: [70, 200], small: 1 }]],
    set: "frozenfall", clouds: ["#FFFFFF", "#9aa8b8"], motes: ["snow", 105, 45, "#FFFFFF"] },
  sunset: { sky: ["#3E527E", "#6E6E98", "#BA828C", "#ECA67E", "#FDE2AA"], fog: ["#F2C89E", 1900, 13200], floor: "#7B9246", hemi: ["#FFF2D4", "#5C6E42"], sun: ["#FFE8B6", 2.35], key: [-0.55, 0.45, 0.58],
    // V4: Warm Mediterranean golden-hour hillside — naturally green umbrella pines, cypresses & gnarled olives, smooth sunset sky, zero muddy orange soup!
    ridges: [[9000, 90, -410, 760, 6200, 81, "#7A6D84", "#C89E98", null, 42], [7000, 80, -555, 540, 4600, 82, "#6E6B78", "#B49686", null, 0], [5200, 70, -630, 440, 2600, 83, "#586E52", "#889A6E", null, 0],
      [3600, 60, -690, 335, 1500, 84, "#567440", "#829E56", null, 0], [2400, 48, -714, 168, 620, 85, "#60803E", "#8EA854", null, 0]],
    species: { acacia: 1, giantAcacia: 1, acaciaYoung: 1, baobab: 1, olive: 1, savannaShrub: 1, cypress: 1, windpine: 1 },
    groves: [
      [24, -1, 235, 495, 1.25, 2.05, { acacia: 5, acaciaYoung: 4, olive: 5, savannaShrub: 4, cypress: 4, baobab: 3 }, 132],
      [34, 4, 545, 815, 1.85, 2.95, { acacia: 5, giantAcacia: 4, olive: 5, cypress: 4, windpine: 3, baobab: 3 }, 178],
      [44, 3, 1340, 1740, 3.35, 5.25, { acacia: 5, giantAcacia: 4, olive: 4, cypress: 4, baobab: 3, windpine: 3 }, 262],
      [44, 2, 2380, 2820, 5.05, 7.60, { giantAcacia: 5, acacia: 4, cypress: 4, olive: 4, baobab: 3 }, 345],
      [38, 1, 4320, 4780, 7.50, 11.20, { giantAcacia: 5, acacia: 4, cypress: 4, baobab: 3 }, 455]
    ],
    ground: [["savannaGrass", 150, 36, 370, 1.65, 2.70], ["graniteRock", 82, 42, 360, 1.65, 2.75, 1], ["dryBush", 130, 38, 365, 1.65, 2.65, 1], ["duskpoppy", 68, 40, 310, 1.45, 2.25, 1]],
    fauna: [["fox", "walker", 1, 1, { d: [380, 460], v: 14 }], ["gullsit", "perch", 1, 0, { post: 1 }], ["bat", "bat", 4, 2, { d: [1200, 1700], y: [260, 380] }], ["gull", "flock", 5, 3, { d: [2200, 2300], y: [380, 460], v: 26 }]],
    set: "harbor", clouds: ["#FFD8B4", "#C87860"], motes: ["fireflies", 55, 25, "#FFE898"] },
  magic: { sky: ["#0D1438", "#1B2C64", "#2E5488", "#5894B0", "#98C8D4"], fog: ["#2B4874", 1500, 11000], floor: "#24485A", hemi: ["#A8E4F0", "#1A2C4C"], sun: ["#DCEEFF", 1.95], key: [-0.45, 0.68, 0.60],
    // V5 Enchanted Twilight-Emerald Fairytale Forest: luminous indigo-teal atmosphere, V4 twisted fairytale trees & cascading moon willows
    ridges: [[9000, 90, -370, 860, 6200, 91, "#1C2A58", "#3B6488", null, 58], [7000, 80, -520, 590, 4600, 92, "#1E3262", "#356082", null, 36], [5200, 70, -630, 385, 2600, 93, "#223E6A", "#366A82", null, 0],
      [3600, 60, -692, 280, 1500, 94, "#24486E", "#387484", null, 0], [2400, 48, -714, 130, 620, 95, "#26526E", "#3C7E84", null, 0]],
    species: { worldTree: 2, magictree: 2, mushroom: 2, mushroomCluster: 2, floatCrownTree: 1, moonWillow: 1, runeOak: 1 },
    groves: [
      [22, -1, 200, 450, 0.85, 1.38, { mushroomCluster: 6, mushroom: 4, floatCrownTree: 3, moonWillow: 2 }, 114],
      [26, 4, 535, 800, 1.65, 2.60, { runeOak: 5, moonWillow: 5, magictree: 4, floatCrownTree: 3, mushroom: 2 }, 172],
      [34, 3, 1340, 1740, 3.10, 4.90, { worldTree: 6, moonWillow: 5, runeOak: 5, magictree: 4 }, 255],
      [38, 2, 2380, 2820, 5.00, 7.60, { worldTree: 7, runeOak: 5, magictree: 4, moonWillow: 3 }, 350],
      [32, 1, 4320, 4780, 7.40, 11.20, { worldTree: 8, runeOak: 5, magictree: 4 }, 455]
    ],
    ground: [["glowmoss", 96, 36, 355, 1.45, 2.40, 0, 1], ["floatRock", 42, 48, 330, 1.35, 2.15, 1, 1], ["glowFern", 104, 38, 360, 1.50, 2.40, 0, 1], ["bellflower", 108, 36, 345, 1.50, 2.35, 1, 1], ["shard", 68, 42, 345, 1.40, 2.25, 1, 1]],
    fauna: [["moth", "flyer", 8, 4, { d: [90, 260], y: [12, 40], v: 8, small: 1, glow: 1 }], ["moondeer", "grazer", 1, 1, { d: [480, 520], glow: 1 }], ["jelly", "floater", 4, 2, { d: [1400, 1700], y: [140, 300], glow: 1 }]],
    set: "floating", clouds: ["#A69CE0", "#625298"], motes: ["sparkle", 70, 34, "#9DF2FF"], dark: 1 }
};
const GLOW = { worldTree: 1, crystalForest: 1, magictree: 1, crystaltree: 1, mushroom: 1, giantMushroom: 1, spiralvine: 1, lilystone: 1, mushroomCluster: 1, floatCrownTree: 1, moonWillow: 1, runeOak: 1, crystalPine: 1 };
const RIGID = { lamppost: 1, deadtree: 1, deadAcacia: 1 };
function buildKit(R, key) {
  RIDGE_LO = R.quality === "low"; ridgeSun(key); const K = KITS[key], bg = R.bg, rnd = lcg(0x51D0 + key.length * 977), G = new T.Group(); G.name = "kit:" + key; bg.add(G);
  const E = { key, K, G, inst: [] };
  const inst = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, Math.max(1, n)); m.frustumCulled = false; G.add(m); return m; };
  const flatVC = new T.MeshLambertMaterial({ flatShading: true, vertexColors: true }), glowVC = new T.MeshBasicMaterial({ vertexColors: true });
  const glowDim = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(0.62, 0.62, 0.68) }); // unlit but dimmed (Magi ground glow stays under the gates' contrast)
  E.sky = canvasTex(2, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); K.sky.forEach((c, i) => g.addColorStop(i / (K.sky.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  E.ridges = K.ridges.map(a => { const m = ridge(...a); G.add(m); return m; }); E.haze = RIDGE_LO ? [] : addHaze(G, E.ridges);
  { const fr = farRange(K.ridges[0]); G.add(fr); E.ridges.push(fr); } E.hills = floorHills(G, 0x4111 + key.length * 131); // gfx2: far atmospheric range + floor hills
  // trees: groves per distance band → one instanced draw per species
  E.trees = {}; const all = [];
  const pick = (r, w) => { let s = 0; for (const k in w) s += w[k]; let x = r * s; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return Object.keys(w)[0]; };
  const geoSpanXZK = (g) => { if (!g) return 0; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; return bb ? Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) : 0; };
  const kitCrownW = {};
  const kitCrownR = (sp, s) => {
    if (kitCrownW[sp] == null) {
      let geo = null; try { geo = SPECIES[sp] ? SPECIES[sp]() : null; } catch (e) { geo = null; }
      const g = geo && (geo.foliageGeo || geo.geo || geo);
      kitCrownW[sp] = geoSpanXZK(g) || 36;
    }
    return 0.5 * kitCrownW[sp] * s * 0.58;
  };
  const kClear = (placed, span, bx, d, rad) => {
    for (const p of placed) {
      let dx = Math.abs(((bx - p.bx) % span + span) % span);
      if (dx > span * 0.5) dx = span - dx;
      const dz = Math.abs(d - p.d), rSum = rad + p.r;
      if (dx < rSum && dz < rSum * 0.85) return false;
    }
    return true;
  };
  const kNearSpecies = (placed, span, bx, d, rad) => {
    const ex = new Set();
    const lim = rad * 2.4;
    for (const p of placed) {
      let dx = Math.abs(((bx - p.bx) % span + span) % span);
      if (dx > span * 0.5) dx = span - dx;
      if (dx < lim && Math.abs(d - p.d) < lim * 0.9) ex.add(p.sp);
    }
    return ex;
  };
  for (const [n, li, d0, d1, s0, s1, w, minGap] of K.groves) {
    // Forest Refinement V2: natural Grove + Sunlit Clearing composition + Hero/Medium/Young hierarchy across all worlds
    const L = li < 0 ? null : E.ridges[li], span = L ? L.userData.P : 3600, nTot = Math.round(n * 1.25);
    const nGroves = Math.max(4, Math.floor(nTot / 5)), groves = [], placed = [];
    for (let g = 0; g < nGroves; g++) groves.push({ bx: ((g + 0.14 + rnd() * 0.44) * (span / nGroves)) % span, d: d0 + (0.18 + rnd() * 0.64) * (d1 - d0), spreadX: (span / nGroves) * 0.24 });
    const picker = (window.R3D_VEG && R3D_VEG.createAntiRepeatPicker) ? R3D_VEG.createAntiRepeatPicker(w, rnd) : { pick: () => pick(rnd(), w) };
    for (let i = 0; i < nTot; i++) {
      const isHero = i < nGroves + Math.max(2, Math.floor(nGroves * 0.30));
      const isSolitaryHero = isHero && i >= nGroves;
      const isYoung = !isHero && (i % 3 === 0);
      const tierMul = isHero ? (1.32 + rnd() * 0.34) : (isYoung ? (0.60 + rnd() * 0.22) : (0.90 + rnd() * 0.26));
      const s = (s0 + rnd() * (s1 - s0)) * tierMul;
      const rad = (minGap || 110) * (isHero ? 0.64 : (isYoung ? 0.44 : 0.54)) * (0.80 + 0.20 * (s / Math.max(1, s1 * 1.35)));
      const gr = groves[i % nGroves];
      let bx = 0, d = 0, ok = false, chosenSp = null, chosenRad = rad, chosenS = s;
      for (let t = 0; t < 28; t++) {
        if (isSolitaryHero) {
          const gA = groves[i % nGroves], gB = groves[(i + 1) % nGroves];
          const mid = (gA.bx + ((gB.bx - gA.bx + span) % span) * (0.45 + rnd() * 0.14)) % span;
          bx = (mid + (rnd() - 0.5) * 90 + span) % span;
          d = d0 + (0.22 + rnd() * 0.56) * (d1 - d0);
        } else if (t < 18) {
          const spread = isHero ? gr.spreadX * 0.25 : gr.spreadX * (0.65 + rnd() * 0.55);
          bx = (gr.bx + (rnd() - 0.5) * 2 * spread + span) % span;
          d = Math.max(d0, Math.min(d1, gr.d + (rnd() - 0.5) * (d1 - d0) * 0.48));
        } else {
          bx = rnd() * span;
          d = d0 + rnd() * (d1 - d0);
        }
        const spT = picker.pick(kNearSpecies(placed, span, bx, d, rad));
        const sT = RIGID[spT] ? Math.min(s, s1) : s;
        const radC = Math.max(rad * 0.55, kitCrownR(spT, sT));
        if (kClear(placed, span, bx, d, radC)) { ok = true; chosenSp = spT; chosenRad = radC; chosenS = sT; break; }
      }
      if (!ok) continue;
      const sp = chosenSp;
      placed.push({ bx, d, r: chosenRad, sp });
      all.push({ sp, L, d, bx, s: chosenS, ph: rnd() * 6.28, c: rnd(), lean: (rnd() - 0.5) * 0.11 });
    }
  }
  // Dipwing 4.0 Distance-LOD: Low quality uses simplified LODQ=1 geometry with 0 LOD-splits & skips contactAO; High splits heavy species for far planes
  const triN = g => g && g.__v4
    ? ((g.trunkGeo.getAttribute("position").count + g.foliageGeo.getAttribute("position").count) / 3)
    : ((g.index ? g.index.count : g.getAttribute("position").count) / 3);
  const vegMatHi = (window.R3D_VEG && R3D_VEG.createFoliageMat) ? R3D_VEG.createFoliageMat({ amp: 1.5, freq: 1.35, invH: 0.032, sss: key === "sunset" ? 0.22 : 0.16 }) : flatVC;
  const vegMatGlow = (window.R3D_VEG && R3D_VEG.createFoliageMat) ? R3D_VEG.createFoliageMat({ amp: 1.3, freq: 1.15, invH: 0.032, glow: true, sss: 0.18 }) : glowVC;
  const v4KitBark = (window.R3D_VEG && R3D_VEG.createV4BarkMat) ? R3D_VEG.createV4BarkMat({ amp: 1.35, freq: 1.35, invH: 0.024 }) : flatVC;
  if (key === "magic" && vegMatGlow && vegMatGlow.color) vegMatGlow.color.setRGB(0.85, 0.87, 0.96);
  const _magicCalmCol = new T.Color("#224664");
  for (const sp in K.species) {
    if (RIDGE_LO) LODQ = 1;
    const hiGeo = SPECIES[sp]();
    if (RIDGE_LO) LODQ = 0;
    const spAll = all.filter(t => t.sp === sp);
    if (RIDGE_LO && spAll.length < 18) continue;
    const split = !RIDGE_LO && triN(hiGeo) > 420 && spAll.length >= 56;
    for (const lod of split ? [0, 1] : [0]) {
      const list = all.filter(t => t.sp === sp && (!split || (t.L && t.L !== E.ridges[4] ? 1 : 0) === lod));
      if (!list.length) continue;
      let geo = hiGeo;
      if (lod) { LODQ = 1; geo = SPECIES[sp](); LODQ = 0; }
      let m, mTrunk = null;
      if (geo && geo.__v4 && window.R3D_VEG && R3D_VEG.createV4FoliageMat) {
        const fMat = R3D_VEG.createV4FoliageMat({
          tex: geo.foliageType || "broadleaf",
          amp: 1.35, freq: 1.35, invH: 0.024,
          sunsetWarm: geo.sunsetWarm || 0,
          snowTop: geo.snowTop || 0,
          glow: !!geo.glow
        });
        m = inst(geo.foliageGeo, fMat, list.length);
        mTrunk = inst(geo.trunkGeo, v4KitBark, list.length);
      } else {
        m = inst(geo, (GLOW[sp] || sp === "mushroomCluster" || sp === "floatCrownTree" || sp === "moonWillow" || sp === "runeOak" || sp === "crystalPine") ? vegMatGlow : (RIGID[sp] ? flatVC : vegMatHi), list.length);
      }
      list.forEach((t, i) => {
        const tc = new T.Color().setScalar(0.90 + t.c * 0.18);
        if (window.R3D_VEG && R3D_VEG.applyInstanceTint) R3D_VEG.applyInstanceTint(tc, rnd, { hSpread: 0.030, sSpread: 0.09, lSpread: 0.09 });
        if (key === "magic" && t.d >= 460 && t.d <= 2050) tc.lerp(_magicCalmCol, 0.22).multiplyScalar(0.78);
        t.tint = tc;
        m.setColorAt(i, tc);
        if (mTrunk) mTrunk.setColorAt(i, new T.Color().setScalar(0.92 + t.c * 0.14));
      });
      m.instanceColor.needsUpdate = true;
      if (mTrunk) mTrunk.instanceColor.needsUpdate = true;
      E.trees[lod ? sp + "~lo" : sp] = { m, mTrunk, list, lod };
    }
  }
  E.contactAO = (!RIDGE_LO && window.R3D_VEG && R3D_VEG.createContactShadowMesh) ? R3D_VEG.createContactShadowMesh(G, all.length, { color: key === "sunset" ? "#4A2218" : (key === "winter" ? "#3A5478" : "#182428"), opacity: key === "sunset" ? 0.52 : (key === "winter" ? 0.44 : 0.54) }) : null;
  E.aoMax = all.length;
  // Landscape Overhaul 3.0: Horizon Forest Silhouettes (1 draw) + Sculpted Rock / Floating Island Formations (1 draw)
  if (window.R3D_VEG && R3D_VEG.createHorizonForestGeo) {
    const _hH = { part, merge, trs, lumpy, jaggedCone, slabPart, cy, cone, ico, shadeFoliage };
    const hfGeo = R3D_VEG.createHorizonForestGeo(key, _hH);
    const fogCol = new T.Color(K.fog[0]);
    E.horizonItems = [];
    for (let i = 0; i < 56; i++) {
      const isFar1 = i >= 28;
      const L = isFar1 ? E.ridges[0] : E.ridges[1];
      E.horizonItems.push({ L, bx: rnd() * L.userData.P, d: isFar1 ? (5780 + rnd() * 380) : (4360 + rnd() * 320), s: isFar1 ? (16 + rnd() * 8) : (12 + rnd() * 6), r: rnd() * 6.28, c: rnd() });
    }
    const smoothVC = new T.MeshLambertMaterial({ flatShading: false, vertexColors: true });
    E.horizonForest = inst(hfGeo, smoothVC, E.horizonItems.length);
    E.horizonItems.forEach((it, i) => E.horizonForest.setColorAt(i, new T.Color("#FFFFFF").lerp(fogCol, it.L === E.ridges[0] ? 0.56 : 0.40).multiplyScalar(0.92 + it.c * 0.14)));
    E.horizonForest.instanceColor.needsUpdate = true;
    if (!RIDGE_LO && R3D_VEG.createForestFloorPropsGeo) {
      const stGeo = R3D_VEG.createForestFloorPropsGeo(key, _hH);
      E.stumpItems = [];
      for (let i = 0; i < 18; i++) E.stumpItems.push({ bx: (i + 0.18 + rnd() * 0.64) * (3600 / 18), d: 90 + rnd() * 330, s: 1.10 + rnd() * 0.70, r: rnd() * 6.28, c: rnd() });
      E.stumps = inst(stGeo, key === "magic" ? glowVC : flatVC, E.stumpItems.length);
      E.stumpItems.forEach((it, i) => E.stumps.setColorAt(i, new T.Color("#FFFFFF").multiplyScalar(0.90 + it.c * 0.18)));
      E.stumps.instanceColor.needsUpdate = true;
    }
    const isMagic = key === "magic", isWinter = key === "winter";
    E.rockFormItems = [];
    if (!RIDGE_LO) {
      const rfGeo = R3D_VEG.createRockFormationGeo(key, _hH);
      const rfCount = key === "sunset" ? 36 : (key === "tropic" ? 20 : (isWinter ? 20 : (isMagic ? 16 : 24)));
      for (let i = 0; i < rfCount; i++) {
        const floating = isMagic && i < 8;
        const isTropic = key === "tropic", isSunset = key === "sunset";
        E.rockFormItems.push({
          bx: rnd() * (floating ? 5600 : 3600),
          d: floating ? (1650 + rnd() * 1950) : (isTropic ? (56 + rnd() * 290) : (isSunset ? (75 + rnd() * 420) : (isWinter ? (70 + rnd() * 380) : (95 + rnd() * 320)))),
          yOff: floating ? (460 + rnd() * 260) : -3,
          s: floating ? (2.2 + rnd() * 1.6) : (isSunset ? (1.55 + rnd() * 1.55) : (isWinter ? (1.20 + rnd() * 1.25) : (isTropic ? (1.05 + rnd() * 1.10) : (1.05 + rnd() * 1.15)))),
          r: rnd() * 6.28, ph: rnd() * 6.28, floating, c: rnd()
        });
      }
      E.rockForm = inst(rfGeo, smoothVC, E.rockFormItems.length);
    }
    // Dipwing 4.0 Block 3B: Signature Floating 3D Feathers + Tropic Jungle Waterfalls + Sunset Horizon Heat Shimmer
    if (R3D_VEG.createFloatingFeathers) E.feathers = R3D_VEG.createFloatingFeathers(G, key, _hH, { low: RIDGE_LO });
    if (key === "tropic" && !RIDGE_LO && R3D_VEG.createTropicWaterfallSystem) E.waterfalls = R3D_VEG.createTropicWaterfallSystem(G, E.ridges, _hH, rnd);
    if (key === "sunset" && !RIDGE_LO && R3D_VEG.createSunsetHeatShimmer) E.heatShimmer = R3D_VEG.createSunsetHeatShimmer(G);
    // Dipwing 4.0: Warm-lit Nordic log cabins nestled on Winter midground & background snowy ridges (High quality)
    if (isWinter && !RIDGE_LO && R3D_VEG.createWinterCabinGeo) {
      const cab = R3D_VEG.createWinterCabinGeo(_hH);
      E.cabinItems = [];
      for (let ci = 0; ci < 10; ci++) {
        const isFar = ci >= 5;
        const L = isFar ? E.ridges[2] : E.ridges[3];
        E.cabinItems.push({ L, bx: (ci + 0.25 + rnd() * 0.5) * (L.userData.P / 5), d: isFar ? (2400 + rnd() * 320) : (1360 + rnd() * 260), s: isFar ? (5.2 + rnd() * 1.8) : (3.4 + rnd() * 1.3), r: (rnd() - 0.5) * 0.45 });
      }
      E.cabinBody = inst(cab.body, flatVC, E.cabinItems.length);
      E.cabinGlow = inst(cab.glow, glowVC, E.cabinItems.length);
    }
    if (E.rockForm) {
      E.rockFormItems.forEach((it, i) => {
        const rc = new T.Color("#FFFFFF").multiplyScalar(0.86 + it.c * 0.26);
        if (key === "sunset") rc.offsetHSL((it.c - 0.5) * 0.04, (it.c - 0.5) * 0.14, (it.c - 0.5) * 0.08);
        E.rockForm.setColorAt(i, rc);
      });
      E.rockForm.instanceColor.needsUpdate = true;
    }
  }
  // ground cover: organic clusters (never grid-like!)
  E.ground = K.ground.map(([gk, n, d0, d1, s0, s1, lowDrop, dim]) => {
    const nG = Math.round(n * 1.4), items = [], nCl = Math.max(7, Math.floor(nG / 6)), clX = [];
    for (let c = 0; c < nCl; c++) clX.push(rnd() * 3600);
    for (let i = 0; i < nG; i++) {
      let bx = (rnd() < 0.72 ? (clX[i % nCl] + (rnd() - 0.5) * 220 + 3600) % 3600 : rnd() * 3600);
      let gd = d0 + Math.pow(rnd(), 1.25) * (d1 - d0);
      const gs = 1.7 * (s0 + rnd() * (s1 - s0));
      const shrub = gk === "dryBush" || gk === "glowFern" || gk === "paradise" || gk === "hibiscus";
      if (shrub) {
        for (let t = 0; t < 10; t++) {
          let hit = false;
          for (const tr of all) {
            const spanT = tr.L ? tr.L.userData.P : 3600;
            let dx = Math.abs(((bx - tr.bx) % spanT + spanT) % spanT);
            if (dx > spanT * 0.5) dx = spanT - dx;
            const dz = Math.abs(gd - tr.d);
            const need = 16 * gs + kitCrownR(tr.sp, tr.s) * 0.32;
            if (dx < need && dz < need * 0.9) { hit = true; break; }
          }
          if (!hit) break;
          bx = rnd() * 3600; gd = d0 + Math.pow(rnd(), 1.25) * (d1 - d0);
        }
      }
      items.push({ bx, d: gd, s: gs, r: rnd() * 6.28, ph: rnd() * 6 });
    }
    const doesSway = gk !== "shells" && gk !== "drift" && gk !== "haybale" && gk !== "glowmoss" && gk !== "crate" && gk !== "bollard" && gk !== "barrel" && gk !== "graniteRock" && gk !== "coralRock" && gk !== "snowBoulder" && gk !== "icicleCluster" && gk !== "icecrystal" && gk !== "floatRock" && gk !== "shard";
    const gMat = dim ? glowDim : (doesSway && window.R3D_VEG && R3D_VEG.createFoliageMat ? R3D_VEG.createFoliageMat({ amp: 0.34, freq: 1.85, invH: 0.16, sss: key === "sunset" ? 0.24 : 0.14 }) : flatVC);
    return { m: inst(GROUND[gk](), gMat, items.length), items, lowDrop: !!lowDrop, sway: doesSway };
  });
  // fauna
  E.fauna = K.fauna.map(([ak, kind, n, nLo, P]) => { const items = []; for (let i = 0; i < n; i++) items.push({ bx: rnd() * 1800, d: P.d ? P.d[0] + rnd() * (P.d[1] - P.d[0]) : 0, y: P.y ? P.y[0] + rnd() * (P.y[1] - P.y[0]) : 0, ph: rnd() * 6.28, v: (P.v || 8) * (0.7 + rnd() * 0.6), dir: rnd() > 0.5 ? 1 : -1 });
    return { m: inst(ANIMALS[ak](), P.glow ? glowVC : flatVC, n), kind, n, nLo, P, items }; });
  // set-piece
  const nBefore = G.children.length; E.set = SETS[K.set](G, E, rnd); E.setG = E.guardObj || G.children[nBefore] || null; // a set-piece's first object is its main group (aurora/owl post are separate)
  // clouds (flat puffs) + motes (points)
  E.cloudItems = []; for (let i = 0; i < 7; i++) E.cloudItems.push({ d: 3600 + rnd() * 2400, bx: rnd() * 30000, y: 900 + rnd() * 1300, s: 1.4 + rnd() * 1.6, v: 4 + rnd() * 6 });
  E.clouds = inst(cloudGeo(), new T.MeshLambertMaterial({ color: new T.Color(K.clouds[0]), emissive: new T.Color(K.clouds[1]), vertexColors: true }), E.cloudItems.length * 5);
  const [mk, mn, mnLo, mc] = K.motes; E.motes = []; for (let i = 0; i < mn; i++) E.motes.push({ bx: rnd() * 1600, y: rnd() * 600, d: 140 + rnd() * 500, ph: rnd() * 6.28 });
  const mg = new T.BufferGeometry(); mg.setAttribute("position", new T.BufferAttribute(new Float32Array(mn * 3), 3)); mg.setAttribute("color", new T.BufferAttribute(new Float32Array(mn * 4).fill(1), 4)); // B-12 P2: per-mote alpha
  E.moteP = new T.Points(mg, new T.PointsMaterial({ color: mc, size: mk === "snow" ? 2.6 : 2.2, sizeAttenuation: false, transparent: true, opacity: mk === "fireflies" || mk === "sparkle" ? 0.85 : 0.7, depthWrite: false, vertexColors: true }));
  E.moteP.frustumCulled = false; E.moteKind = mk; E.moteLo = mnLo; G.add(E.moteP);
  G.traverse(n => { const m = n.material; if (m && m.side === T.DoubleSide) m.forceSinglePass = true; });
  KIT.built[key] = E; return E;
}
/* PRES 7: shared waterfall helpers (shaped sheet: bulges out over the lip, widens toward the foot; soft spray puff) */
function fallGeoP(w0, w1, h, bulge) { const g = new T.PlaneGeometry(1, h, 4, 12), a = g.getAttribute("position");
  for (let i = 0; i < a.count; i++) { const y = a.getY(i), u = 0.5 - y / h, w = w0 + (w1 - w0) * Math.pow(u, 0.8); a.setX(i, a.getX(i) * w); a.setZ(i, bulge * Math.sin(Math.min(1, u * 3) * Math.PI * 0.5) * (1 - u * 0.6)); } g.computeVertexNormals(); return g; }
let _mistTexP = null;
function mistTexP() { return _mistTexP || (_mistTexP = canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); })); }
/* set-pieces (each returns an update(t, camx, lo) closure) */
const SETS = {
  lagoon(G, E) { const g = new T.Group(); G.add(g); g.userData = { P: 3400, d: 1320, bx: 420 };
    const water = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 28), new T.MeshLambertMaterial({ color: "#5FD6E0", emissive: new T.Color("#1F6A80") })); water.scale.set(620, 2, 145); g.add(water);
    const surf = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 28, 1, true), new T.MeshBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.7, side: T.DoubleSide })); surf.scale.set(632, 3, 152); surf.position.y = 1; g.add(surf);
    const rp = []; const q = lcg(9); for (let i = 0; i < 7; i++) rp.push(vcp(ico(0), trs((q() - 0.5) * 44, 34 + i * 38, (q() - 0.5) * 20, q(), q(), q(), 48 - i * 4, 44, 34), i % 2 ? "#8E8474" : "#A69884"));
    rp.push(vcp(ico(0), trs(0, 290, 0, 0, 0, 0, 46, 20, 34), "#2C944C"), vcp(ico(0), trs(-26, 272, 6, 0, 0, 0, 24, 15, 22), "#3EAA58"));
    // Flanking small green lagoon islets baked into the same mesh (0 extra draw calls!)
    for (const [ix, iz, sc] of [[-260, 14, 1.0], [270, -18, 0.85]]) {
      rp.push(vcp(new T.CylinderGeometry(38 * sc, 52 * sc, 10, 8), trs(ix, 5, iz), "#E8D296"));
      rp.push(vcp(ico(0), trs(ix, 26 * sc, iz, 0, 0, 0, 36 * sc, 20 * sc, 28 * sc), "#248644"));
      rp.push(vcp(ico(0), trs(ix + 16 * sc, 22 * sc, iz + 6, 0, 0, 0, 22 * sc, 14 * sc, 20 * sc), "#38A054"));
      rp.push(vcp(cy(4), trs(ix - 8 * sc, 48 * sc, iz, 0, 0, 0.22, 2.2 * sc, 44 * sc, 2.2 * sc), "#765030"));
      rp.push(vcp(ico(0), trs(ix - 15 * sc, 68 * sc, iz, 0, 0, 0, 20 * sc, 6 * sc, 16 * sc), "#30964C"));
    }
    const stack = new T.Mesh(merge(rp), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })); stack.scale.setScalar(0.95);
    // PRES 7 (t282u) + Dipwing 4.0: prominent cascading cliff waterfall + flanking small green lagoon islands
    const peak = new T.Group(); peak.position.set(110, 0, 0); peak.add(stack); g.add(peak); E.guardObj = peak; // only the sea-stack can rise into a gap; the water stays at the horizon
    const ftx = canvasTex(32, 128, (x, w, h) => { x.fillStyle = "#E4FAFF"; x.fillRect(0, 0, w, h); const r = lcg(23); for (let i = 0; i < 48; i++) { x.fillStyle = r() > 0.40 ? "rgba(255,255,255,0.96)" : "rgba(110,210,238,0.85)"; x.fillRect(r() * w, r() * h, 1 + r() * 3.5, 12 + r() * 34); } });
    ftx.wrapS = ftx.wrapT = 1000; E.lagFallTex = ftx;
    const fall = new T.Mesh(fallGeoP(18, 36, 250, 12), new T.MeshBasicMaterial({ map: ftx, transparent: true, opacity: 0.94 })); fall.position.set(-14, 142, 34); peak.add(fall);
    E.lagMist = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: mistTexP(), transparent: true, depthWrite: false, opacity: 0.6 }), 4); E.lagMist.frustumCulled = false; peak.add(E.lagMist);
    const lagTex = canvasTex(128, 128, (x, w, h) => { const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, "#1F86B4"); gr.addColorStop(0.5, "#3FB4D0"); gr.addColorStop(0.82, "#7FE0E0"); gr.addColorStop(0.95, "#E8FBFA"); gr.addColorStop(1, "#FFFFFF"); x.fillStyle = gr; x.fillRect(0, 0, w, h);
      const r = lcg(61); for (let i = 0; i < 70; i++) { const a = r() * 6.28, d = 8 + r() * 48; x.fillStyle = "rgba(255,255,255," + (0.2 + r() * 0.5) + ")"; x.fillRect(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + r() * 7, 1); } });
    water.material = [water.material, new T.MeshLambertMaterial({ map: lagTex, emissive: new T.Color("#0F3A48") }), water.material];
    E.lagoon = g;
    return (t, camx, lo) => { const x = wrapX(g.userData.bx, camx, g.userData.P); g.position.set(x, ridgeHeightAt(E.ridges[3], x) - 40, -g.userData.d); surf.material.opacity = 0.55 + 0.2 * Math.sin(t * 1.3); surf.scale.x = 530 + Math.sin(t * 0.9) * 6;
      E.lagFallTex.offset.y = (t * 1.1) % 1; for (let k = 0; k < 4; k++) { const u = (t * 0.3 + k / 4) % 1, sc = (18 + 30 * u) * Math.min(1, Math.sin(Math.PI * u) * 2.2 + 0.05); _q.identity(); _p.set(-14 + (k - 1.5) * 6, 8 + u * 30, 30); _s.set(sc * 1.4, sc, 1); _m.compose(_p, _q, _s); E.lagMist.setMatrixAt(k, _m); } E.lagMist.instanceMatrix.needsUpdate = true; E.lagMist.visible = !lo; }; },
  frozenfall(G, E) { const g = new T.Group(); G.add(g); g.userData = { P: 7200, d: 2500, bx: 900 }; g.scale.setScalar(0.55);
    const rp = []; const q = lcg(77); for (let i = 0; i < 9; i++) rp.push(vcp(ico(0), trs((i % 3 - 1) * 120 + (q() - 0.5) * 50, 120 + Math.floor(i / 3) * 170 + q() * 40, (q() - 0.5) * 40, q(), q(), q(), 110 + q() * 50, 130 + q() * 40, 70), i % 2 ? "#9FB0C0" : "#B8C6D2"));
    rp.push(vcp(ico(0), trs(-150, 560, 0, 0.3, 0.2, 0, 140, 60, 80), "#F4F9FF"), vcp(ico(0), trs(140, 560, 0, 0.1, 0.5, 0, 130, 55, 80), "#F4F9FF"));
    for (let i = 0; i < 7; i++) rp.push(vcp(cone(5), trs(-30 + i * 10, 400 - (i % 3) * 60, 128, Math.PI, 0, 0, 7, 120 + (i % 3) * 60, 4), i % 2 ? "#CFF1FF" : "#E6F8FF"));
    rp.push(vcp(new T.CylinderGeometry(150, 170, 6, 18), trs(0, -8, 150), "#D6F0FF"));
    g.add(new T.Mesh(merge(rp), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    // aurora: faint additive ribbon high in the far sky (static colour band, slow wave; RM: still)
    const n = 40, pos = [], col = []; for (let i = 0; i <= n; i++) { const x = (i / n - 0.5) * 30000; pos.push(x, 0, 0, x, 1, 0); col.push(0.4, 1, 0.75, 0.2, 0.5, 1); }
    const ag = new T.BufferGeometry(); ag.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); ag.setAttribute("color", new T.Float32BufferAttribute(col, 3)); const idx = []; for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); ag.setIndex(idx);
    const aur = new T.Mesh(ag, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })); aur.frustumCulled = false; aur.visible = !!E.K.dark; G.add(aur); // daytime Vinter: ribbon reserved for a night variant (invisible = no draw)
    const base = ag.getAttribute("position").array.slice();
    return (t, camx, lo, cam, v) => { const x = wrapX(g.userData.bx, camx, g.userData.P); g.position.set(x, ridgeHeightAt(E.ridges[3], x) - 40, -g.userData.d);
      const P = ag.getAttribute("position"); for (let i = 0; i <= n; i++) { const w = Math.sin(i * 0.5 + t * 0.2) * 300; P.setXYZ(i * 2, base[i * 6] + camx, cam.position.y + 2300 + w, -7200); P.setXYZ(i * 2 + 1, base[i * 6] + camx, cam.position.y + 3300 + w * 1.3, -7200); } P.needsUpdate = true; }; },
  windmill(G, E) { const g = new T.Group(); G.add(g); g.userData = { P: 5200, d: 1480, bx: 600 }; const q = [];
    q.push(vcp(new T.CylinderGeometry(8, 14, 70, 8), trs(0, 35, 0), "#3A2A40"), vcp(cone(8), trs(0, 78, 0, 0, 0, 0, 11, 16, 11), "#2A1E30"));
    q.push(vcp(new T.BoxGeometry(46, 28, 30), trs(70, 14, 0), "#3E2C44"), vcp(new T.BoxGeometry(50, 4, 34), trs(70, 30, 0, 0, 0, 0.0), "#2A1E30"), vcp(cone(4), trs(70, 40, 0, 0, Math.PI / 4, 0, 34, 20, 26), "#2A1E30"));
    const lit = [vcp(new T.BoxGeometry(8, 8, 1), trs(62, 14, 15.6), "#FFD27A"), vcp(new T.BoxGeometry(8, 8, 1), trs(80, 14, 15.6), "#FFC060"), vcp(new T.BoxGeometry(5, 7, 1), trs(0, 50, 9), "#FFD27A")];
    g.add(new T.Mesh(merge(q), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }))); g.add(new T.Mesh(merge(lit), new T.MeshBasicMaterial({ vertexColors: true })));
    const bl = []; for (let i = 0; i < 4; i++) bl.push(vcp(new T.BoxGeometry(5, 46, 1), trs(Math.sin(i * Math.PI / 2) * 24, Math.cos(i * Math.PI / 2) * 24, 0, 0, 0, -i * Math.PI / 2), "#4A3650"));
    const blades = new T.Mesh(merge(bl), new T.MeshLambertMaterial({ vertexColors: true })); blades.position.set(0, 66, 14); g.add(blades);
    // owl post (the perch for the "owl" fauna kind with {post})
    const post = new T.Mesh(new T.CylinderGeometry(1.4, 1.6, 26, 5), new T.MeshLambertMaterial({ color: "#3A2420" })); G.add(post); E.post = post; E.postBx = 360; E.postD = 260;
    return (t, camx, lo) => { const x = wrapX(g.userData.bx, camx, g.userData.P); g.position.set(x, ridgeHeightAt(E.ridges[3], x) - 6, -g.userData.d); blades.rotation.z = -t * 0.6;
      const px = wrapX(E.postBx, camx, 2000); post.position.set(px, -708 + 13, -E.postD); E.postTop = [px, -708 + 26, -E.postD]; }; },
  /* PRES (t277u): Solnedgång harbour — low quay, two gantry cranes with a slowly swaying hook, container stacks, a moored
     freighter, warehouses with lit windows and a neon sign, a banded smokestack. Red aviation lights blink (reduced motion: steady). */
  harbor(G, E) { const g = new T.Group(); G.add(g); g.userData = { P: 5200, d: 1480, bx: 600 };
    const B = (w, h, d, x, y, z, col, ry, rz) => vcp(new T.BoxGeometry(w, h, d), trs(x, y, z, 0, ry || 0, rz || 0), col);
    const q = [], lit = [], cq = [], clit = [], rust = "#4A5A78", rustD = "#3A4660", steel = "#2E3448"; // cranes: steel blue (never the terracotta of the Solnedgång gates)
    q.push(B(1150, 8, 64, 0, 4, 0, "#3E3040"), B(1150, 1.6, 2, 0, 8.6, 31, "#9A8A78")); // quay deck + edge
    for (let i = -11; i <= 11; i++) q.push(B(3, 3, 3, i * 50, 9.5, 28, "#2A2630")); // bollards along the edge
    // containers (muted dusk colours)
    const cc = ["#3E6A72", "#8A4A3A", "#A8843A", "#3A4A6A", "#6A4A6A"]; let ci = 0;
    for (let cx = 0; cx < 4; cx++) for (let cz = 0; cz < 2; cz++) { const hN = 1 + ((cx * 7 + cz * 3) % 3); for (let h = 0; h < hN; h++) q.push(B(25, 10, 10.5, -360 + cx * 27, 13 + h * 10.2, -8 - cz * 11, cc[(ci++) % cc.length])); }
    // gantry cranes
    const crane = (x) => {
      for (const [lx, lz] of [[-16, -14], [16, -14], [-16, 14], [16, 14]]) cq.push(B(3.2, 92, 3.2, x + lx, 54, lz, rust));
      cq.push(B(38, 3, 3, x, 30, -14, rustD), B(38, 3, 3, x, 30, 14, rustD), B(3, 3, 30, x - 16, 30, 0, rustD), B(3, 3, 30, x + 16, 30, 0, rustD));
      cq.push(B(40, 7, 34, x, 103, 0, rust), B(5, 5, 150, x, 108, 40, rust), B(5, 4, 40, x, 108, -48, rustD), B(14, 10, 14, x, 113, -58, steel));
      cq.push(B(9, 7, 9, x + 7, 96, 26, "#C8A040"), B(1.2, 30, 1.2, x - 6, 123, 0, rustD), B(1.2, 30, 1.2, x + 6, 123, 0, rustD));
      clit.push(B(7, 4.5, 0.6, x + 7, 96.5, 30.6, "#FFE0A0"));
    };
    crane(-120); crane(90);
    // moored freighter in front of the quay
    q.push(B(230, 18, 34, -40, 2, 52, "#2E2434"), B(232, 3, 35, -40, 11.5, 52, "#8A3A30"), B(60, 22, 26, -120, 23, 52, "#D8CFC4"), B(26, 10, 22, -124, 39, 52, "#B8AFA4"), B(6, 26, 6, -100, 46, 52, "#2A1E2A"));
    q.push(vcp(new T.CylinderGeometry(1, 1, 1, 3), trs(78, 2, 52, 0, 0, -Math.PI / 2, 17, 34.2, 22), "#2E2434"));
    for (let i = 0; i < 5; i++) lit.push(B(3, 3, 0.6, -140 + i * 9, 26, 65.3, "#FFD27A"));
    for (let i = 0; i < 6; i++) q.push(B(24, 6, 1, -10 + i * 26, 15, 35.5, cc[i % cc.length])); // deck cargo row
    // warehouses
    for (let k = 0; k < 3; k++) { const x = 250 + k * 104, h = 32 + (k % 2) * 8, wall = k % 2 ? "#5A3E4A" : "#4E3646";
      q.push(B(96, h, 50, x, 8 + h / 2, -6, wall), vcp(new T.CylinderGeometry(1, 1, 1, 3), trs(x, 8 + h + 6, -6, -Math.PI / 2, 0, 0, 30, 50.4, 14), "#2E1E2C"));
      q.push(B(22, 18, 1, x - 26, 17, 19.4, "#2A1E2A"));
      for (let i = 0; i < 6; i++) lit.push(B(6, 4.2, 0.6, x - 34 + i * 13.6, 8 + h - 7, 19.6, i % 3 === 1 ? "#FFB860" : "#FFD27A")); }
    const neon = B(30, 7, 0.8, 354, 8 + 40 - 2, 19.8, "#FF6FA8"), neon2 = B(16, 5, 0.8, 250, 8 + 32 - 14, 19.8, "#6FE8E0");
    // smokestack + lighthouse beacon at the pier head
    q.push(vcp(cy(10), trs(560, 85, -20, 0, 0, 0, 7, 160, 7), "#6A3A34"), vcp(cy(10), trs(560, 120, -20, 0, 0, 0, 7.3, 7, 7.3), "#D8CFC4"), vcp(cy(10), trs(560, 145, -20, 0, 0, 0, 7.3, 7, 7.3), "#D8CFC4"));
    q.push(vcp(cy(8), trs(-560, 30, 20, 0, 0, 0, 6, 44, 7), "#D8CFC4"), vcp(cy(8), trs(-560, 30, 20, 0, 0, 0, 6.2, 6, 7.2), "#B04A3A"), vcp(cone(8), trs(-560, 60, 20, 0, 0, 0, 7, 8, 7), "#3A2A30"));
    lit.push(vcp(cy(8), trs(-560, 54.5, 20, 0, 0, 0, 4.4, 5, 4.4), "#FFE8A0"));
    g.add(new T.Mesh(merge(q), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    const litMat = new T.MeshBasicMaterial({ vertexColors: true }); g.add(new T.Mesh(merge(lit), litMat));
    // the tall part (cranes, hooks, aviation lights) is its own group = the gap-guard object (fades if it rises into a gap)
    const tall = new T.Group(); g.add(tall); tall.add(new T.Mesh(merge(cq), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }))); tall.add(new T.Mesh(merge(clit), new T.MeshBasicMaterial({ vertexColors: true }))); E.guardObj = tall;
    const neonMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }); const nm = new T.Mesh(merge([neon, neon2]), neonMat); g.add(nm);
    // aviation lights (crane tops + stack) and the swaying hooks
    const redMat = new T.MeshBasicMaterial({ color: "#FF3A2A" }), reds = [];
    for (const [x, y, z, par] of [[-120, 139, 0, tall], [90, 139, 0, tall], [560, 167, -20, g]]) { const m = new T.Mesh(new T.BoxGeometry(3.2, 3.2, 3.2), redMat); m.position.set(x, y, z); par.add(m); reds.push(m); }
    const hooks = [-120, 90].map((x, k) => { const h = new T.Group(); h.position.set(x, 106, 92 - k * 20); tall.add(h);
      h.add(new T.Mesh(merge([B(0.8, 46, 0.8, 0, -23, 0, "#2A2630"), B(5, 3, 3, 0, -47, 0, "#C8A040")]), new T.MeshLambertMaterial({ vertexColors: true }))); return h; });
    // mooring post for the perching gull
    const post = new T.Mesh(new T.CylinderGeometry(1.6, 1.8, 26, 6), new T.MeshLambertMaterial({ color: "#2A2630" })); G.add(post); E.post = post; E.postBx = 360; E.postD = 260;
    g.visible = false; E.harbor = g;
    return (t, camx, lo) => { const x = wrapX(g.userData.bx, camx, g.userData.P); g.position.set(x, ridgeHeightAt(E.ridges[3], x) - 6, -g.userData.d);
      const on = !t || Math.sin(t * 2.4) > -0.3; reds.forEach(m => { m.visible = on; }); // blink (reduced motion: steady) neonMat.opacity = t ? 0.86 + 0.12 * Math.sin(t * 7.3) * (Math.sin(t * 0.7) > 0.85 ? 1 : 0.2) : 0.95;
      hooks.forEach((h, k) => { h.rotation.x = Math.sin(t * 0.55 + k * 1.9) * 0.05; h.rotation.z = Math.sin(t * 0.4 + k) * 0.03; });
      const px = wrapX(E.postBx, camx, 2000); post.position.set(px, -708 + 13, -E.postD); E.postTop = [px, -708 + 26, -E.postD]; }; },
  floating(G, E) { const isl = [], g = new T.Group(); G.add(g); g.userData = { P: 6000, d: 1900, bx: 800 };
    const mk = (sx, sy) => merge([vcp(cone(7), trs(0, -sy * 0.5, 0, Math.PI, 0, 0, sx, sy, sx * 0.8), "#3A2C72"), vcp(new T.CylinderGeometry(sx, sx, 6, 7), trs(0, 3, 0, 0, 0, 0, 1, 1, 0.8), "#5A4AB0"), vcp(ico(0), trs(sx * 0.3, 14, 0, 0, 0, 0, sx * 0.35, 12, sx * 0.3), "#7FE8FF")]);
    for (const [x, y, s] of [[-260, 420, 70], [40, 560, 96], [300, 380, 60]]) { const m = new T.Mesh(mk(s, s * 1.3), new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: new T.Color("#1A1240") })); m.position.set(x, y, 0); g.add(m); isl.push({ m, y }); }
    const fallTex = canvasTex(32, 128, (x, w, h) => { x.fillStyle = "#9DF2FF"; x.fillRect(0, 0, w, h); const r = lcg(3); for (let i = 0; i < 40; i++) { x.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.9)" : "rgba(160,120,255,0.7)"; x.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2, 10 + Math.floor(r() * 30)); } });
    fallTex.wrapS = fallTex.wrapT = 1000; const fall = new T.Mesh(new T.PlaneGeometry(30, 520), new T.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.6, depthWrite: false })); fall.position.set(40, 300, 10); g.add(fall);
    return (t, camx, lo) => { const x = wrapX(g.userData.bx, camx, g.userData.P); g.position.set(x, ridgeHeightAt(E.ridges[3], x) - 40, -g.userData.d); isl.forEach((s, k) => s.m.position.y = s.y + Math.sin(t * 0.5 + k * 2) * 8); fallTex.offset.y = -(t * 0.5) % 1; }; }
};
/* gap guard: "nothing overlaps the gap" (WORLD_FLORA_FAUNA rule 1), enforced per frame in screen space.
   Gap rects come from the fg camera; kit objects are projected with the bg camera. Anything inside a gap (+ margin)
   fades out (fauna shrink, motes hide, set-pieces fade) and comes back once the gate has passed. Snow is weather and exempt. */
const GG = { rects: [], near: [], v: new T.Vector3(), stats: { checks: 0, hits: 0, hard: 0 } };
function gapRects(R, S) { const out = GG.rects; out.length = 0; const c = R.fgCam, v = GG.v, mx = 0.035, my = 0.02, lead = 0.05; // lead: extra margin on the left (gates scroll left), so the fade finishes before contact
  for (const ob of S.pipes) { if (ob.gapY == null || !ob.gap) continue; const w = ob.w || 78, top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
    v.set(ob.x, -top, 0).project(c); const x0 = v.x, y0 = v.y; v.set(ob.x + w, -bot, 0).project(c);
    out.push([Math.min(x0, v.x) - mx - lead, Math.max(x0, v.x) + mx, Math.min(y0, v.y) - my, Math.max(y0, v.y) + my]); }
  GG.near = out.map(r => [r[0] - 0.32, r[1] + 0.04, r[2] - 0.09, r[3] + 0.09]); // B-12 P2: approach zone – fade starts here (gates scroll left; the bg camera follows the bird vertically)
  GG.frameRects = out.map(r => r.slice()); GG.frameTime = S.time; return out; }
function ndcHit(x0, x1, y0, y1, near) { for (const r of (near ? GG.near || [] : GG.rects)) if (x1 > r[0] && x0 < r[1] && y1 > r[2] && y0 < r[3]) return true; return false; }
function inGap(cam, x, y, z, rad, near) { const v = GG.v.set(x, y, z).project(cam); if (v.z > 1) return false; const k = rad * 2 / Math.max(1, -z + 760) * 1.6; if (near) return ndcHit(v.x - k, v.x + k, v.y - k, v.y + k, true); GG.stats.checks++; const h = ndcHit(v.x - k, v.x + k, v.y - k, v.y + k); if (h) GG.stats.hits++; return h; }
function localBox(g) { if (g.userData.lb) return g.userData.lb; const a = g.getAttribute("position").array, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < a.length; i += 3) for (let j = 0; j < 3; j++) { b[j] = Math.min(b[j], a[i + j]); b[j + 3] = Math.max(b[j + 3], a[i + j]); } return (g.userData.lb = b); }
function boxInGap(cam, obj, pad, near) { pad = pad || 0; let x0 = 9, x1 = -9, y0 = 9, y1 = -9, any = false; // screen bbox of all meshes (local AABB corners → world → NDC); vendored THREE has no Box3
  obj.traverse(n => { if (!n.isMesh || (n !== obj && !n.visible)) return; /* root visibility is the guard's output, not an input */ const b = localBox(n.geometry); any = true;
    for (let i = 0; i < 8; i++) { GG.v.set(b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]).applyMatrix4(n.matrixWorld).project(cam); x0 = Math.min(x0, GG.v.x); x1 = Math.max(x1, GG.v.x); y0 = Math.min(y0, GG.v.y); y1 = Math.max(y1, GG.v.y); } });
  if (!any) return false; if (near) return ndcHit(x0 - pad, x1 + pad, y0 - pad * 0.5, y1 + pad * 0.5, true); GG.stats.checks++; const h = ndcHit(x0 - pad, x1 + pad, y0 - pad * 0.5, y1 + pad * 0.5); if (h) GG.stats.hits++; return h; }
function updateGVGapGuard(R, S) {
  if (!GV.built || !GV.guardMeshes || !GV.guardMeshes.length || !R.bgCam || !R.fgCam) return;
  gapRects(R, S); R.bgCam.updateMatrixWorld(true); GV.group.updateMatrixWorld(true);
  const t = S.time || 0, dt = Math.min(0.1, Math.max(0, t - (GV.guardTime == null ? t : GV.guardTime))); GV.guardTime = t;
  const fade = (cur, target) => cur + (target - cur) * Math.min(target < cur ? 0.45 : 0.12, dt * (target < cur ? 14 : 5));
  const local = new T.Matrix4(), world = new T.Matrix4(), pos = new T.Vector3(), rot = new T.Quaternion(), scale = new T.Vector3();
  let checked = 0, hits = 0, hardHides = 0;
  for (const mesh of GV.guardMeshes) {
    const gains = mesh.userData.gvGapFade || (mesh.userData.gvGapFade = []);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, local); world.copy(mesh.matrixWorld).multiply(local); world.decompose(pos, rot, scale);
      const rad = Math.max(2, Math.max(scale.x, scale.y, scale.z) * 0.72);
      const hard = inGap(R.bgCam, pos.x, pos.y, pos.z, rad, false);
      const soon = inGap(R.bgCam, pos.x, pos.y, pos.z, rad, true);
      let gain = gains[i] == null ? 1 : gains[i];
      if (hard) { if (gain > 0.02) hardHides++; gain = 0; hits++; }
      else gain = fade(gain, soon ? 0 : 1);
      gains[i] = gain; checked++;
      if (gain < 0.999) { local.decompose(pos, rot, scale); scale.multiplyScalar(Math.max(0.0001, gain)); local.compose(pos, rot, scale); mesh.setMatrixAt(i, local); }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  // B-13: waterfall cliff, stream, pool and reeds are fixed meshes. Fade each independently in the same screen-space gap guard.
  let staticChecked = 0, staticHits = 0;
  if (GV.guardStatic && GV.guardStatic.length) {
    GV.group.updateMatrixWorld(true);
    GV.guardStatic.forEach((obj, i) => {
      const hard = boxInGap(R.bgCam, obj, 0.025, false), soon = boxInGap(R.bgCam, obj, 0.025, true);
      let gain = GV.guardStaticGains[i] == null ? 1 : GV.guardStaticGains[i];
      if (hard) { gain = 0; staticHits++; } else gain = fade(gain, soon ? 0 : 1);
      GV.guardStaticGains[i] = gain; staticChecked++;
      obj.visible = gain > 0.005;
      obj.traverse(n => { if (!n.isMesh || !n.material) return;
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        for (const mat of mats) {
          if (mat.userData.gvGapBaseOpacity == null) { mat.userData.gvGapBaseOpacity = mat.opacity == null ? 1 : mat.opacity; mat.userData.gvGapBaseTransparent = !!mat.transparent; }
          const baseOpacity = mat.userData.gvGapBaseOpacity, transparent = mat.userData.gvGapBaseTransparent || gain < 0.999;
          if (mat.transparent !== transparent) { mat.transparent = transparent; mat.needsUpdate = true; }
          mat.opacity = baseOpacity * gain;
        }
      });
    });
  }
  // Foreground pollen motes are Points rather than InstancedMesh; apply the same gap fade per point.
  let moteChecked = 0, moteHits = 0;
  if (GV.moteP && GV.motes) {
    const mp = GV.moteP.geometry.getAttribute("position"), ma = GV.moteP.geometry.getAttribute("color");
    for (let i = 0; i < mp.count; i++) {
      const m = GV.motes[i], x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i);
      const hard = inGap(R.bgCam, x, y, z, 3, false), soon = inGap(R.bgCam, x, y, z, 3, true);
      let gain = m.gapFade == null ? 1 : m.gapFade;
      if (hard) { gain = 0; moteHits++; } else gain = fade(gain, soon ? 0 : 1);
      m.gapFade = gain; ma.setW(i, ma.getW(i) * gain); moteChecked++;
    }
    ma.needsUpdate = true;
  }
  GV.guardStats = { checked, hits, hardHides, staticChecked, staticHits, moteChecked, moteHits, gaps: GG.rects.length, approachRects: GG.near.length };
}
function auditGVGap(R, S) {
  if (!GV.built || !GV.guardMeshes || !S) return null;
  gapRects(R, S); R.bgCam.updateMatrixWorld(true); GV.group.updateMatrixWorld(true);
  const local = new T.Matrix4(), world = new T.Matrix4(), pos = new T.Vector3(), rot = new T.Quaternion(), scale = new T.Vector3();
  let checked = 0, viol = 0; const what = [];
  for (const mesh of GV.guardMeshes) for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, local); world.copy(mesh.matrixWorld).multiply(local); world.decompose(pos, rot, scale);
    if (Math.max(scale.x, scale.y, scale.z) < 0.05) continue;
    checked++; const rad = Math.max(2, Math.max(scale.x, scale.y, scale.z) * 0.72);
    if (inGap(R.bgCam, pos.x, pos.y, pos.z, rad, false)) { viol++; if (what.length < 12) what.push((mesh.name || mesh.type) + ":" + i); }
  }
  // Waterfall set-piece is intentionally exempt from the gap guard (same policy as distant trees/mountains).
  const staticChecked = 0;
  let moteChecked = 0;
  if (GV.moteP && GV.motes) { const mp = GV.moteP.geometry.getAttribute("position"), ma = GV.moteP.geometry.getAttribute("color");
    for (let i = 0; i < mp.count; i++) if (ma.getW(i) > 0.05) { moteChecked++; if (inGap(R.bgCam, mp.getX(i), mp.getY(i), mp.getZ(i), 3, false)) { viol++; if (what.length < 12) what.push("pollen:" + i); } } }
  return { world: "Green Valley", checked, staticChecked, moteChecked, viol, what, guard: GV.guardStats, gaps: GG.rects.length };
}
function gapAudit() { const R = window.Render3D && Render3D._R; if (!R) return null; const S = R.lastView, cam = R.bgCam; if (!S) return null; if (GV.applied && GV.built && (S.worldKey === "meadow" || S.world && S.world.key === "meadow")) return auditGVGap(R, S); const E = KIT.cur; if (!E) return null; // B-11: audit reads the last render view, not the live S cam.updateMatrixWorld();
  const keep = GG.stats.checks, keepH = GG.stats.hits, simT = S.time, frT = GG.frameTime;
  // audit the frame that was actually drawn: its own gap rects (S may have advanced a step after the last draw), minus the guard margins
  GG.rects = (GG.frameRects || []).map(r => [r[0] + 0.085, r[1] - 0.035, r[2] + 0.02, r[3] - 0.02]);
  let checked = 0, viol = 0; const what = []; const m4 = new T.Matrix4(), pp = new T.Vector3(), qq = new T.Quaternion(), ss = new T.Vector3();
  for (const F of E.fauna) { if (!F.m.visible) continue; for (let k = 0; k < F.m.count; k++) { F.m.getMatrixAt(k, m4); m4.decompose(pp, qq, ss); if (ss.x < 0.05) continue; checked++; if (inGap(cam, pp.x, pp.y, pp.z, 6 * ss.x)) { viol++; what.push(F.kind + ":" + k + ":" + ss.x.toFixed(2)); } } }
  if (E.setG && E.setG.visible && (E.setFade == null || E.setFade > 0.05)) { checked++; if (boxInGap(cam, E.setG)) { viol++; what.push("set:" + (E.setFade || 1).toFixed(2)); } }
  if (E.moteKind !== "snow") { const mp = E.moteP.geometry.getAttribute("position"), ma = E.moteP.geometry.getAttribute("color"); for (let k = 0; k < mp.count; k++) { const y = mp.getY(k); if (y < -5e4 || (ma && ma.getW(k) < 0.05)) continue; checked++; if (inGap(cam, mp.getX(k), y, mp.getZ(k), 1)) { viol++; what.push("mote"); } } }
  GG.stats.checks = keep; GG.stats.hits = keepH; return { world: E.key, checked, viol, what, simAhead: +(simT - frT).toFixed(4), gaps: GG.rects.length, guardChecks: GG.stats.checks, guardHits: GG.stats.hits }; }
function updateKit(R, S, o, E) {
  const K = E.K, cam = R.bgCam, camx = cam.position.x, t = o.rm ? 0 : (S.time || 0), v = R.view, DC = 760, gy = S.H - S.groundH, lo = R.quality === "low";
  const visW = d => v.viewW * (DC + d) / DC; gapRects(R, S); const dt = Math.min(0.1, Math.max(0, (S.time || 0) - (E.tPrev == null ? (S.time || 0) : E.tPrev))); E.tPrev = S.time || 0; const fade = (cur, tgt) => cur + (tgt - cur) * Math.min(tgt < cur ? 0.45 : 0.12, dt * (tgt < cur ? 14 : 5)); // B-12 P2: out over ~0.3 s inside the approach zone, back in gently (also with reduced motion: a fade is not motion); per-frame step capped so a slow frame cannot turn a fade into a pop
  const guard = (g, hard, soon) => { g = g == null ? 1 : g; if (hard && g > 0.02) { GG.stats.hard++; return 0; } return fade(g, soon ? 0 : 1); }; // safety rule kept: anything still visible inside the gap margin is hidden at once
  placeRidges(E.ridges, E.haze, camx, S, R, visW);
  if (E.hills) { const fm = KIT.floorMat || (R.world && R.world.groundPlane && R.world.groundPlane.material); E.hills(camx, gy, lo, fm && fm.color); } // gfx2
  const CL = window.R3D_ENV && R3D_ENV.clearings ? R3D_ENV.clearings(E.key, camx) : null;
  const kCleared = (tr, x) => { if (!CL) return false; for (const c of CL) { if (Math.abs(x - c[0]) >= c[1]) continue; if (Math.abs(tr.d - c[2]) < (c[3] || 320)) return true; if (c[4] && tr.d < c[2] && c[2] - tr.d < c[4]) return true; } return false; };
  if (window.R3D_VEG && R3D_VEG.setTime) R3D_VEG.setTime(t, o.rm ? 0 : windSway());
  let aoN = 0; const sunLong = E.key === "sunset";
  for (const sp in E.trees) { const { m, mTrunk, list } = E.trees[sp]; let n = 0;
    for (const tr of list) { if (lo && tr.c > 0.6) continue; const L = tr.L, x = wrapX(tr.bx, camx, L ? L.userData.P : 3600), base = L ? ridgeHeightAt(L, x) - 6 : -gy;
      if (kCleared(tr, x)) { _q.identity(); _p.set(0, -1e5, 0); _s.setScalar(0.0001); _m.compose(_p, _q, _s); m.setMatrixAt(n, _m); if (mTrunk) mTrunk.setMatrixAt(n, _m); if (E.contactAO && aoN < E.aoMax) E.contactAO.setMatrixAt(aoN++, _m); n++; continue; }
      _e.set(0, tr.ph, RIGID[tr.sp] ? 0 : tr.lean); _q.setFromEuler(_e); _p.set(x, base, -tr.d); _s.setScalar(tr.s); _m.compose(_p, _q, _s);
      m.setMatrixAt(n, _m); if (tr.tint) _c0.copy(tr.tint); else _c0.setScalar(0.90 + tr.c * 0.18); m.setColorAt(n, _c0.multiply(todTint(S)));
      if (mTrunk) { mTrunk.setMatrixAt(n, _m); mTrunk.setColorAt(n, _c0.setScalar(0.94).multiply(todTint(S))); }
      if (E.contactAO && aoN < E.aoMax) { _q.identity(); _p.set(x + (sunLong ? 16 * tr.s : 5 * tr.s), base + 4, -tr.d); _s.set((sunLong ? 56 : 42) * tr.s, 1, (sunLong ? 26 : 30) * tr.s); _m.compose(_p, _q, _s); E.contactAO.setMatrixAt(aoN++, _m); }
      n++; }
    m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    if (mTrunk) { mTrunk.count = n; mTrunk.instanceMatrix.needsUpdate = true; mTrunk.instanceColor.needsUpdate = true; } }
  if (E.contactAO) { E.contactAO.count = aoN; E.contactAO.instanceMatrix.needsUpdate = true; }
  if (E.horizonForest) { let hn = 0; for (let hi = 0; hi < E.horizonItems.length; hi++) { if (lo && hi % 2) continue; const it = E.horizonItems[hi], x = wrapX(it.bx, camx, it.L.userData.P), base = ridgeHeightAt(it.L, x) - 18; _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, base, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); E.horizonForest.setMatrixAt(hn++, _m); } E.horizonForest.count = hn; E.horizonForest.instanceMatrix.needsUpdate = true; }
  if (E.rockForm) { let rn = 0; for (let ri = 0; ri < E.rockFormItems.length; ri++) { if (lo && ri % 2) continue; const it = E.rockFormItems[ri], x = wrapX(it.bx, camx, it.floating ? 5600 : 3600), bob = it.floating ? Math.sin(t * 0.65 + it.ph) * 14 : 0; _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, -gy + it.yOff + bob, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); E.rockForm.setMatrixAt(rn++, _m); } E.rockForm.count = rn; E.rockForm.instanceMatrix.needsUpdate = true; }
  if (E.stumps) { let sn = 0; for (let si = 0; si < E.stumpItems.length; si++) { if (lo && si % 2) continue; const it = E.stumpItems[si], x = wrapX(it.bx, camx, 3600); _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, -gy - 1, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); E.stumps.setMatrixAt(sn++, _m); } E.stumps.count = sn; E.stumps.instanceMatrix.needsUpdate = true; }
  if (E.feathers) E.feathers.update(t, camx, gy, visW, o.rm);
  if (E.waterfalls) E.waterfalls.update(t, camx, ridgeHeightAt, wrapX, o.rm);
  if (E.heatShimmer) E.heatShimmer.update(camx, gy, visW);
  if (E.cabinBody && E.cabinGlow && E.cabinItems) { const showC = !lo; E.cabinBody.visible = showC; E.cabinGlow.visible = showC; if (showC) { for (let ci = 0; ci < E.cabinItems.length; ci++) { const it = E.cabinItems[ci], x = wrapX(it.bx, camx, it.L.userData.P), base = ridgeHeightAt(it.L, x) - 18; _e.set(0, it.r, 0); _q.setFromEuler(_e); _p.set(x, base, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s); E.cabinBody.setMatrixAt(ci, _m); E.cabinGlow.setMatrixAt(ci, _m); } E.cabinBody.count = E.cabinItems.length; E.cabinGlow.count = E.cabinItems.length; E.cabinBody.instanceMatrix.needsUpdate = true; E.cabinGlow.instanceMatrix.needsUpdate = true; } }
  for (const Gc of E.ground) { if (lo && Gc.lowDrop) { Gc.m.visible = false; continue; } Gc.m.visible = true; let n = 0;
    Gc.items.forEach((g, k) => { if (lo && k % 2) return; const x = wrapX(g.bx, camx, 3600); _e.set(0, g.r, Gc.sway ? Math.sin(t * 1.5 + g.ph) * 0.1 : 0); _q.setFromEuler(_e); _p.set(x, -gy, -g.d); _s.setScalar(g.s); _m.compose(_p, _q, _s); Gc.m.setMatrixAt(n++, _m); });
    Gc.m.count = n; Gc.m.instanceMatrix.needsUpdate = true; }
  cam.updateMatrixWorld(); // fresh view matrix for the gap guard projections
  for (const F of E.fauna) { const n = lo ? F.nLo : F.n; F.m.visible = n > 0; if (!n) continue;
    for (let k = 0; k < n; k++) { const a = F.items[k]; let x, y, z = -a.d, rx = 0, ry = 0, rz = 0, sc = 1;
      if (F.kind === "flyer") { x = wrapX(a.bx + t * a.v * a.dir + Math.sin(t * 0.4 + a.ph) * 40, camx, F.P.small ? 1500 : visW(a.d) + 600); y = -gy + a.y + Math.sin(t * 1.2 + a.ph) * (F.P.small ? 5 : 12); ry = a.dir > 0 ? 0 : Math.PI; rx = Math.sin(t * (F.P.small ? 30 : 9) + a.ph) * 0.5; sc = F.P.small ? 0.9 : 1.4; }
      else if (F.kind === "walker") { x = wrapX(a.bx + t * a.v * a.dir, camx, 2000); y = -gy; ry = a.dir > 0 ? 0 : Math.PI; rz = Math.sin(t * 4 + a.ph) * 0.03; }
      else if (F.kind === "crab") { x = wrapX(a.bx + Math.sin(t * 0.7 + a.ph) * 30, camx, 1600); y = -gy; ry = Math.PI / 2; rz = Math.sin(t * 9 + a.ph) * 0.05; }
      else if (F.kind === "grazer") { x = wrapX(a.bx, camx, 2600); y = ridgeHeightAt(E.ridges[4], x) - 10; rz = (t * 0.25 + a.ph) % 1 < 0.55 ? -0.12 : 0.02; }
      else if (F.kind === "hopper") { x = wrapX(a.bx + t * (F.P.small ? 4 : 10) * a.dir, camx, 1600); const hop = Math.abs(Math.sin(t * (F.P.small ? 5 : 3.2) + a.ph)); y = -gy + hop * (F.P.small ? 3 : 7); ry = a.dir > 0 ? 0 : Math.PI; rz = (hop - 0.5) * 0.3; sc = F.P.small ? 1.2 : 1.1; }
      else if (F.kind === "perch") { if (F.P.post && E.postTop) { [x, y, z] = E.postTop; } else { const tr = E.trees[F.P.tree] && E.trees[F.P.tree].list.find(q => q.L === E.ridges[4]); if (!tr) { x = 1e6; y = 0; } else { x = wrapX(tr.bx, camx, tr.L.userData.P * 0.5); y = ridgeHeightAt(tr.L, x) - 6 + 21 * tr.s; z = -tr.d + 2; sc = tr.s; } }
        ry = Math.sin(t * 0.3 + a.ph) > 0.6 ? 0.8 : 0; }
      else if (F.kind === "bat") { x = wrapX(a.bx + Math.sin(t * 0.8 + a.ph) * 120 + t * 20, camx, visW(a.d) + 600); y = -gy + a.y + Math.sin(t * 2.3 + a.ph) * 30; rx = Math.sin(t * 16 + a.ph) * 0.7; sc = 1.6; }
      else if (F.kind === "flock") { x = wrapX(a.bx - t * a.v + k * 40, camx, visW(a.d) + 800); y = cam.position.y + a.y * (DC + a.d) / DC * 0.5 + (k % 2) * 30; rx = Math.sin(t * 4 + k) * 0.4; sc = 2.2; }
      else if (F.kind === "floater") { x = wrapX(a.bx + t * 3, camx, visW(a.d) + 600); y = -gy + a.y + Math.sin(t * 0.6 + a.ph) * 20; sc = 2 + Math.sin(t * 1.4 + a.ph) * 0.1; }
      else if (F.kind === "jumper") { const L = E.lagoon; const cyc = ((t * 0.35 + a.ph) % 1); x = L ? L.position.x - 200 + k * 140 + cyc * 40 : 1e6; const j = cyc < 0.3 ? Math.sin(cyc / 0.3 * Math.PI) : 0; y = (L ? L.position.y : 0) + j * 30 - 4; z = (L ? L.position.z : 0) + 30; rz = (0.15 - cyc) * 6 * (j > 0 ? 1 : 0); sc = 0.001 + 2 * sstep(j / 0.9); } // B-12 P2: grows out of the water over the rise instead of popping to full size
      { const hard = inGap(cam, x, y, z, 14 * sc); a.g = guard(a.g, hard, hard || inGap(cam, x, y, z, 14 * sc, true)); } sc *= a.g < 0.02 ? 0.0001 : a.g;
      _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.setScalar(sc); _m.compose(_p, _q, _s); F.m.setMatrixAt(k, _m); }
    F.m.count = n; F.m.instanceMatrix.needsUpdate = true; }
  _q.identity();
  E.set(t, camx, lo, cam, v);
  if (E.setG) { E.G.updateMatrixWorld(true); // whole kit group: the set-piece's parent was positioned this frame
    { const hard = boxInGap(cam, E.setG, 0.08); E.setFade = guard(E.setFade, hard, hard || boxInGap(cam, E.setG, 0.08, true)); } const f = E.setFade; // B-12 P2: fades out in the approach zone; instant hide only as fallback
    E.setG.visible = f > 0.02; E.setG.traverse(n => { const m = n.material; if (!m) return; if (m.userData.op0 == null) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; } const tr = m.userData.tr0 || f < 0.98; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = m.userData.op0 * f; }); }
  const puffs = [[0, 0, 70, 30], [-55, -8, 44, 22], [58, -6, 48, 24], [10, 18, 42, 22], [-20, 10, 36, 18]];
  E.cloudItems.forEach((c, k) => { const x = wrapX(c.bx - t * c.v * 3, camx, visW(c.d) + 1600); for (let j = 0; j < 5; j++) { const p = puffs[j]; _p.set(x + p[0] * c.s, -gy + c.y + p[1] * c.s, -c.d); _s.set(p[2] * c.s, p[3] * c.s, p[2] * 0.5 * c.s); _m.compose(_p, _q, _s); E.clouds.setMatrixAt(k * 5 + j, _m); } });
  E.clouds.instanceMatrix.needsUpdate = true;
  const mp = E.moteP.geometry.getAttribute("position"), ma = E.moteP.geometry.getAttribute("color"), mk = E.moteKind, mn = lo ? E.moteLo : E.motes.length;
  E.motes.forEach((m, k) => { if (k >= mn) { mp.setXYZ(k, 0, -1e5, 0); ma.setW(k, 0); return; } let x, y, u, ba = 1; const span = moteSpan(visW, m.d), fr = q => q - Math.floor(q);
    if (mk === "snow") { x = wrapX(m.bx + Math.sin(t * 0.85 + m.ph) * 18 - t * 38, camx, span); u = (m.y + t * 26) / 700; y = -gy + 700 - 700 * fr(u); ba = bandA(u); }
    else if (mk === "fireflies") { x = wrapX(m.bx + Math.sin(t * 0.5 + m.ph) * 30, camx, span); y = -gy + 10 + (m.y % 160) + Math.sin(t * 0.9 + m.ph) * 10; }
    else if (mk === "sparkle") { x = wrapX(m.bx + Math.sin(t * 0.3 + m.ph) * 20, camx, span); u = (m.y + t * 6) / 220; y = -gy + 10 + 220 * fr(u); ba = bandA(u); }
    else { x = wrapX(m.bx - t * 14 + Math.sin(t + m.ph) * 10, camx, span); u = (m.y - t * 10 + 6000) / 200; y = -gy + 14 + 200 * fr(u); ba = bandA(u); }
    if (mk !== "snow") { const hard = inGap(cam, x, y, -m.d, 3); m.g = guard(m.g, hard, hard || inGap(cam, x, y, -m.d, 3, true)); } else m.g = 1;
    mp.setXYZ(k, x, y, -m.d); ma.setW(k, ba * m.g); });
  mp.needsUpdate = true; ma.needsUpdate = true;
  if (mk === "fireflies" || mk === "sparkle") E.moteP.material.opacity = o.rm ? 0.75 : 0.55 + 0.3 * Math.abs(Math.sin(t * 1.7));
}

/* ============================================================
   3c. SKY LIFE (premium pass, Martin t221u "levande världar"): one Points draw per scene with a soft sprite –
   meadow dandelion fluff, tropic petals, winter flakes, sunset embers, magic wisps – drifting through the mid sky
   at background depth. Same gap guard as the motes (fades before a gate opening, hidden inside it); low tier halves
   the count; reduced motion freezes it (t = 0). Background scene only: never the gameplay plane, never the sim.
   ============================================================ */
const SKY = { built: false, cfg: {
  meadow: { col: "#FFFDF2", n: 46, size: 6, kind: "rise", a: 0.75 },
  tropic: { col: "#FFC2DA", n: 40, size: 6, kind: "flutter", a: 0.8 },
  winter: { col: "#FFFFFF", n: 54, size: 7, kind: "fall", a: 0.85 },
  sunset: { col: "#FFC870", n: 40, size: 6, kind: "ember", a: 0.85 },
  magic:  { col: "#A8F4FF", n: 48, size: 7, kind: "wisp", a: 0.9 } } };
function buildSky(R) {
  const N = 60, rnd = lcg(0x5C11FE), pos = new Float32Array(N * 3), col = new Float32Array(N * 4).fill(1);
  SKY.pts = []; for (let i = 0; i < N; i++) SKY.pts.push({ bx: rnd() * 2400, y: rnd(), d: 260 + rnd() * 700, ph: rnd() * 6.283, s: 0.6 + rnd() * 0.8, g: 1 });
  const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(pos, 3)); geo.setAttribute("color", new T.BufferAttribute(col, 4));
  const tex = canvasTex(32, 32, (x, w, h) => { const g = x.createRadialGradient(16, 16, 1, 16, 16, 16); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.8)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  SKY.mat = new T.PointsMaterial({ color: "#FFFFFF", map: tex, size: 6, sizeAttenuation: false, transparent: true, depthWrite: false, vertexColors: true, opacity: 0.8, blending: T.AdditiveBlending });
  SKY.P = new T.Points(geo, SKY.mat); SKY.P.frustumCulled = false; SKY.P.name = "sky-life"; R.bg.add(SKY.P); SKY.built = true;
}
function updateSky(R, S, o) {
  const key = R.worldKey, C = SKY.cfg[key]; if (!C) { if (SKY.P) SKY.P.visible = false; return; }
  if (!SKY.built) buildSky(R);
  const P = SKY.P, cam = R.bgCam, camx = cam.position.x, t = o.rm ? 0 : (S.time || 0), v = R.view, DC = 760, gy = S.H - S.groundH, lo = R.quality === "low";
  const n = lo ? C.n >> 1 : C.n, visW = d => v.viewW * (DC + d) / DC;
  if (SKY.key !== key) { SKY.key = key; SKY.mat.color.set(C.col); SKY.mat.size = C.size; SKY.mat.opacity = C.a; SKY.mat.blending = key === "winter" || key === "meadow" ? T.NormalBlending : T.AdditiveBlending; SKY.mat.needsUpdate = true; }
  P.visible = true; gapRects(R, S); cam.updateMatrixWorld(true);
  const pa = P.geometry.getAttribute("position"), ca = P.geometry.getAttribute("color"), fr = q => q - Math.floor(q);
  const H0 = -gy + 140, HS = 760; // sky band above the treeline at background depth
  for (let k = 0; k < SKY.pts.length; k++) {
    const m = SKY.pts[k]; if (k >= n) { pa.setXYZ(k, 0, -1e5, 0); ca.setW(k, 0); continue; }
    const span = Math.max(1800, visW(m.d) + 500); let x, u, sway = 0;
    if (C.kind === "fall") { u = 1 - fr(m.y + t * 0.038 * m.s); sway = Math.sin(t * 0.9 + m.ph) * 28; x = wrapX(m.bx + sway - t * 34, camx, span); }
    else if (C.kind === "rise") { u = fr(m.y + t * 0.012 * m.s); sway = Math.sin(t * 0.6 + m.ph) * 34; x = wrapX(m.bx + sway - t * 18, camx, span); }
    else if (C.kind === "flutter") { u = 1 - fr(m.y + t * 0.02 * m.s); sway = Math.sin(t * 1.6 + m.ph) * 22; x = wrapX(m.bx + sway - t * 24, camx, span); }
    else if (C.kind === "ember") { u = fr(m.y + t * 0.025 * m.s); sway = Math.sin(t * 1.1 + m.ph) * 16; x = wrapX(m.bx + sway - t * 8, camx, span); }
    else { u = fr(m.y + t * 0.008 * m.s); sway = Math.sin(t * 0.5 + m.ph) * 40; x = wrapX(m.bx + sway, camx, span); }
    const y = H0 + HS * u, z = -m.d;
    const hard = inGap(cam, x, y, z, 5), soon = hard || inGap(cam, x, y, z, 5, true);
    m.g = hard ? 0 : m.g + ((soon ? 0 : 1) - m.g) * 0.12;
    const tw = C.kind === "ember" || C.kind === "wisp" ? 0.55 + 0.45 * Math.sin(t * 2.2 + m.ph * 3) : 0.85 + 0.15 * Math.sin(t + m.ph);
    pa.setXYZ(k, x, y, z); ca.setW(k, bandA(u) * m.g * tw * (0.55 + 0.45 * m.s));
  }
  pa.needsUpdate = true; ca.needsUpdate = true;
}

/* ============================================================
   4. PENDULUM in 3D (render-only; positions from OBSTACLES.pendulum.bob(ob), the function collide() uses)
   ============================================================ */
const PEN = { pool: [], used: new WeakMap() };
const OBLIQUE_K = Math.sqrt(1 + 0.14 * 0.14 + 0.12 * 0.12); // sphere silhouette stretch under the oblique projection
function newPend(R) {
  const g = new T.Group(); R.fg.add(g);
  const plate = withHull(new T.BoxGeometry(1, 1, 1), lam("#3D4C5C"), 0.0, g); plate.h.visible = false;
  const plateHull = new T.Mesh(new T.BoxGeometry(1, 1, 1), basic("#1A1433", { side: T.BackSide })); g.add(plateHull);
  const chain = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 6), lam("#8A99AA")); g.add(chain);
  const chainHull = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 6), basic("#1A1433", { side: T.BackSide })); g.add(chainHull);
  const links = new T.InstancedMesh(new T.SphereGeometry(1, 6, 4), basic("#2B2118"), 5); links.frustumCulled = false; g.add(links);
  const ball = new T.Group(); g.add(ball);
  // iron ball with a danger band (always lethal ⇒ reserved danger red + white core line), ink hull
  const bp = [part(new T.SphereGeometry(1, 18, 12), null, "#E8763A")];
  bp.push(part(new T.CylinderGeometry(1.012, 1.012, 0.26, 18), null, "#FF3B5C")); bp.push(part(new T.CylinderGeometry(1.02, 1.02, 0.07, 18), null, "#FFFFFF"));
  for (const zz of [1, -1]) bp.push(part(new T.ConeGeometry(0.16, 0.34, 5), trs(0, 0, zz * 0.98, zz * Math.PI / 2, 0, 0), "#2B2118"));
  const ballGeo = merge(bp);
  const bm = new T.Mesh(ballGeo, vc("lam")); ball.add(bm);
  const bh = new T.Mesh(ballGeo, hullMat(0.17)); ball.add(bh);
  const e = { g, plate: plate.m, plateHull, chain, chainHull, links, ball, used: false };
  PEN.pool.push(e); return e;
}
function orient(m, ax, ay, bx, by, r) { const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); m.position.set((ax + bx) / 2, (ay + by) / 2, 0); m.rotation.set(0, 0, Math.atan2(dy, dx) - Math.PI / 2); m.scale.set(r, L, r); }
function updatePend(R, S) {
  const O = window.OBSTACLES && window.OBSTACLES.pendulum; if (!O) return;
  for (const e of PEN.pool) e.used = false;
  const v = R.view; PEN.last = [];
  for (const ob of S.pipes) {
    if (ob.fam !== "pendulum") continue;
    if (ob.x > S.W + v.offX + 140 || ob.x + ob.w < -v.offX - 140) continue;
    let e = PEN.pool.find(q => !q.used) || newPend(R); e.used = true; e.g.visible = true;
    const b = O.bob(ob), cx = ob.x + ob.w / 2, topY = 0;
    e.plate.position.set(cx, -(topY + 6), 0); e.plate.scale.set(32, 12, 22); e.plateHull.position.copy(e.plate.position); e.plateHull.scale.set(35, 15, 24);
    orient(e.chain, cx, -(topY + 12), b.x, -b.y, 1.6); orient(e.chainHull, cx, -(topY + 12), b.x, -b.y, 3.0);
    for (let k = 1; k < 5; k++) { const u = k / 5; _p.set(cx + (b.x - cx) * u, -((topY + 12) + (b.y - topY - 12) * u), 2); _q.identity(); _s.setScalar(2.6); _m.compose(_p, _q, _s); e.links.setMatrixAt(k - 1, _m); }
    e.links.count = 4; e.links.instanceMatrix.needsUpdate = true;
    // the 2D ball is a 16 px disc; the 3D silhouette (core + 0.17 ink hull) is compensated for the oblique stretch
    const rCore = ob.bobR / (1.17 * OBLIQUE_K);
    e.ball.position.set(b.x, -b.y, 0); e.ball.scale.setScalar(rCore); e.ball.rotation.set(Math.PI / 2, 0, -(ob.t || 0) * 0.8);
    PEN.last.push({ ob, e, b, rCore });
  }
  for (const e of PEN.pool) if (!e.used) e.g.visible = false;
}
/* ============================================================
   B-14 · ROTORSAW in 3D (render-only; position/phase read from obstacle state)
   The original collision and timing functions in obstacles.js remain authoritative.
   ============================================================ */
const BLADE = { pool: [], byObstacle: new WeakMap() };
function radialGeometry(innerR, outerR, segments, isRing) {
  const a = [];
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0), y0 = Math.sin(a0), x1 = Math.cos(a1), y1 = Math.sin(a1);
    if (isRing) a.push(innerR*x0,innerR*y0,0, outerR*x0,outerR*y0,0, outerR*x1,outerR*y1,0,
      innerR*x0,innerR*y0,0, outerR*x1,outerR*y1,0, innerR*x1,innerR*y1,0);
    else a.push(0,0,0, outerR*x0,outerR*y0,0, outerR*x1,outerR*y1,0);
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
function gearGeometry(innerR, outerR, teeth) {
  const a = [], n = teeth * 4;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const q0 = i % 4, q1 = (i + 1) % 4, r0 = q0 === 0 || q0 === 3 ? outerR : innerR, r1 = q1 === 0 || q1 === 3 ? outerR : innerR;
    a.push(0,0,0, Math.cos(a0)*r0,Math.sin(a0)*r0,0, Math.cos(a1)*r1,Math.sin(a1)*r1,0);
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
function newBlade(R) {
  const g = new T.Group(); g.name = "obstacle:blade"; R.fg.add(g);
  const shaftBack = new T.Mesh(new T.BoxGeometry(1, 1, 1), basic(INK)); g.add(shaftBack);
  const shaft = new T.Mesh(new T.BoxGeometry(1, 1, 1), lam("#75879A")); g.add(shaft);
  const capTop = new T.Mesh(new T.BoxGeometry(1, 1, 1), lam("#46596B")); g.add(capTop);
  const capBottom = new T.Mesh(new T.BoxGeometry(1, 1, 1), lam("#46596B")); g.add(capBottom);
  const saw = new T.Group(); g.add(saw);
  const shadow = new T.Mesh(new T.SphereGeometry(1, 24, 12), basic(INK)); shadow.scale.set(27, 27, 0.8); saw.add(shadow);
  const face = new T.Mesh(new T.SphereGeometry(1, 24, 12), lam("#8798A9")); face.position.z = 0.5; face.scale.set(23, 23, 0.8); saw.add(face);
  const teeth = new T.Mesh(gearGeometry(20, 27, 10), lam("#DDE5EC", { side: T.DoubleSide })); teeth.position.z = 1.4; saw.add(teeth);
  const teethInk = new T.Mesh(gearGeometry(20, 27, 10), basic(INK, { side: T.DoubleSide })); teethInk.position.z = 1.0; teethInk.scale.setScalar(1.04); saw.add(teethInk);
  const hub = new T.Mesh(new T.SphereGeometry(1, 20, 10), lam("#F15B55")); hub.position.z = 2.3; hub.scale.set(7.5, 7.5, 1.0); saw.add(hub);
  const hubCore = new T.Mesh(new T.SphereGeometry(1, 16, 8), basic("#FFF4DC")); hubCore.position.z = 2.7; hubCore.scale.set(3, 3, 0.8); saw.add(hubCore);
  const warning = new T.Mesh(radialGeometry(29, 32, 48, true), new T.MeshBasicMaterial({ color: "#FF5364", transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide }));
  warning.position.z = -1; g.add(warning);
  const e = { g, shaftBack, shaft, capTop, capBottom, saw, warning, used: false };
  BLADE.pool.push(e); return e;
}
function updateBlades(R, S) {
  const O = window.OBSTACLES && window.OBSTACLES.blade; if (!O) return;
  for (const e of BLADE.pool) e.used = false;
  const v = R.view;
  for (const ob of S.pipes) {
    if (ob.fam !== "blade") continue;
    if (ob.x > S.W + v.offX + 140 || ob.x + ob.w < -v.offX - 140) continue;
    let e = BLADE.byObstacle.get(ob);
    if (!e || e.used) { e = BLADE.pool.find(q => !q.used) || newBlade(R); BLADE.byObstacle.set(ob, e); }
    e.used = true; e.g.visible = true;
    const cx = ob.x + ob.w / 2, cy = ob.by == null ? ob.gapY : ob.by;
    const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
    e.shaftBack.position.set(cx, -(top + bot) / 2, 1); e.shaftBack.scale.set(10, ob.gap + 8, 3);
    e.shaft.position.set(cx, -(top + bot) / 2, 2); e.shaft.scale.set(5.5, ob.gap - 8, 3);
    e.capTop.position.set(cx, -top, 3); e.capTop.scale.set(16, 8, 5);
    e.capBottom.position.set(cx, -bot, 3); e.capBottom.scale.set(16, 8, 5);
    // Match the visible 3D blade to the source obstacle radius and the 2D silhouette (bladeR + 4).
    // The hit test remains authoritative in obstacles.js; this is render-only sizing.
    const bladeScale = Math.max(0.1, ((Number.isFinite(ob.bladeR) ? ob.bladeR : 18) + 4) / 27);
    e.saw.position.set(cx, -cy, 13); e.saw.rotation.z = ob.spin || 0; e.saw.scale.setScalar(bladeScale);
    const pulse = 0.32 + 0.2 * (0.5 + 0.5 * Math.sin((S.time || 0) * 6 + (ob.ph || 0)));
    e.warning.position.set(cx, -cy, 10); e.warning.scale.setScalar(bladeScale); e.warning.material.opacity = pulse;
    e.warning.visible = true;
  }
  for (const e of BLADE.pool) if (!e.used) e.g.visible = false;
}
let _blade2d = null;
function muteBlade2D(on) { const O = window.OBSTACLES && window.OBSTACLES.blade; if (!O) return;
  if (!_blade2d) _blade2d = O.draw;
  O.draw = on ? function (c, ob, S) { if (!(window.__R3D && window.__R3D.active) || !STUDIO.installed) return _blade2d.call(this, c, ob, S); } : _blade2d; }

let _pend2d = null;
function mutePendulum2D(on) { const O = window.OBSTACLES && window.OBSTACLES.pendulum; if (!O) return;
  if (!_pend2d) _pend2d = O.draw;
  O.draw = on ? function (c, ob, S) { if (!(window.__R3D && window.__R3D.active) || !STUDIO.installed) return _pend2d.call(this, c, ob, S); } : _pend2d; }

/* ============================================================
   B-14 · LASER BARRIER in 3D (render-only; phase from OBSTACLES.laser.phase)
   Existing warning durations and collision checks remain in obstacles.js.
   ============================================================ */
const LASER = { pool: [], byObstacle: new WeakMap() };
function triangleGeometry(r) {
  const a = [0,r,0, -r,-r,0, r,-r,0];
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
function newLaser(R) {
  const g = new T.Group(); g.name = "obstacle:laser"; R.fg.add(g);
  const housings = [], lenses = [];
  for (let i = 0; i < 4; i++) {
    const h = new T.Mesh(new T.BoxGeometry(1,1,1), lam("#596B7A")); g.add(h); housings.push(h);
    const l = new T.Mesh(new T.SphereGeometry(1, 12, 8), new T.MeshBasicMaterial({ color: "#7A8A9A" })); g.add(l); lenses.push(l);
  }
  const glow = new T.Mesh(new T.BoxGeometry(1,1,1), new T.MeshBasicMaterial({ color:"#FF404F", transparent:true, opacity:0.18, depthWrite:false })); glow.name="laser:glow"; g.add(glow);
  const beam = new T.Mesh(new T.BoxGeometry(1,1,1), new T.MeshBasicMaterial({ color:"#FF3B5C", transparent:true, opacity:0.95, depthWrite:false })); beam.name="laser:beam"; g.add(beam);
  const core = new T.Mesh(new T.BoxGeometry(1,1,1), new T.MeshBasicMaterial({ color:"#FFF4DC", transparent:true, opacity:0.78, depthWrite:false })); g.add(core);
  const warning = new T.Mesh(triangleGeometry(9), new T.MeshBasicMaterial({ color:"#FFB830", side:T.DoubleSide })); warning.name="laser:warning"; g.add(warning);
  const warningBar = new T.Mesh(new T.BoxGeometry(1,1,1), basic(INK)); g.add(warningBar);
  const warningDot = new T.Mesh(new T.SphereGeometry(1, 10, 8), basic(INK)); g.add(warningDot);
  const dots = [];
  for (let i = 0; i < 7; i++) { const d = new T.Mesh(new T.SphereGeometry(1, 8, 6), basic("#FF7777")); g.add(d); dots.push(d); }
  const e = { g, housings, lenses, glow, beam, core, warning, warningBar, warningDot, dots, used:false };
  LASER.pool.push(e); return e;
}
function updateLasers(R, S) {
  const O = window.OBSTACLES && window.OBSTACLES.laser; if (!O) return;
  for (const e of LASER.pool) e.used = false;
  const v = R.view;
  for (const ob of S.pipes) {
    if (ob.fam !== "laser") continue;
    if (ob.x > S.W + v.offX + 140 || ob.x + ob.w < -v.offX - 140) continue;
    let e = LASER.byObstacle.get(ob);
    if (!e || e.used) { e = LASER.pool.find(q => !q.used) || newLaser(R); LASER.byObstacle.set(ob, e); }
    e.used = true; e.g.visible = true;
    const x0 = ob.x, x1 = ob.x + ob.w, top = ob.gapY - ob.gap/2, bot = ob.gapY + ob.gap/2;
    const lensPos = [[x0-1,top-15],[x1+1,top-15],[x0-1,bot+15],[x1+1,bot+15]];
    for (let i = 0; i < 4; i++) {
      const [x,y] = lensPos[i], h=e.housings[i], l=e.lenses[i];
      h.position.set(x,-y,14); h.scale.set(14,30,9);
      l.position.set(x,-y,19); l.scale.set(5.2,5.2,2.8);
    }
    const ph = O.phase(ob), cx=(x0+x1)/2, cy=-ob.beamOff;
    e.glow.position.set(cx,cy,15); e.beam.position.set(cx,cy,18); e.core.position.set(cx,cy,20);
    e.glow.scale.set(ob.w,24,2); e.beam.scale.set(ob.w,ph === "on" ? 7 : 4,2); e.core.scale.set(ob.w,1.4,1.2);
    const warnBlink = Math.sin((S.time || 0) * 18) > 0;
    e.glow.visible = ph !== "off"; e.beam.visible = ph !== "off"; e.core.visible = ph === "on";
    e.warning.visible = ph === "warn"; e.warning.position.set(cx, cy + 19, 21); e.warning.scale.setScalar(warnBlink ? 1 : 0.78);
    e.warningBar.visible = ph === "warn"; e.warningBar.position.set(cx,cy+18,22); e.warningBar.scale.set(2,7,1);
    e.warningDot.visible = ph === "warn"; e.warningDot.position.set(cx,cy+9,22); e.warningDot.scale.setScalar(1.4);
    e.glow.material.opacity = ph === "warn" ? (warnBlink ? 0.32 : 0.1) : 0.2;
    e.beam.material.color.set(ph === "warn" ? "#FFB830" : "#FF3B5C");
    e.glow.material.color.set(ph === "warn" ? "#FFB830" : "#FF404F");
    e.lenses.forEach(l => l.material.color.set(ph === "on" ? "#FF3B5C" : ph === "warn" ? "#FFB830" : "#7A8A9A"));
    for (let i=0;i<e.dots.length;i++) {
      const d=e.dots[i]; d.visible = ph === "off"; d.position.set(x0 + 8 + i * ((ob.w - 16) / 6), cy, 18); d.scale.setScalar(1.8);
    }
  }
  for (const e of LASER.pool) if (!e.used) e.g.visible = false;
}
let _laser2d = null;
function muteLaser2D(on) { const O = window.OBSTACLES && window.OBSTACLES.laser; if (!O) return;
  if (!_laser2d) _laser2d = O.draw;
  O.draw = on ? function (c, ob, S) { if (!(window.__R3D && window.__R3D.active) || !STUDIO.installed) return _laser2d.call(this, c, ob, S); } : _laser2d; }

/* ============================================================
   B-14 · FALLING ROCK in 3D (render-only; rockRect/state from OBSTACLES.rock)
   Warning timing, fall trajectory and collisions remain in the original simulation.
   ============================================================ */
const ROCK = { pool: [], byObstacle: new WeakMap() };
function newRock(R) {
  const g = new T.Group(); g.name = "obstacle:rock"; R.fg.add(g);
  const hull = new T.Mesh(new T.IcosahedronGeometry(1,0), basic(INK, { side:T.BackSide })); g.add(hull);
  const stone = new T.Mesh(new T.IcosahedronGeometry(1,0), new T.MeshLambertMaterial({ color:"#A99A86", flatShading:true, transparent:true })); g.add(stone);
  const facets = [];
  for (let i=0;i<3;i++) { const f=new T.Mesh(new T.IcosahedronGeometry(1,0), new T.MeshLambertMaterial({ color:i===0?"#C7B69E":i===1?"#7B746A":"#D9C9AD", flatShading:true, transparent:true })); g.add(f); facets.push(f); }
  const column = new T.Mesh(new T.BoxGeometry(1,1,1), basic("#FFCF3F", { transparent:true, opacity:0.42, depthWrite:false })); g.add(column);
  const arrows=[];
  for(let i=0;i<4;i++){const a=new T.Mesh(new T.ConeGeometry(1,1,3),basic("#FFCF3F",{transparent:true,opacity:0.8}));g.add(a);arrows.push(a);}
  const warn = new T.Mesh(triangleGeometry(12), basic("#FFCF3F", { side:T.DoubleSide })); g.add(warn);
  const warnBar = new T.Mesh(new T.BoxGeometry(1,1,1), basic(INK)); g.add(warnBar);
  const warnDot = new T.Mesh(new T.SphereGeometry(1,8,6), basic(INK)); g.add(warnDot);
  const dust=[];
  for(let i=0;i<3;i++){const d=new T.Mesh(new T.SphereGeometry(1,10,6),new T.MeshLambertMaterial({color:"#C6B39A",transparent:true,depthWrite:false}));g.add(d);dust.push(d);}
  const e={g,hull,stone,facets,column,arrows,warn,warnBar,warnDot,dust,used:false};ROCK.pool.push(e);return e;
}
function updateRocks(R,S){
  const O=window.OBSTACLES&&window.OBSTACLES.rock;if(!O)return;
  for(const e of ROCK.pool)e.used=false;
  const v=R.view, gy=S.H-S.groundH;
  for(const ob of S.pipes){
    if(ob.fam!=="rock")continue;
    if(ob.x>S.W+v.offX+140||ob.x+ob.w< -v.offX-140)continue;
    let e=ROCK.byObstacle.get(ob);if(!e||e.used){e=ROCK.pool.find(q=>!q.used)||newRock(R);ROCK.byObstacle.set(ob,e);}e.used=true;e.g.visible=ob.state!=="gone";
    if(!e.g.visible)continue;
    const rr=O.rockRect(ob),cx=rr.x+rr.w/2,cy=rr.y+rr.h/2;
    const warn=ob.state==="warn"&&!!ob.warnOn, falling=ob.state==="fall", resting=ob.state==="rest";
    const ghostY=ob.gapY-ob.gap/2-ob.rockH-6, drawY=warn?ghostY:rr.y;
    const alpha=warn?0.48:resting?Math.max(0,1-(ob.tRest||0)/0.45):1;
    e.stone.position.set(cx,-(drawY+rr.h/2),17);e.stone.scale.set(rr.w/2,rr.h/2,rr.w*0.34);e.stone.material.opacity=alpha;
    e.hull.position.copy(e.stone.position);e.hull.scale.copy(e.stone.scale).multiplyScalar(1.12);e.hull.visible=alpha>0.02;
    for(let i=0;i<e.facets.length;i++){
      const f=e.facets[i],ang=[-0.7,1.8,2.8][i],sc=[0.24,0.18,0.14][i];
      f.position.set(cx+Math.cos(ang)*rr.w*0.22,-(drawY+rr.h*0.5+Math.sin(ang)*rr.h*0.2),18.4+i*0.1);
      f.scale.set(rr.w*sc,rr.h*sc,rr.w*0.08);f.rotation.z=ang;f.material.opacity=alpha*0.86;
    }
    e.column.visible=warn;e.column.position.set(cx,-(ob.gapY+ob.gap/2)/2,10);e.column.scale.set(3,Math.max(0,ob.gapY+ob.gap/2),1);
    const drop=(S.time||0)*90%44;
    for(let i=0;i<e.arrows.length;i++){const a=e.arrows[i];a.visible=warn;a.position.set(cx,-(42+drop+i*44),12);a.scale.set(7,10,1);a.rotation.z=Math.PI;}
    const blink=Math.sin((S.time||0)*14)>0;
    e.warn.visible=warn;e.warn.position.set(cx,-Math.max(30,ghostY-28),20);e.warn.scale.setScalar(blink?1:0.65);
    e.warnBar.visible=warn;e.warnBar.position.set(cx,-Math.max(30,ghostY-29)+1,21);e.warnBar.scale.set(2,9,1);
    e.warnDot.visible=warn;e.warnDot.position.set(cx,-Math.max(30,ghostY-22),21);e.warnDot.scale.setScalar(1.5);
    const landed=resting&&(ob.tRest||0)<0.25;
    for(let i=0;i<e.dust.length;i++){const d=e.dust[i];d.visible=landed;d.position.set(cx+(i-1)*18,-(rr.y+rr.h+3),13+i);d.scale.set(10+i*2,4+i,1);d.material.opacity=0.6*(1-(ob.tRest||0)/0.25);}
  }
  for(const e of ROCK.pool)if(!e.used)e.g.visible=false;
}
let _rock2d=null;
function muteRock2D(on){const O=window.OBSTACLES&&window.OBSTACLES.rock;if(!O)return;if(!_rock2d)_rock2d=O.draw;
  O.draw=on?function(c,ob,S){if(!(window.__R3D&&window.__R3D.active)||!STUDIO.installed)return _rock2d.call(this,c,ob,S);}:_rock2d;}

/* ============================================================
   install: wrap the render3d.js step table
   ============================================================ */
/* ============================================================
   B-14 · WIND TUNNEL in 3D (render-only; reads dir/time, never accel)
   Wind force remains in the shared simulation; this only replaces the 2D artwork.
   ============================================================ */
const WIND = { pool: [], byObstacle: new WeakMap() };
function newWindArrow(color) {
  const g=new T.Group();
  const back=new T.Mesh(new T.BoxGeometry(1,1,1),basic(INK));g.add(back);
  const shaft=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color}));g.add(shaft);
  const headBack=new T.Mesh(triangleGeometry(6.6),basic(INK,{side:T.DoubleSide}));g.add(headBack);
  const head=new T.Mesh(triangleGeometry(5),new T.MeshBasicMaterial({color,side:T.DoubleSide}));g.add(head);
  return {g,back,shaft,headBack,head};
}
function pennantGeometry() {
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute([0,0,0,12,2,0,19,7,0,11,12,0],3));
  g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g;
}
function newWind(R) {
  const g=new T.Group();g.name="obstacle:wind";R.fg.add(g);const posts=[];
  for(let i=0;i<2;i++){const h=new T.Mesh(new T.BoxGeometry(1,1,1),lam("#7E91A4"));g.add(h);const outline=new T.Mesh(new T.BoxGeometry(1,1,1),basic(INK));g.add(outline);posts.push({h,outline});}
  const flags=[];
  for(let i=0;i<2;i++){const pole=new T.Mesh(new T.BoxGeometry(1,1,1),lam("#3D4C5C"));g.add(pole);const cloth=new T.Mesh(pennantGeometry(),lam("#3FA9E0",{side:T.DoubleSide}));g.add(cloth);flags.push({pole,cloth});}
  const arrows=[];for(let i=0;i<5;i++){const a=newWindArrow("#3FA9E0");g.add(a.g);arrows.push(a);}
  const e={g,posts,flags,arrows,used:false};WIND.pool.push(e);return e;
}
function updateWinds(R,S){
  for(const e of WIND.pool)e.used=false;const v=R.view,gy=S.H-S.groundH;
  for(const ob of S.pipes){
    if(ob.fam!=="wind")continue;if(ob.x>S.W+v.offX+140||ob.x+ob.w< -v.offX-140)continue;
    let e=WIND.byObstacle.get(ob);if(!e||e.used){e=WIND.pool.find(q=>!q.used)||newWind(R);WIND.byObstacle.set(ob,e);}e.used=true;e.g.visible=true;
    const dir=ob.dir<0?-1:1, cx=ob.x+ob.w/2;
    // Audit 1.0: NO solid posts — replace with a single diegetic ground vent (updraft) or sky wind-crown (downdraft)
    const color = dir < 0 ? "#3FD9A8" : "#F2A33A";
    for(let i=0;i<2;i++){const p=e.posts[i];p.h.visible=(i===0);p.outline.visible=false;
      if(i===0){p.h.material.color.set(color);p.h.position.set(cx, dir<0 ? -(gy-5) : -46, 6);p.h.scale.set(ob.w*0.82, 8, 18);}
      const f=e.flags[i];f.pole.visible=false;f.cloth.visible=false;}
    for(let i=0;i<5;i++){const a=e.arrows[i],x=ob.x+18+(i/4)*(ob.w-36),flow=(((S.time||0)*(165+i*24)+(ob.ph||0)*60)%(gy-80)),y=dir<0?gy-40-flow:60+flow;
      a.g.visible=true;a.g.position.set(x+Math.sin((S.time||0)*4+i)*6,-y,16);a.g.rotation.z=dir<0?0:Math.PI;
      a.back.position.set(0,-6,-0.6);a.back.scale.set(6.4,27,1.2);
      a.shaft.position.set(0,-6,0);a.shaft.scale.set(3,24,1.5);
      a.head.position.set(0,8,0.5);a.headBack.position.set(0,8,-0.1);a.headBack.scale.setScalar(1.24);
      a.shaft.material.color.set(color);a.head.material.color.set(color);}
  }
  for(const e of WIND.pool)if(!e.used)e.g.visible=false;
}
let _wind2d=null;
function muteWind2D(on){const O=window.OBSTACLES&&window.OBSTACLES.wind;if(!O)return;if(!_wind2d)_wind2d=O.draw;
  O.draw=on?function(c,ob,S){if(!(window.__R3D&&window.__R3D.active)||!STUDIO.installed)return _wind2d.call(this,c,ob,S);}:_wind2d;}

function install(API) {
  const R = API._R, H = API._H; STUDIO.api = API;
  const orig = Object.assign({}, H);
  // bird: replace rig with the swift (pose inputs identical)
  H.updateBird = function (S, o) {
    const B = o.bird, planId = BIRD_PLAN[B.palId] || "tornisA", gear = (GEAR_PRESETS[CFG.gear] || []).slice();
    STUDIO.lastBirdIn = { pal: B.pal, palId: B.palId }; // read-only QA/export hook (Blender pipeline)
    if (B.hat && ITEMS[B.hat] && !gear.some(g => ITEMS[g].slot === ITEMS[B.hat].slot)) gear.push(B.hat);
    // Species pass: only Tornseglare wears the signature palette scarf by default; other species show their own neck/plumage
    // unless the player equipped a scarf cosmetic (presentation only).
    const swiftPlan = planId === "tornisA" || planId === "glod" || planId === "frost";
    let defScarf = null; try { const c = ((window.ECON && ECON.COSMETICS && ECON.COSMETICS.scarf) || []).find(d => d.id === "coral"); defScarf = c && c.col; } catch (e) {}
    const starterScarf = !B.scarf || (B.scarf === defScarf && !B.scarf2);
    const scarfCol = swiftPlan ? (B.scarf || B.pal[5]) : (starterScarf ? null : B.scarf);
    const key = B.pal.join(",") + "|" + planId + "|" + gear.join(",") + "|" + (scarfCol || "-") + "|" + (B.scarf2 || "");
    if (!R.sbird || R.sbird.key !== key) {
      if (R.sbird) { R.fg.remove(R.sbird.root); R.sbird.root.traverse(n => { if (n.geometry) n.geometry.dispose(); }); }
      if (R.bird && R.bird.root.parent) R.bird.root.parent.remove(R.bird.root);
      const b = makeSwift(B.pal, planId); b.key = key;
      if (scarfCol) buildScarfInto(b, scarfCol, B.scarf2);
      for (const id of gear) equipItem(b, id);
      R.fg.add(b.root); b.root.position.set(B.x, -B.y, 0); b.root.scale.setScalar(B.scale * (b.vis ? b.vis.play : 1)); bakeBird(b); R.sbird = b; for (const h of b.hulls) h.visible = true;
      STUDIO.bird = b;
    }
    const b = R.sbird, t = S.time || 0;
    for (const h of b.hulls) h.visible = true;
    b.root.position.set(B.x, -B.y, 0); b.root.scale.setScalar(B.scale * (b.vis ? b.vis.play : 1)); b.root.rotation.set(0, 0, -B.rot);
    poseSwift(b, B, t, o.rm);
    b.rig.position.y = b.flyBob || 0; b.rig.rotation.z = b.flyPitch || 0; // B-12 body bob/pitch on the inner rig: the bird root stays exactly on the sim position (D5), visual only
    const gy = S.H - S.groundH, hF = Math.max(0, Math.min(1, 1 - (gy - B.y) / 500));
    R.shadow.visible = !B.menu && hF > 0.02; R.shadow.position.set(B.x, -gy + 0.5, 22); R.shadow.scale.set(30 - 20 * hF, 0.2, 7); R.shadow.material.opacity = 0.22 * hF;
    // Team Top 3: Translucent glowing 3D Ghost Bird (PB or Friend challenge, zero collision)
    try {
      const G = S.ghost;
      if (G && !B.menu && (S.state === "playing" || S.state === "countdown")) {
        if (!R.gbird) {
          // Single-draw-call merged 3D swift silhouette for the translucent ghost bird (+1 draw call total)
          const gParts = [
            part(new T.SphereGeometry(1, 10, 8), trs(0, 0, 0, 0, 0, 0, 15, 9.5, 9.5), "#ffffff"),
            part(new T.SphereGeometry(1, 8, 6), trs(11, 4.5, 0, 0, 0, 0, 7.5, 6.8, 6.8), "#ffffff"),
            part(new T.ConeGeometry(3.2, 10, 6), trs(20, 4, 0, 0, 0, -Math.PI / 2), "#ffffff"),
            part(new T.ConeGeometry(5.5, 16, 4), trs(-16, 1, 0, 0, 0, Math.PI / 2 + 0.15), "#ffffff"),
            part(new T.BoxGeometry(12, 2.2, 26), trs(-1, 3, 0, 0, 0, -0.18), "#ffffff")
          ];
          const gGeo = merge(gParts);
          const gMat = new T.MeshBasicMaterial({
            color: 0xbfefff, transparent: true, opacity: 0.44, depthWrite: false,
            blending: T.AdditiveBlending, fog: false
          });
          const gMesh = new T.Mesh(gGeo, gMat);
          gMesh.renderOrder = 4;
          const root = new T.Group();
          root.add(gMesh);
          R.fg.add(root);
          R.gbird = { root, mesh: gMesh, _gMat: gMat, vis: { play: 1 } };
        }
        const gb = R.gbird;
        gb.root.visible = true;
        gb._gMat.color.setHex(G.isFriend ? 0x67e8f9 : 0xdbeafe);
        gb._gMat.opacity = (G.isFriend ? 0.48 : 0.36) + (o.rm ? 0 : 0.05 * Math.sin(t * 5));
        gb.root.position.set(B.x - 10, -G.y, -18);
        const gScale = B.scale * (gb.vis ? gb.vis.play : 1) * 0.96;
        gb.root.scale.setScalar(gScale);
        const gRot = Math.max(-0.55, Math.min(0.7, (G.vy || 0) * 0.0014));
        gb.root.rotation.set(0, 0, -gRot);
        if (gb.mesh) gb.mesh.scale.set(1, 1 + (o.rm ? 0 : 0.08 * Math.sin(t * 14)), 1 + (o.rm ? 0 : 0.12 * Math.cos(t * 14)));
      } else if (R.gbird) {
        R.gbird.root.visible = false;
      }
    } catch (e) {}
  };
  // Green Valley world for the meadow levels; every other world keeps the feat/3d world unchanged
  H.setWorldPalette = function (key) {
    const was = R.worldKey, bgT = R.bg.background, ours = bgT === GV.sky || Object.values(KIT.built).some(E => E.sky === bgT);
    if (was !== key && ours) R.bg.background = null; orig.setWorldPalette(key);
    const kit = !!KITS[key], gv = key === "meadow", stamp = key + (gv ? ":gv" : kit ? ":kit" : ":base");
    if (was === key && STUDIO.envStamp === stamp) return; STUDIO.envStamp = stamp;
    const W = R.world; GV.applied = gv;
    if (gv && !GV.built) buildGV(R);
    if (GV.group) GV.group.visible = gv;
    if (kit && !KIT.built[key]) buildKit(R, key);
    for (const k in KIT.built) KIT.built[k].G.visible = k === key; KIT.cur = kit ? KIT.built[key] : null;
    const ours2 = gv || kit;
    for (const k of ["mount", "caps", "hills", "trunks", "canopy", "pine1", "pine2", "clouds"]) if (W[k]) W[k].visible = ours2 ? false : W[k].visible;
    if (!ours2) { const P = API._lib.palFor(key); W.caps.visible = !!P.snow; const round = P.tree === "round"; W.trunks.visible = W.canopy.visible = round; W.pine1.visible = W.pine2.visible = !round; W.mount.visible = W.hills.visible = W.clouds.visible = true; }
    GV.sunPos0 = GV.sunPos0 || W.sunL.position.clone(); GV.sunInt0 = GV.sunInt0 == null ? W.sunL.intensity : GV.sunInt0;
    if (GV.gpMat0 && !kit) W.groundPlane.material = GV.gpMat0;
    if (gv) { R.bg.background = GV.sky; R.bg.fog.color.set("#E0E4D4"); R.bg.fog.near = 1400; R.bg.fog.far = 9500;
      GV.floorMat = GV.floorMat || groundMat("meadow"); W.groundPlane.material = GV.floorMat;
      W.groundPlane.material.color.set("#5A7A3C"); W.sun.material.color.set("#FFE6A0"); W.glow.material.color.set("#FFD890");
      W.hemi.color.set("#FFE8C8"); W.hemi.groundColor.set("#6A8A48"); W.sunL.color.set("#FFE2B0"); W.sunL.intensity = 2.35;
      W.sunL.position.set(-0.48, 0.72, 0.56); // synced with fgSun upper-left-front key
      R.fgHemi.color.set("#FFEAD0"); R.fgHemi.groundColor.set("#6E8F4A"); R.fgSun.color.set("#FFE2B8"); }
    else if (kit) { const K = KITS[key], E = KIT.cur; R.bg.background = E.sky; R.bg.fog.color.set(K.fog[0]); R.bg.fog.near = K.fog[1]; R.bg.fog.far = K.fog[2];
      GV.gpMat0 = GV.gpMat0 || W.groundPlane.material; KIT.floors = KIT.floors || {}; KIT.floors[key] = KIT.floors[key] || groundMat(key); KIT.floorMat = KIT.floors[key]; KIT.floorMat.color.set(K.floor); W.groundPlane.material = KIT.floorMat; /* own material: the shared lam cache entry is recoloured every frame by the 2D ground strip */ W.hemi.color.set(K.hemi[0]); W.hemi.groundColor.set(K.hemi[1]); W.sunL.color.set(K.sun[0]); W.sunL.intensity = K.sun[1]; W.sunL.position.set(...K.key); }
    else { R.bg.fog.near = 900; R.bg.fog.far = 11000; W.sunL.position.copy(GV.sunPos0); W.sunL.intensity = GV.sunInt0; }
  };
  H.updateWorld = function (S, o) { orig.updateWorld(S, o); if (GV.applied && GV.built) updateGV(R, S, o); else if (KIT.cur) updateKit(R, S, o, KIT.cur); try { updateSky(R, S, o); } catch (e) { STUDIO.skyErr = String(e && e.message || e); } };
  H.after = function (S, o) { updatePend(R, S); updateBlades(R, S); updateLasers(R, S); updateRocks(R, S); updateWinds(R, S); };
  mutePendulum2D(true); muteBlade2D(true); muteLaser2D(true); muteRock2D(true); muteWind2D(true);
  // restore the 2D painter if the 3D path falls back
  const d0 = API.dispose; API.dispose = function () { mutePendulum2D(false); muteBlade2D(false); muteLaser2D(false); muteRock2D(false); muteWind2D(false); return d0.apply(this, arguments); };
  STUDIO.installed = true;
}
/* r2.2 bird mesh budget (≤ 12 meshes incl. ink hulls, any gear): bake equipment into the body / wing / tail meshes.
   Only the propeller (spins) and the scarf tails (bend) stay separate. Item extents are recorded before baking for QA. */
function bakeBird(b) {
  b.root.updateMatrixWorld(true); b.preBake = itemBoundsOf(b);
  const into = (host, test) => { // host = {g, m, h} from withHull; collects meshes under the bird matching test
    const hostInv = new T.Matrix4().copy(host.m.matrixWorld).invert(), add = [], kill = [];
    b.root.traverse(n => { if (!n.isMesh || n.userData.hull || n === host.m || !test(n)) return;
      const g = n.geometry.clone(), M = new T.Matrix4().multiplyMatrices(hostInv, n.matrixWorld); g.applyMatrix4(M); if (M.determinant() < 0) flipWinding(g);
      if (!g.getAttribute("color")) { const c = n.material.color || new T.Color(1, 1, 1), k = g.getAttribute("position").count, a = new Float32Array(k * 3); for (let i = 0; i < k; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute("color", new T.BufferAttribute(a, 3)); }
      add.push(g); let grp = n.parent; kill.push(grp.name && (grp.name.startsWith("item:") || grp.name === "") && grp !== host.g ? grp : n); });
    if (!add.length) return;
    const old = host.m.geometry, ng = merge([old.clone(), ...add]); host.m.geometry = ng; host.h.geometry = ng; old.dispose();
    for (const k of kill) if (k.parent) { k.parent.remove(k); k.traverse(q => { if (q.geometry && q.geometry !== ng) q.geometry.dispose(); }); }
  };
  const under = (n, o) => { let p = n; while (p) { if (p === o) return true; p = p.parent; } return false; };
  const W = [b.parts.wingL, b.parts.wingR], tailG = b.parts.tail, scT = b.root.getObjectByName("scarfTails");
  const spinning = n => { let p = n; while (p) { if (p.name === "item:propeller") return true; p = p.parent; } return false; };
  const host = o => { const g = o.children.find(c => c.isGroup && c.children.some(m => m.isMesh && !m.userData.hull)) || o; const m = g.children.find(c => c.isMesh && !c.userData.hull), h = g.children.find(c => c.userData.hull); return { g, m, h }; };
  if (!b.fw) for (const w of W) { const wg = w.children[0]; into(host(wg), n => under(n, w)); } // B-12b feather wing: wing items stay on their forearm socket (not baked)
  into(host(tailG), n => under(n, tailG));
  const bodyHost = b.parts.body; into(bodyHost, n => !(b.parts.shape && under(n, b.parts.shape)) && !(b.fw && under(n, b.fw.group)) && !W.some(w => under(n, w)) && !under(n, tailG) && !(scT && under(n, scT)) && !spinning(n) && !b.parts.eyes.some(e => under(n, e)));
  const pr = b.root.getObjectByName("item:propeller"); if (pr) pr.children.filter(c => c.userData.hull).forEach(h => pr.remove(h)); // spinning prop: no ink hull (keeps any preset ≤ 12 meshes)
  b.hulls = collectHulls(b.root);
}
function itemBoundsOf(b) { const API = STUDIO.api; if (!API) return []; const L = API._lib, out = [];
  b.root.traverse(n => { if (n.name && n.name.startsWith("item:") || n.name === "scarf") { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    n.traverse(m => { if (!m.isMesh || m.userData.hull) return; const pos = m.geometry.getAttribute("position"); for (let i = 0; i < pos.count; i += 3) { const p = new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); const q = L.toGame(p.x, p.y, p.z); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } });
    out.push({ item: n.name, w: +(x1 - x0).toFixed(1), h: +(y1 - y0).toFixed(1), x0: +x0.toFixed(1), y0: +y0.toFixed(1) }); } });
  return out; }
function buildScarfInto(b, col, col2) { const s = buildScarf(b, col, col2); b.sockets.neck.add(s); b.hulls.push(...collectHulls(s)); }
function collectHulls(o) { const a = []; o.traverse(n => { if (n.userData.hull) a.push(n); }); return a; }

/* ---------- QA helpers (read-only) ---------- */
function pendBounds() {
  const API = STUDIO.api; if (!API || !PEN.last) return [];
  const L = API._lib, out = [];
  for (const { ob, e, b } of PEN.last) { e.ball.updateMatrixWorld(true);
    // project the hull silhouette: sample the sphere surface (radius 1.11 in ball space) and take the max extent
    let rMax = 0; const c = L.toGame(e.ball.position.x, e.ball.position.y, 0);
    for (let i = 0; i < 400; i++) { const u = Math.acos(2 * ((i + 0.5) / 400) - 1), a = i * 2.39996; const p = new T.Vector3(Math.sin(u) * Math.cos(a) * 1.17, Math.sin(u) * Math.sin(a) * 1.17, Math.cos(u) * 1.17).applyMatrix4(e.ball.matrixWorld);
      const q = L.toGame(p.x, p.y, p.z); rMax = Math.max(rMax, Math.hypot(q[0] - c[0], q[1] - c[1])); }
    out.push({ ballX2d: b.x, ballY2d: b.y, cx3d: c[0], cy3d: c[1], r2d: ob.bobR, r3d: rMax, hitR: ob.bobR - 3 }); }
  return out;
}
function itemBounds() { const b = STUDIO.bird; return b ? (b.preBake || []) : []; } // extents recorded just before baking (rest pose)

const STUDIO = window.R3D_STUDIO = { VERSION, CFG, PLANS, BIRD_PLAN, visScale, speciesParts, ITEMS, GEAR_PRESETS, install, makeSwift, equipItem, buildScarf: buildScarfInto, poseSwift, triCount, meshCount, FLIGHT_BASE, FLIGHT_BIRD, flightParams, strokeAt, FW_PLANS, FW_P, buildFeatherWings, poseFeather, poseScarfTails, fwTable,
  pendBounds, itemBounds, GV, PEN, KIT, KITS, GG, gapAudit, wingOutline, active: true };
})();
