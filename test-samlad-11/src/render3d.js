/* ============================================================
   DIPWING — src/render3d.js  (3D PROTOTYPE renderer, branch feat/3d, NOT default)
   Lazy-loaded only when the 3D render path is selected (?render=3d or the 3D prototype build).
   Needs window.THREE_R3D (src/three-r3d.js, vendored three.js subset, MIT).

   CONTRACT (merge criterion): this file is a pure VIEW of the game state.
   - It never writes to S, never calls the game RNG, never touches storage, input or timing.
   - Physics, collisions and the Director stay 2D in the logical 480×800 field.
   - The gameplay layer is drawn with an OBLIQUE PARALLEL projection: the gameplay plane z = 0 maps 1:1 to the
     2D canvas transform, and every gate box is "silhouette-compensated" so its on-screen outline equals the 2D
     gate rectangle exactly (see placeExact). Depth shows as visible top and left faces, never as a shifted edge.
   - The world behind the gameplay plane is a separate PERSPECTIVE scene (real parallax, fog, light).
   ============================================================ */
(function () {
"use strict";
const T = window.THREE_R3D;
if (!T) { window.Render3D = { VERSION: "3d-proto.1", supported: () => false }; return; }
const VERSION = "3d-proto.1";
/* Oblique projection: a point dz towards the camera is drawn K·dz lower and KX·dz further right
   (we look slightly down on the gates and see their top and left faces). */
const K = 0.14, KX = 0.12;
const DC = 760;          // distance of the perspective background camera from the gameplay plane (px units)
const INK = 0x1A1433;

/* ---------- small deterministic generator for decor (NOT the game RNG) ---------- */
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

/* ---------- palettes per world key (2 layouts × 5 palettes) ---------- */
const PAL = {
  meadow: { layout: "meadow", tree: "round", sky: ["#4fa8f5", "#bfe6ff"], fog: "#c6e6ff", ground: "#6dbe45", dirt: "#8a5a2b",
    hill: ["#4fa64a", "#3f8f3f"], mount: "#7d95c8", snow: true, canopy: ["#3f8f2f", "#5cb845"], trunk: "#6b4423", cloud: "#ffffff",
    sun: "#fff2b0", sunPos: [0.78, 0.13], sunR: 300, light: "#fff4dc", hemi: ["#e4f3ff", "#5a8a3a"], stars: false },
  tropic: { layout: "meadow", tree: "palm", sky: ["#38b6e8", "#ffe7b8"], fog: "#ffe2c4", ground: "#7ccf5a", dirt: "#c28a4a",
    hill: ["#3fae6a", "#2f9358"], mount: "#6aa3b8", snow: false, canopy: ["#2fa36b", "#57c27f"], trunk: "#7a5230", cloud: "#ffffff",
    sun: "#fff0a0", sunPos: [0.8, 0.12], sunR: 320, light: "#fff1d0", hemi: ["#fff3dc", "#4a8a4a"], stars: false },
  winter: { layout: "meadow", tree: "pine", sky: ["#7fb8ea", "#eaf6ff"], fog: "#e6f2ff", ground: "#f4fbff", dirt: "#9bb3c9",
    hill: ["#dbeaf5", "#c6dced"], mount: "#8aa6c8", snow: true, canopy: ["#2e7d4f", "#3f9a64"], trunk: "#6b4a33", cloud: "#ffffff",
    sun: "#ffffff", sunPos: [0.75, 0.14], sunR: 260, light: "#f2f8ff", hemi: ["#f4faff", "#9fb6cc"], stars: false },
  sunset: { layout: "dusk", tree: "round", sky: ["#2a1b4f", "#ff9a5a"], fog: "#b8667a", ground: "#4a3a5a", dirt: "#3a2a40",
    hill: ["#3d2b52", "#33244a"], mount: "#2e2448", snow: false, canopy: ["#2e1f38", "#3a2848"], trunk: "#24182c", cloud: "#ffc7a8",
    sun: "#ffb35a", sunPos: [0.7, 0.42], sunR: 520, light: "#ffcf9a", hemi: ["#ffb4a0", "#2a1f3a"], stars: true },
  magic: { layout: "dusk", tree: "pine", sky: ["#0b0f2e", "#3b2a6b"], fog: "#2a2458", ground: "#2c2350", dirt: "#1e1838",
    hill: ["#241c4e", "#1d1742"], mount: "#1c1840", snow: false, canopy: ["#3a2f7a", "#4b3c95"], trunk: "#241c4e", cloud: "#8f86c9",
    sun: "#e8f4ff", sunPos: [0.78, 0.15], sunR: 200, light: "#c9d6ff", hemi: ["#8f9cff", "#1a1438"], stars: true }
};
function palFor(worldKey) { return PAL[worldKey] || PAL.meadow; }

/* ---------- material cache (memory: one material per colour/kind, shared) ---------- */
const MATS = new Map();
function lam(hex, extra) {
  const k = "L" + hex + (extra ? JSON.stringify(extra) : "");
  let m = MATS.get(k);
  if (!m) { m = new T.MeshLambertMaterial(Object.assign({ color: new T.Color(hex) }, extra || {})); MATS.set(k, m); }
  return m;
}
let RAMP = null;
function toon(hex, extra) {
  const k = "T" + hex + (extra ? JSON.stringify(extra) : "");
  let m = MATS.get(k);
  if (!m) {
    if (!RAMP) { RAMP = new T.DataTexture(new Uint8Array([89, 176, 255]), 3, 1, T.RedFormat); RAMP.minFilter = RAMP.magFilter = T.NearestFilter; RAMP.generateMipmaps = false; RAMP.needsUpdate = true; }
    m = new T.MeshToonMaterial(Object.assign({ color: new T.Color(hex), gradientMap: RAMP }, extra || {})); MATS.set(k, m);
  }
  return m;
}
function basic(hex, extra) {
  const k = "B" + hex + (extra ? JSON.stringify(extra) : "");
  let m = MATS.get(k);
  if (!m) { m = new T.MeshBasicMaterial(Object.assign({ color: new T.Color(hex) }, extra || {})); MATS.set(k, m); }
  return m;
}
const GEO = {
  box: new T.BoxGeometry(1, 1, 1),
  sph: new T.SphereGeometry(1, 14, 10),
  sphLo: new T.SphereGeometry(1, 8, 6),
  ico: new T.IcosahedronGeometry(1, 1),
  cone4: new T.ConeGeometry(1, 1, 4),
  cone5: new T.ConeGeometry(1, 1, 5),
  cone8: new T.ConeGeometry(1, 1, 8),
  cyl6: new T.CylinderGeometry(1, 1, 1, 6),
  cyl10: new T.CylinderGeometry(1, 1, 1, 10)
};
/* feedback1 (t364u, "rören ser inte 3d ut"): pillars and gap collars are rounded pipes now, not flat boxes. A 20-sided unit
   cylinder (r 0.5, h 1) with smooth normals so the scene light rolls across it; side UVs are re-projected PLANAR (u = x + 0.5)
   so every baked pipe skin / shading strip maps exactly as it did on the box front. Same draw calls (one mesh swapped for another). */
GEO.pillar = (() => { const g = new T.CylinderGeometry(0.5, 0.5, 1, 20, 1, false); const pos = g.attributes.position, uv = g.attributes.uv, nrm = g.attributes.normal;
  for (let i = 0; i < pos.count; i++) if (Math.abs(nrm.getY(i)) < 0.5) uv.setXY(i, pos.getX(i) + 0.5, pos.getY(i) + 0.5); else uv.setXY(i, pos.getX(i) + 0.5, pos.getZ(i) + 0.5);
  uv.needsUpdate = true; g.userData.round = true; return g; })();
/* gfx2 (Martin t369u "rören ser ut som bruna cylindrar, kantiga avslutningar"): the gap collars are a LATHE with a real lip –
   rounded outer shoulder, a bevelled rim of visible thickness and a recessed mouth whose inner wall and floor are darkened
   through the aDark attribute (pipe shader below), so the opening reads as a hollow pipe end, not a flat disc. Same unit
   bounds as GEO.pillar (r 0.5, h 1) ⇒ placeRound keeps the silhouette exactly on the hitbox outline. mouth +1 = opening at +y. */
/* minimal lathe (the vendored Three subset has no LatheGeometry): same vertex order / winding as three's LatheGeometry */
function latheGeo(P, seg) {
  const n = P.length, pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) { const ph = i / seg * Math.PI * 2, sn = Math.sin(ph), cs = Math.cos(ph);
    for (let j = 0; j < n; j++) { pos.push(P[j][0] * sn, P[j][1], P[j][0] * cs); uv.push(i / seg, j / (n - 1)); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < n - 1; j++) { const a = j + i * n, b = a + n, c = a + n + 1, d = a + 1; idx.push(a, b, d, c, d, b); }
  const g = new T.BufferGeometry(); g.setIndex(idx); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
function collarGeo(mouth) {
  // Audit 1.0: 3-step beveled collar profile (lower chamfer, recessed step, sculpted lip & deep shadowed throat; same r<=0.5 envelope)
  const P = [[0.0005, -0.5], [0.41, -0.5], [0.46, -0.485], [0.485, -0.43], [0.485, -0.18], [0.5, -0.12], [0.5, 0.32], [0.496, 0.40], [0.480, 0.465], [0.445, 0.5],
    [0.392, 0.5], [0.368, 0.488], [0.354, 0.455], [0.348, 0.39], [0.344, 0.02], [0.0005, 0.02]];
  const g = latheGeo(P, 28);
  if (mouth < 0) g.applyMatrix4(new T.Matrix4().makeRotationX(Math.PI));
  const pos = g.attributes.position, n = pos.count, uv = g.attributes.uv, dk = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = pos.getX(i), y = pos.getY(i) * mouth, z = pos.getZ(i), r = Math.hypot(x, z);
    uv.setXY(i, x + 0.5, y + 0.5);
    dk[i] = r < 0.358 ? (y < 0.1 ? 0.88 : 0.55 + 0.33 * (0.42 - Math.min(0.42, y)) / 0.37) : (r < 0.38 && y > 0.4 ? 0.25 : 0); }
  uv.needsUpdate = true; g.setAttribute("aDark", new T.BufferAttribute(dk, 1)); g.userData.round = true; return g;
}
GEO.collarUp = collarGeo(1); GEO.collarDown = collarGeo(-1);

/* ============================================================
   BIRD RIG — Tornis is the reference model; every bird uses the same rig and the same sockets.
   Units = game px, origin = hitbox centre (r = 11 circle), facing +x, y up (three convention).
   Proportions follow the Visual Director's DESIGN_SYSTEM.md §4.1/§5.2 body plan (1 r = hitbox radius 11 px):
   body ellipsoid 1.35×1.00×0.95 r at (−0.10, 0), head r 0.78 at (1.00, 0.38), beak tip 2.35 r (25.9 px ≤ 27 px rule),
   wing span 2.5 r from the shoulder (0.15, 0.55, ±0.52), forked tail 1.75 r at (−1.28, 0.05). Toon ramp 35/69/100 %.
   SOCKETS (Object3D anchors, equipment attaches as children; moving with the animated parts):
     head (top of head) · eyes (front of eyes, for goggles/glasses) · neck (scarf ring)
     wingL / wingR (on the wing surfaces, animate with the flap) · back (between wings) · tail (tail base)
   ============================================================ */
const r_ = 11;
const BIRD_SPEC_DEFAULT = { bodyLen: 1.35 * r_, bodyH: 1.0 * r_, bodyW: 0.95 * r_, headR: 0.78 * r_, beakLen: 0.62 * r_, wingSpan: 2.5 * r_, tailLen: 1.75 * r_, headY: 0 };
const BIRD_SPECS = { // per-bird proportions (only colours differ today; the hook exists for unique silhouettes later)
  // DESIGN_SYSTEM §5.2 reference plans for Glöd (round robin) and Frost (slim tern); the rest share the Tornis plan for now
  tornis: {}, glod: { bodyLen: 1.25 * r_, bodyH: 1.10 * r_, bodyW: 1.05 * r_, headR: 0.86 * r_, wingSpan: 2.1 * r_, tailLen: 0.95 * r_, headY: 0.04 * r_ },
  frost: { bodyLen: 1.45 * r_, bodyH: 0.88 * r_, bodyW: 0.85 * r_, headR: 0.68 * r_, wingSpan: 3.0 * r_, tailLen: 2.0 * r_ },
  guld: {}, natt: {}, lagoon: {}, ang: {}, neon: {}, kosmos: {}, sunny: {},
  atelier: {}, stjarnseglare: { bodyLen: 1.38 * r_, bodyH: 0.96 * r_, bodyW: 0.92 * r_, headR: 0.76 * r_, wingSpan: 2.9 * r_, tailLen: 1.85 * r_, headY: 0.03 * r_ }, solglimt: {}, havsbris: {}, ember: {}, lonn: {}, polar: {},
  rodhake: { bodyLen: 1.22 * r_, bodyH: 1.12 * r_, bodyW: 1.06 * r_, headR: 0.84 * r_, wingSpan: 2.05 * r_, tailLen: 0.9 * r_, headY: 0.05 * r_ },
  kungsfiskare: { bodyLen: 1.2 * r_, bodyH: 1.05 * r_, bodyW: 1.0 * r_, headR: 0.82 * r_, beakLen: 0.85 * r_, wingSpan: 2.0 * r_, tailLen: 0.8 * r_ },
  lunnefagel: { bodyLen: 1.18 * r_, bodyH: 1.14 * r_, bodyW: 1.1 * r_, headR: 0.84 * r_, wingSpan: 2.1 * r_, tailLen: 0.75 * r_, headY: 0.04 * r_ },
  papegoja: { bodyLen: 1.22 * r_, bodyH: 1.1 * r_, bodyW: 1.08 * r_, headR: 0.86 * r_, wingSpan: 2.2 * r_, tailLen: 1.15 * r_, headY: 0.04 * r_ },
  kolibri: { bodyLen: 1.05 * r_, bodyH: 0.9 * r_, bodyW: 0.8 * r_, headR: 0.62 * r_, beakLen: 0.88 * r_, wingSpan: 1.7 * r_, tailLen: 0.85 * r_ },
  flamingo: { bodyLen: 1.18 * r_, bodyH: 0.95 * r_, bodyW: 0.8 * r_, headR: 0.6 * r_, wingSpan: 2.4 * r_, tailLen: 0.9 * r_, headY: 0.12 * r_ },
  uggla: { bodyLen: 1.18 * r_, bodyH: 1.18 * r_, bodyW: 1.14 * r_, headR: 0.95 * r_, beakLen: 0.4 * r_, wingSpan: 2.4 * r_, tailLen: 0.8 * r_, headY: 0.06 * r_ },
  kristalluggla: { bodyLen: 1.18 * r_, bodyH: 1.18 * r_, bodyW: 1.14 * r_, headR: 0.95 * r_, beakLen: 0.4 * r_, wingSpan: 2.4 * r_, tailLen: 0.8 * r_, headY: 0.06 * r_ },
  skuggkraka: { bodyLen: 1.32 * r_, bodyH: 0.95 * r_, bodyW: 0.9 * r_, headR: 0.72 * r_, wingSpan: 2.6 * r_, tailLen: 1.4 * r_ },
  kungsorn: { bodyLen: 1.38 * r_, bodyH: 1.05 * r_, bodyW: 1.02 * r_, headR: 0.78 * r_, beakLen: 0.7 * r_, wingSpan: 2.9 * r_, tailLen: 1.2 * r_ },
  havsorn: { bodyLen: 1.4 * r_, bodyH: 1.06 * r_, bodyW: 1.04 * r_, headR: 0.8 * r_, beakLen: 0.74 * r_, wingSpan: 3.0 * r_, tailLen: 1.25 * r_ },
  gripfagel: { bodyLen: 1.38 * r_, bodyH: 1.08 * r_, bodyW: 1.05 * r_, headR: 0.8 * r_, beakLen: 0.7 * r_, wingSpan: 2.9 * r_, tailLen: 1.2 * r_ },
  tunderfagel: { bodyLen: 1.4 * r_, bodyH: 0.95 * r_, bodyW: 0.9 * r_, headR: 0.72 * r_, wingSpan: 3.0 * r_, tailLen: 1.5 * r_ },
  draktrana: { bodyLen: 1.3 * r_, bodyH: 0.95 * r_, bodyW: 0.85 * r_, headR: 0.66 * r_, wingSpan: 2.8 * r_, tailLen: 1.4 * r_, headY: 0.1 * r_ },
  regnbagsparadis: { bodyLen: 1.22 * r_, bodyH: 0.96 * r_, bodyW: 0.86 * r_, headR: 0.7 * r_, wingSpan: 2.3 * r_, tailLen: 1.7 * r_ },
  fenix: { bodyLen: 1.35 * r_, bodyH: 1.0 * r_, bodyW: 0.95 * r_, headR: 0.76 * r_, wingSpan: 2.8 * r_, tailLen: 1.65 * r_ },
  isfagel: { bodyLen: 1.35 * r_, bodyH: 1.0 * r_, bodyW: 0.95 * r_, headR: 0.76 * r_, wingSpan: 2.8 * r_, tailLen: 1.65 * r_ },
  stjarnfagel: { bodyLen: 1.32 * r_, bodyH: 0.98 * r_, bodyW: 0.9 * r_, headR: 0.74 * r_, wingSpan: 2.7 * r_, tailLen: 1.55 * r_ }
};
/* Flat slab between two edge polylines (same length): quads lead[i],lead[i+1],trail[i+1],trail[i] on both faces
   plus side walls. Replaces ExtrudeGeometry/Shape (saves ≈9 KB gz of the vendored bundle). x,y in the shape plane,
   thickness along z (centred). */
function slab(lead, trail, depth) {
  const pos = [], h = depth / 2;
  const tri = (a, c, b) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); // (args listed clockwise; pushed CCW = outward)
  const P = (p, z) => [p[0], p[1], z];
  for (let i = 0; i < lead.length - 1; i++) {
    const a = lead[i], b = lead[i + 1], c = trail[i + 1], d = trail[i];
    tri(P(a, h), P(d, h), P(b, h)); tri(P(b, h), P(d, h), P(c, h));          // front
    tri(P(a, -h), P(b, -h), P(d, -h)); tri(P(b, -h), P(c, -h), P(d, -h));    // back
    for (const [u, v] of [[a, b], [c, d]]) { tri(P(u, h), P(v, h), P(v, -h)); tri(P(u, h), P(v, -h), P(u, -h)); } // walls
  }
  for (const [u, v] of [[trail[0], lead[0]], [lead[lead.length - 1], trail[trail.length - 1]]]) { tri(P(u, h), P(v, h), P(v, -h)); tri(P(u, h), P(v, -h), P(u, -h)); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
function bez(p0, p1, p2, p3, n) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t;
  o.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); } return o; }
/* wing outline from identity.js nearWing (leading edge shoulder→tip, trailing edge back to the shoulder), y = outward */
function wingGeo(span) {
  const s = span / 43, S2 = p => [p[0] * s, p[1] * s];
  const lead = bez([6, 0], [-2, 9], [-18, 19], [-43, 22], 8).map(S2);
  const trail = bez([-8, -1], [-18, 5], [-30, 13], [-43, 22], 8).map(S2);
  return slab(lead, trail, 1.4);
}
/* forked tail: two blades from the tail base */
function tailGeo(len) {
  const s = len / 18, a = slab([[0, 2.5 * s], [-18 * s, 8 * s]], [[0, 0], [-12 * s, 0]], 3), b = slab([[0, 0], [-12 * s, 0]], [[0, -2.5 * s], [-18 * s, -8 * s]], 3);
  const pa = a.getAttribute("position").array, pb = b.getAttribute("position").array, all = new Float32Array(pa.length + pb.length);
  all.set(pa); all.set(pb, pa.length); a.dispose(); b.dispose();
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(all, 3)); g.computeVertexNormals(); return g;
}
const GEO_CACHE = new Map();
function cachedGeo(key, make) { let g = GEO_CACHE.get(key); if (!g) { g = make(); GEO_CACHE.set(key, g); } return g; }

/* Equipment registry: id -> { slot, build(mats) -> Object3D }. Slots = socket names. Purely visual. */
const EQUIP = {
  /* hats (head socket) — mirror the 2D HATS in identity.js */
  straw: { slot: "head", build() { const g = new T.Group();
    const brim = new T.Mesh(GEO.cyl10, toon("#F2D14B")); brim.scale.set(8.5, 1.2, 8.5); g.add(brim);
    const crown = new T.Mesh(GEO.cyl10, toon("#F2D14B")); crown.scale.set(4.6, 5, 4.6); crown.position.y = 3; g.add(crown);
    const band = new T.Mesh(GEO.cyl10, toon("#FF6B4A")); band.scale.set(4.8, 1.6, 4.8); band.position.y = 1.6; g.add(band); return g; } },
  beanie: { slot: "head", build() { const g = new T.Group();
    const cap = new T.Mesh(GEO.sph, toon("#4AA8FF")); cap.scale.set(7, 6, 7); cap.position.y = 0.5; g.add(cap);
    const pom = new T.Mesh(GEO.sphLo, toon("#FFFFFF")); pom.scale.setScalar(2.4); pom.position.y = 7; g.add(pom); return g; } },
  crown: { slot: "head", build() { const g = new T.Group();
    const ring = new T.Mesh(GEO.cyl10, toon("#F2C14E", { emissive: new T.Color("#5a4210") })); ring.scale.set(5.6, 3, 5.6); ring.position.y = 1.5; g.add(ring);
    for (let i = 0; i < 5; i++) { const sp = new T.Mesh(GEO.cone4, toon("#F2C14E")); const a = i / 5 * Math.PI * 2;
      sp.scale.set(1.6, 4, 1.6); sp.position.set(Math.cos(a) * 4.6, 5, Math.sin(a) * 4.6); g.add(sp); }
    const gem = new T.Mesh(GEO.sphLo, basic("#FF6B4A")); gem.scale.setScalar(1.3); gem.position.set(5.2, 1.6, 0); g.add(gem); return g; } },
  propeller: { slot: "head", spin: true, build() { const g = new T.Group();
    const cap = new T.Mesh(GEO.sph, toon("#FF6B4A")); cap.scale.set(6.2, 4.4, 6.2); g.add(cap);
    const axle = new T.Mesh(GEO.cyl6, toon("#FFB830")); axle.scale.set(0.7, 4, 0.7); axle.position.y = 5; g.add(axle);
    const rotor = new T.Group(); rotor.name = "spin"; rotor.position.y = 7;
    const blade = new T.Mesh(GEO.box, toon("#FFB830")); blade.scale.set(11, 0.6, 2.2); rotor.add(blade); g.add(rotor); return g; } },
  /* eyes socket */
  goggles: { slot: "eyes", build() { const g = new T.Group();
    const strap = new T.Mesh(GEO.cyl10, toon("#8A5A2B")); strap.scale.set(7.4, 1.6, 7.4); strap.rotation.z = Math.PI / 2 - 0.25; strap.position.set(-4, 0, 0); g.add(strap);
    for (const z of [6.4, -6.4]) { const lens = new T.Mesh(GEO.cyl10, toon("#8DF2DC", { emissive: new T.Color("#1a5a50") }));
      lens.scale.set(2.8, 1.2, 2.8); lens.rotation.x = Math.PI / 2; lens.position.set(0, 0, z); g.add(lens); }
    return g; } }
};
/* scarves (neck socket) are parametric: colour (+ optional stripe colour) from the cosmetic definition */
function buildScarf(col, col2) {
  const g = new T.Group();
  const ring = new T.Mesh(GEO.cyl10, toon(col)); ring.scale.set(10.8, 3.6, 10.8); g.add(ring);
  if (col2) { const st = new T.Mesh(GEO.cyl10, toon(col2)); st.scale.set(11, 1.2, 11); g.add(st); }
  const tails = new T.Group(); tails.name = "scarfTails"; g.add(tails);
  for (let i = 0; i < 3; i++) { const seg = new T.Mesh(GEO.box, toon(i === 1 && col2 ? col2 : col)); seg.scale.set(7, 3.2, 1.6); seg.position.set(-5 - i * 6.5, -1 - i, 0); seg.userData.i = i; tails.add(seg); }
  return g;
}
/* trail cosmetic -> tail socket streamers (the 2D trail line is not drawn in 3D) */
function buildTrail(col, dots) {
  const g = new T.Group(); g.name = "trailStreamers";
  for (let i = 0; i < 2; i++) { const s = new T.Mesh(GEO.box, toon(col, { emissive: new T.Color(col).multiplyScalar(0.3) })); s.scale.set(12, 1.2, 1.2);
    s.position.set(-8, i ? -2 : 2, 0); s.userData.i = i; g.add(s); }
  if (dots) { const d = new T.Mesh(GEO.sphLo, basic(dots)); d.scale.setScalar(1.6); d.position.set(-15, 0, 0); g.add(d); }
  return g;
}

