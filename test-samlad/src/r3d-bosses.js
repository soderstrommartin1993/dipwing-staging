/* ============================================================
   DIPWING — src/r3d-bosses.js (v2 Premium Sculpted Edition)
   Sculpted, high-detail 3D models for all 10 bosses (5 main + 5 minibosses),
   volumetric themed 3D attack effects (water cascades, twisted vines, blazing
   fire columns, crystal icicles, arcane rune beams), and cosmetic Boss-Set 3D
   crowns + full-set glow.
   Pure visual presentation: NO simulation, NO collision, NO RNG ownership.
   ============================================================ */
(function () {
"use strict";
const T = window.THREE_R3D || window.THREE;
const Reg = window.DipwingBossRenderRegistry;
if (!T || !Reg) return;

const K = (window.Render3D && window.Render3D.K) || 0.14;
const KX = (window.Render3D && window.Render3D.KX) || 0.12;

const GEO = {
  sph: new T.SphereGeometry(1, 16, 12),
  sphLo: new T.SphereGeometry(1, 10, 8),
  ico: T.IcosahedronGeometry ? new T.IcosahedronGeometry(1, 0) : new T.SphereGeometry(1, 6, 4),
  ico1: T.IcosahedronGeometry ? new T.IcosahedronGeometry(1, 1) : new T.SphereGeometry(1, 10, 8),
  oct: T.OctahedronGeometry ? new T.OctahedronGeometry(1, 0) : new T.SphereGeometry(1, 4, 3),
  box: new T.BoxGeometry(1, 1, 1),
  cone4: new T.ConeGeometry(1, 1, 4),
  cone6: new T.ConeGeometry(1, 1, 6),
  cone8: new T.ConeGeometry(1, 1, 8),
  cyl6: new T.CylinderGeometry(1, 1, 1, 6),
  cyl8: new T.CylinderGeometry(0.85, 1, 1, 8),
  cylTaper: new T.CylinderGeometry(0.65, 1, 1, 10),
  cylOpen: new T.CylinderGeometry(0.92, 1.0, 1, 10, 1, true),
  torus: T.TorusGeometry ? new T.TorusGeometry(1, 0.15, 8, 22) : new T.CylinderGeometry(1, 1, 0.25, 16, 1, true),
  torusThin: T.TorusGeometry ? new T.TorusGeometry(1, 0.09, 6, 24) : new T.CylinderGeometry(1, 1, 0.16, 16, 1, true),
  plane: new T.PlaneGeometry(1, 1)
};

const MAT_CACHE = Object.create(null);
function lam(col, extra) {
  if (!extra) {
    const k = "L:" + col;
    if (!MAT_CACHE[k]) MAT_CACHE[k] = new T.MeshLambertMaterial({ color: new T.Color(col), flatShading: true });
    return MAT_CACHE[k];
  }
  const opts = Object.assign({ color: new T.Color(col), flatShading: true }, extra);
  if (opts.emissive && typeof opts.emissive === "string") opts.emissive = new T.Color(opts.emissive);
  return new T.MeshLambertMaterial(opts);
}
function bas(col, extra) {
  if (!extra) {
    const k = "B:" + col;
    if (!MAT_CACHE[k]) MAT_CACHE[k] = new T.MeshBasicMaterial({ color: new T.Color(col) });
    return MAT_CACHE[k];
  }
  return new T.MeshBasicMaterial(Object.assign({ color: new T.Color(col) }, extra));
}
function mesh(geo, mat, sx, sy, sz, px, py, pz, rx, ry, rz) {
  const m = new T.Mesh(geo, mat);
  if (sx != null) m.scale.set(sx, sy != null ? sy : sx, sz != null ? sz : sx);
  if (px != null) m.position.set(px, py || 0, pz || 0);
  if (rx != null) m.rotation.set(rx, ry || 0, rz || 0);
  return m;
}

/* Helper: build a layered, curved avian/dragon wing (inner + outer articulated panels + primary feathers) */
function makeArticulatedWing(cfg) {
  const shoulder = new T.Group();
  const side = cfg.side || 1; // +1 = front/camera-facing wing, -1 = far wing
  const innerLen = cfg.innerLen || 42;
  const outerLen = cfg.outerLen || 48;
  const chord = cfg.chord || 20;
  const cMain = lam(cfg.cMain || "#d9532f", cfg.emissive ? { emissive: cfg.emissive, emissiveIntensity: 0.25 } : null);
  const cMid = lam(cfg.cMid || "#ff8f2b", cfg.emissive ? { emissive: cfg.emissive, emissiveIntensity: 0.35 } : null);
  const cTip = cfg.glowTip ? bas(cfg.cTip || "#fff099") : lam(cfg.cTip || "#ffd54f");

  // Leading edge spar + inner wing covert
  shoulder.add(mesh(GEO.sph, cMain, chord * 0.55, chord * 0.28, innerLen * 0.55, 0, 0, side * innerLen * 0.45));
  shoulder.add(mesh(GEO.cyl6, cMid, 3.6, innerLen, 3.6, -chord * 0.28, 1.5, side * innerLen * 0.48, Math.PI / 2, 0, 0));

  // Secondary feathers on inner panel
  const nInner = cfg.nInner || 4;
  for (let i = 0; i < nInner; i++) {
    const f = i / Math.max(1, nInner - 1);
    const zPos = side * (innerLen * 0.18 + f * innerLen * 0.78);
    const len = chord * (1.05 + f * 0.35);
    shoulder.add(mesh(GEO.cone6, i % 2 ? cMid : cMain, 5.5, len, 2.2, chord * 0.42, -1.2, zPos, 0, 0, -Math.PI / 2 + 0.14));
  }

  // Articulated elbow joint for outer wing + primary feathers
  const elbow = new T.Group();
  elbow.position.set(0, 0, side * innerLen);
  shoulder.add(elbow);
  elbow.add(mesh(GEO.sph, cMid, chord * 0.42, chord * 0.22, outerLen * 0.48, 0, 0, side * outerLen * 0.38));

  const nOuter = cfg.nOuter || 5;
  for (let i = 0; i < nOuter; i++) {
    const f = i / Math.max(1, nOuter - 1);
    const zPos = side * (outerLen * 0.12 + f * outerLen * 0.85);
    const len = chord * (1.35 - f * 0.32);
    const mat = i >= nOuter - 2 ? cTip : cMid;
    elbow.add(mesh(GEO.cone6, mat, 5.2 - f * 1.3, len, 1.8, chord * (0.45 - f * 0.15), -0.5, zPos, 0, side * (0.12 + f * 0.28), -Math.PI / 2 + 0.1));
  }
  return { shoulder, elbow };
}

/* ---------- 1. Sommaräng Main Boss: Ålmor — Tidvattenväktaren (nv 40) ---------- */
function buildAlmor() {
  const root = new T.Group();
  const body = [];
  const dorsalMat1 = lam("#1f8a88");
  const dorsalMat2 = lam("#2eb8ab");
  const bellyMat = lam("#b8fae5");
  const goldMat = lam("#f6cb65", { emissive: "#b87a14", emissiveIntensity: 0.2 });
  const coralMat = lam("#ff7d6b", { emissive: "#a82820", emissiveIntensity: 0.18 });
  const finMat = lam("#5cead4", { emissive: "#1c7a72", emissiveIntensity: 0.22 });
  const sprayMat = bas("#d8fbff", { transparent: true, opacity: 0.78 });

  // 16 sculpted sinuous sea-dragon segments
  for (let i = 0; i < 16; i++) {
    const f = i / 15;
    const r = 24 * (1 - f * 0.64);
    const seg = new T.Group();
    // Main armored trunk + glowing aqua belly
    seg.add(mesh(GEO.sph, i % 2 ? dorsalMat1 : dorsalMat2, r * 1.25, r * 0.92, r * 0.98));
    seg.add(mesh(GEO.sph, bellyMat, r * 0.95, r * 0.52, r * 0.78, 0, -r * 0.42, 0));
    // Side scale plates
    if (i < 13) {
      seg.add(mesh(GEO.oct, dorsalMat1, r * 0.48, r * 0.36, r * 0.32, 0, r * 0.12, r * 0.85));
      seg.add(mesh(GEO.oct, dorsalMat1, r * 0.48, r * 0.36, r * 0.32, 0, r * 0.12, -r * 0.85));
      // Swept dorsal fin sail with gold ridge
      const finH = r * (1.25 - f * 0.3);
      seg.add(mesh(GEO.cone4, i % 3 === 0 ? goldMat : finMat, r * 0.36, finH, r * 0.24, 2, r * 0.98, 0, 0, 0, -0.34));
    }
    root.add(seg);
    body.push(seg);
  }

  // Grand sculpted sea-dragon head (facing -X, angled slightly toward camera)
  const head = new T.Group();
  root.add(head);
  // Cranium + sculpted brow ridges
  head.add(mesh(GEO.sph, dorsalMat2, 34, 25, 24, 0, 2, 0));
  head.add(mesh(GEO.sph, dorsalMat1, 24, 15, 20, -24, 3, 0)); // upper snout
  head.add(mesh(GEO.box, dorsalMat1, 16, 7, 22, -16, 13, 0, 0, 0, 0.22)); // brow ridge
  // Cheek armor & gill frills
  for (const s of [-1, 1]) {
    head.add(mesh(GEO.cone6, finMat, 9, 28, 4.5, 16, 4, s * 22, s * 0.5, 0, -0.65));
    head.add(mesh(GEO.cone6, coralMat, 6.5, 22, 3.5, 22, -4, s * 20, s * 0.55, 0, -0.85));
    // Glowing dragon eyes with dark vertical slit pupils
    head.add(mesh(GEO.sphLo, bas("#fff4b8"), 6.5, 7.2, 4.8, -14, 9, s * 17));
    head.add(mesh(GEO.sphLo, bas("#102930"), 2.6, 5.2, 2.2, -17, 9, s * 20.6));
    // Long flowing sea-dragon whiskers
    head.add(mesh(GEO.cyl6, goldMat, 1.8, 34, 1.8, -30, -4, s * 13, s * 0.4, 0, 0.85));
  }
  // Regal coral-and-gold fan crown (5 fluted spikes)
  for (let i = -2; i <= 2; i++) {
    const h = 32 - Math.abs(i) * 5;
    head.add(mesh(GEO.cone6, Math.abs(i) === 0 ? goldMat : coralMat, 5.5, h, 4.5, 10 + Math.abs(i) * 4, 24 - Math.abs(i) * 2, i * 8, i * 0.22, 0, -0.45));
  }
  // Articulated hinged lower jaw with sharp fangs
  const jaw = new T.Group();
  jaw.position.set(-8, -10, 0);
  head.add(jaw);
  jaw.add(mesh(GEO.sph, bellyMat, 24, 9, 17, -14, -2, 0));
  for (const s of [-1, 1]) {
    jaw.add(mesh(GEO.cone4, bas("#ffffff"), 2.4, 8, 2.4, -28, 4, s * 9));
    jaw.add(mesh(GEO.cone4, bas("#ffffff"), 2.0, 6.5, 2.0, -20, 4, s * 11));
  }

  // Paired rowing pectoral paddle-fins
  const finL = mesh(GEO.cone6, finMat, 12, 44, 4, 0, -14, 0, 0.3, 0, 0.85);
  const finR = mesh(GEO.cone6, finMat, 12, 44, 4, 0, -14, 0, -0.3, 0, 0.85);
  const finLPiv = new T.Group(), finRPiv = new T.Group();
  finLPiv.add(finL); finRPiv.add(finR);
  root.add(finLPiv, finRPiv);

  // Forked tail fluke + water spray droplets
  const tail = new T.Group();
  tail.add(mesh(GEO.cone6, finMat, 11, 36, 4, 14, 12, 0, 0, 0, -0.8));
  tail.add(mesh(GEO.cone6, goldMat, 9, 30, 3.5, 12, -10, 0, 0, 0, -2.3));
  root.add(tail);

  const sprays = [];
  for (let i = 0; i < 6; i++) {
    const sp = mesh(GEO.sphLo, sprayMat, 4.5, 4.5, 4.5);
    root.add(sp);
    sprays.push(sp);
  }

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 328 + inhale * 14, gy = 368 + tideLift + Math.sin(t * 1.4) * 16;
      head.position.set(gx - dx, -gy + dy, z + 10);
      head.rotation.set(0, 0.24, Math.sin(t * 1.8) * 0.08 + inhale * 0.14);
      head.scale.setScalar(1 + inhale * 0.1);
      jaw.rotation.z = 0.08 + inhale * 0.42 + Math.abs(Math.sin(t * 2.2)) * 0.08;

      for (let i = 0; i < body.length; i++) {
        const lag = i * 0.32;
        const sx = gx + 30 + i * 16 + Math.cos(t * 1.6 - lag) * (10 + i * 1.2);
        const sy = gy + Math.sin(t * 2.3 - lag) * (28 + i * 1.8) + i * 2.2;
        const sz = z - 8 - i * 4 + Math.sin(t * 1.9 - lag) * 16;
        body[i].position.set(sx - dx, -sy + dy, sz);
        body[i].rotation.z = Math.cos(t * 2.3 - lag) * 0.22;
        if (i === 1) {
          finLPiv.position.set(sx - dx, -(sy + 8) + dy, sz + 18);
          finRPiv.position.set(sx - dx, -(sy + 8) + dy, sz - 18);
          const row = Math.sin(t * 3.1) * 0.42;
          finLPiv.rotation.set(0.35 + row, 0, -0.3 + row * 0.4);
          finRPiv.rotation.set(-0.35 - row, 0, -0.3 + row * 0.4);
        }
        if (i === body.length - 1) {
          tail.position.set(sx + 10 - dx, -sy + dy, sz);
          tail.rotation.set(0, Math.sin(t * 4.4) * 0.35, Math.cos(t * 2.3 - lag) * 0.25);
        }
      }
      for (let i = 0; i < sprays.length; i++) {
        const a = t * 2.6 + i * 1.05;
        const p = (a % 1);
        sprays[i].position.set(gx - 22 + Math.cos(a * 2) * 28 - dx, -(gy + 20 - p * 54) + dy, z + 20 + Math.sin(a * 3) * 12);
        sprays[i].scale.setScalar((1 - p) * 5.2 + 1.2);
      }
    }
  };
}

