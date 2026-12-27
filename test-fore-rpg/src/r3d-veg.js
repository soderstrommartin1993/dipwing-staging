/* ============================================================
   DIPWING — src/r3d-veg.js (Graphics Overhaul 2.0: Fas 3 & 5)
   Modular Stylized 3D Vegetation 2.0, GPU Wind Shader Kit,
   Unified Material Profiles & Instanced Contact-AO Shadows.
   Purely visual (bg scene only). Zero sim/physics/hitbox impact.
   ============================================================ */
(function () {
"use strict";
const T = window.THREE_R3D;
if (!T) return;

// Shared uniforms updated once per frame (zero CPU matrix rebuild for wind!)
const U = {
  time: { value: 0 },
  wind: { value: 1.0 }
};

function setTime(t, sway) {
  U.time.value = t || 0;
  U.wind.value = sway == null ? 1.0 : sway;
}

/* ---------- Unified Foliage & Material Shader Kit (onBeforeCompile) ---------- */
const MAT_CACHE = new Map();

/**
 * Stylized foliage material with:
 * - Vertex-shader GPU wind anchored at roots: clamp(position.y * invH, 0, 1)^2
 * - World-space phase (per-instance via instanceMatrix[3] when instanced)
 * - Soft subsurface wrap-diffuse + gentle highlight rolloff (no plastic bloom)
 */
function createFoliageMat(opts) {
  const o = opts || {};
  const amp = o.amp == null ? 0.085 : o.amp;
  const freq = o.freq == null ? 1.45 : o.freq;
  const invH = o.invH == null ? 0.55 : o.invH;
  const glow = !!o.glow;
  const flat = !!o.flat;
  const sss = o.sss == null ? 0.18 : o.sss;
  const key = "veg2:" + amp.toFixed(3) + ":" + freq.toFixed(2) + ":" + invH.toFixed(2) + ":" + (glow ? 1 : 0) + ":" + (flat ? 1 : 0) + ":" + sss.toFixed(2);
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);

  const m = new T.MeshLambertMaterial({
    vertexColors: true,
    flatShading: flat,
    emissive: glow ? new T.Color(0.32, 0.34, 0.42) : new T.Color(0x000000)
  });

  m.customProgramCacheKey = () => "gfx3-" + key;
  m.onBeforeCompile = sh => {
    sh.uniforms.uVegTime = U.time;
    sh.uniforms.uVegWind = U.wind;
    sh.vertexShader =
      "uniform float uVegTime;\nuniform float uVegWind;\nvarying float vVegH;\nvarying float vVegUp;\nvarying vec3 vVegW;\nvarying vec3 vVegN;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
        "  float _vh = clamp(position.y * " + invH.toFixed(4) + ", 0.0, 1.0);\n" +
        "  vVegH = _vh;\n" +
        "  float _bend = _vh * _vh;\n" +
        "  #ifdef USE_INSTANCING\n" +
        "    vec3 _wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n" +
        "    vVegW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n" +
        "    vVegN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);\n" +
        "  #else\n" +
        "    vec3 _wp = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n" +
        "    vVegW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n" +
        "    vVegN = normalize(mat3(modelMatrix) * normal);\n" +
        "  #endif\n" +
        "  vVegUp = clamp(vVegN.y * 0.5 + 0.5, 0.0, 1.0);\n" +
        "  float _ph = _wp.x * 0.013 + _wp.z * 0.008;\n" +
        "  float _sw = sin(uVegTime * " + freq.toFixed(3) + " + _ph) * 0.72 + sin(uVegTime * " + (freq * 2.17).toFixed(3) + " + _ph * 1.9 + position.x * 0.7) * 0.28;\n" +
        "  transformed.x += _sw * _bend * " + amp.toFixed(4) + " * uVegWind;\n" +
        "  transformed.z += cos(uVegTime * " + (freq * 0.83).toFixed(3) + " + _ph * 1.3) * _bend * " + (amp * 0.45).toFixed(4) + " * uVegWind;\n"
      );

    sh.fragmentShader =
      "varying float vVegH;\nvarying float vVegUp;\nvarying vec3 vVegW;\nvarying vec3 vVegN;\n" +
      sh.fragmentShader
        .replace(
          "vec3 totalEmissiveRadiance = emissive;",
          glow
            ? "vec3 totalEmissiveRadiance = emissive * vColor.rgb * (0.65 + 0.55 * vVegH);"
            : "vec3 totalEmissiveRadiance = emissive;"
        )
        .replace(
          "#include <opaque_fragment>",
          "  vec3 _wn = normalize(vVegN);\n" +
          "  float _sunDot = clamp(dot(_wn, normalize(vec3(0.42, 0.84, 0.34))) * 0.5 + 0.5, 0.0, 1.0);\n" +
          "  float _dapple = 0.5 + 0.28 * sin(vVegW.x * 0.085 + vVegW.y * 0.065) * cos(vVegW.z * 0.075 - vVegW.y * 0.05) + 0.22 * sin(vVegW.x * 0.19 - vVegW.z * 0.15 + vVegW.y * 0.13);\n" +
          "  float _canopyLit = mix(0.80, 1.13, smoothstep(0.12, 0.92, _sunDot * 0.68 + vVegUp * 0.32) * (0.48 + 0.52 * vVegH));\n" +
          "  _canopyLit *= (0.94 + 0.12 * _dapple);\n" +
          "  outgoingLight *= _canopyLit;\n" +
          "  // Cool deep canopy underside tint vs warm sunlit crown translucency\n" +
          "  float _under = (1.0 - vVegUp) * (1.0 - vVegH * 0.55);\n" +
          "  outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.76, 0.88, 0.94), _under * 0.34);\n" +
          "  float _rim = smoothstep(0.48, 0.96, _sunDot) * (0.35 + 0.65 * vVegH);\n" +
          "  outgoingLight += diffuseColor.rgb * vec3(" + (sss * 1.24).toFixed(3) + ", " + (sss * 1.12).toFixed(3) + ", " + (sss * 0.64).toFixed(3) + ") * _rim;\n" +
          "  outgoingLight = outgoingLight / (vec3(1.0) + outgoingLight * 0.10);\n" +
          "  #include <opaque_fragment>"
        );
  };

  MAT_CACHE.set(key, m);
  return m;
}