function makeBird(palArr, specId) {
  const resolved = BIRD_SPECS[specId] || (window.SPECIES && SPECIES.speciesOf && BIRD_SPECS[SPECIES.speciesOf(specId).id]);
  const sp = Object.assign({}, BIRD_SPEC_DEFAULT, resolved || {});
  const [body, dark, wing, far, belly, , iris] = palArr;
  const root = new T.Group(), rig = new T.Group(); root.add(rig);
  const outl = [], parts = {};
  const add = (parent, mesh, outline) => { parent.add(mesh); if (outline) outl.push(mesh); return mesh; };
  // body (ellipsoid) + cream belly + head + throat (DESIGN_SYSTEM §4.1)
  const bx = -0.1 * r_;
  parts.body = add(rig, new T.Mesh(GEO.sph, toon(body)), true); parts.body.scale.set(sp.bodyLen, sp.bodyH, sp.bodyW); parts.body.position.x = bx;
  const bel = add(rig, new T.Mesh(GEO.sph, toon(belly)), false); bel.scale.set(sp.bodyLen * 0.8, sp.bodyH * 0.74, sp.bodyW * 0.9); bel.position.set(bx + 0.15 * r_, -sp.bodyH * 0.3, 0.1 * r_);
  const head = new T.Group(); head.position.set(r_ * 1.0, r_ * 0.38 + sp.headY, 0); rig.add(head); parts.head = head;
  const hR = sp.headR, hs = hR / (0.78 * r_);
  const hm = add(head, new T.Mesh(GEO.sph, toon(body)), true); hm.scale.setScalar(hR);
  const cheek = add(head, new T.Mesh(GEO.sphLo, toon(belly)), false); cheek.scale.setScalar(hR * 0.62); cheek.position.set(0.33 * r_ * hs, -0.22 * r_ * hs, 0);
  const beak = add(head, new T.Mesh(GEO.cone5, toon("#FF8466")), false); beak.scale.set(0.21 * r_, sp.beakLen, 0.21 * r_); beak.rotation.z = -Math.PI / 2;
  beak.position.set(2.35 * r_ - r_ * 1.0 - sp.beakLen / 2, -0.04 * r_, 0); // tip at x = 2.35 r (25.9 px) for every plan
  // eyes (both sides; the near one is the one the camera sees): white Ø 0.53 r, iris 0.34, pupil 0.19, unlit glint upper-front
  const eyes = new T.Group(); head.add(eyes); parts.eyes = [];
  for (const zs of [1, -1]) {
    const e = new T.Group(); e.position.set(0.39 * r_ * hs, 0.17 * r_ * hs, zs * 0.53 * r_ * hs); eyes.add(e);
    const white = new T.Mesh(GEO.sphLo, basic("#FFFFFF")); white.scale.setScalar(0.265 * r_ * hs); e.add(white);
    const ir = new T.Mesh(GEO.sphLo, toon(iris)); ir.scale.setScalar(0.17 * r_ * hs); ir.position.set(0.09 * r_, 0, zs * 0.14 * r_ * hs); e.add(ir);
    const pu = new T.Mesh(GEO.sphLo, basic("#1A1433")); pu.scale.setScalar(0.095 * r_ * hs); pu.position.set(0.14 * r_, 0, zs * 0.22 * r_ * hs); e.add(pu);
    const gl = new T.Mesh(GEO.sphLo, basic("#FFFFFF")); gl.scale.setScalar(0.04 * r_); gl.position.set(0.18 * r_, 0.07 * r_, zs * 0.27 * r_ * hs); e.add(gl);
    const brow = new T.Mesh(GEO.box, basic("#1A1433")); brow.scale.set(0.42 * r_, 0.08 * r_, 0.1 * r_); brow.position.set(0.02 * r_, 0.31 * r_ * hs, zs * 0.06 * r_); brow.rotation.z = -0.15; e.add(brow);
    parts.eyes.push(e);
  }
  // wings: thin closed slab (custom geometry, no ExtrudeGeometry), pivot at the shoulder; elevation = rotation about the body axis (x)
  const wGeo = cachedGeo("wing" + sp.wingSpan, () => { const g = wingGeo(sp.wingSpan); g.rotateX(Math.PI / 2); return g; });
  const wings = [];
  for (const zs of [1, -1]) {
    const piv = new T.Group(); piv.position.set(0.15 * r_, 0.55 * r_, zs * 0.52 * r_ * (sp.bodyW / (0.95 * r_))); rig.add(piv);
    const wm = add(piv, new T.Mesh(wGeo, toon(zs > 0 ? wing : far, { side: T.DoubleSide })), true); wm.userData.flat = true;
    if (zs < 0) wm.scale.z = -1;
    wings.push(piv);
  }
  parts.wingL = wings[0]; parts.wingR = wings[1];
  // tail
  const tGeo = cachedGeo("tail" + sp.tailLen, () => { const g = tailGeo(sp.tailLen); g.rotateX(Math.PI / 2); return g; });
  const tail = new T.Group(); tail.position.set(bx - sp.bodyLen * 0.86, 0.05 * r_, 0); rig.add(tail); parts.tail = tail;
  add(tail, new T.Mesh(tGeo, toon(dark, { side: T.DoubleSide })), true).userData.flat = true;
  // sockets
  const sock = {};
  const mk = (name, parent, x, y, z) => { const o = new T.Object3D(); o.name = "socket:" + name; o.position.set(x, y, z); parent.add(o); sock[name] = o; return o; };
  mk("head", head, 0.05 * r_, hR - 0.6, 0);
  mk("eyes", head, 0.42 * r_ * hs, 0.17 * r_ * hs, 0);
  mk("neck", rig, 0.62 * r_, 0.12 * r_, 0).rotation.z = 0.45; // ring axis tilted ≈ 26°
  mk("back", rig, bx - 0.2 * r_, sp.bodyH - 0.5, 0);
  mk("tail", tail, -2, 0, 0);
  mk("wingL", wings[0], -14, 0, sp.wingSpan * 0.25);
  mk("wingR", wings[1], -14, 0, -sp.wingSpan * 0.25);
  // ink outline (inverted hull) – quality "high" only
  const hullMat = birdHullMat(); // own material: flips to cream on dark worlds (DESIGN_SYSTEM §6.4)
  const hulls = [];
  for (const m of outl) {
    const h = new T.Mesh(m.geometry, hullMat); h.scale.copy(m.scale).multiplyScalar(1.09); h.position.copy(m.position); h.rotation.copy(m.rotation);
    if (m.userData.flat) { h.scale.copy(m.scale).multiply(new T.Vector3(1.06, 2.4, 1.06)); } // thin slab: thicken the hull (geometry thickness is along local y)
    m.parent.add(h); hulls.push(h);
  }
  return { root, rig, parts, sockets: sock, hulls, equip: {}, spec: sp, palKey: palArr.join(",") };
}
/* DESIGN_SYSTEM §2 hitbox rules, measured on a bird in the gameplay pose through the oblique projection:
   coverage = share of the 1.1 px grid samples (309) inside the r = 11 hitbox circle whose view ray hits the body/head/belly/throat
   ellipsoids; beakTip = furthest on-screen x of the beak ahead of the hitbox centre (rule ≤ 27 px). */
function birdMetrics(palArr, specId) {
  const b = makeBird(palArr || ["#3B4CC0", "#232B7A", "#4F63E0", "#1C2266", "#FFF1DC", "#FF6B4A", "#FFB830"], specId || "tornis");
  b.rig.rotation.set(0.26, -0.32, 0); b.root.updateMatrixWorld(true);
  const solids = []; b.rig.traverse(n => { if (n.isMesh && n.geometry === GEO.sph || n.isMesh && n.geometry === GEO.sphLo && n.parent === b.parts.head) if (n.material.side !== T.BackSide) solids.push(n); });
  const inv = solids.map(m => new T.Matrix4().copy(m.matrixWorld).invert());
  const o = new T.Vector3(), d = new T.Vector3();
  let inside = 0, hit = 0;
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
    const X = i * 1.1, Y = j * 1.1; if (X * X + Y * Y > 121) continue; inside++;
    for (const M of inv) {
      o.set(X, Y, 0).applyMatrix4(M); d.set(X - KX, Y + K, 1).applyMatrix4(M).sub(o); // view ray (−KX, K, 1) in unit-sphere space
      const a = d.dot(d), bb = 2 * o.dot(d), c = o.dot(o) - 1;
      if (bb * bb - 4 * a * c >= 0) { hit++; break; }
    }
  }
  let tip = -1e9; const v = new T.Vector3(), pos = GEO.cone5.getAttribute("position");
  const beak = b.parts.head.children.find(n => n.isMesh && n.geometry === GEO.cone5);
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(beak.matrixWorld); tip = Math.max(tip, v.x + KX * v.z); }
  disposeTree(b.root);
  return { coverage: hit / inside, samples: inside, beakTip: tip };
}
function birdHullMat() { return basic(INK, { side: T.BackSide, name: "birdHull" }); }
/* DESIGN_SYSTEM §4.4 wing cycle (render-only): angle in rad (+ = up) from the time since the last flap and vy */
const WING_KEYS = [[0, 0.55], [45, -0.15], [90, -0.95], [150, -0.35], [220, 0.35], [320, 0.18]];
function wingCycle(sinceMs, vy, t, rm) {
  if (sinceMs != null) sinceMs *= 0.75; // 6b: same calm factor as R3D_STUDIO FLIGHT_CALM.hz (fallback bird, visual only)
  if (vy > 300) return { a: -0.2, sweep: 0.9 * Math.min(1, (vy - 300) / 300) };
  if (sinceMs == null || sinceMs >= 320) return { a: 0.18 + (rm ? 0 : Math.sin(t * 0.35 * Math.PI * 2) * 0.04), sweep: 0 };
  for (let i = 0; i < WING_KEYS.length - 1; i++) {
    const [t0, a0] = WING_KEYS[i], [t1, a1] = WING_KEYS[i + 1];
    if (sinceMs <= t1) { const u = (sinceMs - t0) / (t1 - t0), e = u * u * (3 - 2 * u); return { a: a0 + (a1 - a0) * e, sweep: 0 }; }
  }
  return { a: 0.18, sweep: 0 };
}
function disposeTree(o) { o.traverse(n => { if (n.geometry && !Object.values(GEO).includes(n.geometry) && ![...GEO_CACHE.values()].includes(n.geometry)) n.geometry.dispose(); }); }
/* attach/replace equipment in a socket (visual only) */
function equip(bird, slot, key, build) {
  const cur = bird.equip[slot];
  if (cur && cur.key === key) return cur.obj;
  if (cur) { cur.obj.parent && cur.obj.parent.remove(cur.obj); disposeTree(cur.obj); }
  if (!key) { delete bird.equip[slot]; return null; }
  const obj = build(); bird.sockets[slot].add(obj); bird.equip[slot] = { key, obj };
  return obj;
}

/* ============================================================
   RENDERER
   ============================================================ */
const R = {
  VERSION, K, KX, ok: false, lost: false, quality: "high", canvas: null, gl: null,
  fg: null, bg: null, fgCam: null, bgCam: null, view: { viewW: 480, viewH: 800, offX: 0, camY: 0 },
  gates: [], gateMap: new WeakMap(), bird: null, ground: null, world: null, worldKey: null, boss: null, creeps: null,
  stats: { frames: 0, cpuMs: [] }, debug: { lastBounds: null }
};

function supported() {
  try { const c = document.createElement("canvas"); const g = c.getContext("webgl2") || c.getContext("webgl"); try { const x = g && g.getExtension("WEBGL_lose_context"); x && x.loseContext(); } catch (e) {} /* free the probe context at once: phones cap the number of live contexts */ return !!g; } catch (e) { return false; }
}

function init(stage, opts) {
  opts = opts || {};
  R.quality = opts.quality === "low" ? "low" : "high";
  const cv = document.createElement("canvas");
  cv.id = "gl3d"; cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
  const ref = document.getElementById("gameCanvas");
  stage.insertBefore(cv, ref || stage.firstChild);
  let gl;
  try {
    gl = new T.WebGLRenderer({ canvas: cv, antialias: R.quality === "high", alpha: false, powerPreference: "high-performance",
      preserveDrawingBuffer: !!opts.preserve, stencil: false });
  } catch (e) { cv.remove(); return false; }
  gl.autoClear = false;
  gl.toneMapping = T.NoToneMapping;
  gl.outputColorSpace = T.SRGBColorSpace;
  R.gl = gl; R.canvas = cv;
  // home-gran fix: a lost WebGL context is no longer fatal at once. Phones (Android Chrome) drop the context when the app is
  // backgrounded or the GPU is short of memory and then restore it; three.js re-creates its GL state on "webglcontextrestored" and
  // re-uploads geometry/textures lazily. So: pause drawing, wait for the restore (the grace only runs while the page is visible),
  // and fall back to 2D (opts.onLost) only if no restore comes or the context keeps getting lost.
  R.lostCount = 0; R.restoredCount = 0; R.graceMs = opts.graceMs || 6000;
  const clearLostTimer = () => { if (R._lostTimer) { clearTimeout(R._lostTimer); R._lostTimer = 0; } };
  const armLostTimer = () => { clearLostTimer(); R._lostTimer = setTimeout(() => { R._lostTimer = 0; if (!R.lost) return;
    if (typeof document !== "undefined" && document.hidden) return armLostTimer(); // backgrounded: the browser restores on return
    R.ok = false; if (opts.onLost) try { opts.onLost(); } catch (er) {} }, R.graceMs); };
  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); R.lost = true; R.lostCount++; if (opts.onLoss) try { opts.onLoss(R.lostCount); } catch (er) {}
    if (R.lostCount > 3) { clearLostTimer(); R.ok = false; if (opts.onLost) try { opts.onLost(); } catch (er) {} return; } armLostTimer(); }, false);
  cv.addEventListener("webglcontextrestored", () => { clearLostTimer(); R.lost = false; R.restoredCount++; if (opts.onRestored) try { opts.onRestored(R.restoredCount); } catch (er) {} }, false);
  // scenes
  R.fg = new T.Scene(); R.bg = new T.Scene();
  R.fgCam = new T.OrthographicCamera(0, 480, 0, -800, 1, 4000); R.fgCam.position.set(0, 0, 1000);
  R.bgCam = new T.PerspectiveCamera(55, 0.6, 20, 30000);
  // gameplay lights (sun from upper-left-front, matches the 2D light from the left)
  R.fgHemi = new T.HemisphereLight(0xffffff, 0x444444, 1.5); R.fg.add(R.fgHemi);
  R.fgSun = new T.DirectionalLight(0xffffff, 2.0); R.fgSun.position.set(-0.6, 1, 0.9); R.fg.add(R.fgSun);
  R.fgRim = new T.DirectionalLight(0xffffff, 1.4); R.fgRim.position.set(0.7, 0.4, -1); R.fg.add(R.fgRim);
  buildGround();
  R.bird = makeBird(window.IDENTITY ? IDENTITY.BIRD_PAL.tornis : ["#3B4CC0", "#232B7A", "#4F63E0", "#1C2266", "#FFF1DC", "#FF6B4A", "#FFB830"], "tornis");
  R.fg.add(R.bird.root);
  R.boss = makeBossScene(); R.fg.add(R.boss.group);
  R.featherFx = new T.Group(); R.featherFx.name = "feather-pickup-fx"; R.fg.add(R.featherFx);
  R.featherFxPool = [];
  // THREE_R3D has no Shape/ShapeGeometry/MeshStandardMaterial/Line/LineBasicMaterial (vendored subset).
  // Build the same quadratic silhouette with BufferGeometry + MeshBasicMaterial (Grok P1-0b fix).
  // premium pass: a real contour feather – asymmetric vane (wide leading/narrow trailing side), two natural splits,
  // a cupped curve along the shaft, vertex-shaded halves and a downy base. Vendored THREE subset ⇒ BufferGeometry only.
  R.featherGeo = (() => {
    const N = 14, pos = [], col = [];
    const wU = u => 0.44 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.98)), 0.62) * (u > 0.8 ? 1 - (u - 0.8) * 2.2 : 1);
    const wL = u => 0.27 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 1.0)), 0.7) * (u > 0.78 ? 1 - (u - 0.78) * 2.6 : 1);
    const split = (u, c) => (Math.abs(u - c) < 0.035 ? 0.35 : 1);
    const X = u => -0.9 + 1.9 * u, Zc = u => 0.13 * Math.sin(Math.PI * u);
    const quad = (a, b, c, d, ca, cb) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); col.push(...ca, ...ca, ...cb, ...ca, ...cb, ...cb); };
    for (let i = 0; i < N; i++) {
      const u0 = 0.1 + 0.9 * i / N, u1 = 0.1 + 0.9 * (i + 1) / N;
      const a0 = [X(u0), 0, Zc(u0)], a1 = [X(u1) , 0, Zc(u1)];
      const tU0 = wU(u0) * split(u0, 0.46), tU1 = wU(u1) * split(u1, 0.46), tL0 = wL(u0) * split(u0, 0.63), tL1 = wL(u1) * split(u1, 0.63);
      const sw = 0.1; // barbs sweep toward the tip
      quad(a0, a1, [X(u1) + sw, tU1, Zc(u1) - 0.06], [X(u0) + sw, tU0, Zc(u0) - 0.06], [0.82, 0.82, 0.86], [1, 1, 1]);
      quad(a0, [X(u0) + sw * 0.8, -tL0, Zc(u0) - 0.05], [X(u1) + sw * 0.8, -tL1, Zc(u1) - 0.05], a1, [0.74, 0.74, 0.8], [0.9, 0.9, 0.94]);
    }
    // downy afterfeather at the base: three soft wisps
    for (const [dy, len] of [[0.16, 0.22], [-0.12, 0.2], [0.02, 0.26]]) {
      const b = [X(0.1), 0, 0];
      pos.push(...b, X(0.1) - len * 0.4, dy + 0.06, -0.02, X(0.1) - len, dy, -0.03);
      col.push(1, 1, 1, 1.15, 1.15, 1.15, 1.25, 1.25, 1.25);
    }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    return g;
  })();
  R.featherStemGeo = (() => { // tapered rachis following the cup curve
    const pos = [], n = 8;
    for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, X = u => -1.02 + 1.98 * u, W = u => 0.05 * (1 - u * 0.8), Z = u => 0.13 * Math.sin(Math.PI * Math.max(0, (u - 0.05) / 0.95)) + 0.012;
      pos.push(X(u0), W(u0), Z(u0), X(u1), W(u1), Z(u1), X(u1), -W(u1), Z(u1), X(u0), W(u0), Z(u0), X(u1), -W(u1), Z(u1), X(u0), -W(u0), Z(u0)); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    return g;
  })();
  R.shadow = new T.Mesh(GEO.cyl10, basic("#1A1433", { transparent: true, opacity: 0.2, depthWrite: false })); R.fg.add(R.shadow);
  // Air-plankton: <=30 tiny dots in one instanced draw call; purely visual, no sim/state writes.
  R.creeps = new T.InstancedMesh(GEO.sphLo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false }), 30);
  R.creeps.frustumCulled = false; R.creeps.count = 0; R.fg.add(R.creeps);
  // stor omgång fb (t286u "krypen syns knappt"): a soft additive glow halo per Kryp (same 30 slots, 1 more draw call)
  R.creepGlow = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: R._glowTex || (R._glowTex = glowTexR()), color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, blending: T.AdditiveBlending }), 30);
  R.creepGlow.frustumCulled = false; R.creepGlow.count = 0; R.fg.add(R.creepGlow);
  initImpact();
  initTrailRibbon();
  R.ok = true;
  setQuality(R.quality);
  return true;
}

function setQuality(q) {
  R.quality = q === "low" ? "low" : (q === "medium" ? "medium" : "high");
  if (!R.gl) return;
  const maxDpr = R.quality === "high" ? 1.5 : (R.quality === "medium" ? 1.25 : 1);
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  R.gl.setPixelRatio(dpr); R.dpr = dpr;
  if (R.cssW) R.gl.setSize(R.cssW, R.cssH, false);
  // Audit 1.0 (Del 6): keep Tornis silhouette hulls visible across ALL quality modes for crisp readability
  if (R.bird) for (const h of R.bird.hulls) h.visible = true;
  if (R.world) applyDecorDensity();
}

function resize(cssW, cssH, view) {
  R.cssW = cssW; R.cssH = cssH; Object.assign(R.view, view);
  if (R.gl) R.gl.setSize(cssW, cssH, false);
}

/* ---------- gameplay ground (top face starts exactly at the lethal line gy, z ∈ [0, 80]) ---------- */
/* gfx2 (t369u "jord, stenar, rötter"): neutral-toned soil texture for the ground's front face (tinted by each world's dirt
   colour, so it works in every world): darker band under the grass lip, wavy strata, embedded stones with a lit top and a
   shaded underside, fine roots near the top and a gentle darkening with depth. World-anchored (scrolls with camX). */
function dirtTex() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128; const x = c.getContext("2d"), r = lcg(0xD1A7);
  x.fillStyle = "#d8d8d8"; x.fillRect(0, 0, 256, 128);
  for (let k = 0; k < 7; k++) { const y0 = 14 + k * 16 + r() * 6; x.fillStyle = k % 2 ? "rgba(255,240,220,0.10)" : "rgba(0,0,0,0.09)"; x.beginPath(); x.moveTo(0, y0);
    for (let u = 0; u <= 256; u += 16) x.lineTo(u, y0 + Math.sin(u * 0.0245 * Math.PI * 2 / 1 + k) * 3); x.lineTo(256, y0 + 9); for (let u = 256; u >= 0; u -= 16) x.lineTo(u, y0 + 9 + Math.sin(u * 0.0245 * Math.PI * 2 + k * 2) * 2); x.fill(); }
  for (let i = 0; i < 260; i++) { x.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.10)"; x.fillRect(r() * 256, r() * 128, 1 + r() * 2, 1 + r() * 2); }
  for (let i = 0; i < 16; i++) { const sx = r() * 256, sy = 24 + r() * 96, w = 3 + r() * 7, h = w * (0.5 + r() * 0.3);
    for (const dx of [-256, 0, 256]) { x.fillStyle = "rgba(0,0,0,0.28)"; x.beginPath(); x.ellipse(sx + dx + 1, sy + 1.5, w, h, 0, 0, 7); x.fill();
      x.fillStyle = "#efeae2"; x.beginPath(); x.ellipse(sx + dx, sy, w, h, 0, 0, 7); x.fill(); x.fillStyle = "rgba(255,255,255,0.35)"; x.beginPath(); x.ellipse(sx + dx - w * 0.2, sy - h * 0.35, w * 0.55, h * 0.35, 0, 0, 7); x.fill(); } }
  x.strokeStyle = "rgba(40,24,12,0.35)"; x.lineCap = "round";
  for (let i = 0; i < 9; i++) { let px = r() * 256, py = 6; x.lineWidth = 0.8 + r() * 1.4; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (r() - 0.5) * 10; py += 3 + r() * 5; x.lineTo(px, py); } x.stroke(); }
  const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "rgba(0,0,0,0.42)"); g.addColorStop(0.09, "rgba(0,0,0,0.12)"); g.addColorStop(0.2, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.25)");
  x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.wrapT = T.ClampToEdgeWrapping; return t;
}
function buildGround() {
  const g = new T.Group();
  const mats = [0, 1, 2, 3, 4, 5].map(i => i === 2 ? lam("#6dbe45") : lam("#8a5a2b"));
  mats[4] = new T.MeshLambertMaterial({ color: new T.Color("#8a5a2b"), map: dirtTex() }); // gfx2: the visible dirt face gets soil strata, stones, roots and a grass-lip shadow
  const box = new T.Mesh(GEO.box, mats); g.add(box);
  const tufts = new T.InstancedMesh(GEO.cone4, lam("#3f8f2f"), 48); tufts.frustumCulled = false; g.add(tufts);
  const pebbles = new T.InstancedMesh(GEO.sphLo, lam("#000000", { transparent: true, opacity: 0.16 }), 24); pebbles.frustumCulled = false; g.add(pebbles);
  R.fg.add(g);
  R.ground = { g, box, mats, tufts, pebbles };
}
const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler(), _c = new T.Color();
function updateGround(S, P) {
  const gr = R.ground, gy = S.H - S.groundH, v = R.view;
  const x0 = -v.offX - 60, x1 = S.W + v.offX + 60, yBot = S.camY + v.viewH + 60;
  gr.box.position.set((x0 + x1) / 2, -(gy + yBot) / 2, 40); gr.box.scale.set(x1 - x0, yBot - gy, 80);
  gr.mats[2].color.set(P.ground); for (const i of [0, 1, 3, 4, 5]) gr.mats[i].color.set(P.dirt);
  { const mp = gr.mats[4].map; if (mp) { const H = Math.max(1, yBot - gy); mp.repeat.set((x1 - x0) / 256, Math.max(1, H / 128)); mp.offset.set(((x0 + (S.camX || 0)) / 256) % 1, 1 - Math.max(1, H / 128)); } }
  gr.tufts.material.color.set(P.hill[1]);
  const span = 560, n = gr.tufts.count;
  for (let i = 0; i < n; i++) {
    const bx = (i * 37.3) % span, x = ((bx - S.camX) % span + span) % span - 40;
    const z = 6 + ((i * 53) % 70), hgt = 7 + (i % 5) * 2;
    _p.set(x, -gy + hgt / 2, z); _q.identity(); _s.set(2.6, hgt, 2.6); _m.compose(_p, _q, _s); gr.tufts.setMatrixAt(i, _m);
  }
  gr.tufts.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < gr.pebbles.count; i++) {
    const bx = (i * 61.7) % 600, x = ((bx - S.camX) % 600 + 600) % 600 - 60;
    _p.set(x, -gy - 30 - (i % 4) * 14, 81); _q.identity(); _s.set(6 - (i % 3), 3, 0.5); _m.compose(_p, _q, _s); gr.pebbles.setMatrixAt(i, _m);
  }
  gr.pebbles.instanceMatrix.needsUpdate = true;
}

/* ---------- background world (perspective scene) ---------- */
function gradTex(top, bot) {
  const c = document.createElement("canvas"); c.width = 2; c.height = 256;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top); g.addColorStop(1, bot); x.fillStyle = g; x.fillRect(0, 0, 2, 256);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function glowTex() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}