/* ---------- 2. Sommaräng Miniboss: Kvarngäddan (nv 20) ---------- */
function buildMeadowMini() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const scaleDark = lam("#2a6b60");
  const scaleMid = lam("#469a88");
  const belly = lam("#d9f2dd");
  const brass = lam("#d8a84a", { emissive: "#785310", emissiveIntensity: 0.18 });
  const finMat = lam("#67ccb4");

  // Torpedo pike body + armored dorsal brass plates
  body.add(mesh(GEO.sph, scaleDark, 56, 26, 24));
  body.add(mesh(GEO.sph, belly, 44, 15, 19, -4, -12, 0));
  for (let i = 0; i < 4; i++) {
    body.add(mesh(GEO.oct, brass, 11, 7, 15, -18 + i * 15, 22, 0));
  }
  // Fierce pike snout + protruding armored underbite jaw
  body.add(mesh(GEO.sph, scaleMid, 30, 14, 18, -46, 2, 0));
  const jaw = new T.Group();
  jaw.position.set(-34, -8, 0);
  body.add(jaw);
  jaw.add(mesh(GEO.sph, belly, 28, 9, 16, -16, -2, 0));
  for (let i = 0; i < 4; i++) {
    jaw.add(mesh(GEO.cone4, bas("#ffffff"), 2.2, 7.5, 2.2, -36 + i * 7, 4, 9));
    jaw.add(mesh(GEO.cone4, bas("#ffffff"), 2.2, 7.5, 2.2, -36 + i * 7, 4, -9));
  }
  // Gill plates, amber predator eyes, spiky dorsal fin, pectoral fins
  for (const s of [-1, 1]) {
    body.add(mesh(GEO.box, brass, 6, 24, 5, -22, -1, s * 22, 0, 0, -0.25));
    body.add(mesh(GEO.sphLo, bas("#ffe066"), 6.2, 6.2, 4.2, -44, 9, s * 14));
    body.add(mesh(GEO.sphLo, bas("#161d24"), 2.6, 4.2, 2.2, -47, 9, s * 17.5));
    body.add(mesh(GEO.cone6, finMat, 9, 28, 3.5, -6, -18, s * 18, s * 0.65, 0, 0.7));
  }
  for (let i = 0; i < 5; i++) {
    body.add(mesh(GEO.cone4, i % 2 ? brass : finMat, 4.5, 22 - i * 1.6, 3, -6 + i * 11, 28, 0, 0, 0, -0.45));
  }

  // Swishing articulated forked tail
  const tail = new T.Group();
  tail.position.set(52, 0, 0);
  body.add(tail);
  tail.add(mesh(GEO.sph, scaleMid, 18, 12, 10, 10, 0, 0));
  tail.add(mesh(GEO.cone6, finMat, 11, 36, 4, 28, 14, 0, 0, 0, -0.75));
  tail.add(mesh(GEO.cone6, finMat, 11, 36, 4, 28, -14, 0, 0, 0, -2.4));

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 342 + inhale * 16, gy = 360 + tideLift + Math.sin(t * 2.1) * 20;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.24, Math.sin(t * 2.1) * 0.1 + inhale * 0.12);
      body.scale.setScalar(1 + inhale * 0.1);
      tail.rotation.y = Math.sin(t * 6.5) * 0.45;
      jaw.rotation.z = 0.06 + inhale * 0.35 + Math.abs(Math.sin(t * 3.1)) * 0.08;
    }
  };
}