/* ---------- Instanced Contact-AO Ground Shadows (1 draw call per world) ---------- */
let _aoTex = null;
let _aoGeo = null;
function contactShadowTex() {
  if (_aoTex) return _aoTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d");
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(14,18,28,0.52)");
  g.addColorStop(0.55, "rgba(14,18,28,0.26)");
  g.addColorStop(0.85, "rgba(14,18,28,0.08)");
  g.addColorStop(1, "rgba(14,18,28,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  _aoTex = new T.CanvasTexture(c);
  _aoTex.colorSpace = T.SRGBColorSpace;
  return _aoTex;
}

function createContactShadowMesh(parent, maxCount, opts) {
  const o = opts || {};
  if (!_aoGeo) {
    _aoGeo = new T.PlaneGeometry(1, 1);
    _aoGeo.rotateX(-Math.PI / 2);
  }
  const mat = new T.MeshBasicMaterial({
    map: contactShadowTex(),
    color: new T.Color(o.color || "#182030"),
    transparent: true,
    opacity: o.opacity == null ? 0.62 : o.opacity,
    depthWrite: false,
    fog: true
  });
  const m = new T.InstancedMesh(_aoGeo, mat, Math.max(1, maxCount));
  m.frustumCulled = false;
  m.renderOrder = 1;
  m.name = "gfx2ContactAO";
  parent.add(m);
  return m;
}

/* ---------- Procedural Stylized 3D Tree Builders (8-10 species per world) ---------- */
/* ---------- Dipwing 4.0: Anti-Repetition Engine (species cooldown + scale/rotation/tint jitter) ---------- */
function createAntiRepeatPicker(weights, rnd) {
  const keys = Object.keys(weights).filter(k => weights[k] > 0);
  let last1 = null, last2 = null;
  return {
    pick(excludeSet) {
      if (keys.length <= 1) return keys[0];
      let sum = 0;
      const eff = {};
      for (const k of keys) {
        let w = weights[k];
        if (excludeSet && excludeSet.has(k)) w *= 0.04;
        if (k === last1) w *= 0.0;
        else if (k === last2 && keys.length >= 3) w *= 0.30;
        eff[k] = w;
        sum += w;
      }
      if (sum <= 1e-6) {
        // Fallback: allow any key except last1
        for (const k of keys) {
          const w = (k === last1 && keys.length > 1) ? 0 : weights[k];
          eff[k] = w;
          sum += w;
        }
      }
      let r = rnd() * sum;
      let chosen = keys[0];
      for (const k of keys) {
        r -= eff[k];
        if (r <= 0) { chosen = k; break; }
      }
      last2 = last1;
      last1 = chosen;
      return chosen;
    }
  };
}

function applyInstanceTint(color, rnd, opts) {
  const o = opts || {};
  const dh = (rnd() - 0.5) * (o.hSpread != null ? o.hSpread : 0.045);
  const ds = (rnd() - 0.5) * (o.sSpread != null ? o.sSpread : 0.14);
  const dl = (rnd() - 0.5) * (o.lSpread != null ? o.lSpread : 0.14);
  return color.offsetHSL(dh, ds, dl);
}

function buildExtraSpecies(helpers) {
  const { part, merge, trs, lumpy, jaggedCone, slabPart, shadeFoliage, ico, cy, cone, getLOD } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  let _s = 17;
  const cl = (x, y, z, sx, sy, sz, col, rx, ry, rz) =>
    vcp(lumpy(new T.IcosahedronGeometry(1, getLOD() ? 0 : 1), 0.22, (_s += 1.9)), trs(x, y, z, rx || 0, ry || 0, rz || 0, sx, sy == null ? sx : sy, sz == null ? sx : sz), col);
  const seg = () => (getLOD() ? 5 : 7);

  return {
    /* ===== TROPIK EXTRA (Dipwing 4.0: lianas, broad banana leaves, vibrant tropical blooms) ===== */
    banyan: () => {
      const barkB = { color: "#583C26", darkColor: "#3B2617", lightColor: "#704E32" };
      const o = [
        createSculptedTubeGeo(
          [[0, -3, 0], [0.6, 8, 0.2], [1.4, 19, -0.3], [0.4, 30, 0.0]],
          [5.2, 4.0, 3.2, 2.2],
          seg(),
          Object.assign({ rootFlare: 0.50, fluteAmp: 0.10, seed: 4.1 }, barkB)
        ),
        ...createButtressRoots(Object.assign({ count: 5, rBase: 5.2, spread: 10.5, height: 7.5, seed: 1.7 }, barkB)),
        createCurvedBranch([0.8, 22, 0], [-6.5, 28, 1.5], [-13.5, 33, 3.0], 2.1, 0.9, 4, 5, barkB),
        createCurvedBranch([0.9, 23, -0.2], [7.5, 29, -1.2], [14.5, 34, -2.0], 2.0, 0.9, 4, 5, barkB),
        // Hanging aerial roots & leafy jungle lianas
        ...[[-12, 16, 3, "#4A5C30"], [-7, 14, -4, "#5A422C"], [10, 16, 4, "#3A7438"], [13, 15, -3, "#5A422C"]].map(([x, y, z, col]) =>
          vcp(cy(3), trs(x, y, z, 0, 0, (x > 0 ? -0.05 : 0.05), 0.52, y * 2.0, 0.52), col)),
        // Coherent sculpted sweeping tropical canopy shelves
        createSculptedCanopyGeo({
          cx: 0.5, cy: 38, cz: 0, rx: 22, ry: 12.5, rz: 16.5, leanX: 2.0, profile: "umbrella", lobes: 5, lobeAmp: 0.15, seed: 3.3,
          uSteps: getLOD() ? 6 : 8, vSteps: getLOD() ? 10 : 14, underCol: "#144D28", midCol: "#1F743C", sunCol: "#43A85A"
        }),
        createSculptedCanopyGeo({
          cx: -14, cy: 33, cz: 3, rx: 13.5, ry: 8.2, rz: 11, leanX: -2.0, profile: "shelf", lobes: 4, lobeAmp: 0.14, seed: 6.1,
          uSteps: 6, vSteps: 10, underCol: "#124624", midCol: "#1A6836", sunCol: "#36944D"
        }),
        createSculptedCanopyGeo({
          cx: 15, cy: 34, cz: -2, rx: 14, ry: 8.4, rz: 11, leanX: 2.0, profile: "shelf", lobes: 4, lobeAmp: 0.14, seed: 9.4,
          uSteps: 6, vSteps: 10, underCol: "#16522A", midCol: "#257E43", sunCol: "#4BB262"
        }),
        // Tropical epiphyte blossoms
        ...[[9, 37, 7, "#FF5E7E"], [-10, 35, 6, "#FFD448"], [3, 43, 6, "#FF8A38"]].map(([x, y, z, col]) =>
          vcp(ico(0), trs(x, y, z, 0, 0, 0, 2.0, 1.5, 2.0), col))
      ];
      return shadeFoliage(merge(o), 0.16, 0.20, 0.18);
    },
    banana: () => {
      // Lush broad-leaved tropical banana plant (wide arching paddle leaves + crimson blossom)
      const o = [
        vcp(cy(5), trs(0, 9, 0, 0, 0, 0.05, 2.0, 18, 2.0), "#5A8A36"),
        vcp(cy(5), trs(-3.2, 6.5, 2, 0.06, 0, 0.16, 1.4, 13, 1.4), "#64963C"),
        vcp(cy(5), trs(3.0, 7.2, -1.8, -0.05, 0, -0.14, 1.5, 14, 1.5), "#548232")
      ];
      const nLeaves = getLOD() ? 7 : 11;
      for (let i = 0; i < nLeaves; i++) {
        const a = (i / nLeaves) * 6.28 + (i % 2) * 0.18;
        const h = 15 + (i % 3) * 3.2;
        const len = 13 + (i % 3) * 3.0;
        const pitch = 0.25 + (i % 3) * 0.22;
        const col = ["#2E8E3A", "#3EA444", "#52B84E", "#287C34"][i % 4];
        // Broad paddle leaf blade (flattened elongated oval)
        o.push(vcp(ico(0), trs(
          Math.cos(a) * len * 0.58, h + Math.sin(pitch) * 4.2, Math.sin(a) * len * 0.58,
          Math.sin(a) * 0.32, -a, -pitch,
          len * 0.62, 0.9, 3.6 + (i % 2) * 0.8
        ), col));
      }
      // Hanging tropical crimson-gold banana flower heart
      o.push(
        vcp(cy(4), trs(4.2, 13.5, 3.2, 0.1, 0, -0.35, 0.45, 5.5, 0.45), "#4E782C"),
        vcp(cone(5), trs(5.2, 10.5, 3.8, Math.PI, 0, -0.2, 1.6, 4.2, 1.6), "#D82E4A"),
        vcp(ico(0), trs(4.6, 12.6, 3.5, 0, 0, 0, 1.8, 1.2, 1.8), "#F4C838")
      );
      return shadeFoliage(merge(o), 0.28, 0.30, 0.26);
    },
    frangipani: () => {
      const o = [
        vcp(cy(seg()), trs(0, 10, 0, 0, 0, 0.12, 1.8, 20, 1.8), "#7B624C"),
        vcp(cy(4), trs(-5.0, 19, 1, 0.1, 0, 0.55, 1.05, 12, 1.05), "#7B624C"),
        vcp(cy(4), trs(5.2, 19.5, -1, -0.1, 0, -0.5, 1.05, 12, 1.05), "#7B624C"),
        cl(-6.5, 25, 1.5, 8.8, 5.5, 7.8, "#2C8A4B"),
        cl(6.8, 25.5, -1, 9.0, 5.6, 7.8, "#389A54"),
        cl(0, 28.8, 0, 9.6, 5.8, 8.4, "#48AE60"),
        // Vibrant tropical blossom clusters (coral pink, golden mango, creamy white)
        ...[[5, 30, 3.5, "#FF4E78"], [-6.5, 29, 3.5, "#FFD248"], [0, 32.5, 2.5, "#FFF4D2"], [9.5, 27, 1.5, "#FF7838"], [-8.5, 26, -2, "#FF5E88"], [2.5, 27, -4, "#FFE066"], [-2, 28, 6, "#FF5478"]].map(([x, y, z, col]) =>
          vcp(ico(0), trs(x, y, z, 0, 0, 0, 2.5, 1.7, 2.5), col))
      ];
      return shadeFoliage(merge(o), 0.28, 0.26, 0.24);
    },

    /* ===== SOLNEDGÅNG (Dipwing 4.0: 3 Distinct Asymmetric Acacias + Monumental Baobab) ===== */
    acacia: () => {
      // Silhouette 1: Windswept asymmetric savanna umbrella (leaning trunk, heavy offset right shelf + lower left sub-shelf)
      const o = [
        vcp(cy(seg()), trs(0, 11, 0, 0, 0, -0.16, 2.2, 23, 2.1), "#523322"),
        vcp(cy(4), trs(9.5, 24, -1, -0.06, 0, -0.68, 1.35, 18, 1.3), "#4D3020"),
        vcp(cy(4), trs(-5.2, 21, 1.5, 0.08, 0, 0.58, 1.05, 13, 1.05), "#4D3020"),
        vcp(cy(4), trs(4.2, 26, 1.2, 0.04, 0, -0.22, 1.0, 12, 1.0), "#523322"),
        // Strongly asymmetric tiered canopy with warm golden-hour rimlight on upper pads
        cl(7, 32, 0, 23, 4.4, 14, "#687830"),
        cl(19, 31, -1.5, 13.5, 3.6, 9.5, "#8E943A"),
        cl(-9, 26.5, 1.8, 12, 3.4, 9.0, "#546228"),
        cl(9, 35.5, 0.5, 15, 3.0, 9.5, "#C8A442") // sunlit golden rim
      ];
      return shadeFoliage(merge(o), 0.36, 0.34, 0.30);
    },
    acaciaYoung: () => {
      // Silhouette 3: Twisted crooked V-fork savanna thorn (tall airy irregular tufts, completely non-umbrella!)
      const o = [
        vcp(cy(5), trs(0, 9, 0, 0, 0, 0.14, 1.5, 19, 1.5), "#5E3E2A"),
        vcp(cy(4), trs(-5.8, 21, 1.2, 0.1, 0, 0.52, 0.9, 14, 0.9), "#5A3A26"),
        vcp(cy(4), trs(5.4, 23, -1.0, -0.08, 0, -0.38, 0.95, 16, 0.95), "#5A3A26"),
        vcp(cy(4), trs(-1.2, 19, -2.5, -0.25, 0, 0.18, 0.75, 11, 0.75), "#5A3A26"),
        // Three separate irregular tuft crowns at staggered heights
        cl(-8.5, 27, 1.5, 7.2, 4.2, 6.5, "#6E7E32"),
        cl(8.2, 31.5, -1.2, 8.8, 4.6, 7.4, "#8C963C"),
        cl(9.0, 34.8, -1.0, 5.8, 2.6, 5.2, "#CFA848"),
        cl(-2.0, 24.5, -3.5, 6.0, 3.4, 5.4, "#5A6A2A")
      ];
      return shadeFoliage(merge(o), 0.34, 0.28, 0.24);
    },
    baobab: () => {
      // Monumental thick bottle-trunked African baobab with iconic root-like crown limbs
      const o = [
        vcp(new T.CylinderGeometry(4.8, 8.2, 16, seg()), trs(0, 8, 0), "#7E5640"),
        vcp(new T.CylinderGeometry(3.8, 5.2, 14, seg()), trs(0, 22, 0), "#76503C"),
        // Flared buttress swells around trunk base
        ...[0, 1.57, 3.14, 4.71].map(a =>
          vcp(cy(4), trs(Math.cos(a) * 5.2, 4.5, Math.sin(a) * 5.2, Math.sin(a) * 0.35, a, -Math.cos(a) * 0.35, 2.4, 10, 2.2), "#6E4A36")),
        // Thick gnarled skyward-reaching crown branches
        ...[[-9.5, 33, 1.5, 0.72], [10.0, 34, -1.5, -0.68], [-4.0, 36, -5.0, 0.32], [5.0, 36, 4.8, -0.35], [0, 37, 0, 0.06], [-11, 30, -2, 0.92]].map(([x, y, z, rz]) =>
          vcp(cy(4), trs(x * 0.65, y - 3.2, z * 0.65, 0, 0, rz, 1.55, 11.5, 1.55), "#6A4634")),
        // Warm golden-olive tufted canopy pads
        cl(-11.5, 37, 1.8, 8.2, 3.8, 7.0, "#6E7C34"),
        cl(12.0, 38, -1.2, 8.8, 4.0, 7.4, "#86903C"),
        cl(0, 41.5, 0, 10.5, 4.2, 8.2, "#B89E44"),
        cl(-3.5, 38, -5.8, 7.0, 3.4, 6.0, "#5E6E2E"),
        cl(6.2, 39, 5.2, 6.8, 3.2, 5.8, "#9CA042")
      ];
      return shadeFoliage(merge(o), 0.34, 0.30, 0.26);
    },
    olive: () => {
      // Twisted silvery-green Mediterranean olive
      const o = [
        vcp(cy(seg()), trs(0, 7.5, 0, 0, 0, 0.16, 2.2, 15, 2.0), "#68584A"),
        vcp(cy(4), trs(-4.2, 15, 1, 0, 0, 0.52, 1.1, 9, 1.1), "#68584A"),
        vcp(cy(4), trs(4.6, 15.5, -1, 0, 0, -0.48, 1.1, 9, 1.1), "#68584A"),
        cl(0, 21, 0, 11.5, 7.2, 10.5, "#7F946E"),
        cl(-7.5, 19, 2, 7.5, 5.6, 7.0, "#6E825E"),
        cl(7.8, 19.8, -1.5, 7.8, 5.8, 7.2, "#92A67E"),
        cl(0.5, 25.5, 0, 7.2, 4.8, 6.8, "#A6B88E")
      ];
      return shadeFoliage(merge(o), 0.30, 0.28, 0.26);
    },
    savannaShrub: () => {
      const o = [
        vcp(cy(4), trs(0, 5, 0, 0, 0, 0.18, 1.0, 10, 1.0), "#5E402C"),
        vcp(cy(4), trs(-3, 9, 0.5, 0, 0, 0.55, 0.6, 7, 0.6), "#5E402C"),
        vcp(cy(4), trs(3.2, 9.5, -0.5, 0, 0, -0.5, 0.6, 7, 0.6), "#5E402C"),
        cl(-5, 13, 0.8, 6.2, 3.8, 5.5, "#8A7A3A"),
        cl(5.2, 13.5, -0.8, 6.5, 4.0, 5.8, "#9C8B42"),
        cl(0, 15.5, 0, 7.0, 4.2, 6.2, "#AE9C4C")
      ];
      return shadeFoliage(merge(o), 0.32, 0.26, 0.22);
    },
    deadAcacia: () => {
      const o = [
        vcp(cy(5), trs(0, 10, 0, 0, 0, 0.12, 1.9, 20, 1.9), "#8B7360"),
        vcp(cy(4), trs(-5.5, 21, 0.5, 0, 0, 0.68, 0.9, 13, 0.9), "#8B7360"),
        vcp(cy(4), trs(6.2, 22, -0.5, 0, 0, -0.60, 0.85, 12, 0.85), "#8B7360"),
        vcp(cy(3), trs(-9.5, 26, 1, 0, 0, 1.05, 0.45, 7, 0.45), "#9A8370"),
        vcp(cy(3), trs(9.5, 27, -1, 0, 0, -0.95, 0.45, 7, 0.45), "#9A8370"),
        vcp(cy(3), trs(1, 24, 0, 0, 0, -0.15, 0.55, 8, 0.55), "#9A8370")
      ];
      return merge(o);
    },
    aloeTree: () => {
      // Candelabra euphorbia / giant aloe silhouette
      const o = [
        vcp(cy(5), trs(0, 9, 0, 0, 0, 0, 1.7, 18, 1.7), "#5E7438"),
        ...[[-4.8, 16, 0, 0.42], [4.8, 17, 0, -0.42], [0, 16.5, 4.4, -0.35], [0, 17, -4.4, 0.35]].map(([x, y, z, rz]) => [
          vcp(cy(4), trs(x * 0.65, y - 3, z * 0.65, z ? rz : 0, 0, x ? rz : 0, 1.1, 7.5, 1.1), "#586E34"),
          vcp(cy(4), trs(x, y + 3, z, 0, 0, 0, 1.15, 10, 1.15), "#6E8640")
        ]).flat()
      ];
      return shadeFoliage(merge(o), 0.25, 0.25, 0.20);
    },

    /* ===== VINTER EXTRA (9 Arctic/Alpine Species — breaking repetitive striped cones!) ===== */
    snowspruce: () => {
      // 6-tier heavily snow-laden spruce with drooping jagged boughs
      const o = [vcp(cy(5), trs(0, 5, 0, 0, 0, 0, 1.8, 10, 1.8), "#4D3628")];
      const tiers = [
        [10.5, 12.2, 8.8], [16.5, 10.6, 8.4], [22.2, 9.0, 7.8],
        [27.5, 7.3, 7.2], [32.2, 5.5, 6.4], [36.2, 3.6, 5.4]
      ];
      tiers.forEach(([y, r, h], idx) => {
        o.push(vcp(jaggedCone(getLOD() ? 6 : 8, 3.1 + idx * 1.7), trs(0, y, 0, 0, idx * 0.72, 0, r, h, r), idx % 2 ? "#1F4F42" : "#285E4E"));
        // Thick sculpted snow pillow sitting on upper boughs
        o.push(vcp(jaggedCone(getLOD() ? 6 : 8, 5.2 + idx * 1.3), trs(0, y + h * 0.20, 0, 0, idx * 0.72 + 0.3, 0, r * 0.90, h * 0.52, r * 0.90), "#EEF6FF"));
      });
      return shadeFoliage(merge(o), 0.22, 0.26, 0.26);
    },
    tallSpruce: () => {
      // Dipwing 4.0: Narrow columnar Nordic alpine spruce with irregular snow tufts (no uniform white stripes)
      const o = [vcp(cy(5), trs(0, 8, 0, 0, 0, 0.02, 1.4, 16, 1.4), "#463022")];
      for (let i = 0; i < 6; i++) {
        const y = 13 + i * 6.4, r = 7.4 - i * 0.85, h = 8.4 - i * 0.45;
        o.push(vcp(jaggedCone(getLOD() ? 5 : 7, 9.1 + i * 2.7), trs((i % 2 ? 0.6 : -0.5), y, 0, 0, i * 1.15, (i % 2 ? -0.04 : 0.04), r, h, r * 0.92), i % 2 ? "#153E33" : "#1E5042"));
        if (i >= 2 || i === 0) {
          o.push(cl((i % 2 ? 1.1 : -0.9), y + h * 0.24, 0.4, r * 0.68, h * 0.28, r * 0.64, "#EDF6FF"));
        }
      }
      o.push(cl(0, 50, 0, 2.6, 3.6, 2.6, "#F4FAFF"));
      return shadeFoliage(merge(o), 0.20, 0.24, 0.24);
    },
    windSpruce: () => {
      // Dipwing 4.0: Wind-bent mountain spruce with asymmetric leeward snow pillows
      const o = [vcp(cy(5), trs(0, 7, 0, 0, 0, -0.22, 1.6, 14, 1.6), "#483224")];
      for (let i = 0; i < 5; i++) {
        const y = 12 + i * 5.6, r = 9.4 - i * 1.45, h = 7.2 - i * 0.35;
        const ox = 1.2 + i * 1.45;
        o.push(vcp(jaggedCone(getLOD() ? 5 : 6, 15.1 + i * 2.3), trs(ox, y, 0, 0, i * 0.8, -0.20, r, h, r * 0.82), i % 2 ? "#1C493E" : "#265B4C"));
        o.push(cl(ox + r * 0.26, y + h * 0.20, 0.5, r * 0.62, h * 0.30, r * 0.58, "#E4F1FF"));
      }
      return shadeFoliage(merge(o), 0.20, 0.25, 0.24);
    },
    frostOak: () => {
      // Dipwing 4.0: Broad gnarled winter deciduous oak with bare limbs + frosted silver-blue & snow crown
      const o = [
        vcp(cy(seg()), trs(0, 12, 0, 0, 0, 0.05, 2.8, 24, 2.6), "#443632"),
        vcp(cy(4), trs(-7.5, 23, 1.5, 0.08, 0, 0.62, 1.3, 14, 1.2), "#443632"),
        vcp(cy(4), trs(8.0, 24, -1.2, -0.06, 0, -0.58, 1.3, 14, 1.2), "#443632"),
        vcp(cy(4), trs(1.2, 25, 4.5, 0.42, 0, -0.1, 1.0, 11, 1.0), "#4E3E3A"),
        cl(0, 32, 0, 14.5, 8.8, 12.2, "#6E84A2"),
        cl(-10.5, 29, 2.0, 9.6, 6.6, 8.6, "#5C7290"),
        cl(11.0, 30, -1.5, 10.0, 6.8, 8.8, "#829BB8"),
        cl(0, 37.5, 0, 10.8, 4.8, 9.4, "#E8F3FF"),
        cl(-9.2, 33.5, 2.0, 6.8, 3.2, 6.2, "#F2F8FF"),
        cl(9.8, 34.5, -1.2, 7.2, 3.2, 6.4, "#EDF6FF")
      ];
      return shadeFoliage(merge(o), 0.24, 0.26, 0.26);
    },
    dwarfBirch: () => {
      // Dipwing 4.0: Multi-stemmed luminous white-barked Nordic winter birch cluster with dark bark bands & frost crowns
      const o = [
        vcp(cy(4), trs(-2.8, 10, 0, 0, 0, 0.20, 0.95, 20, 0.95), "#F0EEE9"),
        vcp(cy(4), trs(2.8, 11, 0.6, 0, 0, -0.18, 0.9, 22, 0.9), "#F4F2ED"),
        vcp(cy(4), trs(0, 9, -1.8, 0.16, 0, 0.04, 0.85, 18, 0.85), "#E6E4DE"),
        vcp(cy(4), trs(-2.4, 7.5, 0, 0, 0, 0.20, 1.02, 0.9, 1.02), "#302C2E"),
        vcp(cy(4), trs(2.5, 9.5, 0.6, 0, 0, -0.18, 0.98, 0.9, 0.98), "#302C2E"),
        cl(-5.6, 20, 0.6, 6.4, 4.8, 5.8, "#AAC4DE"),
        cl(5.8, 21.5, 0.6, 6.8, 5.0, 6.0, "#C6DCF0"),
        cl(0, 23, -1.2, 6.2, 4.4, 5.6, "#ECF5FF")
      ];
      return shadeFoliage(merge(o), 0.20, 0.22, 0.20);
    },
    snowJuniper: () => {
      // Dipwing 4.0: Low wide frozen juniper bush with dark evergreen needles, frost twigs & thick snow cap
      const o = [
        vcp(cy(4), trs(0, 2.5, 0, 0, 0, 0, 1.1, 5, 1.1), "#4A362B"),
        cl(0, 6.8, 0, 8.2, 4.8, 7.4, "#245446"),
        cl(-5.6, 5.4, 1.4, 5.4, 3.8, 5.0, "#1D4438"),
        cl(5.8, 5.8, -1.2, 5.6, 3.9, 5.2, "#2F6654"),
        cl(0, 9.8, 0, 7.0, 2.8, 6.2, "#EEF7FF"),
        cl(-4.8, 7.8, 1.2, 4.2, 2.0, 3.8, "#E4F1FF")
      ];
      return shadeFoliage(merge(o), 0.20, 0.24, 0.22);
    },

    /* ===== MAGI EXTRA (9 Bioluminescent Fantasy Species) ===== */
    mushroomCluster: () => {
      // Dipwing 4.0 Form 1: Compact low bioluminescent mushroom cluster for foreground ground (keeps flight lane open)
      const cap = (x, y, z, r, h, c1, c2) => [
        vcp(cy(seg()), trs(x, y * 0.5, z, 0, 0, x * 0.018, r * 0.28, y, r * 0.28), "#C8BCE8"),
        vcp(new T.SphereGeometry(1, seg() + 1, 4, 0, Math.PI * 2, 0, Math.PI * 0.56), trs(x, y - 0.3, z, 0, 0, x * 0.015, r, h, r), c1),
        vcp(new T.CylinderGeometry(r * 0.85, r * 0.26, h * 0.24, seg()), trs(x, y - 0.4, z), c2)
      ];
      return merge([
        ...cap(0, 11.5, 0, 6.2, 4.2, "#7858E0", "#76F0FF"),
        ...cap(-5.8, 7.6, 2.2, 4.2, 3.0, "#A862D8", "#90F4FF"),
        ...cap(5.4, 8.8, -1.8, 4.5, 3.2, "#5E72E8", "#88FFE8"),
        ...cap(1.8, 5.8, 4.0, 3.0, 2.2, "#9268E8", "#B8F6FF")
      ]);
    },
    floatCrownTree: () => {
      // Dipwing 4.0: Sculpted twilight trunk with calmly glowing sapphire-cyan levitating canopy
      const o = [
        vcp(cy(seg()), trs(0, 9.5, 0, 0, 0, 0.05, 1.9, 19, 1.9), "#322658"),
        vcp(cy(4), trs(-3.5, 18, 0, 0, 0, 0.5, 0.8, 7, 0.8), "#322658"),
        vcp(cy(4), trs(3.8, 18.5, 0, 0, 0, -0.48, 0.8, 7, 0.8), "#322658"),
        vcp(new T.IcosahedronGeometry(2.4, 0), trs(0, 22.8, 0, 0.4, 0.6, 0), "#78ECFF"),
        cl(0, 31, 0, 11.5, 7.2, 10.5, "#4E44B0"),
        cl(-7.2, 29.5, 1.5, 7.0, 5.0, 6.5, "#6456C8"),
        cl(7.4, 30, -1, 7.2, 5.2, 6.5, "#4A72D8"),
        cl(0, 36.0, 0, 7.2, 4.4, 6.8, "#7AD8F8")
      ];
      return shadeFoliage(merge(o), 0.30, 0.22, 0.20);
    },
    moonWillow: () => {
      // Dipwing 4.0: Graceful deep-indigo weeping willow with luminous pale-cyan curtains
      const o = [
        vcp(cy(seg()), trs(0, 11, 0, 0, 0, 0.08, 2.0, 22, 2.0), "#342A5E"),
        cl(0, 25, 0, 12.5, 6.0, 11.0, "#4B44A8"),
        cl(-6, 27, 1, 7.5, 4.8, 7.0, "#6258C4"),
        cl(6.5, 26.5, -1, 7.8, 4.8, 7.0, "#4E7ED4"),
        ...[[-8.5, 16, 2], [-4.5, 15, 5], [0, 14.5, 6], [5, 15.5, 4], [8.8, 16, -1], [-5, 15.5, -5], [4.5, 16, -5]].map(([x, y, z], i) =>
          vcp(cy(3), trs(x, y, z, 0, 0, 0, 0.78, 15, 0.78), i % 2 ? "#7CE8FF" : "#B898FF"))
      ];
      return merge(o);
    },
    runeOak: () => {
      // Ancient dark-barked oak with glowing cyan rune veins + deep indigo-teal foliage
      const o = [
        vcp(cy(seg()), trs(0, 11, 0, 0, 0, -0.04, 2.8, 22, 2.6), "#282046"),
        vcp(new T.BoxGeometry(0.7, 14, 0.7), trs(0, 10, 2.5), "#70EAFF"),
        vcp(new T.BoxGeometry(0.6, 10, 0.6), trs(-1.8, 11, 1.8), "#B084F8"),
        cl(0, 27, 0, 14.5, 8.8, 12.5, "#364492"),
        cl(-9.5, 25, 1.5, 9.0, 6.6, 8.2, "#46409C"),
        cl(9.8, 26, -1, 9.4, 6.8, 8.5, "#3668AE"),
        cl(0, 33, 0, 9.6, 5.6, 8.8, "#62B8DC")
      ];
      return shadeFoliage(merge(o), 0.30, 0.24, 0.24);
    },
    crystalPine: () => {
      // Faceted prismatic crystal conifer in calm sapphire/amethyst/cyan
      const o = [vcp(cy(5), trs(0, 6, 0, 0, 0, 0, 1.5, 12, 1.5), "#2F2452")];
      const cols = ["#443898", "#5848B8", "#4A72C8", "#62B2DF", "#96E8FF"];
      for (let i = 0; i < 5; i++) {
        const y = 11 + i * 5.8, r = 9.5 - i * 1.6, h = 8.2 - i * 0.5;
        o.push(vcp(new T.ConeGeometry(r, h, 5), trs(0, y, 0, 0, i * 0.65, 0), cols[i]));
      }
      return merge(o);
    },
    worldTree: () => {
      // Dipwing 4.0 Hero: Enormous enchanted world-tree with twisted glowing cyan roots, luminous trunk veins & cyan-rimmed canopy!
      const o = [
        vcp(cy(seg()), trs(0, 27, 0, 0, 0, 0.03, 5.6, 54, 5.2), "#271C4C"),
        // Twisted flared magical roots + glowing cyan root veins
        ...[0, 1.25, 2.51, 3.77, 5.02].map((a, idx) =>
          vcp(cy(4), trs(Math.cos(a) * 7.5, 7.5, Math.sin(a) * 7.5, Math.sin(a) * 0.56, a + 0.3, -Math.cos(a) * 0.56, 2.5, 19, 1.9), idx % 2 ? "#2E2258" : "#382A6A")),
        ...[0, 2.1, 4.2].map(a =>
          vcp(cy(3), trs(Math.cos(a) * 6.8, 6.5, Math.sin(a) * 6.8, Math.sin(a) * 0.54, a + 0.25, -Math.cos(a) * 0.54, 0.85, 15, 0.85), "#6CF4FF")),
        // Integrated cyan-magic light veins climbing the trunk
        vcp(new T.BoxGeometry(1.3, 38, 1.3), trs(0, 25, 5.0), "#74F6FF"),
        vcp(new T.BoxGeometry(0.95, 28, 0.95), trs(-3.2, 22, 3.8, 0, 0, 0.08), "#5CE4FF"),
        vcp(new T.BoxGeometry(0.95, 28, 0.95), trs(3.4, 24, 3.5, 0, 0, -0.07), "#9CF8FF"),
        // Sweeping ancient boughs
        vcp(cy(4), trs(-17, 49, 2, 0.08, 0, 0.70, 2.3, 28, 2.1), "#30245C"),
        vcp(cy(4), trs(18, 51, -2, -0.08, 0, -0.66, 2.2, 29, 2.1), "#30245C"),
        // Massive wide luminous bioluminescent canopy with cyan-magic rim reflections
        cl(0, 66, 0, 32, 14.5, 23, "#4442AA"),
        cl(-21, 60, 3, 20, 11.0, 16, "#5848BE"),
        cl(22, 62, -3, 21, 11.2, 16, "#3C6AD0"),
        cl(0, 77, -1, 24, 10.5, 17, "#64B4F4"),
        cl(-11, 71, 8, 14, 7.8, 11, "#7CEEFF"),
        cl(12, 72, 7, 14, 7.8, 11, "#98EAFF"),
        // Hanging luminous cyan energy tendrils
        ...[[-23, 42, 2, 24, "#74F2FF"], [-13, 41, -3, 26, "#A6F4FF"], [15, 43, 3, 24, "#74F2FF"], [24, 42, -2, 22, "#94E8FF"]].map(([x, y, z, h, col]) =>
          vcp(cy(3), trs(x, y, z, 0, 0, 0, 0.68, h, 0.68), col))
      ];
      return shadeFoliage(merge(o), 0.28, 0.22, 0.20);
    },
    crystalForest: () => {
      // Dipwing 4.0 Hero: Larger, towering prismatic crystal-forest grove rising from a dark rune-stone base!
      const o = [
        cl(0, 7, 0, 17, 8, 14, "#2A204C"),
        vcp(new T.ConeGeometry(6.6, 74, 5), trs(0, 40, 0, 0.04, 0.2, -0.05), "#70EEFF"),
        vcp(new T.ConeGeometry(5.4, 58, 5), trs(-11, 31, 3, 0.12, 0.8, 0.18), "#8A66EE"),
        vcp(new T.ConeGeometry(5.2, 54, 5), trs(11.5, 29, -2.5, -0.1, 1.3, -0.20), "#547EE8"),
        vcp(new T.ConeGeometry(4.0, 42, 5), trs(-5.2, 23, -8.5, -0.18, 0.4, 0.10), "#A684F8"),
        vcp(new T.ConeGeometry(3.8, 40, 5), trs(6.6, 22, 7.6, 0.18, 1.1, -0.12), "#94F8FF"),
        vcp(new T.ConeGeometry(3.2, 32, 5), trs(-16, 18, -2, 0.08, 0.6, 0.28), "#5CA4F0"),
        vcp(new T.ConeGeometry(3.0, 30, 5), trs(16.5, 17, 3, -0.06, 0.9, -0.26), "#C498FF")
      ];
      return merge(o);
    },

    /* ===== LANDSCAPE OVERHAUL 3.0 HERO GIANT SPECIES ===== */
    giantKapok: () => {
      // Dipwing 4.0: Enormous emergent jungle giant with flared buttress roots, sweeping boughs & hanging lianas!
      const o = [
        vcp(cy(seg()), trs(0, 26, 0, 0, 0, 0.03, 5.2, 52, 4.8), "#62462E"),
        // Dramatic flared buttress roots
        ...[0, 1.25, 2.51, 3.77, 5.02].map(a =>
          vcp(cy(4), trs(Math.cos(a) * 5.8, 8, Math.sin(a) * 5.8, Math.sin(a) * 0.52, a, -Math.cos(a) * 0.52, 2.4, 18, 1.6), "#563C26")),
        // Thick spreading emergent branches
        vcp(cy(4), trs(-14, 46, 2, 0.08, 0, 0.72, 2.2, 26, 2.0), "#583E28"),
        vcp(cy(4), trs(15, 48, -2, -0.08, 0, -0.68, 2.1, 27, 2.0), "#583E28"),
        vcp(cy(4), trs(2, 50, 7, 0.42, 0, -0.1, 1.7, 20, 1.7), "#583E28"),
        // Hanging jungle lianas & leafy vines draping clearly below the boughs
        ...[[-20, 32, 3, 28, "#2A7234"], [-13, 30, -4, 32, "#38883E"], [15, 31, 4, 30, "#2E7838"], [22, 33, -2, 26, "#469A48"], [6, 30, 10, 29, "#2B7436"], [-6, 33, 9, 25, "#3E8E42"], [19, 29, 2, 24, "#56402A"]].map(([x, y, z, h, col]) =>
          vcp(cy(3), trs(x, y, z, 0, 0, (x > 0 ? -0.06 : 0.06), 0.62, h, 0.62), col)),
        // Massive layered emerald emergent canopy
        cl(0, 62, 0, 28, 12.5, 21, "#1A6836"),
        cl(-18, 56, 3, 18, 10.0, 15, "#15582E"),
        cl(19, 58, -3, 19, 10.2, 15, "#247C42"),
        cl(0, 72, -1, 20, 9.5, 15, "#369650"),
        cl(-10, 64, 10, 13.5, 8.0, 11, "#2B8848"),
        cl(11, 65, 9, 13.5, 8.0, 11, "#3DA058")
      ];
      return shadeFoliage(merge(o), 0.30, 0.34, 0.32);
    },
    giantAcacia: () => {
      // Silhouette 2: Monumental split-crown ancient savanna acacia (two clearly staggered canopy shelves + golden rim!)
      const o = [
        vcp(cy(seg()), trs(0, 18, 0, 0, 0, 0.10, 3.2, 36, 3.0), "#4E3020"),
        vcp(cy(4), trs(-13, 35, 2.5, 0.08, 0, 0.72, 1.85, 25, 1.7), "#4C2E1E"),
        vcp(cy(4), trs(13, 42, -2, -0.06, 0, -0.58, 1.8, 28, 1.7), "#4C2E1E"),
        vcp(cy(4), trs(2, 40, 1.5, 0, 0, -0.14, 1.4, 20, 1.4), "#4E3020"),
        // Lower-left broad shelf
        cl(-18, 45, 2.5, 24, 4.8, 15, "#5A6C2A"),
        cl(-20, 48.2, 2.5, 15, 2.8, 10, "#B4963C"),
        // Higher-right sweeping monumental shelf (creates unmistakable stepped asymmetric silhouette)
        cl(12, 56, -1.5, 30, 5.4, 18, "#6E8032"),
        cl(24, 54.5, -2.5, 16, 4.2, 12, "#82923A"),
        cl(12, 60.2, -1.0, 21, 3.2, 13, "#D6B048") // bright warm golden sunset rim
      ];
      return shadeFoliage(merge(o), 0.34, 0.30, 0.26);
    },
    ancientSpruce: () => {
      // Dipwing 4.0: Monumental old snow-laden Nordic spruce with drooping heavy asymmetrical boughs (NOT striped cones!)
      const o = [vcp(cy(seg()), trs(0, 14, 0, 0, 0, 0.02, 3.6, 28, 3.6), "#442D1E")];
      const tiers = [
        [18, 23, 8.5, "#153F32", "#EDF6FF"],
        [30, 19.5, 7.6, "#1B4E3E", "#F2F8FF"],
        [41, 15.8, 6.8, "#164436", "#E8F4FF"],
        [51, 12.0, 5.8, "#205846", "#F4FAFF"],
        [60, 8.2, 4.8, "#1A4D3D", "#EEF7FF"]
      ];
      for (let ti = 0; ti < tiers.length; ti++) {
        const [y, r, h, cGreen, cSnow] = tiers[ti];
        const lobes = getLOD() ? 4 : 5;
        o.push(cl(0, y, 0, r * 0.72, h * 0.72, r * 0.72, cGreen));
        for (let j = 0; j < lobes; j++) {
          const a = (j / lobes) * 6.28 + ti * 0.65;
          const bx = Math.cos(a) * r * 0.56, bz = Math.sin(a) * r * 0.56;
          o.push(cl(bx, y - 1.2 - (j % 2) * 0.8, bz, r * 0.48, h * 0.56, r * 0.46, cGreen));
          o.push(cl(bx * 0.92, y + h * 0.24, bz * 0.92, r * 0.42, h * 0.30, r * 0.40, cSnow));
        }
      }
      o.push(cl(0, 68, 0, 4.6, 5.2, 4.6, "#F6FBFF"));
      return shadeFoliage(merge(o), 0.22, 0.26, 0.24);
    },
    giantMushroom: () => {
      // Dipwing 4.0 Form 3: Colossal terraced hero mushroom with glowing cyan underside gills & hanging spore-lights
      const o = [];
      const caps = [
        [0, 44, 0, 19.5, 9.2, 18.5, "#4E36A4", "#6CEEFF", 3.6],
        [-15, 28, 5, 11.5, 6.0, 11.0, "#6E42B8", "#88F4FF", 2.2],
        [14, 32, -4, 12.5, 6.4, 12.0, "#3E52B8", "#A8B8FF", 2.3]
      ];
      for (const [x, h, z, rx, ry, rz, capCol, gillCol, sr] of caps) {
        o.push(vcp(cy(seg()), trs(x, h * 0.5, z, 0, 0, x * -0.008, sr, h, sr), "#CFC6EE"));
        o.push(vcp(new T.CylinderGeometry(rx * 0.86, sr * 1.15, ry * 0.42, seg() + 1), trs(x, h - ry * 0.05, z), gillCol));
        o.push(cl(x, h + ry * 0.42, z, rx, ry, rz, capCol));
        for (let i = 0; i < 4; i++) {
          const a = i * 1.57 + 0.4;
          o.push(vcp(ico(0), trs(x + Math.cos(a) * rx * 0.52, h + ry * 0.92, z + Math.sin(a) * rz * 0.52, 0, 0, 0, rx * 0.16, ry * 0.15, rz * 0.16), gillCol));
        }
      }
      // Hanging luminous spore strands beneath main cap
      for (let i = 0; i < 4; i++) {
        const a = i * 1.57 + 0.7;
        o.push(vcp(cy(3), trs(Math.cos(a) * 11, 35, Math.sin(a) * 10, 0, 0, 0, 0.42, 13, 0.42), "#78F0FF"));
      }
      return merge(o);
    },

    /* ===== EXTRA GROUND FLORA (all worlds) ===== */
    savannaGrass: () => {
      const o = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * 6.28, h = 5.5 + (i % 3) * 2.2;
        o.push(vcp(new T.ConeGeometry(0.9, h, 3), trs(Math.cos(a) * 1.8, h * 0.45, Math.sin(a) * 1.8, (i % 2 ? 0.28 : -0.22), a, 0.18), i % 2 ? "#D8A84C" : "#C48E38"));
      }
      return merge(o);
    },
    graniteRock: () => merge([
      cl(0, 3.2, 0, 7.2, 4.4, 5.8, "#9A745C"),
      cl(5.2, 2.0, 2.0, 4.2, 2.8, 3.6, "#88644E"),
      cl(-4.4, 1.8, -1.6, 3.8, 2.4, 3.2, "#AD866B")
    ]),
    dryBush: () => merge([
      cl(0, 3.4, 0, 5.5, 3.2, 4.8, "#8A7638"),
      cl(-3.6, 2.6, 1.2, 3.8, 2.5, 3.4, "#74622E"),
      cl(3.8, 2.8, -1, 3.9, 2.6, 3.5, "#9E8A44")
    ]),
    coralRock: () => merge([
      cl(0, 2.8, 0, 6.2, 3.5, 5.0, "#7E8E8C"),
      vcp(cy(5), trs(2.4, 5.2, 1.0, 0.18, 0, -0.22, 1.0, 5.5, 1.0), "#FF7E8A"),
      vcp(cy(5), trs(-2.2, 4.8, -0.8, -0.15, 0, 0.25, 0.9, 4.8, 0.9), "#FFA86A"),
      vcp(ico(0), trs(0, 4.6, 1.8, 0, 0, 0, 2.2, 1.6, 2.0), "#5CE0C8")
    ]),
    icicleCluster: () => merge([
      vcp(new T.ConeGeometry(2.6, 11, 5), trs(0, 5.5, 0, 0, 0.2, 0.06), "#B8E8FF"),
      vcp(new T.ConeGeometry(1.9, 8.2, 5), trs(-3.0, 4.1, 1.2, 0.12, 0.5, 0.18), "#D6F4FF"),
      vcp(new T.ConeGeometry(1.7, 7.2, 5), trs(2.8, 3.6, -1.0, -0.08, 1.1, -0.16), "#9AD8F8"),
      cl(0, 1.4, 0, 5.2, 1.8, 4.6, "#ECF6FF")
    ]),
    snowBoulder: () => merge([
      cl(0, 3.0, 0, 6.8, 4.0, 5.6, "#7A8CA4"),
      cl(0, 5.2, 0, 6.0, 1.8, 5.0, "#F2F8FF"),
      cl(4.5, 1.8, 1.5, 3.8, 2.4, 3.2, "#6B7C94")
    ]),
    floatRock: () => merge([
      cl(0, 14, 0, 5.8, 4.2, 5.2, "#46387A"),
      vcp(new T.ConeGeometry(4.2, 7.5, 5), trs(0, 9.2, 0, Math.PI, 0.3, 0), "#362A64"),
      vcp(new T.ConeGeometry(1.3, 5.2, 4), trs(1.6, 17.8, 0.8, 0.1, 0, -0.15), "#80F4FF"),
      vcp(new T.ConeGeometry(1.0, 4.0, 4), trs(-1.8, 17.2, -0.6, -0.1, 0.5, 0.2), "#D88CFF")
    ]),
    glowFern: () => {
      const o = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28;
        o.push(slabPart([[0, 0], [3.4, 1.6], [6.8, 0.2]], [[0, 0], [3.4, -1.2], [6.8, 0.2]], 0.35,
          trs(0, 1.0, 0, 0.35, a, 0.25), i % 2 ? "#76F0E8" : "#B894FF"));
      }
      return merge(o);
    }
  };
}


