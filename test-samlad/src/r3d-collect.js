/* ============================================================
   DIPWING — src/r3d-collect.js (t367u/t368u: event collectibles + "coola effekter") — 3D presentation add-on, test/--3d builds only.
   TEST FLAG: fetched ONLY with ?collect=1 or ?samlad=1 (see 72-render3d.js). VISUAL ONLY: never writes S, the sim, the game RNG, storage,
   input, timing, collision or hitboxes. The collectibles themselves (spawn plan, pickup circle, progress) live in game part 55-event-collect.js;
   this file only DRAWS what DW_COLLECT.visuals() lists, plus the pickup burst, the idle sparkle and the event wing trail.
   A. Seven collectible models (present, flower, strawberry, pumpkin, lightning crystal, mirror shard, firefly), one merged vertex-colour
      geometry per kind (+ one wing mesh for the firefly) drawn as an InstancedMesh, a gentle bob/sway and an additive halo. <= 3 items alive.
      Budget: <= 2 draws per kind in use (usually 1 kind -> 1-2 draws) + 1 halo draw + <= 3 particle pools (one per shape in use).
   B. Costumes: head piece + back piece per event, registered into R3D_STUDIO.ITEMS (ids hat_ev_<event> and back_ev_<event>; the head piece's
      "also" list equips the back piece). Equipped through the normal hat slot, so the Ateljé/Hem bird, the shop preview and the level all show them.
   C. Particles: pickup burst (equipped event effect shape, else the event's own), idle twinkles, wing trail from the equipped event trail
      (snow, petal, glitter, spark, ember, shard, glow). Sprites are small white canvas textures tinted per instance. Reduced motion: no trail,
      no idle sparkle, no sway; the burst becomes one short flash. Low tier: no idle sparkle, half trail.
   ============================================================ */
(function () {
"use strict";
const T = window.THREE_R3D, ST = window.R3D_STUDIO;
const RC = window.R3D_COLLECT = { installed: false, err: null, stats: { draws: 0, items: 0, fx: 0, kinds: [], pools: [] }, costumes: [] };
if (!T) return;
const INK = "#1A1433", Z3 = [0, 0, 0];
const COL = new T.Color(), PROXY = new T.Object3D();
const GE = { sph: () => new T.SphereGeometry(1, 10, 8), sphLo: () => new T.SphereGeometry(1, 7, 5), box: () => new T.BoxGeometry(1, 1, 1), cone: () => new T.ConeGeometry(1, 1, 6), cone3: () => new T.ConeGeometry(1, 1, 3), cone4: () => new T.ConeGeometry(1, 1, 4), cyl: () => new T.CylinderGeometry(1, 1, 1, 10), cyl6: () => new T.CylinderGeometry(1, 1, 1, 6) };
const mat4 = (p, s, r) => { const e = new T.Euler(r[0], r[1], r[2]), q = new T.Quaternion().setFromEuler(e); return new T.Matrix4().compose(new T.Vector3(p[0], p[1], p[2]), q, new T.Vector3(s[0], s[1], s[2])); };
/* part = [geo, pos, scale, rot, colour]; merged into one non-indexed vertex-colour geometry */
function merge(parts) {
  const P = [], N = [], C = [];
  for (const [g, p, s, r, col] of parts) {
    const geo = GE[g](), ng = geo.index ? geo.toNonIndexed() : geo; ng.applyMatrix4(mat4(p, typeof s === "number" ? [s, s, s] : s, r || Z3)); ng.computeVertexNormals();
    const pa = ng.getAttribute("position"), na = ng.getAttribute("normal"); COL.set(col);
    for (let i = 0; i < pa.count; i++) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); N.push(na.getX(i), na.getY(i), na.getZ(i)); C.push(COL.r, COL.g, COL.b); }
    if (ng !== geo) ng.dispose(); geo.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.Float32BufferAttribute(P, 3)); out.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); out.setAttribute("color", new T.Float32BufferAttribute(C, 3));
  out.computeBoundingSphere(); return out;
}
const rimOf = (g, p, s, k) => [g, [p[0], p[1], p[2] - 0.16], [s[0] * k, s[1] * k, s[2] * 0.8], Z3, INK]; // ink outline behind the body (reads on every world)