/* ---------- 3. Tropik Miniboss: Palmgripen (nv 20) ---------- */
function buildTropicMini() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const plumDark = lam("#1b7a4b");
  const plumBright = lam("#34c96e");
  const chestGold = lam("#ffcb47", { emissive: "#946200", emissiveIntensity: 0.15 });
  const crimson = lam("#ff5b3b");

  // Sculpted raptor-toucan torso & head
  body.add(mesh(GEO.sph, plumDark, 30, 24, 22));
  body.add(mesh(GEO.sph, chestGold, 22, 18, 18, -10, -4, 0));
  body.add(mesh(GEO.sph, plumBright, 19, 17, 17, -24, 14, 0));
  // Bold curved toucan-griffin beak
  body.add(mesh(GEO.cone6, chestGold, 9.5, 34, 8, -46, 13, 0, 0, 0, Math.PI / 2 + 0.18));
  body.add(mesh(GEO.cone6, crimson, 6.2, 14, 5.5, -58, 10, 0, 0, 0, Math.PI / 2 + 0.3));
  // Regal feather crown
  for (let i = 0; i < 4; i++) {
    body.add(mesh(GEO.cone4, i % 2 ? crimson : chestGold, 4.2, 22 - i * 2, 3, -16 + i * 7, 30 - i * 2, 0, 0, 0, -0.45 - i * 0.12));
  }
  for (const s of [-1, 1]) {
    body.add(mesh(GEO.sphLo, bas("#fff8c2"), 5.5, 5.8, 4, -30, 18, s * 13));
    body.add(mesh(GEO.sphLo, bas("#131a18"), 2.4, 3.6, 2, -32.5, 18, s * 16));
    // Tucked golden talons
    body.add(mesh(GEO.cone4, chestGold, 4, 14, 4, -4, -24, s * 9, 0, 0, 2.7));
  }
  // Streaming tropical tail plumes
  for (let i = -1; i <= 1; i++) {
    body.add(mesh(GEO.cone6, i === 0 ? crimson : plumBright, 6, 42, 2.5, 34, -4 + i * 7, i * 6, 0, 0, -Math.PI / 2 - 0.18));
  }

  const wingL = makeArticulatedWing({ side: 1, innerLen: 36, outerLen: 42, chord: 18, cMain: "#1c8a52", cMid: "#3bd974", cTip: "#ffd54f" });
  const wingR = makeArticulatedWing({ side: -1, innerLen: 36, outerLen: 42, chord: 18, cMain: "#1c8a52", cMid: "#3bd974", cTip: "#ffd54f" });
  wingL.shoulder.position.set(-2, 8, 15);
  wingR.shoulder.position.set(-2, 8, -15);
  body.add(wingL.shoulder, wingR.shoulder);

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 340 + inhale * 14, gy = 346 + tideLift + Math.sin(t * 2.4) * 22;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.28, Math.sin(t * 2.4) * 0.1 + inhale * 0.1);
      body.scale.setScalar(1 + inhale * 0.1);
      const flap = Math.sin(t * 5.8) * 0.55;
      wingL.shoulder.rotation.set(0.75 + flap, -0.45, -0.35);
      wingL.elbow.rotation.x = 0.25 + Math.sin(t * 5.8 - 0.6) * 0.42;
      wingR.shoulder.rotation.set(-0.75 - flap, 0.45, -0.35);
      wingR.elbow.rotation.x = -0.25 - Math.sin(t * 5.8 - 0.6) * 0.42;
    }
  };
}

/* ---------- 4. Tropik Main Boss: Koralia — Djungelns hjärta (nv 40) ---------- */
function buildTropicBoss() {
  const root = new T.Group();
  const core = new T.Group();
  root.add(core);
  const jadeDark = lam("#196b4e");
  const jadeMid = lam("#2ea877");
  const stoneMat = lam("#4f6861");
  const goldMat = lam("#f5c64f", { emissive: "#9c6d12", emissiveIntensity: 0.22 });
  const leafDark = lam("#1b9146");
  const leafLight = lam("#56e068");
  const emGlow = bas("#78ffbe");

  // Tall sculpted Mayan jade-and-gold guardian totem mask
  core.add(mesh(GEO.box, jadeDark, 46, 68, 36));
  core.add(mesh(GEO.box, goldMat, 50, 10, 40, 0, 26, 0)); // ornate brow band
  core.add(mesh(GEO.box, goldMat, 48, 8, 38, 0, -24, 0)); // golden chin bar
  core.add(mesh(GEO.box, jadeMid, 12, 26, 12, -22, 2, 0)); // carved nose bridge
  // Cheek & temple reliefs
  for (const s of [-1, 1]) {
    core.add(mesh(GEO.box, goldMat, 10, 32, 8, -16, -2, s * 18));
    core.add(mesh(GEO.box, stoneMat, 28, 12, 8, 4, -14, s * 20));
    // Intense glowing emerald eyes
    core.add(mesh(GEO.oct, emGlow, 7.5, 5.5, 6.5, -24, 12, s * 12));
    core.add(mesh(GEO.box, goldMat, 4, 3, 14, -23, 19, s * 12)); // carved eyebrow
  }
  // Radiant emerald heart crystal in chest/forehead
  const heartGem = mesh(GEO.oct, emGlow, 11, 16, 11, -24, -11, 0);
  core.add(heartGem);
  // Central temple crest spire
  core.add(mesh(GEO.cone6, goldMat, 14, 34, 12, 0, 48, 0));
  core.add(mesh(GEO.oct, emGlow, 8, 14, 8, 0, 62, 0));

  // Lush radial headdress crown of 10 curved palm & fern fronds + gold plumes
  for (let i = 0; i < 10; i++) {
    const a = -1.25 + (i / 9) * 2.5;
    const frond = new T.Group();
    frond.position.set(4, 30, Math.sin(a) * 18);
    frond.rotation.set(a * 0.9, 0, -0.35 - Math.abs(a) * 0.15);
    frond.add(mesh(GEO.cone6, i % 2 ? leafLight : leafDark, 8.5, 48, 2.6, 0, 24, 0));
    if (i % 3 === 0) frond.add(mesh(GEO.cone4, goldMat, 4.5, 34, 2.5, -2, 18, 0));
    core.add(frond);
  }

  // Hanging temple vines below totem
  const vines = [];
  for (let i = -2; i <= 2; i++) {
    const v = mesh(GEO.cyl6, i % 2 ? leafDark : leafLight, 2.4, 36 + Math.abs(i) * 6, 2.4, i * 6, -50, i * 8);
    core.add(v);
    vines.push(v);
  }

  // Orbiting ancient golden totem ring
  const totemRing = mesh(GEO.torusThin, goldMat, 56, 56, 12);
  core.add(totemRing);

  // Two floating articulated stone-and-jade guardian arms/hands with glowing runes
  const arms = [];
  for (const s of [-1, 1]) {
    const arm = new T.Group();
    arm.add(mesh(GEO.box, stoneMat, 22, 24, 18));
    arm.add(mesh(GEO.box, goldMat, 25, 6, 20, 0, 8, 0));
    arm.add(mesh(GEO.oct, emGlow, 7, 10, 7, -11, 0, 0));
    // Sculpted stone fingers
    for (let f = -1; f <= 1; f++) {
      arm.add(mesh(GEO.box, jadeMid, 12, 5, 5, -16, f * 7, 0));
    }
    root.add(arm);
    arms.push({ g: arm, side: s });
  }

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 338 + inhale * 12, gy = 358 + tideLift + Math.sin(t * 1.35) * 14;
      core.position.set(gx - dx, -gy + dy, z);
      core.rotation.set(0, 0.25 + Math.sin(t * 1.1) * 0.08, Math.sin(t * 1.3) * 0.05);
      core.scale.setScalar(1 + inhale * 0.11);
      heartGem.rotation.y = t * 2.2;
      heartGem.scale.setScalar(1 + Math.sin(t * 4.0) * 0.14 + inhale * 0.25);
      totemRing.rotation.set(Math.PI / 2 + Math.sin(t * 1.1) * 0.25, t * 0.7, t * 0.4);
      for (let i = 0; i < vines.length; i++) {
        vines[i].rotation.z = Math.sin(t * 2.2 + i) * 0.18;
      }
      for (const a of arms) {
        const lift = Math.sin(t * 2.1 + a.side * 1.2) * 26 + inhale * 18;
        a.g.position.set(gx - 34 + Math.cos(t * 1.8 + a.side) * 10 - dx, -(gy + a.side * 42 - lift) + dy, z + a.side * 44);
        a.g.rotation.set(0, 0.25, Math.sin(t * 2.1 + a.side) * 0.22);
      }
    }
  };
}