/* ---------- Landscape Overhaul 3.0: Horizon Forest Silhouette Clusters (1 draw/world) ---------- */
function createHorizonForestGeo(worldKey, helpers) {
  const { part, merge, trs, lumpy, jaggedCone, cy, cone, ico, shadeFoliage } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  let _s = 301;
  const cl = (x, y, z, sx, sy, sz, col) =>
    vcp(lumpy(new T.IcosahedronGeometry(1, 0), 0.22, (_s += 2.3)), trs(x, y, z, 0, 0, 0, sx, sy, sz), col);
  const o = [];

  if (worldKey === "meadow") {
    // V4 Soft Distant Woodland Treeline: organic overlapping forest masses, zero sharp cones or poles
    o.push(
      createSculptedCanopyGeo({
        cx: 0, cy: 24, cz: 0, rx: 36, ry: 20, rz: 18, leanX: 2.5, profile: "umbrella", lobes: 6, lobeAmp: 0.18, seed: 31.4,
        uSteps: 6, vSteps: 12, underCol: "#446B54", midCol: "#5B8465", sunCol: "#78A07A"
      }),
      createSculptedCanopyGeo({
        cx: -34, cy: 20, cz: -3, rx: 26, ry: 17, rz: 15, leanX: -2.0, profile: "tiered", lobes: 5, lobeAmp: 0.17, seed: 7.2,
        uSteps: 6, vSteps: 11, underCol: "#3E6450", midCol: "#527A60", sunCol: "#6C9473"
      }),
      createSculptedCanopyGeo({
        cx: 34, cy: 22, cz: -2, rx: 28, ry: 18, rz: 15, leanX: 2.0, profile: "tiered", lobes: 5, lobeAmp: 0.16, seed: 19.3,
        uSteps: 6, vSteps: 11, underCol: "#466E56", midCol: "#5D8666", sunCol: "#78A17B"
      })
    );
    return shadeFoliage(merge(o), 0.10, 0.12, 0.10);
  }

  if (worldKey === "tropic") {
    // V5 Soft Distant Rainforest Treeline: lush emerald-jade sculpted jungle domes (zero angular low-poly umbrellas or grey poles!)
    o.push(
      createSculptedCanopyGeo({
        cx: 0, cy: 23, cz: 0, rx: 36, ry: 18, rz: 18, leanX: 2.0, profile: "umbrella", lobes: 6, lobeAmp: 0.17, seed: 31.4,
        uSteps: 6, vSteps: 12, underCol: "#1E6648", midCol: "#348E5C", sunCol: "#62BA74"
      }),
      createSculptedCanopyGeo({
        cx: -34, cy: 19, cz: -3, rx: 27, ry: 15, rz: 15, leanX: -1.8, profile: "broadleaf", lobes: 5, lobeAmp: 0.16, seed: 14.9,
        uSteps: 6, vSteps: 11, underCol: "#1B5E44", midCol: "#2E8256", sunCol: "#54AE6C"
      }),
      createSculptedCanopyGeo({
        cx: 34, cy: 20, cz: -2, rx: 26, ry: 16, rz: 15, leanX: 1.6, profile: "tiered", lobes: 5, lobeAmp: 0.16, seed: 22.7,
        uSteps: 6, vSteps: 11, underCol: "#1D6246", midCol: "#328A5B", sunCol: "#5EB672"
      })
    );
    return shadeFoliage(merge(o), 0.10, 0.12, 0.10);
  }

  if (worldKey === "sunset") {
    // V4 Soft Distant Mediterranean Treeline: gentle golden-lit olive & cypress hillside silhouettes (ZERO flat pancake acacias!)
    o.push(
      createSculptedCanopyGeo({
        cx: 0, cy: 20, cz: 0, rx: 32, ry: 16, rz: 16, leanX: 2.0, profile: "umbrella", lobes: 6, lobeAmp: 0.16, seed: 41.2,
        uSteps: 6, vSteps: 12, underCol: "#4B624E", midCol: "#647E5B", sunCol: "#96A86E"
      }),
      createSculptedCanopyGeo({
        cx: -32, cy: 17, cz: -3, rx: 24, ry: 14, rz: 14, leanX: -1.5, profile: "tiered", lobes: 5, lobeAmp: 0.16, seed: 13.7,
        uSteps: 6, vSteps: 11, underCol: "#445B4B", midCol: "#5C7657", sunCol: "#8C9F6A"
      }),
      createSculptedCanopyGeo({
        cx: 32, cy: 18, cz: -2, rx: 22, ry: 15, rz: 14, leanX: 1.5, profile: "teardrop", lobes: 5, lobeAmp: 0.15, seed: 27.9,
        uSteps: 6, vSteps: 10, underCol: "#465E4C", midCol: "#607A59", sunCol: "#92A46C"
      })
    );
    return shadeFoliage(merge(o), 0.10, 0.12, 0.10);
  }

  if (worldKey === "winter") {
    // V5 Soft Distant Alpine Treeline: organic snow-blanketed spruce & frost-oak hillside silhouettes (zero faceted low-poly cones!)
    o.push(
      createSculptedCanopyGeo({
        cx: 0, cy: 25, cz: 0, rx: 28, ry: 22, rz: 16, leanX: 1.2, profile: "teardrop", lobes: 6, lobeAmp: 0.16, seed: 51.2,
        uSteps: 6, vSteps: 12, underCol: "#466880", midCol: "#8AA8C2", sunCol: "#E4F1FC"
      }),
      createSculptedCanopyGeo({
        cx: -31, cy: 21, cz: -3, rx: 24, ry: 18, rz: 14, leanX: -1.4, profile: "tiered", lobes: 5, lobeAmp: 0.15, seed: 23.8,
        uSteps: 6, vSteps: 11, underCol: "#3E5E78", midCol: "#7E9DB8", sunCol: "#DCEBF8"
      }),
      createSculptedCanopyGeo({
        cx: 32, cy: 19, cz: -2, rx: 25, ry: 16, rz: 14, leanX: 1.5, profile: "broadleaf", lobes: 5, lobeAmp: 0.15, seed: 37.6,
        uSteps: 6, vSteps: 11, underCol: "#4A6A84", midCol: "#8DAAC4", sunCol: "#E8F4FF"
      })
    );
    return shadeFoliage(merge(o), 0.10, 0.12, 0.10);
  }

  // V5 Soft Distant Enchanted Fairytale Treeline: velvety indigo-emerald twilight canopies (zero low-poly purple mushroom/crystal walls!)
  o.push(
    createSculptedCanopyGeo({
      cx: 0, cy: 24, cz: 0, rx: 35, ry: 19, rz: 18, leanX: 2.0, profile: "umbrella", lobes: 6, lobeAmp: 0.18, seed: 63.1,
      uSteps: 6, vSteps: 12, underCol: "#182452", midCol: "#264B72", sunCol: "#488FA0"
    }),
    createSculptedCanopyGeo({
      cx: -34, cy: 20, cz: -3, rx: 26, ry: 16, rz: 15, leanX: -1.6, profile: "tiered", lobes: 5, lobeAmp: 0.16, seed: 29.4,
      uSteps: 6, vSteps: 11, underCol: "#1A2250", midCol: "#2C4274", sunCol: "#5482A8"
    }),
    createSculptedCanopyGeo({
      cx: 33, cy: 21, cz: -2, rx: 25, ry: 17, rz: 15, leanX: 1.5, profile: "broadleaf", lobes: 5, lobeAmp: 0.16, seed: 44.8,
      uSteps: 6, vSteps: 11, underCol: "#162A52", midCol: "#245472", sunCol: "#469A9C"
    })
  );
  return shadeFoliage(merge(o), 0.10, 0.12, 0.10);
}

/* ---------- Landscape Overhaul 3.0: Sculpted Rock / Cliff / Floating Island Formations ---------- */
function createRockFormationGeo(worldKey, helpers) {
  const { part, merge, trs, lumpy, cone, cy } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  let _s = 509;
  const rk = (x, y, z, sx, sy, sz, col) =>
    vcp(lumpy(new T.IcosahedronGeometry(1, 1), 0.24, (_s += 3.1)), trs(x, y, z, 0, 0, 0, sx, sy, sz), col);

  if (worldKey === "meadow") {
    // Smooth mossy river & meadow boulders + rounded pebbles + wildflower tufts
    return merge([
      rk(0, 8, 0, 18, 11.5, 14, "#7B827A"),
      rk(-15, 5, 4, 11.5, 7.5, 10, "#6E766E"),
      rk(14, 6, -3, 12.5, 8.5, 10, "#888E84"),
      rk(-6, 3, 12, 6.5, 3.8, 5.5, "#8E948C"), // smooth river pebble
      rk(8, 3.2, 11, 5.8, 3.4, 5.0, "#767E76"),
      rk(0, 16.5, 0, 15.5, 4.4, 12, "#4F8E3E"), // lush moss cap
      rk(-13, 10.5, 4, 9.0, 3.0, 8, "#5DA048"),
      // Wildflower dots around boulder base
      vcp(new T.IcosahedronGeometry(1, 0), trs(-10, 4.5, 11, 0, 0, 0, 2.2, 1.8, 2.2), "#FFE468"),
      vcp(new T.IcosahedronGeometry(1, 0), trs(11, 5.0, 9, 0, 0, 0, 2.0, 1.6, 2.0), "#F698C8"),
      vcp(new T.IcosahedronGeometry(1, 0), trs(3, 18.8, 5, 0, 0, 0, 1.8, 1.4, 1.8), "#FFF8DC")
    ]);
  }
  if (worldKey === "tropic") {
    // Sculpted coastal beach cliff & volcanic boulders draped with broad jungle ferns & vibrant hibiscus blooms
    return merge([
      rk(0, 9, 0, 19, 12.5, 14, "#7A7E74"),
      rk(-15, 5.5, 4, 12.5, 8.0, 10.5, "#6A7068"),
      rk(14, 6.5, -2, 13.0, 8.8, 10.5, "#888A7E"),
      rk(-7, 3.5, 11, 8.0, 4.2, 7.0, "#948C78"), // warm coastal sandstone shelf
      rk(0, 18, 0, 17, 5.2, 13, "#248644"), // lush jungle foliage drape
      rk(11, 13.5, 1, 10.5, 4.4, 9, "#36A050"),
      rk(-12, 11.5, 5, 9.5, 4.0, 8.5, "#2C924A"),
      // Vibrant tropical blooms nestled in the coastal rocks
      vcp(new T.IcosahedronGeometry(1, 0), trs(-8, 14, 8, 0, 0, 0, 2.8, 2.0, 2.8), "#FF4E78"),
      vcp(new T.IcosahedronGeometry(1, 0), trs(9, 16, 6, 0, 0, 0, 2.6, 1.9, 2.6), "#FF9436"),
      vcp(new T.IcosahedronGeometry(1, 0), trs(1, 21, 5, 0, 0, 0, 2.4, 1.8, 2.4), "#FFD848")
    ]);
  }
  if (worldKey === "sunset") {
    // Forest Refinement V2: low, wide, naturally grounded savanna granite outcrops + dry savanna scrub (never towering behind pipes)
    return merge([
      rk(0, 7.5, 0, 26, 10.5, 17, "#A66646"),
      rk(-19, 5.0, 4, 15, 7.2, 12, "#8F543A"),
      rk(18, 5.8, -3, 16, 7.8, 12, "#BA7852"),
      rk(2, 14.5, -1, 15, 6.2, 11, "#CE8C5E"),
      rk(-9, 12.0, 2, 11, 4.8, 8.5, "#B6724C"),
      rk(-14, 4.5, 12, 8.0, 4.0, 6.8, "#6E7632"),
      rk(12, 4.5, 11, 8.5, 3.8, 7.0, "#828638")
    ]);
  }
  if (worldKey === "winter") {
    // V5: Soft sculpted snowdrifts & grounded cool-slate Nordic granite boulders (zero spiky cyan cones!)
    return merge([
      rk(0, 3.8, 0, 24, 5.8, 17, "#DCEBF8"),
      rk(-15, 3.0, 4, 14, 4.4, 11, "#C6DCF0"),
      rk(15, 3.4, -3, 15, 4.8, 12, "#EAF4FC"),
      rk(9, 5.2, 3.5, 10.5, 4.8, 8.5, "#5E7490"),
      rk(9, 9.2, 3.5, 9.4, 2.4, 7.6, "#F4FAFF"),
      rk(-11, 4.4, 4.2, 8.2, 4.0, 6.8, "#526884"),
      rk(-11, 7.6, 4.2, 7.2, 2.0, 6.0, "#EBF5FF")
    ]);
  }
  // Dipwing 4.0 magic: Dramatic floating stone/crystal island with craggy underside, glowing crystal spires & hanging roots
  return merge([
    rk(0, 5, 0, 24, 9.5, 17, "#3B2E74"),
    vcp(cone(6), trs(0, -14, 0, Math.PI, 0.3, 0, 18.5, 28, 14), "#2A2058"),
    rk(0, 12, 0, 21, 3.8, 15, "#524298"),
    vcp(cone(5), trs(-7, 23, 2, 0, 0.2, 0.14, 4.6, 22, 4.6), "#76F0FF"),
    vcp(cone(5), trs(8, 21, -2, 0, 0.9, -0.18, 4.0, 19, 4.0), "#B484FF"),
    vcp(cone(5), trs(0, 26, -4, -0.06, 0.5, 0.04, 3.4, 24, 3.4), "#C6F8FF"),
    vcp(cy(3), trs(-9, -16, 3, 0, 0, 0.06, 0.65, 22, 0.65), "#6CE4FF"),
    vcp(cy(3), trs(7, -18, -2, 0, 0, -0.05, 0.55, 24, 0.55), "#A882FF")
  ]);
}

/* ---------- Dipwing 4.0: Nordic Winter Log Cabin with Warm Glowing Golden Windows ---------- */
function createWinterCabinGeo(helpers) {
  const { part, merge, trs, cone, cy, lumpy } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  const body = merge([
    // Deep, wide snowbank foundation skirt so cabin sits snugly into hillside slopes
    vcp(lumpy(new T.IcosahedronGeometry(1, 1), 0.14, 91), trs(0, -1.8, 0, 0, 0, 0, 24, 7.2, 19), "#DCEBF8"),
    vcp(lumpy(new T.IcosahedronGeometry(1, 1), 0.12, 97), trs(0, 1.8, 1.5, 0, 0, 0, 19, 3.2, 15), "#F0F7FF"),
    // Warm Nordic dark-spruce timber cabin walls (classic Falu-brown / dark cedar logs)
    vcp(new T.BoxGeometry(22, 13, 16), trs(0, 8.5, 0), "#5E3B28"),
    vcp(new T.BoxGeometry(23.2, 1.6, 17.2), trs(0, 4.2, 0), "#4E2F1F"),
    vcp(new T.BoxGeometry(23.2, 1.6, 17.2), trs(0, 9.0, 0), "#4E2F1F"),
    // Porch overhang beams
    vcp(new T.BoxGeometry(8, 1.2, 5.5), trs(-6, 12.2, 10.2), "#4A2E1E"),
    // Steep pitched dark timber roof + thick overhanging snow blanket
    vcp(cone(4), trs(0, 20.5, 0, 0, Math.PI / 4, 0, 19.5, 12.5, 15.5), "#3C261B"),
    vcp(cone(4), trs(0, 21.8, 0, 0, Math.PI / 4, 0, 20.4, 11.4, 16.4), "#F5FAFF"),
    // Stone chimney with snow rim
    vcp(new T.BoxGeometry(3.6, 9.5, 3.6), trs(6.2, 22.0, -2.5), "#6D7A8C"),
    vcp(new T.BoxGeometry(4.2, 1.4, 4.2), trs(6.2, 27.0, -2.5), "#F0F7FF")
  ]);
  const glow = merge([
    // Warm golden glowing windows (front + side) + warm glowing lantern porch!
    vcp(new T.BoxGeometry(4.2, 4.2, 0.8), trs(-5.2, 9.2, 8.15), "#FFD46A"),
    vcp(new T.BoxGeometry(4.2, 4.2, 0.8), trs(5.2, 9.2, 8.15), "#FFCA54"),
    vcp(new T.BoxGeometry(3.2, 4.0, 0.8), trs(0, 17.2, 7.6), "#FFE088"),
    vcp(new T.BoxGeometry(0.8, 4.0, 4.0), trs(11.15, 9.2, 0), "#FFC852"),
    vcp(new T.BoxGeometry(0.8, 4.0, 4.0), trs(-11.15, 9.2, 0), "#FFC852"),
    // Subtle warm golden snow glow cast right in front of the cabin windows
    vcp(new T.BoxGeometry(16, 0.6, 5.5), trs(0, 2.6, 11.2), "#FFCA6A")
  ]);
  return { body, glow };
}

/* ---------- Dipwing 4.0 Block 3B: Sculpted Floating 3D Feathers (Signature Identity, 1 instanced draw/world) ---------- */
function createFeatherGeo(helpers) {
  const { part, merge, trs, slabPart, cy } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  // Iconic sculpted curved 3D feather: exposed golden/ivory calamus stem + gently arched central rachis + asymmetric notched vanes!
  const o = [
    // Exposed tapered quill/calamus stem at base + central rachis spine
    vcp(cy(5), trs(-0.4, -5.8, 0, 0, 0, 0.14, 0.28, 5.2, 0.28), "#FFF4C8"),
    vcp(cy(5), trs(0.1, 1.2, 0.1, 0, 0, 0.06, 0.34, 12.2, 0.30), "#FFF8E4"),
    // Right vane (broad graceful curve with 2 iconic feather V-notches!)
    slabPart([[0.15, -3.4], [2.6, -1.4], [3.4, 0.8], [1.5, 1.7], [3.1, 2.8], [2.4, 4.8], [0.22, 7.2]],
             [[0.15, -3.4], [0.16, -1.4], [0.16, 0.8], [0.16, 1.7], [0.15, 2.8], [0.12, 4.8], [0.08, 7.2]], 0.26, trs(0, 0, 0.14, 0.05, -0.20, 0.06), "#FFFFFF"),
    // Left vane (slightly narrower, natural asymmetric curvature + subtle upper notch)
    slabPart([[-0.15, -3.4], [-2.1, -1.3], [-2.7, 1.2], [-1.3, 2.3], [-2.2, 3.6], [-1.6, 5.2], [-0.22, 7.2]],
             [[-0.15, -3.4], [-0.16, -1.3], [-0.16, 1.2], [-0.16, 2.3], [-0.15, 3.6], [-0.12, 5.2], [-0.08, 7.2]], 0.26, trs(0, 0, 0.14, 0.05, 0.20, 0.06), "#F5EFE0"),
    // Warm sunlit golden feather tip accent
    slabPart([[0, 4.4], [1.8, 5.3], [0, 7.5]], [[0, 4.4], [-1.5, 5.3], [0, 7.5]], 0.30, trs(0, 0, 0.20, 0.07, 0, 0.06), "#FFE28A")
  ];
  return merge(o);
}

const FEATHER_PALS = {
  meadow: ["#FFE082", "#FFF6DC", "#F4C858"],
  tropic: ["#FFD866", "#74EFE2", "#FFF0B0"],
  sunset: ["#FFB84D", "#F48E4E", "#FFE29C"],
  winter: ["#F0F8FF", "#C4E8FF", "#FFF2CC"],
  magic:  ["#DAB8FF", "#FFE498", "#8CF4FF"]
};

function createFloatingFeathers(parent, worldKey, helpers, opts) {
  const o = opts || {};
  const lo = !!o.low;
  const count = lo ? 6 : 12;
  const geo = createFeatherGeo(helpers);
  const pal = FEATHER_PALS[worldKey] || FEATHER_PALS.meadow;
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    emissive: new T.Color(pal[0]),
    emissiveIntensity: worldKey === "magic" || worldKey === "sunset" ? 0.32 : 0.20
  });
  const mesh = new T.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.name = "floating-feathers-" + worldKey;
  parent.add(mesh);

  let s = (0xFE47 + worldKey.length * 131) >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const items = [];
  for (let i = 0; i < count; i++) {
    // Strictly placed in background depth (d = 760..1650) or low/high outer framing bands — NEVER on Tornis's z=0 flight plane!
    const bgZone = i % 3 !== 0;
    const d = bgZone ? (680 + rnd() * 720) : (260 + rnd() * 150);
    const yBand = bgZone ? (0.14 + rnd() * 0.74) : (i % 2 === 0 ? (0.06 + rnd() * 0.12) : (0.78 + rnd() * 0.14));
    items.push({
      bx: rnd() * 2400,
      d,
      yBand,
      s: bgZone ? (3.2 + rnd() * 2.0) : (1.8 + rnd() * 0.8),
      spd: 22 + rnd() * 24,
      bobAmp: 16 + rnd() * 22,
      bobFreq: 0.65 + rnd() * 0.55,
      ph: rnd() * 6.283,
      rollPh: rnd() * 6.283
    });
    mesh.setColorAt(i, new T.Color(pal[i % pal.length]));
  }
  mesh.instanceColor.needsUpdate = true;

  const _p = new T.Vector3(), _q = new T.Quaternion(), _s = new T.Vector3(), _e = new T.Euler(), _m = new T.Matrix4();
  return {
    mesh,
    update(t, camx, gy, visW, rm) {
      const tt = rm ? 0 : (t || 0);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const span = Math.max(1900, visW(it.d) + 520);
        // Continuous smooth wrap with soft cosine edge fade so feathers NEVER pop or teleport
        const raw = ((it.bx - tt * it.spd) - (camx - span * 0.5));
        const u = ((raw % span) + span) % span / span; // 0..1 across view span
        const x = (camx - span * 0.5) + u * span;
        const edgeFade = Math.sin(Math.min(1, u * 10) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - u) * 10) * Math.PI * 0.5);
        const y = -gy + 70 + it.yBand * 620 + Math.sin(tt * it.bobFreq + it.ph) * it.bobAmp;
        const rx = Math.sin(tt * 0.9 + it.rollPh) * 0.42;
        const ry = tt * 0.45 + it.ph + Math.cos(tt * 0.7 + it.ph) * 0.45;
        const rz = -0.35 + Math.sin(tt * 1.15 + it.ph) * 0.38;
        const sc = it.s * Math.max(0.001, edgeFade);
        _e.set(rx, ry, rz);
        _q.setFromEuler(_e);
        _p.set(x, y, -it.d);
        _s.setScalar(sc);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}