function buildWorld() {
  const bg = R.bg, rnd = lcg(0xD1F3), W = {};
  bg.fog = new T.Fog(0xffffff, 900, 11000);
  W.hemi = new T.HemisphereLight(0xffffff, 0x444444, 1.6); bg.add(W.hemi);
  W.sunL = new T.DirectionalLight(0xffffff, 1.85); W.sunL.position.set(-0.48, 0.78, 0.62); bg.add(W.sunL);
  W.groundPlane = new T.Mesh(new T.PlaneGeometry(1, 1), lam("#6dbe45")); W.groundPlane.rotation.x = -Math.PI / 2; bg.add(W.groundPlane);
  W.sun = new T.Mesh(GEO.sph, basic("#ffffff", { fog: false })); bg.add(W.sun);
  W.glow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: glowTex(), transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }));
  bg.add(W.glow);
  // star field (dusk layouts)
  const sp = new Float32Array(260 * 3);
  for (let i = 0; i < 260; i++) { sp[i * 3] = (rnd() - 0.5) * 22000; sp[i * 3 + 1] = rnd() * 9000 - 1500; sp[i * 3 + 2] = -14000; }
  const sg = new T.BufferGeometry(); sg.setAttribute("position", new T.BufferAttribute(sp, 3));
  W.stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  bg.add(W.stars);
  // layers: items {d, x, y, sx, sy, sz, rot}
  const layer = (n, dMin, dMax, f) => { const a = []; for (let i = 0; i < n; i++) a.push(f(i, dMin + rnd() * (dMax - dMin))); return a; };
  W.mountItems = layer(16, 4200, 6800, (i, d) => ({ d, base: rnd() * 40000, h: 900 + rnd() * 900, r: 650 + rnd() * 500, rot: rnd() * 6 }));
  W.hillItems = layer(14, 1100, 2000, (i, d) => ({ d, base: rnd() * 40000, r: 260 + rnd() * 200, rot: rnd() * 6 }));
  W.treeItems = layer(28, 230, 820, (i, d) => ({ d, base: rnd() * 40000, s: 0.85 + rnd() * 0.5, ph: rnd() * 6 }));
  W.cloudItems = layer(11, 900, 3200, (i, d) => ({ d, base: rnd() * 40000, sy: 40 + rnd() * 230, s: 0.8 + rnd() * 0.8, v: 6 + rnd() * 10 }));
  const inst = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; bg.add(m); return m; };
  W.mount = inst(GEO.cone5, lam("#7d95c8", { flatShading: true }), W.mountItems.length);
  W.caps = inst(GEO.cone5, lam("#ffffff", { flatShading: true }), W.mountItems.length);
  W.hills = inst(GEO.ico, lam("#4fa64a", { flatShading: true }), W.hillItems.length);
  W.trunks = inst(GEO.cyl6, lam("#6b4423", { flatShading: true }), W.treeItems.length);
  W.canopy = inst(GEO.ico, lam("#3f8f2f", { flatShading: true }), W.treeItems.length);
  W.pine1 = inst(GEO.cone8, lam("#2e7d4f", { flatShading: true }), W.treeItems.length);
  W.pine2 = inst(GEO.cone8, lam("#3f9a64", { flatShading: true }), W.treeItems.length);
  W.clouds = inst(GEO.ico, lam("#ffffff", { flatShading: true, emissive: new T.Color("#555555") }), W.cloudItems.length * 4);
  R.world = W;
  applyDecorDensity();
}
function applyDecorDensity() {
  const W = R.world, lo = R.quality === "low";
  W.treeN = lo ? 16 : W.treeItems.length; W.cloudN = lo ? 6 : W.cloudItems.length; W.hillN = lo ? 9 : W.hillItems.length;
}
function setWorldPalette(key) {
  if (R.worldKey === key) return;
  R.worldKey = key; const P = palFor(key), W = R.world;
  if (R.bg.background && R.bg.background.dispose) R.bg.background.dispose();
  R.bg.background = gradTex(P.sky[0], P.sky[1]);
  R.bg.fog.color.set(P.fog);
  W.hemi.color.set(P.hemi[0]); W.hemi.groundColor.set(P.hemi[1]); W.sunL.color.set(P.light);
  R.fgHemi.color.set(P.hemi[0]); R.fgHemi.groundColor.set(P.hemi[1]); R.fgSun.color.set(P.light); R.fgRim.color.set(P.sun);
  R.fgRim.intensity = P.stars ? 2.2 : 1.2; birdHullMat().color.set(P.stars ? "#FFF8EC" : INK);
  W.groundPlane.material.color.set(P.ground);
  W.sun.material.color.set(P.sun); W.glow.material.color.set(P.sun);
  W.mount.material.color.set(P.mount); W.caps.visible = !!P.snow;
  W.hills.material.color.set(P.hill[0]);
  W.trunks.material.color.set(P.trunk); W.canopy.material.color.set(P.canopy[0]);
  W.pine1.material.color.set(P.canopy[0]); W.pine2.material.color.set(P.canopy[1]);
  W.clouds.material.color.set(P.cloud); W.clouds.material.emissive.set(P.cloud).multiplyScalar(0.35);
  W.stars.visible = !!P.stars;
  const round = P.tree === "round"; W.trunks.visible = W.canopy.visible = round; W.pine1.visible = W.pine2.visible = !round;
}
/* wrap an item so it stays within ±span/2 of the camera x at its depth (seamless infinite layer) */
function wrapX(base, camx, span) { return base + span * Math.round((camx - base) / span); }
function updateWorld(S, o) {
  const W = R.world, P = palFor(R.worldKey), v = R.view, gy = S.H - S.groundH, t = o.rm ? 0 : (S.time || 0);
  const camx = R.bgCam.position.x;
  const visW = d => v.viewW * (DC + d) / DC;
  W.groundPlane.position.set(camx, -gy, -7000); W.groundPlane.scale.set(60000, 14000, 1);
  // sun fixed on screen (very far away, moves with the camera)
  const sd = 9000, sx = camx + (P.sunPos[0] - 0.5) * visW(sd), syGame = S.camY + P.sunPos[1] * v.viewH;
  const sy3 = R.bgCam.position.y + (-syGame - R.bgCam.position.y) * (DC + sd) / DC;
  W.sun.position.set(sx, sy3, -sd); W.sun.scale.setScalar(P.sunR);
  W.glow.position.set(sx, sy3, -sd + 10); W.glow.scale.setScalar(P.sunR * 7);
  W.stars.position.set(camx, 0, 0);
  W.stars.material.opacity = o.rm ? 0.8 : 0.7 + 0.15 * Math.sin(t * 0.7);
  let i;
  for (i = 0; i < W.mountItems.length; i++) {
    const it = W.mountItems[i], sp = visW(it.d) + 2 * it.r + 600, x = wrapX(it.base, camx, sp);
    _p.set(x, -gy + it.h / 2 - 60, -it.d); _e.set(0, it.rot, 0); _q.setFromEuler(_e); _s.set(it.r, it.h, it.r); _m.compose(_p, _q, _s); W.mount.setMatrixAt(i, _m);
    _p.set(x, -gy - 60 + it.h * 0.86, -it.d + 1); _s.set(it.r * 0.29, it.h * 0.29, it.r * 0.29); _m.compose(_p, _q, _s); W.caps.setMatrixAt(i, _m);
  }
  W.mount.instanceMatrix.needsUpdate = true; W.caps.instanceMatrix.needsUpdate = true;
  for (i = 0; i < W.hillItems.length; i++) {
    const it = W.hillItems[i], sp = visW(it.d) + 2 * it.r * 2.2 + 400, x = wrapX(it.base, camx, sp);
    _p.set(x, -gy - it.r * 0.25, -it.d); _e.set(0, it.rot, 0); _q.setFromEuler(_e); _s.set(it.r * 2.2, it.r * 0.8, it.r);
    if (i >= W.hillN) _s.set(0, 0, 0);
    _m.compose(_p, _q, _s); W.hills.setMatrixAt(i, _m);
    if (i < 2) {}
  }
  W.hills.instanceMatrix.needsUpdate = true;
  const round = P.tree === "round";
  for (i = 0; i < W.treeItems.length; i++) {
    const it = W.treeItems[i], sp = visW(it.d) + 300, x = wrapX(it.base, camx, sp), s = i < W.treeN ? it.s : 0;
    const sway = Math.sin(t * 1.3 + it.ph) * 0.03;
    _e.set(0, 0, sway); _q.setFromEuler(_e);
    if (round) {
      _p.set(x, -gy + 28 * s, -it.d); _s.set(7 * s, 56 * s, 7 * s); _m.compose(_p, _q, _s); W.trunks.setMatrixAt(i, _m);
      _p.set(x, -gy + 80 * s, -it.d); _s.set(40 * s, 36 * s, 38 * s); _m.compose(_p, _q, _s); W.canopy.setMatrixAt(i, _m);
    } else {
      _p.set(x, -gy + 52 * s, -it.d); _s.set(34 * s, 80 * s, 34 * s); _m.compose(_p, _q, _s); W.pine1.setMatrixAt(i, _m);
      _p.set(x, -gy + 100 * s, -it.d); _s.set(24 * s, 60 * s, 24 * s); _m.compose(_p, _q, _s); W.pine2.setMatrixAt(i, _m);
    }
  }
  W.trunks.instanceMatrix.needsUpdate = W.canopy.instanceMatrix.needsUpdate = W.pine1.instanceMatrix.needsUpdate = W.pine2.instanceMatrix.needsUpdate = true;
  _q.identity();
  for (i = 0; i < W.cloudItems.length; i++) {
    const it = W.cloudItems[i], sp = visW(it.d) + 900, x = wrapX(it.base - t * it.v * 4, camx, sp);
    const y3 = -400 + (-it.sy + 400) * (DC + it.d) / DC, k = (DC + it.d) / DC * it.s * (i < W.cloudN ? 1 : 0);
    const puffs = [[0, 0, 46, 18], [-30, -3, 26, 13], [32, -2, 28, 14], [4, 10, 24, 14]];
    for (let j = 0; j < 4; j++) {
      const pf = puffs[j]; _p.set(x + pf[0] * k, y3 + pf[1] * k, -it.d); _s.set(pf[2] * k, pf[3] * k, pf[2] * 0.6 * k); _m.compose(_p, _q, _s);
      W.clouds.setMatrixAt(i * 4 + j, _m);
    }
  }
  W.clouds.instanceMatrix.needsUpdate = true;
}

/* ---------- gates ---------- */
/* Box whose on-screen silhouette under the oblique projection is EXACTLY [x0,x1] × [gyTop,gyBot] (game coords,
   y down) for a depth of 2h centred on z = 0. Projection: x' = x + KX·z, y'(three) = y − K·z. */
function placeExact(m, x0, x1, gyTop, gyBot, h) {
  const a = x0 + KX * h, b = x1 - KX * h, c = -gyBot + K * h, d = -gyTop - K * h;
  if (b - a < 0.2 || d - c < 0.2) { m.visible = false; return false; }
  m.visible = true; m.position.set((a + b) / 2, (c + d) / 2, 0); m.scale.set(b - a, d - c, 2 * h); return true;
}
/* feedback1: rounded version of placeExact for GEO.pillar. Under the shear x' = x + KX·z an ellipse of half-width s and
   half-depth h reaches sqrt(s² + (KX·h)²), so s is chosen to make the silhouette EXACTLY [x0,x1] (same as the box). The caps
   project like the box faces, so the y extent keeps the box formula. Hitboxes are untouched (sim-core). */
function placeRound(m, x0, x1, gyTop, gyBot, h) {
  const hw = (x1 - x0) / 2, s2 = hw * hw - (KX * h) * (KX * h), c = -gyBot + K * h, d = -gyTop - K * h;
  if (s2 < 0.04 || d - c < 0.2) { m.visible = false; return false; }
  m.visible = true; m.position.set((x0 + x1) / 2, (c + d) / 2, 0); m.scale.set(2 * Math.sqrt(s2), d - c, 2 * h); return true;
}
/* thin decal box lying on a front face at depth z (screen rect [x0,x1]×[gyTop,gyBot] after projection) */
function placeFront(m, x0, x1, gyTop, gyBot, z) {
  if (x1 - x0 < 0.2 || gyBot - gyTop < 0.2) { m.visible = false; return; }
  m.visible = true; m.position.set((x0 + x1) / 2 - KX * z, -(gyTop + gyBot) / 2 + K * z, z); m.scale.set(x1 - x0, gyBot - gyTop, 0.4);
}
/* exact silhouette with an ink rim: the hull (ink) defines the silhouette, the coloured box sits 1.8 px inside */
function placeRimmed(e, idx, x0, x1, gyTop, gyBot, h, hi) {
  const inner = e.inner[idx], hull = e.hull[idx];
  if (gyBot - gyTop < 0.5) { inner.visible = hull.visible = false; return; }
  const P = inner.geometry.userData.round ? placeRound : placeExact, PH = hull.geometry.userData.round ? placeRound : placeExact;
  if (hi) { PH(hull, x0, x1, gyTop, gyBot, h); P(inner, x0 + 1.8, x1 - 1.8, gyTop + 1.8, gyBot - 1.8, h - 0.6); }
  else { hull.visible = false; P(inner, x0, x1, gyTop, gyBot, h); }
}
function setGeo(e, i, geo) { if (e.inner[i].geometry !== geo) { e.inner[i].geometry = geo; e.hull[i].geometry = geo; } }
function newGate() {
  const g = new T.Group(), e = { g, inner: [], hull: [], lamps: [], posts: [], air: null };
  for (let i = 0; i < 8; i++) { // 0 topBody 1 topBand 2 botBand 3 botBody 4..7 rail parts
    const geo = GEO.pillar; // feedback1: pillars, gap collars and rails are all rounded pipes
    const hull = new T.Mesh(geo, basic(INK, { side: T.BackSide })); const inner = new T.Mesh(geo, lam("#ffffff"));
    g.add(hull); g.add(inner); e.hull.push(hull); e.inner.push(inner);
  }
  for (let i = 0; i < 2; i++) { const l = new T.Mesh(GEO.sphLo, basic("#8DF2DC")); g.add(l); e.lamps.push(l); }
  // r2.2 contrast: two-tone outline – a 1 px HALO outside the pillar's vertical sides (cream on light worlds, ink on dark worlds)
  // so the edge separates from dark forest AND from bright sky. Only x grows (±1 px, DESIGN_SYSTEM ±1 px rule); gap-facing edges are untouched.
  e.halo = [0, 1, 2, 3].map(() => new T.Object3D()); // r3: placement proxies only — all halos of all gates draw as ONE instanced mesh (R.haloI, 1 call)
  e.gloss = [0, 1].map(() => { const m = new T.Mesh(GEO.box, basic("#ffffff", { transparent: true, opacity: 0.25, depthWrite: false })); g.add(m); return m; });
  for (let i = 0; i < 2; i++) { const p = new T.Mesh(GEO.cyl6, lam("#8a99aa")); g.add(p); e.posts.push(p); }
  e.air = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: 0x3fa9e0, transparent: true, opacity: 0.12, depthWrite: false, blending: T.AdditiveBlending }));
  g.add(e.air);
  // B-14 / B2: pulse gate state is communicated by shape as well as colour.
  // The paired arrows point outward while the opening grows and inward while it closes.
  const pulseGlyph = new T.Group(); pulseGlyph.name = "pulse-gate-direction"; pulseGlyph.visible = false;
  const pulseBack = new T.Mesh(new T.BoxGeometry(22, 14, 1), basic("#1A1433")); pulseBack.position.z = 0;
  pulseGlyph.add(pulseBack);
  const pulseArrows = [];
  for (const side of [-1, 1]) {
    const shaft = new T.Mesh(new T.BoxGeometry(6, 1.8, 0.9), basic("#FFFFFF"));
    const head = new T.Mesh(new T.ConeGeometry(2.7, 5.5, 3), basic("#FFFFFF"));
    pulseGlyph.add(shaft, head); pulseArrows.push({ side, shaft, head });
  }
  e.pulseGlyph = { group: pulseGlyph, back: pulseBack, arrows: pulseArrows };
  g.add(pulseGlyph);
  // samlad.5: world-unique 3D pipe collar details (shared GEO/materials, 0 hitbox changes)
  const wTop = new T.Group(), wBot = new T.Group();
  const wRingGeo = GEO.cyl6, wPipGeo = GEO.sphLo;
  const wRingT = new T.Mesh(wRingGeo, lam("#4FA84E")), wRingB = new T.Mesh(wRingGeo, lam("#4FA84E"));
  wTop.add(wRingT); wBot.add(wRingB);
  const wPipsT = [], wPipsB = [];
  for (let i = 0; i < 3; i++) {
    const pt = new T.Mesh(wPipGeo, lam("#FFE066")), pb = new T.Mesh(wPipGeo, lam("#FFE066"));
    wTop.add(pt); wBot.add(pb); wPipsT.push(pt); wPipsB.push(pb);
  }
  wTop.visible = false; wBot.visible = false;
  g.add(wTop, wBot);
  e.wDecor = { top: wTop, bot: wBot, ringT: wRingT, ringB: wRingB, pipsT: wPipsT, pipsB: wPipsB };
  R.fg.add(g); R.gates.push(e);
  return e;
}
const PAIR = { classic: 1, drift: 1, pulse: 1, weave: 1, narrow: 1, swinglog: 1, icicle: 1, coconut: 1, crystal: 1, bumble: 1, lantern: 1, jaws: 1, slider: 1, tunnel: 1, choice: 1, orbit: 1, rotor: 1, wasp: 1, fish: 1, crow: 1, cone: 1, storm: 1 }; // swinglog/icicle/coconut/crystal: corridorHit = the whole column is solid in the sim, so the 3D body is solid too
/* premium pass (Martin t221u): pipe material = the world's gate colour × a baked cylinder-shading map (soft dark edges, lit
   left third, faint fluting) so the box pillars read as rounded, finished pipes. Same boxes, same exact silhouettes. */
let PIPE_TEX = null;
function pipeTex() {
  if (PIPE_TEX) return PIPE_TEX;
  const c = document.createElement("canvas"); c.width = 128; c.height = 4; const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, "rgb(150,150,150)"); g.addColorStop(0.1, "rgb(212,212,212)"); g.addColorStop(0.3, "rgb(255,255,255)"); g.addColorStop(0.42, "rgb(246,246,246)");
  g.addColorStop(0.75, "rgb(214,214,214)"); g.addColorStop(0.92, "rgb(172,172,172)"); g.addColorStop(1, "rgb(138,138,138)");
  x.fillStyle = g; x.fillRect(0, 0, 128, 4);
  x.fillStyle = "rgba(0,0,0,0.07)"; for (const u of [0.18, 0.55, 0.66, 0.84]) x.fillRect(Math.round(u * 128), 0, 2, 4); // fluting
  x.fillStyle = "rgba(255,255,255,0.35)"; x.fillRect(Math.round(0.27 * 128), 0, 3, 4);
  PIPE_TEX = new T.CanvasTexture(c); PIPE_TEX.colorSpace = T.SRGBColorSpace; PIPE_TEX.generateMipmaps = false; PIPE_TEX.minFilter = T.LinearFilter;
  return PIPE_TEX;
}
const SKIN_TEX = {};
function skinTex(skin) {
  if (SKIN_TEX[skin]) return SKIN_TEX[skin];
  let tex;
  if (skin.startsWith("ev:")) { const gen = EVENT_SKIN_GEN[skin.slice(3)]; return (SKIN_TEX[skin] = gen ? gen() : pipeTex()); } // säsongsevent (merge): candy/wood only during an event course
  if (window.PIPE_SKINS && PIPE_SKINS.bakeTexture) {
    try {
      const c = PIPE_SKINS.bakeTexture(skin);
      tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
      tex.wrapS = T.ClampToEdgeWrapping; tex.wrapT = T.RepeatWrapping;
      tex.generateMipmaps = false; tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
    } catch (e) { tex = pipeTex(); }
  } else tex = pipeTex();
  SKIN_TEX[skin] = tex; return tex;
}
/* gfx2 ROOT CAUSE of the bright pipe edges: since feedback1 the pillars are smooth cylinders, so the fg back RIM light
   (R.fgRim, there for Tornis) grazes their silhouette normals and paints a hot line along the right edge; together with the
   cream r2.2 "halo" box and the 25 % white gloss / seam-highlight decals this read as white outlines. Fix at the source for
   the pipe material only (Tornis keeps his light rig): a view-space edge falloff (normal·view → soft cylindrical AO toward the
   silhouette, so no light can bloom on the edge), plus the aDark mouth occlusion from the collar lathe. Matte Lambert: no plastic gloss. */
function pipeShade(m) {
  // Graphics Overhaul 2.0 (Fas 5): cylindrical bevel specular, subtle vertical material grain, soft rim light & deep throat AO (0 extra draw calls, 0 hitbox change)
  m.customProgramCacheKey = () => "gfx2-pipe";
  m.onBeforeCompile = sh => {
    sh.vertexShader = "attribute float aDark;\nvarying float vDark;\nvarying vec3 vPipeP;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vDark = aDark;\n  vPipeP = position;");
    sh.fragmentShader = "varying float vDark;\nvarying vec3 vPipeP;\n" + sh.fragmentShader.replace("#include <opaque_fragment>",
      "vec3 nrm = normalize(normal);\n  float gfxE = 1.0 - clamp(abs(nrm.z), 0.0, 1.0);\n  float grain = 0.96 + 0.08 * sin(vPipeP.x * 19.0 + sin(vPipeP.y * 0.08) * 2.2) * cos(vPipeP.y * 0.055);\n  float spec = pow(max(dot(nrm, normalize(vec3(-0.38, 0.30, 0.87))), 0.0), 16.0) * 0.30 * (1.0 - vDark);\n  float rim = pow(gfxE, 2.2) * (0.12 + 0.16 * max(0.0, -nrm.x * 0.5 + 0.5)) * (1.0 - vDark);\n  outgoingLight = (outgoingLight * grain * (1.0 - 0.44 * gfxE * gfxE) + vec3(spec) + vec3(rim * 0.98, rim * 0.99, rim)) * (1.0 - 0.86 * vDark);\n  outgoingLight = outgoingLight / (vec3(1.0) + outgoingLight * 0.06);\n  #include <opaque_fragment>");
  };
}
/* gfx2: soft edge glow for night worlds. Back faces of a 6 px wider pipe drawn additively; the falloff is driven by the OBJECT-SPACE x of the
   wider pipe (planar, so it interpolates exactly across the 20 facets, unlike the normal which steps per facet), so the smoothstep^2 falloff is even across the 6 px instead of
   stepping up at the outer rim (Martin 20:37: tighter, no band) (a gradient, never a crisp line).
   Visual only: the glow is not solid and sits behind the pipe; hitboxes are unchanged. */
function edgeGlowMat(hex) {
  const k = "G" + hex; let m = MATS.get(k);
  if (!m) { m = new T.MeshLambertMaterial({ color: 0x000000, emissive: new T.Color(hex), side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    m.customProgramCacheKey = () => "gfx2-glow";
    m.onBeforeCompile = sh => { sh.vertexShader = "varying float vGX;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  vGX = position.x;"); sh.fragmentShader = "varying float vGX;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", "float gT = clamp((0.5 - abs(vGX)) / 0.07, 0.0, 1.0), gG = gT * gT * (3.0 - 2.0 * gT);\n  outgoingLight *= 0.64 * gG * gG;\n  diffuseColor.a = 1.0;\n  #include <opaque_fragment>"); };
    MATS.set(k, m); }
  return m;
}
function pipeMat(hex, skin) {
  const k = "P" + (skin || "") + hex; let m = MATS.get(k);
  if (!m) {
    m = new T.MeshLambertMaterial({ color: new T.Color(skin && !skin.startsWith("ev:") ? "#ffffff" : hex), map: skin ? skinTex(skin) : pipeTex() });
    pipeShade(m);
    if (skin === "ice" || skin === "frost" || skin === "crystal" || skin === "amethyst") {
      m.transparent = true; m.opacity = skin === "crystal" || skin === "amethyst" ? 0.92 : 0.88; m.depthWrite = true;
    }
    MATS.set(k, m);
  }
  return m;
}
/* säsongsevent gate skins (visual only – same boxes, same silhouettes, same hitboxes): candy-cane stripes / gnarled wood */
const _skinTex = {};
const EVENT_SKIN_GEN = { // merge: renamed from events SKIN_TEX (obst owns SKIN_TEX as the texture cache)
  candy() { if (_skinTex.candy) return _skinTex.candy; const c = document.createElement("canvas"); c.width = 64; c.height = 64; const x = c.getContext("2d");
    x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#D7263D";
    for (let i = -64; i < 128; i += 32) { x.beginPath(); x.moveTo(i, 64); x.lineTo(i + 14, 64); x.lineTo(i + 14 + 64, 0); x.lineTo(i + 64, 0); x.closePath(); x.fill(); }
    const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, "rgba(0,0,0,.28)"); g.addColorStop(0.3, "rgba(255,255,255,.18)"); g.addColorStop(0.45, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.3)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 5); return (_skinTex.candy = t); },
  wood() { if (_skinTex.wood) return _skinTex.wood; const c = document.createElement("canvas"); c.width = 64; c.height = 128; const x = c.getContext("2d");
    x.fillStyle = "#5A3A26"; x.fillRect(0, 0, 64, 128); const r = lcg(0xE7E7);
    for (let i = 0; i < 26; i++) { const x0 = r() * 64, w = 1 + r() * 3; x.strokeStyle = r() < 0.5 ? "rgba(30,16,10,.55)" : "rgba(140,96,60,.45)"; x.lineWidth = w; x.beginPath(); x.moveTo(x0, 0);
      for (let y = 0; y <= 128; y += 16) x.lineTo(x0 + Math.sin(y * 0.05 + i) * 3 + (r() - 0.5) * 2, y); x.stroke(); }
    for (let i = 0; i < 3; i++) { const kx = 10 + r() * 44, ky = 10 + r() * 108; x.fillStyle = "rgba(24,12,8,.7)"; x.beginPath(); x.ellipse(kx, ky, 3.5, 6, 0, 0, 7); x.fill(); x.strokeStyle = "rgba(150,100,60,.5)"; x.lineWidth = 1; x.beginPath(); x.ellipse(kx, ky, 6, 10, 0, 0, 7); x.stroke(); }
    const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, "rgba(0,0,0,.35)"); g.addColorStop(0.3, "rgba(255,220,180,.12)"); g.addColorStop(1, "rgba(0,0,0,.35)"); x.fillStyle = g; x.fillRect(0, 0, 64, 128);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1, 3); return (_skinTex.wood = t); }
};
/* rivets on the gap bands + seam rings on the pillar fronts: 3 instanced draws for ALL gates (mid-phone budget) */
function pipeDecals() {
  if (R.pipeDeco) return R.pipeDeco;
  const mk = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; R.fg.add(m); return m; };
  const ringM = new T.MeshLambertMaterial({ color: new T.Color("#5A5560") }); pipeShade(ringM);
  R.pipeDeco = { rivet: mk(GEO.sphLo, new T.MeshLambertMaterial({ color: new T.Color("#B8B2A4"), emissive: new T.Color("#1c1a16") }), 192), seam: mk(GEO.pillar, ringM, 64),
    seamHi: mk(GEO.box, basic("#FFFFFF", { transparent: true, opacity: 0.28, depthWrite: false }), 1), o: new T.Object3D() }; // gfx2: seamHi retired (white line)
  return R.pipeDeco;
}