/* ---------- 5. Solnedgång Miniboss: Klippfalken (nv 20) ---------- */
function buildSunsetMini() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const slate = lam("#3d2d3b");
  const copper = lam("#c95a2b");
  const chest = lam("#f5b971");
  const gold = lam("#ffd24d");

  // Sleek aerodynamic cliff falcon
  body.add(mesh(GEO.sph, slate, 36, 18, 17));
  body.add(mesh(GEO.sph, chest, 26, 13, 14, -8, -5, 0));
  body.add(mesh(GEO.sph, copper, 16, 14, 14, -30, 8, 0));
  // Sharp hooked falcon beak + fierce crest
  body.add(mesh(GEO.cone4, gold, 6, 18, 5, -45, 5, 0, 0, 0, Math.PI / 2 + 0.35));
  body.add(mesh(GEO.cone4, slate, 5, 16, 4, -22, 19, 0, 0, 0, -0.7));
  for (const s of [-1, 1]) {
    body.add(mesh(GEO.sphLo, bas("#ffe45c"), 4.8, 4.8, 3.6, -34, 11, s * 11));
    body.add(mesh(GEO.sphLo, bas("#1a1014"), 2.1, 3.2, 2, -36, 11, s * 13.8));
    body.add(mesh(GEO.cone4, gold, 3.6, 13, 3.6, -6, -18, s * 8, 0, 0, 2.5));
  }
  // Fanned falcon tail
  for (let i = -2; i <= 2; i++) {
    body.add(mesh(GEO.cone6, i % 2 ? copper : slate, 5, 36, 2, 38, -2 + i * 3, i * 5, 0, i * 0.14, -Math.PI / 2));
  }

  const wingL = makeArticulatedWing({ side: 1, innerLen: 42, outerLen: 50, chord: 17, cMain: "#3d2d3b", cMid: "#c95a2b", cTip: "#ffbe4f" });
  const wingR = makeArticulatedWing({ side: -1, innerLen: 42, outerLen: 50, chord: 17, cMain: "#3d2d3b", cMid: "#c95a2b", cTip: "#ffbe4f" });
  wingL.shoulder.position.set(-4, 6, 13);
  wingR.shoulder.position.set(-4, 6, -13);
  body.add(wingL.shoulder, wingR.shoulder);

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 342 + inhale * 16, gy = 340 + tideLift + Math.sin(t * 2.7) * 24;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.25, Math.sin(t * 2.7) * 0.14 - inhale * 0.12);
      body.scale.setScalar(1 + inhale * 0.09);
      const flap = Math.sin(t * 6.4) * 0.55;
      wingL.shoulder.rotation.set(0.78 + flap, -0.45, -0.3);
      wingL.elbow.rotation.x = 0.25 + Math.sin(t * 6.4 - 0.6) * 0.45;
      wingR.shoulder.rotation.set(-0.78 - flap, 0.45, -0.3);
      wingR.elbow.rotation.x = -0.25 - Math.sin(t * 6.4 - 0.6) * 0.45;
    }
  };
}

/* ---------- 6. Solnedgång Main Boss: Solvik — Solglödsväktaren (nv 40) ---------- */
function buildSunsetBoss() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const crimson = lam("#b8291e", { emissive: "#5e0e08", emissiveIntensity: 0.28 });
  const flameOrange = lam("#ff6a1a", { emissive: "#c93800", emissiveIntensity: 0.35 });
  const goldArmor = lam("#ffd04d", { emissive: "#b87400", emissiveIntensity: 0.3 });
  const sunCore = bas("#fff8cc");

  // Majestic phoenix torso with armored gold breastplate & molten solar core
  body.add(mesh(GEO.sph, crimson, 38, 32, 28));
  body.add(mesh(GEO.ico, goldArmor, 26, 26, 22, -16, -2, 0));
  const coreOrb = mesh(GEO.sphLo, sunCore, 15, 16, 15, -24, -2, 0);
  body.add(coreOrb);

  // Sculpted phoenix head, curved golden beak & blazing solar crown
  const head = new T.Group();
  head.position.set(-28, 28, 0);
  body.add(head);
  head.add(mesh(GEO.sph, flameOrange, 20, 18, 17));
  head.add(mesh(GEO.cone6, goldArmor, 7.5, 24, 6.5, -22, -2, 0, 0, 0, Math.PI / 2 + 0.3));
  // 7-point blazing solar crest crown
  for (let i = -3; i <= 3; i++) {
    const h = 34 - Math.abs(i) * 5;
    head.add(mesh(GEO.cone4, Math.abs(i) <= 1 ? sunCore : goldArmor, 4.5, h, 3.2, 6 + Math.abs(i) * 3, 20 - Math.abs(i) * 2, i * 6, i * 0.2, 0, -0.55));
  }
  for (const s of [-1, 1]) {
    head.add(mesh(GEO.sphLo, sunCore, 5.2, 5.6, 3.8, -10, 4, s * 13));
    head.add(mesh(GEO.sphLo, bas("#591000"), 2.1, 3.4, 2, -12, 4, s * 16));
  }

  // Huge articulated flaming phoenix wings
  const wingL = makeArticulatedWing({ side: 1, innerLen: 52, outerLen: 64, chord: 26, cMain: "#b8291e", cMid: "#ff721c", cTip: "#fff099", emissive: "#b83200", glowTip: true, nInner: 5, nOuter: 6 });
  const wingR = makeArticulatedWing({ side: -1, innerLen: 52, outerLen: 64, chord: 26, cMain: "#b8291e", cMid: "#ff721c", cTip: "#fff099", emissive: "#b83200", glowTip: true, nInner: 5, nOuter: 6 });
  wingL.shoulder.position.set(0, 10, 20);
  wingR.shoulder.position.set(0, 10, -20);
  body.add(wingL.shoulder, wingR.shoulder);

  // Cascading 5-ribbon phoenix flame tail
  const tailPlumes = [];
  for (let i = -2; i <= 2; i++) {
    const p = new T.Group();
    p.position.set(30, -8 + i * 7, i * 7);
    p.add(mesh(GEO.cone6, i === 0 ? goldArmor : (i % 2 ? flameOrange : crimson), 7.5, 62 - Math.abs(i) * 8, 3, 28, -4, 0, 0, 0, -Math.PI / 2 - 0.15));
    body.add(p);
    tailPlumes.push(p);
  }

  // Orbiting solar halo ring + rising ember sparks
  const halo = mesh(GEO.torusThin, bas("#ffd966", { transparent: true, opacity: 0.72 }), 48, 48, 8, 12, 16, 0);
  body.add(halo);
  const embers = [];
  for (let i = 0; i < 8; i++) {
    const em = mesh(GEO.oct, i % 2 ? sunCore : flameOrange, 4.5, 6.5, 4.5);
    root.add(em);
    embers.push(em);
  }

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 336 + inhale * 14, gy = 352 + tideLift + Math.sin(t * 1.65) * 18;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.28, Math.sin(t * 1.65) * 0.08 + inhale * 0.1);
      body.scale.setScalar(1 + inhale * 0.11);
      coreOrb.scale.setScalar(1 + Math.sin(t * 5.0) * 0.14 + inhale * 0.25);
      halo.rotation.z = t * 1.3;
      const flap = Math.sin(t * 4.2) * 0.52;
      wingL.shoulder.rotation.set(0.88 + flap, -0.52, -0.32);
      wingL.elbow.rotation.x = 0.28 + Math.sin(t * 4.2 - 0.65) * 0.42;
      wingR.shoulder.rotation.set(-0.88 - flap, 0.52, -0.32);
      wingR.elbow.rotation.x = -0.28 - Math.sin(t * 4.2 - 0.65) * 0.42;
      for (let i = 0; i < tailPlumes.length; i++) {
        tailPlumes[i].rotation.z = Math.sin(t * 3.8 + i * 0.6) * 0.18;
      }
      for (let i = 0; i < embers.length; i++) {
        const a = t * 1.9 + i * 0.785;
        const rise = (t * 0.9 + i * 0.19) % 1;
        embers[i].position.set(gx + Math.cos(a) * 58 - dx, -(gy + 40 - rise * 120) + dy, z + Math.sin(a) * 34);
        embers[i].rotation.y = a * 2;
        embers[i].scale.setScalar((1 - rise) * 4.8 + 1.4);
      }
    }
  };
}