/* ---------- A. collectible models: unit frame, y up, +z toward the camera ---------- */
const MODELS = {
  present() {
    const b = [rimOf("box", [0, -0.1, 0], [1.5, 1.25, 1.5], 1.1), rimOf("box", [0, 0.62, 0], [1.62, 0.3, 1.62], 1.1),
      ["box", [0, -0.1, 0], [1.5, 1.25, 1.5], Z3, "#E8434B"], ["box", [0, 0.62, 0], [1.64, 0.32, 1.64], Z3, "#C8202F"],
      ["box", [0, -0.08, 0], [0.3, 1.27, 1.56], Z3, "#FFD84A"], ["box", [0, -0.08, 0], [1.56, 1.27, 0.3], Z3, "#FFD84A"],
      ["box", [0, 0.64, 0], [0.34, 0.34, 1.7], Z3, "#FFD84A"], ["box", [0, 0.64, 0], [1.7, 0.34, 0.34], Z3, "#FFD84A"],
      ["sph", [-0.42, 1.0, 0], [0.46, 0.3, 0.2], [0, 0, 0.55], "#FFE27A"], ["sph", [0.42, 1.0, 0], [0.46, 0.3, 0.2], [0, 0, -0.55], "#FFE27A"],
      ["sph", [0, 0.9, 0.02], 0.22, Z3, "#FFB830"], ["cone4", [-0.18, 0.75, 0.25], [0.12, 0.34, 0.06], [0.2, 0, 0.5], "#FFB830"], ["cone4", [0.18, 0.75, 0.25], [0.12, 0.34, 0.06], [0.2, 0, -0.5], "#FFB830"],
      ["box", [0.52, -0.38, 0.79], [0.3, 0.24, 0.04], [0, 0, 0.1], "#FFFFFF"], ["sph", [-0.55, 0.28, 0.78], [0.12, 0.2, 0.05], [0, 0, 0.5], "#FF9A9A"]];
    return { body: b, glow: "#FF7A7A", halo: 3.0, idle: "twinkle" };
  },
  flower() {
    const b = [["sph", [0, 0, -0.14], [1.28, 1.28, 0.1], Z3, INK]], A = Math.PI * 2 / 7;
    for (let i = 0; i < 7; i++) { const a = i * A; b.push(["sph", [Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0], [0.52, 0.34, 0.15], [0, 0, a], i % 2 ? "#FF8FBF" : "#FFA6CD"]); }
    for (let i = 0; i < 7; i++) { const a = i * A + A / 2; b.push(["sph", [Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0.1], [0.36, 0.22, 0.1], [0, 0, a], "#FFD6E8"]); }
    b.push(["sph", [0, 0, 0.2], [0.34, 0.34, 0.2], Z3, "#FFD24A"]);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3; b.push(["sph", [Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.36], 0.065, Z3, "#C98A1A"]); }
    b.push(["cyl6", [0, -1.35, -0.06], [0.1, 0.8, 0.1], Z3, "#4C9A2A"], ["sph", [0.34, -1.2, -0.04], [0.34, 0.14, 0.05], [0, 0, 0.6], "#6DBE45"], ["sph", [-0.3, -1.45, -0.04], [0.3, 0.12, 0.05], [0, 0, -0.5], "#6DBE45"]);
    return { body: b, glow: "#FFB3D1", halo: 2.8, idle: "drift", cy: -0.2 };
  },
  strawberry() {
    const b = [rimOf("sph", [0, 0.05, 0], [0.95, 1.05, 0.95], 1.1), ["sph", [0, 0.05, 0], [0.95, 1.02, 0.95], Z3, "#E5334B"], ["cone", [0, -0.8, 0], [0.8, 0.95, 0.8], [0, 0, Math.PI], "#D12A42"],
      ["sph", [-0.38, 0.4, 0.74], [0.2, 0.32, 0.1], [0, 0, 0.4], "#FF9AA6"]];
    for (let i = 0; i < 16; i++) { const th = i * 2.399, y = 0.75 - (i % 8) * 0.28, rr = Math.sqrt(Math.max(0.05, 1 - (y / 1.05) * (y / 1.05))) * 0.95, x = Math.sin(th) * rr, z = Math.cos(th) * rr; if (z < 0.1) continue; b.push(["sphLo", [x, y + 0.05, z * 0.98], [0.07, 0.1, 0.05], [0, 0, 0], "#FFE27A"]); }
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.push(["sph", [Math.cos(a) * 0.46, 1.0, Math.sin(a) * 0.26], [0.4, 0.1, 0.2], [0, -a, Math.cos(a) * 0.25], i % 2 ? "#4C9A2A" : "#6DBE45"]); }
    b.push(["cyl6", [0.02, 1.3, 0], [0.09, 0.34, 0.09], [0, 0, 0.2], "#4C9A2A"]);
    return { body: b, glow: "#FF6B7A", halo: 2.9, idle: "glint", cy: -0.05 };
  },
  pumpkin() {
    const b = [rimOf("sph", [0, 0, 0], [1.05, 0.9, 0.7], 1.1)];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; b.push(["sph", [Math.cos(a) * 0.52, 0, Math.sin(a) * 0.46], [0.62, 0.88, 0.5], [0, a, 0], i % 2 ? "#E8701E" : "#F58A2A"]); }
    b.push(["cyl6", [0.05, 0.98, 0], [0.16, 0.36, 0.16], [0, 0, 0.3], "#4C7A2A"], ["sph", [0.32, 0.98, 0], [0.34, 0.1, 0.1], [0, 0, 0.5], "#3F6E22"]);
    b.push(["cone3", [-0.34, 0.16, 0.86], [0.2, 0.24, 0.06], [Math.PI / 2, 0, 0], "#FFE27A"], ["cone3", [0.34, 0.16, 0.86], [0.2, 0.24, 0.06], [Math.PI / 2, 0, 0], "#FFE27A"],
      ["box", [0, -0.3, 0.88], [0.78, 0.16, 0.05], Z3, "#FFD24A"], ["box", [-0.24, -0.2, 0.9], [0.12, 0.12, 0.05], Z3, "#8A3A0A"], ["box", [0.24, -0.2, 0.9], [0.12, 0.12, 0.05], Z3, "#8A3A0A"]);
    return { body: b, glow: "#FFB04A", halo: 3.1, idle: "ember", pulse: true };
  },
  crystal() {
    const b = [["cyl6", [0, 0, 0], [0.42, 0.95, 0.42], Z3, "#6FD3FF"], ["cone", [0, 1.4, 0], [0.42, 0.9, 0.42], Z3, "#9BE6FF"], ["cone", [0, -1.35, 0], [0.42, 0.8, 0.42], [0, 0, Math.PI], "#4FA8E8"],
      ["cyl6", [-0.66, -0.4, 0.05], [0.22, 0.5, 0.22], [0, 0, 0.5], "#58BFF2"], ["cone", [-0.9, 0.0, 0.05], [0.22, 0.6, 0.22], [0, 0, 0.5], "#9BE6FF"],
      ["cyl6", [0.62, -0.3, 0], [0.2, 0.42, 0.2], [0, 0, -0.45], "#58BFF2"], ["cone", [0.82, 0.08, 0], [0.2, 0.52, 0.2], [0, 0, -0.45], "#9BE6FF"],
      ["sph", [0, 0.05, 0.2], [0.18, 0.55, 0.16], Z3, "#FFFFFF"], ["box", [0.03, 0.4, 0.5], [0.07, 0.5, 0.04], [0, 0, 0.55], "#FFFFFF"], ["box", [-0.07, -0.1, 0.5], [0.07, 0.5, 0.04], [0, 0, 0.55], "#FFFFFF"]];
    return { body: b, glow: "#7FE7FF", halo: 3.6, idle: "arc", pulse: true, emissive: "#2A5A7A", spin: true };
  },
  shard() {
    const b = [["cone4", [0, 0.2, 0], [0.7, 1.5, 0.16], [0, 0, 0.12], "#DCE6FF"], ["cone4", [0, -0.78, 0], [0.7, 1.0, 0.16], [0, 0, Math.PI - 0.12], "#B7C7FF"],
      ["cone4", [0.7, -0.5, 0], [0.34, 0.9, 0.12], [0, 0, -0.7], "#9FB2F0"], ["cone4", [-0.72, 0.55, 0], [0.3, 0.75, 0.1], [0, 0, 0.8], "#FFFFFF"],
      ["box", [0.1, 0.35, 0.14], [0.08, 0.9, 0.04], [0, 0, 0.12], "#FFFFFF"], ["sph", [-0.22, 0.62, 0.22], [0.08, 0.3, 0.04], [0, 0, 0.2], "#FFFFFF"]];
    return { body: b, glow: "#C9D6FF", halo: 3.2, idle: "glint", emissive: "#3A4A7A", spin: true };
  },
  firefly() {
    const b = [rimOf("sph", [-0.4, 0, 0], [0.95, 0.6, 0.55], 1.12), ["sph", [-0.5, 0, 0], [0.82, 0.55, 0.5], Z3, "#D6FF6A"], ["sph", [-0.65, 0, 0.1], [0.5, 0.35, 0.4], Z3, "#F4FFB0"],
      ["sph", [0.2, 0, 0], [0.5, 0.4, 0.38], Z3, "#3A2A22"], ["sph", [0.8, 0, 0.02], [0.3, 0.32, 0.3], Z3, "#2A201C"], ["sph", [0.9, 0.14, 0.26], 0.1, Z3, "#FFFFFF"], ["sph", [0.92, -0.14, 0.26], 0.1, Z3, "#FFFFFF"],
      ["box", [1.1, 0.24, 0], [0.5, 0.04, 0.04], [0, 0, 0.5], "#2A201C"], ["box", [1.1, -0.24, 0], [0.5, 0.04, 0.04], [0, 0, -0.5], "#2A201C"]];
    const wings = [["sph", [0.0, 0.75, 0.32], [0.62, 0.7, 0.05], Z3, "#E8F2FF"], ["sph", [0.0, -0.75, 0.32], [0.62, 0.7, 0.05], Z3, "#E8F2FF"]];
    return { body: b, wings, glow: "#D6FF6A", halo: 3.8, idle: "twinkle", pulse: true, flap: 22, emissive: "#3A4A10" };
  }
};