/* High-quality, instanced pipe decorations (high tier only). Stay inside or at the rim of the pillar silhouette. */
function pipeSkinFX() {
  if (R.pipeSkinFX) return R.pipeSkinFX;
  const mk = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.visible = false; R.fg.add(m); return m; };
  R.pipeSkinFX = {
    ice: mk(GEO.cone8, new T.MeshLambertMaterial({ color: new T.Color("#E8F6FF"), transparent: true, opacity: 0.92 }), 80),
    moss: mk(GEO.sphLo, new T.MeshLambertMaterial({ color: new T.Color("#4A7A38") }), 96),
    node: mk(GEO.cyl10, new T.MeshLambertMaterial({ color: new T.Color("#6B5A2A") }), 80),
    shard: mk(GEO.ico, new T.MeshLambertMaterial({ color: new T.Color("#B47FE8"), emissive: new T.Color("#3A1E6A") }), 64),
    nub: mk(GEO.sphLo, new T.MeshLambertMaterial({ color: new T.Color("#E0896A") }), 80),
    o: new T.Object3D()
  };
  return R.pipeSkinFX;
}
function instAt(mesh, n, max, o, x, y, z, sx, sy, sz, rx, ry, rz) {
  if (n >= max) return n;
  o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx || 0, ry || 0, rz || 0); o.updateMatrix();
  mesh.setMatrixAt(n, o.matrix); return n + 1;
}
function placeSkinDecor(FX, c, ob, skin, x, w, top, bot, gy, S, o) {
  const z = 28, cx = x + w / 2, camY = S.camY || 0;
  const ph = (ob.ph || 0);
  if (skin === "ice" || skin === "frost") {
    // icicles at the band corners (gap-facing, at the sides — not the playable centre)
    for (const sx of [x + 8, x + w - 8]) {
      const h = 16 + (skin === "ice" ? 6 : 2);
      c.nIce = instAt(FX.ice, c.nIce, 80, o, sx - KX * (z + 2), -(top + h / 2) + K * (z + 2), z + 2, 3.4, h, 3.4, Math.PI, 0, 0);
    }
    // a few along the outer sides, hanging down the pillar (outside the gap)
    if (top > camY + 40) {
      for (const [sx, sy] of [[x + 6, top - 36], [x + w - 6, top - 58]]) {
        c.nIce = instAt(FX.ice, c.nIce, 80, o, sx - KX * z, -(sy) + K * z, z, 2.6, 14, 2.6, Math.PI, 0, 0);
      }
    }
  }
  if (skin === "moss") {
    for (const [u, v, r] of [[0.22, 0.18, 5], [0.78, 0.28, 4.2], [0.4, 0.55, 5.5], [0.15, 0.8, 4], [0.7, 0.72, 4.8]]) {
      const py = top > 20 ? (camY + 20 + u * Math.max(20, top - camY - 40)) : bot + 30 + v * 80;
      const px = x + 10 + u * (w - 20);
      c.nMoss = instAt(FX.moss, c.nMoss, 96, o, px - KX * (z + 2), -py + K * (z + 2), z + 2, r, r * 0.7, r, 0, 0, ph);
    }
  }
  if (skin === "bamboo") {
    const segs = [];
    for (let sy = top - 20; sy > camY + 16; sy -= 38) segs.push(sy);
    for (let sy = bot + 20; sy < gy - 16; sy += 38) segs.push(sy);
    for (const sy of segs) {
      c.nNode = instAt(FX.node, c.nNode, 80, o, cx - KX * (z + 1), -sy + K * (z + 1), z + 1, (w / 2) + 2, 5, (w / 2) + 2, 0, 0, 0);
    }
  }
  if (skin === "crystal" || skin === "amethyst") {
    for (const [u, v, r] of [[0.25, 0.2, 4], [0.7, 0.35, 5], [0.4, 0.65, 4.5], [0.8, 0.8, 3.6]]) {
      const py = top > 30 ? camY + 24 + v * Math.max(24, top - camY - 40) : bot + 24 + v * 90;
      const px = x + 12 + u * (w - 24);
      c.nShard = instAt(FX.shard, c.nShard, 64, o, px - KX * (z + 3), -py + K * (z + 3), z + 3, r, r * 1.4, r, 0.4, ph, 0.2);
    }
  }
  if (skin === "coral") {
    for (const [u, v, r] of [[0.2, 0.25, 5], [0.75, 0.2, 6], [0.4, 0.5, 4.5], [0.65, 0.75, 5.5], [0.3, 0.85, 4]]) {
      const py = top > 30 ? camY + 20 + v * Math.max(20, top - camY - 30) : bot + 20 + v * 100;
      const px = x + 8 + u * (w - 16);
      c.nNub = instAt(FX.nub, c.nNub, 80, o, px - KX * (z + 3), -py + K * (z + 3), z + 3, r, r * 0.8, r, 0, 0, ph);
    }
  }
  if (skin === "wood") {
    // bark knots as small darker spheres on the front
    for (const [u, v, r] of [[0.35, 0.3, 3.2], [0.62, 0.62, 2.8]]) {
      const py = top > 30 ? camY + 20 + v * Math.max(20, top - camY - 30) : bot + 30 + v * 80;
      const px = x + u * w;
      c.nNub = instAt(FX.nub, c.nNub, 80, o, px - KX * (z + 2), -py + K * (z + 2), z + 2, r, r * 0.7, r * 0.8, 0, 0, 0);
    }
  }
  return c;
}
function flushSkinDecor(FX, nIce, nMoss, nNode, nShard, nNub) {
  const set = (m, n) => { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; };
  set(FX.ice, nIce); set(FX.moss, nMoss); set(FX.node, nNode); set(FX.shard, nShard); set(FX.nub, nNub);
}

function updateGates(S, o) {
  const gy = S.H - S.groundH, hi = R.quality === "high", pal = o.gatePal, v = R.view;
  if (!S.worldKey && o.worldKey) S.worldKey = o.worldKey;
  for (const e of R.gates) { e.used = false; }
  // merge: event gate skin (pal.skin candy/wood) is applied per obstacle below, only while an event course is active
  const evSkin = pal && pal.skin && EVENT_SKIN_GEN[pal.skin] ? "ev:" + pal.skin : null;
  const PD = pipeDecals(), dO = PD.o; let nRiv = 0, nSeam = 0;
  const FX = pipeSkinFX(); let nIce = 0, nMoss = 0, nNode = 0, nShard = 0, nNub = 0;
  const rivet = (gx, gyv, z) => { if (nRiv >= 192) return; dO.position.set(gx - KX * z, -gyv + K * z, z); dO.scale.set(2.3, 2.3, 1.4); dO.rotation.set(0, 0, 0); dO.updateMatrix(); PD.rivet.setMatrixAt(nRiv++, dO.matrix); };
  // gfx2: metal bracket ring (exact pillar silhouette, 0.9 px proud at the front) + two bolts on its front arc
  const seam = (x0, x1, gyv) => { if (nSeam >= 64) return; const h = 26.9; dO.rotation.set(0, 0, 0); dO.scale.set(1, 1, 1);
    if (!placeRound(dO, x0, x1, gyv - 3.5, gyv + 3.5, h)) return; dO.updateMatrix(); PD.seam.setMatrixAt(nSeam++, dO.matrix);
    const s = dO.scale.x / 2, cx = (x0 + x1) / 2; for (const u of [-0.5, 0.5]) { const z = h * Math.sqrt(1 - u * u) + 0.4; rivet(cx + u * s + KX * z, gyv, z); } };
  const bolts = (x0, x1, gyv, h) => { const hw = (x1 - x0) / 2, s = Math.sqrt(Math.max(0, hw * hw - (KX * h) * (KX * h))), cx = (x0 + x1) / 2;
    for (const u of [-0.62, 0, 0.62]) { const z = h * Math.sqrt(1 - u * u) + 0.4; rivet(cx + u * s + KX * z, gyv, z); } };
  // readability: the ink rim of the 2D look disappears on dark worlds (dusk/neon/night) ⇒ rim in the world's band accent there
  _c.set(pal.gate); const dark = !!pal.rim || (0.2126 * _c.r + 0.7152 * _c.g + 0.0722 * _c.b) < 0.06; // pal.rim: explicit event rim (säsongsevent)
  // contrast guard (BANOR_granskning P1-4): judge the world's SKINS against its sky/fog/ground, not the old gate tint
  const wp = palFor(S.worldKey || o.worldKey), CG = window.PIPE_SKINS && PIPE_SKINS.worldGuard
    ? PIPE_SKINS.worldGuard(S.worldKey || o.worldKey || "meadow", [].concat(wp.sky || [], wp.fog || [], wp.ground || [])) : null;
  R.debug.contrastGuard = CG && { world: S.worldKey || o.worldKey, min: CG.min, ok: CG.ok, mode: CG.mode, rimRatio: CG.rimRatio };
  const guardOn = !evSkin && !pal.rim && !!(CG && !CG.ok); // event course: the event palette owns the rim
  const glowMode = !pal.rim && (guardOn ? CG.mode === "dark" : dark); // gfx2 (Martin 20:05): night worlds – no hard light rim line, a soft warm edge glow instead
  const rimHex = pal.rim ? pal.rim : glowMode ? "#05030B" : guardOn ? CG.rim : "#1A1433";
  const haloHex = guardOn ? (CG.mode === "dark" ? CG.halo : "#2A1C2E") : (dark ? "#05030B" : "#2A1C2E"); // gfx2 ROOT CAUSE #1: the contrast guard's light-mode halo was cream #FFF4DC (2 px, meadow/tropic/winter guard is ON) → dark ink; the ink rim + halo keep the edge ≥ 3:1 // gfx2: the cream light-world halo was one of the white outlines → soft dark ink
  const rimMat = basic(rimHex, { side: T.BackSide }), // r3: neon rim = band accent lifted 30 % toward white (≥ 4.5:1 on the Magi night sky)
    haloMat = glowMode ? edgeGlowMat("#" + new T.Color(pal.band).lerp(new T.Color("#FFB070"), 0.45).getHexString()) : basic(haloHex, { side: T.BackSide }), hw = glowMode ? 6 : (dark || guardOn) ? 2 : 1; // guard/dark: 2 px halo
  let free = 0;
  R.debug.lastBounds = null;
  const used = [];
  for (const ob of S.pipes) {
    if (ob.x > S.W + v.offX + 140 || ob.x + (ob.w || 78) < -v.offX - 140) continue;
    let e = R.gateMap.get(ob);
    if (!e || e.used) {
      while (free < R.gates.length && (R.gates[free].used || R.gates[free].owner && S.pipes.indexOf(R.gates[free].owner) >= 0 && R.gates[free].owner !== ob)) free++;
      e = free < R.gates.length ? R.gates[free] : newGate();
      R.gateMap.set(ob, e); e.owner = ob;
    }
    e.used = true; e.g.visible = true; used.push({ ob, e });
    const w = ob.w || 78, x = ob.x, top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
    for (const m of e.inner) m.visible = false; for (const m of e.hull) m.visible = false;
    for (const m of e.lamps) m.visible = false; for (const m of e.posts) m.visible = false; e.air.visible = false;
    if (e.pulseGlyph) e.pulseGlyph.group.visible = false;
    if (e.wDecor) { e.wDecor.top.visible = false; e.wDecor.bot.visible = false; }
    for (const m of e.gloss) m.visible = false; for (const m of e.hull) m.material = rimMat; for (const m of e.halo) m.visible = false;
    const skin = evSkin || (window.PIPE_SKINS && PIPE_SKINS.variant(ob, S)) || "wood"; // world skin by default; event skin only during an event course
    const spal = evSkin ? pal : (window.PIPE_SKINS && PIPE_SKINS.palOf(skin, S)) || pal;
    const gateMat = pipeMat(spal.gate, skin), bandMat = evSkin ? pipeMat(pal.band) : pipeMat(spal.band, skin), lampMat = basic(spal.lamp), railMat = pipeMat(spal.gate, skin);
    if (PAIR[ob.fam]) {
      setGeo(e, 1, GEO.collarDown); setGeo(e, 2, GEO.collarUp); setGeo(e, 4, GEO.collarDown); setGeo(e, 6, GEO.collarUp); setGeo(e, 5, GEO.pillar);
      // identity.js drawGatePair: pillars [x, x+w], bands [x−6, x+w+6] × 22 px at the gap
      for (const i of [0, 3]) e.inner[i].material = gateMat; for (const i of [1, 2]) e.inner[i].material = bandMat;
      if (top > -20) { placeRimmed(e, 0, x, x + w, S.camY - 80, top - 12, 26, hi || guardOn); placeRound(e.halo[0], x - hw, x + w + hw, S.camY - 80, top - 12, 26.6); }
      // r3: the bands get the same side halo, stopping 3 px short of the gap edge so the gap edge stays pure ink (R6)
      if (top > 0) { placeRimmed(e, 1, x - 6, x + w + 6, top - 22, top, 32, hi || guardOn); placeRound(e.halo[2], x - 6 - hw, x + w + 6 + hw, top - 22, top - 3, 32.6); }
      if (bot < gy) { placeRimmed(e, 2, x - 6, x + w + 6, bot, bot + 22, 32, hi || guardOn); placeRound(e.halo[3], x - 6 - hw, x + w + 6 + hw, bot + 3, bot + 22, 32.6); }
      if (bot < gy + 20) { placeRimmed(e, 3, x, x + w, bot + 12, gy + 40, 26, hi || guardOn); placeRound(e.halo[1], x - hw, x + w + hw, bot + 12, gy + 40, 26.6); }
      // gloss line (identity.js: 6 px white 25 % on the pillar), lying on the front face
      if (false && top - 40 > S.camY) placeFront(e.gloss[0], x + 10, x + 16, S.camY - 10, top - 40, 26.3);
      if (false && gy - 10 > bot + 40) placeFront(e.gloss[1], x + w - 18, x + w - 12, bot + 40, gy - 10, 26.3);
      // premium: two rivets per band front + seam rings every 120 px along the visible pillar (decals on the front face only)
      { // gfx2: bolts on the collars + bracket rings along the pipe, both tiers (2 instanced draws for all gates)
        if (top > 0) bolts(x - 6, x + w + 6, top - 13, 32);
        if (bot < gy) bolts(x - 6, x + w + 6, bot + 13, 32);
        for (let sy = top - 12 - 70; sy > S.camY + 10; sy -= 120) seam(x, x + w, sy);
        for (let sy = bot + 12 + 70; sy < gy - 14; sy += 120) seam(x, x + w, sy);
      }
      // gap lanterns on the band fronts (projected centre = the 2D lantern position)
      const lz = 33;
      if (top > 0) { const l = e.lamps[0]; l.visible = true; l.material = lampMat; l.scale.setScalar(3.2); l.position.set(x + w / 2 - KX * lz, -(top - 11) + K * lz, lz); }
      if (bot < gy) { const l = e.lamps[1]; l.visible = true; l.material = lampMat; l.scale.setScalar(3.2); l.position.set(x + w / 2 - KX * lz, -(bot + 11) + K * lz, lz); }
      if ((ob.fam === "narrow" || (ob.fam === "choice" && !ob.single)) && ob.gapY2 != null) { // stor polish: Vägval reuses the two-opening body
        const top2 = ob.gapY2 - (ob.gap2 || ob.gap) / 2, bot2 = ob.gapY2 + (ob.gap2 || ob.gap) / 2;
        for (const i of [4, 5, 6]) e.inner[i].material = (i === 5 ? gateMat : bandMat);
        if (bot + 12 < top2 - 12) placeRimmed(e, 5, x, x + w, bot + 12, top2 - 12, 26, hi);
        if (top2 > 0) placeRimmed(e, 4, x - 6, x + w + 6, top2 - 22, top2, 32, hi);
        if (bot2 < gy) placeRimmed(e, 6, x - 6, x + w + 6, bot2, bot2 + 22, 32, hi);
        if (bot2 + 12 < gy + 40) placeRimmed(e, 3, x, x + w, bot2 + 12, gy + 40, 26, hi);
        if (hi) placeRound(e.halo[1], x - hw, x + w + hw, bot2 + 12, gy + 40, 26.6);
      }
      // samlad.5: world-unique 3D pipe collar details (meadow flowers/moss, tropic liana, sunset copper, winter snow/icicles, magic runes)
      if (e.wDecor) {
        const wk = String(S.worldKey || o.worldKey || "meadow").toLowerCase();
        const wd = e.wDecor, cx = x + w / 2, rw = w + 16, rz = 34;
        const WSTYLE = {
          meadow: { kind: "moss-flowers", ring: "#5BC458", pips: ["#FFE57A", "#FFF4D2", "#FF9EC7"], ry: 5.4, py: 4.8, pz: 35.5, emissive: false, pipGlow: true },
          tropic: { kind: "liana-rings",  ring: "#34A853", pips: ["#B6FF7A", "#FFE066", "#7BF592"], ry: 5.6, py: 4.5, pz: 35.5, emissive: false, pipGlow: true },
          sunset: { kind: "copper-bands", ring: "#FFB65C", pips: ["#FFF0B8", "#FFD07A", "#FFF0B8"], ry: 5.4, py: 4.2, pz: 35.8, emissive: true,  pipGlow: true },
          winter: { kind: "snow-icicles", ring: "#7CE0FF", pips: ["#E8FAFF", "#A8EEFF", "#E8FAFF"], ry: 5.6, py: 5.2, pz: 35.8, emissive: true,  pipGlow: true },
          magic:  { kind: "arcane-runes", ring: "#C48AFF", pips: ["#6CF7FF", "#F5C2FF", "#6CF7FF"], ry: 5.4, py: 4.5, pz: 35.8, emissive: true,  pipGlow: true }
        };
        const st = WSTYLE[wk] || WSTYLE.meadow;
        const rMat = st.emissive ? basic(st.ring) : lam(st.ring);
        if (top > 12) {
          wd.top.visible = true;
          wd.ringT.material = rMat;
          wd.ringT.position.set(cx - KX * rz, -(top - 6) + K * rz, rz * 0.52);
          wd.ringT.scale.set(rw * 0.56, st.ry, 35);
          wd.ringT.rotation.z = wk === "tropic" ? 0.05 : 0;
          for (let i = 0; i < 3; i++) {
            const p = wd.pipsT[i], fx = (i - 1) * (w * 0.31);
            p.material = (st.emissive || st.pipGlow) ? basic(st.pips[i]) : lam(st.pips[i]);
            const dropY = wk === "winter" ? 2.8 : (wk === "meadow" ? -2.0 : 0);
            p.position.set(cx + fx - KX * st.pz, -(top - 8 + dropY) + K * st.pz, st.pz);
            p.scale.set(wk === "winter" ? 2.8 : st.py, wk === "winter" ? 5.6 : st.py, 2.8);
          }
        }
        if (bot < gy - 12) {
          wd.bot.visible = true;
          wd.ringB.material = rMat;
          wd.ringB.position.set(cx - KX * rz, -(bot + 6) + K * rz, rz * 0.52);
          wd.ringB.scale.set(rw * 0.56, st.ry, 35);
          wd.ringB.rotation.z = wk === "tropic" ? -0.05 : 0;
          for (let i = 0; i < 3; i++) {
            const p = wd.pipsB[i], fx = (i - 1) * (w * 0.31);
            p.material = (st.emissive || st.pipGlow) ? basic(st.pips[i]) : lam(st.pips[i]);
            const offY = wk === "meadow" ? -2.0 : 0;
            p.position.set(cx + fx - KX * st.pz, -(bot + 8 + offY) + K * st.pz, st.pz);
            p.scale.set(st.py, st.py, 2.8);
          }
        }
        R.debug.pipeWorldDetail = { world: wk, kind: st.kind, active: used.length };
      }
      if (hi) { const c = placeSkinDecor(FX, { nIce, nMoss, nNode, nShard, nNub }, ob, skin, x, w, top, bot, gy, S, dO);
        nIce = c.nIce; nMoss = c.nMoss; nNode = c.nNode; nShard = c.nShard; nNub = c.nNub; }
      if (ob.fam === "pulse" && e.pulseGlyph) {
        const openness = (ob.gap - 130) / Math.max(1, ob.baseGap + ob.amp - 130);
        const direction = Math.cos((ob.t / ob.period) * Math.PI * 2 + ob.ph) > 0 ? 1 : -1;
        const glyph = e.pulseGlyph; glyph.group.visible = true;
        glyph.group.position.set(x + w / 2 - KX * 34, -(top - 11) + K * 34, 34);
        glyph.back.material.color.set(openness > 0.45 ? "#245D46" : "#713B43");
        for (const a of glyph.arrows) {
          const point = direction > 0 ? a.side : -a.side;
          a.head.position.set(a.side * 7, 0, 1.2);
          a.head.rotation.z = point > 0 ? -Math.PI / 2 : Math.PI / 2;
          a.shaft.position.set(a.side * 7 - point * 3.1, 0, 1.0);
        }
      }
    } else if (ob.fam === "wind") {
      // Audit 1.0: pure updraft/downdraft wind zone — NO solid pillars or gate rails!
      e.air.visible = true;
      e.air.material.color.set(ob.dir < 0 ? "#3FD9A8" : "#F2A33A");
      e.air.material.opacity = 0.22;
      e.air.position.set(x + w / 2, -(S.camY + gy) / 2, -24); e.air.scale.set(w - 14, gy - S.camY, 24);
    } else if (ob.fam === "gust") {
      // Audit 1.0: gust has no solid hit — HAZ.gusts renders the streaked wind column, no fake gate pillars
    } else {
      // identity.js drawGateRails: two 8 px rails at x+1 and x+w−9 with 12×8 bands at the gap (same corridor as corridorHit)
      let k = 4; for (const i of [4, 5, 6, 7]) setGeo(e, i, GEO.pillar); setGeo(e, 1, GEO.collarDown); setGeo(e, 2, GEO.collarUp);
      const RW = 8, RD = 5;
      for (const rx of [x + 1, x + w - 1 - RW]) {
        for (const i of [k, k + 1]) { e.inner[i].material = railMat; }
        if (top > 0) { placeRimmed(e, k, rx, rx + RW, S.camY - 40, top - 6, RD, hi); }
        if (bot < gy) { placeRimmed(e, k + 1, rx, rx + RW, bot + 6, gy + 10, RD, hi); }
        k += 2;
      }
      if (top > 0) { e.inner[1].material = bandMat; placeRimmed(e, 1, x - 1, x + w + 1, top - 8, top, 6, hi); }
      if (bot < gy) { e.inner[2].material = bandMat; placeRimmed(e, 2, x - 1, x + w + 1, bot, bot + 8, 6, hi); }
    }
  }
  for (const e of R.gates) if (!e.used) { e.g.visible = false; e.owner = null; }
  PD.rivet.count = nRiv; PD.rivet.visible = nRiv > 0; PD.rivet.instanceMatrix.needsUpdate = true;
  PD.seam.count = PD.seamHi.count = nSeam; PD.seam.visible = PD.seamHi.visible = nSeam > 0; PD.seam.instanceMatrix.needsUpdate = PD.seamHi.instanceMatrix.needsUpdate = true;
  PD.rivet.material.color.set(dark ? "#" + new T.Color(pal.band).lerp(new T.Color("#FFFFFF"), 0.3).getHexString() : "#B8B2A4"); // gfx2: brushed-metal bolts, not cream dots
  if (!R.haloI) { R.haloI = new T.InstancedMesh(GEO.pillar, haloMat, 64); R.haloI.frustumCulled = false; R.fg.add(R.haloI); }
  let nh = 0; R.haloI.material = haloMat;
  for (const { e } of used) for (const m of e.halo) if (m.visible && nh < 64) { m.updateMatrix(); R.haloI.setMatrixAt(nh++, m.matrix); }
  R.haloI.count = nh; R.haloI.visible = nh > 0; R.haloI.instanceMatrix.needsUpdate = true;
  flushSkinDecor(FX, nIce, nMoss, nNode, nShard, nNub);
  R._used = used;
}

/* ---------- frustum culling for instanced meshes (integration2, "frustumCulled = false" clean-up) ----------
   ~60 InstancedMesh objects were created with frustumCulled = false because three.js only knows the BASE geometry's bounds,
   so a whole draw would be culled while its instances are on screen. Fix: for every InstancedMesh in the bg/fg scenes we compute
   a real bounding sphere over the live instances (InstancedMesh.computeBoundingSphere) and re-enable culling – recomputed ONLY
   when instanceMatrix.version or count changed (cheap: most meshes update every frame anyway, ~1-3k matrices in total).
   Left OFF on purpose (documented in INTEGRATION2.md): plain Mesh / Points / SkinnedMesh-like objects (ridges, sky, ribbons,
   CPU-skinned birds – vertices move outside the rest-pose bounds), InstancedMesh whose MATERIAL has an onBeforeCompile vertex
   hook (shader sway/bend/drift moves vertices away from the instance origin), meshes that are not visible or have count 0,
   and anything tagged userData.noCull. Discovery of newly built meshes runs every 20 frames; until found they stay uncullable
   (= old behaviour), so nothing can disappear because it was missed. ?cull=0 switches the whole pass off (A/B tests). */