/* ---------- 7. Vinter Miniboss: Rimuggla (nv 20) ---------- */
function buildWinterMini() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const snowWhite = lam("#eef7ff");
  const silverGrey = lam("#a9c4dc");
  const slateBar = lam("#4a647d");
  const iceBlue = lam("#8ce4ff", { emissive: "#2878a8", emissiveIntensity: 0.2 });

  // Stately plump snowy owl torso & head
  body.add(mesh(GEO.sph, snowWhite, 30, 36, 26));
  body.add(mesh(GEO.sph, silverGrey, 28, 22, 24, 6, 4, 0));
  // Winter barring flecks on chest
  for (let i = 0; i < 3; i++) {
    body.add(mesh(GEO.box, slateBar, 4, 3.5, 18 - i * 3, -27, -4 - i * 9, 0));
  }
  // Distinct owl head + facial disc + prominent feathered ear tufts
  body.add(mesh(GEO.sph, snowWhite, 22, 21, 22, -8, 32, 0));
  body.add(mesh(GEO.sph, silverGrey, 18, 17, 19, -15, 31, 0)); // facial disc
  body.add(mesh(GEO.cone4, lam("#232d3b"), 5.5, 14, 5, -28, 28, 0, 0, 0, Math.PI / 2 + 0.45)); // curved beak
  for (const s of [-1, 1]) {
    // Prominent ear tufts
    body.add(mesh(GEO.cone4, slateBar, 5.5, 22, 4, -4, 52, s * 13, s * 0.35, 0, -0.25));
    body.add(mesh(GEO.cone4, snowWhite, 4, 18, 3.5, -7, 50, s * 11, s * 0.3, 0, -0.2));
    // Huge luminous amber owl eyes
    body.add(mesh(GEO.sphLo, bas("#ffbe33"), 7.2, 7.6, 4.6, -24, 34, s * 10));
    body.add(mesh(GEO.sphLo, bas("#131820"), 3.6, 4.8, 2.5, -27.2, 34, s * 12));
    // Feathered frost talons
    body.add(mesh(GEO.cone4, iceBlue, 5, 14, 5, -8, -34, s * 10, 0, 0, 2.9));
  }

  const wingL = makeArticulatedWing({ side: 1, innerLen: 40, outerLen: 46, chord: 22, cMain: "#dceeff", cMid: "#9fc3e0", cTip: "#557491" });
  const wingR = makeArticulatedWing({ side: -1, innerLen: 40, outerLen: 46, chord: 22, cMain: "#dceeff", cMid: "#9fc3e0", cTip: "#557491" });
  wingL.shoulder.position.set(2, 12, 18);
  wingR.shoulder.position.set(2, 12, -18);
  body.add(wingL.shoulder, wingR.shoulder);

  const frostRing = mesh(GEO.torusThin, bas("#bceeff", { transparent: true, opacity: 0.55 }), 38, 38, 6, 0, -34, 0, Math.PI / 2, 0, 0);
  body.add(frostRing);

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 342 + inhale * 12, gy = 346 + tideLift + Math.sin(t * 2.0) * 18;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.28, Math.sin(t * 2.0) * 0.08);
      body.scale.setScalar(1 + inhale * 0.09);
      frostRing.rotation.z = t * 1.4;
      const flap = Math.sin(t * 4.8) * 0.48;
      wingL.shoulder.rotation.set(0.75 + flap, -0.45, -0.28);
      wingL.elbow.rotation.x = 0.22 + Math.sin(t * 4.8 - 0.6) * 0.38;
      wingR.shoulder.rotation.set(-0.75 - flap, 0.45, -0.28);
      wingR.elbow.rotation.x = -0.22 - Math.sin(t * 4.8 - 0.6) * 0.38;
    }
  };
}

/* ---------- 8. Vinter Main Boss: Borealis — Frostväktaren (nv 40) ---------- */
function buildWinterBoss() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const iceDark = lam("#2a6ea8", { emissive: "#0c2b4a", emissiveIntensity: 0.22 });
  const iceMid = lam("#5cc4f5", { emissive: "#1c5a8a", emissiveIntensity: 0.24 });
  const iceBright = lam("#c8f4ff", { emissive: "#4898c8", emissiveIntensity: 0.28 });
  const auroraMint = bas("#7bffdf", { transparent: true, opacity: 0.85 });
  const auroraCore = bas("#e8ffff");

  // Armored faceted ice-dragon torso & chestplate
  body.add(mesh(GEO.ico, iceDark, 38, 42, 30));
  body.add(mesh(GEO.oct, iceMid, 28, 32, 24, -14, 0, 0));
  const heartCrystal = mesh(GEO.oct, auroraMint, 14, 22, 12, -26, 2, 0);
  body.add(heartCrystal);

  // Sculpted crystalline ice-dragon head with swept crystal antlers & hinged frost jaw
  const head = new T.Group();
  head.position.set(-26, 34, 0);
  body.add(head);
  head.add(mesh(GEO.ico, iceMid, 24, 19, 20));
  head.add(mesh(GEO.cone6, iceBright, 12, 30, 11, -24, 0, 0, 0, 0, Math.PI / 2 + 0.12)); // sharp dragon snout
  const jaw = new T.Group();
  jaw.position.set(-10, -10, 0);
  head.add(jaw);
  jaw.add(mesh(GEO.cone6, iceDark, 9, 24, 9, -14, -2, 0, 0, 0, Math.PI / 2 - 0.1));
  for (const s of [-1, 1]) {
    // Swept jagged crystal horns / antlers
    head.add(mesh(GEO.cone6, iceBright, 6.5, 44, 6, 12, 24, s * 14, s * 0.35, 0, -0.75));
    head.add(mesh(GEO.cone4, auroraMint, 4, 22, 4, 18, 36, s * 20, s * 0.45, 0, -0.45));
    // Glowing frost-cyan eyes
    head.add(mesh(GEO.oct, auroraCore, 5.8, 5.2, 4.2, -14, 6, s * 14));
  }

  // Grand crystalline ice wings (faceted membrane + sharp ice-rib spars)
  const wingL = makeArticulatedWing({ side: 1, innerLen: 50, outerLen: 60, chord: 26, cMain: "#3a88c8", cMid: "#7ad6ff", cTip: "#d8fbff", emissive: "#1c5a8a", glowTip: true, nInner: 5, nOuter: 5 });
  const wingR = makeArticulatedWing({ side: -1, innerLen: 50, outerLen: 60, chord: 26, cMain: "#3a88c8", cMid: "#7ad6ff", cTip: "#d8fbff", emissive: "#1c5a8a", glowTip: true, nInner: 5, nOuter: 5 });
  wingL.shoulder.position.set(4, 12, 22);
  wingR.shoulder.position.set(4, 12, -22);
  body.add(wingL.shoulder, wingR.shoulder);

  // Ice-crystal tail + orbiting aurora halo & frost shards
  body.add(mesh(GEO.cone6, iceMid, 12, 54, 10, 28, -32, 0, 0, 0, -2.35));
  const auroraRing = mesh(GEO.torusThin, auroraMint, 58, 58, 10, 6, 12, 0);
  body.add(auroraRing);
  const shards = [];
  for (let i = 0; i < 6; i++) {
    const sh = mesh(GEO.oct, i % 2 ? iceBright : auroraMint, 6.5, 16, 6.5);
    root.add(sh);
    shards.push(sh);
  }

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 336 + inhale * 14, gy = 354 + tideLift + Math.sin(t * 1.4) * 16;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.28, Math.sin(t * 1.4) * 0.06 + inhale * 0.09);
      body.scale.setScalar(1 + inhale * 0.1);
      jaw.rotation.z = 0.06 + inhale * 0.36;
      heartCrystal.rotation.y = t * 1.8;
      auroraRing.rotation.set(0.35 + Math.sin(t * 0.9) * 0.2, t * 0.8, t * 0.5);
      const flap = Math.sin(t * 3.4) * 0.46;
      wingL.shoulder.rotation.set(0.85 + flap, -0.5, -0.3);
      wingL.elbow.rotation.x = 0.25 + Math.sin(t * 3.4 - 0.6) * 0.35;
      wingR.shoulder.rotation.set(-0.85 - flap, 0.5, -0.3);
      wingR.elbow.rotation.x = -0.25 - Math.sin(t * 3.4 - 0.6) * 0.35;
      for (let i = 0; i < shards.length; i++) {
        const a = t * 1.5 + i * Math.PI / 3;
        shards[i].position.set(gx + Math.cos(a) * 66 - dx, -(gy + Math.sin(a) * 64) + dy, z + Math.sin(a * 2) * 24);
        shards[i].rotation.set(a, a * 1.5, 0);
      }
    }
  };
}