/* ---------- B. costumes (head + back pieces) for the hat slot ---------- */
function part(geo, mtx, col) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(mtx); g.computeVertexNormals(); const n = g.getAttribute("position").count, c = new T.Color(col), cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; } g.setAttribute("color", new T.Float32BufferAttribute(cols, 3)); return g; }
function mergeG(parts) { let n = 0; for (const p of parts) n += p.getAttribute("position").count; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.getAttribute("position").array, o * 3); nor.set(p.getAttribute("normal").array, o * 3); col.set(p.getAttribute("color").array, o * 3); o += p.getAttribute("position").count; p.dispose(); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("normal", new T.BufferAttribute(nor, 3)); g.setAttribute("color", new T.BufferAttribute(col, 3)); g.computeBoundingSphere(); return g; }
const M = (x, y, z, rx, ry, rz, sx, sy, sz) => mat4([x, y, z], [sx, sy == null ? sx : sy, sz == null ? sx : sz], [rx || 0, ry || 0, rz || 0]);
const g_ = n => GE[n]();
const COSTUME = {
  jul: { head: m => { const k = m.headR / 7.4; return mergeG([part(g_("cone"), M(-1.3 * k, 4.8 * k, 0, 0, 0, 0.3, 5.8 * k, 9 * k, 5.8 * k), "#D8343A"), part(g_("cyl"), M(0, 1.1 * k, 0, 0, 0, 0, 6.3 * k, 1.9 * k, 6.3 * k), "#FFFFFF"),
      part(g_("sph"), M(-5.5 * k, 8.4 * k, 0, 0, 0, 0, 1.8 * k), "#FFFFFF"), part(g_("sph"), M(2.6 * k, 1.6 * k, 5.8 * k, 0, 0, 0, 0.9 * k), "#2F8F5B"), part(g_("sph"), M(3.5 * k, 1.5 * k, 5.9 * k, 0, 0, 0, 0.7 * k), "#E8434B"),
      part(g_("cone"), M(-3.4 * k, 4.2 * k, 0, 0, 0, 0.3, 5.2 * k, 0.9 * k, 5.2 * k), "#FFD84A")]); },
    back: m => { const k = m.bodyH / 8.6; return mergeG([part(g_("sph"), M(-2 * k, 2.2 * k, 0, 0, 0, 0, 5.2 * k, 5.4 * k, 4.6 * k), "#8A4B22"), part(g_("cyl"), M(-2 * k, 6.6 * k, 0, 0, 0, 0, 2.4 * k, 1.2 * k, 2.4 * k), "#C8202F"),
      part(g_("box"), M(-5 * k, 3.4 * k, 3.4 * k, 0, 0, 0.3, 2.6 * k, 2.6 * k, 2.6 * k), "#2F8F5B"), part(g_("box"), M(-5 * k, 3.4 * k, 3.4 * k, 0, 0, 0.3, 0.7 * k, 2.8 * k, 2.8 * k), "#FFD84A"), part(g_("box"), M(0.6 * k, 5 * k, 3.6 * k, 0, 0, -0.3, 2.2 * k, 2.2 * k, 2.2 * k), "#E8434B")]); } },
  var: { head: m => { const k = m.headR / 7.4, g = [part(g_("cyl"), M(0, 3.2 * k, 0, 0, 0, 0, 5.8 * k, 1.1 * k, 5.8 * k), "#3E9B44")];
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.push(part(g_("sph"), M(Math.cos(a) * 5.6 * k, 4.2 * k, Math.sin(a) * 5.6 * k, 0, 0, 0, 1.7 * k, 1.3 * k, 1.7 * k), i % 2 ? "#FF8FBF" : "#FFFFFF"), part(g_("sph"), M(Math.cos(a) * 5.9 * k, 4.5 * k, Math.sin(a) * 5.9 * k, 0, 0, 0, 0.7 * k), "#FFD24A")); } return mergeG(g); },
    back: m => { const k = m.bodyH / 8.6, g = []; for (const s of [1, -1]) { g.push(part(g_("sph"), M(-3 * k, 4.4 * k, s * 4.2 * k, 0, 0, s * 0.5, 4.6 * k, 3.2 * k, 0.7 * k), "#FF9EC4"), part(g_("sph"), M(-4 * k, 1.4 * k, s * 3.2 * k, 0, 0, -s * 0.4, 3.2 * k, 2.2 * k, 0.6 * k), "#FFD6E8")); } return mergeG(g); } },
  midsommar: { head: m => { const k = m.headR / 7.4, g = [part(g_("cyl"), M(0, 3 * k, 0, 0, 0, 0, 5.9 * k, 1.2 * k, 5.9 * k), "#4C9A2A")], cols = ["#FFD24A", "#FFFFFF", "#6FA8FF", "#E5334B"];
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; g.push(part(g_("sph"), M(Math.cos(a) * 5.8 * k, 3.9 * k, Math.sin(a) * 5.8 * k, 0, 0, 0, (i % 3 === 2 ? 1.3 : 1.0) * k), cols[i % 4])); } g.push(part(g_("cone3"), M(0, 6 * k, 0, 0, 0, 0, 0.1, 0.1, 0.1), "#4C9A2A")); return mergeG(g); },
    back: m => { const k = m.bodyH / 8.6; return mergeG([part(g_("cyl"), M(-2.4 * k, 2.4 * k, 0, 0, 0, 0, 4.2 * k, 3.2 * k, 4.2 * k), "#C9921A"), part(g_("cyl"), M(-2.4 * k, 4.2 * k, 0, 0, 0, 0, 4.5 * k, 0.8 * k, 4.5 * k), "#6A3A14"),
      part(g_("sph"), M(-3.4 * k, 5.2 * k, 1.2 * k, 0, 0, 0, 1.3 * k, 1.5 * k, 1.3 * k), "#E5334B"), part(g_("sph"), M(-1.4 * k, 5.2 * k, -1 * k, 0, 0, 0, 1.3 * k, 1.5 * k, 1.3 * k), "#E5334B"), part(g_("sph"), M(-2.4 * k, 5.6 * k, 1.8 * k, 0, 0, 0, 1.1 * k, 1.3 * k, 1.1 * k), "#D12A42")]); } },
  halloween: { head: m => { const k = m.headR / 7.4; return mergeG([part(g_("cyl"), M(0, 0.8 * k, 0, 0, 0, 0, 9 * k, 0.9 * k, 9 * k), "#2A1438"), part(g_("cone"), M(-0.6 * k, 6.2 * k, 0, 0, 0, 0.12, 5.4 * k, 10 * k, 5.4 * k), "#3A1E54"),
      part(g_("cone"), M(-3.2 * k, 11.6 * k, 0, 0, 0, 0.9, 2.6 * k, 4.4 * k, 2.6 * k), "#3A1E54"), part(g_("cyl"), M(-0.2 * k, 2.4 * k, 0, 0, 0, 0.04, 5.6 * k, 1.5 * k, 5.6 * k), "#FF8A2A"), part(g_("box"), M(0, 2.4 * k, 5.6 * k, 0, 0, 0, 2 * k, 1.6 * k, 0.5 * k), "#FFD24A")]); },
    back: m => { const k = m.bodyH / 8.6; return mergeG([part(g_("cone"), M(-4.8 * k, 3 * k, 0, 0, 0, Math.PI / 2 + 0.1, 8.5 * k, 8 * k, 8.5 * k), "#3A1E54"), part(g_("sph"), M(-1 * k, 5.6 * k, 0, 0, 0, 0, 2.6 * k, 1.4 * k, 5.2 * k), "#FF8A2A"), part(g_("box"), M(-3.2 * k, 4.2 * k, 3.4 * k, 0, 0, 0.3, 1.2 * k, 3.6 * k, 0.6 * k), "#2A1438")]); } },
  storm: { head: m => { const k = m.headR / 7.4, g = [part(g_("cyl"), M(0, 2.2 * k, 0, 0, 0, 0, 5.2 * k, 2.4 * k, 5.2 * k), "#1E2A5A")]; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.push(part(g_("cone3"), M(Math.cos(a) * 4.5 * k, 6.2 * k + (i % 2) * 1.6 * k, Math.sin(a) * 4.5 * k, 0, a, 0, 1.5 * k, 4.4 * k, 1.5 * k), i % 2 ? "#FFFFFF" : "#7FE7FF")); }
      g.push(part(g_("sph"), M(0, 3.1 * k, 5.2 * k, 0, 0, 0, 1.2 * k), "#FFE27A")); return mergeG(g); },
    back: m => { const k = m.bodyH / 8.6; return mergeG([part(g_("sph"), M(-3 * k, 4.6 * k, 0, 0, 0, 0, 4.2 * k, 2.6 * k, 4 * k), "#5A6A9A"), part(g_("sph"), M(-0.8 * k, 5.4 * k, 1.4 * k, 0, 0, 0, 2.6 * k, 2.2 * k, 2.4 * k), "#7A8ABA"), part(g_("sph"), M(-5 * k, 5 * k, -1.2 * k, 0, 0, 0, 2.4 * k, 2 * k, 2.2 * k), "#6A7AAA"),
      part(g_("cone3"), M(-3 * k, 1.6 * k, 0.6 * k, 0, 0, Math.PI, 1.6 * k, 4 * k, 1.2 * k), "#FFE27A")]); } },
  mirror: { head: m => { const k = m.headR / 7.4, g = [part(g_("cyl"), M(0, 2.4 * k, 0, 0, 0, 0, 5.3 * k, 1.1 * k, 5.3 * k), "#9FB2F0")]; for (let i = 0; i < 7; i++) { const a = -1.2 + i * 0.4, h = (i === 3 ? 6.2 : i % 2 ? 3.4 : 4.4) * k; g.push(part(g_("cone4"), M(Math.cos(a - 1.57) * 0.1 * k, 3 * k + h / 2, Math.sin(a) * 4.4 * k, 0, 0, 0, 1.4 * k, h, 0.5 * k), i % 2 ? "#DCE6FF" : "#FFFFFF")); } return mergeG(g); },
    back: m => { const k = m.bodyH / 8.6; return mergeG([part(g_("cone4"), M(-3.4 * k, 4.4 * k, 3 * k, 0, 0, 0.6, 1.8 * k, 7 * k, 0.5 * k), "#DCE6FF"), part(g_("cone4"), M(-3.4 * k, 4.4 * k, -3 * k, 0, 0, 0.6, 1.8 * k, 7 * k, 0.5 * k), "#B7C7FF"), part(g_("cone4"), M(-4.6 * k, 2.4 * k, 0, 0, 0, 1.0, 1.5 * k, 5 * k, 0.5 * k), "#FFFFFF")]); } },
  dark: { head: m => { const k = m.headR / 7.4; return mergeG([part(new T.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0, -0.6 * k, 0, 0, 0, 0, 6.7 * k, 5.6 * k, 6.7 * k), "#1A1B3A"), part(g_("cyl"), M(3 * k, 0.4 * k, 0, 0, 0, 0, 6.4 * k, 1.2 * k, 6.4 * k), "#2A2C5A"),
      part(g_("cyl6"), M(-1.4 * k, 5.6 * k, 0, 0, 0, 0.3, 0.25 * k, 3 * k, 0.25 * k), "#2A201C"), part(g_("sph"), M(-2.4 * k, 8 * k, 0, 0, 0, 0, 1.8 * k), "#D6FF6A"), part(g_("sph"), M(-2.4 * k, 8 * k, 0, 0, 0, 0, 2.5 * k), "#C8FF6A")]); },
    back: m => { const k = m.bodyH / 8.6; return mergeG([part(g_("cyl"), M(-2.6 * k, 3 * k, 0, 0, 0, 0, 2.7 * k, 5 * k, 2.7 * k), "#CFE8FF"), part(g_("cyl"), M(-2.6 * k, 5.8 * k, 0, 0, 0, 0, 2.9 * k, 0.9 * k, 2.9 * k), "#2A201C"), part(g_("sph"), M(-2.6 * k, 3 * k, 0, 0, 0, 0, 1.5 * k), "#D6FF6A"), part(g_("sph"), M(-2.6 * k, 4 * k, 0.8 * k, 0, 0, 0, 0.7 * k), "#FFFFFF")]); } }
};
function registerCostumes() {
  if (!ST || !ST.ITEMS || RC.costumes.length) return;
  for (const ev of Object.keys(COSTUME)) {
    const d = COSTUME[ev], hid = "hat_ev_" + ev, bid = "back_ev_" + ev;
    if (!ST.ITEMS[hid]) ST.ITEMS[hid] = { slot: "head", name: ev, also: [bid], build: d.head };
    if (!ST.ITEMS[bid]) ST.ITEMS[bid] = { slot: "back", name: ev + "-back", build: d.back };
    RC.costumes.push(hid);
  }
}
registerCostumes();