/* ---------- Dipwing 4.0 Block 3B: Tropic Recurring Animated Jungle Cliff Waterfalls (3 instanced draws, High only) ---------- */
function createTropicWaterfallSystem(parent, ridges, helpers, rnd) {
  const { part, merge, trs, lumpy, cy } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  const rk = (x, y, z, sx, sy, sz, col, sd) =>
    vcp(lumpy(new T.IcosahedronGeometry(1, 1), 0.24, sd), trs(x, y, z, 0, 0, 0, sx, sy, sz), col);

  // 1. Sculpted mossy jungle cliff rock niche framing the waterfall
  const cliffGeo = merge([
    rk(-46, 90, -14, 42, 115, 34, "#4C5C4E", 11),
    rk(46, 86, -12, 40, 110, 32, "#566858", 23),
    rk(0, 180, -28, 72, 34, 30, "#3E5042", 37),
    // Lush emerald moss crown ledges on top of the waterfall cliff
    rk(-38, 198, -6, 36, 16, 26, "#248644", 41),
    rk(36, 192, -4, 34, 15, 24, "#2F9A4E", 53),
    rk(0, 206, -16, 52, 14, 22, "#38A856", 67),
    // Wet darker gorge behind the falling water
    rk(0, 88, -32, 38, 108, 22, "#2E403E", 71),
    // Hanging jungle vines framing the cliff lip
    vcp(cy(3), trs(-30, 165, 16, 0, 0, 0.05, 1.4, 48, 1.4), "#2B803C"),
    vcp(cy(3), trs(32, 162, 15, 0, 0, -0.05, 1.4, 44, 1.4), "#369446")
  ]);

  // 2. Animated scrolling turquoise-white water cascade texture
  const c = document.createElement("canvas"); c.width = 64; c.height = 128;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, "rgba(110,235,245,0.25)");
  grad.addColorStop(0.22, "rgba(150,248,255,0.88)");
  grad.addColorStop(0.5, "rgba(235,255,255,0.96)");
  grad.addColorStop(0.78, "rgba(145,246,255,0.88)");
  grad.addColorStop(1, "rgba(110,235,245,0.25)");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = i % 2 ? "rgba(255,255,255,0.72)" : "rgba(180,252,255,0.45)";
    ctx.fillRect((i * 11) % 58, (i * 23) % 116, 3 + (i % 4), 18 + (i % 3) * 10);
  }
  const waterTex = new T.CanvasTexture(c);
  waterTex.wrapS = T.RepeatWrapping || 1000; waterTex.wrapT = T.RepeatWrapping || 1000;
  waterTex.colorSpace = T.SRGBColorSpace;
  const waterGeo = new T.PlaneGeometry(54, 198, 2, 6);
  waterGeo.translate(0, 99, 8);
  const waterMat = new T.MeshBasicMaterial({ map: waterTex, transparent: true, opacity: 0.90, depthWrite: false });

  // 3. Soft foaming mist/spray cushion at waterfall base
  const mistGeo = merge([
    rk(0, 12, 16, 48, 18, 22, "#E8FCFF", 83),
    rk(-26, 8, 20, 26, 12, 16, "#CCF6FA", 89),
    rk(28, 9, 18, 28, 13, 16, "#F4FFFF", 97)
  ]);
  const mistMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false });

  const N = 3;
  const L = ridges[2] || ridges[3];
  const span = L.userData.P;
  const items = [];
  for (let i = 0; i < N; i++) {
    items.push({ bx: (i + 0.35 + rnd() * 0.3) * (span / N), d: 2280 + (i % 2) * 260, s: 2.35 + rnd() * 0.55, ph: rnd() * 6.28 });
  }
  const cliffM = new T.InstancedMesh(cliffGeo, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }), N);
  const waterM = new T.InstancedMesh(waterGeo, waterMat, N);
  const mistM = new T.InstancedMesh(mistGeo, mistMat, N);
  cliffM.frustumCulled = waterM.frustumCulled = mistM.frustumCulled = false;
  cliffM.name = "tropic-wf-cliff"; waterM.name = "tropic-wf-water"; mistM.name = "tropic-wf-mist";
  parent.add(cliffM, waterM, mistM);

  const _p = new T.Vector3(), _q = new T.Quaternion(), _s = new T.Vector3(), _m = new T.Matrix4();
  return {
    update(t, camx, ridgeHeightAt, wrapX, rm) {
      if (!rm) waterTex.offset.y = (t * 1.15) % 1;
      for (let i = 0; i < N; i++) {
        const it = items[i];
        const x = wrapX(it.bx, camx, span);
        const y = ridgeHeightAt(L, x) - 38;
        _q.identity(); _p.set(x, y, -it.d); _s.setScalar(it.s); _m.compose(_p, _q, _s);
        cliffM.setMatrixAt(i, _m);
        waterM.setMatrixAt(i, _m);
        const pulse = rm ? 1 : (1 + 0.09 * Math.sin(t * 2.4 + it.ph));
        _s.set(it.s * pulse, it.s * (0.94 + 0.10 * pulse), it.s);
        _m.compose(_p, _q, _s);
        mistM.setMatrixAt(i, _m);
      }
      cliffM.instanceMatrix.needsUpdate = waterM.instanceMatrix.needsUpdate = mistM.instanceMatrix.needsUpdate = true;
    }
  };
}

/* ---------- Dipwing 4.0 Block 3B: Sunset Atmospheric Horizon Heat Shimmer (1 draw, High only, pauses on rm) ---------- */
function createSunsetHeatShimmer(parent) {
  const geo = new T.PlaneGeometry(1, 1, 24, 4);
  const mat = new T.MeshBasicMaterial({
    color: new T.Color("#FFD68A"),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: T.AdditiveBlending,
    fog: false
  });
  mat.customProgramCacheKey = () => "dipwing4-heat-shimmer";
  mat.onBeforeCompile = sh => {
    sh.uniforms.uVegTime = U.time;
    sh.uniforms.uVegWind = U.wind;
    sh.vertexShader =
      "uniform float uVegTime;\nuniform float uVegWind;\nvarying vec2 vHsUv;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
        "  vHsUv = uv;\n" +
        "  float _w = sin(uv.x * 38.0 + uVegTime * 3.2) * 0.014 + cos(uv.x * 62.0 - uVegTime * 4.6) * 0.009;\n" +
        "  transformed.y += _w * uVegWind * sin(uv.y * 3.14159);\n"
      );
    sh.fragmentShader =
      "uniform float uVegTime;\nuniform float uVegWind;\nvarying vec2 vHsUv;\n" +
      sh.fragmentShader.replace(
        "#include <dithering_fragment>",
        "  float _band = sin(vHsUv.y * 3.14159);\n" +
        "  float _rip = 0.65 + 0.35 * sin(vHsUv.x * 46.0 + vHsUv.y * 14.0 - uVegTime * 4.2 * step(0.01, uVegWind));\n" +
        "  gl_FragColor.a *= _band * _band * _rip;\n" +
        "  #include <dithering_fragment>"
      );
  };
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.name = "sunset-heat-shimmer";
  parent.add(mesh);
  return {
    mesh,
    update(camx, gy, visW) {
      const d = 3900;
      mesh.position.set(camx, -gy + 340, -d);
      mesh.scale.set(visW(d) * 1.25, 420, 1);
    }
  };
}


/* ---------- Premium Forest Overhaul: Sculpted Root-Flared Bark Trunk Geometry ---------- */
function createBarkTrunkGeo() {
  // Unit height (-0.5..+0.5) so existing matrix (base + h/2, scale y=h) places flared roots flush on terrain
  const g = new T.CylinderGeometry(0.42, 0.98, 1.0, 8, 5, false);
  const pos = g.getAttribute("position");
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = y + 0.5;
    const ang = Math.atan2(z, x);
    const rootT = Math.max(0, 1.0 - u / 0.30);
    const rootFlare = 1.0 + rootT * rootT * (0.48 + 0.28 * Math.sin(ang * 4.0 + 0.4));
    const flute = 1.0 + 0.065 * Math.sin(ang * 5.0 + u * 2.4);
    const curve = Math.sin(u * 2.8) * 0.065;
    x = x * rootFlare * flute + curve;
    z = z * rootFlare * flute;
    pos.setXYZ(i, x, y, z);
    const rootAO = 0.68 + 0.32 * Math.min(1, u / 0.30);
    const topAO = 1.0 - 0.18 * Math.max(0, (u - 0.72) / 0.28);
    const groove = 0.92 + 0.11 * Math.cos(ang * 5.0 + u * 1.6);
    const shade = rootAO * topAO * groove;
    col[i * 3] = shade;
    col[i * 3 + 1] = shade * 0.96;
    col[i * 3 + 2] = shade * 0.91;
  }
  g.setAttribute("color", new T.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/* ---------- Premium Forest Overhaul: Sculpted Mossy Tree Stumps & Fallen Logs ---------- */
function createForestFloorPropsGeo(worldKey, helpers) {
  const { part, merge, trs, lumpy, cy } = helpers;
  const vcp = (g, m, c) => part(g, m, c);
  const bark = worldKey === "winter" ? "#4A3C36"
    : (worldKey === "sunset" ? "#5A3828"
    : (worldKey === "magic" ? "#3B2B64"
    : (worldKey === "tropic" ? "#63462C" : "#5B3E26")));
  const barkDark = worldKey === "winter" ? "#382C28"
    : (worldKey === "sunset" ? "#43281C"
    : (worldKey === "magic" ? "#2A1E4C" : "#452D1B"));
  const cutCol = worldKey === "winter" ? "#C8B8A2"
    : (worldKey === "magic" ? "#68D8F0" : "#CFA978");
  const accent = worldKey === "winter" ? "#EEF7FF"
    : (worldKey === "sunset" ? "#A0823E"
    : (worldKey === "magic" ? "#6CE6FF"
    : (worldKey === "tropic" ? "#368E48" : "#5B8E3E")));
  const o = [
    vcp(new T.CylinderGeometry(3.4, 4.8, 6.2, 7), trs(0, 3.0, 0, 0, 0, 0.04), bark),
    vcp(new T.CylinderGeometry(3.1, 3.2, 0.45, 7), trs(0.12, 6.05, 0, 0, 0, 0.04), cutCol),
    vcp(cy(4), trs(3.8, 1.1, 1.6, 0.35, 0.3, -1.1, 1.1, 4.6, 1.0), barkDark),
    vcp(cy(4), trs(-3.6, 1.0, -1.4, -0.3, -0.4, 1.15, 1.0, 4.2, 0.9), barkDark),
    vcp(lumpy(new T.IcosahedronGeometry(1, 0), 0.2, 7.1), trs(-2.6, 4.6, 1.8, 0, 0, 0, 2.2, 1.3, 1.9), accent),
    vcp(new T.CylinderGeometry(1.45, 2.05, 17.5, 6), trs(11.5, 1.55, 3.2, 0.08, 0.36, 1.52), bark),
    vcp(new T.CylinderGeometry(1.3, 1.35, 0.35, 6), trs(3.1, 1.8, 0.3, 0.08, 0.36, 1.52), cutCol),
    vcp(cy(4), trs(14.5, 3.1, 4.0, 0.25, 0.4, 0.65, 0.55, 4.8, 0.55), barkDark),
    vcp(lumpy(new T.IcosahedronGeometry(1, 0), 0.22, 11.4), trs(10.8, 3.2, 3.0, 0, 0, 0, 3.1, 1.05, 1.7), accent)
  ];
  return merge(o);
}


/* ============================================================
   DIPWING — COMPLETE TREE MODEL REDESIGN V3 (Sculpted Stylized 3D)
   Zero broccoli sphere stacking. Zero straight pale bone-pole trunks.
   ============================================================ */
const _V3_SUN = new T.Vector3(0.54, 0.72, 0.43).normalize();

function _v3NormAndUnindex(g, vSteps, uSteps) {
  g.computeVertexNormals();
  // Average seam normals (j=0 and j=vSteps) so there is zero shading seam
  if (vSteps && uSteps) {
    const n = g.getAttribute("normal");
    const row = vSteps + 1;
    for (let i = 0; i <= uSteps; i++) {
      const a = i * row, b = i * row + vSteps;
      const nx = n.getX(a) + n.getX(b), ny = n.getY(a) + n.getY(b), nz = n.getZ(a) + n.getZ(b);
      const len = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(a, nx / len, ny / len, nz / len);
      n.setXYZ(b, nx / len, ny / len, nz / len);
    }
    n.needsUpdate = true;
  }
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  return out;
}

/**
 * Spline-swept organic trunk/branch/root tube with natural taper, curvature,
 * bark fluting, buttress root flare, and warm dark-brown directional bark shading.
 */
function createSculptedTubeGeo(pts, radii, radialSegs, opts) {
  const o = opts || {};
  const m = pts.length;
  const rSeg = radialSegs || 7;
  const seed = o.seed || 1.3;
  const rootFlare = o.rootFlare == null ? 0.0 : o.rootFlare;
  const fluteAmp = o.fluteAmp == null ? 0.075 : o.fluteAmp;
  const barkCol = new T.Color(o.color || "#4B301D");
  const darkCol = new T.Color(o.darkColor || "#352012");
  const lightCol = new T.Color(o.lightColor || "#66432B");

  const P = pts.map(p => new T.Vector3(p[0], p[1], p[2]));
  const tangents = [], normals = [], binormals = [];
  for (let i = 0; i < m; i++) {
    const t = new T.Vector3();
    if (i === 0) t.subVectors(P[1], P[0]);
    else if (i === m - 1) t.subVectors(P[m - 1], P[m - 2]);
    else t.subVectors(P[i + 1], P[i - 1]);
    t.normalize();
    tangents.push(t);
    if (i === 0) {
      const ref = Math.abs(t.x) < 0.85 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1);
      const n = new T.Vector3().crossVectors(t, ref).normalize();
      const b = new T.Vector3().crossVectors(t, n).normalize();
      normals.push(n); binormals.push(b);
    } else {
      const prevN = normals[i - 1];
      const n = prevN.clone().addScaledVector(t, -prevN.dot(t));
      if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
      n.normalize();
      const b = new T.Vector3().crossVectors(t, n).normalize();
      normals.push(n); binormals.push(b);
    }
  }

  const row = rSeg + 1;
  const vCount = m * row;
  const pos = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const uvRepX = o.uvRepX || 2.0, uvRepY = o.uvRepY || 2.4;
  const tmpC = new T.Color();

  for (let i = 0; i < m; i++) {
    const u = i / (m - 1);
    const baseR = radii[i];
    const pi = P[i], ni = normals[i], bi = binormals[i];
    const rootAO = rootFlare > 0 ? (0.70 + 0.30 * Math.min(1, u / 0.28)) : (0.86 + 0.14 * u);
    const topAO = o.topShade ? (1.0 - 0.16 * Math.max(0, (u - 0.72) / 0.28)) : 1.0;

    for (let j = 0; j <= rSeg; j++) {
      const ang = (j / rSeg) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let flare = 1.0;
      if (rootFlare > 0 && u < 0.36) {
        const f = 1.0 - u / 0.36;
        flare = 1.0 + rootFlare * f * f * (0.76 + 0.34 * Math.cos(4 * ang + seed) + 0.16 * Math.sin(3 * ang - seed * 0.7));
      }
      const grooveWave = 0.62 * Math.cos(5 * ang + u * 2.2 + seed) + 0.38 * Math.sin(3 * ang - u * 1.5 + seed * 1.4);
      const flute = 1.0 + fluteAmp * grooveWave;
      const r = baseR * flare * flute;
      const dx = ni.x * ca + bi.x * sa;
      const dy = ni.y * ca + bi.y * sa;
      const dz = ni.z * ca + bi.z * sa;
      const idx = i * row + j;
      pos[idx * 3]     = pi.x + dx * r;
      pos[idx * 3 + 1] = pi.y + dy * r;
      pos[idx * 3 + 2] = pi.z + dz * r;

      // Rich organic bark shading (sun side warm chestnut, shaded side deep walnut)
      const sunDot = dx * _V3_SUN.x + dy * _V3_SUN.y + dz * _V3_SUN.z;
      const grooveShade = 0.90 + 0.12 * grooveWave;
      if (sunDot >= 0) tmpC.copy(barkCol).lerp(lightCol, sunDot * 0.36);
      else tmpC.copy(barkCol).lerp(darkCol, (-sunDot) * 0.45);
      const k = rootAO * topAO * grooveShade;
      col[idx * 3]     = tmpC.r * k;
      col[idx * 3 + 1] = tmpC.g * k;
      col[idx * 3 + 2] = tmpC.b * k;
      uv[idx * 2]     = (j / rSeg) * uvRepX;
      uv[idx * 2 + 1] = u * uvRepY;
    }
  }

  const indices = [];
  for (let i = 0; i < m - 1; i++) {
    for (let j = 0; j < rSeg; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j + 1;
      const d = (i + 1) * row + j;
      // Outward winding: cross(b-a, c-a) = cross(dP/dang, dP/du) = outward
      indices.push(a, b, c, a, c, d);
    }
  }

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  return _v3NormAndUnindex(g, rSeg, m - 1);
}

/** Quadratic Bezier curved branch emerging cleanly from trunk into canopy */
function createCurvedBranch(p0, p1, p2, r0, r1, steps, rSegs, opts) {
  const n = steps || 4;
  const pts = [], rads = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
      u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2]
    ]);
    rads.push(r0 + (r1 - r0) * Math.pow(t, 0.85));
  }
  return createSculptedTubeGeo(pts, rads, rSegs || 5, Object.assign({ fluteAmp: 0.05, rootFlare: 0 }, opts || {}));
}

/** Splayed organic buttress roots gripping below y = 0 into the ground */
function createButtressRoots(opts) {
  const o = opts || {};
  const count = o.count || 4;
  const rBase = o.rBase || 0.22;
  const spread = o.spread || 0.44;
  const height = o.height || 0.28;
  const seed = o.seed || 0.7;
  const bx = o.bx || 0, bz = o.bz || 0;
  const parts = [];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + seed + Math.sin(k * 2.3 + seed) * 0.26;
    const sp = spread * (0.85 + 0.30 * ((Math.sin(k * 3.7 + seed) + 1) * 0.5));
    const ca = Math.cos(a), sa = Math.sin(a);
    const p0 = [bx + ca * rBase * 0.42, height, bz + sa * rBase * 0.42];
    const p1 = [bx + ca * sp * 0.62, height * 0.22, bz + sa * sp * 0.62];
    const p2 = [bx + ca * sp, -0.14, bz + sa * sp];
    parts.push(createCurvedBranch(p0, p1, p2, rBase * 0.46, rBase * 0.16, 3, 4, {
      color: o.color || "#472D1B",
      darkColor: o.darkColor || "#301D10",
      lightColor: o.lightColor || "#5D3C25",
      seed: seed + k * 1.9
    }));
  }
  return parts;
}

/**
 * Sculpted stylized 3D canopy shell (umbrella, tiered, teardrop, or sweeping bough shelf).
 * Creates ONE coherent, asymmetric, organic foliage mass — NOT stacked round spheres!
 */
