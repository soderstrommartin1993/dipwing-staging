/* ============================================================
   DIPWING — src/r3d-kryp.js (Martin t322u: fler Kryp + husdjur) — 3D presentation add-on, test/--3d builds only.
   TEST FLAG: loaded ONLY when the URL has ?pets=1, ?kryp3d=1, ?krypset=<world|all> or ?pet=<id> (see 72-render3d.js). Without a flag the
   file is never fetched and the game is unchanged. VISUAL ONLY: never writes S, the sim, the game RNG, storage, input, timing,
   collision or hitboxes. The existing Kryp spawn logic (creeps.js), counts, positions, pickup radius and the collection counter are
   untouched; this file only changes how the same <=30 dots are DRAWN (a creature per dot instead of a bright sphere).
   A. Kryp species per world (design: KRYP_PETS.md): meadow = nyckelpiga / fjäril / humla, tropic = färgglad skalbagge,
      sunset (skymning) = eldfluga, winter = iskristallmal, magic = irrbloss; ~4 % of dots show the rare gyllene kryp (a gold
      beetle with a twinkling star) — the pick is a pure function of the dot's own spawn phase (no new RNG draw).
   Kryp are EATEN and collected, never pets (Martin t363u). When Tornis eats one he gets a tiny gulp squash, a small particle pop and a
   soft "nom" blip (presentation only: no gameplay effect, creeps.js untouched, R4).
   B. Pets (cosmetic companions, none of them insects): ugglunge (owlet that blinks), seglarunge (baby swift chick = mini Tornis
      without the scarf, eager flaps), molntuss (soft cloud puff that bobs; light rain sparkle on the finish). They follow Tornis from
      BEHIND/ABOVE (never ahead, never in the gap lane), have NO hitbox and NO sim access, fade to 0 before any obstacle column reaches
      them, and hide during boss/dying/gameover. Reactions: small hop on a cleared gate, happy spin on level clear, duck + fade on a crash.
   Budget: one merged vertex-colour geometry per species (+ a wing mesh that flaps via instance scale). High tier: <= 2 draws per
   species in use (<= 4 species -> <= 8) + 1 halo + 1 gold star; pet <= 3 draws (+1 shared particle draw only while a pop/rain is alive).
   Low tier: wings merged static (1 draw per species), pet 2 draws, no star, no particles. Reduced motion: no flapping, no bob, no halo pulse, no hop/spin; Kryp and pet are posed still.
   ============================================================ */