/* ---------- install: per-frame hook ---------- */
window.R3D_COLLECT.install = function install(API) {
  const R = API._R, H = API._H, L = API._lib, glowT = L.glowTex();
  const low = () => R.quality === "low";
  const K = {}; // kind -> { def, body, wings, n }
  const MAXN = 6;
  function kindMeshes(kind) {
    if (K[kind]) return K[kind];
    const def = MODELS[kind](), lo = low();
    const bm = new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color(def.emissive || "#2B2B2B") });
    const body = new T.InstancedMesh(merge(lo && def.wings ? def.body.concat(def.wings) : def.body), bm, MAXN); body.setColorAt(0, COL.set("#FFFFFF")); body.frustumCulled = false; body.count = 0; body.visible = false; body.position.z = 6; R.fg.add(body);
    let wings = null; if (!lo && def.wings) { wings = new T.InstancedMesh(merge(def.wings), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#303A40"), transparent: true, opacity: 0.9, side: T.DoubleSide }), MAXN); wings.setColorAt(0, COL.set("#FFFFFF")); wings.frustumCulled = false; wings.count = 0; wings.visible = false; wings.position.z = 6; R.fg.add(wings); }
    return (K[kind] = { def, body, wings, n: 0 });
  }
  let halo = null;
  function haloMesh() {
    if (halo) return halo;
    halo = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), MAXN + 2);
    halo.setColorAt(0, COL.set("#FFFFFF")); halo.frustumCulled = false; halo.count = 0; halo.visible = false; halo.position.z = 4; R.fg.add(halo); return halo;
  }
  /* ---- sprite pools (one per shape, lazily) ---- */
  const SHAPES = { snow: { add: false }, petal: { add: false }, glitter: { add: true }, spark: { add: true }, ember: { add: true }, shard: { add: false }, glow: { add: true }, dot: { add: true } };
  function shapeTex(shape) {
    if (shape === "dot") return glowT;
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); x.translate(32, 32); x.fillStyle = x.strokeStyle = "#FFFFFF"; x.lineCap = "round"; x.lineJoin = "round";
    if (shape === "snow") { x.lineWidth = 3.4; for (let i = 0; i < 6; i++) { x.save(); x.rotate(i * Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -26); x.moveTo(0, -15); x.lineTo(-7, -22); x.moveTo(0, -15); x.lineTo(7, -22); x.stroke(); x.restore(); } x.beginPath(); x.arc(0, 0, 4, 0, 6.3); x.fill(); }
    else if (shape === "petal") { x.beginPath(); x.moveTo(0, 26); x.bezierCurveTo(-22, 8, -16, -22, 0, -26); x.bezierCurveTo(16, -22, 22, 8, 0, 26); x.fill(); x.globalAlpha = 0.45; x.strokeStyle = "#999"; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 22); x.lineTo(0, -18); x.stroke(); }
    else if (shape === "glitter") { const g = x.createRadialGradient(0, 0, 0, 0, 0, 26); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 26, 0, 6.3); x.fill();
      x.fillStyle = "#FFFFFF"; x.beginPath(); x.moveTo(0, -30); x.lineTo(4, -4); x.lineTo(30, 0); x.lineTo(4, 4); x.lineTo(0, 30); x.lineTo(-4, 4); x.lineTo(-30, 0); x.lineTo(-4, -4); x.closePath(); x.fill(); }
    else if (shape === "spark") { x.lineWidth = 6; x.beginPath(); x.moveTo(-6, -28); x.lineTo(7, -4); x.lineTo(-7, 2); x.lineTo(6, 28); x.stroke(); x.lineWidth = 2.4; x.globalAlpha = 0.6; x.beginPath(); x.moveTo(-6, -28); x.lineTo(7, -4); x.lineTo(-7, 2); x.lineTo(6, 28); x.stroke(); }
    else if (shape === "ember") { const g = x.createRadialGradient(0, 0, 0, 0, 0, 22); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.8)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 22, 0, 6.3); x.fill(); }
    else if (shape === "shard") { x.beginPath(); x.moveTo(0, -28); x.lineTo(14, -2); x.lineTo(0, 28); x.lineTo(-14, 2); x.closePath(); x.fill(); x.globalAlpha = 0.5; x.fillStyle = "#8A9AC0"; x.beginPath(); x.moveTo(0, -28); x.lineTo(14, -2); x.lineTo(0, 4); x.closePath(); x.fill(); }
    else { const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(255,255,255,.6)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 30, 0, 6.3); x.fill(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  const POOL = {};
  function pool(shape) {
    shape = SHAPES[shape] ? shape : "dot"; if (POOL[shape]) return POOL[shape];
    const sh = SHAPES[shape], m = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: shapeTex(shape), transparent: true, depthWrite: false, blending: sh.add ? T.AdditiveBlending : T.NormalBlending }), 56);
    m.setColorAt(0, COL.set("#FFFFFF")); m.frustumCulled = false; m.count = 0; m.visible = false; m.position.z = 37; R.fg.add(m); return (POOL[shape] = { shape, mesh: m, list: [] });
  }
  function add(shape, p) { const P = pool(shape); if (P.list.length >= 56) P.list.shift(); p.age = 0; P.list.push(p); }
  function stepPools(dt, rm, speed) {
    let n = 0, draws = 0, names = [];
    for (const k in POOL) {
      const P = POOL[k], m = P.mesh; let i = 0;
      for (let j = P.list.length - 1; j >= 0; j--) { const p = P.list[j]; p.age += dt; if (p.age >= p.life) P.list.splice(j, 1); }
      for (const p of P.list) {
        const u = p.age / p.life, a = u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85;
        const sway = p.sway ? Math.sin(p.age * p.swf + p.ph) * p.sway : 0;
        const x = p.x + (p.vx - (p.world ? speed : 0)) * p.age + sway, y = p.y + p.vy * p.age + (p.g ? 0.5 * p.g * p.age * p.age : 0);
        const sz = p.size * (p.tw ? 0.7 + 0.5 * Math.abs(Math.sin(p.age * p.tw + p.ph)) : 1) * (p.grow ? 1 + p.grow * u : 1);
        PROXY.position.set(x, -y, 0); PROXY.rotation.set(0, 0, p.rot + (p.spin || 0) * p.age); PROXY.scale.set(sz, sz, 1); PROXY.updateMatrix(); m.setMatrixAt(i, PROXY.matrix);
        m.setColorAt(i, COL.set(p.col).multiplyScalar(Math.max(0, a) * (p.gain || 1))); i++;
      }
      m.count = i; m.visible = i > 0; if (i) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; draws++; names.push(k); } n += i;
    }
    RC.stats.fx = n; RC.stats.pools = names; return draws;
  }
  /* shape behaviours: wing trail + pickup burst */
  const BEH = {
    snow:    { life: 1.15, size: [5, 8],  vx: [-26, -6],  vy: [14, 34],  g: 8,  sway: 5, swf: 4, spin: [-2, 2], world: true },
    petal:   { life: 1.0,  size: [6, 9],  vx: [-30, -8],  vy: [8, 26],   g: 6,  sway: 7, swf: 5, spin: [-3, 3], world: true },
    glitter: { life: 0.7,  size: [5, 8],  vx: [-30, -8],  vy: [-10, 14], g: 0,  tw: 14, spin: [0, 0], world: true },
    spark:   { life: 0.32, size: [8, 12], vx: [-60, -20], vy: [-20, 20], g: 0,  tw: 30, spin: [-8, 8], world: true },
    ember:   { life: 0.85, size: [5, 8],  vx: [-24, -6],  vy: [-34, -10], g: 0,  sway: 3, swf: 6, spin: [0, 0], world: true },
    shard:   { life: 0.7,  size: [6, 9],  vx: [-34, -10], vy: [-6, 26],  g: 14, spin: [-9, 9], world: true },
    glow:    { life: 1.0,  size: [8, 12], vx: [-20, -4],  vy: [-16, 10], g: 0,  tw: 6, spin: [0, 0], world: true }
  };
  const rnd = (a, b) => a + Math.random() * (b - a);
  function emit(shape, x, y, col, k) { const b = BEH[shape] || BEH.glow; add(shape, { x, y, vx: rnd(b.vx[0], b.vx[1]), vy: rnd(b.vy[0], b.vy[1]), g: b.g, life: b.life * rnd(0.8, 1.2), size: rnd(b.size[0], b.size[1]) * (k || 1), col, ph: rnd(0, 6.28), rot: rnd(0, 6.28), spin: rnd(b.spin[0], b.spin[1]), sway: b.sway, swf: b.swf, tw: b.tw, world: b.world, gain: 1 }); }
  function burst(shape, x, y, cols, n, power) {
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + Math.random() * 0.4, sp = (power || 1) * rnd(55, 120); add(shape, { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: shape === "snow" || shape === "petal" ? 60 : 0, life: rnd(0.45, 0.8), size: rnd(6, 10), col: cols[i % cols.length], ph: rnd(0, 6.28), rot: rnd(0, 6.28), spin: rnd(-6, 6), tw: shape === "glitter" || shape === "spark" ? 16 : 0, grow: -0.4, gain: 1.1 }); }
    add("dot", { x, y, vx: 0, vy: 0, life: 0.25, size: 14, col: cols[0], ph: 0, rot: 0, spin: 0, grow: 1.6, gain: 0.8 });
  }
  /* public: kryp eat burst (only when an event effect is equipped) */
  RC.eatBurst = function (x, y) {
    try { const st = window.DW_COLLECT && DW_COLLECT.style && DW_COLLECT.style(); if (!st || !st.effect || RC.rm) return; const rgb = s => "rgb(" + s + ")"; burst(st.effect.shape, x, y, [rgb(st.effect.puff), rgb(st.effect.feather), "#FFFFFF"], low() ? 5 : 8, 0.8); } catch (e) { RC.err = String(e && e.stack || e).slice(0, 300); }
  };

  const bobY = (c, t, rm) => rm ? 0 : Math.sin(t * 2.2 + c.ph) * 1.8;
  let prev = 0, trailAcc = 0, idleAcc = 0, tt = 0;
  const prevAfter = H.after;
  H.after = function (S, o) {
    if (prevAfter) prevAfter.call(this, S, o);
    try {
      const now = performance.now() / 1000, dt = Math.max(0.001, Math.min(0.05, now - (prev || now))); prev = now; tt += dt;
      const rm = !!o.rm, lo = low(); RC.rm = rm;
      const DC = window.DW_COLLECT, vis = DC && DC.visuals ? DC.visuals() : [], playing = S.state === "playing" || S.state === "ready" || S.state === "clear";
      for (const k in K) K[k].n = 0;
      let hi = 0; const hm = vis.length || halo ? haloMesh() : null;
      const items = playing ? vis.slice(0, MAXN) : [];
      for (const c of items) {
        const km = kindMeshes(c.kind), def = km.def, u = (c.r || 13) * (c.kind === "firefly" ? 0.95 : 1), n = km.n++, y = -(c.y) + bobY(c, tt, rm) - (def.cy || 0) * u * 0.0;
        const sway = rm ? 0 : (def.spin ? tt * 1.1 + c.ph : Math.sin(tt * 1.3 + c.ph) * 0.55), rz = rm ? 0 : Math.sin(tt * 1.7 + c.ph) * 0.12;
        PROXY.position.set(c.x, y, 0); PROXY.rotation.set(0, sway, rz); PROXY.scale.set(u, u, u); PROXY.updateMatrix(); km.body.setMatrixAt(n, PROXY.matrix);
        const tint = 0.88 + 0.12 * Math.sin(c.ph * 3); km.body.setColorAt(n, COL.set("#FFFFFF").multiplyScalar(tint));
        if (km.wings) { const fl = rm ? 0.7 : 0.3 + 0.7 * Math.abs(Math.cos(tt * def.flap + c.ph)); PROXY.scale.set(u, u * fl, u); PROXY.updateMatrix(); km.wings.setMatrixAt(n, PROXY.matrix); km.wings.setColorAt(n, COL.set("#FFFFFF")); }
        const pulse = def.pulse && !rm ? 0.8 + 0.25 * Math.sin(tt * 4.2 + c.ph) : 1, gs = u * def.halo * pulse;
        PROXY.position.set(c.x, y, -0.5); PROXY.rotation.set(0, 0, 0); PROXY.scale.set(gs, gs, 1); PROXY.updateMatrix(); hm.setMatrixAt(hi, PROXY.matrix); hm.setColorAt(hi, COL.set(def.glow).multiplyScalar(0.62)); hi++;
        // idle effect (not under reduced motion / low tier)
        if (!rm && !lo && Math.random() < dt * 3.2) {
          const col = def.glow, id = def.idle;
          if (id === "twinkle" || id === "glint") add("glitter", { x: c.x + rnd(-u, u), y: c.y + rnd(-u, u * 0.8), vx: 0, vy: 0, life: 0.55, size: rnd(6, 10), col: id === "glint" ? "#FFFFFF" : col, ph: rnd(0, 6), rot: 0, spin: 0, tw: 16, gain: 1 });
          else if (id === "drift") add("petal", { x: c.x + rnd(-u * 0.5, u * 0.5), y: c.y, vx: -8, vy: 14, g: 4, life: 0.9, size: 5, col: "#FFB3D1", ph: rnd(0, 6), rot: rnd(0, 6), spin: rnd(-3, 3), sway: 5, swf: 5, gain: 1 });
          else if (id === "ember") add("ember", { x: c.x + rnd(-u * 0.5, u * 0.5), y: c.y - u * 0.7, vx: 0, vy: -26, life: 0.7, size: 6, col: "#FFB04A", ph: 0, rot: 0, spin: 0, sway: 3, swf: 6, gain: 1 });
          else if (id === "arc") add("spark", { x: c.x + rnd(-u, u), y: c.y + rnd(-u, u), vx: 0, vy: 0, life: 0.2, size: rnd(9, 14), col: "#BFF2FF", ph: 0, rot: rnd(0, 6), spin: 0, gain: 1 });
        }
      }
      for (const k in K) {
        const E = K[k], on = E.n > 0; E.body.count = on ? E.n : 0; E.body.visible = on;
        if (on) { E.body.instanceMatrix.needsUpdate = true; if (E.body.instanceColor) E.body.instanceColor.needsUpdate = true; }
        if (E.wings) { E.wings.count = on ? E.n : 0; E.wings.visible = on; if (on) { E.wings.instanceMatrix.needsUpdate = true; if (E.wings.instanceColor) E.wings.instanceColor.needsUpdate = true; } }
      }
      if (hm) { hm.count = hi; hm.visible = hi > 0; if (hi) { hm.instanceMatrix.needsUpdate = true; if (hm.instanceColor) hm.instanceColor.needsUpdate = true; } }
      // events from the game part (pickup bursts)
      const evs = DC && DC.takeFx ? DC.takeFx() : [];
      for (const e of evs) {
        const st = DC.style && DC.style(), ev = DC.LOOK && DC.LOOK[e.event] || null, shape = st && st.effect ? st.effect.shape : (ev ? ev.fx[2] : "glitter"), kd = DC.KINDS[e.kind] || null;
        const cols = st && st.effect ? ["rgb(" + st.effect.puff + ")", "rgb(" + st.effect.feather + ")", "#FFFFFF"] : (kd ? kd.cols.concat(["#FFFFFF"]) : ["#FFFFFF"]);
        if (rm) add("dot", { x: e.x, y: e.y, vx: 0, vy: 0, life: 0.3, size: 22, col: cols[0], ph: 0, rot: 0, spin: 0, gain: 0.8 });
        else burst(shape, e.x, e.y, cols, lo ? 7 : 12, e.rare ? 1.3 : 1);
      }
      // wing trail from the equipped event trail
      const st = DC && DC.style ? DC.style() : null;
      if (st && st.trail && !rm && S.state === "playing" && o.bird) {
        trailAcc += dt * (lo ? 14 : 28);
        while (trailAcc >= 1) { trailAcc -= 1; const cols = [st.trail.col, st.trail.dots]; emit(st.trail.shape, o.bird.x - 12 + rnd(-3, 3), o.bird.y + rnd(-6, 6), cols[Math.random() < 0.5 ? 0 : 1] || "#FFFFFF", 1); }
      }
      const spd = Math.max(0, Number(S.curSpeed || S.speed) || 0) * 0.55;
      stepPools(rm ? 0.016 : dt, rm, spd);
      let d = 0; const kinds = []; for (const k in K) if (K[k].n > 0) { d += K[k].wings ? 2 : 1; kinds.push(k); }
      RC.stats.draws = d + (hi ? 1 : 0) + RC.stats.pools.length; RC.stats.items = items.length; RC.stats.kinds = kinds;
    } catch (e) { RC.err = String(e && e.stack || e).slice(0, 400); }
  };
  RC.installed = true;
};
RC.info = () => ({ installed: RC.installed, err: RC.err, draws: RC.stats.draws, items: RC.stats.items, fx: RC.stats.fx, kinds: RC.stats.kinds.slice(), pools: RC.stats.pools.slice(), costumes: RC.costumes.slice() });
RC.MODELS = MODELS;
})();