function createSculptedCanopyGeo(opts) {
  const o = opts || {};
  const uSteps = o.uSteps || 10;
  const vSteps = o.vSteps || 16;
  const rx = o.rx || 1.0, ry = o.ry || 0.65, rz = o.rz == null ? rx * 0.88 : o.rz;
  const cx = o.cx || 0, cy = o.cy || 1.2, cz = o.cz || 0;
  const leanX = o.leanX || 0, leanZ = o.leanZ || 0;
  const profile = o.profile || "umbrella";
  const lobes = o.lobes || 5;
  const lobeAmp = o.lobeAmp == null ? 0.19 : o.lobeAmp;
  const seed = o.seed || 1.7;
  const underCol = new T.Color(o.underCol || "#1C4321");
  const midCol = new T.Color(o.midCol || "#38742F");
  const sunCol = new T.Color(o.sunCol || "#79B84B");

  const row = vSteps + 1;
  const vCount = (uSteps + 1) * row;
  const pos = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const reliefArr = new Float32Array(vCount);

  for (let i = 0; i <= uSteps; i++) {
    const u = i / uSteps;
    let rProf, yProf;
    if (profile === "umbrella") {
      if (u < 0.24) {
        const t = u / 0.24;
        rProf = Math.sin(t * Math.PI * 0.5) * 0.96;
        yProf = -0.36 - 0.08 * Math.sin(t * Math.PI) + 0.15 * t;
      } else {
        const t = (u - 0.24) / 0.76;
        rProf = Math.cos(t * Math.PI * 0.5) * (0.96 + 0.12 * Math.sin(t * Math.PI));
        yProf = -0.21 + 1.21 * Math.pow(Math.sin(t * Math.PI * 0.5), 0.84);
      }
    } else if (profile === "tiered") {
      const th = u * Math.PI;
      const waist = 1.0 - 0.08 * Math.sin(u * Math.PI * 2.0) * Math.sin(th);
      rProf = Math.pow(Math.sin(th), 0.80) * (1.04 + 0.10 * (1 - u)) * waist;
      yProf = -0.46 + 1.46 * u;
    } else if (profile === "teardrop") {
      const th = u * Math.PI;
      rProf = Math.pow(Math.sin(th), 0.76) * (1.16 - 0.36 * u);
      yProf = -0.42 + 1.42 * Math.pow(u, 0.92);
    } else {
      if (u < 0.28) {
        const t = u / 0.28;
        rProf = Math.sin(t * Math.PI * 0.5) * 1.02;
        yProf = -0.28 + 0.10 * t;
      } else {
        const t = (u - 0.28) / 0.72;
        rProf = Math.cos(t * Math.PI * 0.5) * 1.02;
        yProf = -0.18 + 1.18 * Math.pow(Math.sin(t * Math.PI * 0.5), 0.88);
      }
    }

    const edgeWeight = Math.sin(u * Math.PI);
    const crownWeight = Math.sin(Math.min(1, u * 1.15) * Math.PI);
    const tilt = u * u;

    for (let j = 0; j <= vSteps; j++) {
      const v = (j / vSteps) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      // Organic multi-octave botanical leaf-cluster sculpting (lush asymmetric bough pillows, not smooth mushroom caps)
      const broad = 0.52 * Math.sin(lobes * v + seed)
                  + 0.28 * Math.cos((lobes - 2) * v - seed * 1.3 + u * 1.6)
                  + 0.20 * Math.sin((lobes + 2) * v + seed * 0.8 - u * 2.1);
      const leafTuft = 0.55 * Math.cos((lobes + 3) * v + u * 4.2 + seed * 1.7)
                     + 0.45 * Math.sin((lobes + 1) * v - u * 5.0 + seed * 0.9);
      const relief = broad * 0.72 + leafTuft * 0.28;
      const lobeScale = 1.0 + lobeAmp * relief * edgeWeight;
      // Organic undulating lower foliage skirt + sculpted upper crown tufts
      const skirtWave = (0.14 * Math.sin(lobes * v + seed * 1.6)
                      + 0.08 * Math.cos(3 * v - seed)
                      + 0.06 * leafTuft * crownWeight) * edgeWeight;
      const topTuft = u > 0.55 ? 0.08 * Math.sin((lobes - 1) * v + seed) * (1 - u) * 2.2 : 0;

      const x = cx + leanX * tilt + cv * rx * rProf * lobeScale;
      const y = cy + ry * (yProf + skirtWave + topTuft);
      const z = cz + leanZ * tilt + sv * rz * rProf * lobeScale;

      const idx = i * row + j;
      pos[idx * 3]     = x;
      pos[idx * 3 + 1] = y;
      pos[idx * 3 + 2] = z;
      reliefArr[idx] = relief;
    }
  }

  const indices = [];
  for (let i = 0; i < uSteps; i++) {
    for (let j = 0; j < vSteps; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j + 1;
      const d = (i + 1) * row + j;
      indices.push(a, c, b, a, d, c);
    }
  }

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const nAttr = g.getAttribute("normal");
  for (let i = 0; i <= uSteps; i++) {
    const a = i * row, b = i * row + vSteps;
    const nx = nAttr.getX(a) + nAttr.getX(b), ny = nAttr.getY(a) + nAttr.getY(b), nz = nAttr.getZ(a) + nAttr.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    nAttr.setXYZ(a, nx / len, ny / len, nz / len);
    nAttr.setXYZ(b, nx / len, ny / len, nz / len);
  }
  nAttr.needsUpdate = true;

  const tmpC = new T.Color();
  for (let i = 0; i <= uSteps; i++) {
    const u = i / uSteps;
    for (let j = 0; j <= vSteps; j++) {
      const idx = i * row + j;
      const nx = nAttr.getX(idx), ny = nAttr.getY(idx), nz = nAttr.getZ(idx);
      const sunDot = nx * _V3_SUN.x + ny * _V3_SUN.y + nz * _V3_SUN.z;
      const rel = reliefArr[idx];
      // Painterly foliage depth: concave dips hold cool forest shadow, sunlit crests catch warm golden-green light
      const upMix = Math.max(0, Math.min(1, 0.48 * ny + 0.50 + (u - 0.34) * 0.44 + rel * 0.14));
      if (upMix < 0.50) {
        tmpC.copy(underCol).lerp(midCol, upMix / 0.50);
      } else {
        const sunMix = Math.max(0, Math.min(1, ((upMix - 0.50) / 0.50) * 0.68 + Math.max(0, sunDot) * 0.42 + Math.max(0, rel) * 0.12));
        tmpC.copy(midCol).lerp(sunCol, sunMix);
      }
      col[idx * 3]     = tmpC.r;
      col[idx * 3 + 1] = tmpC.g;
      col[idx * 3 + 2] = tmpC.b;
    }
  }
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

function createSculptedConiferTierGeo(opts) {
  const o = opts || {};
  const uSteps = o.uSteps || 5;
  const vSteps = o.vSteps || 18;
  const rx = o.rx || 0.85, ry = o.ry || 0.55, rz = o.rz == null ? rx * 0.94 : o.rz;
  const cx = o.cx || 0, cy = o.cy || 0.5, cz = o.cz || 0;
  const boughs = o.boughs || 6;
  const droop = o.droop == null ? 0.18 : o.droop;
  const seed = o.seed || 2.1;
  const underCol = new T.Color(o.underCol || "#143828");
  const midCol = new T.Color(o.midCol || "#22583E");
  const tipCol = new T.Color(o.tipCol || "#3C7E55");

  // u=0: tucked underside center; u=1: outer bough tips; u=2..uSteps: sweeping upward to neck/tip
  const totalU = uSteps + 1;
  const row = vSteps + 1;
  const vCount = (totalU + 1) * row;
  const pos = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);

  for (let i = 0; i <= totalU; i++) {
    const isUnder = i === 0;
    const t = isUnder ? 0 : (i - 1) / uSteps; // 0 at outer rim, 1 at top apex
    const rSweep = isUnder ? 0.0 : Math.pow(1.0 - t, 0.78);
    const ySweep = isUnder ? 0.14 : Math.pow(t, 1.06);

    for (let j = 0; j <= vSteps; j++) {
      const v = (j / vSteps) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const asym = 1.0 + 0.11 * Math.sin(2 * v + seed * 1.3) + 0.06 * Math.cos(3 * v - seed);
      const rawFrond = 0.5 + 0.5 * Math.cos(boughs * v + seed + 0.35 * Math.sin(2 * v + seed));
      const frond = Math.pow(rawFrond, 0.62);
      const rMod = 0.62 + 0.48 * frond;
      const r = rSweep * rMod * asym;
      // Outer bough fronds droop down gracefully, with a slight organic lift at the tip
      const droopY = isUnder ? 0 : (-droop * (1 - t) * (1 - t) * (0.35 + 0.65 * frond) + (t < 0.15 ? 0.03 * (1 - t / 0.15) * frond : 0));

      const idx = i * row + j;
      pos[idx * 3]     = cx + cv * rx * r;
      pos[idx * 3 + 1] = cy + ry * (ySweep + droopY);
      pos[idx * 3 + 2] = cz + sv * rz * r;
    }
  }

  const indices = [];
  for (let i = 0; i < totalU; i++) {
    for (let j = 0; j < vSteps; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = (i + 1) * row + j + 1;
      const d = (i + 1) * row + j;
      indices.push(a, c, b, a, d, c);
    }
  }

  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const nAttr = g.getAttribute("normal");
  for (let i = 0; i <= totalU; i++) {
    const a = i * row, b = i * row + vSteps;
    const nx = nAttr.getX(a) + nAttr.getX(b), ny = nAttr.getY(a) + nAttr.getY(b), nz = nAttr.getZ(a) + nAttr.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    nAttr.setXYZ(a, nx / len, ny / len, nz / len);
    nAttr.setXYZ(b, nx / len, ny / len, nz / len);
  }
  nAttr.needsUpdate = true;

  const tmpC = new T.Color();
  for (let i = 0; i <= totalU; i++) {
    const isUnder = i === 0;
    const t = isUnder ? 0 : (i - 1) / uSteps;
    for (let j = 0; j <= vSteps; j++) {
      const idx = i * row + j;
      if (isUnder) {
        tmpC.copy(underCol);
      } else {
        const nx = nAttr.getX(idx), ny = nAttr.getY(idx), nz = nAttr.getZ(idx);
        const sunDot = Math.max(0, nx * _V3_SUN.x + ny * _V3_SUN.y + nz * _V3_SUN.z);
        const outerTip = (1 - t) * 0.45 + t * 0.35 + sunDot * 0.45;
        if (ny < 0.05) tmpC.copy(underCol).lerp(midCol, 0.45);
        else tmpC.copy(midCol).lerp(tipCol, Math.max(0, Math.min(1, outerTip - 0.18)));
      }
      col[idx * 3]     = tmpC.r;
      col[idx * 3 + 1] = tmpC.g;
      col[idx * 3 + 2] = tmpC.b;
    }
  }
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/**
 * 5 Visually Distinct AAA Stylized Tree Species for Meadow (and Showcase):
 * A. matureOak     — Wide sweeping umbrella crown, thick grounded curved dark trunk & 3 sturdy branches
 * B. tallForest    — Taller graceful woodland silhouette, longer curved dark trunk, high V-forked branches & layered vertical crown
 * C. youngTree     — Compact smaller sapling (~0.52x mature), proportionally sturdy slim trunk & low teardrop organic crown
 * D. coniferSpruce — 5 sculpted sweeping drooping bough-skirt tiers tapering to a soft spire, dark trunk glimpsed only at base
 * E. ancientTree   — Thick gnarled leaning trunk, prominent buttress roots, bold asymmetric crooked limbs & wind-sculpted multi-level canopy
 *
 * Every model is a SINGLE unified mesh grounded at y = 0 (roots anchor down to y = -0.15).
 * No separate vertical pole mesh!
 */
function buildV3MeadowSpecies(helpers, lo) {
  const { merge, shadeFoliage } = helpers;
  const uS = lo ? 6 : 10;
  const vS = lo ? 11 : 16;
  const tSeg = lo ? 6 : 8;
  const bSeg = lo ? 4 : 5;

  const barkOak  = { color: "#4D321E", darkColor: "#331F12", lightColor: "#68462C" };
  const barkTall = { color: "#553823", darkColor: "#3A2516", lightColor: "#704B30" };
  const barkAnc  = { color: "#3F2818", darkColor: "#29180E", lightColor: "#583A24" };
  const barkCon  = { color: "#452C1B", darkColor: "#2E1C10", lightColor: "#5D3D27" };

  // A. Mature Broadleaf (Monumental wide oak/beech with lush layered asymmetric umbrella crown)
  const matureOak = () => {
    const parts = [
      createSculptedTubeGeo(
        [[0, -0.16, 0], [0.02, 0.16, 0.01], [0.06, 0.50, -0.02], [0.03, 0.84, 0.01], [-0.01, 1.12, 0.0]],
        [0.24, 0.19, 0.155, 0.125, 0.085],
        tSeg,
        Object.assign({ rootFlare: 0.44, fluteAmp: 0.08, seed: 1.4, topShade: true }, barkOak)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.24, spread: 0.48, height: 0.28, seed: 0.8 }, barkOak)),
      createCurvedBranch([0.04, 0.68, 0.0], [-0.34, 0.90, 0.08], [-0.74, 1.12, 0.14], 0.105, 0.045, 4, bSeg, barkOak),
      createCurvedBranch([0.05, 0.72, -0.01], [0.40, 0.96, -0.08], [0.80, 1.18, -0.12], 0.108, 0.046, 4, bSeg, barkOak),
      createCurvedBranch([0.03, 0.78, -0.02], [-0.08, 1.02, -0.34], [-0.14, 1.16, -0.58], 0.085, 0.038, 3, bSeg, barkOak),
      createSculptedCanopyGeo({
        cx: 0.02, cy: 1.40, cz: 0.0, rx: 1.06, ry: 0.64, rz: 0.94,
        leanX: 0.08, leanZ: 0.03, profile: "umbrella", lobes: 5, lobeAmp: 0.20, seed: 2.1,
        uSteps: uS, vSteps: vS, underCol: "#1C4321", midCol: "#38722F", sunCol: "#72AF46"
      }),
      createSculptedCanopyGeo({
        cx: -0.78, cy: 1.24, cz: 0.12, rx: 0.66, ry: 0.44, rz: 0.58,
        leanX: -0.10, leanZ: 0.04, profile: "umbrella", lobes: 5, lobeAmp: 0.19, seed: 5.3,
        uSteps: Math.max(6, uS - 2), vSteps: Math.max(10, vS - 2), underCol: "#193D1E", midCol: "#31682A", sunCol: "#63A03E"
      }),
      createSculptedCanopyGeo({
        cx: 0.80, cy: 1.32, cz: -0.10, rx: 0.70, ry: 0.46, rz: 0.62,
        leanX: 0.12, leanZ: -0.03, profile: "umbrella", lobes: 5, lobeAmp: 0.19, seed: 8.7,
        uSteps: Math.max(6, uS - 2), vSteps: Math.max(10, vS - 2), underCol: "#1F4823", midCol: "#407C35", sunCol: "#7DBA4F"
      }),
      createSculptedCanopyGeo({
        cx: 0.18, cy: 1.72, cz: 0.06, rx: 0.64, ry: 0.42, rz: 0.58,
        leanX: 0.10, leanZ: 0.02, profile: "umbrella", lobes: 4, lobeAmp: 0.18, seed: 12.4,
        uSteps: Math.max(6, uS - 2), vSteps: Math.max(10, vS - 2), underCol: "#255228", midCol: "#4A8A3B", sunCol: "#8AC456"
      })
    ];
    return { geo: shadeFoliage(merge(parts), 0.14, 0.18, 0.16), crownW: 42, crownH: 42 };
  };

  // B. Tall Forest Tree (Stately taller woodland silhouette with cohesive flowing asymmetric crown)
  const tallForest = () => {
    const parts = [
      createSculptedTubeGeo(
        [[0, -0.16, 0], [-0.03, 0.28, 0.01], [-0.07, 0.78, 0.02], [-0.02, 1.28, -0.01], [0.05, 1.76, 0.0]],
        [0.195, 0.16, 0.128, 0.096, 0.064],
        tSeg,
        Object.assign({ rootFlare: 0.38, fluteAmp: 0.07, seed: 3.1, topShade: true }, barkTall)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.195, spread: 0.39, height: 0.25, seed: 2.2 }, barkTall)),
      createCurvedBranch([-0.04, 1.06, 0.0], [-0.30, 1.36, 0.08], [-0.52, 1.64, 0.12], 0.080, 0.034, 4, bSeg, barkTall),
      createCurvedBranch([-0.01, 1.18, -0.01], [0.28, 1.48, -0.06], [0.54, 1.78, -0.10], 0.082, 0.034, 4, bSeg, barkTall),
      createCurvedBranch([0.02, 1.38, 0.0], [0.06, 1.66, 0.20], [0.08, 1.98, 0.24], 0.064, 0.028, 3, bSeg, barkTall),
      createSculptedCanopyGeo({
        cx: -0.06, cy: 1.88, cz: 0.02, rx: 0.84, ry: 0.72, rz: 0.76,
        leanX: -0.06, leanZ: 0.03, profile: "tiered", lobes: 5, lobeAmp: 0.20, seed: 4.4,
        uSteps: uS, vSteps: vS, underCol: "#1E4725", midCol: "#3C7932", sunCol: "#76B249"
      }),
      createSculptedCanopyGeo({
        cx: 0.36, cy: 1.96, cz: -0.08, rx: 0.56, ry: 0.52, rz: 0.52,
        leanX: 0.08, leanZ: -0.02, profile: "umbrella", lobes: 4, lobeAmp: 0.18, seed: 6.8,
        uSteps: Math.max(6, uS - 2), vSteps: Math.max(10, vS - 2), underCol: "#224E28", midCol: "#448337", sunCol: "#82BC4F"
      }),
      createSculptedCanopyGeo({
        cx: 0.04, cy: 2.34, cz: -0.02, rx: 0.64, ry: 0.68, rz: 0.60,
        leanX: 0.10, leanZ: -0.02, profile: "teardrop", lobes: 5, lobeAmp: 0.18, seed: 9.2,
        uSteps: uS, vSteps: vS, underCol: "#25532B", midCol: "#4B8B3B", sunCol: "#8EC657"
      })
    ];
    return { geo: shadeFoliage(merge(parts), 0.14, 0.18, 0.15), crownW: 40, crownH: 43 };
  };

  // C. Young Tree (Smaller compact sapling ~0.52x mature height, proportionally sturdy trunk, low grounded organic crown)
  const youngTree = () => {
    const parts = [
      createSculptedTubeGeo(
        [[0, -0.14, 0], [0.02, 0.16, 0.0], [0.05, 0.44, 0.01], [0.02, 0.72, 0.0]],
        [0.125, 0.10, 0.078, 0.048],
        Math.max(5, tSeg - 1),
        Object.assign({ rootFlare: 0.32, fluteAmp: 0.06, seed: 6.2, topShade: true }, barkTall)
      ),
      ...createButtressRoots(Object.assign({ count: 3, rBase: 0.125, spread: 0.25, height: 0.16, seed: 4.1 }, barkTall)),
      createCurvedBranch([0.04, 0.44, 0.0], [-0.14, 0.60, 0.04], [-0.26, 0.74, 0.06], 0.052, 0.024, 3, 4, barkTall),
      createCurvedBranch([0.04, 0.48, 0.0], [0.18, 0.66, -0.04], [0.30, 0.80, -0.06], 0.050, 0.022, 3, 4, barkTall),
      createSculptedCanopyGeo({
        cx: 0.0, cy: 0.96, cz: 0.0, rx: 0.56, ry: 0.58, rz: 0.52,
        leanX: 0.06, leanZ: 0.02, profile: "teardrop", lobes: 5, lobeAmp: 0.19, seed: 7.5,
        uSteps: Math.max(7, uS - 1), vSteps: Math.max(11, vS - 2),
        underCol: "#245227", midCol: "#4B8B3A", sunCol: "#90C856"
      }),
      createSculptedCanopyGeo({
        cx: 0.32, cy: 0.86, cz: -0.05, rx: 0.34, ry: 0.28, rz: 0.30,
        leanX: 0.05, leanZ: 0, profile: "umbrella", lobes: 4, lobeAmp: 0.16, seed: 11.1,
        uSteps: 5, vSteps: 10, underCol: "#224D25", midCol: "#458336", sunCol: "#85BD51"
      })
    ];
    return { geo: shadeFoliage(merge(parts), 0.12, 0.16, 0.14), crownW: 38, crownH: 38 };
  };

  // D. Stylized Conifer (5 sweeping scalloped evergreen bough-skirt tiers, sturdy dark trunk glimpsed only at base)
  const coniferSpruce = () => {
    const parts = [
      createSculptedTubeGeo(
        [[0, -0.16, 0], [0.01, 0.24, 0.0], [0.03, 0.72, -0.01], [0.01, 1.45, 0.0], [0.0, 2.20, 0.0]],
        [0.18, 0.15, 0.115, 0.075, 0.032],
        Math.max(5, tSeg - 1),
        Object.assign({ rootFlare: 0.38, fluteAmp: 0.07, seed: 8.1 }, barkCon)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.18, spread: 0.36, height: 0.22, seed: 5.5 }, barkCon)),
      createSculptedConiferTierGeo({ cx: 0.02, cy: 0.48, cz: 0.0,  rx: 0.90, ry: 0.68, boughs: 7, droop: 0.22, seed: 1.2, uSteps: lo ? 4 : 5, vSteps: lo ? 14 : 18, underCol: "#123426", midCol: "#1E4E37", tipCol: "#34724E" }),
      createSculptedConiferTierGeo({ cx: -0.02, cy: 0.98, cz: 0.01, rx: 0.78, ry: 0.64, boughs: 6, droop: 0.20, seed: 3.9, uSteps: lo ? 4 : 5, vSteps: lo ? 14 : 18, underCol: "#153A2B", midCol: "#23573E", tipCol: "#3B7A54" }),
      createSculptedConiferTierGeo({ cx: 0.03, cy: 1.46, cz: -0.01, rx: 0.62, ry: 0.60, boughs: 6, droop: 0.18, seed: 6.4, uSteps: lo ? 4 : 5, vSteps: lo ? 12 : 16, underCol: "#184130", midCol: "#286145", tipCol: "#43855C" }),
      createSculptedConiferTierGeo({ cx: -0.01, cy: 1.92, cz: 0.0,  rx: 0.45, ry: 0.56, boughs: 5, droop: 0.15, seed: 9.1, uSteps: 4, vSteps: lo ? 10 : 14, underCol: "#1C4936", midCol: "#2E6B4C", tipCol: "#4C9165" }),
      createSculptedConiferTierGeo({ cx: 0.01, cy: 2.34, cz: 0.0,  rx: 0.28, ry: 0.54, boughs: 5, droop: 0.11, seed: 12.3, uSteps: 4, vSteps: 10, underCol: "#21533D", midCol: "#357655", tipCol: "#589D6F" })
    ];
    return { geo: shadeFoliage(merge(parts), 0.12, 0.16, 0.14), crownW: 40, crownH: 43 };
  };

  // E. Ancient Tree (Gnarled leaning thick trunk, prominent buttress roots, bold asymmetric limbs & lush multi-level wind-sculpted canopy)
  const ancientTree = () => {
    const parts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [-0.06, 0.18, 0.02], [-0.14, 0.56, 0.04], [-0.06, 0.92, 0.0], [0.10, 1.24, -0.02]],
        [0.31, 0.24, 0.195, 0.155, 0.105],
        tSeg,
        Object.assign({ rootFlare: 0.52, fluteAmp: 0.11, seed: 13.7, topShade: true }, barkAnc)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.31, spread: 0.62, height: 0.34, seed: 1.9 }, barkAnc)),
      createCurvedBranch([-0.12, 0.64, 0.02], [-0.58, 0.78, 0.12], [-1.06, 1.00, 0.16], 0.125, 0.052, 4, bSeg, barkAnc),
      createCurvedBranch([-0.04, 0.86, 0.0], [0.44, 1.12, -0.10], [0.92, 1.38, -0.14], 0.120, 0.050, 4, bSeg, barkAnc),
      createCurvedBranch([0.04, 1.04, -0.01], [0.22, 1.32, 0.18], [0.34, 1.56, 0.22], 0.090, 0.040, 3, bSeg, barkAnc),
      createSculptedCanopyGeo({
        cx: -1.04, cy: 1.16, cz: 0.16, rx: 0.80, ry: 0.46, rz: 0.68,
        leanX: -0.14, leanZ: 0.04, profile: "umbrella", lobes: 5, lobeAmp: 0.21, seed: 14.2,
        uSteps: uS, vSteps: vS, underCol: "#193C1E", midCol: "#31682A", sunCol: "#67A13F"
      }),
      createSculptedCanopyGeo({
        cx: 0.08, cy: 1.62, cz: 0.02, rx: 1.02, ry: 0.64, rz: 0.88,
        leanX: 0.16, leanZ: -0.04, profile: "umbrella", lobes: 5, lobeAmp: 0.21, seed: 17.6,
        uSteps: uS, vSteps: vS, underCol: "#1D4422", midCol: "#38722E", sunCol: "#77B247"
      }),
      createSculptedCanopyGeo({
        cx: 0.92, cy: 1.52, cz: -0.12, rx: 0.74, ry: 0.44, rz: 0.62,
        leanX: 0.14, leanZ: -0.03, profile: "umbrella", lobes: 5, lobeAmp: 0.19, seed: 21.3,
        uSteps: Math.max(6, uS - 2), vSteps: Math.max(10, vS - 2), underCol: "#214A24", midCol: "#438036", sunCol: "#84BC4E"
      }),
      createSculptedCanopyGeo({
        cx: 0.34, cy: 1.94, cz: 0.04, rx: 0.56, ry: 0.38, rz: 0.50,
        leanX: 0.14, leanZ: 0.02, profile: "umbrella", lobes: 4, lobeAmp: 0.18, seed: 25.4,
        uSteps: 6, vSteps: 11, underCol: "#255228", midCol: "#4B8B3B", sunCol: "#8EC656"
      })
    ];
    return { geo: shadeFoliage(merge(parts), 0.14, 0.18, 0.16), crownW: 44, crownH: 43 };
  };

  return {
    matureOak: matureOak(),
    tallForest: tallForest(),
    youngTree: youngTree(),
    coniferSpruce: coniferSpruce(),
    ancientTree: ancientTree()
  };
}


/* ============================================================
   DIPWING 0.9.0 — VEGETATION ART QUALITY V4
   AAA Stylized Leaf-Card Canopies with Transferred Spherical Normals,
   Irregular Branching Conifers, Procedural Bark/Foliage CanvasTextures,
   and 5 World-Specific Vegetation Identities.
   ============================================================ */
const V4_TEX = new Map();

function _v4Rng(seed) {
  let s = (Math.floor((seed || 1) * 9301) ^ 0x5A3C9E) >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function getV4Texture(kind) {
  if (V4_TEX.has(kind)) return V4_TEX.get(kind);
  const c = document.createElement("canvas");
  const isBark = kind === "bark";
  c.width = isBark ? 128 : 256;
  c.height = 256;
  const x = c.getContext("2d");
  const rng = _v4Rng(kind.length * 137 + kind.charCodeAt(0) * 31);

  if (kind === "bark") {
    x.fillStyle = "#CFC8BE";
    x.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 42; i++) {
      const bx = rng() * 128;
      const w = 1.6 + rng() * 4.2;
      const dark = rng() < 0.56;
      const alpha = dark ? (0.18 + rng() * 0.24) : (0.14 + rng() * 0.18);
      x.strokeStyle = dark ? ("rgba(48,34,24," + alpha.toFixed(2) + ")") : ("rgba(255,248,236," + alpha.toFixed(2) + ")");
      x.lineWidth = w;
      x.lineCap = "round";
      for (const ox of [-128, 0, 128]) {
        x.beginPath();
        let px = bx + ox;
        x.moveTo(px, 0);
        for (let y = 16; y <= 256; y += 16) {
          px += Math.sin(y * 0.049 + i * 1.7) * 2.1;
          x.lineTo(px, y);
        }
        x.stroke();
      }
    }
    for (let i = 0; i < 65; i++) {
      const lx = rng() * 128, ly = rng() * 256, lw = 4 + rng() * 12;
      x.fillStyle = rng() < 0.65 ? "rgba(42,28,18,0.22)" : "rgba(250,242,230,0.16)";
      x.fillRect(lx, ly, lw, 1.4 + rng() * 1.2);
    }
  } else if (kind === "broadleaf") {
    x.clearRect(0, 0, 256, 256);
    const drawLeaf = (cx, cy, ang, len, wid, lum, warm) => {
      x.save();
      x.translate(cx, cy);
      x.rotate(ang);
      const r = Math.min(255, Math.round(lum + warm * 12));
      const g = Math.min(255, Math.round(lum + 10));
      const b = Math.min(255, Math.round(lum - 8 - warm * 6));
      const r2 = Math.max(120, r - 28), g2 = Math.max(130, g - 24), b2 = Math.max(115, b - 22);
      const gr = x.createLinearGradient(-len * 0.4, 0, len * 0.55, 0);
      gr.addColorStop(0, "rgb(" + r2 + "," + g2 + "," + b2 + ")");
      gr.addColorStop(0.55, "rgb(" + r + "," + g + "," + b + ")");
      gr.addColorStop(1, "rgb(" + Math.min(255, r + 14) + "," + Math.min(255, g + 14) + "," + Math.min(255, b + 8) + ")");
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(-len * 0.46, 0);
      x.bezierCurveTo(-len * 0.18, -wid, len * 0.28, -wid * 0.92, len * 0.56, 0);
      x.bezierCurveTo(len * 0.28, wid * 0.92, -len * 0.18, wid, -len * 0.46, 0);
      x.closePath();
      x.fill();
      x.strokeStyle = "rgba(255,255,245,0.18)";
      x.lineWidth = 1.4;
      x.beginPath();
      x.moveTo(-len * 0.34, 0);
      x.lineTo(len * 0.38, 0);
      x.stroke();
      x.restore();
    };
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + rng() * 0.4;
      const dist = 8 + rng() * 38;
      drawLeaf(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, a + (rng() - 0.5) * 0.8, 66 + rng() * 20, 30 + rng() * 10, 200 + rng() * 20, rng() - 0.4);
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + rng() * 0.32;
      const dist = 42 + rng() * 34;
      drawLeaf(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, a + (rng() - 0.5) * 0.55, 54 + rng() * 20, 22 + rng() * 8, 218 + rng() * 22, rng() - 0.35);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.24;
      const dist = 70 + rng() * 22;
      drawLeaf(128 + Math.cos(a) * dist, 128 + Math.sin(a) * dist, a + (rng() - 0.5) * 0.42, 48 + rng() * 18, 17 + rng() * 7, 232 + rng() * 20, rng() - 0.25);
    }
  } else if (kind === "conifer") {
    x.clearRect(0, 0, 256, 256);
    const drawNeedleTwig = (x0, y0, x1, y1, nPairs, nLen, nWid, baseLum) => {
      const dx = x1 - x0, dy = y1 - y0, ang = Math.atan2(dy, dx);
      x.strokeStyle = "rgba(110,85,68,0.92)";
      x.lineWidth = Math.max(2.2, nWid * 0.72);
      x.lineCap = "round";
      x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
      for (let i = 0; i <= nPairs; i++) {
        const t = i / nPairs;
        const px = x0 + dx * t, py = y0 + dy * t;
        const taper = 0.42 + 0.68 * Math.sin(t * Math.PI * 0.88 + 0.18);
        for (const side of [-1, 1]) {
          for (let sub = 0; sub < 2; sub++) {
            const spread = side * (0.42 + rng() * 0.55);
            const na = ang + spread;
            const len = nLen * taper * (0.76 + rng() * 0.46);
            const lum = Math.min(255, Math.round(baseLum + t * 28 + rng() * 24));
            x.strokeStyle = "rgb(" + Math.max(150, lum - 10) + "," + Math.min(255, lum + 8) + "," + Math.max(148, lum - 8) + ")";
            x.lineWidth = nWid * (0.75 + rng() * 0.45);
            x.lineCap = "round";
            x.beginPath();
            x.moveTo(px, py);
            x.lineTo(px + Math.cos(na) * len, py + Math.sin(na) * len);
            x.stroke();
          }
        }
      }
      for (let k = -2; k <= 2; k++) {
        const na = ang + k * 0.24;
        const len = nLen * (0.62 + rng() * 0.28);
        x.strokeStyle = "rgb(236,252,236)";
        x.lineWidth = nWid * 0.85;
        x.beginPath(); x.moveTo(x1, y1); x.lineTo(x1 + Math.cos(na) * len, y1 + Math.sin(na) * len); x.stroke();
      }
    };
    // Lush layered evergreen bough spray (dense inner needles + feathery jagged outer tips)
    const shoots = [
      [128, 228, 34, 168, 16, 34, 5.8, 182],
      [128, 222, 222, 164, 16, 34, 5.8, 186],
      [128, 196, 26, 124, 16, 34, 5.6, 192],
      [128, 188, 230, 120, 16, 34, 5.6, 195],
      [128, 158, 34, 84, 15, 32, 5.4, 202],
      [128, 150, 222, 80, 15, 32, 5.4, 205],
      [128, 118, 52, 48, 13, 28, 5.2, 212],
      [128, 112, 204, 46, 13, 28, 5.2, 214],
      [128, 82, 76, 26, 11, 24, 4.8, 220],
      [128, 78, 180, 26, 11, 24, 4.8, 222]
    ];
    for (const s of shoots) drawNeedleTwig(...s);
    drawNeedleTwig(128, 242, 128, 18, 24, 36, 6.0, 210);
  } else if (kind === "palm") {
    x.clearRect(0, 0, 256, 256);
    x.strokeStyle = "rgb(210,235,180)";
    x.lineWidth = 6;
    x.lineCap = "round";
    x.beginPath(); x.moveTo(128, 248); x.lineTo(128, 14); x.stroke();
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const py = 240 - t * 222;
      const env = Math.sin(Math.pow(t, 0.78) * Math.PI);
      const len = 24 + env * 94;
      for (const side of [-1, 1]) {
        const lum = Math.round(196 + env * 34 + rng() * 18);
        x.fillStyle = "rgb(" + Math.min(255, lum - 6) + "," + Math.min(255, lum + 12) + "," + Math.max(145, lum - 20) + ")";
        const tipX = 128 + side * len;
        const tipY = py - 18 - (1 - t) * 10 + (rng() - 0.5) * 4;
        const ctrlX = 128 + side * len * 0.55;
        const ctrlY = py - 12;
        x.beginPath();
        x.moveTo(128, py + 3.2);
        x.quadraticCurveTo(ctrlX, ctrlY + 3.6, tipX, tipY);
        x.quadraticCurveTo(ctrlX, ctrlY - 3.6, 128, py - 3.2);
        x.closePath();
        x.fill();
      }
    }
  } else if (kind === "willow") {
    x.clearRect(0, 0, 256, 256);
    const strands = [26, 56, 86, 114, 142, 170, 200, 230];
    for (let s = 0; s < strands.length; s++) {
      const sx = strands[s] + (rng() - 0.5) * 8;
      const botY = 178 + rng() * 68;
      x.strokeStyle = "rgba(185,222,205,0.88)";
      x.lineWidth = 2.4;
      x.beginPath();
      x.moveTo(sx, 6);
      for (let y = 20; y <= botY; y += 20) x.lineTo(sx + Math.sin(y * 0.04 + s) * 4.5, y);
      x.stroke();
      for (let y = 14; y < botY; y += 13) {
        const px = sx + Math.sin(y * 0.04 + s) * 4.5;
        const t = y / botY;
        for (const side of [-1, 1]) {
          const lum = Math.round(192 + t * 44 + rng() * 16);
          x.save();
          x.translate(px + side * 2, y);
          x.rotate(side * (0.45 + rng() * 0.35) + Math.PI * 0.5);
          x.fillStyle = "rgb(" + Math.min(255, lum - 10) + "," + Math.min(255, lum + 10) + "," + Math.min(255, lum + 6) + ")";
          x.beginPath();
          x.ellipse(8, 0, 10 + rng() * 4, 4.2 + rng() * 1.6, 0, 0, Math.PI * 2);
          x.fill();
          x.restore();
        }
        if (rng() < 0.14) {
          x.fillStyle = "rgba(255,252,240,0.95)";
          x.beginPath(); x.arc(px + (rng() - 0.5) * 8, y + 3, 3.2, 0, Math.PI * 2); x.fill();
        }
      }
    }
  }

  const tex = new T.CanvasTexture(c);
  if (isBark) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping || 1000;
  } else {
    tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping || 1001;
  }
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter || 1008;
  tex.magFilter = T.LinearFilter || 1006;
  tex.needsUpdate = true;
  V4_TEX.set(kind, tex);
  return tex;
}