/* ---------- 9. Magi Miniboss: Kristallmal (nv 20) ---------- */
function buildMagicMini() {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const velvet = lam("#3d2078", { emissive: "#1c0a42", emissiveIntensity: 0.25 });
  const amethyst = lam("#9b59ff", { emissive: "#501cb8", emissiveIntensity: 0.32 });
  const moonCyan = lam("#72ecff", { emissive: "#1c789c", emissiveIntensity: 0.3 });
  const goldTrim = lam("#ffd866", { emissive: "#a87010", emissiveIntensity: 0.25 });
  const glowStar = bas("#fff4b8");

  // Sculpted segmented velvet moth body + glowing moonstone eyes + feathery antennae
  body.add(mesh(GEO.sph, velvet, 18, 34, 16));
  body.add(mesh(GEO.sph, amethyst, 16, 15, 16, -8, 22, 0));
  for (const s of [-1, 1]) {
    body.add(mesh(GEO.sphLo, glowStar, 5.2, 5.6, 4.2, -18, 24, s * 10));
    // Feathery curved golden antennae
    body.add(mesh(GEO.cone4, goldTrim, 3.8, 28, 2.2, -18, 40, s * 9, s * 0.35, 0, 0.45));
  }

  // Four grand patterned luminous crystal moth wings (2 forewings + 2 tailed hindwings)
  function makeMothWingPair(side) {
    const piv = new T.Group();
    piv.position.set(0, 6, side * 12);
    // Forewing (large sweeping crystal triangle/ellipse + golden trim + glowing eye-spot)
    piv.add(mesh(GEO.oct, amethyst, 32, 4, 48, 8, 12, side * 36, 0, side * 0.22, 0.15));
    piv.add(mesh(GEO.oct, moonCyan, 20, 4.6, 30, 10, 13, side * 34, 0, side * 0.22, 0.15));
    piv.add(mesh(GEO.torusThin, goldTrim, 10, 10, 3, 6, 16, side * 44, Math.PI / 2, 0, 0));
    piv.add(mesh(GEO.sphLo, glowStar, 5.5, 3, 5.5, 6, 16, side * 44));
    // Tailed hindwing
    piv.add(mesh(GEO.oct, velvet, 24, 3.5, 34, 18, -14, side * 26, 0, -side * 0.18, -0.15));
    piv.add(mesh(GEO.cone6, goldTrim, 4.5, 28, 3, 30, -28, side * 34, side * 0.5, 0, -1.2));
    return piv;
  }
  const wingL = makeMothWingPair(1);
  const wingR = makeMothWingPair(-1);
  body.add(wingL, wingR);

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 342 + inhale * 12, gy = 348 + tideLift + Math.sin(t * 2.2) * 22;
      body.position.set(gx - dx, -gy + dy, z);
      body.rotation.set(0, 0.26, Math.sin(t * 2.2) * 0.1);
      body.scale.setScalar(1 + inhale * 0.09);
      const flap = Math.sin(t * 5.6) * 0.58;
      wingL.rotation.x = flap;
      wingR.rotation.x = -flap;
    }
  };
}

/* ---------- 10. Magi Main Boss: Astralis — Stjärnväktaren (nv 40) ---------- */
function buildMagicBoss() {
  const root = new T.Group();
  const core = new T.Group();
  root.add(core);
  const obsidian = lam("#2a1659", { emissive: "#140836", emissiveIntensity: 0.3 });
  const violet = lam("#7a3ce8", { emissive: "#481ca8", emissiveIntensity: 0.35 });
  const goldRune = lam("#ffd54f", { emissive: "#b87a0c", emissiveIntensity: 0.32 });
  const starWhite = bas("#fff8cc");
  const arcaneGlow = bas("#c488ff", { transparent: true, opacity: 0.85 });

  // Sculpted crystalline guardian torso & crowned arcane helm
  core.add(mesh(GEO.oct, obsidian, 30, 52, 28));
  core.add(mesh(GEO.oct, violet, 24, 42, 22, -6, 2, 0));
  // Crowned star-spire headdress
  core.add(mesh(GEO.cone6, goldRune, 14, 34, 14, 0, 54, 0));
  core.add(mesh(GEO.oct, starWhite, 8, 12, 8, 0, 70, 0));
  // Huge radiant golden star-eye with starburst iris
  const eyeCore = mesh(GEO.oct, starWhite, 13, 15, 13, -24, 6, 0);
  const eyeIris = mesh(GEO.torusThin, goldRune, 18, 18, 6, -24, 6, 0, 0, Math.PI / 2, 0);
  core.add(eyeCore, eyeIris);

  // Three grand counter-rotating concentric rune rings with glowing glyph nodes
  const ring1 = new T.Group();
  ring1.add(mesh(GEO.torusThin, goldRune, 52, 52, 10));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ring1.add(mesh(GEO.oct, starWhite, 5, 7, 5, Math.cos(a) * 52, Math.sin(a) * 52, 0));
  }
  const ring2 = new T.Group();
  ring2.add(mesh(GEO.torusThin, arcaneGlow, 68, 68, 8));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ring2.add(mesh(GEO.oct, goldRune, 4.2, 6, 4.2, Math.cos(a) * 68, Math.sin(a) * 68, 0));
  }
  const ring3 = mesh(GEO.torusThin, bas("#7ef0ff", { transparent: true, opacity: 0.65 }), 82, 82, 6);
  core.add(ring1, ring2, ring3);

  // Pair of ethereal multi-blade arcane energy wings (floating crystal feather-shards)
  const energyWings = [];
  for (const s of [-1, 1]) {
    const w = new T.Group();
    w.position.set(12, 8, s * 22);
    for (let i = 0; i < 5; i++) {
      const len = 46 - i * 4.5;
      const blade = mesh(GEO.oct, i % 2 ? arcaneGlow : goldRune, 7, len, 3.5, 16 + i * 7, 18 - i * 11, s * (20 + i * 10), s * (0.25 + i * 0.08), 0, -0.65 - i * 0.16);
      w.add(blade);
    }
    core.add(w);
    energyWings.push({ g: w, side: s });
  }

  return {
    root,
    animate(t, inhale, tideLift, dx, dy, z) {
      const gx = 336 + inhale * 12, gy = 356 + tideLift + Math.sin(t * 1.35) * 16;
      core.position.set(gx - dx, -gy + dy, z);
      core.rotation.set(0, 0.24, Math.sin(t * 1.2) * 0.05);
      core.scale.setScalar(1 + inhale * 0.11);
      eyeCore.rotation.x = t * 2.1;
      eyeCore.scale.setScalar(1 + Math.sin(t * 4.2) * 0.14 + inhale * 0.25);
      ring1.rotation.set(t * 0.85, t * 1.15, 0);
      ring2.rotation.set(-t * 0.65, t * 0.45, t * 0.75);
      ring3.rotation.set(t * 0.4, -t * 0.8, t * 0.35);
      for (const ew of energyWings) {
        ew.g.rotation.x = ew.side * (Math.sin(t * 3.1) * 0.24 + inhale * 0.22);
      }
    }
  };
}

const BUILDERS = {
  "almor": buildAlmor,
  "meadow-mini": buildMeadowMini,
  "tropic-mini": buildTropicMini,
  "tropic-boss": buildTropicBoss,
  "sunset-mini": buildSunsetMini,
  "sunset-boss": buildSunsetBoss,
  "winter-mini": buildWinterMini,
  "winter-boss": buildWinterBoss,
  "magic-mini": buildMagicMini,
  "magic-boss": buildMagicBoss
};

/* ============================================================
   VOLUMETRIC 3D ATTACK EFFECTS (replaces flat translucent boxes)
   Exact alignment with hitbox rect (x0, x1, y0, y1) & progress.
   ============================================================ */
const HAZARD_PALETTE = {
  pillar:  { body: "#2ec7e6", core: "#d8fbff", ring: "#ffffff", style: "water" },
  fish:    { body: "#45bfa8", core: "#fff2a6", ring: "#a8f7e8", style: "fish" },
  vine:    { body: "#24a84e", core: "#a8ff75", ring: "#ffd84d", style: "vine" },
  fruit:   { body: "#e8842a", core: "#ffe47a", ring: "#5ae068", style: "fruit" },
  cyclone: { body: "#35d98a", core: "#e8fff2", ring: "#a8ff85", style: "sweep" },
  ember:   { body: "#ff5a1a", core: "#fff3a6", ring: "#ff9d2e", style: "fire" },
  dive:    { body: "#ff781f", core: "#fff6b8", ring: "#ff3c1a", style: "sweep" },
  icicle:  { body: "#72d8ff", core: "#ffffff", ring: "#a6f0ff", style: "ice" },
  icewave: { body: "#5cc4f5", core: "#e8fcff", ring: "#96f0ff", style: "sweep" },
  rune:    { body: "#9854ff", core: "#fff0a6", ring: "#ffd54f", style: "magic" },
  crystal: { body: "#b868ff", core: "#fff3bd", ring: "#7af0ff", style: "ice" },
  portal:  { body: "#8c48ff", core: "#ffe485", ring: "#d49eff", style: "sweep" },
  sweep:   { body: "#38cfe6", core: "#e8ffff", ring: "#ffffff", style: "sweep" },
  tide:    { body: "#38c4e0", core: "#d7fbff", ring: "#ffffff", style: "tide" }
};