const _plainHook = (() => { try { return new T.MeshBasicMaterial().onBeforeCompile; } catch (e) { return null; } })();
const CULL = { on: !/[?&]cull=0\b/.test(location.search), list: [], tick: 0, skipHook: 0, skipTag: 0, culled: 0, n: 0 };
function cullDiscover(root) {
  root.traverse(o => {
    if (!o.isInstancedMesh || o.userData._cullSeen) return;
    o.userData._cullSeen = true;
    const mats = [].concat(o.material || []);
    if (o.userData.noCull || o.userData.cullPad === false) { CULL.skipTag++; return; }
    if (mats.some(mt => mt && mt.onBeforeCompile !== _plainHook) || (o.geometry && o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length)) { CULL.skipHook++; return; }
    CULL.list.push({ m: o, ver: -1, cnt: -1 });
  });
}
function cullPass() {
  if (!CULL.on) { if (CULL.list.length) { for (const c of CULL.list) c.m.frustumCulled = false; CULL.list.length = 0; CULL.tick = 0; } return; }
  if (CULL.tick++ % 20 === 0) { cullDiscover(R.bg); cullDiscover(R.fg); }
  let culled = 0;
  for (let i = CULL.list.length - 1; i >= 0; i--) {
    const c = CULL.list[i], m = c.m;
    if (!m.parent) { CULL.list.splice(i, 1); continue; }
    if (!m.visible || m.count < 1) { if (m.frustumCulled) m.frustumCulled = false; continue; } // nothing drawn / state in flux → stay on the old always-draw path
    if (m.count !== c.cnt || m.instanceMatrix.version !== c.ver) {
      m.computeBoundingSphere(); c.cnt = m.count; c.ver = m.instanceMatrix.version;
      const b = m.boundingSphere; if (b) b.radius = b.radius * 1.04 + 2; // small safety margin
    }
    if (m.boundingSphere && m.boundingSphere.radius > 0) { m.frustumCulled = true; culled++; } else m.frustumCulled = false;
  }
  CULL.culled = culled; CULL.n = CULL.list.length;
}
/* ---------- bird ---------- */
function updateBird(S, o) {
  const B = o.bird;
  let bird = R.bird;
  const palKey = B.pal.join(",") + "|" + B.palId;
  if (bird.palKey !== palKey) { // rebuild for a new bird (geometry shared, materials cached)
    const eq = Object.assign({}, bird.equipKeys || {});
    R.fg.remove(bird.root); disposeTree(bird.root);
    bird = R.bird = makeBird(B.pal, B.palId); bird.palKey = palKey; bird.equipKeys = eq; R.fg.add(bird.root);
    for (const h of bird.hulls) h.visible = R.quality === "high";
  }
  // equipment through sockets
  const hatDef = B.hat && EQUIP[B.hat];
  equip(bird, "head", hatDef && hatDef.slot === "head" ? B.hat : null, () => hatDef.build());
  equip(bird, "eyes", hatDef && hatDef.slot === "eyes" ? B.hat : null, () => hatDef.build());
  equip(bird, "neck", B.scarf ? "scarf:" + B.scarf + ":" + (B.scarf2 || "") : "scarf:" + B.pal[5], () => buildScarf(B.scarf || B.pal[5], B.scarf2));
  equip(bird, "tail", B.trail ? "trail:" + B.trail.col + ":" + (B.trail.dots || "") : null, () => buildTrail(B.trail.col, B.trail.dots));
  const t = S.time || 0, rm = o.rm;
  const root = bird.root;
  // samlad.5: Tornis 3D visual reactions (100% render-only, 0 physics changes)
  if (!R.birdFx) {
    const puffs = [];
    for (let i = 0; i < 5; i++) {
      const m = new T.Mesh(GEO.sphLo, basic("#FFF5E0", { transparent: true, opacity: 0.85 }));
      m.visible = false; R.fg.add(m);
      puffs.push({ m, x: 0, y: 0, vx: 0, vy: 0, life: 0 });
    }
    R.birdFx = { rollT: 0, puffT: 0, gustT: 0, lastBoost: 0, lastClear: false, nearCd: 0, prevT: t, puffs };
  }
  const bfx = R.birdFx;
  const fdt = Math.max(0.001, Math.min(0.05, t - (bfx.prevT || t))); bfx.prevT = t;
  const boostNow = (window.Fartringar && Fartringar.boostT) ? Fartringar.boostT : 0;
  const isClearNow = S.state === "clear";
  if (!rm && ((boostNow > bfx.lastBoost + 0.05) || (isClearNow && !bfx.lastClear))) bfx.rollT = 0.65;
  bfx.lastBoost = boostNow; bfx.lastClear = isClearNow;
  if (bfx.nearCd > 0) bfx.nearCd = Math.max(0, bfx.nearCd - fdt);
  // Near-miss detection (cosmetic feather puff when grazing within 18 px of a pipe lip while alive)
  if (!rm && !B.dead && !B.menu && S.state === "playing" && bfx.nearCd <= 0 && S.pipes) {
    for (let i = 0; i < S.pipes.length; i++) {
      const ob = S.pipes[i];
      if (!ob || !PAIR[ob.fam]) continue;
      if (B.x >= ob.x - 4 && B.x <= ob.x + (ob.w || 78) + 4) {
        const topE = ob.gapY - ob.gap / 2, botE = ob.gapY + ob.gap / 2;
        if ((B.y - topE < 22 && B.y > topE) || (botE - B.y < 22 && B.y < botE)) {
          bfx.nearCd = 0.75; bfx.puffT = 0.45;
          for (let k = 0; k < bfx.puffs.length; k++) {
            const pf = bfx.puffs[k];
            pf.x = B.x - 6; pf.y = B.y + (k - 2) * 3;
            pf.vx = -65 - k * 14; pf.vy = (k - 2) * 28;
            pf.life = 0.42; pf.m.visible = true;
          }
          break;
        }
      }
    }
  }
  // Wind gust tremor detection
  let inGust = false;
  if (!rm && !B.dead && !B.menu && S.pipes) {
    for (let i = 0; i < S.pipes.length; i++) {
      const ob = S.pipes[i];
      if (ob && (ob.fam === "wind" || ob.fam === "gust") && B.x >= ob.x - 10 && B.x <= ob.x + (ob.w || 80) + 10) { inGust = true; break; }
    }
  }
  if (inGust) bfx.gustT = 0.22; else if (bfx.gustT > 0) bfx.gustT = Math.max(0, bfx.gustT - fdt);
  if (bfx.rollT > 0) bfx.rollT = Math.max(0, bfx.rollT - fdt);
  for (let k = 0; k < bfx.puffs.length; k++) {
    const pf = bfx.puffs[k];
    if (pf.life > 0) {
      pf.life -= fdt; pf.x += pf.vx * fdt; pf.y += pf.vy * fdt;
      const a = Math.max(0, pf.life / 0.42);
      pf.m.visible = a > 0.02; pf.m.position.set(pf.x, -pf.y, 12);
      pf.m.scale.setScalar(2.4 + (1 - a) * 2.2); pf.m.material.opacity = a * 0.85;
    } else pf.m.visible = false;
  }
  const rollSpin = bfx.rollT > 0 ? ((0.65 - bfx.rollT) / 0.65) * Math.PI * 2 : 0;
  const gustShakeY = bfx.gustT > 0 ? Math.sin(t * 52) * 2.2 : 0;
  const gustShakeR = bfx.gustT > 0 ? Math.sin(t * 46) * 0.09 : 0;
  root.position.set(B.x, -(B.y + gustShakeY), 0); root.scale.setScalar(B.scale);
  root.rotation.set(rollSpin, 0, -B.rot + gustShakeR);
  // slight yaw/bank so the near flank and the top of the wings read as 3D
  bird.rig.rotation.set(B.menu && !rm ? 0.28 + Math.sin(t * 0.6) * 0.1 : 0.26, B.menu && !rm ? -0.35 + Math.sin(t * 0.5) * 0.25 : -0.32, 0);
  // wings: wingDeg (identity.wingAngle: −28 at the flap peak, +8 diving, ±3 gliding) → elevation about the body axis
  const wc = B.dead ? { a: -0.3, sweep: 0.4 } : B.menu ? { a: 0.25 + (rm ? 0 : Math.sin(t * 0.45 * Math.PI * 2) * 0.12), sweep: 0 } : wingCycle(B.since != null ? B.since * 1000 : null, B.vy, t, rm);
  bird.parts.wingL.rotation.set(-wc.a, wc.sweep * 0.5, 0);
  bird.parts.wingR.rotation.set(wc.a, -wc.sweep * 0.5, 0);
  bird.parts.tail.rotation.z = rm ? 0 : Math.sin(t * 3.1) * 0.06 - Math.max(-0.2, Math.min(0.25, B.vy / 2400));
  // eyes: blink / dead / happy
  for (const e of bird.parts.eyes) e.scale.y = B.dead ? 0.15 : B.blink ? 0.12 : B.happy ? 0.55 : 1;
  // equipment animation
  const neck = bird.equip.neck && bird.equip.neck.obj.getObjectByName("scarfTails");
  if (neck) for (const s of neck.children) { const i = s.userData.i; s.rotation.z = rm ? -0.2 : -0.2 + Math.sin(t * 2.2 * Math.PI * 2 + i) * 0.18 - Math.max(-0.3, Math.min(0.4, B.vy / 900)); }
  const hd = bird.equip.head && bird.equip.head.obj.getObjectByName("spin"); if (hd) hd.rotation.y = rm ? 0.6 : t * 14;
  const tr = bird.equip.tail && bird.equip.tail.obj; if (tr) for (const s of tr.children) if (s.userData.i != null) s.rotation.z = rm ? 0 : Math.sin(t * 9 + s.userData.i * 2) * 0.12;
  // contact shadow on the ground top face
  const gy = S.H - S.groundH, hF = Math.max(0, Math.min(1, 1 - (gy - B.y) / 500));
  R.shadow.visible = !B.menu && hF > 0.02;
  R.shadow.position.set(B.x, -gy + 0.5, 22); R.shadow.scale.set(30 - 20 * hF, 0.2, 7); R.shadow.material.opacity = 0.22 * hF;
}

/* ---------- cameras ---------- */
function updateCameras(S, o) {
  const v = R.view, cam = R.fgCam;
  cam.left = -v.offX; cam.right = S.W + v.offX; cam.top = -v.camY; cam.bottom = -(v.camY + v.viewH);
  cam.position.set(-o.shx, o.shy, 1000);
  cam.updateProjectionMatrix();
  // oblique shear in view space: x' = x + KX·(zv + 1000), y' = y − K·(zv + 1000)  (zv + 1000 = world z)
  const sh = new T.Matrix4().set(1, 0, KX, KX * 1000, 0, 1, -K, -K * 1000, 0, 0, 1, 0, 0, 0, 0, 1);
  cam.projectionMatrix.multiply(sh);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.updateMatrixWorld();
  const bc = R.bgCam;
  bc.aspect = v.viewW / v.viewH;
  bc.fov = 2 * Math.atan((v.viewH / 2) / DC) * 180 / Math.PI;
  bc.position.set(S.W / 2 + S.camX - o.shx, -(v.camY + v.viewH / 2) + o.shy, DC);
  bc.updateProjectionMatrix(); bc.updateMatrixWorld();
}

/* ---------- Round 7: Ålmor depth-only boss visuals (never part of collision/simulation) ---------- */
function makeBossScene() {
  const group = new T.Group(); group.visible = false;
  const eel = new T.Group(); group.add(eel);
  const body = [];
  for (let i = 0; i < 19; i++) {
    const f = i / 18, radius = 15.5 * (1 - f * 0.72);
    const m = new T.Mesh(GEO.sph, toon(i < 12 ? (i % 3 ? "#4faaa0" : "#397f82") : "#73c8b0"));
    m.scale.set(radius * 1.12, radius * 0.76, radius * 0.82); eel.add(m); body.push(m);
  }
  const head = new T.Group(); eel.add(head);
  const skull = new T.Mesh(GEO.sph, toon("#72cbb5")); skull.scale.set(27, 20, 16); head.add(skull);
  const snout = new T.Mesh(GEO.sph, toon("#a5e5ce")); snout.position.set(18, -3, 1); snout.scale.set(15, 10, 13); head.add(snout);
  const eyeMat = basic("#123b43"); const eyeGlow = basic("#f6fff0");
  for (const side of [-1, 1]) {
    const eye = new T.Mesh(GEO.sph, eyeGlow); eye.position.set(5, 6, side * 13); eye.scale.set(4.8, 5.4, 3.2); head.add(eye);
    const pupil = new T.Mesh(GEO.sph, eyeMat); pupil.position.set(7, 6, side * 15.2); pupil.scale.set(2, 3.2, 1.3); head.add(pupil);
    const gill = new T.Mesh(GEO.sph, lam("#d0f6d9")); gill.position.set(-10, -3, side * 12); gill.scale.set(2.2, 8, 1.2); head.add(gill);
  }
  const crest = new T.Mesh(GEO.cone5, toon("#f1c982")); crest.position.set(-4, 20, 0); crest.rotation.z = -0.35; crest.scale.set(7, 13, 5); head.add(crest);
  const fins = [];
  for (let i = 0; i < 3; i++) {
    const fin = new T.Mesh(GEO.cone4, toon(i === 1 ? "#f2c981" : "#78c8ad"));
    fin.position.set(-17 - i * 10, 7 + i * 2, 0); fin.rotation.z = Math.PI / 2; fin.scale.set(7 - i, 14 - i * 2, 3); eel.add(fin); fins.push(fin);
  }
  const hazards = new T.Group(); group.add(hazards);
  const slots = [];
  for (let i = 0; i < 8; i++) {
    const g = new T.Group(); hazards.add(g);
    const mat = lam("#65d9e8", { transparent: true, opacity: 0.68, depthWrite: false });
    const edge = basic("#d7fbff", { transparent: true, opacity: 0.8, depthWrite: false });
    const bodyMesh = new T.Mesh(GEO.box, mat); g.add(bodyMesh);
    const accent = new T.Mesh(GEO.box, edge); g.add(accent);
    const fish = new T.Group(); g.add(fish);
    const fishBody = new T.Mesh(GEO.sph, lam("#f0d895", { transparent: true, opacity: 0.9, depthWrite: false }));
    fishBody.scale.set(38, 15, 8); fish.add(fishBody);
    const tail = new T.Mesh(GEO.cone4, lam("#ffe6a3", { transparent: true, opacity: 0.9, depthWrite: false }));
    tail.position.set(-43, 0, 0); tail.rotation.z = Math.PI / 2; tail.scale.set(13, 17, 4); fish.add(tail);
    const tide = new T.Mesh(new T.PlaneGeometry(1, 1), basic("#59cfe6", { transparent: true, opacity: 0.36, depthWrite: false, side: T.DoubleSide }));
    g.add(tide);
    slots.push({ group: g, body: bodyMesh, accent, fish, tide });
  }
  return { group, eel, body, head, fins, slots };
}
function updateAlmorBossScene(view, reducedMotion, B) { if (!B) return;
  const active = !!(view && view.active);
  B.group.visible = active;
  if (!active) return;
  const t = reducedMotion ? 0 : Number(view.t) || 0;
  const inhale = reducedMotion ? 0 : Math.max(0, Math.min(1, Number(view.inhale) || 0));
  // 7a: oblique compensation uses the WORLD z (as gates do, x' = x + KX·z); the earlier 1000 + z put every boss mesh
  // ≈120 px left and ≈140 px too high. Ålmor now lives in the lake by the waterfall at the right edge (BOSS_DESIGN_R2 §2:
  // S-loops at the right edge, rising and sinking with the tide), head facing the bird.
  const z = -220, dx = KX * z, dy = K * z;
  const tideLift = view.tide ? -22 : 0;
  for (let i = 0; i < B.body.length; i++) {
    const f = i / (B.body.length - 1), gx = 330 + f * 150;
    const gy = 392 + tideLift + Math.sin(f * 7.1 + t * 0.86) * (16 + f * 18) + Math.sin(f * 12 - t * 0.42) * 6;
    const m = B.body[i]; m.position.set(gx - dx, -gy + dy, z); m.rotation.z = Math.cos(f * 7.1 + t * 0.86) * 0.18;
  }
  const hx = 312 + inhale * 10, hy = 380 + tideLift + Math.sin(t * 0.86) * 9; // inhale: the head draws back before each tell
  B.head.position.set(hx - dx, -hy + dy, z + 1); B.head.rotation.set(0, Math.PI, reducedMotion ? 0 : Math.sin(t * 0.7) * 0.08); // turned: snout and eyes face the bird
  B.head.scale.setScalar(1 + inhale * 0.075);
  B.fins.forEach((f, i) => { f.rotation.z = Math.PI / 2 + (reducedMotion ? 0 : Math.sin(t * 1.4 + i) * 0.13); });
  B.eel.position.set(0, 0, 0);
  const visible = (view.hazards || []).slice(0, B.slots.length);
  for (let i = 0; i < B.slots.length; i++) {
    const slot = B.slots[i], h = visible[i];
    slot.group.visible = !!h;
    if (!h) continue;
    const r = h.rect || {}, x0 = Number(r.x0) || 0, x1 = Number(r.x1) || 0, y0 = Number(r.y0) || 0, y1 = Number(r.y1) || 0;
    const progress = Math.max(0, Math.min(1, Number(h.progress) || 0));
    const depthDistance = Math.max(0, Number(h.depthDistance) || 190);
    // 7a: compensate with the world z (hz) so the 3D tell sits exactly on its warning contour, and let the
    // animation follow the warning: pillars and tide rise out of the water, the sweep extends from Ålmor's side,
    // the fish swims in from the right – each reaching its full lethal shape exactly at impact (progress 1).
    const hz = -depthDistance * (1 - progress);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(8, x1 - x0), hh = Math.max(8, y1 - y0);
    const grow = 0.12 + 0.88 * progress;
    const isFish = h.kind === "fish", isTide = h.kind === "tide", isSweep = h.kind === "sweep";
    let px = cx, py = cy;
    const fromTop = h.lane === "cascade" || h.lane === "deep" || h.lane === "dive"; // 7a: attacks from above
    if (h.kind === "pillar" || isTide) py = fromTop ? y0 + hh * grow / 2 : y1 - hh * grow / 2; // anchored at the water line (or the top), grows toward the lane
    if (isSweep) px = x1 - w * grow / 2;                         // extends leftward from Ålmor's side
    if (isFish) { px = cx + 140 * (1 - progress); py = fromTop ? y1 - 37 - 60 * (1 - progress) : y0 + 37 + 60 * (1 - progress); } // leaps (or dives) in from the right to the arc tip
    slot.group.position.set(px - KX * hz, -py + K * hz, hz);
    slot.body.visible = !isFish && !isTide;
    slot.accent.visible = !isFish && !isTide;
    slot.fish.visible = isFish;
    slot.tide.visible = isTide;
    if (isFish) { slot.fish.scale.setScalar(0.8 + progress * 0.2); }
    else if (isTide) { slot.tide.scale.set(w, hh * grow, 1); slot.tide.position.set(0, 0, -1); }
    else {
      const sw = isSweep ? w * grow : w, sh = isSweep ? hh : hh * grow;
      slot.body.scale.set(sw, sh, isSweep ? 24 : 18);
      slot.accent.scale.set(isSweep ? sw * 0.96 : Math.max(4, w * 0.16), Math.max(3, sh * 0.045), 20);
      slot.accent.position.set(0, isSweep ? 0 : (fromTop ? -(sh / 2 - 2) : sh / 2 - 2), 10); // crest marks the exact lethal edge
    }
    const opacity = 0.25 + progress * 0.48;
    if (slot.body.material && slot.body.material.opacity != null) slot.body.material.opacity = opacity;
  }
}
if (window.DipwingBossRenderRegistry) window.DipwingBossRenderRegistry.register("almor", updateAlmorBossScene);
function updateBossScene(view, reducedMotion) {
  const B = R.boss; if (!view || !B) { if (B) B.group.visible = false; return; }
  B.group.visible = !!view.active;
  if (!view.active) return;
  if (window.DipwingBossRenderRegistry && window.DipwingBossRenderRegistry.render(view.bossId || "almor", view, reducedMotion, B)) return;
  // Unknown boss IDs remain invisible rather than drawing the wrong creature.
}

/* ---------- frame ---------- */
/* Visual Studio round 2 (studio/r2): every frame step goes through this table so an optional add-on
   (src/r3d-studio.js, window.R3D_STUDIO) can wrap or replace a step WITHOUT editing the functions above.
   Without the add-on the table holds exactly the original functions (behaviour unchanged). */
const H = { buildWorld, setWorldPalette, updateWorld, updateGround, updateGates, updateBird, updateCameras, after: null, post: null };
const FEATHER_DEFAULT = "255,200,80"; // burst() default (no effect cosmetic): crash feathers then take the bird's own plumage
function updateFeatherFx(S) {
  const B = R.fxBird;
  if (!R.featherFx) return;
  // the render view (r3d-sim-adapter) already keeps only feather particles and drops the kind/feather flags
  const items = (S.particles || []).filter(p => p && (p.kind == null || p.kind === "feather" || p.feather));
  while (R.featherFxPool.length < items.length) {
    const g = new T.Group();
    const mat = new T.MeshBasicMaterial({ color: "#F5E7CD", side: T.DoubleSide, transparent: true, depthWrite: false, vertexColors: true });
    const stemMat = new T.MeshBasicMaterial({ color: "#F4EEE2", side: T.DoubleSide, transparent: true, depthWrite: false });
    const m = new T.Mesh(R.featherGeo, mat); g.add(m);
    const stem = new T.Mesh(R.featherStemGeo, stemMat); g.add(stem);
    R.featherFx.add(g); R.featherFxPool.push(g);
  }
  for (let i = 0; i < R.featherFxPool.length; i++) {
    const g = R.featherFxPool[i], p = items[i];
    g.visible = !!p;
    if (!p) continue;
    const k = Math.max(0, Math.min(1, 1 - p.t / Math.max(0.001, p.life)));
    const size = Math.max(3.2, p.r * 1.8);
    g.position.set(p.x, -p.y, 5 + i * 0.001);
    // feathers tumble and flutter as they fall (3D read; presentation only, frozen under reduced motion)
    const ft = (Number(p.t) || 0) * 7 + i * 1.7;
    g.rotation.set(R.rmFx ? 0 : Math.sin(ft) * 0.9, R.rmFx ? 0 : Math.cos(ft * 0.7) * 0.35, -(Number(p.rot) || 0) + (R.rmFx ? 0 : Math.sin(ft * 0.5) * 0.25));
    g.scale.set(size * 1.18, size * 0.72, size * 0.5);
    const crash = (S.state === "dying" || S.state === "gameover") && (!p.col || p.col === FEATHER_DEFAULT) && B && B.pal;
    if (crash) { const pick = [B.pal[0], B.pal[2], B.pal[0], B.pal[4]][i % 4] || B.pal[0]; g.children[0].material.color.set(pick); g.children[1].material.color.set(i % 4 === 3 ? "#D9CDB8" : "#E8ECFF"); }
    else { g.children[0].material.color.set("rgb(" + String(p.col || "245,231,205") + ")"); g.children[1].material.color.set("#FFF8EA"); }
    g.children[0].material.opacity = k;
    g.children[1].material.opacity = k * 0.9;
  }
}
/* stor omgång fb (t286u): Kryp were 2–3 px pale dots — invisible on a phone. Now a bright core (×2.4) with a dark ink
   ring for contrast on light skies, plus an additive glow halo (×7) that pulses; the species colour is saturated toward
   a warm yellow so it reads on every world. Visual only (pickup radius in creeps.js unchanged). */
const _ccol = new T.Color(), _cwarm = new T.Color("#FFE45C");
function glowTexR() { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,0.55)"); g.addColorStop(0.6, "rgba(255,255,255,0.12)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t; }
function updateCreepInstances(list, reducedMotion) {
  const mesh = R.creeps, glow = R.creepGlow; if (!mesh) return;
  const items = Array.isArray(list) ? list.slice(0, 30) : [];
  const proxy = R._creepProxy || (R._creepProxy = new T.Object3D());
  mesh.count = items.length; if (glow) glow.count = items.length;
  for (let i = 0; i < items.length; i++) {
    const d = items[i], age = Number(d.age) || 0, pulse = reducedMotion ? 1 : 0.9 + Math.sin(age * 5 + i) * 0.12;
    const r = Math.max(1.2, Math.min(3.2, Number(d.r) || 2.2)) * 2.4 * pulse;
    const wob = reducedMotion ? 0 : Math.sin(age * 9 + i * 1.7) * 1.2;
    proxy.position.set(Number(d.x) || 0, -(Number(d.y) || 0) + wob, 34);
    proxy.rotation.set(0, 0, 0); proxy.scale.set(r, r, r); proxy.updateMatrix();
    mesh.setMatrixAt(i, proxy.matrix);
    _ccol.set(d.color || "#d8fff0").lerp(_cwarm, 0.55); mesh.setColorAt(i, _ccol);
    if (glow) { const gr = r * (reducedMotion ? 6 : 6 + Math.sin(age * 3 + i) * 1.2); proxy.position.z = 33.5; proxy.scale.set(gr, gr, 1); proxy.updateMatrix(); glow.setMatrixAt(i, proxy.matrix); glow.setColorAt(i, _ccol); }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  if (glow) { glow.instanceMatrix.needsUpdate = true; if (glow.instanceColor) glow.instanceColor.needsUpdate = true; }
}
/* stor omgång fb (Martin t290u): crash impact. At the collision point: an ink-outlined burst splat that pops in and STAYS
   at that world position through the game-over screen (cleared when the next run starts), a quick shockwave ring, dust
   puffs and ≤ 14 flying feathers (bird plumage blue + coral accents) that tumble down and come to rest on the ground.
   Reduced motion: no ring, no puffs, no flying feathers — the static splat + 3 resting feathers. Presentation only: it
   reads a view built from live presentation globals (never S, never the sim). ≤ 6 draw calls while visible. */
const IMP_N = 14;
function starBurstGeo(n, rIn, rOut, seed, col) { // triangle fan of an irregular n-point burst (vendored THREE has no ShapeGeometry)
  const pos = [], cols = [], c = new T.Color(col || "#FFFFFF"); let sd = seed || 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const pts = []; for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2 + (rnd() - 0.5) * 0.12, r = i % 2 ? rIn * (0.85 + rnd() * 0.3) : rOut * (0.75 + rnd() * 0.45); pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; pos.push(0, 0, 0, a[0], a[1], 0, b[0], b[1], 0); cols.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(cols, 3)); return g; }
function ringGeo(seg) { const pos = []; for (let i = 0; i < seg; i++) { const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1), ri = 0.8;
  pos.push(c0 * ri, s0 * ri, 0, c0, s0, 0, c1, s1, 0, c0 * ri, s0 * ri, 0, c1, s1, 0, c1 * ri, s1 * ri, 0); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); return g; }