function createV4FoliageMat(opts) {
  const o = opts || {};
  const texKind = o.tex || "broadleaf";
  const amp = o.amp == null ? 0.065 : o.amp;
  const freq = o.freq == null ? 1.35 : o.freq;
  const invH = o.invH == null ? 0.44 : o.invH;
  const alphaTest = o.alphaTest == null ? 0.36 : o.alphaTest;
  const sunsetWarm = o.sunsetWarm == null ? 0.0 : o.sunsetWarm;
  const snowTop = o.snowTop == null ? 0.0 : o.snowTop;
  const glow = !!o.glow;
  const key = "v4f:" + texKind + ":" + amp.toFixed(3) + ":" + freq.toFixed(2) + ":" + invH.toFixed(3) + ":" + alphaTest.toFixed(2) + ":" + sunsetWarm.toFixed(2) + ":" + snowTop.toFixed(2) + ":" + (glow ? 1 : 0);
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);

  const m = new T.MeshLambertMaterial({
    map: getV4Texture(texKind),
    alphaTest,
    side: T.DoubleSide,
    vertexColors: true,
    emissive: glow ? new T.Color(0.04, 0.11, 0.13) : new T.Color(0x000000)
  });

  m.customProgramCacheKey = () => "v4fol-" + key;
  m.onBeforeCompile = sh => {
    sh.uniforms.uVegTime = U.time;
    sh.uniforms.uVegWind = U.wind;
    sh.vertexShader =
      "uniform float uVegTime;\nuniform float uVegWind;\nvarying float vVegH;\nvarying vec3 vVegN;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
        "  float _vh = clamp(position.y * " + invH.toFixed(4) + ", 0.0, 1.0);\n" +
        "  vVegH = _vh;\n" +
        "  float _bend = _vh * _vh;\n" +
        "  #ifdef USE_INSTANCING\n" +
        "    vec3 _wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n" +
        "    vec3 _vnRaw = mat3(modelMatrix) * mat3(instanceMatrix) * normal;\n" +
        "    float _vnLen = length(_vnRaw);\n" +
        "    vVegN = _vnLen > 1e-4 ? (_vnRaw / _vnLen) : vec3(0.0, 1.0, 0.0);\n" +
        "  #else\n" +
        "    vec3 _wp = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n" +
        "    vec3 _vnRaw = mat3(modelMatrix) * normal;\n" +
        "    float _vnLen = length(_vnRaw);\n" +
        "    vVegN = _vnLen > 1e-4 ? (_vnRaw / _vnLen) : vec3(0.0, 1.0, 0.0);\n" +
        "  #endif\n" +
        "  float _ph = _wp.x * 0.013 + _wp.z * 0.008;\n" +
        "  float _sw = sin(uVegTime * " + freq.toFixed(3) + " + _ph) * 0.72 + sin(uVegTime * " + (freq * 2.17).toFixed(3) + " + _ph * 1.9 + position.x * 0.7) * 0.28;\n" +
        "  float _flut = sin(uVegTime * 2.6 + _ph * 2.3 + position.x * 3.1 + position.y * 2.4) * 0.018 * _vh;\n" +
        "  transformed.x += (_sw * _bend * " + amp.toFixed(4) + " + _flut) * uVegWind;\n" +
        "  transformed.z += cos(uVegTime * " + (freq * 0.83).toFixed(3) + " + _ph * 1.3) * _bend * " + (amp * 0.45).toFixed(4) + " * uVegWind;\n"
      );

    sh.fragmentShader =
      "varying float vVegH;\nvarying vec3 vVegN;\n" +
      sh.fragmentShader.replace(
        "#include <dithering_fragment>",
        "  vec3 _vN = normalize(vVegN);\n" +
        "  float _sunW = clamp(dot(_vN, normalize(vec3(-0.42, 0.78, 0.46))) * 0.5 + 0.5, 0.0, 1.0);\n" +
        "  vec3 _coolBounce = vec3(0.045, 0.095, 0.085) * (1.0 - _sunW) * (0.45 + 0.55 * vVegH);\n" +
        "  vec3 _sunLift = vec3(0.105, 0.115, 0.032) * pow(_sunW, 2.2) * (0.50 + 0.50 * vVegH);\n" +
        "  gl_FragColor.rgb += _coolBounce + _sunLift;\n" +
        (sunsetWarm > 0.001
          ? "  float _sRim = pow(clamp(dot(_vN, normalize(vec3(-0.58, 0.42, 0.52))), 0.0, 1.0), 2.0);\n" +
            "  gl_FragColor.rgb += vec3(0.24, 0.15, 0.03) * _sRim * " + sunsetWarm.toFixed(3) + ";\n"
          : "") +
        (snowTop > 0.001
          ? "  float _sn = smoothstep(0.38, 0.84, _vN.y) * (0.65 + 0.35 * vVegH) * " + snowTop.toFixed(3) + ";\n" +
            "  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.91, 0.96, 1.0), _sn);\n"
          : "") +
        "  #include <dithering_fragment>\n"
      );
  };
  MAT_CACHE.set(key, m);
  return m;
}

function createV4BarkMat(opts) {
  const o = opts || {};
  const amp = o.amp == null ? 0.065 : o.amp;
  const freq = o.freq == null ? 1.35 : o.freq;
  const invH = o.invH == null ? 0.44 : o.invH;
  const key = "v4b:" + amp.toFixed(3) + ":" + freq.toFixed(2) + ":" + invH.toFixed(3);
  if (MAT_CACHE.has(key)) return MAT_CACHE.get(key);

  const m = new T.MeshLambertMaterial({
    map: getV4Texture("bark"),
    vertexColors: true
  });
  m.customProgramCacheKey = () => "v4bark-" + key;
  m.onBeforeCompile = sh => {
    sh.uniforms.uVegTime = U.time;
    sh.uniforms.uVegWind = U.wind;
    sh.vertexShader =
      "uniform float uVegTime;\nuniform float uVegWind;\nvarying float vBarkH;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
        "  float _vh = clamp(position.y * " + invH.toFixed(4) + ", 0.0, 1.0);\n" +
        "  vBarkH = _vh;\n" +
        "  float _bend = _vh * _vh;\n" +
        "  #ifdef USE_INSTANCING\n" +
        "    vec3 _wp = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n" +
        "  #else\n" +
        "    vec3 _wp = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;\n" +
        "  #endif\n" +
        "  float _ph = _wp.x * 0.013 + _wp.z * 0.008;\n" +
        "  float _sw = sin(uVegTime * " + freq.toFixed(3) + " + _ph) * 0.72 + sin(uVegTime * " + (freq * 2.17).toFixed(3) + " + _ph * 1.9 + position.x * 0.7) * 0.28;\n" +
        "  transformed.x += _sw * _bend * " + amp.toFixed(4) + " * uVegWind;\n" +
        "  transformed.z += cos(uVegTime * " + (freq * 0.83).toFixed(3) + " + _ph * 1.3) * _bend * " + (amp * 0.45).toFixed(4) + " * uVegWind;\n"
      );
    sh.fragmentShader =
      "varying float vBarkH;\n" +
      sh.fragmentShader.replace(
        "#include <dithering_fragment>",
        "  float _rootAO = mix(0.78, 1.0, smoothstep(0.0, 0.16, vBarkH));\n" +
        "  gl_FragColor.rgb *= _rootAO;\n" +
        "  #include <dithering_fragment>\n"
      );
  };
  MAT_CACHE.set(key, m);
  return m;
}

function mergeV4(parts) {
  let total = 0;
  const list = [];
  for (const raw of parts) {
    if (!raw) continue;
    const g = raw.index ? raw.toNonIndexed() : raw;
    total += g.getAttribute("position").count;
    list.push({ g, owned: g !== raw });
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  const uv  = new Float32Array(total * 2);
  let off = 0;
  for (const item of list) {
    const g = item.g;
    const n = g.getAttribute("position").count;
    pos.set(g.getAttribute("position").array, off * 3);
    const na = g.getAttribute("normal");
    if (na) nor.set(na.array, off * 3);
    const ca = g.getAttribute("color");
    if (ca) col.set(ca.array, off * 3);
    else { for (let i = 0; i < n * 3; i++) col[off * 3 + i] = 1; }
    const ua = g.getAttribute("uv");
    if (ua) uv.set(ua.array, off * 2);
    else { for (let i = 0; i < n; i++) { uv[(off + i) * 2] = 0.5; uv[(off + i) * 2 + 1] = 0.5; } }
    off += n;
    if (item.owned) g.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  out.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  return out;
}

function _pushBentCard(buf, center, right, up, fwd, halfW, halfH, bend, normalFn, colorFn) {
  const pts = [
    [-halfW, -halfH, -bend, 0, 0],
    [0,      -halfH,  bend * 0.45, 0.5, 0],
    [halfW,  -halfH, -bend, 1, 0],
    [-halfW,  halfH, -bend, 0, 1],
    [0,       halfH,  bend * 0.45, 0.5, 1],
    [halfW,   halfH, -bend, 1, 1]
  ];
  const world = pts.map(([lx, ly, lz, u, v]) => {
    const px = center[0] + right[0] * lx + up[0] * ly + fwd[0] * lz;
    const py = center[1] + right[1] * lx + up[1] * ly + fwd[1] * lz;
    const pz = center[2] + right[2] * lx + up[2] * ly + fwd[2] * lz;
    const nm = normalFn(px, py, pz);
    const cl = colorFn(px, py, pz, nm, v);
    return { px, py, pz, nx: nm[0], ny: nm[1], nz: nm[2], r: cl[0], g: cl[1], b: cl[2], u, v };
  });
  const tris = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4];
  for (const idx of tris) {
    const w = world[idx];
    buf.pos.push(w.px, w.py, w.pz);
    buf.nor.push(w.nx, w.ny, w.nz);
    buf.col.push(w.r, w.g, w.b);
    buf.uv.push(w.u, w.v);
  }
}

function _bufToGeo(buf) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(buf.nor, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(buf.col, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(buf.uv, 2));
  return g;
}

function createLeafCardCanopy(lobes, opts) {
  const o = opts || {};
  const lo = !!o.lo;
  const sun = _V3_SUN;
  const buf = { pos: [], nor: [], col: [], uv: [] };
  const parts = [];

  let gcx = 0, gcy = 0, gcz = 0;
  for (const lb of lobes) { gcx += lb.cx; gcy += lb.cy; gcz += lb.cz; }
  gcx /= lobes.length; gcy /= lobes.length; gcz /= lobes.length;

  const tmpC = new T.Color();
  const deepC = new T.Color();
  const midC = new T.Color();
  const sunC = new T.Color();
  const tipC = new T.Color();
  const blosC = new T.Color();

  for (let li = 0; li < lobes.length; li++) {
    const lb = lobes[li];
    const rng = _v4Rng((lb.seed || 1.7) + li * 13.3);
    deepC.set(lb.deepCol || "#1E4B2B");
    midC.set(lb.midCol || "#3D7E39");
    sunC.set(lb.sunCol || "#74B44B");
    tipC.set(lb.tipCol || "#A2D462");
    const hasBlossom = !!lb.blossomCol;
    if (hasBlossom) blosC.set(lb.blossomCol);

    if (lb.core !== false) {
      const coreG = new T.IcosahedronGeometry(1, 0).toNonIndexed();
      const cp = coreG.getAttribute("position");
      const cn = coreG.getAttribute("normal");
      const cc = new Float32Array(cp.count * 3);
      const cu = new Float32Array(cp.count * 2);
      const coreR = lb.coreScale == null ? 0.58 : lb.coreScale;
      for (let i = 0; i < cp.count; i++) {
        const vx = cp.getX(i), vy = cp.getY(i), vz = cp.getZ(i);
        cp.setXYZ(i, lb.cx + vx * lb.rx * coreR, lb.cy + vy * lb.ry * coreR, lb.cz + vz * lb.rz * coreR);
        const len = Math.hypot(vx, vy, vz) || 1;
        cn.setXYZ(i, vx / len, vy / len, vz / len);
        cc[i * 3] = deepC.r * 0.72;
        cc[i * 3 + 1] = deepC.g * 0.72;
        cc[i * 3 + 2] = deepC.b * 0.72;
        cu[i * 2] = 0.5; cu[i * 2 + 1] = 0.5;
      }
      coreG.setAttribute("color", new T.Float32BufferAttribute(cc, 3));
      coreG.setAttribute("uv", new T.Float32BufferAttribute(cu, 2));
      parts.push(coreG);
    }

    const count = Math.max(8, Math.round((lb.count || 28) * (lo ? 0.56 : 1.0)));
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const yDir = 1.0 - 1.88 * u;
      const rRing = Math.sqrt(Math.max(0.01, 1.0 - yDir * yDir));
      const th = i * golden + (rng() - 0.5) * 0.45;
      const dx = Math.cos(th) * rRing;
      const dy = yDir;
      const dz = Math.sin(th) * rRing;

      const isOuter = (i % 3 !== 0);
      const rShell = isOuter ? (0.80 + rng() * 0.24) : (0.56 + rng() * 0.24);
      const cx = lb.cx + dx * lb.rx * rShell;
      const cy = lb.cy + dy * lb.ry * rShell;
      const cz = lb.cz + dz * lb.rz * rShell;

      let fx = dx + (rng() - 0.5) * 0.45;
      let fy = dy * 0.72 + (rng() - 0.5) * 0.35;
      let fz = dz + (rng() - 0.5) * 0.45;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;

      const refX = Math.abs(fy) > 0.88 ? 1 : 0, refY = Math.abs(fy) > 0.88 ? 0 : 1, refZ = 0;
      let rx = refY * fz - refZ * fy, ry = refZ * fx - refX * fz, rz = refX * fy - refY * fx;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      const ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx;

      const roll = rng() * Math.PI * 2;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const R1 = [rx * cr + ux * sr, ry * cr + uy * sr, rz * cr + uz * sr];
      const U1 = [-rx * sr + ux * cr, -ry * sr + uy * cr, -rz * sr + uz * cr];
      const F1 = [fx, fy, fz];

      const szMul = (0.82 + rng() * 0.38) * (lo ? 1.18 : 1.0);
      const hw = (lb.cardW || 0.34) * szMul * 0.5;
      const hh = (lb.cardH || lb.cardW || 0.34) * szMul * 0.5;
      const bend = hw * 0.24;

      const cardJitter = (rng() - 0.5) * 0.14;
      const isBlossom = hasBlossom && isOuter && dy > -0.1 && rng() < (lb.blossomRate || 0.14);
      const aoDepth = isOuter ? 1.0 : 0.80;

      const normalFn = (px, py, pz) => {
        let lnx = (px - lb.cx) / Math.max(0.15, lb.rx);
        let lny = (py - lb.cy) / Math.max(0.15, lb.ry);
        let lnz = (pz - lb.cz) / Math.max(0.15, lb.rz);
        const ll = Math.hypot(lnx, lny, lnz) || 1;
        lnx /= ll; lny /= ll; lnz /= ll;
        let gnx = px - gcx, gny = py - gcy, gnz = pz - gcz;
        const gl = Math.hypot(gnx, gny, gnz) || 1;
        gnx /= gl; gny /= gl; gnz /= gl;
        let nx = lnx * 0.65 + gnx * 0.35;
        let ny = lny * 0.65 + gny * 0.35;
        let nz = lnz * 0.65 + gnz * 0.35;
        const nl = Math.hypot(nx, ny, nz) || 1;
        return [nx / nl, ny / nl, nz / nl];
      };

      const colorFn = (px, py, pz, nm, vCoord) => {
        const sunDot = nm[0] * sun.x + nm[1] * sun.y + nm[2] * sun.z;
        const up = Math.max(0, Math.min(1, nm[1] * 0.45 + 0.52 + sunDot * 0.36 + cardJitter + (vCoord - 0.5) * 0.08));
        if (up < 0.38) tmpC.copy(deepC).lerp(midC, up / 0.38);
        else if (up < 0.76) tmpC.copy(midC).lerp(sunC, (up - 0.38) / 0.38);
        else tmpC.copy(sunC).lerp(tipC, (up - 0.76) / 0.24);
        if (isBlossom) tmpC.lerp(blosC, 0.55 + vCoord * 0.25);
        tmpC.multiplyScalar(aoDepth);
        return [tmpC.r, tmpC.g, tmpC.b];
      };

      _pushBentCard(buf, [cx, cy, cz], R1, U1, F1, hw, hh, bend, normalFn, colorFn);

      if (!lo && isOuter) {
        const F2 = [R1[0] * 0.62 + F1[0] * 0.78, R1[1] * 0.62 + F1[1] * 0.78, R1[2] * 0.62 + F1[2] * 0.78];
        const fl2 = Math.hypot(F2[0], F2[1], F2[2]) || 1;
        F2[0] /= fl2; F2[1] /= fl2; F2[2] /= fl2;
        const R2 = [U1[1] * F2[2] - U1[2] * F2[1], U1[2] * F2[0] - U1[0] * F2[2], U1[0] * F2[1] - U1[1] * F2[0]];
        const rl2 = Math.hypot(R2[0], R2[1], R2[2]) || 1;
        R2[0] /= rl2; R2[1] /= rl2; R2[2] /= rl2;
        _pushBentCard(buf, [cx, cy, cz], R2, U1, F2, hw * 0.88, hh * 0.88, bend * 0.8, normalFn, colorFn);
      }
    }
  }

  parts.push(_bufToGeo(buf));
  return mergeV4(parts);
}

function createConiferBoughCanopy(boughs, opts) {
  const o = opts || {};
  const lo = !!o.lo;
  const sun = _V3_SUN;
  const deepC = new T.Color(o.deepCol || "#163B2C");
  const midC  = new T.Color(o.midCol  || "#265E40");
  const sunC  = new T.Color(o.sunCol  || "#478854");
  const barkOpts = o.barkOpts || { color: "#4A2E1D", darkColor: "#301C10", lightColor: "#63402A" };
  const crownCy = o.crownCy || 1.4;
  const trunkParts = [];
  const buf = { pos: [], nor: [], col: [], uv: [] };
  const tmpC = new T.Color();

  for (let bi = 0; bi < boughs.length; bi++) {
    const b = boughs[bi];
    const rng = _v4Rng((b.seed || 2.1) + bi * 17.3);
    const ca = Math.cos(b.yaw), sa = Math.sin(b.yaw);
    const ox = b.ox || 0, oz = b.oz || 0;
    const droop = b.droop == null ? 0.16 : b.droop;
    const lift = b.tipLift == null ? 0.05 : b.tipLift;

    const p0 = [ox, b.y, oz];
    const p1 = [ox + ca * b.len * 0.55, b.y - droop * 0.72, oz + sa * b.len * 0.55];
    const p2 = [ox + ca * b.len, b.y - droop + lift, oz + sa * b.len];

    if (!lo || bi % 2 === 0) {
      trunkParts.push(createCurvedBranch(p0, p1, p2, b.r0 || 0.055, b.r1 || 0.016, 3, 4, barkOpts));
    }

    const nCards = Math.max(2, Math.round((b.cards || 4) * (lo ? 0.65 : 1.0)));
    for (let k = 0; k < nCards; k++) {
      const t = nCards === 1 ? 0.72 : (0.28 + (k / (nCards - 1)) * 0.76);
      const u = 1 - t;
      const bx = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
      const by = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
      const bz = u * u * p0[2] + 2 * u * t * p1[2] + t * t * p2[2];

      let tx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
      let ty = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
      let tz = 2 * u * (p1[2] - p0[2]) + 2 * t * (p2[2] - p1[2]);
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;

      const sx = -sa, sy = 0, sz = ca;
      let ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      if (uy < 0) { ux = -ux; uy = -uy; uz = -uz; }

      const sideFan = (k % 2 === 0 ? 1 : -1) * (0.22 + rng() * 0.24);
      const cardTilt = (rng() - 0.5) * 0.28;
      const cUp = [tx + sx * sideFan * 0.45, ty + 0.14 + cardTilt * 0.3, tz + sz * sideFan * 0.45];
      const cul = Math.hypot(cUp[0], cUp[1], cUp[2]) || 1;
      cUp[0] /= cul; cUp[1] /= cul; cUp[2] /= cul;

      const cRight = [sx + ux * (sideFan * 0.45), sy + 0.32 * sideFan, sz + uz * (sideFan * 0.45)];
      const crl = Math.hypot(cRight[0], cRight[1], cRight[2]) || 1;
      cRight[0] /= crl; cRight[1] /= crl; cRight[2] /= crl;

      const cFwd = [ux, uy, uz];
      const sizeScale = (1.12 - t * 0.24) * (0.86 + rng() * 0.28) * (lo ? 1.18 : 1.0);
      const hw = (b.cardW || 0.36) * sizeScale * 0.5;
      const hh = (b.cardH || 0.44) * sizeScale * 0.5;
      const jitter = (rng() - 0.5) * 0.12;

      const normalFn = (px, py, pz) => {
        let nx = px * 0.85 + ux * 0.55;
        let ny = (py - crownCy) * 0.35 + 0.65;
        let nz = pz * 0.85 + uz * 0.55;
        const nl = Math.hypot(nx, ny, nz) || 1;
        return [nx / nl, ny / nl, nz / nl];
      };
      const colorFn = (px, py, pz, nm, vCoord) => {
        const sd = nm[0] * sun.x + nm[1] * sun.y + nm[2] * sun.z;
        const hBias = Math.max(0, Math.min(1, (py - (o.baseY || 0.4)) / Math.max(0.5, (o.topY || 2.6) - (o.baseY || 0.4))));
        const m = Math.max(0, Math.min(1, 0.22 + sd * 0.36 + t * 0.28 + hBias * 0.22 + vCoord * 0.14 + jitter));
        if (m < 0.48) tmpC.copy(deepC).lerp(midC, m / 0.48);
        else tmpC.copy(midC).lerp(sunC, (m - 0.48) / 0.52);
        return [tmpC.r, tmpC.g, tmpC.b];
      };

      // Primary pitched needle-bough card tilted downward/outward so broad feathery needles read richly from side camera
      const pUp = [cUp[0] * 0.84 - ux * 0.38, cUp[1] * 0.84 - uy * 0.38, cUp[2] * 0.84 - uz * 0.38];
      const pul = Math.hypot(pUp[0], pUp[1], pUp[2]) || 1;
      pUp[0] /= pul; pUp[1] /= pul; pUp[2] /= pul;
      _pushBentCard(buf, [bx, by + 0.03, bz], cRight, pUp, cFwd, hw * 1.18, hh * 1.12, hw * 0.32, normalFn, colorFn);

      // Crossed vertical-angled needle fan (gives full 3D bough thickness from EVERY horizontal camera angle!)
      if (!lo || k >= nCards - 2) {
        const vUp = [cUp[0] * 0.58 + ux * 0.68, cUp[1] * 0.58 + uy * 0.68, cUp[2] * 0.58 + uz * 0.68];
        const vul = Math.hypot(vUp[0], vUp[1], vUp[2]) || 1;
        vUp[0] /= vul; vUp[1] /= vul; vUp[2] /= vul;
        const vRight = [cRight[0] * 0.72 + cUp[0] * 0.45 * sideFan, cRight[1] * 0.72 - 0.38, cRight[2] * 0.72 + cUp[2] * 0.45 * sideFan];
        const vrl = Math.hypot(vRight[0], vRight[1], vRight[2]) || 1;
        vRight[0] /= vrl; vRight[1] /= vrl; vRight[2] /= vrl;
        _pushBentCard(buf, [bx, by + 0.02, bz], vRight, vUp, cRight, hw * 1.05, hh * 0.96, hw * 0.22, normalFn, colorFn);
      }
    }
  }

  if (o.apex) {
    const ap = o.apex;
    const rng = _v4Rng(ap.seed || 9.3);
    for (let i = 0; i < (lo ? 3 : 5); i++) {
      const a = (i / (lo ? 3 : 5)) * Math.PI * 2 + rng() * 0.45;
      const ca = Math.cos(a), sa = Math.sin(a);
      const R1 = [-sa, 0, ca];
      const U1 = [ca * 0.18, 0.98, sa * 0.18];
      const F1 = [ca, 0.15, sa];
      const hw = (ap.w || 0.30) * (0.85 + rng() * 0.3) * 0.5;
      const hh = (ap.h || 0.56) * (0.85 + rng() * 0.3) * 0.5;
      _pushBentCard(
        buf,
        [ap.x + ca * 0.04, ap.y + hh * 0.45 + (rng() - 0.5) * 0.08, ap.z + sa * 0.04],
        R1, U1, F1, hw, hh, hw * 0.22,
        () => [ca * 0.45, 0.86, sa * 0.45],
        (px, py, pz, nm, vc) => {
          tmpC.copy(midC).lerp(sunC, Math.min(1, 0.35 + vc * 0.55));
          return [tmpC.r, tmpC.g, tmpC.b];
        }
      );
    }
  }

  return { trunkParts, foliageGeo: _bufToGeo(buf) };
}