function ensureSlotFx(slot) {
  if (slot._fx) return slot._fx;
  const g = new T.Group();
  slot.group.add(g);

  // 1. Vertical column rig (water cascades, twisted vines, blazing fire, crystal icicles, arcane rune beams)
  const colG = new T.Group();
  g.add(colG);
  const outerMat = new T.MeshLambertMaterial({ color: 0x45d4e8, flatShading: true, transparent: true, opacity: 0.78 });
  const coreMat = new T.MeshBasicMaterial({ color: 0xd8fbff, transparent: true, opacity: 0.85 });
  const ringMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88 });
  const decMat = new T.MeshLambertMaterial({ color: 0x56e068, flatShading: true });

  const outerCyl = new T.Mesh(GEO.cyl8, outerMat);
  const innerCore = new T.Mesh(GEO.cyl6, coreMat);
  const spearCone = new T.Mesh(GEO.cone6, outerMat);
  const tipCap = new T.Mesh(GEO.oct, coreMat);
  colG.add(outerCyl, innerCore, spearCone, tipCap);

  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r = new T.Mesh(GEO.torus, ringMat);
    r.rotation.x = Math.PI / 2;
    colG.add(r);
    rings.push(r);
  }
  // Flanking details (vine leaves / flame tongues / flanking ice shards / water spray blobs)
  const sideDecs = [];
  for (let i = 0; i < 6; i++) {
    const d = new T.Mesh(GEO.cone4, decMat);
    colG.add(d);
    sideDecs.push(d);
  }
  // Pulsing charging telegraph ring at the origin/leading edge
  const teleMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: T.DoubleSide });
  const teleRing = new T.Mesh(GEO.torus, teleMat);
  teleRing.rotation.x = Math.PI / 2;
  colG.add(teleRing);

  // 2. Horizontal sweep / wave / lance rig (water sweep, fire dive, cyclone, icewave, portal)
  const swpG = new T.Group();
  g.add(swpG);
  const swpOuterMat = new T.MeshLambertMaterial({ color: 0x38cfe6, flatShading: true, transparent: true, opacity: 0.72 });
  const swpCoreMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  const swpShaft = new T.Mesh(GEO.cylTaper, swpOuterMat);
  swpShaft.rotation.z = -Math.PI / 2;
  const swpCore = new T.Mesh(GEO.cyl6, swpCoreMat);
  swpCore.rotation.z = Math.PI / 2;
  const swpHead = new T.Mesh(GEO.cone6, swpCoreMat);
  swpHead.rotation.z = Math.PI / 2;
  swpG.add(swpShaft, swpCore, swpHead);
  const swpRings = [];
  for (let i = 0; i < 3; i++) {
    const r = new T.Mesh(GEO.torus, swpCoreMat);
    r.rotation.y = Math.PI / 2;
    swpG.add(r);
    swpRings.push(r);
  }

  // 3. Upgraded sculpted 3D flying fish / spiked fruit rig
  const fishG = new T.Group();
  g.add(fishG);
  const fBodyMat = lam("#3ebda8");
  const fFinMat = lam("#ffd866");
  fishG.add(mesh(GEO.sph, fBodyMat, 36, 15, 11));
  fishG.add(mesh(GEO.sph, lam("#c8fff0"), 28, 9, 9, -2, -6, 0));
  fishG.add(mesh(GEO.cone4, fFinMat, 6, 16, 3, -2, 16, 0, 0, 0, -0.4));
  fishG.add(mesh(GEO.cone4, fFinMat, 5, 14, 3, -6, -12, 9, 0.5, 0, 0.6));
  fishG.add(mesh(GEO.cone4, fFinMat, 5, 14, 3, -6, -12, -9, -0.5, 0, 0.6));
  fishG.add(mesh(GEO.sphLo, bas("#fff8c2"), 4.2, 4.2, 3, -22, 4, 8));
  fishG.add(mesh(GEO.sphLo, bas("#102028"), 2, 2.5, 1.8, -24, 4, 10.2));
  const fTail = mesh(GEO.cone6, fFinMat, 10, 22, 3.5, 40, 0, 0, 0, 0, -Math.PI / 2);
  fishG.add(fTail);

  // 4. Tide surge crest bar (3D foaming ridge along top of tide)
  const tideCrestMat = new T.MeshLambertMaterial({ color: 0xd8fbff, flatShading: true, transparent: true, opacity: 0.9 });
  const tideCrest = new T.Mesh(GEO.cyl8, tideCrestMat);
  tideCrest.rotation.z = Math.PI / 2;
  g.add(tideCrest);

  slot._fx = {
    g, colG, outerCyl, innerCore, spearCone, tipCap, rings, sideDecs, teleRing,
    outerMat, coreMat, ringMat, decMat, teleMat,
    swpG, swpShaft, swpCore, swpHead, swpRings, swpOuterMat, swpCoreMat,
    fishG, fTail, tideCrest, tideCrestMat
  };
  return slot._fx;
}

function updateHazards(view, B, t) {
  const visible = (view.hazards || []).slice(0, B.slots.length);
  for (let i = 0; i < B.slots.length; i++) {
    const slot = B.slots[i], h = visible[i];
    slot.group.visible = !!h;
    if (!h) continue;
    const fx = ensureSlotFx(slot);
    // Hide the legacy flat 2D-like box meshes completely
    slot.body.visible = false;
    slot.accent.visible = false;
    slot.fish.visible = false;

    const r = h.rect || {}, x0 = Number(r.x0) || 0, x1 = Number(r.x1) || 0, y0 = Number(r.y0) || 0, y1 = Number(r.y1) || 0;
    const progress = Math.max(0, Math.min(1, Number(h.progress) || 0));
    const depthDistance = Math.max(0, Number(h.depthDistance) || 190);
    const hz = -depthDistance * (1 - progress);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(8, x1 - x0), hh = Math.max(8, y1 - y0);
    const grow = 0.16 + 0.84 * progress;
    const pal = HAZARD_PALETTE[h.kind] || HAZARD_PALETTE.pillar;
    const isFish = h.kind === "fish";
    const isTide = h.kind === "tide";
    const isSweep = pal.style === "sweep";
    const fromTop = h.lane === "cascade" || h.lane === "deep" || h.lane === "dive" || h.lane === "top";

    let px = cx, py = cy;
    if (!isFish && !isSweep) py = fromTop ? y0 + hh * grow / 2 : y1 - hh * grow / 2;
    if (isSweep) px = x1 - w * grow / 2;
    if (isFish) {
      px = cx + 140 * (1 - progress);
      py = fromTop ? y1 - 37 - 60 * (1 - progress) : y0 + 37 + 60 * (1 - progress);
    }
    slot.group.position.set(px - KX * hz, -py + K * hz, hz);

    slot.tide.visible = isTide;
    fx.tideCrest.visible = isTide;
    fx.fishG.visible = isFish;
    fx.swpG.visible = isSweep;
    fx.colG.visible = !isFish && !isTide && !isSweep;

    const pulse = 0.88 + 0.12 * Math.sin(t * 14 + i * 1.7);
    const alpha = 0.36 + progress * 0.56;

    if (isFish) {
      fx.fishG.scale.setScalar(0.85 + progress * 0.22);
      fx.fishG.rotation.set(0, 0.2, Math.sin(t * 8 + i) * 0.12);
      fx.fTail.rotation.y = Math.sin(t * 16 + i) * 0.45;
    } else if (isTide) {
      if (slot.tide.material) { slot.tide.material.color.set(pal.body); slot.tide.material.opacity = 0.3 + progress * 0.36; }
      slot.tide.scale.set(w, hh * grow, 1);
      slot.tide.position.set(0, 0, -1);
      fx.tideCrestMat.color.set(pal.core);
      fx.tideCrest.scale.set(9, w, 9);
      fx.tideCrest.position.set(0, (hh * grow) / 2, 6);
    } else if (isSweep) {
      const sw = w * grow, sh = hh;
      const rad = Math.max(10, Math.min(sh * 0.36, 36));
      fx.swpOuterMat.color.set(pal.body);
      fx.swpOuterMat.opacity = alpha * 0.78;
      fx.swpCoreMat.color.set(pal.core);
      fx.swpCoreMat.opacity = 0.6 + progress * 0.38;
      fx.swpShaft.scale.set(rad * 0.88, sw * 0.88, rad * 0.62);
      fx.swpShaft.position.set(sw * 0.06, 0, 0);
      fx.swpCore.scale.set(rad * 0.32 * pulse, sw * 0.94, rad * 0.32);
      fx.swpHead.scale.set(rad * 1.05, Math.min(62, sw * 0.22), rad * 0.8);
      fx.swpHead.position.set(-sw * 0.42, 0, 4);
      for (let k = 0; k < fx.swpRings.length; k++) {
        const rf = (k + 0.35) / fx.swpRings.length;
        const rMesh = fx.swpRings[k];
        rMesh.position.set(-sw * 0.38 + rf * sw * 0.76, 0, 4);
        rMesh.scale.set(rad * (1.28 + 0.18 * Math.sin(t * 10 + k)), rad * (1.28 + 0.18 * Math.cos(t * 10 + k)), 6);
        rMesh.rotation.x = t * 4.5 * (k % 2 ? 1 : -1);
      }
    } else {
      // Sculpted vertical 3D column (water cascade / twisted vine / blazing fire / crystal icicle / arcane rune beam)
      const sh = Math.max(14, hh * grow);
      const rad = Math.max(10, w * 0.46);
      const dir = fromTop ? -1 : 1; // direction toward the lethal leading tip (+Y is up in Three.js)
      const style = pal.style;

      fx.outerMat.color.set(pal.body);
      fx.outerMat.opacity = style === "vine" || style === "ice" ? Math.min(0.95, alpha + 0.15) : alpha;
      fx.coreMat.color.set(pal.core);
      fx.coreMat.opacity = 0.55 + progress * 0.42;
      fx.ringMat.color.set(pal.ring);
      fx.ringMat.opacity = 0.5 + progress * 0.48;
      fx.teleMat.color.set(pal.core);
      fx.teleMat.opacity = 0.55 + 0.4 * Math.sin(t * 16);

      const isCone = style === "ice" || style === "fire";
      fx.outerCyl.visible = !isCone;
      fx.spearCone.visible = isCone;

      if (isCone) {
        fx.spearCone.scale.set(rad * 1.05, sh, rad * 0.9);
        fx.spearCone.position.set(0, 0, 0);
        fx.spearCone.rotation.set(0, t * (style === "fire" ? 3.2 : 0.6), fromTop ? Math.PI : 0);
      } else {
        const taper = style === "vine" ? 0.78 : 0.92;
        fx.outerCyl.scale.set(rad * taper, sh, rad * taper * 0.85);
        fx.outerCyl.position.set(0, 0, 0);
        fx.outerCyl.rotation.y = t * (style === "magic" ? 2.8 : 1.4);
      }

      fx.innerCore.visible = !isCone;
      fx.innerCore.scale.set(rad * 0.42 * pulse, sh * 0.92, rad * 0.42 * pulse);
      fx.innerCore.position.set(0, 0, 3);

      // Leading lethal tip crystal / splash / flame head
      fx.tipCap.scale.set(rad * 0.72 * pulse, Math.min(24, sh * 0.18), rad * 0.72 * pulse);
      fx.tipCap.position.set(0, dir * (sh * 0.48), 5);
      fx.tipCap.rotation.y = t * 3.5;

      // Pulsing charging telegraph ring at origin edge
      fx.teleRing.position.set(0, -dir * (sh * 0.48), 4);
      fx.teleRing.scale.set(rad * (1.15 + 0.2 * Math.sin(t * 14)), rad * (1.15 + 0.2 * Math.sin(t * 14)), 6);

      // 3 animated rings spaced along column (foam rings / rune halos / ember rings / frost collars)
      for (let k = 0; k < fx.rings.length; k++) {
        const flow = style === "water" || style === "fire" ? ((t * 1.6 + k / 3) % 1) : ((k + 0.5) / fx.rings.length);
        const yOff = -dir * sh * 0.45 + dir * flow * sh * 0.9;
        const rMesh = fx.rings[k];
        rMesh.position.set(0, yOff, 3);
        const rs = rad * (style === "magic" ? 1.25 : 1.05) * (0.88 + 0.16 * Math.sin(t * 8 + k));
        rMesh.scale.set(rs, rs, 4.5);
        rMesh.rotation.set(Math.PI / 2 + (style === "magic" ? Math.sin(t * 3 + k) * 0.35 : 0), 0, t * (k % 2 ? 3.2 : -3.2));
      }

      // 6 sculpted side details (tropical leaves on vines, flame tongues on fire, flanking ice shards, foam droplets)
      fx.decMat.color.set(style === "vine" ? "#56e068" : style === "fire" ? "#ffae2b" : style === "ice" ? "#c8f4ff" : pal.core);
      for (let k = 0; k < fx.sideDecs.length; k++) {
        const d = fx.sideDecs[k];
        const frac = (k + 0.5) / fx.sideDecs.length;
        const yOff = -dir * sh * 0.42 + dir * frac * sh * 0.82;
        const ang = k * 1.85 + (style === "vine" ? 0 : t * 2.2);
        const dist = rad * (style === "ice" ? 0.78 : 0.95);
        d.position.set(Math.cos(ang) * dist, yOff, Math.sin(ang) * dist * 0.65 + 4);
        if (style === "vine") {
          d.scale.set(6.5, 19, 3);
          d.rotation.set(0, 0, Math.cos(ang) > 0 ? -1.1 : 1.1);
        } else if (style === "ice") {
          d.scale.set(5.5, 22 + (k % 2) * 8, 5.5);
          d.rotation.set(0, ang, fromTop ? Math.PI + Math.cos(ang) * 0.2 : Math.cos(ang) * 0.2);
        } else {
          d.scale.set(5, 14, 5);
          d.rotation.set(0, ang, dir > 0 ? Math.cos(ang) * 0.35 : Math.PI - Math.cos(ang) * 0.35);
        }
      }
    }
  }
}