function initImpact() {
  const G = new T.Group(); G.name = "crash-impact"; G.visible = false; R.fg.add(G);
  const mk = (geo, col, op, add) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, vertexColors: !!geo.getAttribute("color"), transparent: true, opacity: op, depthWrite: false, side: T.DoubleSide, blending: add ? T.AdditiveBlending : T.NormalBlending })); G.add(m); return m; };
  const ink = mk(starBurstGeo(9, 0.5, 1.08, 11, "#1A1433"), 0xffffff, 1), outer = mk(starBurstGeo(9, 0.45, 0.98, 11, "#FFF6DE"), 0xffffff, 1);
  const inner = mk(starBurstGeo(7, 0.3, 0.62, 29, "#FF7A55"), 0xffffff, 1), core = mk(starBurstGeo(6, 0.18, 0.34, 41, "#FFFFFF"), 0xffffff, 1);
  const glow = mk(new T.PlaneGeometry(1, 1), "#FFF2C8", 0.7, true); glow.material.map = R._glowTex || (R._glowTex = glowTexR());
  const ring = mk(ringGeo(40), "#FFFFFF", 0.9);
  const puffs = new T.InstancedMesh(GEO.sphLo, new T.MeshBasicMaterial({ color: "#F4EEE2", transparent: true, opacity: 0.55, depthWrite: false }), 6); puffs.frustumCulled = false; G.add(puffs);
  const fm = new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: T.DoubleSide, transparent: true, depthWrite: false });
  const feathers = new T.InstancedMesh(R.featherGeo, fm, IMP_N); feathers.frustumCulled = false; G.add(feathers);
  R.imp = { G, ink, outer, inner, core, glow, ring, puffs, feathers, key: null, seeds: [] };
}
const _io = new T.Object3D(), _ic = new T.Color();
function updateImpact(S, o) {
  const I = R.imp, v = o.impact; if (!I) return;
  if (!v) { I.G.visible = false; I.key = null; return; }
  I.G.visible = true;
  const key = v.id; if (I.key !== key) { I.key = key; let sd = (Math.floor(v.y * 13 + v.x * 7) >>> 0) % 2147483646 + 1; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    I.seeds = []; for (let i = 0; i < IMP_N; i++) { const a = -Math.PI * 0.5 + (rnd() - 0.5) * Math.PI * 1.9; const sp = 90 + rnd() * 170; I.seeds.push({ vx: Math.cos(a) * sp - 40, vy: Math.sin(a) * sp - 60, spin: (rnd() - 0.5) * 9, s: 6 + rnd() * 5, ph: rnd() * 6.28, col: i % 4 === 3 ? 2 : i % 3 === 1 ? 1 : 0 }); }
    I.spin = rnd() * 6.28; }
  const t = Math.max(0, v.age), rm = !!o.rm, gyv = S.H - (S.groundH || 92) - 3, x = v.x, y = v.y, z = 36;
  const size = v.ground ? 26 : 30, pop = rm ? 1 : t < 0.09 ? t / 0.09 * 1.25 : t < 0.2 ? 1.25 - (t - 0.09) / 0.11 * 0.25 : 1;
  const sq = v.ground ? 0.55 : 1; // ground hit: a flattened splat on the turf
  for (const [m, dz, k] of [[I.ink, 0, 1.0], [I.outer, 0.2, 1.0], [I.inner, 0.4, 1.0], [I.core, 0.6, 1.0]]) { m.position.set(x, -y, z + dz); m.rotation.set(0, 0, I.spin); m.scale.set(size * pop * k, size * pop * k * sq, 1); }
  // settled mark: the coral + white heart fades a little after the hit, the ink burst stays crisp
  const settle = rm ? 1 : Math.min(1, Math.max(0, (t - 0.25) / 0.6));
  I.inner.material.opacity = 1 - settle * 0.25; I.core.material.opacity = 1 - settle * 0.45;
  I.glow.position.set(x, -y, z - 0.5); const gs = size * 3.2 * (rm ? 0.8 : t < 0.15 ? 0.6 + t / 0.15 : 1.6 - Math.min(0.8, t * 0.9)); I.glow.scale.set(gs, gs, 1); I.glow.material.opacity = rm ? 0.35 : Math.max(0.22, 0.85 - t * 0.9);
  I.ring.visible = !rm && t < 0.45; if (I.ring.visible) { const k = t / 0.45, r = size * (0.9 + k * 2.6); I.ring.position.set(x, -y, z + 0.8); I.ring.scale.set(r, r * sq, 1); I.ring.material.opacity = 0.9 * (1 - k); }
  I.puffs.count = rm || t > 1.2 ? 0 : 6;
  for (let i = 0; i < I.puffs.count; i++) { const a = i / 6 * Math.PI * 2 + I.spin, k = Math.min(1, t / 0.9), r = size * (0.6 + k * 1.6); _io.position.set(x + Math.cos(a) * r, -y + Math.sin(a) * r * sq, z - 1); _io.rotation.set(0, 0, 0); _io.scale.setScalar(size * 0.28 * (1 + k) * (1 - k * 0.6)); _io.updateMatrix(); I.puffs.setMatrixAt(i, _io.matrix); }
  I.puffs.material.opacity = 0.55 * (1 - Math.min(1, t / 1.2)); I.puffs.instanceMatrix.needsUpdate = true;
  // feathers: ballistic with air drag + flutter, come to rest on the ground and stay (part of the persistent mark)
  const pal = (o.bird && o.bird.pal) || ["#3B4CC0", "#232B7A", "#4F63E0", "#1C2266", "#FFF1DC", "#FF6B4A"];
  const cols = [pal[0], pal[2], pal[5] || "#FF6B4A"], nF = rm ? 3 : IMP_N; I.feathers.count = nF;
  for (let i = 0; i < nF; i++) { const sd = I.seeds[i]; let fx, fy, rz, rx;
    if (rm) { fx = x + (i - 1) * 16; fy = gyv - 2; rz = 0.15 + i * 0.5; rx = 1.1; }
    else { const tt = Math.min(t, 3.2), drag = 2.2, e = (1 - Math.exp(-drag * tt)) / drag, fall = 70; // terminal fall ≈ 70 px/s (feathers float)
      fx = x + sd.vx * e; fy = y + sd.vy * e + fall * (tt - e) + Math.sin(tt * 4 + sd.ph) * 6 * Math.min(1, tt);
      const landed = fy >= gyv - 2; if (landed) fy = gyv - 2;
      rz = landed ? sd.ph : sd.ph + tt * sd.spin; rx = landed ? 1.2 : Math.sin(tt * 6 + sd.ph) * 0.9; }
    _io.position.set(fx, -fy, z + 1 + i * 0.01); _io.rotation.set(rx, 0, rz); _io.scale.set(sd.s * 1.25, sd.s * 0.8, sd.s * 0.6); _io.updateMatrix(); I.feathers.setMatrixAt(i, _io.matrix);
    _ic.set(cols[sd.col]); I.feathers.setColorAt(i, _ic); }
  I.feathers.instanceMatrix.needsUpdate = true; if (I.feathers.instanceColor) I.feathers.instanceColor.needsUpdate = true;
}
/* stor omgång: premium flight trail – one world-space ribbon (1 draw call) that follows the bird's real path.
   Default ribbon = the scarf colour, faint; shop trails = their colour; trail_rainbow = six colour lanes.
   Visual only: reads the render view, never the sim. Off in reduced motion and in the menu. */
const TRAIL_N = 32, TRAIL_LANES = 6, RAINBOW = ["#FF5A5A", "#FFA23A", "#FFE04D", "#5ED36A", "#4FA8FF", "#A070FF"];
/* premium pass: solid trails are drawn as glow | bright core | glow (3 lanes), rainbow as 6 lanes with a lit centre;
   shop trails also shed twinkling sparkles in their dot colour (1 instanced draw, ≤ 18). Still 2 draw calls total. */
const TRAIL_GLOW = [0.32, 1, 0.32], TRAIL_SPARK = 18;
function initTrailRibbon() {
  const N = TRAIL_N, L = TRAIL_LANES, geo = new T.BufferGeometry();
  const pos = new Float32Array(N * 2 * L * 3), col = new Float32Array(N * 2 * L * 4), idx = [];
  for (let l = 0; l < L; l++) for (let i = 0; i < N - 1; i++) { const a = (l * N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setAttribute("position", new T.BufferAttribute(pos, 3)); geo.setAttribute("color", new T.BufferAttribute(col, 4)); geo.setIndex(idx);
  const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }));
  m.frustumCulled = false; m.visible = false; m.name = "trail-ribbon"; R.fg.add(m);
  const sg = new T.ConeGeometry(1, 2, 4); // a 4-sided double-ish spike reads as a star glint when spun
  const sp = new T.InstancedMesh(sg, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: T.AdditiveBlending }), TRAIL_SPARK);
  sp.frustumCulled = false; sp.count = 0; sp.visible = false; sp.name = "trail-sparkles"; R.fg.add(sp);
  R.trail = { mesh: m, pts: [], c: new T.Color(), w: new T.Color("#FFFFFF"), spark: sp, so: new T.Object3D(), sc: new T.Color() };
}
function updateTrailRibbon(S, o) {
  const tr = R.trail; if (!tr) return;
  const B = o.bird, live = S.state === "playing" || S.state === "clear";
  if (B.menu || o.rm || !(live || S.state === "dying")) { tr.pts.length = 0; tr.mesh.visible = false; tr.spark.visible = false; return; }
  const cam = S.camX || 0;
  if (live) { tr.pts.unshift({ wx: B.x - 16 + cam, y: B.y + 3 }); if (tr.pts.length > TRAIL_N) tr.pts.length = TRAIL_N; }
  const n = tr.pts.length; if (n < 3) { tr.mesh.visible = false; tr.spark.visible = false; return; }
  const spec = B.trail || null, rainbow = !!(spec && spec.rainbow), L = rainbow ? TRAIL_LANES : 3;
  const width = rainbow ? 15 : spec ? 10 : 6, amax = rainbow ? 0.82 : spec ? 0.62 : 0.32;
  const pos = tr.mesh.geometry.attributes.position.array, col = tr.mesh.geometry.attributes.color.array, c = tr.c;
  const lowY = S.H * 0.66;
  for (let l = 0; l < L; l++) {
    if (rainbow) c.set(RAINBOW[l]); else { c.set((spec && spec.col) || B.scarf || B.pal[5]); if (l === 1) c.lerp(tr.w, 0.35); }
    const lf = rainbow ? 0.8 + 0.2 * Math.sin(Math.PI * (l + 0.5) / L) : TRAIL_GLOW[l];
    for (let i = 0; i < TRAIL_N; i++) {
      const p = tr.pts[Math.min(i, n - 1)], u = Math.min(1, i / (n - 1)), half = width * (1 - u * 0.7) / 2;
      const f0 = rainbow ? l / L : [0, 0.3, 0.7][l], f1 = rainbow ? (l + 1) / L : [0.3, 0.7, 1][l];
      const y0 = p.y - half + 2 * half * f0, y1 = p.y - half + 2 * half * f1, x = p.wx - cam;
      const v = (l * TRAIL_N + i) * 2;
      pos.set([x, -y0, -6, x, -y1, -6], v * 3);
      const a = amax * lf * Math.pow(1 - u, 1.25) * (p.y > lowY ? 0.65 : 1); // quieter in the bottom third (spec §8)
      col.set([c.r, c.g, c.b, a, c.r, c.g, c.b, a], v * 4);
    }
  }
  tr.mesh.geometry.setDrawRange(0, (TRAIL_N - 1) * 6 * L);
  tr.mesh.geometry.attributes.position.needsUpdate = true; tr.mesh.geometry.attributes.color.needsUpdate = true;
  tr.mesh.visible = true;
  // sparkles (shop trails only)
  const sp = tr.spark, so = tr.so, t = S.time || 0;
  if (!spec) { sp.visible = false; return; }
  let k = 0;
  for (let i = 4; i < n && k < TRAIL_SPARK; i += 2, k++) {
    const p = tr.pts[i], u = i / (n - 1), ph = (p.wx * 0.37) % 6.283;
    const tw = 0.5 + 0.5 * Math.sin(t * 9 + ph * 3), sz = (1.4 + 2.2 * tw) * (1 - u);
    so.position.set(p.wx - cam - 2 + Math.sin(ph * 5) * 4, -(p.y + Math.cos(ph * 7) * width * 0.55), -4);
    so.rotation.set(Math.PI / 2, t * 4 + ph, 0); so.scale.set(sz, sz * 0.9, sz); so.updateMatrix(); sp.setMatrixAt(k, so.matrix);
    tr.sc.set(rainbow ? RAINBOW[(i >> 1) % 6] : (spec.dots || "#FFFFFF")).multiplyScalar(0.55 + 0.45 * tw); sp.setColorAt(k, tr.sc);
  }
  sp.count = k; sp.visible = k > 0; sp.instanceMatrix.needsUpdate = true; if (sp.instanceColor) sp.instanceColor.needsUpdate = true;
}

/* ---------- new obstacle types in 3D (render-only; positions from OBSTACLES.*) ----------
   Hitboxes live in obstacles.js and are NOT touched here. Every mesh below is decoration that follows
   OBSTACLES.<fam>.pos/tips/logEnds, so Sim = live = 3D. Premium pass (t261u): textured bark + end-grain log on a
   chain, faceted ice spikes on a frost ledge, a faceted crystal cluster, a husk coconut and a streaked gust. */