function createPalmFrondCanopy(topPos, opts) {
  const o = opts || {};
  const count = o.count || 10;
  const len = o.len || 1.25;
  const wid = o.wid || 0.48;
  const droop = o.droop == null ? 0.58 : o.droop;
  const rng = _v4Rng(o.seed || 4.1);
  const deepC = new T.Color(o.deepCol || "#1F6432");
  const midC  = new T.Color(o.midCol  || "#3F9440");
  const sunC  = new T.Color(o.sunCol  || "#84C64E");
  const buf = { pos: [], nor: [], col: [], uv: [] };
  const tmpC = new T.Color();
  const segs = o.lo ? 3 : 4;

  for (let i = 0; i < count; i++) {
    const tier = i % 2;
    const yaw = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.26;
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const rx = -sa, rz = ca;
    const fLen = len * (tier ? 0.88 : 1.06) * (0.90 + rng() * 0.22);
    const fWid = wid * (0.86 + rng() * 0.26) * 0.5;
    const fRise = (tier ? 0.44 : 0.26) * fLen;
    const fDroop = (tier ? droop * 0.72 : droop * 1.12) * fLen;

    const ring = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const r = t * fLen;
      const y = fRise * Math.sin(t * Math.PI * 0.65) - fDroop * t * t;
      const cx = topPos[0] + ca * r;
      const cy = topPos[1] + y;
      const cz = topPos[2] + sa * r;
      const vFold = fWid * 0.18 * Math.sin(t * Math.PI);
      const nx = ca * 0.35, ny = 0.88 - t * 0.35, nz = sa * 0.35;
      const nl = Math.hypot(nx, ny, nz) || 1;
      const nm = [nx / nl, ny / nl, nz / nl];
      tmpC.copy(deepC).lerp(midC, Math.min(1, t * 1.4)).lerp(sunC, Math.max(0, (t - 0.35) / 0.65) * 0.75);
      const c = [tmpC.r, tmpC.g, tmpC.b];
      ring.push([
        { px: cx - rx * fWid, py: cy - vFold, pz: cz - rz * fWid, nm, c, u: 0, v: t },
        { px: cx,             py: cy + vFold * 0.5, pz: cz,       nm, c, u: 0.5, v: t },
        { px: cx + rx * fWid, py: cy - vFold, pz: cz + rz * fWid, nm, c, u: 1, v: t }
      ]);
    }
    for (let s = 0; s < segs; s++) {
      const a = ring[s], b = ring[s + 1];
      const quads = [[a[0], a[1], b[1], b[0]], [a[1], a[2], b[2], b[1]]];
      for (const [v0, v1, v2, v3] of quads) {
        for (const v of [v0, v1, v2, v0, v2, v3]) {
          buf.pos.push(v.px, v.py, v.pz);
          buf.nor.push(v.nm[0], v.nm[1], v.nm[2]);
          buf.col.push(v.c[0], v.c[1], v.c[2]);
          buf.uv.push(v.u, v.v);
        }
      }
    }
  }
  return _bufToGeo(buf);
}

function createWillowCurtainCanopy(anchors, opts) {
  const o = opts || {};
  const deepC = new T.Color(o.deepCol || "#174B58");
  const midC  = new T.Color(o.midCol  || "#2A847D");
  const tipC  = new T.Color(o.tipCol  || "#7EE6D4");
  const buf = { pos: [], nor: [], col: [], uv: [] };
  const tmpC = new T.Color();
  const rng = _v4Rng(o.seed || 7.7);

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const yaw = a.yaw != null ? a.yaw : (rng() * Math.PI * 2);
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    const R1 = [-sa, 0, ca];
    const U1 = [0, 1, 0];
    const F1 = [ca, 0.12, sa];
    const hw = (a.w || 0.52) * 0.5;
    const hh = (a.h || 1.15) * 0.5;
    const center = [a.x, a.y - hh * 0.85, a.z];
    _pushBentCard(
      buf, center, R1, U1, F1, hw, hh, hw * 0.25,
      () => [ca * 0.55, 0.65, sa * 0.55],
      (px, py, pz, nm, vc) => {
        if (vc > 0.5) tmpC.copy(midC).lerp(deepC, (vc - 0.5) * 1.4);
        else tmpC.copy(tipC).lerp(midC, vc * 2.0);
        return [tmpC.r, tmpC.g, tmpC.b];
      }
    );
  }
  return _bufToGeo(buf);
}

function buildV4MeadowSpecies(lo) {
  const tSeg = lo ? 6 : 8;
  const bSeg = lo ? 4 : 5;
  const barkOak  = { color: "#583A26", darkColor: "#392214", lightColor: "#755038", uvRepX: 2.0, uvRepY: 2.6 };
  const barkBeech= { color: "#61493A", darkColor: "#402E23", lightColor: "#806452", uvRepX: 2.0, uvRepY: 3.0 };
  const barkAnc  = { color: "#4E3220", darkColor: "#311D11", lightColor: "#6B4730", uvRepX: 2.4, uvRepY: 2.6 };
  const barkSpr  = { color: "#4D3122", darkColor: "#311D13", lightColor: "#684431", uvRepX: 2.0, uvRepY: 3.2 };
  const barkPine = { color: "#784930", darkColor: "#4E2C1B", lightColor: "#9E6444", uvRepX: 2.0, uvRepY: 3.4 };

  const matureOak = () => {
    const trunkParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [0.02, 0.22, 0.01], [0.06, 0.62, -0.02], [0.04, 1.02, 0.01], [-0.01, 1.38, 0.0]],
        [0.24, 0.19, 0.145, 0.115, 0.072],
        tSeg, Object.assign({ rootFlare: 0.44, fluteAmp: 0.09, seed: 1.4, topShade: true }, barkOak)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.23, spread: 0.48, height: 0.30, seed: 0.8 }, barkOak)),
      createCurvedBranch([0.04, 0.90, 0.0], [-0.36, 1.18, 0.08], [-0.82, 1.38, 0.12], 0.095, 0.036, 4, bSeg, barkOak),
      createCurvedBranch([0.04, 0.96, -0.01], [0.42, 1.24, -0.06], [0.86, 1.44, -0.10], 0.090, 0.034, 4, bSeg, barkOak),
      createCurvedBranch([0.02, 1.08, 0.02], [-0.14, 1.38, 0.36], [-0.30, 1.62, 0.56], 0.072, 0.028, 4, bSeg, barkOak),
      createCurvedBranch([0.01, 1.14, -0.02], [0.18, 1.44, -0.34], [0.34, 1.68, -0.52], 0.068, 0.026, 4, bSeg, barkOak)
    ];
    const pal = { deepCol: "#1E4C2B", midCol: "#3E8039", sunCol: "#72B249", tipCol: "#A0D260" };
    const foliageGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.74, cy: 1.48, cz: 0.10, rx: 0.68, ry: 0.46, rz: 0.58, count: 26, cardW: 0.52, seed: 2.1 }, pal),
      Object.assign({ cx: 0.78,  cy: 1.52, cz: -0.08, rx: 0.66, ry: 0.45, rz: 0.56, count: 26, cardW: 0.52, seed: 5.4 }, pal),
      Object.assign({ cx: 0.02,  cy: 1.78, cz: 0.03, rx: 0.88, ry: 0.60, rz: 0.76, count: 38, cardW: 0.56, seed: 8.8 }, pal),
      Object.assign({ cx: -0.22, cy: 1.68, cz: 0.40, rx: 0.52, ry: 0.38, rz: 0.46, count: 16, cardW: 0.48, seed: 11.2 }, pal),
      Object.assign({ cx: 0.28,  cy: 2.02, cz: -0.14, rx: 0.56, ry: 0.40, rz: 0.50, count: 18, cardW: 0.50, seed: 14.5 }, pal)
    ], { lo });
    return { trunkGeo: mergeV4(trunkParts), foliageGeo, foliageType: "broadleaf", crownW: 43, crownH: 43 };
  };

  const tallBeech = () => {
    const trunkParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [-0.02, 0.34, 0.0], [-0.06, 0.90, 0.02], [-0.02, 1.48, -0.01], [0.04, 1.98, 0.0]],
        [0.19, 0.155, 0.125, 0.095, 0.055],
        tSeg, Object.assign({ rootFlare: 0.38, fluteAmp: 0.065, seed: 3.7, topShade: true }, barkBeech)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.18, spread: 0.38, height: 0.26, seed: 2.3 }, barkBeech)),
      createCurvedBranch([-0.03, 1.32, 0.01], [-0.34, 1.64, 0.06], [-0.60, 1.88, 0.10], 0.072, 0.026, 4, bSeg, barkBeech),
      createCurvedBranch([0.00,  1.44, -0.01], [0.32, 1.76, -0.08], [0.56, 2.02, -0.12], 0.068, 0.024, 4, bSeg, barkBeech),
      createCurvedBranch([0.03,  1.76, 0.0], [-0.14, 2.12, -0.10], [-0.22, 2.42, -0.14], 0.054, 0.022, 4, bSeg, barkBeech)
    ];
    const pal = { deepCol: "#23542F", midCol: "#4B8E3E", sunCol: "#83C04E", tipCol: "#B4DE6B" };
    const foliageGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.52, cy: 1.96, cz: 0.08, rx: 0.54, ry: 0.42, rz: 0.48, count: 22, cardW: 0.48, seed: 3.2 }, pal),
      Object.assign({ cx: 0.50,  cy: 2.08, cz: -0.08, rx: 0.52, ry: 0.40, rz: 0.46, count: 22, cardW: 0.48, seed: 6.7 }, pal),
      Object.assign({ cx: 0.02,  cy: 2.34, cz: 0.02, rx: 0.72, ry: 0.58, rz: 0.62, count: 34, cardW: 0.52, seed: 9.9 }, pal),
      Object.assign({ cx: -0.10, cy: 2.74, cz: -0.05, rx: 0.50, ry: 0.40, rz: 0.44, count: 20, cardW: 0.48, seed: 13.4 }, pal)
    ], { lo });
    return { trunkGeo: mergeV4(trunkParts), foliageGeo, foliageType: "broadleaf", crownW: 41, crownH: 44 };
  };

  const ancientOak = () => {
    const trunkParts = [
      createSculptedTubeGeo(
        [[0, -0.20, 0], [0.05, 0.24, 0.03], [0.14, 0.64, -0.02], [0.06, 1.06, 0.04], [-0.04, 1.44, 0.0]],
        [0.31, 0.24, 0.185, 0.145, 0.088],
        tSeg, Object.assign({ rootFlare: 0.54, fluteAmp: 0.12, seed: 9.2, topShade: true }, barkAnc)
      ),
      ...createButtressRoots(Object.assign({ count: 6, rBase: 0.30, spread: 0.62, height: 0.38, seed: 7.4 }, barkAnc)),
      createCurvedBranch([0.10, 0.78, 0.02], [-0.46, 0.96, 0.14], [-1.04, 1.16, 0.18], 0.125, 0.046, 5, bSeg, barkAnc),
      createCurvedBranch([0.08, 1.02, -0.02], [0.54, 1.32, -0.08], [0.98, 1.54, -0.14], 0.110, 0.040, 5, bSeg, barkAnc),
      createCurvedBranch([0.00, 1.24, 0.02], [-0.26, 1.58, 0.28], [-0.46, 1.82, 0.42], 0.082, 0.030, 4, bSeg, barkAnc),
      createCurvedBranch([-0.02, 1.30, -0.02], [0.24, 1.66, -0.24], [0.46, 1.94, -0.34], 0.078, 0.028, 4, bSeg, barkAnc)
    ];
    const pal = { deepCol: "#194326", midCol: "#346E30", sunCol: "#67A440", tipCol: "#96C856" };
    const foliageGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.96, cy: 1.32, cz: 0.18, rx: 0.68, ry: 0.44, rz: 0.56, count: 26, cardW: 0.52, seed: 14.1 }, pal),
      Object.assign({ cx: -0.46, cy: 1.58, cz: 0.14, rx: 0.54, ry: 0.42, rz: 0.48, count: 18, cardW: 0.50, seed: 15.8 }, pal),
      Object.assign({ cx: 0.92,  cy: 1.62, cz: -0.12, rx: 0.68, ry: 0.46, rz: 0.58, count: 26, cardW: 0.52, seed: 17.5 }, pal),
      Object.assign({ cx: 0.02,  cy: 1.82, cz: 0.04, rx: 0.92, ry: 0.60, rz: 0.78, count: 38, cardW: 0.56, seed: 21.2 }, pal),
      Object.assign({ cx: 0.32,  cy: 2.12, cz: -0.14, rx: 0.58, ry: 0.40, rz: 0.50, count: 20, cardW: 0.50, seed: 25.8 }, pal)
    ], { lo });
    return { trunkGeo: mergeV4(trunkParts), foliageGeo, foliageType: "broadleaf", crownW: 45, crownH: 43 };
  };

  const nordicSpruce = () => {
    const trunkParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [0.01, 0.35, 0.0], [0.03, 0.95, -0.01], [0.01, 1.72, 0.01], [-0.01, 2.52, 0.0]],
        [0.175, 0.145, 0.11, 0.068, 0.022],
        Math.max(5, tSeg - 1), Object.assign({ rootFlare: 0.38, fluteAmp: 0.08, seed: 8.1 }, barkSpr)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.17, spread: 0.36, height: 0.22, seed: 5.5 }, barkSpr))
    ];
    const rng = _v4Rng(42.7);
    const boughs = [];
    const nB = 28;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nB; i++) {
      const t = i / (nB - 1);
      const y = 0.46 + t * 1.98 + (rng() - 0.5) * 0.07;
      const yaw = i * golden + (rng() - 0.5) * 0.38;
      const env = Math.pow(1.0 - t * 0.85, 0.85) * (0.78 + rng() * 0.42);
      const len = 0.22 + env * 0.84;
      const droop = (0.28 - t * 0.18) * (0.80 + rng() * 0.42);
      boughs.push({
        y, yaw, len, droop, tipLift: 0.08 * (1 - t * 0.5),
        r0: 0.052 * (1 - t * 0.55), r1: 0.014,
        cards: t < 0.55 ? 4 : 3,
        cardW: 0.56 - t * 0.18,
        cardH: 0.62 - t * 0.20,
        seed: 3.1 + i * 2.7
      });
    }
    const con = createConiferBoughCanopy(boughs, {
      lo, barkOpts: barkSpr, crownCy: 1.45, baseY: 0.38, topY: 2.78,
      deepCol: "#14382A", midCol: "#235C3E", sunCol: "#438452",
      apex: { x: -0.01, y: 2.48, z: 0.0, w: 0.44, h: 0.68, seed: 11.7 }
    });
    return { trunkGeo: mergeV4([...trunkParts, ...con.trunkParts]), foliageGeo: con.foliageGeo, foliageType: "conifer", crownW: 41, crownH: 44 };
  };

  const scotsPine = () => {
    const trunkParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [-0.03, 0.42, 0.01], [-0.08, 1.04, -0.02], [0.02, 1.66, 0.02], [0.08, 2.26, 0.0]],
        [0.18, 0.15, 0.125, 0.098, 0.062],
        tSeg, Object.assign({ rootFlare: 0.36, fluteAmp: 0.075, seed: 16.4 }, barkPine)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.17, spread: 0.38, height: 0.24, seed: 12.1 }, barkPine)),
      createCurvedBranch([-0.06, 0.94, 0.0], [-0.22, 0.98, 0.06], [-0.30, 0.94, 0.09], 0.036, 0.012, 3, 4, barkPine),
      createCurvedBranch([-0.02, 1.30, -0.01], [0.16, 1.36, -0.06], [0.24, 1.32, -0.08], 0.032, 0.011, 3, 4, barkPine)
    ];
    const boughs = [
      { ox: 0.01, oz: 0.01, y: 1.62, yaw: 2.95, len: 0.92, droop: 0.06, tipLift: 0.16, r0: 0.062, r1: 0.022, cards: 5, cardW: 0.62, cardH: 0.56, seed: 1.3 },
      { ox: 0.02, oz: 0.01, y: 1.70, yaw: 0.15, len: 0.84, droop: 0.04, tipLift: 0.14, r0: 0.058, r1: 0.020, cards: 5, cardW: 0.60, cardH: 0.54, seed: 4.2 },
      { ox: 0.03, oz: 0.01, y: 1.82, yaw: 1.55, len: 0.80, droop: 0.02, tipLift: 0.16, r0: 0.054, r1: 0.020, cards: 5, cardW: 0.60, cardH: 0.54, seed: 7.1 },
      { ox: 0.04, oz: 0.0,  y: 1.92, yaw: 4.45, len: 0.82, droop: 0.02, tipLift: 0.16, r0: 0.052, r1: 0.018, cards: 5, cardW: 0.60, cardH: 0.54, seed: 9.8 },
      { ox: 0.06, oz: 0.0,  y: 2.04, yaw: 2.40, len: 0.76, droop: -0.04, tipLift: 0.14, r0: 0.048, r1: 0.018, cards: 5, cardW: 0.62, cardH: 0.56, seed: 12.5 },
      { ox: 0.07, oz: 0.0,  y: 2.12, yaw: 5.70, len: 0.72, droop: -0.06, tipLift: 0.14, r0: 0.046, r1: 0.018, cards: 5, cardW: 0.62, cardH: 0.56, seed: 15.2 },
      { ox: 0.08, oz: 0.0,  y: 2.20, yaw: 0.90, len: 0.62, droop: -0.10, tipLift: 0.12, r0: 0.042, r1: 0.016, cards: 4, cardW: 0.62, cardH: 0.54, seed: 18.4 },
      { ox: 0.08, oz: 0.0,  y: 2.24, yaw: 3.65, len: 0.58, droop: -0.12, tipLift: 0.10, r0: 0.040, r1: 0.016, cards: 4, cardW: 0.60, cardH: 0.52, seed: 20.6 }
    ];
    const con = createConiferBoughCanopy(boughs, {
      lo, barkOpts: barkPine, crownCy: 2.08, baseY: 1.48, topY: 2.75,
      deepCol: "#1B462E", midCol: "#2F6B3E", sunCol: "#5A9650",
      apex: { x: 0.08, y: 2.26, z: 0.0, w: 0.72, h: 0.58, seed: 22.1 }
    });
    return { trunkGeo: mergeV4([...trunkParts, ...con.trunkParts]), foliageGeo: con.foliageGeo, foliageType: "conifer", crownW: 41, crownH: 44 };
  };

  return {
    matureOak: matureOak(),
    tallBeech: tallBeech(),
    ancientOak: ancientOak(),
    nordicSpruce: nordicSpruce(),
    scotsPine: scotsPine()
  };
}


function _scaleGeo(g, s) {
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  p.needsUpdate = true;
  return g;
}

/**
 * VEGETATION ART QUALITY V4 — World-Specific Dual-Mesh Species for Tropic, Sunset, Winter, Magic.
 * Returns a map of speciesKey -> (lo) => { __v4: true, trunkGeo, foliageGeo, foliageType, sunsetWarm?, snowTop?, glow? }
 * Zero identical re-colored trees across worlds!
 */