(function () {
"use strict";
const EATINFO = { count: () => 0, snd: () => 0, t: () => -1 };
const KP = { installed: false, err: null, opts: null, stats: { draws: 0, kinds: [], dots: 0 }, pet: null, demo: null };
window.R3D_KRYP = { install, info: () => ({ installed: KP.installed, err: KP.err, opts: KP.opts, draws: KP.stats.draws, kinds: KP.stats.kinds.slice(), dots: KP.stats.dots, pet: KP.pet && KP.pet.info ? KP.pet.info() : null, eat: { count: EATINFO.count(), snd: EATINFO.snd(), t: EATINFO.t(), fx: KP.stats.fx || 0 } }), petBounds: () => KP.pet && KP.pet.bounds ? KP.pet.bounds() : null, setDemo: v => { KP.demo = v || null; },
    reloadEquip() {}, preview() {}, previewSound() {} };

function readOpts() {
  const q = new URLSearchParams(location.search), o = { kryp3d: q.get("kryp3d") === "1", set: null, pet: null, pal: 0 };
  const WORLDS = ["meadow", "tropic", "sunset", "winter", "magic"];
  const ks = q.get("krypset"); if (ks && (WORLDS.includes(ks) || ks === "all")) { o.set = ks; o.kryp3d = true; }
  const PETIDS = ["seglarunge", "ugglunge", "molntuss"];
  if (q.get("pets") === "1") { // ?pets=1: equipped pet from pfb_pet_equipped_v1 (READ ONLY; writer is the Ateljé picker / PetEquip.write). Missing key defaults to Seglarunge (old insect ids migrate to it); {v:1,id:null} means no pet.
    const rec = (window.PetEquip && PetEquip.read()) || { id: "seglarunge" };
    o.pet = rec.id; o.kryp3d = true;
  }
  const pet = q.get("pet"); if (pet && PETIDS.includes(pet)) o.pet = pet;
  const pp = parseInt(q.get("petpal"), 10); if (pp >= 0 && pp <= 2) o.pal = pp;
  if (q.get("kryp3d") === "0") o.kryp3d = false;
  return o;
}

function install(API) {
  const R = API._R, H = API._H, L = API._lib, T = L.T, glowT = L.glowTex();
  const O = KP.opts = readOpts();
  const INK = "#1A1433";
  const M = new T.Matrix4(), E = new T.Euler(), Q = new T.Quaternion(), V3 = new T.Vector3(), S3 = new T.Vector3(), COL = new T.Color(), PROXY = new T.Object3D();
  const GE = { sph: () => new T.SphereGeometry(1, 8, 6), box: () => new T.BoxGeometry(1, 1, 1), cone: () => new T.ConeGeometry(1, 1, 6) };
  function mat(p, s, r, c) { E.set(r[0], r[1], r[2]); Q.setFromEuler(E); return new T.Matrix4().compose(V3.set(p[0], p[1], p[2]), Q, S3.set(s[0], s[1], s[2])); }
  /* part = [geo, pos, scale, rot, colour]; merged into one non-indexed vertex-colour geometry (no draw call per part) */
  function merge(parts) {
    const P = [], N = [], C = [];
    for (const [g, p, s, r, col] of parts) {
      const geo = GE[g](), ng = geo.index ? geo.toNonIndexed() : geo; ng.applyMatrix4(mat(p, s, r || [0, 0, 0])); ng.computeVertexNormals();
      const pa = ng.getAttribute("position"), na = ng.getAttribute("normal"); COL.set(col);
      for (let i = 0; i < pa.count; i++) { P.push(pa.getX(i), pa.getY(i), pa.getZ(i)); N.push(na.getX(i), na.getY(i), na.getZ(i)); C.push(COL.r, COL.g, COL.b); }
      if (ng !== geo) ng.dispose(); geo.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute("position", new T.Float32BufferAttribute(P, 3)); out.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); out.setAttribute("color", new T.Float32BufferAttribute(C, 3));
    return out;
  }
  const rim = (g, p, s, k) => [g, [p[0], p[1], p[2] - 0.12], [s[0] * k, s[1] * k, s[2] * 0.9], [0, 0, 0], INK]; // ink outline (reads on every world)
  const Z3 = [0, 0, 0];

  /* ---------- species / pet models in a unit frame: +x = heading, y = span, +z = towards the camera (top view) ---------- */
  function eyes(parts, x, y, s) { for (const k of [-1, 1]) { parts.push(["sph", [x, k * y, 0.34 * s], [0.2 * s, 0.2 * s, 0.17 * s], Z3, "#FFFFFF"], ["sph", [x + 0.06 * s, k * y, 0.44 * s], [0.1 * s, 0.1 * s, 0.08 * s], Z3, INK]); } }
  const MODELS = {
    ladybug(c, cute) {
      c = c || {}; const shell = c.shell || "#E23B2E", spot = c.spot || "#1C1A22", body = [], wings = [];
      body.push(rim("sph", Z3, [1, 0.82, 0.55], 1.16), ["sph", Z3, [1, 0.82, 0.55], Z3, shell], rim("sph", [0.92, 0, 0], [0.42, 0.4, 0.35], 1.2), ["sph", [0.92, 0, 0.02], [0.42, 0.4, 0.35], Z3, "#1C1A22"],
        ["box", [-0.05, 0, 0.545], [1.7, 0.05, 0.04], Z3, spot]);
      for (const [x, y] of [[0.35, 0.38], [-0.15, 0.45], [-0.55, 0.22]]) for (const k of [-1, 1]) body.push(["sph", [x, k * y, 0.44], [0.17, 0.17, 0.08], Z3, spot]);
      if (cute) eyes(body, 1.02, 0.17, 1); else for (const k of [-1, 1]) body.push(["sph", [1.12, k * 0.17, 0.22], [0.1, 0.1, 0.08], Z3, "#FFFFFF"]);
      for (const k of [-1, 1]) body.push(["box", [1.25, k * 0.28, 0.05], [0.4, 0.04, 0.04], [0, 0, k * 0.5], "#1C1A22"]);
      wings.push(["sph", [-0.35, 0.72, 0.16], [0.6, 0.42, 0.04], Z3, "#E9F6FF"], ["sph", [-0.35, -0.72, 0.16], [0.6, 0.42, 0.04], Z3, "#E9F6FF"]);
      return { body, wings: cute ? wings : [], flap: 14, halo: ["#FFC4B8", 3.2, 0.45] };
    },
    butterfly(c, cute) {
      c = c || {}; const up = c.up || "#FF9A2E", lo = c.lo || "#FFC24A", dot = c.dot || "#FFFFFF", body = [], wings = [];
      body.push(["sph", Z3, [0.7, 0.13, 0.13], Z3, "#3A2418"], ["sph", [0.78, 0, 0.02], [0.2, 0.2, 0.2], Z3, "#3A2418"]);
      for (const k of [-1, 1]) body.push(["box", [1.0, k * 0.17, 0.02], [0.4, 0.03, 0.03], [0, 0, k * 0.55], "#3A2418"]);
      if (cute) eyes(body, 0.84, 0.1, 0.8);
      for (const k of [-1, 1]) {
        wings.push(rim("sph", [0.15, k * 0.78, 0], [0.62, 0.82, 0.07], 1.14), ["sph", [0.15, k * 0.78, 0], [0.62, 0.82, 0.07], [0, 0, 0], up],
          rim("sph", [-0.45, k * 0.5, -0.02], [0.45, 0.5, 0.06], 1.16), ["sph", [-0.45, k * 0.5, -0.02], [0.45, 0.5, 0.06], Z3, lo],
          ["sph", [0.3, k * 1.0, 0.07], [0.11, 0.11, 0.05], Z3, dot], ["sph", [-0.05, k * 0.6, 0.07], [0.09, 0.09, 0.05], Z3, dot]);
      }
      return { body, wings, flap: 9, halo: ["#FFD9A0", 3.4, 0.4] };
    },
    bee(c, cute) {
      const body = [], wings = [];
      body.push(rim("sph", [-0.4, 0, 0], [0.95, 0.6, 0.55], 1.14), ["sph", [-0.85, 0, 0], [0.42, 0.45, 0.45], Z3, "#1D1A1A"], ["sph", [-0.4, 0, 0], [0.42, 0.58, 0.56], Z3, "#FFD21F"], ["sph", [0.0, 0, 0.0], [0.14, 0.6, 0.58], Z3, "#1D1A1A"],
        ["sph", [0.32, 0, 0], [0.42, 0.52, 0.5], Z3, "#FFC21A"], ["sph", [0.78, 0, 0.02], [0.32, 0.34, 0.32], Z3, "#1D1A1A"], ["cone", [-1.3, 0, 0], [0.12, 0.3, 0.12], [0, 0, Math.PI / 2], "#1D1A1A"]);
      for (const k of [-1, 1]) { body.push(["sph", [1.0, k * 0.14, 0.2], [0.09, 0.09, 0.07], Z3, "#FFFFFF"]); wings.push(["sph", [0.15, k * 0.72, 0.34], [0.55, 0.62, 0.05], Z3, "#E4F4FF"]); }
      return { body, wings, flap: 24, halo: ["#FFF0A0", 3.2, 0.4] };
    },
    beetle(c) { // body is near-white → the per-instance colour tints it (teal / magenta / orange / blue / gold)
      const body = [], hornC = "#26202E";
      body.push(rim("sph", Z3, [0.95, 0.78, 0.5], 1.15), ["sph", Z3, [0.95, 0.78, 0.5], Z3, "#FFFFFF"], ["box", [-0.05, 0, 0.5], [1.5, 0.05, 0.04], Z3, "#26202E"],
        ["sph", [0.7, 0, 0.05], [0.38, 0.45, 0.38], Z3, "#3A3040"], ["sph", [1.0, 0, 0.03], [0.26, 0.26, 0.24], Z3, hornC], ["cone", [1.3, 0, 0.05], [0.12, 0.42, 0.12], [0, 0, -Math.PI / 2], hornC],
        ["sph", [0.15, 0.3, 0.43], [0.22, 0.1, 0.05], [0, 0, 0.4], "#FFFFFF"]);
      for (const x of [-0.35, 0.1, 0.55]) for (const k of [-1, 1]) body.push(["box", [x, k * 0.85, -0.02], [0.1, 0.4, 0.05], [0, 0, k * 0.35], hornC]);
      return { body, wings: [], flap: 0, halo: ["#E6FFF4", 3.4, 0.5] };
    },
    firefly(c, cute) {
      c = c || {}; const glow = c.glow || "#E4FF6A", body = [], wings = [];
      body.push(rim("sph", [-0.35, 0, 0], [1.1, 0.4, 0.38], 1.16), ["sph", [-0.55, 0, 0], [0.7, 0.4, 0.38], Z3, glow], ["sph", [0.2, 0, 0], [0.5, 0.36, 0.34], Z3, "#3A2A22"], ["sph", [0.45, 0, 0.04], [0.3, 0.4, 0.3], Z3, "#E8603A"],
        ["sph", [0.82, 0, 0.02], [0.22, 0.24, 0.22], Z3, "#2A201C"], ["sph", [-0.05, 0.27, 0.3], [0.7, 0.2, 0.1], Z3, "#4A3A30"], ["sph", [-0.05, -0.27, 0.3], [0.7, 0.2, 0.1], Z3, "#4A3A30"]);
      if (cute) eyes(body, 0.9, 0.12, 0.8);
      for (const k of [-1, 1]) { body.push(["box", [1.05, k * 0.15, 0.02], [0.4, 0.03, 0.03], [0, 0, k * 0.5], "#2A201C"]); wings.push(["sph", [0.0, k * 0.72, 0.36], [0.55, 0.6, 0.04], Z3, "#DDEBFF"]); }
      return { body, wings, flap: 16, halo: [glow, 5.4, 0.95], glowAt: [-0.55, 0, 0], pulse: true };
    },
    owlet(c) { // Ugglunge: round brown owlet, big amber eyes, ear tufts. The "lids" part fades in for the blink.
      c = c || {}; const main = c.main || "#8A5A34", dark = c.dark || "#6B4224", face = c.face || "#E8C79A", belly = c.belly || "#F1DCB4", iris = c.iris || "#F2B233", body = [], wings = [], lids = [];
      body.push(rim("sph", [0, -0.2, 0], [0.88, 0.95, 0.7], 1.13), ["sph", [0, -0.2, 0], [0.88, 0.95, 0.7], Z3, main],
        rim("sph", [0, 0.42, 0.05], [0.98, 0.8, 0.72], 1.12), ["sph", [0, 0.42, 0.05], [0.98, 0.8, 0.72], Z3, main],
        ["sph", [0, -0.38, 0.5], [0.56, 0.6, 0.28], Z3, belly], ["sph", [-0.14, -0.3, 0.74], [0.1, 0.06, 0.04], Z3, main], ["sph", [0.14, -0.3, 0.74], [0.1, 0.06, 0.04], Z3, main], ["sph", [0, -0.5, 0.74], [0.1, 0.06, 0.04], Z3, main],
        ["sph", [0, 0.4, 0.55], [0.84, 0.6, 0.2], Z3, face],
        ["cone", [-0.62, 1.12, 0], [0.22, 0.46, 0.22], [0, 0, 0.35], dark], ["cone", [0.62, 1.12, 0], [0.22, 0.46, 0.22], [0, 0, -0.35], dark],
        ["cone", [0, 0.22, 0.78], [0.13, 0.22, 0.1], [0, 0, Math.PI], "#F2A230"],
        ["sph", [-0.28, -1.08, 0.25], [0.2, 0.1, 0.16], Z3, "#F2A230"], ["sph", [0.28, -1.08, 0.25], [0.2, 0.1, 0.16], Z3, "#F2A230"]);
      for (const k of [-1, 1]) {
        body.push(["sph", [k * 0.36, 0.5, 0.64], [0.31, 0.31, 0.14], Z3, "#FFFFFF"], ["sph", [k * 0.36, 0.5, 0.74], [0.2, 0.2, 0.08], Z3, iris], ["sph", [k * 0.36, 0.5, 0.8], [0.11, 0.11, 0.06], Z3, INK], ["sph", [k * 0.3, 0.58, 0.86], [0.05, 0.05, 0.03], Z3, "#FFFFFF"]);
        lids.push(["sph", [k * 0.36, 0.5, 0.82], [0.33, 0.33, 0.12], Z3, face], ["box", [k * 0.36, 0.46, 0.93], [0.3, 0.05, 0.03], Z3, INK]);
        wings.push(["sph", [k * 0.9, -0.2, 0], [0.26, 0.56, 0.18], [0, 0, k * 0.12], dark]);
      }
      return { body, wings, lids, flap: 7, halo: null };
    },
    swiftchick(c) { // Seglarunge: fluffy baby swift = a mini Tornis (same blue/cream/yellow palette) WITHOUT the coral scarf
      c = c || {}; const bl = c.body || "#3B4CC0", dk = c.dark || "#232B7A", lt = c.light || "#4F63E0", cream = "#FFF1DC", body = [], wings = [];
      body.push(rim("sph", [-0.1, -0.1, 0], [1.0, 0.82, 0.7], 1.13), ["sph", [-0.1, -0.1, 0], [1.0, 0.82, 0.7], Z3, bl],
        ["sph", [0.05, -0.38, 0.32], [0.7, 0.4, 0.4], Z3, cream], ["sph", [-0.55, -0.45, 0.3], [0.22, 0.2, 0.2], Z3, lt], ["sph", [-0.3, -0.55, 0.3], [0.2, 0.18, 0.18], Z3, lt],
        rim("sph", [0.58, 0.42, 0.05], [0.66, 0.62, 0.6], 1.13), ["sph", [0.58, 0.42, 0.05], [0.66, 0.62, 0.6], Z3, lt],
        ["cone", [0.42, 1.0, 0], [0.12, 0.3, 0.12], [0, 0, 0.3], lt], ["cone", [0.62, 1.04, 0], [0.12, 0.36, 0.12], [0, 0, -0.1], lt], ["cone", [0.8, 0.98, 0], [0.1, 0.26, 0.1], [0, 0, -0.45], lt],
        ["sph", [0.82, 0.5, 0.54], [0.26, 0.28, 0.14], Z3, "#FFFFFF"], ["sph", [0.88, 0.5, 0.62], [0.15, 0.17, 0.09], Z3, INK], ["sph", [0.84, 0.57, 0.68], [0.055, 0.055, 0.04], Z3, "#FFFFFF"],
        ["sph", [0.6, 0.18, 0.52], [0.15, 0.09, 0.05], Z3, "#FF8A70"],
        ["cone", [1.22, 0.38, 0.05], [0.15, 0.32, 0.12], [0, 0, -Math.PI / 2], "#FFB830"],
        ["cone", [-1.15, -0.05, 0], [0.12, 0.42, 0.1], [0, 0, Math.PI / 2 + 0.28], dk], ["cone", [-1.15, -0.2, 0], [0.12, 0.42, 0.1], [0, 0, Math.PI / 2 - 0.28], dk],
        ["sph", [0.1, -0.95, 0.15], [0.12, 0.09, 0.1], Z3, "#FFB830"], ["sph", [-0.2, -0.95, 0.15], [0.12, 0.09, 0.1], Z3, "#FFB830"]);
      wings.push(rim("sph", [-0.15, 0.25, 0.48], [0.5, 0.7, 0.1], 1.14), ["sph", [-0.15, 0.25, 0.48], [0.5, 0.7, 0.1], Z3, dk], ["sph", [-0.4, 0.5, 0.56], [0.22, 0.4, 0.06], Z3, bl]);
      return { body, wings, flap: 24, halo: null };
    },
    cloud(c) { // Molntuss: soft cloud puff with a face; bobs; sparkles with light rain on the finish
      c = c || {}; const top = c.top || "#FFFFFF", sh = c.shade || "#CFE0FF", body = [], P = [[0, 0, 0.95, 0.72], [-0.72, 0.02, 0.5, 0.48], [0.72, 0.02, 0.5, 0.48], [-0.36, 0.55, 0.52, 0.5], [0.34, 0.6, 0.56, 0.52], [0, -0.38, 0.7, 0.4]];
      for (const [x, y, sx, sy] of P) body.push(rim("sph", [x, y, 0], [sx, sy, 0.55], 1.12));
      for (const [x, y, sx, sy] of P) body.push(["sph", [x, y, 0], [sx, sy, 0.55], Z3, y < 0 ? sh : top]);
      body.push(["sph", [0, -0.3, 0.3], [0.62, 0.3, 0.3], Z3, sh]);
      for (const k of [-1, 1]) body.push(["sph", [k * 0.28, 0.12, 0.62], [0.1, 0.14, 0.06], Z3, INK], ["sph", [k * 0.25, 0.17, 0.67], [0.04, 0.045, 0.03], Z3, "#FFFFFF"], ["sph", [k * 0.52, -0.1, 0.58], [0.15, 0.08, 0.04], Z3, "#FFA8B8"]);
      body.push(["box", [-0.09, -0.12, 0.64], [0.12, 0.04, 0.03], [0, 0, 0.55], INK], ["box", [0.09, -0.12, 0.64], [0.12, 0.04, 0.03], [0, 0, -0.55], INK], ["box", [0, -0.15, 0.64], [0.1, 0.04, 0.03], Z3, INK]);
      return { body, wings: [], flap: 0, halo: null };
    },
    icemoth() {
      const body = [], wings = [], D = Math.PI / 4, deep = "#3A6FB0";
      body.push(["sph", Z3, [0.62, 0.16, 0.16], Z3, "#EAF6FF"], ["sph", [0.7, 0, 0.02], [0.2, 0.2, 0.2], Z3, "#FFFFFF"], rim("sph", Z3, [0.62, 0.16, 0.16], 1.3));
      for (const k of [-1, 1]) {
        body.push(["box", [0.95, k * 0.2, 0.02], [0.45, 0.04, 0.04], [0, 0, k * 0.6], deep]);
        wings.push(["box", [0.1, k * 0.72, -0.06], [0.64, 0.64, 0.05], [0, 0, D], deep], ["box", [0.1, k * 0.72, 0], [0.5, 0.5, 0.06], [0, 0, D], "#9AD8FF"], ["box", [0.1, k * 0.72, 0.06], [0.24, 0.24, 0.05], [0, 0, D], "#FFFFFF"],
          ["box", [-0.42, k * 0.5, -0.06], [0.5, 0.5, 0.05], [0, 0, D], deep], ["box", [-0.42, k * 0.5, 0], [0.38, 0.38, 0.06], [0, 0, D], "#CDEEFF"]);
      }
      return { body, wings, flap: 8, halo: ["#BFEFFF", 4.2, 0.7] };
    },
    wisp() {
      const body = [];
      body.push(["sph", Z3, [0.55, 0.55, 0.55], Z3, "#C9FFF3"], ["sph", [0.05, 0, 0.1], [0.3, 0.3, 0.3], Z3, "#FFFFFF"], ["cone", [-1.05, 0, 0], [0.42, 1.1, 0.34], [0, 0, Math.PI / 2], "#7AF0D0"], ["cone", [-1.6, 0.0, -0.04], [0.28, 0.9, 0.24], [0, 0, Math.PI / 2], "#8B7CFF"],
        ["sph", [-1.85, 0.3, 0], [0.12, 0.12, 0.12], Z3, "#C6B8FF"], ["sph", [-2.2, -0.2, 0], [0.09, 0.09, 0.09], Z3, "#8BE7FF"]);
      return { body, wings: [], flap: 0, halo: ["#9DFFE6", 6.4, 0.95], pulse: true };
    }
  };
  const WORLD_KINDS = { meadow: ["ladybug", "butterfly", "bee"], tropic: ["beetle"], sunset: ["firefly"], winter: ["icemoth"], magic: ["wisp"] };
  const ALL_KINDS = ["ladybug", "butterfly", "bee", "beetle", "firefly", "icemoth", "wisp"];
  const BEETLE_TINT = ["#19D3A8", "#E8409A", "#FF8A2A", "#3C8CFF"], GOLD = "#FFD24A";
  const low = () => R.quality === "low";

  /* ---------- Kryp: one InstancedMesh (+ wing InstancedMesh) per species in use ---------- */
  const K = {}; // kind -> { def, body, wings }
  const kmat = (em) => new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color(em || "#2B2B2B") });
  function kindMeshes(kind) {
    if (K[kind]) return K[kind];
    const def = MODELS[kind](), lo = low(), em = kind === "firefly" ? "#44442A" : kind === "wisp" ? "#9A9A9A" : "#2B2B2B";
    const body = new T.InstancedMesh(merge(lo ? def.body.concat(def.wings) : def.body), kmat(em), 30);
    const wings = !lo && def.wings.length ? new T.InstancedMesh(merge(def.wings), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#303030"), transparent: true, opacity: 0.92, side: T.DoubleSide }), 30) : null;
    for (const m of [body, wings]) if (m) { m.frustumCulled = false; m.count = 0; m.visible = false; m.position.z = 34; R.fg.add(m); }
    // the dots sit at z = 34 like the old Kryp; the meshes carry that z as their own position so instance matrices stay in the x/y plane
    for (const m of [body, wings]) if (m) { m.setColorAt(0, COL.set("#FFFFFF")); }
    return (K[kind] = { def, body, wings, n: 0 });
  }
  let star = null;
  function starMesh() {
    if (star) return star;
    const g = merge([["box", Z3, [1, 0.16, 0.05], Z3, "#FFFFFF"], ["box", Z3, [0.16, 1, 0.05], Z3, "#FFFFFF"], ["box", Z3, [0.7, 0.1, 0.05], [0, 0, Math.PI / 4], "#FFFFFF"], ["box", Z3, [0.7, 0.1, 0.05], [0, 0, -Math.PI / 4], "#FFFFFF"]]);
    star = new T.InstancedMesh(g, new T.MeshBasicMaterial({ vertexColors: true, color: GOLD, transparent: true, opacity: 0.95, depthWrite: false, blending: T.AdditiveBlending }), 30);
    star.frustumCulled = false; star.count = 0; star.visible = false; star.position.z = 35; R.fg.add(star); return star;
  }
  const isNight = () => { try { const p = L.palFor(R.worldKey); return !!(p && p.stars); } catch (e) { return false; } };

  function pickKind(d, world) {
    const v = Math.floor(((Number(d.ph) || 0) / 6.283185307) * 1000) % 1000, gold = v % 25 === 0;
    // Samma gyllene kryp som räknas: creeps.js avgör gyllene och art vid spawn (samma fasformel) och skickar med dem.
    if (typeof d.golden === "boolean" && O.set !== "all") {
      const list0 = WORLD_KINDS[O.set || world] || WORLD_KINDS.meadow;
      const kk = d.golden ? "beetle" : (d.kind && list0.includes(d.kind) ? d.kind : list0[v % list0.length]);
      return { kind: kk, gold: d.golden, v };
    }
    if (O.set === "all") return { kind: gold ? "beetle" : ALL_KINDS[v % ALL_KINDS.length], gold, v };
    const list = WORLD_KINDS[O.set || world] || WORLD_KINDS.meadow;
    return { kind: gold ? "beetle" : list[v % list.length], gold, v };
  }
  function drawKryp(S, o) {
    const items = KP.demo && KP.demo.dots ? KP.demo.dots.slice(0, 30) : (Array.isArray(o.creeps) ? o.creeps.slice(0, 30) : []);
    const world = S.worldKey || R.worldKey || "meadow", rm = !!o.rm, lo = low();
    detectEat(items, o, S, world, rm);
    for (const k in K) { K[k].n = 0; }
    R.creeps.visible = false; // the old bright sphere is replaced by the creature below (same slots, same positions)
    const glow = R.creepGlow; let gi = 0, si = 0, st = null; const sm = starMesh(); st = sm;
    const used = new Set();
    for (let i = 0; i < items.length; i++) {
      const d = items[i], pk = pickKind(d, world), K1 = kindMeshes(pk.kind), age = Number(d.age) || 0, ph = Number(d.ph) || i;
      const u = (6.6 * Math.max(2.0, Math.min(3.0, Number(d.r) || 2.4)) / 2.4) * (pk.gold ? 1.25 : 1) * (pk.kind === "wisp" ? 0.8 : 1) * (KP.demo && KP.demo.scale || 1), def = K1.def;
      const bob = rm ? 0 : Math.sin(age * 3.2 + ph) * 1.6, tilt = rm ? 0 : Math.sin(age * 2.1 + ph) * 0.25;
      const x = Number(d.x) || 0, y = -(Number(d.y) || 0) + bob;
      let flapK = 1; if (def.flap && !rm) flapK = 0.3 + 0.7 * Math.abs(Math.cos(age * def.flap + ph)); else if (def.flap) flapK = 0.75;
      const heading = pk.kind === "wisp" ? 0.0 : tilt;
      const n = K1.n++; used.add(pk.kind);
      PROXY.position.set(x, y, 0); PROXY.rotation.set(0, 0, heading); PROXY.scale.set(u, u, u); PROXY.updateMatrix(); K1.body.setMatrixAt(n, PROXY.matrix);
      const tint = pk.gold ? GOLD : pk.kind === "beetle" ? BEETLE_TINT[pk.v % BEETLE_TINT.length] : "#FFFFFF";
      K1.body.setColorAt(n, COL.set(tint));
      if (K1.wings) { PROXY.scale.set(u, u * flapK, u); PROXY.updateMatrix(); K1.wings.setMatrixAt(n, PROXY.matrix); K1.wings.setColorAt(n, COL.set("#FFFFFF")); }
      if (glow && gi < 30) { // halo: per species colour, firefly/wisp pulse and shine harder at night
        const hc = pk.gold ? GOLD : def.halo[0], night = isNight(), pulse = def.pulse && !rm ? 0.75 + 0.25 * Math.sin(age * 5.2 + ph) : 1;
        const gs = u * def.halo[1] * (pk.gold ? 1.5 : 1) * pulse * (def.pulse && night ? 1.25 : 1);
        const ga = def.pulse ? (night ? 1 : 0.7) : pk.gold ? 1 : 0.55;
        const off = def.glowAt ? def.glowAt[0] * u : 0;
        PROXY.position.set(x + off * Math.cos(heading), y + off * Math.sin(heading), -0.5); PROXY.rotation.set(0, 0, 0); PROXY.scale.set(gs, gs, 1); PROXY.updateMatrix(); glow.setMatrixAt(gi, PROXY.matrix);
        glow.setColorAt(gi, COL.set(hc).multiplyScalar(ga)); gi++;
      }
      if (pk.gold && !lo) { // gyllene kryp: twinkling four-point star
        const sp = (rm ? 1 : 0.8 + 0.4 * Math.abs(Math.sin(age * 4 + ph))) * u * 2.1;
        PROXY.position.set(x, y, 0.5); PROXY.rotation.set(0, 0, rm ? 0 : age * 0.8); PROXY.scale.set(sp, sp, 1); PROXY.updateMatrix(); sm.setMatrixAt(si++, PROXY.matrix);
      }
    }
    let draws = gi ? 1 : 0; const kinds = [];
    for (const k in K) {
      const E1 = K[k], on = E1.n > 0; E1.body.count = on ? E1.n : 0; E1.body.visible = on; if (on) { E1.body.instanceMatrix.needsUpdate = true; E1.body.instanceColor.needsUpdate = true; draws++; kinds.push(k); }
      if (E1.wings) { E1.wings.count = on ? E1.n : 0; E1.wings.visible = on; if (on) { E1.wings.instanceMatrix.needsUpdate = true; E1.wings.instanceColor.needsUpdate = true; draws++; } }
    }
    sm.count = si; sm.visible = si > 0; if (si) { sm.instanceMatrix.needsUpdate = true; draws++; }
    if (glow) { glow.count = gi; glow.instanceMatrix.needsUpdate = true; if (glow.instanceColor) glow.instanceColor.needsUpdate = true; }
    KP.stats.draws = draws; KP.stats.kinds = kinds; KP.stats.dots = items.length;
  }

  /* ---------- Eat feedback (Martin t363u: Kryp are eaten, not pets) + tiny shared particle pool ----------
     Presentation only: reads the render copy of the dots + the run counter, never writes S/sim/creeps. The squash is applied to the bird's
     render root AFTER the core posed it (so it never accumulates). Gold kryp pop gold. Reduced motion: no squash, no particles (sound stays). */
  const FX = { list: [], mesh: null, n: 0, rain: 0, last: 0 };
  const EAT = { prevRc: null, prev: null, t: -1, snd: 0, sndAt: -9, count: 0 };
  function fxMesh() {
    if (FX.mesh) return FX.mesh;
    const m = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), 48);
    m.setColorAt(0, COL.set("#FFFFFF")); m.frustumCulled = false; m.count = 0; m.visible = false; m.position.z = 37; R.fg.add(m); return (FX.mesh = m);
  }
  function fxAdd(p) { if (FX.list.length >= 48) FX.list.shift(); p.age = 0; FX.list.push(p); }
  function updateFx(dt, rm) {
    const m = FX.list.length || FX.mesh ? fxMesh() : null; if (!m) return;
    if (rm || low()) FX.list.length = 0;
    let n = 0;
    for (let i = FX.list.length - 1; i >= 0; i--) { const p = FX.list[i]; p.age += dt; if (p.age >= p.life) FX.list.splice(i, 1); }
    for (const p of FX.list) {
      const u = p.age / p.life, a = 1 - u, k = p.drag == null ? 1 : Math.pow(p.drag, p.age * 60);
      const x = p.x + p.vx * p.age * (p.drag == null ? 1 : 0.55), y = p.y + p.vy * p.age + (p.g ? 0.5 * p.g * p.age * p.age : 0);
      const sz = p.size * (p.grow < 0 ? 0.55 + 0.45 * a : 1 + p.grow * u) * 1;
      PROXY.position.set(x, -y, 0); PROXY.rotation.set(0, 0, 0); PROXY.scale.set(sz, sz, 1); PROXY.updateMatrix(); m.setMatrixAt(n, PROXY.matrix);
      m.setColorAt(n, COL.set(p.col).multiplyScalar(a * (p.gain || 1))); n++;
    }
    m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    KP.stats.fx = n;
  }
  function eatSound() { // soft, cute "nom": two tiny sine blips, own quiet low-passed bus into the game's sfx bus (master/limiter/mute/pause apply)
    try {
      const A = fx(); if (!A || A.silent && A.silent() || A.paused || !(A.volume > 0) || !A.ctx || !A._sfx || A.ctx.state !== "running") return;
      const c = A.ctx, now = c.currentTime; if (now - EAT.sndAt < 0.13) return; EAT.sndAt = now;
      if (!EAT.bus || EAT.ctx !== c) { const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600; lp.Q.value = 0.4; const gn = c.createGain(); gn.gain.value = 0.11; gn.connect(lp); lp.connect(A._sfx); EAT.bus = gn; EAT.ctx = c; }
      for (const [f, st, len, g2] of [[620, 0, 0.06, 1.45], [930, 0.07, 0.08, 0.8]]) {
        const o = c.createOscillator(), e = c.createGain(), t0 = now + 0.01 + st;
        o.type = "sine"; o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * g2, t0 + len);
        e.gain.setValueAtTime(0.0001, t0); e.gain.linearRampToValueAtTime(0.5, t0 + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t0 + len + 0.05);
        o.connect(e); e.connect(EAT.bus); o.start(t0); o.stop(t0 + len + 0.08);
      }
      EAT.snd++;
    } catch (e) { KP.err = String(e && e.stack || e).slice(0, 400); }
  }
  function eatAt(d, pk, rm) { // d = the dot that was just eaten (last render position), pk = its species pick
    EAT.count++; EAT.t = 0; eatSound();
    try { if (window.R3D_COLLECT && R3D_COLLECT.eatBurst) R3D_COLLECT.eatBurst(d.x, d.y); } catch (e) {} // event effect equipped: shaped eat burst (t368u)
    if (rm || low()) return;
    const col = pk.gold ? GOLD : ({ ladybug: "#FF8A7A", butterfly: "#FFC07A", bee: "#FFE070", beetle: "#7FFFD8", firefly: "#E4FF6A", icemoth: "#BFEFFF", wisp: "#9DFFE6" })[pk.kind] || "#FFFFFF";
    const n = pk.gold ? 9 : 6; FX.n += 1;
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832 + (FX.n % 7) * 0.3, sp = 60 + ((i * 37 + FX.n * 11) % 5) * 12; fxAdd({ x: d.x, y: d.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.34 + (i % 3) * 0.05, size: pk.gold ? 8 : 6.5, col: i % 2 ? col : "#FFFFFF", grow: -1, gain: 0.9 }); }
    fxAdd({ x: d.x, y: d.y, vx: 0, vy: 0, life: 0.22, size: 11, col: col, grow: 1.4, gain: 0.7 });
  }
  function detectEat(items, o, S, world, rm) {
    if (KP.demo && KP.demo.dots) return;
    let rc = 0; try { rc = window.Creeps && Creeps.inspect ? Creeps.inspect().runCollected | 0 : 0; } catch (e) {}
    const cur = new Map(); for (const d of items) cur.set(d.ph, d);
    if (EAT.prevRc != null && rc > EAT.prevRc && EAT.prev && o.bird) {
      const gone = []; EAT.prev.forEach((d, k) => { if (!cur.has(k)) gone.push(d); });
      gone.sort((a, b) => Math.hypot(a.x - o.bird.x, a.y - o.bird.y) - Math.hypot(b.x - o.bird.x, b.y - o.bird.y));
      for (const d of gone.slice(0, Math.min(3, rc - EAT.prevRc))) if (Math.hypot(d.x - o.bird.x, d.y - o.bird.y) < 70) eatAt(d, pickKind(d, world), rm);
    }
    EAT.prevRc = rc; EAT.prev = cur;
  }
  function applySquash(dt, rm) { // gulp: quick wide-flat munch, then a small tall rebound, settles in ~0.4 s (render root only)
    if (EAT.t < 0) return; EAT.t += dt; if (EAT.t > 0.42 || rm) { EAT.t = -1; return; }
    const f = Math.exp(-EAT.t * 13) * Math.cos(EAT.t * 30) * 0.15, root = R.bird && R.bird.root; if (!root) return;
    root.scale.x *= 1 + f; root.scale.y *= 1 - f;
  }
  let fxPrev = 0; EATINFO.count = () => EAT.count; EATINFO.snd = () => EAT.snd; EATINFO.t = () => +EAT.t.toFixed(3);

  /* ---------- Pets ---------- */
  const PETS = { // none of these is an insect (t363u). Palettes 1/2 are earn-only extras (Ateljé palette picker is not built yet).
    seglarunge: { model: "swiftchick", pals: [{}, { body: "#2FBF9A", dark: "#157A63", light: "#6FE0BF" }, { body: "#E8B93A", dark: "#B8860B", light: "#FFD76A" }], scale: 10.2, flap: 24, fmin: 0.2 },
    ugglunge: { model: "owlet", pals: [{}, { main: "#E4E8F2", dark: "#AEB8D0", face: "#FFFFFF", belly: "#FFFFFF" }, { main: "#3B3566", dark: "#272250", face: "#6A5FA8", belly: "#8B84C8", iris: "#7FFFE0" }], scale: 10.2, flap: 7, fmin: 0.7 },
    molntuss: { model: "cloud", pals: [{}, { top: "#FFD6E4", shade: "#F7B3CC" }, { top: "#B7C2D6", shade: "#8E9AB3" }], scale: 10.4, flap: 0, fmin: 1, bob: 2.6 }
  };
  const PET = { id: null, pal: -1, g: null, body: null, wings: null, lids: null, halo: null, def: null, pos: null, op: 0, hop: 0, spin: -1, duck: 0, lastScore: 0, lastState: "", wig: -1, wigAt: 6, idle: 0, sleep: false, t: 0, prev: 0, vis: false, lastBox: null, blocked: false };
  function buildPet() {
    if (PET.g) { R.fg.remove(PET.g); PET.g.traverse(n => { if (n.isMesh) { n.geometry.dispose(); if (n.material !== PET.haloMat) n.material.dispose(); } }); PET.g = null; }
    const P = PETS[O.pet]; if (!P) return;
    const def = MODELS[P.model](P.pals[O.pal] || P.pals[0], true), lo = low(), g = new T.Group();
    const body = new T.Mesh(merge(lo ? def.body.concat(def.wings) : def.body), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#2B2B2B"), transparent: true, opacity: 1 })); g.add(body);
    let wings = null; if (!lo && def.wings.length) { wings = new T.Mesh(merge(def.wings), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#303030"), transparent: true, opacity: 1, side: T.DoubleSide })); g.add(wings); }
    let lids = null; if (!lo && def.lids && def.lids.length) { lids = new T.Mesh(merge(def.lids), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#2B2B2B"), transparent: true, opacity: 0 })); g.add(lids); }
    let halo = null; if (def.halo && !lo) { halo = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: glowT, color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending })); g.add(halo); }
    g.visible = false; g.frustumCulled = false; for (const m of g.children) m.frustumCulled = false; R.fg.add(g);
    Object.assign(PET, { id: O.pet, pal: O.pal, g, body, wings, lids, halo, def, P });
    KP.pet = { info: () => ({ id: PET.id, pal: PET.pal, x: PET.pos && PET.pos[0], y: PET.pos && PET.pos[1], opacity: +PET.op.toFixed(3), visible: PET.g.visible, blocked: PET.blocked, sleep: PET.sleep, snd: KP.stats.petSnd || 0, sndLast: KP.stats.petSndLast || null, flap: PET.wings ? +PET.wings.scale.y.toFixed(3) : null, blink: PET.lids ? +PET.lids.material.opacity.toFixed(3) : null, lidsMesh: !!PET.lids, rain: FX.rain, draws: (PET.body ? 1 : 0) + (PET.wings && PET.wings.visible ? 1 : 0) + (PET.lids && PET.lids.visible ? 1 : 0) + (PET.halo && PET.halo.visible ? 1 : 0) }), bounds: petBox };
  }
  /* world-space rect of the pet incl. halo (game coordinates, y down) — used by the headless overlap test */
  function petBox() { if (!PET.g || !PET.g.visible || !PET.pos) return null; const r = PET.P.scale * 1.5, h = PET.halo && PET.halo.visible ? PET.halo.scale.x * 0.5 : 0, m = Math.max(r, h * 0.5); return { x0: PET.pos[0] - m, x1: PET.pos[0] + m, y0: PET.pos[1] - m, y1: PET.pos[1] + m, op: PET.op, id: PET.id }; }
  /* ---------- Husdjursljud (t348u/t349u): short procedural WebAudio cues, soft sines/triangles, NO noise, low-passed,
     routed through the game's own sfx bus (so master volume, limiter, pause/suspend and mute all apply). No audio files.
     Only at BIG moments: run start, streak milestone (every 10 gates), finish, crash. Start/streak share a >= 10 s gap;
     finish and crash always play. Own toggle "Husdjursljud" (GapsPrefs.petSound, default ON), injected into Settings only
     when this add-on is loaded (?pets=1), so the default game's markup is untouched. Cosmetic: never touches S/sim. ---------- */
  const SND = { bus: null, ctx: null, last: -99 };
  function fx() { try { return window.__R3D && window.__R3D.audioFX && window.__R3D.audioFX() || null; } catch (e) { return null; } }
  function soundOn() { try { return !(window.GapsPrefs && GapsPrefs.get("petSound") === false); } catch (e) { return true; } }
  const NOTES = { // [freq Hz, start s, length s, level, end-freq multiplier (optional glide)] per pet and cue — fundamentals 600–1800 Hz so small phone speakers carry them
    ugglunge: { start: [[660, 0, 0.13, 0.9, 0.96], [588, 0.17, 0.22, 0.9, 0.92]], streak: [[660, 0, 0.12, 0.9, 0.96], [588, 0.16, 0.12, 0.9, 0.96], [740, 0.34, 0.26, 0.9, 0.9]], finish: [[588, 0, 0.1, 0.8, 1.04], [660, 0.12, 0.1, 0.8, 1.04], [784, 0.24, 0.1, 0.8, 1.04], [880, 0.38, 0.32, 0.9, 0.97]], crash: [[622, 0, 0.3, 0.7, 0.86], [494, 0.3, 0.5, 0.6, 0.88]] },
    seglarunge: { start: [[1480, 0, 0.05, 0.9, 1.1], [1660, 0.07, 0.05, 0.9, 1.1], [1480, 0.14, 0.05, 0.8, 1.1]], streak: [[1396, 0, 0.05, 0.9, 1.12], [1568, 0.07, 0.05, 0.9, 1.12], [1760, 0.14, 0.09, 0.9, 1.05]], finish: [[1319, 0, 0.05, 0.8, 1.1], [1568, 0.07, 0.05, 0.8, 1.1], [1760, 0.14, 0.05, 0.8, 1.1], [1319, 0.24, 0.05, 0.8, 1.1], [1568, 0.31, 0.05, 0.8, 1.1], [1760, 0.38, 0.16, 0.9, 1.04]], crash: [[1245, 0, 0.12, 0.7, 0.8], [988, 0.14, 0.26, 0.6, 0.8]] },
    molntuss: { start: [[698, 0, 0.14, 0.9, 1.22]], streak: [[698, 0, 0.1, 0.9, 1.2], [880, 0.12, 0.16, 0.9, 1.15]], finish: [[880, 0, 0.14, 0.8, 1.15], [1175, 0.18, 0.07, 0.8, 1], [1397, 0.27, 0.07, 0.8, 1], [1568, 0.36, 0.07, 0.8, 1], [1760, 0.45, 0.07, 0.7, 1], [1568, 0.54, 0.16, 0.7, 1]], crash: [[587, 0, 0.18, 0.7, 1.12], [440, 0.2, 0.42, 0.6, 0.7]] }
  };
  function petSound(cue, opt) {
    try {
      const petId = (opt && opt.pet) || O.pet, preview = !!(opt && opt.preview);
      const A = fx(); if (!A || !soundOn() || !petId) return;
      if (A.silent && A.silent() || A.paused || !(A.volume > 0) || !A.ctx || !A._sfx || A.ctx.state !== "running") return;
      const c = A.ctx, now = c.currentTime, big = cue === "finish" || cue === "crash";
      if (!preview && !big && now - SND.last < 10) return; // at most one non-finish/crash pet sound per ~10 s
      if (!preview && !big) SND.last = now;
      if (!SND.bus || SND.ctx !== c) { // pet bus: quiet, low-passed (2.4 kHz), into the shared sfx bus
        const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2400; lp.Q.value = 0.5;
        const gn = c.createGain(); gn.gain.value = 0.16; gn.connect(lp); lp.connect(A._sfx); SND.bus = gn; SND.ctx = c;
      }
      const pat = (NOTES[petId] || NOTES.seglarunge)[cue]; if (!pat) return;
      const type = petId === "seglarunge" ? "triangle" : "sine";
      for (const [f, st, len, lv, gl] of pat) {
        const o = c.createOscillator(), e = c.createGain(), t0 = now + 0.02 + st;
        o.type = type; o.frequency.setValueAtTime(f, t0); if (gl && gl !== 1) o.frequency.exponentialRampToValueAtTime(Math.min(1900, f * gl), t0 + len);
        e.gain.setValueAtTime(0.0001, t0); e.gain.linearRampToValueAtTime(0.5 * lv, t0 + 0.012); e.gain.exponentialRampToValueAtTime(0.0001, t0 + len + 0.06);
        o.connect(e); e.connect(SND.bus); o.start(t0); o.stop(t0 + len + 0.1);
      }
      if (!preview) { KP.stats.petSnd = (KP.stats.petSnd || 0) + 1; KP.stats.petSndLast = cue; }
    } catch (e) { KP.err = String(e && e.stack || e).slice(0, 400); }
  }
  function reloadEquip() {
    const q = new URLSearchParams(location.search), PETIDS = ["seglarunge", "ugglunge", "molntuss"];
    const urlPet = q.get("pet");
    if (urlPet && PETIDS.includes(urlPet)) { O.pet = urlPet; return O.pet; }
    if (Object.prototype.hasOwnProperty.call(KP, "previewId")) { O.pet = KP.previewId; return O.pet; }
    if (q.get("pets") === "1") {
      const rec = (window.PetEquip && PetEquip.read()) || { id: "seglarunge" };
      O.pet = rec.id;
    }
    return O.pet;
  }
  function setPreview(id) {
    if (id === undefined) delete KP.previewId;
    else if (id === null || ["seglarunge", "ugglunge", "molntuss"].includes(id)) KP.previewId = id;
    reloadEquip();
  }
  window.R3D_KRYP.reloadEquip = reloadEquip;
  window.R3D_KRYP.preview = setPreview;
  window.R3D_KRYP.previewSound = function (id) { petSound("start", { pet: id, preview: true }); };
  /* Settings toggle (injected, only with this add-on) */
  let tgl = null;
  function syncToggle() { if (!tgl) return; const t = soundOn() ? "Husdjursljud på" : "Husdjursljud av"; if (tgl.textContent !== t) tgl.textContent = t; }
  function injectToggle() {
    if (tgl && tgl.isConnected) return; const ref = document.getElementById("guidesBtn"); if (!ref || !ref.parentNode) return;
    tgl = document.createElement("button"); tgl.className = "btn secondary"; tgl.id = "petSoundBtn"; tgl.style.minHeight = "44px"; tgl.setAttribute("data-pet-sound", "1");
    tgl.onclick = () => { try { GapsPrefs.set("petSound", !soundOn()); } catch (e) {} syncToggle(); if (soundOn()) { SND.last = -99; petSound("start"); } };
    ref.parentNode.insertBefore(tgl, ref.nextSibling); syncToggle();
  }
  window.addEventListener("pointerdown", () => { PET.idle = 0; if (PET.sleep) { PET.sleep = false; if (!KP.rmNow) PET.hop = 0.001; } }, { passive: true });
  window.addEventListener("keydown", () => { PET.idle = 0; PET.sleep = false; }, { passive: true });
  const ACTIVE = new Set(["playing", "ready", "menu", "clear"]);
  function updatePet(S, o) {
    if (!O.pet) { if (PET.g) PET.g.visible = false; return; }
    if (!PET.g || PET.id !== O.pet || PET.pal !== O.pal) buildPet();
    const g = PET.g, B = o.bird, rm = !!o.rm, now = performance.now() / 1000, rdt = Math.max(0.001, Math.min(0.25, now - (PET.prev || now))), dt = Math.min(0.05, rdt); PET.prev = now;
    PET.t += dt; const t = PET.t;
    const state = S.state, menu = !!B.menu, P = PET.P;
    // follow target: behind (left) and a little above Tornis — never ahead of him, never in the gap lane in front
    const sc = menu ? 0.75 : 1;
    let tx = B.x - (menu ? 96 : 48), ty = B.y - (menu ? 78 : 34);
    if (!rm) { tx += Math.sin(t * 1.7) * 4 * sc; ty += Math.sin(t * 2.3 + 1) * 5 * sc; }
    const camY = S.camY || 0, floorY = S.H - (S.groundH || 0) - 28; ty = Math.max(camY + 26, Math.min(floorY, ty));
    if (!PET.pos || Math.hypot(PET.pos[0] - tx, PET.pos[1] - ty) > 220 || (PET.lastState !== state && (menu || state === "ready"))) PET.pos = [tx, ty];
    if (KP.demo && KP.demo.petPos) PET.pos = KP.demo.petPos.slice();
    /* feedback1 (t364u): the pet used to FADE OUT whenever a pipe column overlapped it, so it blinked out at every gate.
       Now it threads the gate instead: while a column is near, it tucks in tight behind Tornis and its height is clamped
       into the open passage Tornis is flying through, so it stays visible and never pokes into a pillar. */
    const speed0 = Math.max(0, Number(S.speed) || 0), half0 = P.scale * 1.15, look0 = menu ? 0 : 40 + speed0 * 0.35;
    let gate = null;
    if (!menu && state === "playing") for (const p of (S.pipes || [])) { if (p.x - look0 < tx + half0 + 40 && p.x + p.w + 16 > tx - half0) { gate = p; break; } }
    PET.thread = !!gate;
    if (gate) {
      tx = B.x - 40; ty = B.y - 6;
      const lanes = [];
      if (gate.gapY != null && gate.gap > 0 && !gate.ang) lanes.push([gate.gapY - gate.gap / 2, gate.gapY + gate.gap / 2]);
      if (gate.gapY2 != null && gate.gap2 > 0 && !gate.ang) lanes.push([gate.gapY2 - gate.gap2 / 2, gate.gapY2 + gate.gap2 / 2]);
      const lane = lanes.find(l => B.y >= l[0] - 4 && B.y <= l[1] + 4);
      if (lane) { const m = half0 + 8; ty = lane[1] - lane[0] > 2 * m ? Math.max(lane[0] + m, Math.min(lane[1] - m, ty)) : (lane[0] + lane[1]) / 2; }
    }
    const k = 1 - Math.exp(-dt * (rm ? 9 : gate ? 12 : 5.5)); if (!(KP.demo && KP.demo.petPos)) { PET.pos[0] += (tx - PET.pos[0]) * k; PET.pos[1] += (ty - PET.pos[1]) * k; }
    // reactions (presentation only; all skipped under reduced motion)
    KP.rmNow = rm; injectToggle(); if (tgl && (PET.t | 0) % 2 === 0) syncToggle();
    if (S.score > PET.lastScore && state === "playing") {
      if (!rm) PET.hop = 0.001;
      if (S.score % 5 === 0 && !rm && PET.spin < 0) PET.spin = 0; // loop/flip on a streak (every 5 gates; cosmetic)
      if (S.score % 10 === 0) petSound("streak"); // sound only every 10 gates and at most once per ~10 s
    }
    PET.lastScore = S.score;
    if (state === "playing" && PET.lastState === "ready") petSound("start");
    if (state === "clear" && PET.lastState !== "clear") petSound("finish");
    if ((state === "dying" || state === "gameover") && PET.lastState !== "dying" && PET.lastState !== "gameover") petSound("crash");
    // Hem: wave/wiggle every ~7 s, and falls asleep after 14 s without touch (menu/ready only)
    const homey = menu || state === "ready" || state === "menu";
    if (!homey || PET.lastState !== state) { PET.idle = 0; PET.sleep = false; } else { PET.idle += rdt; if (PET.idle > 14) PET.sleep = true; }
    if (homey && !PET.sleep && !rm) { PET.wigAt -= rdt; if (PET.wigAt <= 0) { PET.wig = 0; PET.wigAt = 7 + (PET.t % 3); } }
    if (PET.wig >= 0) { PET.wig += dt; if (PET.wig > 0.9) PET.wig = -1; }
    if (PET.hop > 0) { PET.hop += dt; if (PET.hop > 0.45) PET.hop = 0; }
    if (state === "clear" && PET.lastState !== "clear" && !rm) PET.spin = 0;
    if (PET.spin >= 0) { PET.spin += dt; if (PET.spin > 1.1) PET.spin = -1; }
    if ((state === "dying" || state === "gameover") && PET.lastState !== "dying" && PET.lastState !== "gameover") PET.duck = 0.001;
    if (state === "playing" || state === "ready" || state === "menu") PET.duck = 0; else if (PET.duck > 0) PET.duck += dt;
    PET.lastState = state;
    // obstacle guard: the pet fades out BEFORE any obstacle column (pillars + the gap between them + a depth/shear margin) reaches it
    const speed = Math.max(0, Number(S.speed) || 0), half = P.scale * 1.15, look = menu ? 0 : 12 + speed * (0.2 + rdt); // + the distance covered in one (possibly slow) frame
    let blocked = false; // feedback1: only a column the pet could NOT thread (rotating/odd family, pet outside every open lane) still dims it
    for (const p of (S.pipes || [])) { if (p.x - look < PET.pos[0] + half && p.x + p.w + 12 > PET.pos[0] - half) {
      const ln = []; if (p.gapY != null && p.gap > 0 && !p.ang) ln.push([p.gapY - p.gap / 2, p.gapY + p.gap / 2]); if (p.gapY2 != null && p.gap2 > 0 && !p.ang) ln.push([p.gapY2 - p.gap2 / 2, p.gapY2 + p.gap2 / 2]);
      if (!ln.some(l => PET.pos[1] - half >= l[0] - 2 && PET.pos[1] + half <= l[1] + 2)) { blocked = true; break; } } }
    let bossOn = false; try { bossOn = !!(R.boss && R.boss.group && R.boss.group.visible); } catch (e) {}
    if (KP.demo && KP.demo.noBlock) { blocked = false; bossOn = false; }
    const want = ACTIVE.has(state) && !blocked && !bossOn && !(state === "dying" || state === "gameover") ? 1 : 0;
    PET.blocked = blocked || bossOn;
    const fr = want > PET.op ? 6 : 16; // slow fade in, fast fade out
    PET.op += (want - PET.op) * Math.min(1, rdt * fr); if (want === 0 && PET.op < 0.03) PET.op = 0; if (want === 1 && PET.op > 0.97) PET.op = 1;
    const vis = PET.op > 0.02; g.visible = vis; PET.vis = vis; KP.stats.petOp = PET.op; if (!vis) return;
    // pose
    const hopY = PET.hop > 0 ? -Math.sin(Math.PI * PET.hop / 0.45) * 12 : 0, duckY = PET.duck > 0 ? Math.min(PET.duck, 0.5) * 20 : 0;
    const spinR = PET.spin >= 0 ? (PET.spin / 1.1) * Math.PI * 2 : 0, pitch = rm ? 0 : Math.max(-0.35, Math.min(0.35, -(B.vy || 0) / 1500));
    const bobY = P.bob && !rm ? Math.sin(t * 2.4) * P.bob : 0, sleepY = PET.sleep ? 9 : 0, wigR = PET.wig >= 0 ? Math.sin(PET.wig / 0.9 * Math.PI * 4) * 0.4 * (1 - PET.wig / 0.9) : 0, sleepR = PET.sleep ? -0.5 : 0;
    g.position.set(PET.pos[0] + (PET.wig >= 0 ? wigR * 6 : 0), -(PET.pos[1] + hopY + duckY + sleepY + bobY), -16);
    g.rotation.set(0, 0, (PET.sleep ? 0 : pitch) + spinR + wigR + sleepR); g.scale.setScalar(P.scale * (KP.demo && KP.demo.petScale || 1) * (PET.duck > 0 ? 1 - Math.min(PET.duck, 0.5) * 0.4 : 1) * (0.55 + 0.45 * PET.op)); // shrinks a little while fading ("tucks in")
    // samlad.5: visual-only pet glint/lean when a gold coin or fartring approaches (approved pets only, 0 physics change)
    let nearItem = null;
    if (!rm && !menu && state === "playing" && S.bird) {
      const bx = S.bird.x, by = S.bird.y;
      let bestDist = 280;
      const scan = list => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
          const it = list[i]; if (!it || it.collected || it.hit) continue;
          const dx = (it.x || 0) - bx;
          if (dx > 18 && dx < bestDist) { bestDist = dx; nearItem = it; }
        }
      };
      if (window.PlacedCoins && PlacedCoins.list) scan(PlacedCoins.list);
      if (window.Fartringar && Fartringar.list) scan(Fartringar.list);
    }
    PET.alertT = Math.max(0, Math.min(1, (PET.alertT || 0) + (nearItem ? rdt * 5 : -rdt * 4)));
    if (PET.alertT > 0.02 && g) {
      const dy = nearItem ? Math.max(-1, Math.min(1, ((nearItem.y || PET.pos[1]) - PET.pos[1]) / 120)) : 0;
      g.rotation.z += -dy * 0.22 * PET.alertT;
      if (PET.halo) {
        PET.halo.visible = true;
        PET.halo.material.opacity = Math.min(0.95, (0.45 + 0.45 * Math.abs(Math.sin(t * 10))) * PET.alertT * PET.op);
        const hs = 2.6 + 0.7 * Math.sin(t * 10) * PET.alertT;
        PET.halo.scale.set(hs, hs, 1);
      }
    }
    KP.stats.petAlert = +(PET.alertT || 0).toFixed(2);
    const fmin = P.fmin == null ? 0.3 : P.fmin, flap = PET.sleep ? (P.model === "owlet" ? 0.9 : 0.18) : rm ? 0.8 : fmin + (1 - fmin) * Math.abs(Math.cos(t * P.flap * ((PET.hop > 0 || PET.alertT > 0.3) ? 1.45 : 1)));
    if (PET.wings) { PET.wings.scale.set(1, flap, 1); PET.wings.material.opacity = PET.op * 0.92; }
    PET.body.material.opacity = PET.op;
    // Ugglunge blinks (the lids fade in for ~0.18 s every ~3.4 s; closed while asleep; never under reduced motion unless asleep)
    if (PET.lids) {
      const cyc = (t + 0.9) % 3.4, blink = PET.sleep ? 1 : rm ? 0 : cyc < 0.18 ? Math.sin(Math.PI * cyc / 0.18) : 0;
      PET.lids.visible = blink > 0.01; PET.lids.material.opacity = blink * PET.op;
    }
    // Molntuss: light rain sparkle when the level is cleared (little blue-white drops that fall and fade; not under reduced motion / low tier)
    if (P.model === "cloud" && !rm && !low()) {
      if (state === "clear" && PET.lastState0 !== "clear") PET.rainT = 1.5;
      if (PET.rainT > 0) {
        PET.rainT -= dt; PET.rainAcc = (PET.rainAcc || 0) + dt;
        while (PET.rainAcc > 0.045) { PET.rainAcc -= 0.045; const n = FX.n++; fxAdd({ x: PET.pos[0] + ((n * 37) % 21 - 10), y: PET.pos[1] + 7, vx: ((n * 13) % 9 - 4), vy: 70 + (n * 29) % 40, life: 0.65, size: 5.2, col: n % 3 ? "#9FD8FF" : "#FFFFFF", grow: -1 }); FX.rain++; }
      }
    }
    PET.lastState0 = state;
  }

  /* ---------- per-frame hook (after the core + earlier add-ons) ---------- */
  const prevAfter = H.after;
  H.after = function (S, o) {
    if (prevAfter) prevAfter.call(this, S, o);
    try {
      const nowF = performance.now() / 1000, fdt = Math.max(0.001, Math.min(0.1, nowF - (fxPrev || nowF))); fxPrev = nowF;
      if (O.kryp3d && R.creeps) { drawKryp(S, o); applySquash(fdt, !!o.rm); } else if (R.creeps) R.creeps.visible = true;
      updatePet(S, o); updateFx(fdt, !!o.rm);
    } catch (e) { KP.err = String(e && e.stack || e).slice(0, 400); }
  };
  KP.installed = true;
}
})();
