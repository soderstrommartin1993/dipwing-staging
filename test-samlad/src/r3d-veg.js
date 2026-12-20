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
    // V3 Distant Woodland Treeline: sculpted continuous overlapping silhouettes, zero exposed vertical poles
    o.push(
      createSculptedCanopyGeo({
        cx: 0, cy: 34, cz: 0, rx: 32, ry: 22, rz: 18, leanX: 3.5, profile: "umbrella", lobes: 5, lobeAmp: 0.16, seed: 31.4,
        uSteps: 6, vSteps: 11, underCol: "#3E624D", midCol: "#537A5D", sunCol: "#6D9470"
      }),
      createSculptedConiferTierGeo({
        cx: -36, cy: 10, cz: -3, rx: 17, ry: 24, boughs: 6, droop: 0.18, seed: 7.2, uSteps: 4, vSteps: 12,
        underCol: "#35584A", midCol: "#446A58", tipCol: "#588068"
      }),
      createSculptedConiferTierGeo({
        cx: -35, cy: 26, cz: -3, rx: 12, ry: 22, boughs: 5, droop: 0.15, seed: 11.8, uSteps: 4, vSteps: 10,
        underCol: "#3B6050", midCol: "#4C735F", tipCol: "#618971"
      }),
      createSculptedCanopyGeo({
        cx: 36, cy: 28, cz: -2, rx: 24, ry: 19, rz: 15, leanX: 2.5, profile: "tiered", lobes: 4, lobeAmp: 0.15, seed: 19.3,
        uSteps: 6, vSteps: 10, underCol: "#446852", midCol: "#598063", sunCol: "#729976"
      })
    );
    return shadeFoliage(merge(o), 0.10, 0.12, 0.10);
  }

  if (worldKey === "tropic") {
    // Dipwing 4.0 Depth & Scale: Colossal Emergent Jungle Kapok (h ~ 82) + Giant Curved Palms + Lagoon Islet
    o.push(
      // Monumental Emergent Jungle Kapok + draping lianas
      vcp(cy(4), trs(0, 26, 0, 0, 0, 0.03, 5.8, 52, 5.4), "#563E2A"),
      vcp(cy(3), trs(-16, 34, 4, 0, 0, 0.04, 0.9, 30, 0.9), "#2E7838"),
      vcp(cy(3), trs(17, 33, 3, 0, 0, -0.04, 0.9, 30, 0.9), "#36863E"),
      cl(0, 60, 0, 36, 17, 24, "#1C6E3C"), cl(-24, 52, 2, 21, 13, 16, "#165C32"), cl(25, 53, -2, 22, 13, 16, "#2A8648"), cl(2, 72, 0, 22, 11, 16, "#3EA65A"),
      // Towering giant curved palm on left
      vcp(cy(4), trs(-40, 32, -3, 0, 0, 0.22, 2.3, 66, 2.3), "#785232"),
      cl(-49, 63, -3, 18, 5.2, 14, "#267E42"), cl(-39, 65, -3, 15, 4.5, 12, "#389852"),
      // Emerald lagoon islet on right
      vcp(new T.CylinderGeometry(18, 24, 5, 7), trs(46, 2, -2, 0, 0, 0), "#E6D298"),
      cl(46, 16, -2, 19, 11, 14, "#248244"),
      vcp(cy(4), trs(38, 25, 2, 0, 0, -0.24, 1.8, 44, 1.8), "#765030"),
      cl(45, 46, 2, 13, 4.2, 11, "#2C8E4A")
    );
    return shadeFoliage(merge(o), 0.24, 0.28, 0.26);
  }

  if (worldKey === "sunset") {
    // Dipwing 4.0 Depth & Scale: Monumental Giant Broad-Crowned Savanna Acacia (h ~ 76) + Massive Ancient Baobab!
    o.push(
      // Monumental Giant Savanna Acacia rising above the distant golden skyline
      vcp(cy(4), trs(-8, 24, 0, 0, 0, -0.06, 4.4, 48, 4.4), "#462A22"),
      vcp(cy(3), trs(-22, 44, 0, 0, 0, 0.72, 1.8, 24, 1.8), "#462A22"),
      vcp(cy(3), trs(8, 46, 0, 0, 0, -0.68, 1.8, 24, 1.8), "#462A22"),
      cl(-8, 58, 0, 40, 8.5, 20, "#6E7830"), cl(-28, 54, 2, 22, 6.5, 14, "#5E6828"), cl(14, 56, -2, 24, 6.5, 14, "#848C38"),
      cl(-6, 65, 0, 32, 4.5, 16, "#E2B64A"), // bright sunlit golden rim
      // Massive thick-trunked Ancient Baobab on right
      vcp(cy(5), trs(42, 22, -3, 0, 0, 0.04, 8.5, 44, 7.8), "#6A4234"),
      cl(42, 50, -3, 24, 11, 16, "#667432"), cl(42, 58, -3, 18, 5.5, 13, "#CCA448"),
      // Flanking distant savanna silhouette on left
      vcp(cy(4), trs(-48, 16, -2, 0, 0, 0.1, 2.6, 32, 2.6), "#4A2C24"),
      cl(-50, 36, -2, 20, 5.5, 12, "#7C8236")
    );
    return shadeFoliage(merge(o), 0.28, 0.24, 0.22);
  }

  if (worldKey === "winter") {
    // Dipwing 4.0 Depth & Scale: Gigantic Distant Snow-Laden Nordic Spruce (h ~ 80) + Frost Oak + White Birches + Glacier Spire!
    o.push(
      // Monumental Giant Snow-Laden Spruce towering above the winter treeline
      vcp(cy(4), trs(-4, 18, 0, 0, 0, 0.02, 4.2, 36, 4.2), "#442E20"),
      cl(-4, 30, 0, 22, 10, 16, "#164436"), cl(-4, 35, 0, 19, 6, 14, "#ECF5FF"),
      cl(-4, 46, 0, 17, 9, 13, "#1E5644"), cl(-4, 51, 0, 15, 5.5, 12, "#F4FAFF"),
      cl(-4, 60, 0, 12, 8, 10, "#1A4D3D"), cl(-4, 65, 0, 10, 5, 9, "#F8FCFF"),
      cl(-4, 74, 0, 6.5, 6.5, 6.5, "#FFFFFF"),
      // Broad frosted winter oak on right
      vcp(cy(4), trs(28, 12, -2, 0, 0, -0.04, 3.0, 24, 3.0), "#463834"),
      cl(28, 32, -2, 17, 10.5, 13, "#6E86A4"), cl(28, 39, -2, 14, 5.5, 11, "#EEF7FF"),
      // White birch pair on left
      vcp(cy(4), trs(-34, 16, -2, 0, 0, 0.08, 1.5, 32, 1.5), "#EFECE6"),
      cl(-35, 34, -2, 10.5, 11, 9, "#B6CEE4"), cl(-32, 41, -2, 8, 7, 7.5, "#EDF6FF"),
      // Large crystalline glacier ice pinnacle on far right
      vcp(cone(5), trs(50, 22, -3, 0, 0.6, -0.12, 9.5, 44, 8.0), "#7AD4F6"),
      vcp(cone(5), trs(58, 15, 1, 0, 1.1, -0.20, 6.5, 30, 6.0), "#CCF4FF")
    );
    return shadeFoliage(merge(o), 0.18, 0.22, 0.18);
  }

  // Dipwing 4.0 Depth & Scale magic: Gigantic Enchanted World-Tree (h ~ 86) with cyan-magic veins/canopy + Towering Crystal Forest!
  o.push(
    // Monumental Giant Enchanted World-Tree with glowing cyan trunk veins & cyan-rimmed crown
    vcp(cy(4), trs(0, 26, 0, 0, 0, 0.03, 5.6, 52, 5.6), "#281C50"),
    vcp(new T.BoxGeometry(1.8, 38, 1.8), trs(0, 24, 5.2), "#74F6FF"),
    cl(0, 62, 0, 36, 17, 24, "#4644B2"), cl(-23, 53, 2, 21, 12.5, 15, "#5E50CC"), cl(24, 55, -2, 22, 13, 16, "#4278DC"),
    cl(0, 74, 0, 24, 10.5, 17, "#7AE8FF"), cl(-10, 68, 8, 13, 7, 10, "#9CF8FF"),
    // Left giant terraced hero mushroom
    vcp(cy(4), trs(-40, 18, -2, 0, 0, -0.05, 3.6, 36, 3.6), "#CFC4F2"),
    cl(-40, 38, -2, 19, 9.0, 15, "#6242B8"), cl(-40, 33, -2, 16, 3.6, 13, "#76EEFF"),
    // Right towering giant crystal-forest spire cluster
    vcp(cone(5), trs(40, 34, -2, 0, 0.3, -0.08, 9.5, 68, 9.5), "#6CEAFF"),
    vcp(cone(5), trs(52, 25, 2, 0, 0.8, -0.18, 7.2, 50, 7.2), "#9672F0"),
    vcp(cone(5), trs(30, 22, 3, 0, 1.2, 0.14, 6.2, 44, 6.2), "#588CE8")
  );
  return merge(o);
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
    // Forest Refinement V2: low, grounded snow-blanketed Nordic granite outcrops with subtle low frost crystals
    return merge([
      rk(0, 5.5, 0, 26, 8.2, 18, "#EEF7FF"),
      rk(-17, 4.0, 4, 15, 6.0, 12, "#D8ECF9"),
      rk(16, 4.5, -3, 16, 6.4, 12, "#F6FBFF"),
      rk(11, 7.0, 4.0, 11.5, 6.4, 9.0, "#5A6E88"),
      rk(11, 12.0, 4.0, 10.0, 3.0, 8.0, "#F4FAFF"),
      rk(-14, 6.0, 5.0, 8.8, 5.2, 7.2, "#4E6078"),
      rk(-14, 10.0, 5.0, 7.6, 2.5, 6.4, "#EBF5FF"),
      vcp(cone(5), trs(-3, 12.5, 1, 0.08, 0.3, 0.14, 6.5, 16, 5.8), "#8CD8F8"),
      vcp(cone(5), trs(6, 10.5, -2, -0.10, 0.9, -0.18, 5.2, 13, 4.8), "#BCEEFF")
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
    // Snow foundation mound
    vcp(lumpy(new T.IcosahedronGeometry(1, 0), 0.18, 91), trs(0, 1.5, 0, 0, 0, 0, 18, 3.5, 14), "#ECF5FF"),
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
  waterTex.wrapS = T.RepeatWrapping; waterTex.wrapT = T.RepeatWrapping;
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

window.R3D_VEG = {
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