function registerBossRenderer(bossId) {
  Reg.register(bossId, function (view, reducedMotion, B) {
    if (!B) return;
    const active = !!(view && view.active);
    B.group.visible = active;
    if (!active) return;
    if (B.eel) B.eel.visible = false;
    if (!B._models) B._models = Object.create(null);
    for (const k of Object.keys(B._models)) B._models[k].root.visible = (k === bossId);
    let model = B._models[bossId];
    if (!model) {
      const fn = BUILDERS[bossId] || buildAlmor;
      model = fn();
      B.group.add(model.root);
      B._models[bossId] = model;
    }
    model.root.visible = true;
    const t = reducedMotion ? 0 : Number(view.t) || 0;
    const inhale = reducedMotion ? 0 : Math.max(0, Math.min(1, Number(view.inhale) || 0));
    const z = -220, dx = KX * z, dy = K * z;
    const tideLift = view.tide ? -22 : 0;
    model.animate(t, inhale, tideLift, dx, dy, z);
    updateHazards(view, B, t);
  });
}

for (const id of Object.keys(BUILDERS)) registerBossRenderer(id);

/* ---------- Cosmetic Boss-Set 3D Crowns & Full-Set Visual Glow Aura on Tornis ---------- */
function buildCrownMesh(def) {
  const g = new T.Group();
  const c1 = def.col || "#ffd54f", c2 = def.col2 || "#ffffff";
  g.add(mesh(GEO.cyl8, lam(c1), 6.4, 3.4, 6.4, 0, 1.5, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.add(mesh(GEO.cone4, lam(i % 2 === 0 ? c2 : c1), 2.2, 6.8, 2.2, Math.cos(a) * 4.9, 5.4, Math.sin(a) * 4.9));
  }
  g.add(mesh(GEO.oct, bas(c2), 2.4, 2.8, 2.4, 4.8, 4.8, 0));
  g.position.set(0, 7.2, 0);
  g.rotation.z = -0.12;
  return g;
}

function updateBirdSetFx(R, birdPose, t, rm) {
  if (!R || !R.bird || !window.DipwingBossData) return;
  const D = window.DipwingBossData;
  const b = R.bird;
  const hatId = birdPose && birdPose.hat;
  const hatDef = hatId ? D.cosmeticDef("hat", hatId) : null;
  if (b.sockets && b.sockets.head) {
    if (b._bossCrown && b._bossCrown.userData.hatId !== (hatDef ? hatDef.id : "")) {
      b.sockets.head.remove(b._bossCrown);
      b._bossCrown = null;
    }
    if (hatDef && !b._bossCrown) {
      const crown = buildCrownMesh(hatDef);
      crown.userData.hatId = hatDef.id;
      b.sockets.head.add(crown);
      b._bossCrown = crown;
    }
  }
  const fullSet = birdPose && birdPose.bossSet ? birdPose.bossSet : null;
  if (b._bossSetAura && b._bossSetAura.userData.setId !== (fullSet ? fullSet.id : "")) {
    b.root.remove(b._bossSetAura);
    b._bossSetAura = null;
  }
  if (fullSet && !b._bossSetAura) {
    const aura = new T.Group();
    aura.userData.setId = fullSet.id;
    const ring = mesh(GEO.torus, bas(fullSet.glowColor, { transparent: true, opacity: 0.55 }), 22, 22, 4);
    aura.add(ring);
    const orbs = [];
    for (let i = 0; i < 4; i++) {
      const o = mesh(GEO.oct, bas(i % 2 ? fullSet.glowColor2 : fullSet.glowColor, { transparent: true, opacity: 0.85 }), 3.2, 3.2, 3.2);
      aura.add(o);
      orbs.push(o);
    }
    aura.userData.ring = ring;
    aura.userData.orbs = orbs;
    b.root.add(aura);
    b._bossSetAura = aura;
  }
  if (b._bossSetAura) {
    const tt = rm ? 0 : (Number(t) || 0);
    const ring = b._bossSetAura.userData.ring;
    const orbs = b._bossSetAura.userData.orbs;
    ring.rotation.z = tt * 1.4;
    ring.scale.setScalar(1 + Math.sin(tt * 3.2) * 0.06);
    for (let i = 0; i < orbs.length; i++) {
      const a = tt * 2.4 + i * Math.PI / 2;
      orbs[i].position.set(Math.cos(a) * 24, Math.sin(a) * 24, Math.sin(a * 2) * 8);
    }
  }
}

window.DipwingBossVisuals = Object.freeze({
  VERSION: "r3d-bosses-2",
  bossIds: Object.freeze(Object.keys(BUILDERS)),
  updateBirdSetFx
});
})();