function buildV4WorldSpecies() {
  const wrap = (trunkParts, foliageGeo, scale, opts) => {
    const o = opts || {};
    return {
      __v4: true,
      trunkGeo: _scaleGeo(mergeV4(trunkParts), scale),
      foliageGeo: _scaleGeo(foliageGeo, scale),
      foliageType: o.foliageType || "broadleaf",
      sunsetWarm: o.sunsetWarm || 0,
      snowTop: o.snowTop || 0,
      glow: !!o.glow
    };
  };

  /* ---- 1. TROPIK: Curved Ringed Coconut Palms, Banyan/Kapok Umbrella Trees, Frangipani ---- */
  const makePalm = (lo, leanX, h, scale, twin, seed) => {
    const tSeg = lo ? 5 : 7;
    const barkP = { color: "#806046", darkColor: "#543B28", lightColor: "#A6805E", uvRepX: 2.0, uvRepY: 5.5 };
    const oneTrunk = (ox, lx, hh, sd) => {
      const top = [ox + lx, hh, 0];
      const pts = [
        [ox, -0.15, 0],
        [ox + lx * 0.14, hh * 0.28, 0.02],
        [ox + lx * 0.42, hh * 0.56, -0.02],
        [ox + lx * 0.76, hh * 0.82, 0.01],
        top
      ];
      const tParts = [
        createSculptedTubeGeo(pts, [0.14, 0.11, 0.092, 0.076, 0.060], tSeg, Object.assign({ rootFlare: 0.45, fluteAmp: 0.04, seed: sd }, barkP))
      ];
      const fGeo = createPalmFrondCanopy(top, {
        lo, count: lo ? 9 : 13, len: 1.32, wid: 0.58, droop: 0.62, seed: sd + 2.1,
        deepCol: "#165C32", midCol: "#2E9244", sunCol: "#96DC4C"
      });
      return { tParts, fGeo };
    };
    const a = oneTrunk(twin ? -0.18 : 0, leanX, h, seed);
    if (!twin) return wrap(a.tParts, a.fGeo, scale, { foliageType: "palm" });
    const b = oneTrunk(0.20, -leanX * 0.85, h * 0.84, seed + 5.7);
    return wrap([...a.tParts, ...b.tParts], mergeV4([a.fGeo, b.fGeo]), scale, { foliageType: "palm" });
  };

  const makeBanyan = (lo, scale, seed, blossom) => {
    const tSeg = lo ? 6 : 8, bSeg = lo ? 4 : 5;
    const barkB = { color: "#5C4330", darkColor: "#3A281A", lightColor: "#7E5E44", uvRepX: 2.2, uvRepY: 2.6 };
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [0.04, 0.28, 0.02], [0.08, 0.72, -0.02], [0.02, 1.18, 0.01], [-0.02, 1.54, 0]],
        [0.29, 0.22, 0.165, 0.125, 0.075], tSeg, Object.assign({ rootFlare: 0.58, fluteAmp: 0.12, seed, topShade: true }, barkB)
      ),
      ...createButtressRoots(Object.assign({ count: 6, rBase: 0.28, spread: 0.62, height: 0.42, seed: seed + 1.2 }, barkB)),
      createCurvedBranch([0.05, 0.96, 0], [-0.46, 1.24, 0.10], [-1.06, 1.40, 0.14], 0.105, 0.036, 4, bSeg, barkB),
      createCurvedBranch([0.04, 1.04, -0.02], [0.50, 1.32, -0.08], [1.08, 1.46, -0.12], 0.100, 0.034, 4, bSeg, barkB),
      createCurvedBranch([0.0, 1.22, 0.02], [-0.14, 1.50, 0.42], [-0.30, 1.66, 0.66], 0.072, 0.026, 4, bSeg, barkB),
      // Aerial prop roots hanging from wide boughs
      createCurvedBranch([-0.72, 1.32, 0.10], [-0.74, 0.65, 0.12], [-0.70, -0.12, 0.14], 0.028, 0.024, 3, 4, barkB),
      createCurvedBranch([0.74, 1.36, -0.08], [0.76, 0.68, -0.10], [0.72, -0.12, -0.08], 0.026, 0.022, 3, 4, barkB)
    ];
    const pal = blossom
      ? { deepCol: "#1E5830", midCol: "#3C8E40", sunCol: "#7BC24C", tipCol: "#B0DF66", blossomCol: "#FFE8F0", blossomRate: 0.24 }
      : { deepCol: "#184F2C", midCol: "#32823C", sunCol: "#68B848", tipCol: "#98DA5C" };
    const fGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.96, cy: 1.50, cz: 0.12, rx: 0.72, ry: 0.38, rz: 0.58, count: 24, cardW: 0.52, seed: seed + 2.1 }, pal),
      Object.assign({ cx: 0.98,  cy: 1.54, cz: -0.10, rx: 0.70, ry: 0.38, rz: 0.56, count: 24, cardW: 0.52, seed: seed + 5.3 }, pal),
      Object.assign({ cx: 0.0,   cy: 1.78, cz: 0.02, rx: 0.96, ry: 0.48, rz: 0.78, count: 36, cardW: 0.56, seed: seed + 8.7 }, pal),
      Object.assign({ cx: 0.18,  cy: 2.02, cz: -0.10, rx: 0.60, ry: 0.34, rz: 0.50, count: 18, cardW: 0.48, seed: seed + 11.9 }, pal)
    ], { lo });
    return wrap(tParts, fGeo, scale, { foliageType: "broadleaf" });
  };

  /* ---- 2. SOLNEDGÅNG: Naturally Green Mediterranean Umbrella Pines, Slender Cypresses, Gnarled Olives ---- */
  const makeUmbrellaPine = (lo, scale, seed, tall) => {
    const tSeg = lo ? 6 : 8, bSeg = lo ? 4 : 5;
    const barkMed = { color: "#764B34", darkColor: "#4D2E1D", lightColor: "#9B684B", uvRepX: 2.0, uvRepY: 3.4 };
    const h = tall ? 2.15 : 1.78;
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [-0.04, h * 0.25, 0.01], [-0.09, h * 0.54, -0.02], [0.02, h * 0.80, 0.01], [0.06, h, 0]],
        [0.19, 0.155, 0.125, 0.098, 0.066], tSeg, Object.assign({ rootFlare: 0.38, fluteAmp: 0.08, seed }, barkMed)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.18, spread: 0.40, height: 0.26, seed: seed + 0.9 }, barkMed))
    ];
    // Wide Mediterranean stone-pine umbrella boughs with naturally green needles + warm golden sun-rim
    const boughs = [
      { ox: 0.02, oz: 0.0, y: h * 0.80, yaw: 3.05, len: 1.05, droop: -0.04, tipLift: 0.18, r0: 0.068, r1: 0.024, cards: 5, cardW: 0.64, cardH: 0.54, seed: seed + 1.1 },
      { ox: 0.02, oz: 0.0, y: h * 0.83, yaw: 0.12, len: 0.98, droop: -0.04, tipLift: 0.16, r0: 0.064, r1: 0.022, cards: 5, cardW: 0.62, cardH: 0.54, seed: seed + 3.4 },
      { ox: 0.04, oz: 0.0, y: h * 0.88, yaw: 1.62, len: 0.92, droop: -0.06, tipLift: 0.16, r0: 0.058, r1: 0.020, cards: 5, cardW: 0.62, cardH: 0.52, seed: seed + 6.2 },
      { ox: 0.04, oz: 0.0, y: h * 0.90, yaw: 4.58, len: 0.94, droop: -0.06, tipLift: 0.16, r0: 0.058, r1: 0.020, cards: 5, cardW: 0.62, cardH: 0.52, seed: seed + 8.9 },
      { ox: 0.05, oz: 0.0, y: h * 0.95, yaw: 2.38, len: 0.84, droop: -0.10, tipLift: 0.14, r0: 0.050, r1: 0.018, cards: 5, cardW: 0.64, cardH: 0.52, seed: seed + 11.4 },
      { ox: 0.05, oz: 0.0, y: h * 0.97, yaw: 5.52, len: 0.80, droop: -0.10, tipLift: 0.14, r0: 0.048, r1: 0.018, cards: 5, cardW: 0.64, cardH: 0.52, seed: seed + 14.1 },
      { ox: 0.06, oz: 0.0, y: h * 1.00, yaw: 0.92, len: 0.68, droop: -0.12, tipLift: 0.12, r0: 0.044, r1: 0.016, cards: 4, cardW: 0.64, cardH: 0.50, seed: seed + 17.3 },
      { ox: 0.06, oz: 0.0, y: h * 1.01, yaw: 3.85, len: 0.66, droop: -0.12, tipLift: 0.12, r0: 0.044, r1: 0.016, cards: 4, cardW: 0.64, cardH: 0.50, seed: seed + 19.8 }
    ];
    const con = createConiferBoughCanopy(boughs, {
      lo, barkOpts: barkMed, crownCy: h * 0.98, baseY: h * 0.72, topY: h * 1.24,
      deepCol: "#1E4C2E", midCol: "#36743B", sunCol: "#6CA64E",
      apex: { x: 0.06, y: h * 1.04, z: 0, w: 0.82, h: 0.52, seed: seed + 22.0 }
    });
    return wrap([...tParts, ...con.trunkParts], con.foliageGeo, scale, { foliageType: "conifer", sunsetWarm: 0.68 });
  };

  const makeCypress = (lo, scale, seed) => {
    const tSeg = lo ? 5 : 6;
    const barkCyp = { color: "#563D2E", darkColor: "#38251B", lightColor: "#745440", uvRepX: 1.8, uvRepY: 3.2 };
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.16, 0], [0.01, 0.55, 0], [-0.01, 1.35, 0.01], [0.01, 2.25, 0], [0, 2.85, 0]],
        [0.14, 0.11, 0.08, 0.048, 0.018], tSeg, Object.assign({ rootFlare: 0.30, fluteAmp: 0.06, seed }, barkCyp)
      )
    ];
    // Tall slender naturally deep-green Mediterranean cypress (upward-swept feathery boughs, ZERO purple balloons!)
    const rng = _v4Rng(seed * 19.1);
    const boughs = [];
    const nB = 22;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nB; i++) {
      const t = i / (nB - 1);
      const y = 0.42 + t * 2.26 + (rng() - 0.5) * 0.05;
      const yaw = i * golden + (rng() - 0.5) * 0.35;
      // Graceful flame profile: swells slightly at t=0.25, tapers cleanly to slender tip
      const env = Math.sin(Math.pow(t, 0.68) * Math.PI * 0.92 + 0.18) * (0.85 + rng() * 0.28);
      boughs.push({
        y, yaw, len: 0.14 + env * 0.34, droop: -0.18 - t * 0.06, tipLift: 0.14,
        r0: 0.032, r1: 0.012, cards: 3,
        cardW: 0.34 - t * 0.10, cardH: 0.46 - t * 0.12, seed: seed + i * 2.3
      });
    }
    const con = createConiferBoughCanopy(boughs, {
      lo, barkOpts: barkCyp, crownCy: 1.55, baseY: 0.38, topY: 3.05,
      deepCol: "#16402A", midCol: "#286239", sunCol: "#50904B",
      apex: { x: 0, y: 2.74, z: 0, w: 0.28, h: 0.60, seed: seed + 13.7 }
    });
    return wrap([...tParts, ...con.trunkParts], con.foliageGeo, scale, { foliageType: "conifer", sunsetWarm: 0.58 });
  };

  const makeOlive = (lo, scale, seed) => {
    const tSeg = lo ? 6 : 8, bSeg = lo ? 4 : 5;
    const barkOl = { color: "#685546", darkColor: "#42342A", lightColor: "#8B7562", uvRepX: 2.2, uvRepY: 2.4 };
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [0.06, 0.22, 0.02], [0.13, 0.56, -0.02], [0.04, 0.90, 0.02], [-0.04, 1.18, 0]],
        [0.26, 0.20, 0.155, 0.12, 0.075], tSeg, Object.assign({ rootFlare: 0.48, fluteAmp: 0.13, seed, topShade: true }, barkOl)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.24, spread: 0.50, height: 0.30, seed: seed + 2.1 }, barkOl)),
      createCurvedBranch([0.08, 0.72, 0], [-0.38, 0.98, 0.10], [-0.82, 1.18, 0.14], 0.095, 0.036, 4, bSeg, barkOl),
      createCurvedBranch([0.06, 0.80, -0.02], [0.42, 1.06, -0.08], [0.84, 1.24, -0.12], 0.090, 0.034, 4, bSeg, barkOl),
      createCurvedBranch([0.0, 0.98, 0.02], [-0.14, 1.26, 0.30], [-0.26, 1.46, 0.48], 0.068, 0.026, 4, bSeg, barkOl)
    ];
    // Naturally silvery-sage olive green with subtle golden sun-rim
    const pal = { deepCol: "#265234", midCol: "#4A804A", sunCol: "#82B05E", tipCol: "#B4CE76" };
    const fGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.76, cy: 1.28, cz: 0.12, rx: 0.62, ry: 0.42, rz: 0.52, count: 24, cardW: 0.48, seed: seed + 3.1 }, pal),
      Object.assign({ cx: 0.78,  cy: 1.32, cz: -0.10, rx: 0.60, ry: 0.40, rz: 0.52, count: 24, cardW: 0.48, seed: seed + 6.4 }, pal),
      Object.assign({ cx: 0.02,  cy: 1.56, cz: 0.03, rx: 0.82, ry: 0.52, rz: 0.68, count: 34, cardW: 0.52, seed: seed + 9.7 }, pal),
      Object.assign({ cx: 0.22,  cy: 1.78, cz: -0.10, rx: 0.50, ry: 0.34, rz: 0.44, count: 16, cardW: 0.46, seed: seed + 12.9 }, pal)
    ], { lo });
    return wrap(tParts, fGeo, scale, { foliageType: "broadleaf", sunsetWarm: 0.74 });
  };

  /* ---- 3. VINTER: Snow-Laden Irregular Alpine Spruces & Gnarled Semi-Bare Frosty Winter Oaks ---- */
  const makeAlpineSpruce = (lo, scale, seed, tall) => {
    const tSeg = lo ? 5 : 7;
    const barkW = { color: "#45332A", darkColor: "#291D17", lightColor: "#624C3F", uvRepX: 2.0, uvRepY: 3.4 };
    const h = tall ? 2.75 : 2.35;
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [0.01, h * 0.22, 0], [0.03, h * 0.52, -0.01], [0.0, h * 0.80, 0.01], [-0.01, h, 0]],
        [0.18, 0.145, 0.105, 0.064, 0.020], tSeg, Object.assign({ rootFlare: 0.38, fluteAmp: 0.08, seed }, barkW)
      ),
      ...createButtressRoots(Object.assign({ count: 4, rBase: 0.17, spread: 0.36, height: 0.22, seed: seed + 1.1 }, barkW))
    ];
    const rng = _v4Rng(seed * 31.3);
    const boughs = [];
    const nB = 26;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nB; i++) {
      const t = i / (nB - 1);
      const y = 0.44 + t * (h - 0.52) + (rng() - 0.5) * 0.07;
      const yaw = i * golden + (rng() - 0.5) * 0.40;
      const env = Math.pow(1.0 - t * 0.85, 0.86) * (0.76 + rng() * 0.44);
      boughs.push({
        y, yaw, len: 0.20 + env * 0.82,
        droop: (0.34 - t * 0.20) * (0.82 + rng() * 0.42), // heavier snow-laden droop!
        tipLift: 0.05, r0: 0.050 * (1 - t * 0.55), r1: 0.014,
        cards: t < 0.55 ? 4 : 3, cardW: 0.56 - t * 0.18, cardH: 0.60 - t * 0.18, seed: seed + i * 2.5
      });
    }
    const con = createConiferBoughCanopy(boughs, {
      lo, barkOpts: barkW, crownCy: h * 0.54, baseY: 0.36, topY: h + 0.25,
      deepCol: "#113028", midCol: "#1E4B3C", sunCol: "#3C765E",
      apex: { x: -0.01, y: h - 0.05, z: 0, w: 0.42, h: 0.66, seed: seed + 19.3 }
    });
    return wrap([...tParts, ...con.trunkParts], con.foliageGeo, scale, { foliageType: "conifer", snowTop: 0.90 });
  };

  const makeFrostOak = (lo, scale, seed) => {
    const tSeg = lo ? 6 : 8, bSeg = lo ? 4 : 5;
    const barkFO = { color: "#483B35", darkColor: "#2C231F", lightColor: "#6B5A52", uvRepX: 2.2, uvRepY: 2.8 };
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [0.03, 0.28, 0.02], [0.09, 0.72, -0.02], [0.03, 1.18, 0.02], [-0.04, 1.58, 0]],
        [0.24, 0.19, 0.145, 0.11, 0.064], tSeg, Object.assign({ rootFlare: 0.46, fluteAmp: 0.10, seed, topShade: true }, barkFO)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.23, spread: 0.48, height: 0.30, seed: seed + 1.4 }, barkFO)),
      // Clearly visible dark winter branches with selective snow-dusted leaf tufts
      createCurvedBranch([0.07, 0.88, 0], [-0.42, 1.18, 0.10], [-0.94, 1.42, 0.14], 0.092, 0.028, 4, bSeg, barkFO),
      createCurvedBranch([0.05, 0.98, -0.02], [0.44, 1.28, -0.08], [0.92, 1.54, -0.12], 0.088, 0.026, 4, bSeg, barkFO),
      createCurvedBranch([0.01, 1.24, 0.02], [-0.22, 1.62, 0.24], [-0.44, 1.92, 0.36], 0.064, 0.022, 4, bSeg, barkFO),
      createCurvedBranch([-0.02, 1.32, -0.02], [0.24, 1.72, -0.22], [0.42, 2.02, -0.32], 0.060, 0.020, 4, bSeg, barkFO)
    ];
    // Selective frost-dusted winter foliage tufts leaving dark sculptural branches visible!
    const pal = { deepCol: "#274746", midCol: "#4A7270", sunCol: "#96B8C4", tipCol: "#E4F2FA" };
    const fGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.82, cy: 1.48, cz: 0.12, rx: 0.46, ry: 0.30, rz: 0.40, count: 16, cardW: 0.44, core: false, seed: seed + 2.2 }, pal),
      Object.assign({ cx: 0.84,  cy: 1.58, cz: -0.10, rx: 0.44, ry: 0.30, rz: 0.40, count: 16, cardW: 0.44, core: false, seed: seed + 5.6 }, pal),
      Object.assign({ cx: -0.26, cy: 1.92, cz: 0.20, rx: 0.48, ry: 0.34, rz: 0.42, count: 18, cardW: 0.46, core: false, seed: seed + 8.9 }, pal),
      Object.assign({ cx: 0.34,  cy: 2.02, cz: -0.18, rx: 0.44, ry: 0.32, rz: 0.40, count: 16, cardW: 0.44, core: false, seed: seed + 12.1 }, pal)
    ], { lo });
    return wrap(tParts, fGeo, scale, { foliageType: "broadleaf", snowTop: 0.85 });
  };

  /* ---- 4. MAGI: Twisted Fairytale World Trees & Cascading Weeping Moon Willows ---- */
  const makeFairytaleTree = (lo, scale, seed) => {
    const tSeg = lo ? 6 : 8, bSeg = lo ? 4 : 5;
    const barkM = { color: "#44345C", darkColor: "#281D3A", lightColor: "#665088", uvRepX: 2.2, uvRepY: 2.8 };
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.20, 0], [0.08, 0.28, 0.04], [0.16, 0.72, -0.03], [0.02, 1.18, 0.04], [-0.08, 1.62, 0]],
        [0.28, 0.22, 0.165, 0.125, 0.075], tSeg, Object.assign({ rootFlare: 0.54, fluteAmp: 0.12, seed, topShade: true }, barkM)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.27, spread: 0.58, height: 0.36, seed: seed + 1.3 }, barkM)),
      createCurvedBranch([0.10, 0.88, 0.02], [-0.46, 1.18, 0.12], [-1.04, 1.42, 0.18], 0.105, 0.036, 5, bSeg, barkM),
      createCurvedBranch([0.06, 1.06, -0.02], [0.50, 1.38, -0.10], [1.02, 1.64, -0.14], 0.098, 0.034, 5, bSeg, barkM),
      createCurvedBranch([-0.04, 1.36, 0.02], [-0.20, 1.72, 0.28], [-0.36, 1.98, 0.42], 0.074, 0.026, 4, bSeg, barkM)
    ];
    // Rich velvety twilight-emerald fairytale canopy with luminous aqua/gold bioluminescent accents
    const pal = { deepCol: "#0D3448", midCol: "#1B6B6E", sunCol: "#3BAE9E", tipCol: "#7CECD6", blossomCol: "#FFF0C2", blossomRate: 0.20 };
    const fGeo = createLeafCardCanopy([
      Object.assign({ cx: -0.96, cy: 1.50, cz: 0.16, rx: 0.66, ry: 0.44, rz: 0.56, count: 24, cardW: 0.52, seed: seed + 2.4 }, pal),
      Object.assign({ cx: 0.96,  cy: 1.68, cz: -0.12, rx: 0.66, ry: 0.44, rz: 0.56, count: 24, cardW: 0.52, seed: seed + 5.7 }, pal),
      Object.assign({ cx: -0.02, cy: 1.90, cz: 0.04, rx: 0.90, ry: 0.58, rz: 0.76, count: 36, cardW: 0.56, seed: seed + 9.1 }, pal),
      Object.assign({ cx: 0.26,  cy: 2.20, cz: -0.12, rx: 0.54, ry: 0.38, rz: 0.48, count: 18, cardW: 0.48, seed: seed + 12.6 }, pal)
    ], { lo });
    return wrap(tParts, fGeo, scale, { foliageType: "broadleaf", glow: true });
  };

  const makeMoonWillow = (lo, scale, seed) => {
    const tSeg = lo ? 6 : 8, bSeg = lo ? 4 : 5;
    const barkW = { color: "#3C3258", darkColor: "#221B36", lightColor: "#5C4D82", uvRepX: 2.0, uvRepY: 2.8 };
    const tParts = [
      createSculptedTubeGeo(
        [[0, -0.18, 0], [-0.06, 0.30, 0.02], [-0.14, 0.78, -0.02], [-0.04, 1.28, 0.02], [0.06, 1.66, 0]],
        [0.24, 0.19, 0.145, 0.11, 0.066], tSeg, Object.assign({ rootFlare: 0.48, fluteAmp: 0.10, seed, topShade: true }, barkW)
      ),
      ...createButtressRoots(Object.assign({ count: 5, rBase: 0.22, spread: 0.48, height: 0.30, seed: seed + 1.8 }, barkW)),
      createCurvedBranch([-0.08, 1.08, 0], [-0.56, 1.48, 0.10], [-1.06, 1.38, 0.16], 0.088, 0.028, 4, bSeg, barkW),
      createCurvedBranch([0.00,  1.24, -0.02], [0.54, 1.62, -0.08], [1.02, 1.50, -0.14], 0.084, 0.026, 4, bSeg, barkW),
      createCurvedBranch([0.04,  1.46, 0.02], [-0.10, 1.82, 0.44], [-0.22, 1.72, 0.78], 0.064, 0.022, 4, bSeg, barkW),
      createCurvedBranch([0.04,  1.48, -0.02], [0.14, 1.84, -0.42], [0.26, 1.74, -0.74], 0.064, 0.022, 4, bSeg, barkW)
    ];
    // Graceful rounded weeping willow dome: higher central crown stepping down to tapered outer cascades (zero flat curtain-rod box!)
    const anchors = [];
    const rings = lo
      ? [[4, 0.22, 2.02, 0.56, 1.05], [7, 0.66, 1.72, 0.60, 1.24], [6, 1.02, 1.44, 0.52, 0.96]]
      : [[5, 0.20, 2.06, 0.58, 1.08], [8, 0.58, 1.80, 0.62, 1.30], [9, 0.96, 1.48, 0.54, 1.02]];
    for (let ri = 0; ri < rings.length; ri++) {
      const [cnt, baseR, baseY, baseW, baseH] = rings[ri];
      for (let i = 0; i < cnt; i++) {
        const a = ((i + ri * 0.37) / cnt) * Math.PI * 2 + seed * 0.5;
        const jitter = Math.sin(seed * 3.1 + i * 2.3 + ri * 4.7);
        const rad = baseR + jitter * 0.08;
        anchors.push({
          x: Math.cos(a) * rad,
          y: baseY + jitter * 0.08,
          z: Math.sin(a) * rad * 0.82,
          yaw: a + Math.PI * 0.5 + jitter * 0.24,
          w: baseW * (0.88 + 0.22 * (0.5 + 0.5 * Math.cos(i * 1.9 + ri))),
          h: baseH * (0.86 + 0.26 * (0.5 + 0.5 * Math.sin(i * 2.7 + seed)))
        });
      }
    }
    const fGeo = createWillowCurtainCanopy(anchors, {
      seed, deepCol: "#0E3C50", midCol: "#1E7C7A", tipCol: "#7CF0DC"
    });
    return wrap(tParts, fGeo, scale, { foliageType: "willow", glow: true });
  };

  return {
    // Tropic
    palm:        lo => makePalm(lo, 0.34, 2.35, 21, false, 1.4),
    palmLean:    lo => makePalm(lo, 0.72, 2.25, 21, false, 4.7),
    palmTwin:    lo => makePalm(lo, 0.48, 2.20, 20, true,  8.2),
    palmYoung:   lo => makePalm(lo, 0.28, 1.65, 17, false, 11.5),
    banyan:      lo => makeBanyan(lo, 22, 14.3, false),
    giantKapok:  lo => makeBanyan(lo, 26, 19.7, false),
    frangipani:  lo => makeBanyan(lo, 17, 24.1, true),
    // Sunset (Mediterranean naturally green foliage + subtle golden sun-rim!)
    acacia:       lo => makeUmbrellaPine(lo, 21, 3.2, false),
    giantAcacia:  lo => makeUmbrellaPine(lo, 25, 7.9, true),
    acaciaYoung:  lo => makeUmbrellaPine(lo, 16, 12.4, false),
    cypress:      lo => makeCypress(lo, 21, 16.8),
    windpine:     lo => makeCypress(lo, 19, 21.3),
    olive:        lo => makeOlive(lo, 20, 26.5),
    baobab:       lo => makeOlive(lo, 24, 31.2),
    savannaShrub: lo => makeOlive(lo, 13, 35.8),
    // Winter (Snow-laden irregular alpine spruces + gnarled semi-bare frosty oaks)
    snowspruce:    lo => makeAlpineSpruce(lo, 21, 2.6, false),
    ancientSpruce: lo => makeAlpineSpruce(lo, 25, 6.8, true),
    tallSpruce:    lo => makeAlpineSpruce(lo, 24, 11.2, true),
    windSpruce:    lo => makeAlpineSpruce(lo, 20, 15.9, false),
    frostpine:     lo => makeAlpineSpruce(lo, 19, 20.4, false),
    frostOak:      lo => makeFrostOak(lo, 21, 25.1),
    barebirch:     lo => makeFrostOak(lo, 18, 29.7),
    dwarfBirch:    lo => makeFrostOak(lo, 14, 34.3),
    // Magic (Twisted fairytale world trees + cascading weeping moon willows)
    worldTree:      lo => makeFairytaleTree(lo, 25, 4.1),
    magictree:      lo => makeFairytaleTree(lo, 21, 9.6),
    runeOak:        lo => makeFairytaleTree(lo, 22, 15.2),
    floatCrownTree: lo => makeFairytaleTree(lo, 18, 20.8),
    moonWillow:     lo => makeMoonWillow(lo, 22, 26.4)
  };
}

window.R3D_VEG = {
  buildV4WorldSpecies,
  getV4Texture,
  createV4FoliageMat,
  createV4BarkMat,
  mergeV4,
  createLeafCardCanopy,
  createConiferBoughCanopy,
  createPalmFrondCanopy,
  createWillowCurtainCanopy,
  buildV4MeadowSpecies,
  VERSION: "dipwing4-veg.0",
  createAntiRepeatPicker,
  applyInstanceTint,
  U,
  setTime,
  createFoliageMat,
  createContactShadowMesh,
  buildExtraSpecies,
  createBarkTrunkGeo,
  createSculptedTubeGeo,
  createCurvedBranch,
  createButtressRoots,
  createSculptedCanopyGeo,
  createSculptedConiferTierGeo,
  buildV3MeadowSpecies,
  createForestFloorPropsGeo,
  createHorizonForestGeo,
  createRockFormationGeo,
  createWinterCabinGeo,
  createFloatingFeathers,
  createTropicWaterfallSystem,
  createSunsetHeatShimmer
};
})();