const HAZ = { logs: [], coco: [], ice: [], xtal: [], gusts: [], bees: [], lamps: [], ready: false };
function hazMat(hex, extra) { return new T.MeshLambertMaterial(Object.assign({ color: new T.Color(hex) }, extra || {})); }
function hazTex(w, h, paint, rx, ry) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping;
  if (rx) t.repeat.set(rx, ry || 1); return t;
}
function hazRng(seed) { let a = seed >>> 0; return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; } // decoration only
const HGEO = {};
function ensureHaz() {
  if (HAZ.ready) return;
  HAZ.ready = true;
  HGEO.cyl16 = new T.CylinderGeometry(1, 1, 1, 16);
  HGEO.plane = new T.PlaneGeometry(1, 1);
  HGEO.cone6 = new T.ConeGeometry(1, 1, 6);
  HGEO.hex = new T.CylinderGeometry(1, 1, 1, 6);
  const barkTex = hazTex(128, 256, (x, w, h) => {
    const r = hazRng(7);
    x.fillStyle = "#8A5226"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { // vertical bark ridges with a little wobble
      const px = r() * w, lw = 1.5 + r() * 5, dark = r() < 0.6;
      x.strokeStyle = dark ? "rgba(30,16,6," + (0.3 + r() * 0.4) + ")" : "rgba(196,140,84," + (0.18 + r() * 0.25) + ")";
      x.lineWidth = lw; x.beginPath(); x.moveTo(px, 0);
      for (let y = 0; y <= h; y += 32) x.lineTo(px + (r() - 0.5) * 7, y);
      x.stroke();
    }
    for (let k = 0; k < 3; k++) { // knots
      const kx = 16 + r() * (w - 32), ky = 30 + r() * (h - 60);
      for (const [rr, col] of [[11, "#3A200C"], [7, "#59331A"], [3.5, "#2A1608"]]) { x.fillStyle = col; x.beginPath(); x.ellipse(kx, ky, rr * 0.8, rr * 1.15, 0, 0, 6.3); x.fill(); }
    }
    x.strokeStyle = "rgba(20,10,4,0.45)"; x.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const y = 20 + r() * (h - 40); x.beginPath(); x.moveTo(r() * w, y); x.lineTo(r() * w, y + 5 + r() * 8); x.stroke(); }
  });
  const capTex = hazTex(128, 128, (x, w, h) => {
    const r = hazRng(11), cx = w / 2, cy = h / 2;
    x.fillStyle = "#5A3414"; x.fillRect(0, 0, w, h);
    x.fillStyle = "#E3B877"; x.beginPath(); x.arc(cx, cy, 58, 0, 6.3); x.fill();
    for (let rad = 7; rad < 58; rad += 6) { x.strokeStyle = "rgba(150,96,44," + (0.55 + r() * 0.3) + ")"; x.lineWidth = 1.4 + r(); x.beginPath(); x.ellipse(cx + (r() - 0.5) * 2, cy + (r() - 0.5) * 2, rad, rad * (0.94 + r() * 0.06), 0, 0, 6.3); x.stroke(); }
    x.fillStyle = "#8A5A2A"; x.beginPath(); x.arc(cx, cy, 4, 0, 6.3); x.fill();
    x.strokeStyle = "rgba(70,40,16,0.7)"; x.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) { const a = r() * 6.3; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52); x.stroke(); }
    x.strokeStyle = "#3A200C"; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, 58, 0, 6.3); x.stroke();
  });
  const huskTex = hazTex(128, 64, (x, w, h) => {
    const r = hazRng(23);
    x.fillStyle = "#7A4A22"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 110; i++) { const px = r() * w; x.strokeStyle = r() < 0.5 ? "rgba(36,18,6,0.5)" : "rgba(214,160,100,0.35)"; x.lineWidth = 1 + r() * 1.6; x.beginPath(); x.moveTo(px, 0); x.lineTo(px + (r() - 0.5) * 8, h); x.stroke(); }
    for (const px of [w * 0.12, w * 0.19, w * 0.155]) { x.fillStyle = "#1E0E04"; x.beginPath(); x.arc(px, h * (px === w * 0.155 ? 0.34 : 0.26), 3.4, 0, 6.3); x.fill(); } // three "eyes"
  });
  const windTex = hazTex(64, 128, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.9)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const v = x.createLinearGradient(0, 0, 0, h); // fade top/bottom
    v.addColorStop(0, "rgba(0,0,0,1)"); v.addColorStop(0.12, "rgba(0,0,0,0)"); v.addColorStop(0.88, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,1)");
    x.globalCompositeOperation = "destination-out"; x.fillStyle = v; x.fillRect(0, 0, w, h);
  });
  HAZ.barkM = new T.MeshLambertMaterial({ map: barkTex, color: 0xffffff, emissive: new T.Color('#3A2008'), emissiveIntensity: 0.55 });
  HAZ.capM = new T.MeshLambertMaterial({ map: capTex, color: 0xffffff, emissive: new T.Color('#5A3A18'), emissiveIntensity: 0.5 });
  HAZ.ironM = hazMat("#3E434D"); HAZ.ironHi = hazMat("#8A93A3");
  HAZ.cocoM = new T.MeshLambertMaterial({ map: huskTex, color: 0xffffff, emissive: new T.Color('#4A2A10'), emissiveIntensity: 0.55 });
  HAZ.tuftM = hazMat("#4A2A10");
  HAZ.iceM = new T.MeshLambertMaterial({ color: new T.Color("#DDF2FF"), emissive: new T.Color("#4F9BD0"), emissiveIntensity: 0.35, flatShading: true });
  HAZ.iceHull = new T.MeshBasicMaterial({ color: new T.Color("#2E4A63"), side: T.BackSide });
  HAZ.iceLedge = hazMat("#BFE3F8", { emissive: new T.Color("#3E86B8"), emissiveIntensity: 0.25 });
  HAZ.snowM = hazMat("#FFFFFF", { emissive: new T.Color("#9CC4E6"), emissiveIntensity: 0.3 });
  // stor polish (Martin t299u "vad är saken på röret"): Kristallpuls is a HAZARD – hot red-magenta + dark spikes, never a pickup-gem lilac
  HAZ.xtalM = new T.MeshLambertMaterial({ color: new T.Color("#E0245E"), emissive: new T.Color("#7A0830"), emissiveIntensity: 0.6, flatShading: true });
  HAZ.xtalHi = new T.MeshLambertMaterial({ color: new T.Color("#2A0E1E"), emissive: new T.Color("#5A0A22"), emissiveIntensity: 0.5, flatShading: true });
  HAZ.pulseM = new T.MeshBasicMaterial({ color: new T.Color("#FFE38A"), transparent: true, opacity: 0.28, depthWrite: false, blending: T.AdditiveBlending });
  HAZ.windTex = windTex;
  HAZ.gustUp = new T.Color("#3FD9A8"); HAZ.gustDn = new T.Color("#F2A33A");
  HAZ.leafCol = { meadow: ["#7CC24A", "#B5D84A"], tropic: ["#E8B54A", "#8FD65A"], sunset: ["#F2A33A", "#D8603A"], winter: ["#FFFFFF", "#CFE8FF"], magic: ["#C9A6FF", "#8DF2FF"] };
}
function take(pool, make) { let e = pool.find(q => !q.used); if (!e) { e = make(); pool.push(e); } e.used = true; e.g.visible = true; return e; }
function newLog() {
  ensureHaz();
  const g = new T.Group();
  const log = new T.Mesh(HGEO.cyl16, [HAZ.barkM, HAZ.capM, HAZ.capM]);
  const hub = new T.Mesh(GEO.sph, HAZ.ironM), pin = new T.Mesh(GEO.sphLo, HAZ.ironHi);
  const glint = new T.Mesh(GEO.cyl6, basic("#FFE27A", { transparent: true, opacity: 0.0, depthWrite: false }));
  const bands = [0, 1].map(() => new T.Mesh(HGEO.cyl16, HAZ.ironM));
  const links = [];
  for (let i = 0; i < 14; i++) links.push(new T.Mesh(GEO.sphLo, i % 2 ? HAZ.ironM : HAZ.ironHi));
  g.add(log, hub, pin, glint, ...bands, ...links); R.fg.add(g);
  return { g, log, hub, pin, glint, bands, links, used: false };
}
function newCoco() {
  ensureHaz();
  const g = new T.Group(); const b = new T.Mesh(GEO.sph, HAZ.cocoM);
  const hi = new T.Mesh(GEO.sphLo, basic("#F0CFA0", { transparent: true, opacity: 0.55 }));
  hi.position.set(-0.38, 0.42, 0.55); hi.scale.setScalar(0.32); b.add(hi);
  const tuft = new T.Mesh(HGEO.cone6, HAZ.tuftM); tuft.position.set(0, 1.0, 0); tuft.scale.set(0.38, 0.34, 0.38); b.add(tuft);
  g.add(b); R.fg.add(g); return { g, b, used: false };
}
function newIce() {
  ensureHaz();
  const g = new T.Group(); const tips = [], hulls = [], his = [];
  for (let i = 0; i < 3; i++) {
    const hull = new T.Mesh(HGEO.cone6, HAZ.iceHull); const m = new T.Mesh(HGEO.cone6, HAZ.iceM.clone());
    const hi = new T.Mesh(HGEO.cone6, basic("#FFFFFF", { transparent: true, opacity: 0.85 }));
    g.add(hull, m, hi); tips.push(m); hulls.push(hull); his.push(hi);
  }
  const ledge = new T.Mesh(GEO.box, HAZ.iceLedge), snow = new T.Mesh(GEO.box, HAZ.snowM), ledgeHull = new T.Mesh(GEO.box, HAZ.iceHull);
  const warn = new T.Mesh(GEO.box, basic("#FFE27A", { transparent: true, opacity: 0.0, depthWrite: false }));
  g.add(ledgeHull, ledge, snow, warn); R.fg.add(g); return { g, tips, hulls, his, ledge, snow, ledgeHull, warn, used: false };
}
function newXtal() {
  ensureHaz();
  const g = new T.Group();
  const core = new T.Group(); // double-pointed hex crystal + two side shards, faceted + emissive
  const body = new T.Mesh(HGEO.hex, HAZ.xtalM); body.scale.set(0.55, 0.55, 0.55);
  const up = new T.Mesh(HGEO.cone6, HAZ.xtalHi); up.position.y = 0.55 + 0.4; up.scale.set(0.55, 0.8, 0.55);
  const dn = new T.Mesh(HGEO.cone6, HAZ.xtalM); dn.position.y = -(0.55 + 0.4); dn.scale.set(0.55, 0.8, 0.55); dn.rotation.x = Math.PI;
  const s1 = new T.Mesh(HGEO.cone6, HAZ.xtalHi); s1.position.set(0.62, -0.1, 0.1); s1.scale.set(0.24, 0.8, 0.24); s1.rotation.z = -0.5;
  const s2 = new T.Mesh(HGEO.cone6, HAZ.xtalHi); s2.position.set(-0.6, -0.15, -0.1); s2.scale.set(0.2, 0.65, 0.2); s2.rotation.z = 0.55;
  core.add(body, up, dn, s1, s2);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, sp = new T.Mesh(HGEO.cone6, HAZ.xtalHi); sp.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0); sp.scale.set(0.22, 0.75, 0.22); sp.rotation.z = a - Math.PI / 2; core.add(sp); } // mine spikes
  const aura = new T.Mesh(GEO.sphLo, HAZ.pulseM.clone()); aura.material.blending = T.AdditiveBlending; aura.material.color.set("#FF3D5A");
  const ring = new T.Mesh(GEO.box, basic("#FF3D5A", { transparent: true, opacity: 0.0, depthWrite: false })); // danger-radius outline (ring of thin boxes)
  const rings = []; for (let i = 0; i < 16; i++) { const m = new T.Mesh(GEO.box, ring.material); g.add(m); rings.push(m); }
  g.add(core, aura); R.fg.add(g); return { g, core, aura, rings, used: false };
}
function newGust() {
  ensureHaz();
  const g = new T.Group();
  const col = new T.Mesh(HGEO.plane, new T.MeshBasicMaterial({ map: HAZ.windTex, color: HAZ.gustUp.clone(), transparent: true, opacity: 0.1, depthWrite: false, blending: T.AdditiveBlending }));
  const ring = new T.Mesh(GEO.box, basic("#FFF4C0", { transparent: true, opacity: 0.0, depthWrite: false }));
  const streaks = [], leaves = [];
  for (let i = 0; i < 12; i++) {
    const m = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
    g.add(m); streaks.push(m);
  }
  for (let i = 0; i < 6; i++) {
    const m = new T.Mesh(GEO.sphLo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    g.add(m); leaves.push(m);
  }
  g.add(col, ring); R.fg.add(g); return { g, col, ring, streaks, leaves, used: false };
}
/* BANOR P1-5: Humlesvärm (bumble) and Lyktrad (lantern) in 3D. Decoration only; positions from OBSTACLES.bumble.pos/bees
   and OBSTACLES.lantern.lamps, so Sim = live = 3D. Solid lit meshes (striped bodies, wings, iron-framed glowing lamps). */
function ensureHaz2() {
  if (HAZ.ready2) return; ensureHaz();
  const stripeTex = hazTex(128, 64, (x, w, h) => {
    x.fillStyle = "#F4B81E"; x.fillRect(0, 0, w, h);
    x.fillStyle = "#1C1206"; for (const u of [0.30, 0.56, 0.80]) x.fillRect(u * w, 0, w * 0.11, h);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,240,180,0.35)"); g.addColorStop(0.5, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.25)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  HAZ.beeM = new T.MeshLambertMaterial({ map: stripeTex, color: 0xffffff, emissive: new T.Color("#5A3A06"), emissiveIntensity: 0.55 });
  HAZ.beeHead = hazMat("#1C1206", { emissive: new T.Color("#2A1A08"), emissiveIntensity: 0.4 });
  HAZ.wingM = new T.MeshBasicMaterial({ color: new T.Color("#F4FAFF"), transparent: true, opacity: 0.72, depthWrite: false, side: T.DoubleSide });
  HAZ.lampGlass = new T.MeshLambertMaterial({ color: new T.Color("#FFC46A"), emissive: new T.Color("#FF8A2A"), emissiveIntensity: 0.95, flatShading: true });
  HAZ.lampCore = basic("#FFF3C8");
  HAZ.ropeM = hazMat("#3A2414", { emissive: new T.Color("#1E1208"), emissiveIntensity: 0.4 });
  HAZ.poleM = new T.MeshLambertMaterial({ map: HAZ.barkM.map, color: 0xbfa080, emissive: new T.Color("#2A1A0A"), emissiveIntensity: 0.5 });
  HAZ.ready2 = true; // last: a failed build is retried instead of leaving half the materials undefined
}
function newBees() {
  ensureHaz2();
  const g = new T.Group(), bees = [];
  for (let i = 0; i < 5; i++) {
    const b = new T.Group();
    const body = new T.Mesh(GEO.sph, HAZ.beeM); body.scale.set(9.4, 6.8, 6.8); body.rotation.y = 0.0;
    const head = new T.Mesh(GEO.sphLo, HAZ.beeHead); head.scale.setScalar(4.4); head.position.set(-9.4, 0.8, 0);
    const sting = new T.Mesh(HGEO.cone6, HAZ.beeHead); sting.scale.set(1.7, 4.2, 1.7); sting.position.set(10.4, 0, 0); sting.rotation.z = -Math.PI / 2;
    const w1 = new T.Mesh(HGEO.plane, HAZ.wingM), w2 = new T.Mesh(HGEO.plane, HAZ.wingM);
    w1.scale.set(9.5, 6, 1); w2.scale.set(9.5, 6, 1); w1.position.set(-1.5, 7.2, 2.5); w2.position.set(2.5, 7.2, -2.5);
    b.add(body, head, sting, w1, w2); g.add(b); bees.push({ b, w1, w2 });
  }
  const haze = new T.Mesh(GEO.sphLo, new T.MeshBasicMaterial({ color: new T.Color("#FFE9A0"), transparent: true, opacity: 0.1, depthWrite: false }));
  const ring = new T.Mesh(GEO.sphLo, new T.MeshBasicMaterial({ color: new T.Color("#FFD23A"), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })); // warning glow
  const chev = new T.Mesh(HGEO.cone6, new T.MeshBasicMaterial({ color: new T.Color("#FFE27A"), transparent: true, opacity: 0, depthWrite: false }));
  g.add(haze, ring, chev); R.fg.add(g);
  return { g, bees, haze, ring, chev, used: false };
}
function newLamps() {
  ensureHaz2();
  const g = new T.Group(), lamps = [];
  const cable = new T.Mesh(GEO.box, HAZ.ropeM);
  for (let i = 0; i < 3; i++) {
    const cord = new T.Mesh(HGEO.cyl16, HAZ.ropeM);
    const glass = new T.Mesh(HGEO.hex, HAZ.lampGlass), core = new T.Mesh(HGEO.hex, HAZ.lampCore);
    const cap = new T.Mesh(HGEO.cone6, HAZ.ironM), foot = new T.Mesh(HGEO.hex, HAZ.ironM), ringT = new T.Mesh(HGEO.hex, HAZ.ironHi);
    const bars = [0, 1, 2].map(() => new T.Mesh(GEO.box, HAZ.ironM));
    const halo = new T.Mesh(GEO.sphLo, new T.MeshBasicMaterial({ color: new T.Color("#FF9A40"), transparent: true, opacity: 0.22, depthWrite: false, blending: T.AdditiveBlending }));
    g.add(cord, glass, core, cap, foot, ringT, ...bars, halo);
    lamps.push({ cord, glass, core, cap, foot, ringT, bars, halo });
  }
  g.add(cable); R.fg.add(g);
  return { g, cable, lamps, used: false };
}
function updateBanorHazards(S, ob, O, tm) {
  if (ob.fam === "bumble" && O.bumble) {
    const e = take(HAZ.bees, newBees), p = O.bumble.pos(ob), bs = O.bumble.bees(ob, tm);
    for (let i = 0; i < e.bees.length; i++) {
      const q = e.bees[i], b = bs[i];
      if (!b) { q.b.visible = false; continue; }
      q.b.visible = true; q.b.position.set(p.x + b.x, -(p.y + b.y), 10 + (i % 3) * 3);
      q.b.rotation.set(0.25, 0.35 * Math.sin(tm * 3 + i), 0.2 * Math.sin(tm * 5 + i * 2));
      const fl = Math.sin(tm * 46 + i * 1.7);
      q.w1.rotation.set(0.9 * fl, 0, 0.3); q.w2.rotation.set(-0.9 * fl, 0, -0.3);
    }
    e.haze.position.set(p.x, -p.y, 4); e.haze.scale.setScalar((ob.R || 15) + 6);
    const warn = !!ob.warnOn, k = Math.abs(Math.sin(tm * 14));
    e.ring.position.set(p.x, -p.y, 3); e.ring.scale.setScalar((ob.R || 15) + 10);
    e.ring.material.opacity = warn ? 0.3 + 0.35 * k : 0;
    const to = -Math.sign((ob.side || 1) * (ob.k || 1)); // screen-y direction of the next crossing
    e.chev.position.set(p.x, -(p.y + to * ((ob.R || 15) + 15)), 16); e.chev.scale.set(7, 9, 2); e.chev.rotation.set(0, 0, to > 0 ? Math.PI : 0);
    e.chev.material.opacity = warn ? 0.5 + 0.4 * k : 0;
    return true;
  }
  if (ob.fam === "lantern" && O.lantern) {
    const e = take(HAZ.lamps, newLamps), L = O.lantern.lamps(ob), top = ob.side < 0, r = ob.r || 11;
    e.cable.position.set(ob.x + ob.w / 2, -L[0].edge, 9); e.cable.scale.set(ob.w - 4, 3.2, 3.2);
    for (let i = 0; i < 3; i++) {
      const m = e.lamps[i], l = L[i], len = Math.max(2, Math.abs(l.y - l.edge) - r);
      const midY = top ? l.edge + len / 2 : l.edge - len / 2;
      m.cord.material = top ? HAZ.ropeM : HAZ.poleM;
      m.cord.position.set(l.x, -midY, 9); m.cord.scale.set(top ? 0.9 : 2.2, len, top ? 0.9 : 2.2);
      m.glass.position.set(l.x, -l.y, 10); m.glass.scale.set(8.6, r * 1.9, 8.6);
      m.core.position.set(l.x, -l.y, 10.5); m.core.scale.set(3.8, r * 1.25, 3.8);
      m.cap.position.set(l.x, -(l.y - r - 3.2), 10); m.cap.scale.set(10.6, 6, 10.6);
      m.ringT.position.set(l.x, -(l.y - r - 7), 10); m.ringT.scale.set(2.2, 2.2, 2.2);
      m.foot.position.set(l.x, -(l.y + r + 1.4), 10); m.foot.scale.set(9.8, 3, 9.8);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5; m.bars[k].position.set(l.x + Math.cos(a) * 8.4, -l.y, 10 + Math.sin(a) * 8.4); m.bars[k].scale.set(1.6, r * 1.9, 1.6); }
      const fl = 0.8 + 0.2 * Math.sin(tm * 6 + i * 2.1);
      m.halo.position.set(l.x, -l.y, 6); m.halo.scale.setScalar(r * 1.9); m.halo.material.opacity = 0.1 * fl + 0.04;
    }
    return true;
  }
  return false;
}
/* stor polish (Martin t299u): 3D models for the six new families (jaws, slider, tunnel, choice, orbit, rotor). Decoration
   only; every pose comes from OBSTACLES.<fam> helpers on the render copy, so Sim = live = 3D. Each world gets its own
   material set so the same mechanic reads as that world's thing: Sommaräng timber + leaf, Tropik bamboo + coral,
   Solnedgång harbour steel + hazard orange, Vinter ice, Magi crystal + neon. */
const N6 = { jaws: [], slider: [], tunnel: [], choice: [], orbit: [], rotor: [], th: null };
function n6Theme(wk) {
  ensureHaz();
  if (!N6.th) {
    const L = (c, e, i, extra) => new T.MeshLambertMaterial(Object.assign({ color: new T.Color(c), emissive: new T.Color(e), emissiveIntensity: i }, extra || {}));
    N6.th = {
      meadow: { main: HAZ.barkM, acc: L("#5FA83A", "#1E4A10", 0.45), tip: L("#F4F0E6", "#5A4A30", 0.35), glow: "#FFE27A" },
      tropic: { main: L("#D8C070", "#5A4A18", 0.45), acc: L("#FF8C69", "#7A2A18", 0.5), tip: L("#FFF3E0", "#7A5A40", 0.35), glow: "#7CFFE0" },
      sunset: { main: L("#4A505C", "#1A1C22", 0.45), acc: L("#FF8A2A", "#7A3008", 0.6), tip: L("#C8CCD4", "#3A3C44", 0.4), glow: "#FFC23A" },
      winter: { main: HAZ.iceM, acc: L("#BFE3F8", "#3E86B8", 0.35), tip: L("#FFFFFF", "#9CC4E6", 0.4, { flatShading: true }), glow: "#7CFFB2" },
      magic: { main: L("#6B4C9A", "#3A1E6A", 0.7, { flatShading: true }), acc: L("#D4A6FF", "#8A4AE8", 0.9, { flatShading: true }), tip: L("#FFE9FF", "#FF7CF0", 0.8, { flatShading: true }), glow: "#FF7CF0" }
    };
  }
  return N6.th[wk] || N6.th.meadow;
}
const n6P = (m, x, y, z) => m.position.set(x - KX * z, -y + K * z, z); // front-plane projection (same as the gate decals)
function n6Group(list) { const g = new T.Group(); R.fg.add(g); return g; }
function newJaws() {
  const g = n6Group(), teeth = [];
  for (let i = 0; i < 12; i++) { const m = new T.Mesh(GEO.cone4, HAZ.ironM); g.add(m); teeth.push(m); }
  const warn = [0, 1].map(() => { const m = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: new T.Color("#FF4A3A"), transparent: true, opacity: 0, depthWrite: false })); g.add(m); return m; });
  return { g, teeth, warn, used: false };
}
function newSlider() {
  const g = n6Group(), frame = [], rails = [];
  const fm = new T.MeshBasicMaterial({ color: new T.Color("#7CE8FF"), transparent: true, opacity: 0.4, depthWrite: false });
  for (let i = 0; i < 4; i++) { const m = new T.Mesh(GEO.box, fm); g.add(m); frame.push(m); }
  for (let i = 0; i < 2; i++) { const m = new T.Mesh(GEO.box, HAZ.ironM); g.add(m); rails.push(m); }
  const chev = new T.Mesh(GEO.cone4, fm); g.add(chev);
  return { g, frame, rails, chev, fm, used: false };
}
function newTunnel() {
  const g = n6Group(), steps = [], lips = [];
  for (let i = 0; i < 6; i++) { const m = new T.Mesh(GEO.box, HAZ.ironM); const l = new T.Mesh(GEO.box, HAZ.ironM); g.add(m, l); steps.push(m); lips.push(l); }
  return { g, steps, lips, used: false };
}
function newChoice() {
  const g = n6Group(), stripes = [];
  const slab = new T.Mesh(GEO.box, HAZ.ironM); g.add(slab);
  for (let i = 0; i < 3; i++) { const m = new T.Mesh(GEO.box, HAZ.ironM); g.add(m); stripes.push(m); }
  const lamps = [0, 1].map(() => { const m = new T.Mesh(GEO.sphLo, new T.MeshBasicMaterial({ color: new T.Color("#5CF08A") })); g.add(m); return m; });
  return { g, slab, stripes, lamps, used: false };
}
function newOrbit() {
  const g = n6Group(), balls = [], spikes = [], track = [];
  for (let b = 0; b < 2; b++) { const m = new T.Mesh(GEO.sph, HAZ.ironM); g.add(m); balls.push(m);
    for (let i = 0; i < 6; i++) { const s = new T.Mesh(GEO.cone4, HAZ.ironM); g.add(s); spikes.push(s); } }
  const tm = new T.MeshBasicMaterial({ color: new T.Color("#FFFFFF"), transparent: true, opacity: 0.22, depthWrite: false });
  for (let i = 0; i < 24; i++) { const m = new T.Mesh(GEO.box, tm); g.add(m); track.push(m); }
  return { g, balls, spikes, track, tm, used: false };
}
function newRotor() {
  const g = n6Group();
  const arm = new T.Mesh(GEO.box, HAZ.ironM), edge = new T.Mesh(GEO.box, HAZ.ironM), hub = new T.Mesh(GEO.cyl10, HAZ.ironM), tip = new T.Mesh(GEO.sphLo, HAZ.ironM);
  const ghost = new T.Mesh(GEO.box, new T.MeshBasicMaterial({ color: new T.Color("#FF8A5A"), transparent: true, opacity: 0.12, depthWrite: false }));
  g.add(ghost, arm, edge, hub, tip);
  return { g, arm, edge, hub, tip, ghost, used: false };
}
function updateNew6(S, ob, O, tm) {
  const f = ob.fam;
  if (!N6[f] || !O[f]) return false;
  const th = n6Theme(S.worldKey || "meadow"), cx = ob.x + ob.w / 2;
  if (f === "jaws") {
    const e = take(N6.jaws, newJaws), top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2, n = 6, tw = (ob.w - 6) / n;
    for (let i = 0; i < 12; i++) {
      const m = e.teeth[i], up = i >= n, k = i % n, tx = ob.x + 3 + tw * (k + 0.5), ty = up ? bot - 8 : top + 8;
      m.material = th.tip; n6P(m, tx, ty, 36); m.scale.set(tw * 0.62, 20, 7); m.rotation.set(0, Math.PI / 4, up ? 0 : Math.PI);
    }
    const hot = ob.warnOn || ob.state === "close" || ob.state === "shut";
    for (let s = 0; s < 2; s++) { const w = e.warn[s]; n6P(w, cx, s ? bot - 2 : top + 2, 38); w.scale.set(ob.w - 4, 4, 2);
      w.material.opacity = hot ? 0.45 + 0.4 * Math.abs(Math.sin(tm * 14)) : 0; }
    return true;
  }
  if (f === "slider") {
    const e = take(N6.slider, newSlider), other = ob.f < 0.5 ? ob.baseY + ob.amp : ob.baseY, h = ob.gap - 8;
    const y0 = Math.min(ob.baseY, ob.baseY + ob.amp) - ob.gap / 2, y1 = Math.max(ob.baseY, ob.baseY + ob.amp) + ob.gap / 2;
    e.fm.color.set(th.glow); e.fm.opacity = ob.warnOn ? 0.55 + 0.35 * Math.abs(Math.sin(tm * 14)) : 0.3;
    const fr = [[cx, other - h / 2, ob.w - 10, 3], [cx, other + h / 2, ob.w - 10, 3], [ob.x + 5, other, 3, h], [ob.x + ob.w - 5, other, 3, h]];
    fr.forEach((q, i) => { n6P(e.frame[i], q[0], q[1], 36); e.frame[i].scale.set(q[2], q[3], 2); });
    for (let i = 0; i < 2; i++) { const r = e.rails[i]; r.material = th.acc; r.position.set(i ? ob.x + ob.w + 9 : ob.x - 9, -(y0 + y1) / 2, 6); r.scale.set(5, y1 - y0, 5); }
    const dir = Math.sign(other - ob.gapY) || 1;
    n6P(e.chev, cx, ob.gapY + dir * (ob.gap / 2 - 20), 36); e.chev.scale.set(9, 12, 3); e.chev.rotation.set(0, 0, dir > 0 ? Math.PI : 0);
    return true;
  }
  if (f === "tunnel") {
    const e = take(N6.tunnel, newTunnel), T0 = ob.gapY - ob.gap / 2, B0 = ob.gapY + ob.gap / 2; let k = 0;
    for (let i = 1; i < ob.steps && k < 6; i++) {
      const s = O.tunnel.seg(ob, i), w = s.x1 - s.x0, mx = (s.x0 + s.x1) / 2;
      const put = (ya, yb, lipY) => { if (yb - ya < 1 || k >= 6) return; const m = e.steps[k], l = e.lips[k]; m.visible = l.visible = true;
        m.material = th.acc; m.position.set(mx, -(ya + yb) / 2, 2); m.scale.set(w - 1, yb - ya, 50);
        l.material = th.tip; l.position.set(mx, -lipY, 28); l.scale.set(w - 1, 4, 3); k++; };
      put(T0 - 2, s.top, s.top - 2); put(s.bot, B0 + 2, s.bot + 2);
    }
    for (; k < 6; k++) { e.steps[k].visible = false; e.lips[k].visible = false; }
    return true;
  }
  if (f === "choice") {
    const e = take(N6.choice, newChoice), sy = O.choice.shutterY(ob), h = ob.gap + 4;
    e.slab.visible = !ob.single; e.slab.material = th.main; e.slab.position.set(cx, -sy, 4); e.slab.scale.set(ob.w - 2, h, 44);
    for (let i = 0; i < 3; i++) { const m = e.stripes[i]; m.visible = !ob.single; m.material = th.acc; n6P(m, cx, sy + (i - 1) * 30, 27); m.scale.set(ob.w - 10, 6, 2); m.rotation.set(0, 0, 0.35); }
    const open1 = ob.s < 0.5;
    [[ob.gapY, open1], [ob.gapY2, !open1]].forEach(([y, op], i) => { const l = e.lamps[i]; l.visible = !ob.single || i === 0;
      l.material.color.set(op ? "#5CF08A" : "#FF4D5A"); n6P(l, cx, y - ob.gap / 2 - 11, 34); l.scale.setScalar(op ? 5.5 : 4.5); });
    return true;
  }
  if (f === "orbit") {
    const e = take(N6.orbit, newOrbit), B = O.orbit.balls(ob), r = ob.ballR || 11;
    B.forEach((b, bi) => { const m = e.balls[bi]; m.material = th.main; n6P(m, b.x, b.y, 24); m.scale.setScalar(r + 1);
      for (let i = 0; i < 6; i++) { const s = e.spikes[bi * 6 + i], a = i * Math.PI / 3 + tm * 2.2 * (ob.dir || 1);
        s.material = th.tip; n6P(s, b.x + Math.cos(a) * (r + 3), b.y - Math.sin(a) * (r + 3), 24); s.scale.set(3.4, 8, 3.4); s.rotation.set(0, 0, a - Math.PI / 2); } });
    e.tm.color.set(th.glow);
    for (let i = 0; i < e.track.length; i++) { const a = i * Math.PI * 2 / e.track.length, m = e.track[i];
      n6P(m, cx + Math.cos(a) * ob.rad, ob.gapY + Math.sin(a) * ob.rad, 20); m.rotation.set(0, 0, -a); m.scale.set(2, 6, 1); }
    return true;
  }
  if (f === "rotor") {
    const e = take(N6.rotor, newRotor), a = O.rotor.arm(ob), dx = a.x1 - a.cx, dy = a.y1 - a.cy, L = Math.hypot(dx, dy) || 1, rz = Math.atan2(-dy, dx);
    const z = 36; // in front of the pillar faces so the arm stays visible while it is "inside" the pipe
    e.arm.material = th.acc; n6P(e.arm, (a.cx + a.x1) / 2, (a.cy + a.y1) / 2, z); e.arm.scale.set(L, (ob.armR || 8) * 2, 8); e.arm.rotation.set(0, 0, rz);
    e.edge.material = th.main; n6P(e.edge, (a.cx + a.x1) / 2, (a.cy + a.y1) / 2, z + 4.5); e.edge.scale.set(L * 0.92, 3, 1); e.edge.rotation.set(0, 0, rz);
    e.hub.material = th.main; n6P(e.hub, a.cx, a.cy, z + 2); e.hub.scale.set(11, 10, 11); e.hub.rotation.set(Math.PI / 2, 0, 0);
    e.tip.material = th.tip; n6P(e.tip, a.x1, a.y1, z); e.tip.scale.setScalar(9);
    n6P(e.ghost, a.cx, a.cy, z - 2); e.ghost.scale.set(ob.L * 2, ob.L * 2, 0.5); e.ghost.visible = false; // reserved (2D overlay draws the sweep circle)
    return true;
  }
  return false;
}

/* stor hazards: 3D models for the five world hazards (wasp, fish, crow, cone, storm). Decoration only; every pose comes from
   OBSTACLES.<fam> on the render copy, so Sim = live = 3D. Matte Lambert bodies, pooled (at most ~2 of each on screen), basic
   additive telegraph meshes (ring / dashed guide / bolt). Shared geometry, no per-frame allocation. */
const HZ3 = { wasp: [], fish: [], crow: [], cone: [], storm: [], m: null };
function hz3Mats() {
  if (HZ3.m) return HZ3.m;
  const L = (c, e, i) => new T.MeshLambertMaterial({ color: new T.Color(c), emissive: new T.Color(e), emissiveIntensity: i });
  const A = c => new T.MeshBasicMaterial({ color: new T.Color(c), transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending });
  HZ3.m = { wasp: L("#F2B51C", "#5A3A06", 0.5), ink: L("#1E1406", "#140C04", 0.3), fish: L("#FF8C69", "#7A2A18", 0.5), fin: L("#FFD0A8", "#7A4A30", 0.4),
    crow: L("#2A2433", "#120E18", 0.35), beak: L("#FFB830", "#6A4008", 0.5), cone: L("#7A4A22", "#2A160A", 0.4), branch: L("#3E5A3A", "#14240F", 0.4),
    cloud: L("#5A4A7A", "#2A1E4A", 0.6), wing: new T.MeshBasicMaterial({ color: new T.Color("#F4FAFF"), transparent: true, opacity: 0.7, depthWrite: false, side: T.DoubleSide }),
    A };
  return HZ3.m;
}
function newHz3(fam) {
  const M = hz3Mats(), g = new T.Group(), body = new T.Group(), parts = {};
  const mesh = (geo, mat, sx, sy, sz, x, y, z) => { const m = new T.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x || 0, y || 0, z || 0); body.add(m); return m; };
  if (fam === "wasp") { mesh(GEO.sph, M.wasp, 12, 8, 8); mesh(GEO.sphLo, M.ink, 5, 5, 5, -11, 1, 0); mesh(HGEO.cone6, M.ink, 2, 5, 2, 13, 0, 0).rotation.z = -Math.PI / 2;
    for (const u of [-3, 3]) mesh(GEO.box, M.ink, 2, 15, 15.5, u, 0, 0);
    parts.w1 = mesh(HGEO.plane, M.wing, 11, 6, 1, -1, 8, 3); parts.w2 = mesh(HGEO.plane, M.wing, 11, 6, 1, 3, 8, -3); }
  if (fam === "fish") { mesh(GEO.sph, M.fish, 13, 8, 6); mesh(HGEO.cone6, M.fin, 7, 9, 2, 14, 0, 0).rotation.z = Math.PI / 2; mesh(HGEO.cone6, M.fin, 3, 7, 1.5, 0, 8, 0); mesh(GEO.sphLo, M.ink, 2, 2, 2, -8, 2, 5); }
  if (fam === "crow") { mesh(GEO.sph, M.crow, 13, 8, 8); mesh(GEO.sphLo, M.crow, 6, 6, 6, -12, 3, 0); mesh(HGEO.cone6, M.beak, 2.5, 7, 2.5, -20, 3, 0).rotation.z = Math.PI / 2;
    parts.eye = mesh(GEO.sphLo, M.A("#FF5A3A"), 2.4, 2.4, 2.4, -14, 5, 5); parts.w1 = mesh(GEO.box, M.crow, 14, 1.5, 9, 2, 6, 6); parts.w2 = mesh(GEO.box, M.crow, 14, 1.5, 9, 2, 6, -6); }
  if (fam === "cone") { mesh(GEO.sph, M.cone, 8, 12, 8); for (let i = 0; i < 4; i++) mesh(HGEO.cone6, M.cone, 9 - i, 3, 9 - i, 0, 6 - i * 4, 0); parts.branch = new T.Mesh(GEO.box, M.branch); parts.branch.scale.set(70, 6, 8); g.add(parts.branch); }
  if (fam === "storm") { for (const [dx, dy, r] of [[-13, 2, 12], [0, -5, 16], [14, 2, 11], [0, 6, 12]]) mesh(GEO.sphLo, M.cloud, r, r * 0.85, r * 0.8, dx, dy, 0);
    parts.bolt = new T.Mesh(GEO.box, M.A("#FFF6A0")); g.add(parts.bolt); }
  parts.tele = new T.Mesh(GEO.box, M.A(fam === "wasp" ? "#FFE27A" : fam === "fish" ? "#7CFFE0" : fam === "crow" ? "#FF5A3A" : fam === "cone" ? "#7CFFB2" : "#FF7CF0"));
  parts.ring = new T.Mesh(GEO.sphLo, M.A(fam === "storm" ? "#FF7CF0" : "#FFD23A"));
  g.add(body, parts.tele, parts.ring); R.fg.add(g);
  return Object.assign({ g, body, used: false }, parts);
}
function updateHz3(S, ob, O, tm) {
  const f = ob.fam; if (!HZ3[f] || !O[f]) return false;
  const e = take(HZ3[f], () => newHz3(f)), p = O[f].pos(ob), k = Math.abs(Math.sin(tm * 14)), warn = !!ob.warnOn;
  e.body.visible = true; e.body.position.set(p.x, -p.y, 12); e.body.rotation.set(0, 0, 0);
  e.tele.material.opacity = 0; e.ring.material.opacity = warn ? 0.25 + 0.35 * k : 0; e.ring.position.set(p.x, -p.y, 8); e.ring.scale.setScalar(22);
  if (f === "wasp") { const fl = Math.sin(tm * 46); e.w1.rotation.x = 0.9 * fl; e.w2.rotation.x = -0.9 * fl; e.body.rotation.z = ob.state === "dive" ? -ob.side * 0.5 : 0.15 * Math.sin(tm * 30); }
  if (f === "fish") { e.body.visible = ob.state === "leap"; const u = ob.u || 0; e.body.rotation.z = (u - 0.5) * 2.2;
    if (warn) { const edge = ob.gapY + ob.gap / 2; e.ring.position.set(ob.x, -(edge - 4), 8); e.ring.scale.set(10 + 22 * (tm * 2 % 1), 4, 10); e.ring.material.opacity = 0.6 * (1 - tm * 2 % 1); } }
  if (f === "crow") { const fl = ob.state === "fly" ? Math.sin(tm * 30) : 0.1; e.w1.rotation.x = fl; e.w2.rotation.x = -fl; e.eye.material.opacity = warn ? 0.6 + 0.4 * k : 0.35;
    if (warn) { const L = ob.lead * 1.6; e.tele.position.set(ob.x - 20 - L / 2, -ob.cy, 14); e.tele.scale.set(L, 3, 3); e.tele.material.opacity = 0.35 + 0.4 * k; } }
  if (f === "cone") { const x = p.x, top = -26; e.branch.position.set(x + 18, -(top - 4), 8); e.body.rotation.z = ob.state === "fall" ? tm * 6 : (warn ? 0.25 * Math.sin(tm * 40) : 0);
    e.body.position.y = -Math.max(p.y, top + 8); e.ring.material.opacity = 0;
    if (warn || ob.state === "fall") { const gy = S.H - (S.groundH || 92); e.tele.position.set(x, -(gy / 2), 4); e.tele.scale.set(2, gy, 2); e.tele.material.opacity = warn ? 0.2 + 0.3 * k : 0.12; } }
  if (f === "storm") { const b = O.storm.bolt(ob, S), on = !!ob.active;
    e.ring.scale.setScalar(26 + 10 * (ob.cv || 0)); e.ring.material.opacity = warn ? 0.15 + 0.45 * (ob.cv || 0) : on ? 0.5 : 0;
    e.bolt.position.set(p.x, -(b.y0 + b.y1) / 2, 14); e.bolt.scale.set(on ? 10 : 3, Math.max(1, b.y1 - b.y0), 3); e.bolt.material.opacity = on ? 0.95 : warn ? 0.15 + 0.35 * (ob.cv || 0) * k : 0; }
  return true;
}
function updateNewHazards(S) {
  if (!S || !S.pipes) return;
  ensureHaz();
  for (const p of [HAZ.logs, HAZ.coco, HAZ.ice, HAZ.xtal, HAZ.gusts, HAZ.bees, HAZ.lamps, N6.jaws, N6.slider, N6.tunnel, N6.choice, N6.orbit, N6.rotor, HZ3.wasp, HZ3.fish, HZ3.crow, HZ3.cone, HZ3.storm]) for (const e of p) e.used = false;
  const O = window.OBSTACLES || {}, v = R.view || {}, gy = S.H - (S.groundH || 92), tm = S.time || 0;
  for (const ob of S.pipes) {
    if (ob.x > (S.W || 480) + (v.offX || 0) + 140 || ob.x + (ob.w || 78) < -(v.offX || 0) - 140) continue;
    if (updateBanorHazards(S, ob, O, tm)) continue;
    if (updateNew6(S, ob, O, tm)) continue;
    if (updateHz3(S, ob, O, tm)) continue;
    if (ob.fam === "swinglog" && O.swinglog) {
      const e = take(HAZ.logs, newLog), ends = O.swinglog.logEnds(ob), RV = (ob.logR || 11) + 2;
      const mx = (ends.x0 + ends.x1) / 2, my = (ends.y0 + ends.y1) / 2;
      const dx = ends.x1 - ends.x0, dy = ends.y1 - ends.y0, L = Math.hypot(dx, dy) || 1;
      const rz = Math.atan2(-dy, dx) - Math.PI / 2, TILT = 0.4, cT = Math.cos(TILT), tT = Math.tan(TILT); // cyl along Y; tilt the far end toward the camera so its end-grain cap shows
      e.log.rotation.order = "ZXY"; e.log.position.set(mx, -my, 0); e.log.scale.set(RV, L / cT, RV); e.log.rotation.set(TILT, 0, rz);
      for (let i = 0; i < 2; i++) { // iron bands near both ends
        const u = i ? 0.86 : 0.14, b = e.bands[i];
        b.rotation.order = "ZXY"; b.position.set(ends.x0 + dx * u, -(ends.y0 + dy * u), (u - 0.5) * L * tT); b.rotation.set(TILT, 0, rz); b.scale.set(RV + 1.2, 6, RV + 1.2);
      }
      const uPiv = 0.15 / 1.15, zPiv = (uPiv - 0.5) * L * tT;
      e.hub.position.set(ends.cx, -ends.cy, zPiv + RV + 1); e.hub.scale.setScalar(6.5);
      e.pin.position.set(ends.cx, -ends.cy, zPiv + RV + 6); e.pin.scale.setScalar(2.6);
      // chain from the hub up to the ceiling band (static; the log swings on the hub). Hidden behind the pillar band at its top.
      const top = ob.gapY - ob.gap / 2 - 6, len = Math.max(10, (ends.cy - 6) - top), n = Math.min(e.links.length, Math.ceil(len / 9));
      for (let i = 0; i < e.links.length; i++) {
        const m = e.links[i];
        if (i >= n) { m.visible = false; continue; }
        m.visible = true; m.position.set(ends.cx, -((ends.cy - 6) - (i + 0.5) * len / n), zPiv + 4);
        if (i % 2) m.scale.set(1.5, 5.4, 3.0); else m.scale.set(3.0, 5.4, 1.5);
      }
      const cross = Math.abs(ob.ang || 0) < 0.35;
      e.glint.visible = true; e.glint.material.opacity = cross ? 0.4 : 0.0;
      e.glint.rotation.order = "ZXY"; e.glint.position.copy(e.log.position); e.glint.rotation.copy(e.log.rotation); e.glint.scale.set(RV + 3, L / cT, RV + 3);
    } else if (ob.fam === "coconut" && O.coconut) {
      const e = take(HAZ.coco, newCoco), p2 = O.coconut.pos(ob);
      e.b.position.set(p2.x, -p2.y, 2); e.b.scale.setScalar(ob.r || 13);
      e.b.rotation.z = (ob.t || 0) * 1.4;
    } else if (ob.fam === "icicle" && O.icicle) {
      const e = take(HAZ.ice, newIce), tips = O.icicle.tips(ob), gone = ob.state === "gone", warnGlow = ob.state === "warn" && ob.warnOn;
      const lx = ob.x + ob.w / 2 + (ob.side || 1) * 16, topY = ob.gapY - ob.gap / 2 + 2;
      e.ledge.position.set(lx, -(topY + 1), 5); e.ledge.scale.set(66, 9, 14);
      e.ledgeHull.position.copy(e.ledge.position); e.ledgeHull.scale.set(69, 12, 17);
      e.snow.position.set(lx, -(topY - 4), 6); e.snow.scale.set(62, 3.2, 12);
      for (let i = 0; i < e.tips.length; i++) {
        const m = e.tips[i], h = e.hulls[i], hi = e.his[i], r = tips[i];
        if (!r || gone) { m.visible = h.visible = hi.visible = false; continue; }
        m.visible = h.visible = hi.visible = true;
        const cx = r.x + r.w / 2, cy = -(r.y + r.h / 2), rad = r.w * 0.62;
        m.position.set(cx, cy, 6); m.scale.set(rad, r.h, rad); m.rotation.set(Math.PI, 0.3 * i, 0);
        h.position.set(cx, cy - 0.8, 6); h.scale.set(rad * 1.28, r.h + 3, rad * 1.28); h.rotation.copy(m.rotation);
        hi.position.set(cx - rad * 0.28, cy + r.h * 0.08, 6 + rad * 0.5); hi.scale.set(rad * 0.22, r.h * 0.62, rad * 0.22); hi.rotation.set(Math.PI, 0, 0);
        m.material.emissive.set(warnGlow ? "#FFD36A" : "#4F9BD0");
        m.material.emissiveIntensity = warnGlow ? 0.45 + 0.4 * Math.abs(Math.sin(tm * 14)) : (ob.state === "fall" ? 0.6 : 0.35);
      }
      e.warn.material.opacity = warnGlow ? 0.16 + 0.14 * Math.abs(Math.sin(tm * 14)) : 0;
      e.warn.position.set(ob.x + ob.w / 2, -ob.gapY, 8); e.warn.scale.set(ob.w - 8, ob.gap, 4);
    } else if (ob.fam === "crystal" && O.crystal) {
      const e = take(HAZ.xtal, newXtal), p2 = O.crystal.pos(ob);
      const pulsing = ob.state === "pulse" || ob.state === "warn", s = (ob.coreR || 9) * 1.3;
      e.core.position.set(p2.x, -p2.y, 8); e.core.scale.setScalar(s);
      e.core.rotation.set(0.12, tm * 0.9, 0.18 * Math.sin(tm * 1.7));
      HAZ.xtalM.emissiveIntensity = 0.8 + (pulsing ? 0.5 : 0);
      e.aura.visible = true; e.aura.position.set(p2.x, -p2.y, 8);
      e.aura.scale.setScalar(ob.state === "pulse" ? Math.max(ob.rad || 12, 20) : (ob.maxR || 28));
      e.aura.material.opacity = ob.state === "pulse" ? 0.8 : (ob.state === "warn" ? 0.34 + 0.3 * Math.abs(Math.sin(tm * 12)) : 0.06);
      if (e.rings) { const R0 = (ob.maxR || 28) + 4; e.rings[0].material.opacity = ob.state === "warn" ? 0.9 : 0.55;
        for (let i = 0; i < e.rings.length; i++) { const a = i * Math.PI * 2 / e.rings.length + tm * 0.6; const m = e.rings[i];
          m.position.set(p2.x + Math.cos(a) * R0, -p2.y + Math.sin(a) * R0, 9); m.rotation.set(0, 0, a); m.scale.set(1.8, 7, 1); } }
    } else if (ob.fam === "gust") {
      const e = take(HAZ.gusts, newGust);
      const up = ob.dir < 0, tint = up ? HAZ.gustUp : HAZ.gustDn, cx = ob.x + ob.w / 2;
      const vis = ob.active ? 1 : (ob.warnOn ? 0.55 + 0.25 * Math.sin(tm * 14) : 0.22);
      const y0 = (S.camY || 0) + 18, y1 = gy - 12, span = Math.max(80, y1 - y0);
      e.col.material.color.copy(tint); e.col.material.opacity = ob.active ? 0.26 : (ob.warnOn ? 0.16 : 0.07);
      e.col.position.set(cx, -((S.camY || 0) + gy) / 2, -24); e.col.scale.set(ob.w - 12, gy - (S.camY || 0), 1);
      e.ring.position.set(ob.x + ob.w / 2, -ob.gapY, 6); e.ring.scale.set(ob.w, gy * 0.9, 2);
      e.ring.material.opacity = (ob.warnOn || ob.active) ? (ob.active ? 0.12 : 0.1 + 0.1 * Math.abs(Math.sin(tm * 12))) : 0;
      for (let i = 0; i < e.streaks.length; i++) { // streaks: thin bright lines that fly through the column, fading at both ends
        const m = e.streaks[i], sp = 230 + (i % 5) * 38, ph = (tm * sp + (ob.ph || 0) * 50 + i * 97) % span, k = Math.sin(Math.PI * ph / span);
        const lane = ((i * 37 + (ob.ph || 0) * 11) % (ob.w - 26)) + 13, len = 20 + (i % 4) * 9;
        const yy = up ? y1 - ph : y0 + ph;
        m.position.set(ob.x + lane + Math.sin(tm * 3 + i) * 2.5, -yy, 10); m.scale.set(2.4, len, 0.6);
        m.material.color.copy(tint).lerp(new T.Color("#FFFFFF"), 0.55); m.material.opacity = k * vis * 0.95;
      }
      const lc = HAZ.leafCol[S.worldKey || "meadow"] || HAZ.leafCol.meadow;
      for (let i = 0; i < e.leaves.length; i++) { // leaves / petals / flakes tumbling with the stream
        const m = e.leaves[i], sp = 120 + (i % 3) * 26, ph = (tm * sp + (ob.ph || 0) * 30 + i * 151) % span, k = Math.sin(Math.PI * ph / span);
        const yy = up ? y1 - ph : y0 + ph, sway = Math.sin(tm * 2.4 + i * 1.7) * 15;
        m.position.set(cx + sway, -yy, 12); m.scale.set(6.4, 3.1, 1.2); m.rotation.set(tm * 2 + i, tm * 1.5, tm * 3 + i * 2);
        m.material.color.set(lc[i % 2]); m.material.opacity = k * (ob.active ? 0.95 : 0.35);
      }
    }
  }
  for (const p of [HAZ.logs, HAZ.coco, HAZ.ice, HAZ.xtal, HAZ.gusts, HAZ.bees, HAZ.lamps, N6.jaws, N6.slider, N6.tunnel, N6.choice, N6.orbit, N6.rotor, HZ3.wasp, HZ3.fish, HZ3.crow, HZ3.cone, HZ3.storm]) for (const e of p) if (!e.used) e.g.visible = false;
}
function muteNewFam2D() {
  if (muteNewFam2D._on) return; muteNewFam2D._on = true;
  for (const id of ["gust", "swinglog", "icicle", "coconut", "crystal", "bumble", "lantern", "jaws", "slider", "tunnel", "choice", "orbit", "rotor", "wasp", "fish", "crow", "cone", "storm"]) {
    const O = window.OBSTACLES && window.OBSTACLES[id]; if (!O || O._draw2d) continue;
    O._draw2d = O.draw;
    O.draw = function (c, ob, S) {
      if (window.__R3D && window.__R3D.active) {
        if (typeof this.drawTele === "function") this.drawTele(c, ob, S);
        return;
      }
      return O._draw2d.call(this, c, ob, S);
    };
  }
}

function frame(S, o) {
  if (!R.ok || R.lost) return false;
  const t0 = performance.now(); // statistics only (never game time)
  R.lastView = S; // B-11: S here is Sim3D.renderView(S) – a copy from the shared sim, never the live game state
  if (!R._ext && window.R3D_STUDIO && window.R3D_STUDIO.install) { R._ext = true; try { window.R3D_STUDIO.install(window.Render3D); } catch (e) { R.extError = String(e && e.message || e); } }
  if (R._ext && !R._ext2 && window.R3D_SHOWCASE && window.R3D_SHOWCASE.install) { R._ext2 = true; try { window.R3D_SHOWCASE.install(window.Render3D); } catch (e) { R.extError2 = String(e && e.message || e); } } // t234u–t239u showcase add-on (wraps the studio steps)
  if (R._ext && !R._ext3 && window.R3D_ENV && window.R3D_ENV.install) { R._ext3 = true; try { window.R3D_ENV.install(window.Render3D); } catch (e) { R.extError3 = String(e && e.message || e); } } // t246u visual-richness add-on (wraps studio world steps)
  if (R._ext && !R._ext4 && window.R3D_EVENTS && window.R3D_EVENTS.install) { R._ext4 = true; try { window.R3D_EVENTS.install(window.Render3D); } catch (e) { R.extError4 = String(e && e.message || e); } } // säsongsevent add-on (meny + eventbanor) // t234u–t239u showcase add-on (wraps the studio steps)
  if (R._ext && !R._ext6 && window.R3D_COLLECT && window.R3D_COLLECT.install) { R._ext6 = true; try { window.R3D_COLLECT.install(window.Render3D); } catch (e) { R.extError6 = String(e && e.message || e); } } // event collectibles (t367u)
  if (R._ext && !R._ext5 && window.R3D_KRYP && window.R3D_KRYP.install) { R._ext5 = true; try { window.R3D_KRYP.install(window.Render3D); } catch (e) { R.extError5 = String(e && e.message || e); } } // Kryp-arter + husdjur (t322u; only loaded with ?kryp3d / ?krypset / ?pet)
  if (!R.world) H.buildWorld();
  H.setWorldPalette(o.worldKey);
  H.updateCameras(S, o);
  H.updateWorld(S, o);
  H.updateGround(S, palFor(R.worldKey));
  H.updateGates(S, o);
  try { muteNewFam2D(); updateNewHazards(S); } catch (e) { R.hazError = String(e && e.message || e); }
  H.updateBird(S, o);
  updateCreepInstances(o.creeps, o.rm);
  updateCoinInstances(o.coins, S.time || 0, o.rm);
  updateRingInstances(o.rings, S.time || 0, o.rm);
  updateTrailRibbon(S, o);
  R.rmFx = !!o.rm; R.fxBird = o.bird; updateFeatherFx(S);
  try { updateImpact(S, o); } catch (e) { R.impError = String(e && e.message || e); }
  if (H.after) H.after(S, o);
  updateBossScene(window.DipwingBossView, o.rm);
  if (window.DipwingBossVisuals && o.bird) window.DipwingBossVisuals.updateBirdSetFx(R, o.bird, S.time, o.rm);
  const gl = R.gl;
  cullPass();
  gl.clear();
  gl.render(R.bg, R.bgCam);
  gl.clearDepth();
  gl.render(R.fg, R.fgCam);
  if (H.post) { try { H.post(S, o); } catch (e) { R.postError = String(e && e.message || e); } } // showcase: offscreen shop previews (own render target)
  const ms = performance.now() - t0;
  const st = R.stats; st.frames++; st.cpuMs.push(ms); if (st.cpuMs.length > 240) st.cpuMs.shift();
  return true;
}

/* ---------- debug / verification ---------- */
const _v3 = new T.Vector3();
function toGame(x, y, z) {
  _v3.set(x, y, z).project(R.fgCam); const v = R.view;
  return [(_v3.x + 1) / 2 * v.viewW - v.offX, v.camY + (1 - _v3.y) / 2 * v.viewH];
}
/* screen bounds (game px) of a box mesh: project its 8 corners with the real camera matrices */
function meshBounds(m) {
  m.updateMatrixWorld(true);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  if (m.geometry.userData.round) { // gfx2: round pipes/collars – measure the TRUE projected silhouette from the real vertices (box corners overstate it by KX·h)
    const pa = m.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) { _v3.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); const [gx, gyy] = toGame(_v3.x, _v3.y, _v3.z);
      x0 = Math.min(x0, gx); x1 = Math.max(x1, gx); y0 = Math.min(y0, gyy); y1 = Math.max(y1, gyy); }
    return { x0, x1, y0, y1 };
  }
  for (const cx of [-0.5, 0.5]) for (const cy of [-0.5, 0.5]) for (const cz of [-0.5, 0.5]) {
    _v3.set(cx, cy, cz).applyMatrix4(m.matrixWorld); const [gx, gyy] = toGame(_v3.x, _v3.y, _v3.z);
    x0 = Math.min(x0, gx); x1 = Math.max(x1, gx); y0 = Math.min(y0, gyy); y1 = Math.max(y1, gyy);
  }
  return { x0, x1, y0, y1 };
}
/* Per visible obstacle: projected silhouette of the 3D gate pieces. Used by the parity test and the debug overlay. */
function debugBounds() {
  const out = [];
  for (const { ob, e } of (R._used || [])) {
    const pieces = [];
    for (let i = 0; i < 8; i++) {
      const m = e.hull[i].visible ? e.hull[i] : e.inner[i].visible ? e.inner[i] : null;
      if (m) pieces.push(Object.assign({ slot: i }, meshBounds(m)));
    }
    out.push({ fam: ob.fam, x: ob.x, w: ob.w || 78, gapY: ob.gapY, gap: ob.gap, pieces });
  }
  return out;
}
function info() {
  R.debug.cull = { on: CULL.on, tracked: CULL.n, culling: CULL.culled, skippedShaderHook: CULL.skipHook, skippedTag: CULL.skipTag };
  const g = R.gl, a = R.stats.cpuMs.slice().sort((p, q) => p - q);
  return { version: VERSION, ok: R.ok, lost: R.lost, quality: R.quality, dpr: R.dpr,
    calls: g ? g.info.render.calls : 0, triangles: g ? g.info.render.triangles : 0,
    geometries: g ? g.info.memory.geometries : 0, textures: g ? g.info.memory.textures : 0,
    gates: R.gates.length, cpuP50: a.length ? a[a.length >> 1] : null, cpuP95: a.length ? a[Math.floor(a.length * 0.95)] : null,
    webgl2: g ? g.capabilities.isWebGL2 : null, three: T.REVISION };
}
function dispose() {
  try { if (R._lostTimer) { clearTimeout(R._lostTimer); R._lostTimer = 0; } } catch (e) {}
  try { R.gl && R.gl.dispose(); } catch (e) {}
  try { R.canvas && R.canvas.remove(); } catch (e) {}
  R.ok = false;
}

/* ---------- Audit 1.0: 3D Instanced Coins (beveled rim + metallic face, 2 draw calls) ---------- */
const COIN_MAX = 48, _co = new T.Object3D(), _cc = new T.Color();
const COIN_PAL = {
  normal: ["#D89418", "#FFE26A"],
  silver: ["#8D9EB8", "#EEF5FF"],
  gold:   ["#E59A10", "#FFF3A8"],
  risk:   ["#C46212", "#FFB85C"],
};
function coinBevelGeo() {
  // Lathe coin around Y, then rotateX(PI/2) so the face points along +Z and spins around Y
  const P = [[0.001, -0.18], [0.76, -0.18], [0.80, -0.24], [0.94, -0.24], [1.0, -0.14], [1.0, 0.14], [0.94, 0.24], [0.80, 0.24], [0.76, 0.18], [0.001, 0.18]];
  const g = latheGeo(P, 20); g.rotateX(Math.PI / 2); return g;
}
function initCoins3D() {
  if (R.coins3d) return;
  const rimMat = new T.MeshLambertMaterial({ color: 0xffffff, emissive: new T.Color("#3A2404"), emissiveIntensity: 0.35 });
  const faceMat = new T.MeshLambertMaterial({ color: 0xffffff, emissive: new T.Color("#5A3E08"), emissiveIntensity: 0.42 });
  const rimGeo = coinBevelGeo();
  const faceGeo = new T.CylinderGeometry(0.72, 0.72, 0.42, 16); faceGeo.rotateX(Math.PI / 2);
  const rim = new T.InstancedMesh(rimGeo, rimMat, COIN_MAX); rim.frustumCulled = false; rim.count = 0; R.fg.add(rim);
  const face = new T.InstancedMesh(faceGeo, faceMat, COIN_MAX); face.frustumCulled = false; face.count = 0; R.fg.add(face);
  R.coins3d = { rim, face };
  if (window.Render3D) window.Render3D._coins3d = true;
}
function updateCoinInstances(list, t, rm) {
  if (!R.fg) return;
  if (!R.coins3d) initCoins3D();
  const C = R.coins3d;
  if (!list || !list.length) { C.rim.count = C.face.count = 0; C.rim.visible = C.face.visible = false; return; }
  let n = 0;
  for (let i = 0; i < list.length && n < COIN_MAX; i++) {
    const c = list[i]; if (!c || c.collected || c.missed) continue;
    const tier = c.risk ? "risk" : (c.tier || "normal");
    const pal = COIN_PAL[tier] || COIN_PAL.normal;
    const rad = (c.radius || 11) * (tier === "gold" ? 1.12 : 1.04);
    const spin = rm ? 0.35 : (t * (tier === "gold" ? 3.2 : 2.5) + (c.ph || 0));
    _co.position.set(c.x, -c.y, 18);
    _co.rotation.set(0.24, spin, 0.08 * Math.sin(spin * 0.5));
    _co.scale.set(rad, rad, rad);
    _co.updateMatrix();
    C.rim.setMatrixAt(n, _co.matrix);
    C.face.setMatrixAt(n, _co.matrix);
    _cc.set(pal[0]); C.rim.setColorAt(n, _cc);
    _cc.set(pal[1]); C.face.setColorAt(n, _cc);
    n++;
  }
  C.rim.count = C.face.count = n;
  C.rim.visible = C.face.visible = n > 0;
  if (n > 0) {
    C.rim.instanceMatrix.needsUpdate = C.face.instanceMatrix.needsUpdate = true;
    if (C.rim.instanceColor) C.rim.instanceColor.needsUpdate = true;
    if (C.face.instanceColor) C.face.instanceColor.needsUpdate = true;
  }
}
/* samlad.5: 3D Speed Rings (procedural Torus BufferGeometry, zero external geometry needed) */
const RING_MAX = 12;
function makeTorusGeo(R0, r0, segR, segT) {
  const pos = [], nrm = [], idx = [];
  for (let j = 0; j <= segR; j++) {
    const v = (j / segR) * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
    for (let i = 0; i <= segT; i++) {
      const u = (i / segT) * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u);
      const x = (R0 + r0 * cv) * cu, y = (R0 + r0 * cv) * su, z = r0 * sv;
      pos.push(x, y, z);
      const cx = R0 * cu, cy = R0 * su;
      const nx = x - cx, ny = y - cy, nz = z;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nrm.push(nx / nl, ny / nl, nz / nl);
    }
  }
  const stride = segT + 1;
  for (let j = 0; j < segR; j++) {
    for (let i = 0; i < segT; i++) {
      const a = j * stride + i, b = (j + 1) * stride + i;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  return g;
}
function initRings3D() {
  if (R.rings3d || !R.fg) return;
  const outerGeo = makeTorusGeo(1.0, 0.16, 12, 24);
  const innerGeo = makeTorusGeo(0.82, 0.08, 8, 20);
  const outerMat = new T.MeshBasicMaterial({ color: 0x38e8ff });
  const innerMat = new T.MeshBasicMaterial({ color: 0xffe066 });
  const outer = new T.InstancedMesh(outerGeo, outerMat, RING_MAX); outer.frustumCulled = false; outer.count = 0; R.fg.add(outer);
  const inner = new T.InstancedMesh(innerGeo, innerMat, RING_MAX); inner.frustumCulled = false; inner.count = 0; R.fg.add(inner);
  R.rings3d = { outer, inner };
}
function updateRingInstances(list, t, rm) {
  if (!R.fg) return;
  if (!R.rings3d) initRings3D();
  const G = R.rings3d;
  if (!list || !list.length) { G.outer.count = G.inner.count = 0; G.outer.visible = G.inner.visible = false; return; }
  let n = 0;
  for (let i = 0; i < list.length && n < RING_MAX; i++) {
    const r = list[i]; if (!r) continue;
    const sc = r.hit ? (1 + r.hitT * 2.1) : (1 + (rm ? 0 : Math.sin(t * 4.5 + (r.ph || 0)) * 0.05));
    const rad = (r.r || 28) * sc;
    const wob = rm ? 0 : Math.sin(t * 2.4 + (r.ph || 0)) * 0.12;
    _co.position.set(r.x, -r.y, 18);
    _co.rotation.set(0.16, 1.02 + wob, rm ? 0 : t * 1.4);
    _co.scale.set(rad, rad, rad);
    _co.updateMatrix();
    G.outer.setMatrixAt(n, _co.matrix);
    _co.rotation.set(0.16, 1.02 + wob, rm ? 0 : -t * 2.2);
    _co.updateMatrix();
    G.inner.setMatrixAt(n, _co.matrix);
    n++;
  }
  G.outer.count = G.inner.count = n;
  G.outer.visible = G.inner.visible = n > 0;
  if (n > 0) {
    G.outer.instanceMatrix.needsUpdate = true;
    G.inner.instanceMatrix.needsUpdate = true;
  }
}
function perf() {
  const g = R.gl, a = R.stats.cpuMs.slice().sort((p, q) => p - q);
  const avg = a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
  const p95 = a.length ? a[Math.floor(a.length * 0.95)] : 0;
  const mem = performance && performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
  return {
    quality: R.quality, dpr: R.dpr, frames: R.stats.frames,
    cpuAvgMs: +avg.toFixed(2), cpuP95Ms: +p95.toFixed(2),
    calls: g ? g.info.render.calls : 0, triangles: g ? g.info.render.triangles : 0,
    geometries: g ? g.info.memory.geometries : 0, textures: g ? g.info.memory.textures : 0,
    usedHeapMB: mem,
  };
}
function impactInfo() { const I = R.imp; return I ? { visible: I.G.visible, feathers: I.feathers.count, ring: I.ring.visible, puffs: I.puffs.count, x: I.ink.position.x, y: -I.ink.position.y } : null; }
window.Render3D = { VERSION, K, KX, supported, init, resize, frame, setQuality, debugBounds, info, perf, dispose, impactInfo, _coins3d: true,
  EQUIP, BIRD_SPECS, makeBird, buildScarf, wingCycle, birdMetrics, _R: R,
  /* studio/r2 add-on surface (read-only helpers + the step table) */
  _H: H, _lib: { T, lam, basic, GEO, slab, bez, lcg, wrapX, placeExact, placeFront, palFor, equip, disposeTree, gradTex, glowTex, toGame, meshBounds, INK, DC } };
})();
