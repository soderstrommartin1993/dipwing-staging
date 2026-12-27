/* ============================================================
   DIPWING — src/r3d-showcase.js · 3D cosmetics + living-menu pass (Martin t234u–t239u)
   Lazy-loaded with the 3D path only (after r3d-studio.js). Wraps the studio steps through the Render3D H-table; it
   NEVER reads or writes the sim (only the render view + presentation copy), never touches RNG, physics, the hitbox,
   obstacles, level data, economy or the save. Every random choice here uses Math.random (visual only) or a hash.
   1. Mastery skins (Gold / Diamond): palette + glow halo + orbiting glints (in play subtle and behind the gates).
   2. Effect cosmetics in flight: a burst of glowing motes + tiny feathers on every flap, aura for mythic/legendary.
   3. Menu: the chosen bird perches on a branch of a 3D tree, blinks, glances, preens, shakes its wings, hops and takes
      off when the menu closes (SPELA). Nothing is ever placed in front of the bird (all scenery z < bird z).
   4. Menu weather (sun · rain · thunder · snow · wind, DW_LIVING.menuWeather) with gentle lightning (≤ 1 flash / 6 s,
      +16 % luminance, off with reduced motion) and date themes (DW_LIVING.themeForDate): Halloween, Christmas,
      New Year, Midsummer, Valentine. The bird reacts (shakes off rain/snow, leans into wind, flinches at thunder).
   5. World seasons in levels (DW_LIVING.worldWeather, deterministic per world+level+day): particles live in the
      BACKGROUND scene only (the gameplay scene is drawn after it, so gates always cover them) and particles inside the
      current gap rectangles are hidden. Light tint is not changed (the waterfall guard is untouched: guardStatic = []).
   6. Shop: one shared offscreen WebGL renderer (created while the shop is open, disposed when it closes) renders a
      cached snapshot per item (bird, skin, scarf, hat, trail, effect) and a live turntable in the preview room.
   Quality tiers: "low" halves particle counts, drops the canopy detail, skips the live turntable (snapshot only).
   ============================================================ */
(function () {
"use strict";
const SC = window.R3D_SHOWCASE = { VERSION: "showcase-1.0", installed: false, stats: {} };
const T0 = () => performance.now() / 1000;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, sstep = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const Q = (() => { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(""); } })();

/* ---------- palettes for mastery skins ---------- */
const SKIN = {
  gold: { tgt: ["#FFD448", "#D99A1E", "#FFE784", "#C98A1E", "#FFF7DA"], k: 0.93, halo: "#FFC83A", sheen: "#FFB000", glint: ["#FFE680", "#FFC21A", "#FFFFFF", "#FFB300"] },
  diamond: { tgt: ["#9FE9FF", "#3A8FC6", "#E2FBFF", "#2A6A9C", "#FFFFFF"], k: 0.9, halo: "#7FE8FF", sheen: "#7FD8FF", glint: ["#7FE8FF", "#FFFFFF", "#FF9BE0", "#9FB8FF"] }
};
function hexLerp(a, b, k) { const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16); const ch = s => { const x = (A >> s) & 255, y = (B >> s) & 255; return Math.round(x + (y - x) * k); };
  return "#" + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1); }
const _palCache = new Map();
function skinPal(pal, skin) { if (!skin || skin === "base" || !SKIN[skin] || !pal) return pal; const key = pal.join(",") + skin; if (_palCache.has(key)) return _palCache.get(key);
  const S = SKIN[skin], out = pal.slice(); for (let i = 0; i < 5; i++) out[i] = hexLerp(pal[i] || S.tgt[i], S.tgt[i], S.k); _palCache.set(key, out); return out; }
SC.skinPal = skinPal;

function install(API) {
  const R = API._R, H = API._H, L = API._lib, T = L.T, ST = window.R3D_STUDIO;
  if (!ST || !ST.installed || !ST.makeSwift) return;
  SC.api = API;
  const K = API.K || 0, KX = API.KX || 0;
  const glowT = L.glowTex();
  const lowTier = () => R.quality === "low";

  /* ---------- small geometry helpers (vertex-coloured merges, 1 draw call per group) ---------- */
  const M4 = () => new T.Matrix4(), _e = new T.Euler(), _q = new T.Quaternion(), _v = new T.Vector3(), _s = new T.Vector3();
  function trs(x, y, z, rx, ry, rz, sx, sy, sz) { const m = M4(); _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); m.compose(_v.set(x, y, z), _q, _s.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz)); return m; }
  function merge(parts) { const P = [], N = [], C = [], c = new T.Color();
    for (const [geo, m, col, shade] of parts) { const g = (geo.index ? geo.toNonIndexed() : geo.clone()); g.applyMatrix4(m); if (!g.getAttribute("normal")) g.computeVertexNormals();
      const p = g.getAttribute("position"), n = g.getAttribute("normal"); c.set(col);
      for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; C.push(c.r * k, c.g * k, c.b * k); }
      g.dispose(); geo.dispose && geo.dispose(); }
    const out = new T.BufferGeometry(); out.setAttribute("position", new T.Float32BufferAttribute(P, 3)); out.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); out.setAttribute("color", new T.Float32BufferAttribute(C, 3)); return out; }
  const cyl = (n, rt, rb) => new T.CylinderGeometry(rt == null ? 1 : rt, rb == null ? 1 : rb, 1, n || 8), ico = d => new T.IcosahedronGeometry(1, d || 0), sph = (a, b) => new T.SphereGeometry(1, a || 8, b || 6);
  function seg(parts, ax, ay, az, bx, by, bz, r0, r1, col, n) { const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1;
    const m = M4(), up = new T.Vector3(0, 1, 0), dir = new T.Vector3(dx / len, dy / len, dz / len), q = new T.Quaternion().setFromUnitVectors(up, dir);
    m.compose(new T.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), q, new T.Vector3(1, len, 1));
    parts.push([cyl(n || 8, r1, r0), m, col, (x, y, z) => 0.82 + 0.18 * Math.sin(x * 0.7 + y * 1.3)]); }
  const basicAdd = (col, op, add) => new T.MeshBasicMaterial({ color: new T.Color(col), map: glowT, transparent: true, opacity: op == null ? 0.5 : op, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, fog: false }); // normal blending: the glow must read on white snow skies too
  const sparkMat = add => new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, fog: false });
  const starGeo = new T.ConeGeometry(1, 2.4, 4); // spun 4-point glint

  /* =====================================================================
     A. MENU TREE (fg ortho scene, local units = bird units; group scale = bird scale)
     Premium pass (Martin): procedural bark (colour + normal map), curved TAPERED branches with twigs, shaded foliage
     clusters with colour variation, seasonal look (spring blossom · summer · autumn · winter snow), contact shadow.
     Budget: ≈ 4 draw calls (wood · leaves · snow · feet) and ≈ 15k triangles (high, winter ≈ 19k; ≈ 9k on the low tier); low tier halves foliage and branch sides.
     ===================================================================== */
  const SEASONS = ["spring", "summer", "autumn", "winter"];
  const seasonNow = () => { const q = Q.get("season"); if (q && SEASONS.includes(q)) return q; try { return window.DW_LIVING ? DW_LIVING.seasonOf(new Date()) : "summer"; } catch (e) { return "summer"; } };
  const LEAF_PAL = {
    spring: ["#86CF5E", "#98DC6C", "#72C250", "#A9E27E", "#F6B7CE", "#FFD3E4"],
    summer: ["#4E9A3C", "#5DAE45", "#3F8733", "#6DBE52", "#7BC95A"],
    autumn: ["#D9822B", "#E9A33C", "#C2552A", "#A9AE3C", "#B8442C", "#E8C24C"],
    winter: ["#2F6040", "#3A7248", "#27503A", "#4C8456"]
  };
  const hsh = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  /* procedural bark: tileable height field → colour map + normal map (128×256 each, generated once) */
  let _bark = null;
  function barkTextures() {
    if (_bark) return _bark;
    const W = 128, H = 256, mk = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
    const vn = (x, y, px) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const g = (i, j) => hsh(((i % px) + px) % px, ((j % 64) + 64) % 64);
      return (g(x0, y0) * (1 - sx) + g(x0 + 1, y0) * sx) * (1 - sy) + (g(x0, y0 + 1) * (1 - sx) + g(x0 + 1, y0 + 1) * sx) * sy; };
    const hg = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = vn(x / W * 8, y / H * 4, 8), b = vn(x / W * 20, y / H * 14, 20), c = vn(x / W * 44, y / H * 40, 44), f = vn(x / W * 6 + 2, y / H * 3 + 5, 6);
      hg[y * W + x] = a * 0.46 + b * 0.34 + c * 0.2 - Math.max(0, 0.2 - Math.abs(f - 0.5)) * 2.3;
    }
    const cc = mk(), cn = mk(), x1 = cc.getContext("2d"), x2 = cn.getContext("2d"), i1 = x1.createImageData(W, H), i2 = x2.createImageData(W, H);
    const lo = [52, 34, 20], hi = [150, 108, 70], H_ = (x, y) => hg[((y + H) % H) * W + ((x + W) % W)];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const h = hg[y * W + x], k = Math.min(1, Math.max(0, (h - 0.12) * 1.7)), o = (y * W + x) * 4, lich = hsh(x * 3, y * 3) > 0.985 && h > 0.45 ? 0.55 : 0;
      i1.data[o] = lo[0] + (hi[0] - lo[0]) * k - lich * 40; i1.data[o + 1] = lo[1] + (hi[1] - lo[1]) * k + lich * 30; i1.data[o + 2] = lo[2] + (hi[2] - lo[2]) * k - lich * 20; i1.data[o + 3] = 255;
      const dx = (H_(x + 1, y) - H_(x - 1, y)) * 3.2, dy = (H_(x, y + 1) - H_(x, y - 1)) * 3.2, il = 1 / Math.hypot(dx, dy, 1);
      i2.data[o] = (-dx * il * 0.5 + 0.5) * 255; i2.data[o + 1] = (dy * il * 0.5 + 0.5) * 255; i2.data[o + 2] = (il * 0.5 + 0.5) * 255; i2.data[o + 3] = 255;
    }
    x1.putImageData(i1, 0, 0); x2.putImageData(i2, 0, 0);
    const col = new T.CanvasTexture(cc), nor = new T.CanvasTexture(cn); col.colorSpace = T.SRGBColorSpace;
    for (const t of [col, nor]) { t.wrapS = 1000; t.wrapT = 1000; t.needsUpdate = true; }
    return (_bark = { col, nor });
  }
  const _shadowTex = (() => { let t = null; return () => { if (t) return t; const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(20,12,4,0.85)"); g.addColorStop(0.55, "rgba(20,12,4,0.38)"); g.addColorStop(1, "rgba(20,12,4,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (t = new T.CanvasTexture(c)); }; })();

  /* geometry accumulator with UVs (wood) */
  const newAcc = () => ({ P: [], N: [], U: [], C: [], I: [] });
  function addGeo(A, geo, m, col, shade) {
    const base = A.P.length / 3, p = geo.getAttribute("position"), n = geo.getAttribute("normal"), u = geo.getAttribute("uv"), c = new T.Color(col), v = new T.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m); A.P.push(v.x, v.y, v.z); v.set(n.getX(i), n.getY(i), n.getZ(i)).transformDirection(m); A.N.push(v.x, v.y, v.z); A.U.push(u ? u.getX(i) * 2 : 0, u ? u.getY(i) : 0);
      const k = shade ? shade(A.P[A.P.length - 3], A.P[A.P.length - 2], A.P[A.P.length - 1], v.y) : 1; A.C.push(c.r * k, c.g * k, c.b * k); }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) A.I.push(base + geo.index.getX(i)); else for (let i = 0; i < p.count; i++) A.I.push(base + i);
  }
  const accGeo = A => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(A.P, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(A.N, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(A.U, 2));
    g.setAttribute("color", new T.Float32BufferAttribute(A.C, 3)); g.setIndex(A.I); return g; };
  /* tapered tube along pts [[x,y,z,r]…]; parallel-transport frames; UV = (around × uRep, length / vLen) */
  function tube(A, pts, sides, col, o) {
    o = o || {}; const n = pts.length, c = new T.Color(col), base = A.P.length / 3, tan = new T.Vector3(), nrm = new T.Vector3(), bb = new T.Vector3(); let acc = 0, first = true;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; tan.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (first) { const ref = Math.abs(tan.z) < 0.9 ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0); nrm.crossVectors(tan, ref).normalize(); first = false; } else { nrm.addScaledVector(tan, -nrm.dot(tan)).normalize(); }
      bb.crossVectors(tan, nrm); if (i) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      const r = pts[i][3], jit = 0.93 + 0.14 * hsh(i * 7 + (o.seed || 0), 3);
      for (let s = 0; s <= sides; s++) { const ph = s / sides * Math.PI * 2, cs = Math.cos(ph), sn = Math.sin(ph), nx = nrm.x * cs + bb.x * sn, ny = nrm.y * cs + bb.y * sn, nz = nrm.z * cs + bb.z * sn, rr = r * (s === sides ? 1 : 1) * (0.96 + 0.08 * hsh(s % sides + i * 13, 5 + (o.seed || 0))) * (i === n - 1 && o.tip ? 0.35 : 1) * (jit > 1 ? 1 : jit);
        const x = pts[i][0] + nx * rr, y = pts[i][1] + ny * rr, z = pts[i][2] + nz * rr; A.P.push(x, y, z); A.N.push(nx, ny, nz); A.U.push(s / sides * (o.uRep || 1.5), acc / (o.vLen || 12));
        let k = 0.7 + 0.3 * (0.5 + 0.5 * ny) + 0.05 * (hsh(i, s) - 0.5); if (o.ao) k *= o.ao(x, y, ny); A.C.push(c.r * k, c.g * k, c.b * k); } }
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) { const a = base + i * (sides + 1) + s, b = a + sides + 1; A.I.push(a, a + 1, b, b, a + 1, b + 1); }
  }
  /* Catmull-Rom through control points [x,y,z,r] → per segment samples */
  function crom(ctrl, per) {
    const out = [], g = (i) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
    for (let i = 0; i < ctrl.length - 1; i++) { const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
      for (let k = 0; k < per; k++) { const t = k / per, t2 = t * t, t3 = t2 * t, q = new Array(4);
        for (let j = 0; j < 4; j++) q[j] = 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3); out.push(q); } }
    out.push(ctrl[ctrl.length - 1].slice()); return out;
  }
  const BR_CTRL = [[-46, -12.2, -4, 0.45], [-40, -11.6, -4, 0.9], [-24, -10.6, -4, 1.9], [-8, -10.0, -4, 2.7], [10, -10.0, -4, 3.1], [34, -9.0, -5, 3.7], [62, -6.4, -6, 4.5], [96, -3.0, -8, 5.6]];
  SC.branch = { pts: null, rock: null, top(x) { if (this.rock) return this.rock.y; const p = this.pts; if (!p) return -7; if (x <= p[0][0]) return p[0][1] + p[0][3]; for (let i = 0; i < p.length - 1; i++) if (x <= p[i + 1][0]) { const t = (x - p[i][0]) / ((p[i + 1][0] - p[i][0]) || 1); return p[i][1] + (p[i + 1][1] - p[i][1]) * t + (p[i][3] + (p[i + 1][3] - p[i][3]) * t) * 0.93; } const l = p[p.length - 1]; return l[1] + l[3]; },
    z(x) { if (this.rock) return this.rock.z; const p = this.pts; if (!p) return -4; for (let i = 0; i < p.length - 1; i++) if (x <= p[i + 1][0]) { const t = Math.max(0, (x - p[i][0]) / ((p[i + 1][0] - p[i][0]) || 1)); return p[i][2] + (p[i + 1][2] - p[i][2]) * t; } return p[p.length - 1][2]; } };


  /* ---------- menu v2 (Martin's approved mockup): Tornis perches on a mossy rock outcrop instead of the tree branch.
     A flat-shaded rock pillar (flat mossy top the feet land on, ledges, moss tufts, season-aware: snow cap in winter) that rises out of the bottom
     of the screen. Presentation only. window.DW_MENU_PERCH = "branch" brings the old branch + crown back (one switch, same code path). ---------- */
  const rockOn = () => (typeof window === "undefined" || window.DW_MENU_PERCH !== "branch");
  /* ---------- MENU SCENES (Martin t311u): the perch is a scene. rock (mossy, season-aware) · peak (mountain summit with snow line + far spires) ·
     meadow (grassy knoll with swaying flowers/grass) · fir (snowy fir with string lights; Jul) · tree (the old branch + crown).
     All variants share the flat seat top (y = top0) the feet land on, so the perch pose code is unchanged. Presentation only. ---------- */
  const addSway = (U, m, amp) => { m.onBeforeCompile = sh => { sh.uniforms.uT = U.uT; sh.uniforms.uW = U.uW;
    sh.vertexShader = "uniform float uT; uniform float uW;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\n  float wph = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.05;\n  float wk = 1.0 / length(instanceMatrix[0].xyz);\n#else\n  float wph = 0.0; float wk = 1.0;\n#endif\n  wk *= (position.y > 0.0 ? position.y * position.y : 0.0) * SWAYSEL + (1.0 - SWAYSEL);\n  transformed.x += uW * " + amp.toFixed(3) + " * wk * (sin(uT * 1.7 + wph) + 0.4 * sin(uT * 3.3 + wph * 2.1));").replace(/SWAYSEL/g, m.userData.head ? "0.0" : "1.0"); };
    m.customProgramCacheKey = () => "dw-sway" + amp + (m.userData.head ? "h" : "s"); };
  function buildRock(G, season, top0, z0, low, scene, X) {
    scene = scene || "rock"; X = X || {};
    const seat = top0; top0 = seat - (scene === "meadow" ? 30 : 5); // t342u: the ground sits lower; a seat object (boulder / fence post) carries the feet at y = seat
    let sd = 4242 + (scene === "peak" ? 17 : scene === "meadow" ? 31 : 0); const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const SEG = low ? 14 : 20, RINGS = low ? 16 : 24, DEPTH = 330, c = new T.Color(), c2 = new T.Color();
    const winter = season === "winter", autumn = season === "autumn", spring = season === "spring", peak = scene === "peak", meadow = scene === "meadow";
    const SN = winter ? 1 : spring ? 0.6 : autumn ? 0.5 : 0.3; // peak: how far the snow line reaches down
    const MOSS = peak ? ["#F3F8FF", "#DCE8F6"] : winter ? ["#EAF2FF", "#D4E4F8"] : autumn ? ["#8C8A34", "#B08A2C"] : spring ? ["#6FBE4A", "#8BD05A"] : meadow ? ["#58A23C", "#79BC4A"] : ["#4F8F36", "#6DAF45"];
    const STONE = peak ? (winter ? ["#8A94AC", "#69738C"] : ["#7D879D", "#5D667C"]) : winter ? ["#8E96A8", "#737C90"] : ["#8D8574", "#6E6759"];
    const W = peak ? 0.82 : 1, LK = peak ? 1.8 : meadow ? 0.4 : 1;
    const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28], band = []; for (let i = 0; i < 12; i++) band.push(0.9 + rnd() * 0.28);
    const rx = d => ((peak ? 13 : meadow ? 17 : 15) + 9 * (1 - Math.exp(-d / 22)) + d * (peak ? 0.2 : meadow ? 0.95 : 0.11)) * W, rz = d => ((peak ? 10 : meadow ? 13 : 11) + 6 * (1 - Math.exp(-d / 22)) + d * (peak ? 0.13 : meadow ? 0.16 : 0.075)) * W;
    const pos = [], idx = [];
    pos.push(0, top0, z0); // 0 = flat top centre
    for (let r = 0; r <= RINGS; r++) {
      const d = r === 0 ? 0 : r === 1 ? 2.6 : (r - 1) / (RINGS - 1) * DEPTH, rr = r === 0 ? 0.62 : 1;
      for (let i = 0; i < SEG; i++) {
        const a = i / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const lump = Math.max(0.6, Math.min(1.5, 1 + LK * (0.10 * Math.sin(3 * a + d * 0.045 + ph[0]) + 0.07 * Math.sin(5 * a - d * 0.09 + ph[1]) + 0.05 * Math.sin(8 * a + d * 0.13 + ph[2])) + (band[Math.floor(d / 28) % 12] - 1) * 0.55 * LK));
        const flatTop = r <= 1 ? 1 : lump; // keep the rim round/clean where the feet stand
        pos.push(ca * rx(d) * (r <= 1 ? rr : 1) * flatTop, top0 - d, z0 + sa * rz(d) * (r <= 1 ? rr : 1) * flatTop);
      }
    }
    const ri = (r, i) => 1 + r * SEG + (i % SEG);
    for (let i = 0; i < SEG; i++) idx.push(0, ri(0, i + 1), ri(0, i));
    for (let r = 0; r < RINGS; r++) for (let i = 0; i < SEG; i++) { const a = ri(r, i), b = ri(r, i + 1), cc = ri(r + 1, i), dd = ri(r + 1, i + 1); idx.push(a, b, cc, b, dd, cc); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const gn = g.toNonIndexed(); gn.computeVertexNormals(); // flat shading by face normals
    const P = gn.getAttribute("position"), N = gn.getAttribute("normal"), C = [];
    for (let i = 0; i < P.count; i += 3) {
      const ny = (N.getY(i) + N.getY(i + 1) + N.getY(i + 2)) / 3, nz = (N.getZ(i) + N.getZ(i + 1) + N.getZ(i + 2)) / 3;
      const y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, d = top0 - y, n = Math.sin((P.getX(i) + P.getX(i + 1)) * 0.9 + y * 0.31) * 0.5 + 0.5;
      let moss;
      if (peak) moss = Math.max(0, Math.min(1, (ny - 0.3) * 2.6 + (d < 16 ? 0.8 : 0) + (n - 0.5) * 0.5 + (SN - 0.5) * 1.3 - d * (0.012 - 0.008 * SN)));
      else if (meadow) moss = Math.max(0, Math.min(1, 1.15 + (n - 0.5) * 0.3 - d * 0.0009 - (n > 0.9 && ny < 0.6 ? 0.7 : 0)));
      else moss = Math.max(0, Math.min(1, (ny - 0.18) * 2.4 + (d < 16 ? 0.55 : 0) + (n - 0.5) * 0.5 - d * 0.0035 + (nz > 0.2 ? 0.08 : 0)));
      c.set(STONE[(Math.floor(d / 24) + (n > 0.62 ? 1 : 0)) % 2]); c.multiplyScalar(0.62 + 0.38 * Math.exp(-d / 220));
      c2.set(MOSS[n > 0.5 ? 0 : 1]); c.lerp(c2, moss);
      if (meadow) c.multiplyScalar(0.9 + 0.2 * Math.sin(d * 0.07 + P.getX(i) * 0.05)); // soft mown bands on the knoll
      for (let q = 0; q < 3; q++) C.push(c.r, c.g, c.b);
    }
    gn.setAttribute("color", new T.Float32BufferAttribute(C, 3));
    const mat = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: new T.Color(winter || peak ? "#26324A" : "#1C2410") });
    const rock = new T.Mesh(gn, mat); rock.name = "menu-" + scene;
    const grp = new T.Group(); grp.name = "menu-scene-" + scene; grp.add(rock); const mats = [mat];
    const parts = [];
    const tuft = (x, y, z, s, k) => parts.push([ico(1), trs(x, y, z, rnd() * 3, rnd() * 3, rnd() * 3, s * 1.15, s * 0.62, s), MOSS[k % 2]]);
    if (!meadow) {
      // moss tufts (snow drifts on the peak) on the rim + shelves, a few pebbles at the foot of the seat
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + rnd() * 0.5; if (Math.sin(a) < -0.4) continue; tuft(Math.cos(a) * 13.6 * W, top0 - 0.6, z0 + Math.sin(a) * 9.6 * W, 1.8 + rnd() * 1.8, i); }
      for (let i = 0; i < 9; i++) { const d = 34 + rnd() * 190, a = (-0.1 + rnd() * 1.3) * Math.PI; tuft(Math.cos(a) * rx(d) * 0.96, top0 - d, z0 + Math.sin(a) * rz(d) * 0.9 + 1, 2.4 + rnd() * 2.6, i); }
      for (let i = 0; i < 3; i++) parts.push([ico(0), trs(-19 * W + i * 5.2 + rnd() * 3, top0 - 17 - rnd() * 14, z0 + 9 + rnd() * 3, rnd() * 3, rnd() * 3, 0, 2 + rnd() * 1.8, 1.4 + rnd(), 1.8 + rnd()), STONE[i % 2]]);
    }
    if (peak) { // far spires behind the summit (snow caps, hazy blue) + a small cairn on the shoulder
      const spire = (x, h, w, z, col, cap) => { parts.push([new T.ConeGeometry(1, 1, 6), trs(x, top0 + h / 2 - 34, z, 0, rnd() * 3, 0, w, h, w * 0.8), col]); parts.push([new T.ConeGeometry(1, 1, 6), trs(x, top0 + h - 34 - h * 0.14, z, 0, rnd() * 3, 0, w * 0.34, h * 0.28, w * 0.28), cap]); };
      spire(-62, 70, 30, z0 - 70, "#8C9CBC", "#F3F8FF"); spire(58, 96, 36, z0 - 84, "#7F90B2", "#F3F8FF"); spire(-24, 54, 22, z0 - 96, "#A5B4D0", "#FFFFFF"); spire(18, 44, 20, z0 - 110, "#B3C0DA", "#FFFFFF");
      for (let i = 0; i < 3; i++) parts.push([ico(0), trs(15 * W + i * 0.9, top0 - 0.6 + i * 1.7, z0 - 3, rnd(), rnd(), rnd(), 2.6 - i * 0.6, 1.4, 2.2 - i * 0.5), STONE[i % 2]]);
    }
    if (!meadow) { // seat boulder: a rounded stone on the rock/summit, its crown is the seat (moss / snow cap on top)
      parts.push([ico(1), trs(0, seat - 6.4, z0, 0.12, 0.5, 0.05, 11.8, 6.4, 8.8), STONE[0]]);
      parts.push([ico(1), trs(-6.5, seat - 9.5, z0 + 3.5, 0.3, 1.1, 0.2, 6.2, 4.2, 5.2), STONE[1]]);
      parts.push([ico(1), trs(0.6, seat - 0.9, z0 - 0.4, 0, 0.3, 0, 8.6, 1.5, 6.4), peak || winter ? "#F4F8FF" : MOSS[0]]);
      parts.push([ico(0), trs(7.6, seat - 4.2, z0 + 3.2, 0.4, 0.2, 0.1, 2.4, 1.3, 2.0), peak || winter ? "#E8F0FA" : MOSS[1]]);
    } else { // fence post (sturdy, weathered) with rails out to both sides and a second post each way
      const WD = winter ? ["#7A5A40", "#5E4430"] : ["#9A7048", "#7A5434"], SNW = "#F6FAFF";
      const post = (x, y0, y1, z, r, c) => { parts.push([new T.CylinderGeometry(r, r * 1.08, 1, 7), trs(x, (y0 + y1) / 2, z, 0, 0.3, 0, 1, y1 - y0, 1), c]); parts.push([new T.CylinderGeometry(r * 0.82, r, 1.4, 7), trs(x, y1 + 0.2, z, 0, 0.3, 0, 1, 1, 1), WD[1]]); };
      post(0, seat - 36, seat - 0.6, z0, 3.1, WD[0]);
      post(-50, seat - 40, seat - 5, z0 - 6, 2.7, WD[1]); post(48, seat - 40, seat - 6, z0 - 8, 2.7, WD[1]);
      const rail = (x0, x1, y, z0r, z1r) => { const dx = x1 - x0, dz = z1r - z0r, L = Math.hypot(dx, dz); parts.push([new T.BoxGeometry(1, 1, 1), trs((x0 + x1) / 2, y, (z0r + z1r) / 2, 0, -Math.atan2(dz, dx), 0, L, 2.3, 1.5), WD[0]]); if (winter) parts.push([new T.BoxGeometry(1, 1, 1), trs((x0 + x1) / 2, y + 1.5, (z0r + z1r) / 2, 0, -Math.atan2(dz, dx), 0, L * 0.94, 0.8, 1.7), SNW]); };
      rail(-50, -2.6, seat - 10, z0 - 6, z0 - 1.2); rail(-50, -2.6, seat - 22, z0 - 6, z0 - 1.2);
      rail(2.6, 48, seat - 11, z0 - 1.2, z0 - 8); rail(2.6, 48, seat - 23, z0 - 1.2, z0 - 8);
      if (winter) { parts.push([sph(6, 4), trs(-50, seat - 3.9, z0 - 6, 0, 0, 0, 3, 1.1, 3), SNW]); parts.push([sph(6, 4), trs(48, seat - 4.9, z0 - 8, 0, 0, 0, 3, 1.1, 3), SNW]); }
    }
    if (parts.length) { const tg = merge(parts), tm = new T.Mesh(tg, mat); tm.name = "menu-" + scene + "-props"; grp.add(tm); }
    if (meadow && X.windU) { // swaying grass tufts + flowers on the knoll rim and slopes (instanced, wind uniform shared with the crown)
      const FL = winter ? [] : spring ? ["#FFFFFF", "#FFC2D8", "#C9A8FF", "#FFF08A"] : autumn ? ["#E58A2B", "#C2552A", "#E8C24C", "#B07ACF"] : ["#FFFFFF", "#FFD94A", "#B98CFF", "#FF7FA8", "#FF5A4A"];
      const GR = winter ? ["#B9C8C0", "#DCE6E6"] : autumn ? ["#9A9A3A", "#B58A2C"] : ["#5FAE3E", "#7AC24A", "#4C9A36"];
      const surf = (a, d0) => { const d = Math.max(d0, 2.6); return [Math.cos(a) * rx(d) * 0.97, top0 - d, z0 + Math.sin(a) * rz(d) * 0.9]; };
      const spots = []; // [x, y, z]
      const nG = low ? 34 : 64, nF = winter ? 0 : low ? 22 : 40;
      for (let i = 0; i < nG + nF; i++) { let a, d; for (let k = 0; k < 8; k++) { d = rnd() < 0.55 ? rnd() * 3 : 4 + rnd() * 70; a = (rnd() * 1.25 - 0.12) * Math.PI; const p = surf(a, d), ax = Math.abs(p[0]); if (d < 3 ? ax > 9.8 && ax < 15 : true) break; }
        const p = surf(a, d); if (d < 3 && Math.abs(p[0]) < 9.8) p[0] = (p[0] < 0 ? -1 : 1) * (10 + rnd() * 4); spots.push(p); }
      const mk = (geo, n, head) => { const m0 = new T.MeshLambertMaterial({ color: 0xffffff, emissive: new T.Color(head ? "#331818" : "#10280C") }); m0.userData.head = head; addSway(X.windU, m0, head ? 0.9 : 0.9); mats.push(m0); const m = new T.InstancedMesh(geo, m0, Math.max(1, n)); m.frustumCulled = false; m.count = n; grp.add(m); return m; };
      const gGeo = new T.ConeGeometry(0.5, 1, 4); gGeo.translate(0, 0.5, 0); const sGeo = new T.CylinderGeometry(0.1, 0.16, 1, 4); sGeo.translate(0, 0.5, 0);
      const gm = mk(gGeo, nG, false), sm = mk(sGeo, nF, false), hm = mk(new T.IcosahedronGeometry(1, 0), nF, true), o = new T.Object3D(), cc = new T.Color();
      for (let i = 0; i < nG; i++) { const p = spots[i], h = 2.4 + rnd() * 3.4; o.position.set(p[0], p[1] - 0.3, p[2]); o.rotation.set(0, rnd() * 6, (rnd() - 0.5) * 0.4); o.scale.set(1.3 + rnd() * 1.2, h, 1.3 + rnd() * 1.2); o.updateMatrix(); gm.setMatrixAt(i, o.matrix); gm.setColorAt(i, cc.set(GR[i % GR.length])); }
      for (let i = 0; i < nF; i++) { const p = spots[nG + i], h = 3.4 + rnd() * 3.6; o.position.set(p[0], p[1] - 0.3, p[2]); o.rotation.set(0, 0, 0); o.scale.set(1, h, 1); o.updateMatrix(); sm.setMatrixAt(i, o.matrix); sm.setColorAt(i, cc.set("#4E8E34"));
        const s = 0.9 + rnd() * 0.7; o.position.set(p[0], p[1] - 0.3 + h, p[2]); o.scale.set(s, s * 0.8, s); o.updateMatrix(); hm.setMatrixAt(i, o.matrix); hm.setColorAt(i, cc.set(FL[i % FL.length])); }
    }
    G.add(grp); return { grp, mat, mats };
  }
  /* fir (Jul, t342u): the fir stands to the right; Tornis sits on a needled, snow-dusted SIDE branch that reaches in from the trunk
     (the branch top at x = 0 is the seat y). Tiers taper to a real tip above the bird; string lights on the front of every tier. */
  function buildFir(G, season, top0, z0, low) {
    let sd = 777; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const parts = [], lp = [], TI = low ? 9 : 13, sides = low ? 7 : 9, GR = ["#1F5A3A", "#2A6A42", "#1A4E34"], SNOW = "#F4F8FF", BARK = "#5A3C28";
    const FX = 31, FZ = z0 - 15, TIP = top0 + 50;
    parts.push([new T.CylinderGeometry(1, 1, 1, 8), trs(FX, TIP - 200, FZ, 0, 0, 0, 4.4, 400, 4.4), BARK]);
    for (let k = 0; k < TI; k++) { const R = 6.5 + k * 5.4 + rnd() * 1.5, H = 21, y = TIP - k * 14.2;
      parts.push([new T.ConeGeometry(R, H, sides), trs(FX, y - H / 2, FZ, 0, rnd() * 3, 0, 1, 1, 1), GR[k % 3]]);
      parts.push([new T.ConeGeometry(R * 0.78, H * 0.6, sides), trs(FX, y - H * 0.27, FZ, 0, rnd() * 3, 0, 1, 1, 1), SNOW]);
      if (k > 0) for (let i = 0; i < 8; i++) { const a = (0.04 + i / 7 * 0.92) * Math.PI; lp.push([FX + Math.cos(a) * R * 0.9, y - H + 2.6 + Math.sin(a * 2) * 0.8, FZ + Math.sin(a) * R * 0.9 * 0.96]); } }
    // side branch: trunk -> past the seat, slight upward curve at the tip; top surface at x = 0 sits at top0
    const B0 = [FX - 2, top0 - 4.8, FZ + 2], B1 = [12, top0 - 3.2, z0 - 2.4], B2 = [-1, top0 - 2.5, z0], B3 = [-11, top0 - 1.6, z0 + 0.6];
    seg(parts, B0[0], B0[1], B0[2], B1[0], B1[1], B1[2], 3.6, 3.0, BARK, 8);
    seg(parts, B1[0], B1[1], B1[2], B2[0], B2[1], B2[2], 3.0, 2.5, BARK, 8);
    seg(parts, B2[0], B2[1], B2[2], B3[0], B3[1], B3[2], 2.5, 1.2, BARK, 8);
    const along = t => { const a = t < 0.5 ? B1 : B2, b = t < 0.5 ? B2 : B3, u = t < 0.5 ? t * 2 : (t - 0.5) * 2; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; };
    // needle sprays hanging off both sides of the branch (none on top where the feet grip), snow on top away from the feet
    for (let x = FX - 6; x > -11; x -= 2.6) { const t = x > 12 ? null : (12 - x) / 22, q = t == null ? [x, B0[1] + (B1[1] - B0[1]) * (FX - 2 - x) / (FX - 14), FZ + 2 + (z0 - 2.4 - FZ - 2) * (FX - 2 - x) / (FX - 14)] : along(Math.min(1, t));
      for (const sgn of [-1, 1]) { const L = 7.4 + rnd() * 2.6 - (x < -4 ? 2 : 0);
        parts.push([new T.ConeGeometry(1.6 + rnd() * 0.5, L, 5), trs(q[0] + rnd() * 0.8, q[1] - 2.2, q[2] + sgn * 2.6, sgn * 1.25, rnd(), 0.3, 1.25, 1, 0.6), GR[(Math.abs(x | 0) + (sgn > 0 ? 1 : 0)) % 3]]); }
      if (Math.abs(x) > 6.5) parts.push([sph(6, 4), trs(q[0], q[1] + 1.6, q[2], 0, 0, 0, 2.6, 0.85, 2.2), SNOW]); }
    const mat = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: new T.Color("#10241C") });
    const fir = new T.Mesh(merge(parts), mat); fir.name = "menu-fir";
    const lm = new T.InstancedMesh(sph(6, 5), new T.MeshBasicMaterial({ color: 0xffffff, fog: false }), lp.length), o = new T.Object3D(), cols = ["#FF4B4B", "#FFD84A", "#4BD1FF", "#7CFF6B"];
    lp.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.rotation.set(0, 0, 0); o.scale.setScalar(1.15); o.updateMatrix(); lm.setMatrixAt(i, o.matrix); lm.setColorAt(i, new T.Color(cols[i % 4])); });
    lm.userData.cols = cols; lm.name = "menu-fir-lights"; lm.frustumCulled = false;
    const grp = new T.Group(); grp.name = "menu-scene-fir"; grp.add(fir); grp.add(lm); G.add(grp); return { grp, mat, mats: [mat, lm.material], lights: lm };
  }
  /* stor omgång fb: leaf card texture (pointed oval leaf + midrib, white so instance colours tint it), cached */
  let _leafTex = null;
  function leafCardTex() { if (_leafTex) return _leafTex; const c = document.createElement("canvas"); c.width = 64; c.height = 96; const x = c.getContext("2d");
    x.translate(32, 48); x.beginPath(); x.moveTo(0, -44); x.bezierCurveTo(26, -26, 26, 22, 0, 44); x.bezierCurveTo(-26, 22, -26, -26, 0, -44); x.closePath();
    const g = x.createLinearGradient(-20, -40, 20, 40); g.addColorStop(0, "#FFFFFF"); g.addColorStop(1, "#C8C8C8"); x.fillStyle = g; x.fill();
    x.strokeStyle = "rgba(90,90,90,0.55)"; x.lineWidth = 2.2; x.beginPath(); x.moveTo(0, -40); x.lineTo(0, 42); x.stroke();
    x.lineWidth = 1.2; for (let k = -28; k <= 28; k += 12) { x.beginPath(); x.moveTo(0, k); x.lineTo(12, k - 8); x.moveTo(0, k); x.lineTo(-12, k - 8); x.stroke(); }
    _leafTex = new T.CanvasTexture(c); _leafTex.colorSpace = T.SRGBColorSpace; return _leafTex; }
  function syncCards(tree) { try { const u = tree.userData, lv = u.leaves, cd = u.cards; if (!cd || !lv) return; const per = cd.userData.perC || 1, c = new T.Color();
    for (let k = 0; k < cd.count; k++) { lv.getColorAt(Math.floor(k / per), c); c.offsetHSL(0, 0.04, ((k * 37) % 11) / 110 - 0.02); cd.setColorAt(k, c); } cd.instanceColor.needsUpdate = true; } catch (e) {} }
  function rmNow() { try { return !!(window.DW_reducedMotion && window.DW_reducedMotion()); } catch (e) { return false; } }
  function buildTree(season, scene) {
    season = SEASONS.includes(season) ? season : seasonNow(); SC.season = season; SC.branch.rock = null;
    scene = SCENES.includes(scene) ? scene : sceneSpec(themeNow()).scene; SC.scene = scene;
    const G = new T.Group(); G.name = "showcase-tree"; G.userData = {};
    const low = lowTier(), sides = low ? 7 : 11, per = low ? 5 : 8, wood = newAcc(), clumps = [], tw = []; // tw = twig samples for snow
    let sd = 11; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const pal = LEAF_PAL[season] || LEAF_PAL.summer, pick = () => pal[Math.floor(rnd() * pal.length) % pal.length];
    const barkC = season === "winter" ? "#7C5C44" : "#9A7250", PX = 0; // perch x
    // --- contact-shadow / ambient occlusion under the perch, baked into the branch vertices (soft, wide)
    const ao = (x, y, ny) => 1 - 0.42 * Math.exp(-Math.pow((x - PX) / 8.5, 2)) * Math.max(0, 0.35 + 0.65 * ny);
    // --- main branch: smooth, tapered, slightly wavy
    const main = crom(BR_CTRL, per).map(p => [p[0], p[1] + 0.32 * Math.sin(p[0] * 0.33 + 1.1) + 0.18 * Math.sin(p[0] * 0.91), p[2], p[3] * (1 + 0.07 * Math.sin(p[0] * 0.5 + 2) + (Math.abs(p[0] - 46) < 4 ? 0.16 : 0) + (Math.abs(p[0] + 14) < 3 ? 0.1 : 0))]);
    SC.branch.pts = main; tube(wood, main, sides, barkC, { seed: 1, vLen: 11, uRep: 1.5, ao });
    // knots + bark swellings (UV-mapped spheres share the bark texture)
    const sphG = new T.SphereGeometry(1, 8, 6);
    for (const [x, s] of [[20, 1.5], [46, 2.0], [-14, 1.1], [74, 2.4]]) { const tp = SC.branch.top(x) - 0.6, zz = SC.branch.z(x); addGeo(wood, sphG, trs(x, tp - 1.6, zz + 1.6, 0, 0, 0, s * 1.5, s * 0.9, s), "#6B4A30"); }
    // --- limbs & twigs (recursive, curved, tapering; tips carry foliage)
    function limb(x0, dir, len, r0, depth, tag) {
      const bi = Math.max(0, Math.min(main.length - 1, main.findIndex(p => p[0] >= x0))), b = main[bi], pts = []; let d = dir.slice(), x = b[0], y = b[1] + b[3] * 0.4, z = b[2], steps = 7;
      const dl = Math.hypot(d[0], d[1], d[2]); d = d.map(v => v / dl); const bend = [(rnd() - 0.5) * 0.5, (rnd() - 0.3) * 0.15, (rnd() - 0.5) * 0.3];
      for (let i = 0; i <= steps; i++) { const t = i / steps; pts.push([x, y, z, Math.max(0.16, r0 * 1.2 * (1 - t * 0.78))]);
        d[0] += bend[0] * 0.28; d[1] += bend[1] * 0.28 + 0.02; d[2] += bend[2] * 0.2; const l2 = Math.hypot(d[0], d[1], d[2]); d = d.map(v => v / l2); x += d[0] * len / steps; y += d[1] * len / steps; z += d[2] * len / steps; }
      const cr = crom(pts, 2); tube(wood, cr, Math.max(5, sides - 4), barkC, { seed: 20 + (tag || 0), vLen: 8, uRep: 1.2, tip: true }); pts.forEach(p => tw.push(p));
      if (depth > 0) for (const t of [0.45, 0.72]) { const p = pts[Math.round(t * steps)], s = rnd() < 0.5 ? -1 : 1; limbSub(p, [d[0] * 0.4 + s * 0.8, d[1] * 0.55 + 0.5, d[2] + (rnd() - 0.5) * 0.4], len * (0.45 + rnd() * 0.15), p[3] * 0.62, depth - 1, tag); }
      const base = 2.8 + len * 0.09; for (let i = steps - 2; i <= steps; i++) { const q = pts[i], k = i === steps ? 1 : 0.75, m = i === steps ? 3 : 1;
        for (let j = 0; j < m; j++) clumps.push([q[0] + (rnd() - 0.5) * 4, q[1] + (rnd() - 0.2) * 3.5, q[2] - 0.5 - rnd() * 3, (base + rnd() * 2) * k, pick()]); }
    }
    function limbSub(p, dir, len, r0, depth, tag) { const steps = 5, pts = []; let d = dir.slice(); const dl = Math.hypot(d[0], d[1], d[2]); d = d.map(v => v / dl); let x = p[0], y = p[1], z = p[2];
      for (let i = 0; i <= steps; i++) { pts.push([x, y, z, Math.max(0.14, r0 * (1 - i / steps * 0.8))]); d[1] += 0.03; x += d[0] * len / steps; y += d[1] * len / steps; z += d[2] * len / steps * 0.6; }
      tube(wood, crom(pts, 2), 5, barkC, { seed: 40 + (tag || 0), vLen: 6, uRep: 1, tip: true }); pts.forEach(q => tw.push(q)); const tip = pts[steps];
      for (let i = 0; i < 3; i++) clumps.push([tip[0] + (rnd() - 0.5) * 3.5, tip[1] + (rnd() - 0.2) * 3, tip[2] - 0.5 - rnd() * 3, 2.8 + len * 0.18 + rnd() * 1.6, pick()]);
      if (depth > 0) limbSub(pts[3], [d[0] * -0.6, d[1] * 0.7 + 0.4, d[2]], len * 0.5, r0 * 0.5, depth - 1, tag + 1); }
    limb(58, [0.5, 1, -0.2], 36, 2.5, 1, 1); limb(78, [-0.42, 1, -0.3], 50, 2.9, 1, 2); limb(-20, [-0.45, 1, -0.1], 27, 1.35, 1, 3);
    limb(30, [0.25, 1, 0.1], 15, 1.0, 0, 4); limb(46, [0.35, -1, 0.1], 12, 0.9, 0, 5); limb(-33, [-0.5, 1, 0], 12, 0.65, 0, 6); limb(88, [0.1, 1, -0.5], 30, 2.4, 1, 7);
    // --- trunk (half off-screen right), two tubes, bigger bark tile
    tube(wood, crom([[104, -320, -14, 13.5], [101, -180, -13, 12], [101, -40, -12, 10.5], [99, 40, -14, 8.2], [102, 110, -18, 6]], 6), 12, "#6E4D32", { seed: 60, vLen: 22, uRep: 2.2 });
    // --- foliage clusters: canopy top-right (lighter on top, darker in the interior), under-canopy, left twig tip, hanging tufts
    const cluster = (cx, cy, cz, n, spread, size) => { for (let i = 0; i < n; i++) clumps.push([cx + (rnd() - 0.5) * spread, cy + (rnd() - 0.5) * spread * 0.8, cz - rnd() * spread * 0.6, size * (0.65 + rnd() * 0.7), pick()]); };
    for (let i = 0; i < 12; i++) cluster(70 + rnd() * 60, 32 + rnd() * 56, -22 - rnd() * 24, low ? 3 : 4, 26, 9);
    for (let i = 0; i < 4; i++) cluster(64 + rnd() * 36, 16 + rnd() * 18, -14 - rnd() * 10, 2, 16, 6.5);
    for (let i = 0; i < 3; i++) cluster(-42 - rnd() * 8, 12 + rnd() * 8, -9 - rnd() * 4, 2, 8, 3.6);
    for (let i = 0; i < 3; i++) cluster(80 + rnd() * 20, -15 - rnd() * 8, -10 - rnd() * 5, 2, 8, 5);
    const nCl = low ? Math.round(clumps.length * 0.62) : clumps.length;
    const woodMat = (() => { const b = barkTextures(), m = new T.MeshLambertMaterial({ color: 0xffffff, map: b.col, normalMap: b.nor, vertexColors: true }); if (m.normalScale) m.normalScale.set(1.15, 1.15); return m; })();
    const woodM = new T.Mesh(accGeo(wood), woodMat); woodM.name = "tree-wood"; G.add(woodM);
    // --- leaves (stor omgång fb, Martin t286u "löven ser dålig kvalitet ut"): before, a lumpy icosahedron (detail 1) per clump,
    // randomly rotated ⇒ faceted cube-like blobs. Now: a smooth UV-sphere crown (16×12) with gentle low-frequency bulges,
    // pure sphere normals (soft light), top-light / under-shade vertex gradient, per-clump colour jitter, a fringe of
    // leaf cards (alpha-tested leaf texture, ONE more instanced draw) that breaks the silhouette, and a vertex-shader
    // wind sway (frozen under reduced motion). Same clump layout, same colours/seasons/themes.
    const lg = new T.SphereGeometry(1, low ? 12 : 16, low ? 9 : 12), lp = lg.getAttribute("position"), ln = [], lc = [];
    for (let i = 0; i < lp.count; i++) { const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), L = Math.hypot(x, y, z) || 1, nx = x / L, ny = y / L, nz = z / L;
      const k = 1 + 0.09 * Math.sin(nx * 3.1 + ny * 1.7) + 0.07 * Math.sin(ny * 4.3 + nz * 2.9 + 1.3) + 0.05 * Math.sin(nz * 5.7 - nx * 2.2);
      ln.push(nx, ny, nz); lp.setXYZ(i, nx * k, ny * k * 0.88, nz * k); const sh = 0.62 + 0.46 * (0.5 + 0.5 * ny) - 0.1 * Math.max(0, -nz); lc.push(sh, sh, sh * 0.97); }
    lg.setAttribute("normal", new T.Float32BufferAttribute(ln, 3)); lg.setAttribute("color", new T.Float32BufferAttribute(lc, 3));
    const windU = { uT: { value: 0 }, uW: { value: rmNow() ? 0 : 1 } };
    const addWind = (m, amp) => { m.onBeforeCompile = sh => { sh.uniforms.uT = windU.uT; sh.uniforms.uW = windU.uW;
      sh.vertexShader = "uniform float uT; uniform float uW;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\n  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);\n#else\n  vec3 ip = vec3(0.0);\n#endif\n  float wph = ip.x * 0.11 + ip.y * 0.07;\n  transformed.x += uW * " + amp.toFixed(3) + " * (sin(uT * 1.35 + wph) + 0.4 * sin(uT * 3.1 + wph * 2.3)) * (0.6 + 0.4 * position.y);\n  transformed.y += uW * " + (amp * 0.45).toFixed(3) + " * sin(uT * 1.9 + wph * 1.7);"); };
      m.customProgramCacheKey = () => "dw-leafwind" + amp; };
    const leafMat = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: new T.Color(season === "winter" ? "#10202A" : season === "autumn" ? "#2A1204" : "#10280C") });
    addWind(leafMat, 0.05);
    const leaves = new T.InstancedMesh(lg, leafMat, nCl); leaves.name = "tree-leaves"; leaves.frustumCulled = false;
    const o = new T.Object3D(), cc = new T.Color(), snowC = new T.Color("#F4F8FF"), used = clumps.slice(0, nCl);
    used.forEach((q, i) => { o.position.set(q[0], q[1], q[2]); o.rotation.set((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.4); o.scale.set(q[3], q[3] * 0.9, q[3]); o.updateMatrix(); leaves.setMatrixAt(i, o.matrix);
      cc.set(q[4]).offsetHSL((hsh(i, 5) - 0.5) * 0.03, 0, (hsh(i, 6) - 0.5) * 0.06); if (season === "winter") cc.lerp(snowC, 0.22 + 0.2 * hsh(i, 9)); leaves.setColorAt(i, cc); });
    // leaf-card fringe: small leaf sprites on the upper/outer surface of every clump
    const perC = low ? 3 : 7, nCard = used.length * perC;
    const cardMat = new T.MeshLambertMaterial({ color: 0xffffff, map: leafCardTex(), alphaTest: 0.5, side: T.DoubleSide, emissive: leafMat.emissive.clone() });
    addWind(cardMat, 0.09);
    const cards = new T.InstancedMesh(new T.PlaneGeometry(1, 1), cardMat, Math.max(1, nCard)); cards.name = "tree-leafcards"; cards.frustumCulled = false;
    let ci = 0; used.forEach((q, i) => { for (let j = 0; j < perC; j++) { const th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * 1.35), r = q[3] * (0.88 + rnd() * 0.12);
        const dx = Math.sin(ph) * Math.cos(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.sin(th);
        o.position.set(q[0] + dx * r, q[1] + dy * r * 0.88, q[2] + Math.abs(dz) * r * 0.6 + 0.4); o.rotation.set((rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2, th + rnd()); const ls = Math.max(1.1, q[3] * (0.34 + rnd() * 0.16)); o.scale.set(ls, ls * 1.35, 1); o.updateMatrix(); cards.setMatrixAt(ci, o.matrix);
        cc.set(q[4]).offsetHSL((rnd() - 0.5) * 0.04, 0.05, 0.03 + (rnd() - 0.5) * 0.1); if (season === "winter") cc.lerp(snowC, 0.3); cards.setColorAt(ci++, cc); } });
    cards.count = ci; cards.userData.perC = perC; G.add(cards);
    G.userData.wind = windU;
    leaves.userData.base = used; G.add(leaves);
    // --- winter: snow on top of the branch, twigs and foliage clusters
    let snowM = null;
    if (season === "winter") { const sp = [];
      for (let x = -38; x <= 96; x += 4.6) { if (Math.abs(x - PX) < 7.5) continue; const top = SC.branch.top(x), r = (main.find(p => p[0] >= x) || main[main.length - 1])[3], w = 3.4 + hsh(x | 0, 4) * 2; sp.push([sph(7, 4), trs(x + hsh(x | 0, 8) * 1.4, top - 0.35, SC.branch.z(x) + 0.2, 0, 0, 0, w, 1.0 + r * 0.22, Math.max(1.4, r * 0.95)), "#FFFFFF"]); }
      tw.forEach((p, i) => { if (i % 2 === 0 && p[3] > 0.35) sp.push([sph(5, 3), trs(p[0], p[1] + p[3] * 0.9, p[2], 0, 0, 0, p[3] * 1.5 + 0.7, p[3] * 0.55 + 0.35, p[3] * 1.2 + 0.5), "#F4F9FF"]); });
      used.forEach((q, i) => { if (q[1] > 6 && (i % 2 === 0 || q[3] > 7)) sp.push([sph(6, 4), trs(q[0], q[1] + q[3] * 0.62, q[2] + 0.5, 0, 0, 0, q[3] * 0.82, q[3] * 0.34, q[3] * 0.8), "#FFFFFF"]); });
      snowM = new T.Mesh(merge(sp), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#4A6A8C") })); snowM.name = "tree-snow"; G.add(snowM); }
    // --- feet: legs + gripping toes (instanced, updated per frame to the pose) and a soft contact-shadow decal on the branch face
    const footMat = new T.MeshLambertMaterial({ color: 0xffffff, emissive: new T.Color("#3A2208") }), feet = new T.InstancedMesh(new T.CylinderGeometry(0.34, 0.5, 1, 6), footMat, 8);
    feet.name = "tree-feet"; feet.frustumCulled = false; for (let i = 0; i < 8; i++) feet.setColorAt(i, cc.set(i < 2 ? "#E59A3C" : "#D88A30")); G.add(feet);
    const sh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: _shadowTex(), transparent: true, opacity: 0.55, depthWrite: false, fog: false })); sh.name = "tree-contact-shadow"; sh.renderOrder = 2; G.add(sh);
    const decor = new T.Group(); decor.name = "tree-decor"; G.add(decor);
    G.userData = { wood: woodM, leaves, cards, wind: windU, feet, decor, snow: snowM, shadow: sh, mats: [woodMat, leafMat, footMat, cardMat].concat(snowM ? [snowM.material] : []), season };
    SC.branch.rock = null;
    if (scene !== "tree") { // menu scenes: a seat scene replaces the branch (feet land on its flat top); branch + crown + string lights stay built but hidden
      const top0 = SC.branch.top(0), z0 = SC.branch.z(0), rk = scene === "fir" ? buildFir(G, season, top0, z0, low) : buildRock(G, season, top0, z0, low, scene, { windU });
      SC.branch.rock = { y: top0, z: z0 }; G.userData.mats.push(...rk.mats); G.userData.rock = rk.grp; if (rk.lights) G.userData.firLights = rk.lights;
      for (const n of [woodM, leaves, cards, snowM, decor]) if (n) n.visible = false;
    }
    G.visible = false; R.fg.add(G);
    return G;
  }
  /* feet follow the pose: legs hang vertically from the belly to the branch top, toes curl over the branch (front, back) */
  const _fpM = new T.Object3D(), _fpA = new T.Vector3(), _fpC = new T.Vector3(), _fpUp = new T.Vector3(0, 1, 0), _fpD = new T.Vector3(), _fpQ = new T.Quaternion();
  function footSeg(inst, i, ax, ay, az, bx, by, bz, rScale) { _fpA.set(ax, ay, az); _fpC.set(bx, by, bz); _fpD.subVectors(_fpC, _fpA); const len = _fpD.length() || 0.01; _fpD.divideScalar(len); _fpQ.setFromUnitVectors(_fpUp, _fpD);
    _fpM.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); _fpM.quaternion.copy(_fpQ); _fpM.scale.set(rScale, len, rScale); _fpM.updateMatrix(); inst.setMatrixAt(i, _fpM.matrix); }

  /* ---------- theme decor ---------- */
  function buildDecor(theme) {
    const D = SC.tree.userData.decor; while (D.children.length) { const c = D.children.pop(); c.traverse(n => { if (n.geometry) n.geometry.dispose(); }); }
    SC.decorFx = null;
    if (!theme) { const lv = SC.tree.userData.leaves, cc = new T.Color(); lv.userData.base.forEach((q, i) => lv.setColorAt(i, cc.set(q[4]))); lv.instanceColor.needsUpdate = true; syncCards(SC.tree); return; }
    const has = k => theme.decor.includes(k);
    if (has("pumpkin")) { const p = [];
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; p.push([sph(10, 8), trs(36 + Math.cos(a) * 2.2, -1.2, -3 + Math.sin(a) * 2.2, 0, a, 0, 3.2, 4.2, 2.4), i % 2 ? "#F07A1E" : "#FF8F2E"]); }
      p.push([cyl(5, 0.5, 0.7), trs(36, 3.8, -3, 0, 0, 0.3, 1, 2.4, 1), "#4C7A2A"]);
      p.push([new T.ConeGeometry(1, 1, 3), trs(37.8, 0.4, 1.4, Math.PI / 2, 0, 0, 0.9, 0.5, 0.9), "#3A1C08"], [new T.ConeGeometry(1, 1, 3), trs(35.2, 0.4, 1.6, Math.PI / 2, 0, 0, 0.9, 0.5, 0.9), "#3A1C08"], [new T.BoxGeometry(1, 1, 1), trs(36.4, -2.4, 1.8, 0, 0, 0, 3.4, 0.7, 0.4), "#3A1C08"]);
      const m = new T.Mesh(merge(p), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#552200") })); D.add(m);
      const glow = new T.Mesh(new T.PlaneGeometry(1, 1), basicAdd("#FFB04A", 0.35)); glow.position.set(36, -1, -6); glow.scale.set(22, 22, 1); glow.name = "pumpkin-glow"; D.add(glow); }
    if (has("lights")) { const n = 14, m = new T.InstancedMesh(sph(6, 5), new T.MeshBasicMaterial({ color: 0xffffff, fog: false }), n), o = new T.Object3D(), cols = ["#FF4B4B", "#FFD84A", "#4BD1FF", "#7CFF6B"];
      for (let i = 0; i < n; i++) { const x = -30 + i * 9, y = -9.4 + (x > 30 ? (x - 30) * 0.08 : 0) - 2.2 - Math.abs(Math.sin(i * 1.3)) * 1.2; o.position.set(x, y, 1.5); o.scale.setScalar(1.1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new T.Color(cols[i % 4])); }
      m.userData.cols = cols; m.name = "string-lights"; D.add(m); (SC.decorFx = SC.decorFx || {}).lights = m; }
    { const lv = SC.tree.userData.leaves, base = lv.userData.base, cc = new T.Color(); base.forEach((q, i) => { cc.set(q[4]); if (has("snowcap")) cc.lerp(new T.Color("#F4F8FF"), i % 3 ? 0.42 : 0.25); else if (theme.id === "halloween") cc.lerp(new T.Color(i % 2 ? "#E07A28" : "#B5452A"), 0.55); lv.setColorAt(i, cc); }); lv.instanceColor.needsUpdate = true; syncCards(SC.tree); }
    if (has("snowcap") && SC.season !== "winter") { const p = []; for (const [x, w] of [[-24, 5], [-6, 7], [14, 7], [38, 8], [64, 9], [84, 8]]) p.push([sph(8, 5), trs(x, (x > 30 ? -8 + (x - 30) * 0.08 : -9) + 2.3, -3, 0, 0, 0, w, 1.3, 2.6), "#FFFFFF"]);
      D.add(new T.Mesh(merge(p), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#557088") }))); }
    if (has("flowers") || has("hearts")) { const p = [], cols = has("hearts") ? ["#FF5C8A", "#FF8FB0", "#FFFFFF"] : ["#FFFFFF", "#FFD94A", "#B98CFF", "#FF7FA8"];
      for (let i = 0; i < 9; i++) { const x = -34 + i * 11, y = (x > 30 ? -8 + (x - 30) * 0.08 : -9) + 2.6; p.push([ico(0), trs(x, y, 1.0 - (i % 3), 0, 0, 0, 1.6), cols[i % cols.length]]); p.push([ico(0), trs(x, y, 1.6 - (i % 3), 0, 0, 0, 0.7), "#FFE07A"]); }
      D.add(new T.Mesh(merge(p), new T.MeshLambertMaterial({ vertexColors: true, emissive: new T.Color("#332222") }))); }
    if (has("bats") || has("fireworks") || has("hearts")) { const n = has("fireworks") ? 72 : 6, m = new T.InstancedMesh(has("bats") ? new T.ConeGeometry(1, 1, 3) : sph(6, 4), has("bats") ? new T.MeshBasicMaterial({ color: "#20142E", fog: false }) : sparkMat(), n);
      m.count = 0; m.frustumCulled = false; m.name = has("bats") ? "bats" : has("fireworks") ? "fireworks" : "hearts-float"; R.fg.add(m); (SC.decorFx = SC.decorFx || {}).sky = m; SC.decorFx.kind = m.name; SC.decorFx.bursts = []; SC.decorFx.dispose = () => { R.fg.remove(m); m.geometry.dispose(); m.material.dispose(); }; }
  }
  /* head decor (Santa hat / midsummer wreath) only when the player has no hat equipped – never covers the eyes */
  function headDecor(b, theme, B) {
    const want = theme && !B.hat && (theme.decor.includes("santahat") ? "santa" : theme.decor.includes("witchhat") ? "witch" : theme.decor.includes("wreath") ? "wreath" : null);
    if (b._themeHat && (b._themeHat.userData.k !== want || b._themeHat.parent == null)) { b._themeHat.parent && b._themeHat.parent.remove(b._themeHat); b._themeHat.geometry.dispose(); b._themeHat = null; }
    if (!want || b._themeHat || !b.sockets || !b.sockets.head) return;
    const k = b.metrics.headR / 7.4, p = [];
    if (want === "santa") { p.push([new T.ConeGeometry(1, 1, 12), trs(-1.2 * k, 4.6 * k, 0, 0, 0, 0.5, 5.2 * k, 9 * k, 5.2 * k), "#E8434B"], [cyl(14), trs(0, 0.6 * k, 0, 0, 0, 0, 6 * k, 1.8 * k, 6 * k), "#FFFFFF"], [sph(8, 6), trs(-4.4 * k, 8.2 * k, 0, 0, 0, 0, 1.6 * k), "#FFFFFF"]); }
    else if (want === "witch") { // säsongsevent: witch hat – brim + bent cone + orange band, tilted back so it never covers the eyes
      p.push([cyl(18), trs(0, 0.5 * k, 0, 0, 0, 0.12, 8.4 * k, 0.5 * k, 8.4 * k), "#2A1E3A"], [new T.ConeGeometry(1, 1, 12), trs(-0.6 * k, 5.2 * k, 0, 0, 0, 0.22, 4.6 * k, 8.6 * k, 4.6 * k), "#33244A"],
        [new T.ConeGeometry(1, 1, 8), trs(-3.4 * k, 10.2 * k, 0, 0, 0, 1.05, 1.5 * k, 3.6 * k, 1.5 * k), "#33244A"], [cyl(14), trs(-0.2 * k, 1.6 * k, 0, 0, 0, 0.18, 4.75 * k, 1.1 * k, 4.75 * k), "#FF8A2A"],
        [new T.BoxGeometry(1, 1, 1), trs(1.2 * k, 1.6 * k, 4.4 * k, 0, 0, 0.18, 1.6 * k, 1.4 * k, 0.5 * k), "#FFD84A"]); }
    else { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; p.push([ico(0), trs(Math.cos(a) * 5.4 * k, 0.6 * k, Math.sin(a) * 5.4 * k, 0, 0, 0, 1.5 * k), ["#FFFFFF", "#FFD94A", "#B98CFF", "#FF7FA8", "#6DBE45"][i % 5]]); } }
    const m = new T.Mesh(merge(p), new T.MeshLambertMaterial({ vertexColors: true })); m.userData.k = want; m.name = "theme-hat"; b.sockets.head.add(m); b._themeHat = m;
  }

  /* =====================================================================
     B. WEATHER (menu: fg particles behind the bird + bg tint; play: bg-scene particles)
     ===================================================================== */
  const WX = { cur: null, from: null, mix: 1, flash: 0, nextFlash: 0, override: Q.get("weather"), themeOverride: Q.get("theme"), slotEnd: 0, theme: undefined };
  SC.WX = WX;
  function themeNow() { if (WX.themeOverride != null) { if (WX.themeOverride === "none") return null; const L2 = window.DW_LIVING; return (L2 && L2.THEMES.find(t => t.id === WX.themeOverride)) || null; } if (window.DW_EVENTS && DW_EVENTS.menuTheme) return DW_EVENTS.menuTheme(new Date()); /* säsongsevent: living theme + active event, or null when "Säsongsteman" is off */ return window.DW_LIVING ? DW_LIVING.themeForDate(new Date()) : null; }
  function weatherNow(theme) { if (WX.override && window.DW_LIVING && DW_LIVING.WEATHERS.includes(WX.override)) return WX.override; return pickWeather(theme, SC.scene || "rock", SC.season || seasonNow(), new Date()); }
  // bg tint overlay (in front of the bg camera, depthTest off): darkens for rain/thunder, flashes for lightning, colours themes
  const tint = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x1A2340, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
  SC.tint = tint; tint.renderOrder = 999; tint.frustumCulled = false; tint.matrixAutoUpdate = false; tint.name = "showcase-tint"; R.bg.add(tint);
  function placeTint() { const c = R.bgCam, d = 30, h = 2 * d * Math.tan(c.fov * Math.PI / 360) * 1.1, w = h * c.aspect * 1.1; tint.matrix.copy(c.matrixWorld).multiply(M4().makeTranslation(0, 0, -d)).multiply(M4().makeScale(w, h, 1)); tint.matrixWorldNeedsUpdate = true; }
  // menu particle pool (fg). type → instanced mesh, created lazily
  const MP = { meshes: {}, pts: [] };
  function menuMesh(kind) { if (MP.meshes[kind]) return MP.meshes[kind]; const n = 180;
    const geo = kind === "rain" ? new T.BoxGeometry(1, 1, 1) : kind === "leaf" ? new T.PlaneGeometry(1, 0.55) : sph(6, 4);
    const mat = kind === "rain" ? new T.MeshBasicMaterial({ color: "#D6E8F8", transparent: true, opacity: 0.55, depthWrite: false, fog: false })
      : kind === "leaf" ? new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide }) : kind === "snow" ? new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false, fog: false }) : sparkMat();
    const m = new T.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.name = "menu-wx-" + kind; R.fg.add(m); MP.meshes[kind] = m; return m; }
  const WXP = { sun: { kind: "mote", n: 34 }, rain: { kind: "rain", n: 150 }, thunder: { kind: "rain", n: 180 }, snow: { kind: "snow", n: 130 }, wind: { kind: "leaf", n: 38 } };
  const TINT = { sun: [0x000000, 0], rain: [0x1E2A48, 0.22], thunder: [0x141A33, 0.36], snow: [0xE2EAF4, 0.24], wind: [0x3A4A5A, 0.08] };
  const _o = new T.Object3D(), _c = new T.Color(), _c2 = new T.Color();
  const LEAFC = { spring: ["#F6B7CE", "#FFD3E4", "#98DC6C", "#FFFFFF"], summer: ["#5DAE45", "#7BC95A", "#4E9A3C", "#A9E27E"], autumn: ["#E8892E", "#D9692B", "#F2B33D", "#7FB548"], winter: ["#FFFFFF", "#E6F0FF", "#CFE0F5", "#FFFFFF"] };
  /* storm layer (menu): cloud band for rain/thunder/snow/wind, a lightning bolt (never under reduced motion), a distant rumble only when sound is on */
  const STM = { cloud: null, bolt: null, boltT: -9, thunderAt: 0, drift: 0, bx: 0, by0: 0, by1: 0 };
  const CLOUD = { sun: ["#FFFFFF", 0], rain: ["#66748F", 0.82], thunder: ["#2B3250", 0.93], snow: ["#C8D0DC", 0.5], wind: ["#E6ECF5", 0.34] };
  function cloudMesh() { if (STM.cloud) return STM.cloud; const n = lowTier() ? 6 : 11, m = new T.InstancedMesh(sph(8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, fog: false }), n);
    m.name = "menu-clouds"; m.frustumCulled = false; m.visible = false; R.fg.add(m); return (STM.cloud = m); }
  SC.storm = STM; const BOLT_N = 11, _sc = new T.Color(), _sc2 = new T.Color();
  function boltMesh() { if (STM.bolt) return STM.bolt; const g = new T.BufferGeometry(), idx = [];
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(BOLT_N * 2 * 3), 3)); for (let i = 0; i < BOLT_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0xF2F4FF, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }));
    m.name = "menu-bolt"; m.frustumCulled = false; m.visible = false; m.renderOrder = 5; R.fg.add(m); return (STM.bolt = m); }
  function genBolt(x, y0, y1) { const m = boltMesh(), p = m.geometry.getAttribute("position"); let cx = x;
    for (let i = 0; i < BOLT_N; i++) { const f = i / (BOLT_N - 1), y = y0 + (y1 - y0) * f, w = 3.4 * (1 - f * 0.7) + 0.8; if (i) cx += (Math.random() - 0.5) * 26;
      p.setXYZ(i * 2, cx - w, -y, -64); p.setXYZ(i * 2 + 1, cx + w, -y, -64); } p.needsUpdate = true; }
  function updateStorm(S, view, t, dt, rm) {
    const cur = CLOUD[WX.cur] || CLOUD.sun, prev = WX.from ? CLOUD[WX.from] || CLOUD.sun : cur, m = cloudMesh();
    const op = prev[1] + (cur[1] - prev[1]) * WX.mix, vx0 = -view.offX, vw = S.W + 2 * view.offX, vy0 = view.camY, vh = view.viewH;
    if (op < 0.01) m.visible = false;
    else { _sc.set(prev[0]).lerp(_sc2.set(cur[0]), WX.mix); m.material.color.copy(_sc); m.material.opacity = op; m.visible = true;
      STM.drift += rm ? 0 : dt * (WX.cur === "wind" ? 26 : WX.cur === "thunder" ? 7 : 4); const n = m.count;
      for (let i = 0; i < n; i++) { const u = (((i / n) * 1.25 + STM.drift / (vw * 1.25)) % 1.25), x = vx0 + vw * (u - 0.12), y = vy0 + vh * (0.05 + 0.04 * (i % 4) + (i % 3) * 0.012);
        _o.position.set(x, -y, -72); _o.rotation.set(0, 0, 0); _o.scale.set(44 + ((i * 13) % 30), 13 + ((i * 7) % 9), 12); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); }
      m.instanceMatrix.needsUpdate = true; }
    // lightning bolt: two quick pulses (no flash, no bolt under reduced motion)
    const u = t - STM.boltT, b = STM.bolt;
    if (!rm && u >= 0 && u < 0.34) { const bm = boltMesh(), a = u < 0.1 ? 1 : u < 0.16 ? 0.2 : u < 0.24 ? 0.95 : 0.95 * (1 - (u - 0.24) / 0.1); bm.material.opacity = a * 0.9; bm.visible = true; }
    else if (b) b.visible = false;
    if (STM.thunderAt && t >= STM.thunderAt) { STM.thunderAt = 0; SC.stats.rumbles = (SC.stats.rumbles || 0) + (window.DW_MENU_SFX && DW_MENU_SFX.thunder && DW_MENU_SFX.thunder() ? 1 : 0); }
  }
  function triggerBolt(S, view, t) { const vx0 = -view.offX, vw = S.W + 2 * view.offX, vy0 = view.camY, vh = view.viewH, left = Math.random() < 0.5;
    STM.boltT = t; genBolt(vx0 + vw * (left ? 0.1 + Math.random() * 0.22 : 0.68 + Math.random() * 0.22), vy0 + vh * 0.09, vy0 + vh * (0.42 + Math.random() * 0.1)); STM.thunderAt = t + 0.6 + Math.random() * 1.4; }
  function hideStorm() { if (STM.cloud) STM.cloud.visible = false; if (STM.bolt) STM.bolt.visible = false; STM.thunderAt = 0; }
  function updateMenuWeather(S, o, view, dt, t) {
    const rm = !!o.rm, theme = themeNow();
    if (WX.theme === undefined || (WX.theme && WX.theme.id) !== (theme && theme.id)) { WX.theme = theme; buildDecor(theme); }
    if (t - (WX.sceneChk || -99) > 4) { WX.sceneChk = t; const sp = sceneSpec(theme); if (sp.scene !== SC.scene || sp.season !== SC.season) SC.setScene(sp.scene, sp.season); }
    const id = weatherNow(theme);
    if (id !== WX.cur) { WX.from = WX.cur; WX.cur = id; WX.mix = WX.from ? 0 : 1; SC.stats.weatherChanges = (SC.stats.weatherChanges || 0) + 1; }
    WX.mix = Math.min(1, WX.mix + dt / 2.5);
    const vx0 = -view.offX, vw = S.W + 2 * view.offX, vy0 = view.camY, vh = view.viewH;
    // tint (crossfade from → cur), theme sky colour mixed in lightly
    const a = TINT[WX.cur] || TINT.sun, b = WX.from ? TINT[WX.from] || TINT.sun : a;
    _c.set(b[0]).lerp(_c2.set(a[0]), WX.mix); let op = b[1] + (a[1] - b[1]) * WX.mix;
    if (theme && theme.id === "halloween") { _c.lerp(_c2.set(theme.sky), 0.85); op = Math.max(op, 0.3); }      // dusky purple evening
    else if (theme && theme.id === "newyear") { _c.lerp(_c2.set(theme.sky), 0.9); op = Math.max(op, 0.56); }   // night sky for the fireworks
    else if (theme && theme.id === "christmas") { _c.lerp(_c2.set("#E4ECF6"), 0.7); op = Math.max(op, 0.22); } // wintry, pale
    // lightning: gentle, rare, never under reduced motion
    if (WX.cur === "thunder" && !rm && WX.mix > 0.6) { if (t > WX.nextFlash) { WX.flash = 1; WX.flashT = t; WX.nextFlash = t + 6 + Math.random() * 5; SC.stats.flashes = (SC.stats.flashes || 0) + 1; triggerBolt(S, view, t); } }
    else WX.nextFlash = Math.max(WX.nextFlash, t + 3);
    let fl = 0; if (WX.flashT != null) { const u = t - WX.flashT; fl = u < 0.08 ? u / 0.08 : u < 0.6 ? 1 - (u - 0.08) / 0.52 : 0; fl *= 0.16; }
    if (fl > 0) { _c.lerp(_c2.set(0xF2F4FF), Math.min(1, fl / 0.16)); op = op + fl; }
    WX.flashLevel = fl; updateStorm(S, view, t, dt, rm);
    tint.material.color.copy(_c); tint.material.opacity = clamp(op, 0, 0.6); tint.visible = op > 0.004; placeTint();
    R.fgHemi.intensity = 1.5 * (1 - 0.32 * (WX.cur === "thunder" ? WX.mix : WX.cur === "rain" ? WX.mix * 0.6 : 0)) + fl * 2.2;
    // particles (none with reduced motion: weather is shown by tint + decor only)
    const want = rm ? null : WXP[WX.cur], oldK = WX.from && WXP[WX.from] && WXP[WX.from].kind;
    for (const k in MP.meshes) if (!want || k !== want.kind) { const m = MP.meshes[k]; if (k !== oldK || WX.mix >= 1) { m.count = 0; m.visible = false; } }
    if (!want) return;
    const m = menuMesh(want.kind), n = Math.round(want.n * (lowTier() ? 0.5 : 1) * (WX.cur === "thunder" ? 1 : 1)), P = MP.pts;
    if (P.kind !== want.kind) { P.length = 0; P.kind = want.kind; }
    const wind = WX.cur === "wind" ? 1 : WX.cur === "rain" ? 0.25 : WX.cur === "thunder" ? 0.45 : WX.cur === "snow" ? 0.15 : 0.05;
    while (P.length < n) P.push({ x: vx0 + Math.random() * vw, y: vy0 + Math.random() * vh, z: -20 - Math.random() * 60, s: Math.random(), ph: Math.random() * 6.28 });
    P.length = n; const shown = Math.round(n * WX.mix);
    for (let i = 0; i < n; i++) { const p = P[i];
      if (want.kind === "rain") { p.y += (900 + 300 * p.s) * dt; p.x -= (120 + 500 * wind) * dt; }
      else if (want.kind === "snow") { p.y += (40 + 50 * p.s) * dt; p.x += (Math.sin(t * 0.9 + p.ph) * 22 - 40 * wind) * dt; }
      else if (want.kind === "leaf") { p.x -= (260 + 260 * p.s) * dt; p.y += (Math.sin(t * 2 + p.ph) * 60 + 25) * dt; }
      else { p.x += Math.sin(t * 0.4 + p.ph) * 8 * dt - 6 * dt; p.y += Math.cos(t * 0.5 + p.ph) * 6 * dt; }
      if (p.y > vy0 + vh + 20) { p.y = vy0 - 20; p.x = vx0 + Math.random() * (vw + 200); }
      if (p.x < vx0 - 30) { p.x = vx0 + vw + 20; p.y = vy0 + Math.random() * vh; }
      if (p.x > vx0 + vw + 40) p.x = vx0 - 20;
      if (want.kind === "rain") { _o.position.set(p.x, -p.y, p.z); _o.rotation.set(0, 0, -(0.12 + 0.45 * wind)); _o.scale.set(1.1, 16 + 10 * p.s, 1); }
      else if (want.kind === "snow") { _o.position.set(p.x, -p.y, p.z); _o.rotation.set(0, 0, 0); _o.scale.setScalar(1.6 + 2.2 * p.s); }
      else if (want.kind === "leaf") { _o.position.set(p.x, -p.y, p.z); _o.rotation.set(t * 3 + p.ph, t * 2 + p.ph, t * 4 + p.ph); _o.scale.setScalar(6 + 4 * p.s); }
      else { _o.position.set(p.x, -p.y, p.z); _o.rotation.set(0, 0, 0); _o.scale.setScalar((1.2 + 1.6 * p.s) * (0.6 + 0.4 * Math.sin(t * 2 + p.ph))); }
      _o.updateMatrix(); m.setMatrixAt(i, _o.matrix);
      if (want.kind === "leaf") m.setColorAt(i, _c.set((LEAFC[SC.season] || LEAFC.autumn)[i % 4]));
      else if (want.kind === "mote") m.setColorAt(i, _c.set("#FFF3B0").multiplyScalar(0.7));
    }
    m.count = shown; m.visible = shown > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
  function hideMenuWeather() { hideStorm(); for (const k in MP.meshes) { MP.meshes[k].count = 0; MP.meshes[k].visible = false; } tint.visible = false; R.fgHemi.intensity = 1.5;
    if (SC.decorFx && SC.decorFx.sky) SC.decorFx.sky.visible = false; }
  function updateDecorFx(view, S, t, rm) {
    const FLm = SC.tree.userData.firLights; if (FLm) { const cols = FLm.userData.cols; for (let i = 0; i < FLm.count; i++) { const k = rm ? 1 : 0.55 + 0.45 * Math.max(0, Math.sin(t * 2.6 + i * 1.9)); FLm.setColorAt(i, _c.set(cols[i % 4]).multiplyScalar(k)); } FLm.instanceColor.needsUpdate = true; }
    const F = SC.decorFx; if (!F) return;
    if (F.lights) { const m = F.lights, cols = m.userData.cols; for (let i = 0; i < m.count; i++) { const k = rm ? 1 : 0.55 + 0.45 * Math.max(0, Math.sin(t * 2.6 + i * 1.9)); m.setColorAt(i, _c.set(cols[i % 4]).multiplyScalar(k)); } m.instanceColor.needsUpdate = true; }
    if (!F.sky) return; const m = F.sky; m.visible = !rm; if (rm) return;
    const vx0 = -view.offX, vw = S.W + 2 * view.offX, vy0 = view.camY, vh = view.viewH; let k = 0;
    if (F.kind === "bats") { for (let i = 0; i < 4; i++) { const u = ((t * 0.07 + i * 0.27) % 1), x = vx0 + vw * (1.1 - u * 1.3), y = vy0 + vh * (0.12 + 0.08 * i) + Math.sin(t * 2 + i) * 10, f = Math.sin(t * 16 + i * 2);
        for (const sd of [1, -1]) { _o.position.set(x + sd * 6, -y, -60); _o.rotation.set(0, 0, sd * (1.2 + 0.6 * f)); _o.scale.set(4, 9, 1); _o.updateMatrix(); m.setMatrixAt(k++, _o.matrix); } } }
    else if (F.kind === "fireworks") { if (!F.bursts.length || t - F.bursts[F.bursts.length - 1].t0 > 1.4 + Math.random() * 1.2) { F.bursts.push({ t0: t, x: vx0 + vw * (0.15 + Math.random() * 0.7), y: vy0 + vh * (0.08 + Math.random() * 0.16), c: ["#FFD86B", "#FF6B9A", "#7CE8FF", "#B8FF7A"][Math.floor(Math.random() * 4)] }); if (F.bursts.length > 3) F.bursts.shift(); }
      for (const bu of F.bursts) { const u = t - bu.t0; if (u > 1.6) continue; const r = 95 * sstep(u / 0.9), a = 1 - u / 1.6;
        for (let i = 0; i < 24 && k < m.instanceMatrix.count; i++) { const ang = i / 24 * Math.PI * 2; _o.position.set(bu.x + Math.cos(ang) * r, -(bu.y + Math.sin(ang) * r + u * u * 22), -60); _o.rotation.set(0, 0, 0); _o.scale.setScalar(5.5 * a + 1.2); _o.updateMatrix(); m.setMatrixAt(k, _o.matrix); m.setColorAt(k, _c.set(bu.c).lerp(_c2.set("#FFFFFF"), 0.25 * a)); k++; }
        if (u < 0.35 && k < m.instanceMatrix.count) { _o.position.set(bu.x, -bu.y, -60); _o.scale.setScalar(14 * (1 - u / 0.35) + 2); _o.updateMatrix(); m.setMatrixAt(k, _o.matrix); m.setColorAt(k, _c.set("#FFF6D8")); k++; } } }
    else { for (let i = 0; i < 6; i++) { const u = ((t * 0.05 + i / 6) % 1), x = vx0 + vw * (0.1 + 0.8 * ((i * 0.37) % 1)) + Math.sin(t + i) * 12, y = vy0 + vh * (0.55 - u * 0.5);
        _o.position.set(x, -y, -60); _o.rotation.set(0, 0, 0); _o.scale.setScalar(4 + 2 * Math.sin(i)); _o.updateMatrix(); m.setMatrixAt(k, _o.matrix); m.setColorAt(k, _c.set(["#FF5C8A", "#FF8FB0", "#FFC2D4"][i % 3]).multiplyScalar(0.8 * Math.sin(Math.PI * u))); k++; } }
    m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /* ---------- world seasons (bg scene, camera-relative, gap-aware) ---------- */
  const WW = { mesh: {}, pts: [], key: null, spec: null };
  function wwMesh(kind) { if (WW.mesh[kind]) return WW.mesh[kind]; const n = 240;
    const geo = kind === "rain" ? new T.BoxGeometry(1, 1, 1) : kind === "leaves" || kind === "petals" ? new T.PlaneGeometry(1, 0.6) : sph(6, 4);
    const mat = kind === "rain" ? new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, fog: false })
      : kind === "leaves" || kind === "petals" ? new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, fog: false })
      : kind === "snow" ? new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, fog: false }) : sparkMat();
    const m = new T.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = "world-wx-" + kind; R.bg.add(m); WW.mesh[kind] = m; return m; }
  function updateWorldWeather(S, o, dt, t) {
    const GG = ST.GG, rm = !!o.rm;
    const evc = window.DW_EVENTS && DW_EVENTS.courseNow ? DW_EVENTS.courseNow() : null; // säsongsevent: the course's own particles
    const day = Math.floor(Date.now() / 864e5), key = (S.worldKey || R.worldKey) + ":" + (S.level || 0) + ":" + day + (evc ? ":" + evc.id : "");
    if (WW.key !== key) { WW.key = key; WW.spec = evc && evc.wx ? evc.wx : window.DW_LIVING ? DW_LIVING.worldWeather(S.worldKey || R.worldKey, ((S.level || 0) * 7919 + day) >>> 0, new Date()) : null; WW.pts.length = 0; SC.stats.worldWeather = WW.spec && WW.spec.id; }
    const hideSeason = !evc && window.R3D_ENV && R3D_ENV.weatherHidesSeason && R3D_ENV.weatherHidesSeason(); // env-väder döljer inte eventets egna partiklar
    const sp = hideSeason ? null : WW.spec;
    for (const k in WW.mesh) if (!sp || k !== sp.kind || rm) { WW.mesh[k].count = 0; WW.mesh[k].visible = false; }
    if (!sp || rm) return;
    const m = wwMesh(sp.kind), n = Math.round(sp.n * (lowTier() ? 0.5 : 1)), P = WW.pts, cam = R.bgCam, tn = Math.tan(cam.fov * Math.PI / 360), asp = cam.aspect;
    while (P.length < n) P.push({ u: Math.random() * 2.2 - 1.1, v: Math.random() * 2.2 - 1.1, d: 240 + Math.random() * 700, s: Math.random(), ph: Math.random() * 6.28 });
    P.length = n; m.matrix.copy(cam.matrixWorld); m.matrixWorldNeedsUpdate = true;
    const scroll = (S.state === "playing" ? 1 : 0.3), col = new T.Color(sp.col); let hidden = 0;
    for (let i = 0; i < n; i++) { const p = P[i], hh = p.d * tn, hw = hh * asp, px = 1 / hh; // 1 game px at this depth ≈ hh/(viewH/2)
      if (sp.kind === "rain") { p.v -= (1.6 + 0.6 * p.s) * dt; p.u -= (0.25 + 0.4 * scroll) * dt; }
      else if (sp.kind === "snow") { p.v -= (0.12 + 0.12 * p.s) * dt; p.u += (Math.sin(t * 0.8 + p.ph) * 0.05 - 0.12 * scroll) * dt; }
      else if (sp.kind === "leaves" || sp.kind === "petals") { p.v -= (0.12 + 0.08 * p.s) * dt; p.u -= (0.18 + 0.25 * scroll) * dt + Math.sin(t * 1.5 + p.ph) * 0.002; }
      else { p.u += (Math.sin(t * 0.3 + p.ph) * 0.02 - 0.05 * scroll) * dt; p.v += Math.cos(t * 0.4 + p.ph) * 0.015 * dt; }
      if (p.v < -1.15) { p.v = 1.12; p.u = Math.random() * 2.3 - 1.1; } if (p.v > 1.15) p.v = -1.12; if (p.u < -1.2) { p.u = 1.18; p.v = Math.random() * 2.2 - 1.1; } if (p.u > 1.2) p.u = -1.18;
      // gap guard: a particle inside a current gap rectangle (screen NDC) is not drawn – the gap always reads clean
      let inGap = false; const R2 = GG && GG.rects; if (R2) for (const r of R2) if (p.u > r[0] - 0.03 && p.u < r[1] + 0.03 && p.v > r[2] - 0.03 && p.v < r[3] + 0.03) { inGap = true; break; }
      const sc = inGap ? 0.0001 : 1; if (inGap) hidden++;
      const unit = hh / ((R.view.viewH || 800) / 2); // world units per game px at this depth
      _o.position.set(p.u * hw, p.v * hh, -p.d);
      if (sp.kind === "rain") { _o.rotation.set(0, 0, -0.18); _o.scale.set(0.9 * unit * sc, (14 + 8 * p.s) * unit * sc, 0.9 * unit * sc); }
      else if (sp.kind === "leaves" || sp.kind === "petals") { _o.rotation.set(t * 2 + p.ph, t * 1.3 + p.ph, t * 2.7 + p.ph); _o.scale.setScalar((sp.kind === "petals" ? 4.2 : 5.5) * (0.7 + 0.5 * p.s) * unit * sc); }
      else if (sp.kind === "snow") { _o.rotation.set(0, 0, 0); _o.scale.setScalar((1.3 + 1.6 * p.s) * unit * sc); }
      else { const tw = 0.5 + 0.5 * Math.sin(t * (sp.kind === "fireflies" ? 2.2 : 5) + p.ph * 3); _o.rotation.set(0, 0, 0); _o.scale.setScalar((sp.kind === "glints" ? 1.2 : 1.6) * (0.5 + tw) * unit * sc); }
      _o.updateMatrix(); m.setMatrixAt(i, _o.matrix);
      if (sp.kind === "leaves") m.setColorAt(i, _c.set(["#E8892E", "#D9692B", "#F2B33D", "#B5452A"][i % 4]));
      else if (sp.kind === "petals") m.setColorAt(i, _c.copy(col).lerp(_c2.set("#FFFFFF"), (i % 3) * 0.2));
      else if (sp.kind !== "rain" && sp.kind !== "snow") m.setColorAt(i, _c.copy(col).multiplyScalar(sp.kind === "pollen" ? 0.45 : 0.75));
    }
    if (sp.kind === "rain") m.material.color.set(sp.col); else if (sp.kind === "snow") m.material.color.set(sp.col);
    m.count = n; m.visible = true; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; SC.stats.wwHiddenInGap = hidden;
  }

  /* =====================================================================
     C. SKIN FX (halo + glints) and EFFECT FX (flap bursts) – fg, behind the bird / gates
     ===================================================================== */
  const FX = { halo: new T.Mesh(new T.PlaneGeometry(1, 1), basicAdd("#FFD45E", 0.4)), glint: new T.InstancedMesh(starGeo, sparkMat(), 16), parts: [], pm: new T.InstancedMesh(sph(6, 4), sparkMat(), 64), lastSince: null };
  FX.halo.name = "skin-halo"; FX.halo.visible = false; FX.halo.renderOrder = -2; R.fg.add(FX.halo);
  FX.glint.name = "skin-glints"; FX.glint.count = 0; FX.glint.frustumCulled = false; R.fg.add(FX.glint);
  FX.pm.name = "effect-motes"; FX.pm.count = 0; FX.pm.frustumCulled = false; R.fg.add(FX.pm);
  /* metallic sheen: an additive copy of the body mesh (same geometry, child of it) – gold glows warm, diamond shimmers */
  function sheenOn(b, skin) {
    const host = b && b.parts && b.parts.body && (b.parts.body.m || b.parts.body); if (!host || !host.geometry) return null;
    let sh = host.children.find(c => c.name === "skin-sheen");
    if (!SKIN[skin]) { if (sh) { host.remove(sh); sh.material.dispose(); } return null; }
    if (!sh) { sh = new T.Mesh(host.geometry, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false })); sh.name = "skin-sheen"; sh.renderOrder = 2; host.add(sh); }
    if (sh.geometry !== host.geometry) sh.geometry = host.geometry;
    sh.material.color.set(SKIN[skin].sheen); return sh;
  }
  SC.sheenOn = sheenOn;
  function updateSkinFx(B, b, x, y, s, t, inPlay, rm) {
    const sk = SKIN[B.skin], sh = sheenOn(b, B.skin);
    if (sh) sh.material.opacity = B.skin === "diamond" ? 0.16 + (rm ? 0.06 : 0.1 * (0.5 + 0.5 * Math.sin(t * 2.3))) : 0.2 + (rm ? 0 : 0.05 * Math.sin(t * 1.7));
    if (!sk) { FX.halo.visible = false; FX.glint.count = 0; return; }
    const pulse = rm ? 1 : 0.85 + 0.15 * Math.sin(t * 3.1), hs = inPlay ? 62 * s : 46 * s;
    FX.halo.visible = true; FX.halo.material.color.set(sk.halo); FX.halo.material.opacity = (inPlay ? 0.28 : 0.55) * pulse;
    FX.halo.position.set(x + KX * 22, y - K * 22, -22); FX.halo.scale.set(hs * 1.3, hs, 1);
    const n = B.skin === "diamond" ? 14 : 10, R0 = inPlay ? 26 * s : 15 * s;
    for (let i = 0; i < n; i++) { const a = (rm ? 0 : t * (0.9 + 0.15 * (i % 3))) + i / n * Math.PI * 2, tw = rm ? 0.8 : Math.max(0, Math.sin(t * 4 + i * 2.1)), back = Math.sin(a) < 0;
      _o.position.set(x + Math.cos(a) * R0 * 1.25, y + Math.sin(a) * R0 * 0.55 + 4 * s / 2.65, back ? -18 : -4); _o.rotation.set(Math.PI / 2, t * 3 + i, 0);
      const z = (inPlay ? 2.4 : 2.2 * s) * (0.35 + tw); _o.scale.set(z, z, z); _o.updateMatrix(); FX.glint.setMatrixAt(i, _o.matrix); FX.glint.setColorAt(i, _c.set(sk.glint[i % sk.glint.length]).multiplyScalar(0.5 + 0.5 * tw)); }
    FX.glint.count = n; FX.glint.instanceMatrix.needsUpdate = true; if (FX.glint.instanceColor) FX.glint.instanceColor.needsUpdate = true;
  }
  function seedSpeciesFx(B, x, y, s, dt, t, inPlay, rm, menu) {
    const id = B && B.palId, fx = (id && window.SPECIES && SPECIES.fxOf) ? SPECIES.fxOf(id) : null;
    if (!fx) { FX.rebirth = false; return; }
    const cols = fx === "fire" ? ["224,80,32", "255,184,48"] : fx === "ice" ? ["184,232,255", "124,255,178"] : fx === "storm" ? ["122,108,255", "232,208,122"] : ["232,208,122", "141,242,220"];
    const P = FX.parts;
    if (!rm && (inPlay || menu) && Math.random() < dt * (inPlay ? 16 : 8) && P.length < 64) {
      P.push({ x: x - (inPlay ? 10 : 4) * s, y: y + (Math.random() - 0.4) * 8 * s, vx: -30 - Math.random() * 40, vy: (Math.random() - 0.45) * 50, life: 0.45 + Math.random() * 0.3, t: 0, c: cols[(Math.random() * cols.length) | 0], r: (inPlay ? 2 : 3) + Math.random() * 2 });
    }
    if (fx === "fire" && inPlay && B.since != null && B.since < 0.2 && !FX.rebirth) {
      burst(x, y, cols[0], 16, 20, 3.4); burst(x, y, cols[1], 10, 26, 2.8); FX.rebirth = true;
    }
    if (!inPlay) FX.rebirth = false;
  }
  function burst(x, y, col, n, spd, r) { const P = FX.parts; for (let i = 0; i < n && P.length < 64; i++) { const a = Math.random() * Math.PI * 2, sp = spd * (1.2 + Math.random() * 1.6); P.push({ x: x + Math.cos(a) * spd * 0.6, y: y + Math.sin(a) * spd * 0.35, vx: Math.cos(a) * sp * 2.2, vy: Math.sin(a) * sp * 1.2 + 30, life: 0.5 + Math.random() * 0.3, t: 0, c: col, r }); } }
  function updateEffectFx(B, x, y, s, dt, t, inPlay, rm, menu) {
    const E = B.effect, P = FX.parts;
    // crash with an effect cosmetic: a big burst ring in its colours (the 2D feathers/puff keep their own colours too)
    if (E && !rm && B.dead && !FX.wasDead) { burst(x, y, E.puff, 14, 18, 3.6); burst(x, y, E.feather, 10, 24, 2.8); }
    FX.wasDead = !!B.dead;
    // a tap restarts B.since: emit a burst (presentation only; no RNG from the game)
    const tap = inPlay && B.since != null && (FX.lastSince == null || B.since < FX.lastSince - 1e-4); FX.lastSince = inPlay ? B.since : null;
    if (E && !rm && tap) { const nb = E.rarity === "mythic" || E.rarity === "legendary" ? 12 : 8;
      for (let i = 0; i < nb && P.length < 64; i++) { const a = Math.PI * (0.55 + Math.random() * 0.9), sp = 60 + Math.random() * 90; P.push({ x: x - 8, y: y - 2, vx: Math.cos(a) * sp - 40, vy: Math.sin(a) * sp * 0.8, life: 0.55 + Math.random() * 0.35, t: 0, c: i % 3 === 2 ? E.feather : E.puff, r: 2.4 + Math.random() * 2.2 }); } }
    // legendary/mythic aura: a slow ring of motes even in the menu (behind the bird)
    if (E && !rm && (E.rarity === "mythic" || E.rarity === "legendary") && Math.random() < dt * (menu ? 10 : 6) && P.length < 64) { const a = Math.random() * Math.PI * 2, rr = (menu ? 70 : 24) * (menu ? 1 : 1); P.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.6, vx: -20, vy: -16, life: 0.9, t: 0, c: Math.random() < 0.5 ? E.feather : E.puff, r: menu ? 3 : 1.5 }); }
    let k = 0;
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.t += dt; if (p.t >= p.life) { P.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy = p.vy * 0.94 - 30 * dt; const u = p.t / p.life;
      _o.position.set(p.x, p.y, -20); _o.rotation.set(0, 0, 0); _o.scale.setScalar(p.r * (1 - u * 0.6)); _o.updateMatrix(); FX.pm.setMatrixAt(k, _o.matrix);
      FX.pm.setColorAt(k, _c.set("rgb(" + p.c + ")").lerp(_c2.set("#FFFFFF"), 0.25 * (1 - u))); k++; }
    FX.pm.count = k; FX.pm.visible = k > 0; FX.pm.instanceMatrix.needsUpdate = true; if (FX.pm.instanceColor) FX.pm.instanceColor.needsUpdate = true;
  }

  /* =====================================================================
     D. BIRD WRAP: skin palette, perch pose + idle life, takeoff, fx
     ===================================================================== */
  /* =====================================================================
     MENU SCENES — which perch scene the menu shows (season + daily seed, event override, debug ?menuscene=)
     ===================================================================== */
  const SCENES = ["tree", "peak", "meadow", "rock", "fir"];
  const SCENE_W = { spring: { tree: 3, meadow: 3, rock: 1, peak: 1 }, summer: { tree: 3, meadow: 3, peak: 2, rock: 1 }, autumn: { tree: 3, rock: 2, meadow: 1, peak: 1 }, winter: { tree: 2, fir: 2, peak: 2, rock: 1, meadow: 1 } };
  /* event / theme → scene (hook for future events: window.DW_MENU_SCENES.registerEvent(id, { scene, season })) */
  const EVENT_SCENES = { jul: { scene: "fir", season: "winter" }, christmas: { scene: "fir", season: "winter" }, halloween: { scene: "tree", season: "autumn" }, newyear: { scene: "peak", season: "winter" },
    midsummer: { scene: "meadow", season: "summer" }, sommar: { scene: "meadow", season: "summer" }, valentine: { scene: "meadow", season: "spring" } };
  const SCENE_WX = { // weather weight multipliers per scene (storms stay rare everywhere: thunder is also scaled by 0.45)
    tree: { rain: 1.2, wind: 1.1 }, peak: { wind: 2, thunder: 1.2, rain: 0.6, snow: 1.3 }, meadow: { wind: 1.2, rain: 1.1 }, rock: {}, fir: { snow: 1.3, wind: 0.7, thunder: 0 } };
  const dayKey = d => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  const hashS = s => { try { return DW_LIVING.hash(s); } catch (e) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; } };
  /* deterministic per local day, identical for everyone; never the same scene two days in a row: a fixed chain from 2024-01-01 where each day is a weighted pick that excludes the day before */
  const _chain = {};
  function dailyScene(date, season) {
    const d = date || new Date(), w = SCENE_W[season] || SCENE_W.summer, ids = SCENES.filter(k => w[k] > 0), key = ids.join(",");
    const n = Math.max(0, Math.min(40000, Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() - new Date(2024, 0, 1, 12).getTime()) / 864e5))), ch = _chain[key] || (_chain[key] = []);
    for (let i = ch.length; i <= n; i++) { const prev = i ? ch[i - 1] : null, dd = new Date(2024, 0, 1 + i, 12); let tot = 0; for (const k of ids) if (k !== prev) tot += w[k];
      let r = hashS("scene:" + dayKey(dd)) % tot, got = ids[0]; for (const k of ids) { if (k === prev) continue; r -= w[k]; if (r < 0) { got = k; break; } } ch.push(got); }
    return ch[n];
  }
  SC.sceneOverride = (() => { const v = Q.get("menuscene"); return v ? String(v).toLowerCase() : null; })();
  function sceneSpec(theme, date) {
    const d = date || new Date(), ov = SC.sceneOverride, qs = Q.get("season"); let season = seasonNow();
    if (typeof window !== "undefined" && window.DW_MENU_PERCH === "branch") return { scene: "tree", season };
    if (ov && SCENES.includes(ov)) return { scene: ov, season };
    const ev = theme && (EVENT_SCENES[theme.event] || EVENT_SCENES[theme.id]);
    if (ev) return { scene: ev.scene, season: qs && SEASONS.includes(qs) ? season : ev.season };
    return { scene: dailyScene(d, season), season };
  }
  function themeOverrideFromScene() { const v = SC.sceneOverride; if (!v || SCENES.includes(v)) return null; return EVENT_SCENES[v] ? (v === "jul" ? "christmas" : v === "sommar" ? "midsummer" : v) : null; }
  { const to = themeOverrideFromScene(); if (to && WX.themeOverride == null) WX.themeOverride = to; }
  SC.scene = null;
  function weatherWeights(theme, scene, season) {
    const base = (window.DW_LIVING && DW_LIVING.SEASON_WEIGHTS && DW_LIVING.SEASON_WEIGHTS[season]) || { sun: 50, rain: 18, thunder: 14, snow: 0, wind: 18 }, w = Object.assign({}, base), m = SCENE_WX[scene] || {};
    w.thunder = (w.thunder || 0) * 0.45; for (const k in m) w[k] = (w[k] || 0) * m[k];
    if (theme && theme.weather) w[theme.weather] = (w[theme.weather] || 0) + 40;
    if (theme && theme.id === "midsummer") w.snow = 0;
    return w;
  }
  /* weather for a scene at a time (deterministic per 75 s slot) */
  function pickWeather(theme, scene, season, date) {
    const L2 = window.DW_LIVING; if (!L2) return "sun"; const w = weatherWeights(theme, scene, season), slot = Math.floor((date || new Date()).getTime() / L2.WEATHER_SLOT_MS);
    let tot = 0; for (const k of L2.WEATHERS) tot += w[k] || 0; if (tot <= 0) return "sun"; let r = hashS("wx:" + scene + ":" + slot) % tot;
    for (const k of L2.WEATHERS) { r -= w[k] || 0; if (r < 0) return k; } return "sun";
  }
  window.DW_MENU_SCENES = Object.freeze({ ids: SCENES.slice(), eventScenes: EVENT_SCENES, dailyScene, sceneSpec, pickWeather, weatherWeights,
    registerEvent(id, spec) { if (id && spec && SCENES.includes(spec.scene)) EVENT_SCENES[id] = { scene: spec.scene, season: SEASONS.includes(spec.season) ? spec.season : "winter" }; },
    current: () => SC.scene, set: id => SC.setScene && SC.setScene(id) });

  SC.tree = buildTree(undefined, sceneSpec(themeNow()).scene);
  const IDLE = { act: null, t0: 0, dur: 0, next: 0, last: null };
  const PERCH = { was: false, x: 0, y: 0, s: 2.65, to: null };
  /* rest pose (Martin): sits upright on the branch, feet gripping, body balanced, FACING THE CAMERA (yaw −π/2 = beak towards the viewer).
     Idle acts are small offsets around it and always return to it. */
  /* Folded-wing perch pose (render-only, perch only): a sitting swift keeps the wings folded along the back, tips crossing behind the tail.
     Done by swapping the feather rig's articulation table (fw.P) while perched – flight/takeoff/play restore the original table object, so
     the flight model is untouched. SC.foldP is tunable at run time (debug). */
  SC.foldP = { baseYaw: -78, sweepF: -10, elbowF: 8, wristF: -30, elbowUp: 0, handDown: 0, elev: 6 };
  function foldWings(b, on) { const fw = b.fw; if (!fw) return;
    if (!fw.P0) fw.P0 = fw.P;
    if (on) { const P = fw.P1 && fw.P1.src === SC.foldP ? fw.P1 : (fw.P1 = Object.assign({}, fw.P0, SC.foldP)); Object.assign(P, SC.foldP); P.src = SC.foldP; fw.P = P; } else if (fw.P !== fw.P0) fw.P = fw.P0; }
  const REST = { yaw: -Math.PI / 2 + 0.06, roll: 0, pitch: 0.62, leg: 3.4, belly: [-2.2, -7.6], fz: 3.6 };
  const _rq = new T.Quaternion(), _re = new T.Euler(), _rv = new T.Vector3();
  const ACTS = { glance: 1.5, preen: 1.7, shake: 0.75, hop: 0.6, tail: 0.5, blink2: 0.4 };
  /* seat the bird: legs hang vertically from the belly, feet land on the branch top, rig z sits on the branch axis (no float, no sink) */
  function placePerch(b, tree, hop, rm) {
    _re.set(b.rig.rotation.x, b.rig.rotation.y, b.rig.rotation.z, "XYZ"); _rq.setFromEuler(_re);
    // species pass: per-species seat (visual scale k, belly height from the plan, leg length, one leg tucked) – Tornis keeps REST exactly
    const PP = (b.vis && b.p && b.p.perch) || null, k = b.vis ? b.vis.s / b.vis.play : 1;
    const br = SC.branch, px = 0, top = br.top(px), zc = br.z(px), bx = (PP ? -1.2 : REST.belly[0]) * k, by = (PP ? -0.86 * b.p.H : REST.belly[1]) * k;
    const leg = PP && PP.leg != null ? PP.leg : REST.leg;
    _rv.set(bx, by, 0).applyQuaternion(_rq); // belly attach point (rig local) in rig-rotated space
    const tx = px, ty = top + leg + hop, tz = zc + 0.5;
    b.rig.position.set(tx - _rv.x, ty - _rv.y, tz - _rv.z);
    const F = tree.userData.feet; if (!F) return;
    const legW = PP && leg > 8 ? 0.62 : 1;
    for (let i = 0; i < 2; i++) { const fz = (i ? -1 : 1) * REST.fz * Math.min(1.3, k); _rv.set(bx, by, fz).applyQuaternion(_rq); const ax = b.rig.position.x + _rv.x, ay = b.rig.position.y + _rv.y, az = b.rig.position.z + _rv.z;
      const cy = br.top(ax) + 0.1, cz = br.z(ax) + 0.2;
      if (PP && PP.oneLeg && i === 1) { // flamingo: second leg folded up under the body (knee forward), no toes on the branch
        footSeg(F, i, ax, ay, az, ax + 3.2, ay - 4.2, az, legW); for (let q = 0; q < 3; q++) footSeg(F, 2 + i * 3 + q, ax + 3.2, ay - 4.2, az, ax + 0.6, ay - 6.4 + q * 0.3, az, 0.6);
        continue; }
      footSeg(F, i, ax, ay, az, ax, cy + 0.5, cz, legW);                                  // leg
      footSeg(F, 2 + i * 3, ax, cy + 0.35, cz, ax + 0.05, cy - 1.9, cz + 2.9, 1.15);    // front toe over the branch face
      footSeg(F, 3 + i * 3, ax, cy + 0.35, cz, ax - 0.9, cy - 1.5, cz + 2.5, 1.0);     // front toe (outer)
      footSeg(F, 4 + i * 3, ax, cy + 0.35, cz, ax + 0.1, cy - 1.0, cz - 2.2, 0.95); }  // hind toe
    F.instanceMatrix.needsUpdate = true; F.visible = true;
    const sh = tree.userData.shadow; if (sh) { const nar = SC.scene === "meadow" ? 9 : SC.scene === "fir" ? 12 : 22; sh.position.set(px, top - 0.9, br.z(px) + 3.4); sh.scale.set(nar, nar === 22 ? 5.2 : 3.2, 1); sh.visible = true; }
  }
  function pickAct(t, weather) { const bias = weather === "rain" || weather === "snow" ? ["shake", "shake", "glance", "preen", "blink2", "tail"] : weather === "thunder" ? ["glance", "shake", "blink2", "glance"] : weather === "wind" ? ["glance", "tail", "preen", "blink2", "shake"] : ["glance", "preen", "shake", "hop", "tail", "blink2", "glance"];
    let a = bias[Math.floor(Math.random() * bias.length)]; if (a === IDLE.last && Math.random() < 0.6) a = bias[(bias.indexOf(a) + 1) % bias.length]; IDLE.last = a; return a; }
  let lastT = null;
  const prevBird = H.updateBird;
  H.updateBird = function (S, o) {
    const B = o.bird, t = T0(), dt = lastT == null ? 0 : clamp(t - lastT, 0, 0.05); lastT = t;
    if (B.skin && B.skin !== "base") B.pal = skinPal(B.pal, B.skin); // also feeds the crash feathers (R.fxBird = o.bird)
    const rm = !!o.rm, menu = !!B.menu && !!B.perch;
    // takeoff: the menu just closed → fly from the branch to the sim position (visual offset decays to 0 in 0.8 s)
    if (PERCH.was && !B.menu) PERCH.to = rm ? null : { t0: t, x: PERCH.x, y: PERCH.y, s: PERCH.s };
    const entering = menu && !PERCH.was; // menu hero just appeared → let the splash quote re-place itself around him
    PERCH.was = menu;
    const to = PERCH.to && t - PERCH.to.t0 < 0.85 ? PERCH.to : (PERCH.to = null);
    const Bx = to ? Object.assign({}, B, { menu: true }) : B; // hover flapping during takeoff
    prevBird.call(this, S, Object.assign({}, o, { bird: Bx }));
    const b = R.sbird; if (!b) return;
    const tree = SC.tree, TD = tree.userData;
    headDecor(b, menu || to ? WX.theme : null, B);
    if (menu) {
      PERCH.x = B.x; PERCH.y = B.y; PERCH.s = B.scale;
      tree.visible = true; tree.position.set(B.x, -B.y, 0); tree.scale.setScalar(B.scale); setTreeFade(1);
      if (entering) setTimeout(() => { try { window.MenuSplash && MenuSplash.place(); } catch (e) {} }, 80);
      TD.leaves.visible = !SC.branch.rock; // menu v2: no crown when the rock is the seat
      // idle life (reduced motion: static perch, normal blinking off as in the studio)
      const PPm = b.vis && b.p && b.p.perch; // species: 3/4 turn so beak and profile read, species posture (owl upright, flamingo/crane tall)
      let yaw = REST.yaw + (PPm ? (PPm.yaw != null ? PPm.yaw : 0.62) : 0) + (SC.debugYaw || 0), roll = REST.roll, pitch = PPm && PPm.pitch != null ? PPm.pitch : REST.pitch, hop = 0, wingW = 0, wingAmp = 0.5, tailK = 0, eyeK = null, lean = 0, fluff = 1;
      const wx = WX.cur;
      if (!rm) {
        if (!IDLE.act && t > IDLE.next) { IDLE.act = pickAct(t, wx); IDLE.t0 = t; IDLE.dur = ACTS[IDLE.act]; SC.stats.lastIdle = IDLE.act; SC.stats.idleCount = (SC.stats.idleCount || 0) + 1;
          if (IDLE.act === "shake" && (wx === "rain" || wx === "thunder" || wx === "snow")) burst(B.x, -B.y + 4 * B.scale, wx === "snow" ? "255,255,255" : "190,222,255", 16, 26 * B.scale / 2.65, 2.2 * B.scale / 2.65 + 1.2); } // shakes the drops / snow off
        if (WX.flashLevel > 0.1 && IDLE.act !== "flinch") { IDLE.act = "flinch"; IDLE.t0 = t; IDLE.dur = 0.5; }
        const u = IDLE.act ? (t - IDLE.t0) / IDLE.dur : 0, bump = Math.sin(Math.PI * clamp(u, 0, 1));
        switch (IDLE.act) {
          case "glance": yaw += 0.34 * bump * (IDLE.t0 % 2 > 1 ? 1 : -1); roll += 0.05 * bump; break;
          case "preen": pitch -= 0.2 * bump; roll += 0.16 * bump; yaw -= 0.16 * bump + 0.03 * Math.sin(t * 22) * bump; break;
          case "shake": wingW = 0.75 * bump; roll += Math.sin(t * 46) * 0.13 * bump; fluff = 1 + 0.05 * bump; break;
          case "hop": hop = 2.2 * bump; pitch += 0.08 * bump; break;
          case "tail": tailK = Math.sin(u * Math.PI * 4) * 0.35 * bump; break;
          case "blink2": eyeK = (u < 0.2 || (u > 0.45 && u < 0.65)) ? 0.12 : 1; break;
          case "flinch": hop = -1.0 * bump; eyeK = 1.25; yaw += 0.18 * bump; break;
        }
        if (IDLE.act && u >= 1) { IDLE.act = null; IDLE.next = t + (wx === "rain" || wx === "snow" ? 2.2 : 2.6) + Math.random() * 2.8; }
        yaw += Math.sin(t * 0.7) * 0.025; pitch += Math.sin(t * 1.9) * 0.012; // breathing
        if (wx === "wind") { lean = -0.1 - 0.05 * Math.sin(t * 1.3); roll += 0.05 * Math.sin(t * 2.1); const gu = Math.pow(Math.max(0, Math.sin(t * 1.3)), 2); wingW = Math.max(wingW, 0.2 * gu); roll += 0.03 * gu * Math.sin(t * 17); fluff *= 1 + 0.025 * gu; } // gusts ruffle the feathers
        if (wx === "snow") fluff *= 1.035;
        ST.scarfWind = wx === "wind" ? 2.4 : wx === "rain" || wx === "thunder" ? 1.4 : 1; ST.scarfDroop = wx === "wind" ? 0.35 : 0.95; // perched: the tails hang (wind lifts them)
        // canopy sways in the wind (whole tree group rotation is tiny; leaves breathe)
        tree.rotation.z = (SC.scene === "tree" ? 1 : SC.scene === "fir" ? 0.5 : 0) * (wx === "wind" ? 0.012 : 0.004) * Math.sin(t * (wx === "wind" ? 2.4 : 0.8)); // rock/peak/meadow stay put
        { const wu = tree.userData.wind; if (wu) { wu.uT.value = t; wu.uW.value = rm ? 0 : wx === "wind" ? 2.8 : wx === "rain" || wx === "thunder" ? 1.4 : 1; } }
      } else { ST.scarfWind = 0; ST.scarfDroop = 0.95; tree.rotation.z = 0; }
      const vk = b.vis ? b.vis.s / b.vis.play : 1;
      b.rig.rotation.set(roll, yaw, pitch + lean); b.rig.scale.set(vk, fluff * vk, fluff * vk);
      placePerch(b, tree, hop, rm);
      if (b.fw && ST.poseFeather) { foldWings(b, true);
        const prof = Object.assign({}, ST.FLIGHT_BASE[b.plan] || ST.FLIGHT_BASE.tornisA, { dive: SC.foldP.elev, diveFold: 1 });
        ST.poseFeather(b.fw, { phi: t * 7.5, w: wingW, dive: 1, dead: 0, amp: wingAmp, rm, t, glideOsc: 0, profile: prof }); }
      if (b.parts.tail) b.parts.tail.rotation.z = 0.12 + tailK;
      if (eyeK != null) for (const e of b.parts.eyes) e.scale.y = eyeK;
      R.shadow.visible = false;
    } else if (to) {
      if (b.fw) foldWings(b, false);
      const u = sstep((t - to.t0) / 0.85), bx = to.x + (B.x - to.x) * u, by = to.y + (B.y - to.y) * u - Math.sin(Math.PI * u) * 60, bs = to.s + (B.scale - to.s) * u;
      b.root.position.set(bx, -by, 0); b.root.scale.setScalar(bs); b.rig.scale.set(1, 1, 1); b.rig.position.z = 0; b.rig.rotation.set(0, 0, 0.25 * Math.sin(Math.PI * u)); if (TD.feet) TD.feet.visible = false; if (TD.shadow) TD.shadow.visible = false;
      tree.visible = true; setTreeFade(1 - sstep((t - to.t0 - 0.35) / 0.5)); ST.scarfWind = 1.8; ST.scarfDroop = 0.95 * (1 - u);
    } else { if (b.fw) foldWings(b, false); tree.visible = false; b.rig.scale.set(1, 1, 1); b.rig.position.x = 0; b.rig.position.z = 0; if (ST.scarfWind !== 1) ST.scarfWind = 1; ST.scarfDroop = 0; }
    const inPlay = !B.menu && !to, x = b.root.position.x, y = b.root.position.y, s = b.root.scale.x;
    updateSkinFx(B, b, x, y, s, t, inPlay, rm);
    seedSpeciesFx(B, x, y, s, dt, t, inPlay && (S.state === "playing"), rm, menu);
    updateEffectFx(B, x, y, s, dt, t, inPlay && (S.state === "playing"), rm, menu);
    SC.lastBird = { skin: B.skin, effect: B.effect && B.effect.id, perch: menu, takeoff: !!to };
  };
  function setTreeFade(a) { const ms = SC.tree.userData.mats; for (const m of ms) { const tr = a < 0.999; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } m.opacity = a; }
    const sh = SC.tree.userData.shadow; if (sh) sh.material.opacity = 0.55 * a; }

  const prevWorld = H.updateWorld;
  H.updateWorld = function (S, o) {
    prevWorld.call(this, S, o);
    const t = T0(), dt = WX.lt == null ? 0 : clamp(t - WX.lt, 0, 0.05); WX.lt = t;
    const view = R.view;
    try {
      if (S.state === "menu") { updateMenuWeather(S, o, view, dt, t); updateDecorFx(view, S, t, !!o.rm); for (const k in WW.mesh) { WW.mesh[k].count = 0; WW.mesh[k].visible = false; } }
      else { hideMenuWeather(); updateWorldWeather(S, o, dt, t); }
    } catch (e) { SC.err = String(e && e.stack || e).slice(0, 300); }
  };

  /* =====================================================================
     E. SHOP: shared offscreen renderer → cached snapshots + live turntable
     ===================================================================== */
  const SH = SC.shop = { gl: null, cv: null, scene: null, cam: null, cache: new Map(), queue: [], roots: new Set(), live: null, liveObj: null, liveKey: null, idleSince: 0, renders: 0 };
  function shopGL() {
    if (SH.gl) return SH.gl;
    const cv = document.createElement("canvas"); cv.width = cv.height = 256;
    try { SH.gl = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "low-power", stencil: false }); } catch (e) { SH.lost = (SH.lost || 0) + 1; if (SH.lost >= 3) SH.failed = true; return null; }
    SH.gl.setClearColor(0x000000, 0); SH.gl.outputColorSpace = T.SRGBColorSpace; SH.gl.toneMapping = T.NoToneMapping; SH.cv = cv;
    SH.scene = new T.Scene();
    SH.scene.add(new T.HemisphereLight(0xf6f9ff, 0x455070, 1.35));
    const key = new T.DirectionalLight(0xfff6e8, 2.2); key.position.set(-0.65, 1.05, 1.1); SH.scene.add(key);
    const fill = new T.DirectionalLight(0xc2dcff, 0.95); fill.position.set(0.95, -0.2, 0.75); SH.scene.add(fill);
    const rim = new T.DirectionalLight(0xffffff, 1.45); rim.position.set(0.7, 0.65, -1.0); SH.scene.add(rim);
    SH.cam = new T.PerspectiveCamera(28, 1, 10, 2000);
    // stor omgång fb (t287u "2D-fåglar i butik"): the idle dispose below calls forceContextLoss(), which fires THIS event —
    // before, that set SH.failed = true for good, so every shop visit after the first fell back to the flat 2D sprites.
    // Now an intentional dispose is ignored, and a real loss only drops the context (the next visit makes a new one);
    // only repeated real losses (≥ 3) give up on the offscreen previews.
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); if (cv._dwDisposing) return; if (SH.cv === cv) { SH.gl = null; SH.cv = null; SH.scene = null; } SH.lost = (SH.lost || 0) + 1; if (SH.lost >= 3) SH.failed = true; });
    return SH.gl;
  }
  function disposeShopGL() { if (!SH.gl) return; try { if (SH.cv) SH.cv._dwDisposing = true; if (SH.liveObj) { disposeObj(SH.liveObj); SH.liveObj = null; SH.liveKey = null; } SH.gl.dispose(); SH.gl.forceContextLoss && SH.gl.forceContextLoss(); } catch (e) {} SH.gl = null; SH.cv = null; SH.scene = null; }
  function disposeObj(o) { o.parent && o.parent.remove(o); o.traverse(n => { if (n.geometry && n.geometry !== starGeo) n.geometry.dispose(); if (n.material && n.material.userData && n.material.userData.own) n.material.dispose(); }); }
  const ECONC = () => (window.ECON && window.ECON.COSMETICS) || {};
  const cosDef = (slot, id) => (ECONC()[slot] || []).find(d => d.id === id) || null;
  /* empty hatch slot in Boet: a woven twig nest, drawn by the same offscreen 3D renderer as the shop birds (no new assets) */
  function buildNest() {
    const g = new T.Group(), root = new T.Group(); g.add(root); root.rotation.x = 0.5; root.position.y = 12; root.scale.setScalar(0.8);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, own = m => { m.userData.own = true; return m; };
    const bowl = new T.Mesh(new T.SphereGeometry(1, 28, 14), own(new T.MeshLambertMaterial({ color: "#6B4424" }))); bowl.scale.set(29, 17, 29); bowl.position.y = -4; root.add(bowl);
    const N = 190, tw = new T.InstancedMesh(new T.CylinderGeometry(0.55, 0.9, 1, 6), own(new T.MeshLambertMaterial({ color: 0xffffff })), N), cols = ["#B9824A", "#8E5C30", "#D3A468", "#74481F", "#A87440"];
    for (let i = 0; i < N; i++) { const a = rnd() * Math.PI * 2, k = rnd(), r = 19 + 14 * Math.sqrt(k), y = -17 + k * 21;
      _o.position.set(Math.cos(a) * r, y, Math.sin(a) * r); _o.rotation.set(0, -a, 0); _o.rotateX(Math.PI / 2 + (rnd() - 0.5) * 0.7); _o.rotateZ((rnd() - 0.5) * 0.5); _o.scale.set(1.5, 15 + rnd() * 11, 1.5); _o.updateMatrix(); tw.setMatrixAt(i, _o.matrix); tw.setColorAt(i, _c.set(cols[i % 5])); }
    root.add(tw);
    const M = 60, dn = new T.InstancedMesh(sph(8, 6), own(new T.MeshLambertMaterial({ color: 0xffffff })), M), dc = ["#F3D9A0", "#E2BE7C", "#FFE9BE"];
    for (let i = 0; i < M; i++) { const a = i * 2.4, r = 24 * Math.sqrt((i + 0.5) / M); _o.position.set(Math.cos(a) * r, -1 + r * r * 0.012 + rnd() * 1.2, Math.sin(a) * r); _o.rotation.set((rnd() - 0.5) * 0.5, rnd() * 6.3, (rnd() - 0.5) * 0.5); _o.scale.set(8, 1.2, 1.9); _o.updateMatrix(); dn.setMatrixAt(i, _o.matrix); dn.setColorAt(i, _c.set(dc[i % 3])); }
    root.add(dn); return g;
  }
  /* Shop scarf preview: ECON.COSMETICS only lists the coin scarves, so season / kr / event scarves fell back to the bird's
     coral scarf here (wrong colours, and the long: true tails never reached the preview). Resolve those through Econ.cosmeticDef
     (coin + MONET + boss + event defs), same as the game render does. Trails/effects keep cosDef. */
  function scarfDefShop(id) {
    const base = cosDef("scarf", id); if (base || !id) return base;
    try { if (typeof Econ !== "undefined" && Econ && Econ.cosmeticDef) return Econ.cosmeticDef("scarf", id) || null; } catch (e) {}
    try { return (window.MONET && MONET.cosmeticDef && MONET.cosmeticDef("scarf", id)) || null; } catch (e) { return null; }
  }
  function buildPreview(spec) {
    const I = window.IDENTITY, base = (Array.isArray(spec.pal) && spec.pal.length >= 6) ? spec.pal : ((I && I.BIRD_PAL[spec.bird]) || (I && I.BIRD_PAL.tornis) || ["#3B4CC0", "#232B7A", "#4F63E0", "#1C2266", "#FFF1DC", "#FF6B4A", "#FFB830"]);
    if (spec.kind === "nest") return buildNest();
    // UI: very dark birds (Nattseglare m.fl.) vanish against the navy shop card. Shop portrait only: lighter plumage + soft moonlight behind. In-flight colours are untouched.
    const lum = h => { const n = parseInt(h.slice(1), 16); return (0.3 * (n >> 16 & 255) + 0.59 * (n >> 8 & 255) + 0.11 * (n & 255)) / 255; };
    const dark = /^#[0-9a-f]{6}$/i.test(base[0]) && lum(base[0]) < 0.2 && (!spec.skin || spec.skin === "base");
    const pal = dark ? base.map((c, i) => i < 4 ? hexLerp(c, i === 1 || i === 3 ? "#5068E8" : "#7F98FF", 0.5) : c) : skinPal(base, spec.skin), plan = (ST.BIRD_PLAN && ST.BIRD_PLAN[spec.bird]) || "tornisA";
    const g = new T.Group(); const b = ST.makeSwift(pal, plan);
    const swiftPlan = plan === "tornisA" || plan === "glod" || plan === "frost";
    const wearScarf = swiftPlan || (spec.scarf && spec.scarf !== "coral"); // species pass: the default coral scarf is the swift's signature; species only wear one the player picked
    if (wearScarf) { const sc = scarfDefShop(spec.scarf || "coral"); ST.buildScarf(b, (sc && sc.col) || pal[5], sc && sc.col2); } // species pass: only the swift wears the signature scarf by default
    if (spec.hat && ST.ITEMS[spec.hat]) ST.equipItem(b, spec.hat);
    poseShop(b, spec.bird, 0.06, false);
    g.add(b.root); g.userData.bird = b; if (b.vis && b.p && b.p.perch) g.userData.species = true;
    const ex = new T.Group(); g.add(ex);
    if (dark) { const h = new T.Mesh(new T.PlaneGeometry(1, 1), basicAdd("#A9BCFF", 0.34)); h.material.userData.own = true; h.position.set(-2, 6, -22); h.scale.set(60, 54, 1); h.renderOrder = -2; ex.add(h); }
    const sk = SKIN[spec.skin];
    if (sk) { const h = new T.Mesh(new T.PlaneGeometry(1, 1), basicAdd(sk.halo, 0.5)); h.material.userData.own = true; h.position.set(-2, 3, -18); h.scale.set(78, 62, 1); h.renderOrder = -2; ex.add(h);
      const n = spec.skin === "diamond" ? 12 : 8, gm = new T.InstancedMesh(starGeo, sparkMat(), n); gm.material.userData.own = true; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; _o.position.set(Math.cos(a) * 30 - 2, Math.sin(a) * 20 + 4, Math.sin(a * 3) * 8); _o.rotation.set(Math.PI / 2, a, 0); _o.scale.setScalar(1.4 + (i % 3) * 0.6); _o.updateMatrix(); gm.setMatrixAt(i, _o.matrix); gm.setColorAt(i, _c.set(sk.glint[i % sk.glint.length])); } ex.add(gm); }
    if (spec.trail) { const d = cosDef("trail", spec.trail) || {}, rainbow = !!d.rainbow, lanes = rainbow ? ["#FF5A5A", "#FFA23A", "#FFE04D", "#5ED36A", "#4FA8FF", "#A070FF"] : [d.col || pal[5], hexLerp(d.col || pal[5], "#FFFFFF", 0.45), d.col || pal[5]];
      const N = 22, P = [], C = [], idx = [], L = lanes.length, W = rainbow ? 13 : 10;
      for (let l = 0; l < L; l++) { const cc = new T.Color(lanes[l]); for (let i = 0; i < N; i++) { const u = i / (N - 1), x = -16 - u * 70, y = Math.sin(u * 5.5) * 7 * u - 1, half = W * (1 - u * 0.65) / 2, y0 = y - half + 2 * half * l / L, y1 = y - half + 2 * half * (l + 1) / L, a = Math.pow(1 - u, 1.1) * (rainbow ? 0.95 : l === 1 ? 0.95 : 0.6);
        P.push(x, y0, -6, x, y1, -6); C.push(cc.r, cc.g, cc.b, a, cc.r, cc.g, cc.b, a); if (i < N - 1) { const v = (l * N + i) * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } } }
      const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(P, 3)); geo.setAttribute("color", new T.Float32BufferAttribute(C, 4)); geo.setIndex(idx);
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide })); m.material.userData.own = true; ex.add(m);
      const gm = new T.InstancedMesh(starGeo, sparkMat(), 8); gm.material.userData.own = true; for (let i = 0; i < 8; i++) { const u = 0.1 + i * 0.1; _o.position.set(-20 - u * 70, Math.sin(u * 5.5) * 7 * u + (i % 2 ? 7 : -7), -3); _o.rotation.set(Math.PI / 2, i, 0); _o.scale.setScalar(2.2 * (1 - u * 0.6)); _o.updateMatrix(); gm.setMatrixAt(i, _o.matrix); gm.setColorAt(i, _c.set(rainbow ? lanes[i % 6] : d.dots || "#FFFFFF")); } ex.add(gm);
      g.userData.wide = true; }
    if (spec.effect) { const d = cosDef("effect", spec.effect) || {}, n = 22, gm = new T.InstancedMesh(sph(6, 4), sparkMat(), n); gm.material.userData.own = true;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + (i % 2) * 0.2, r = 22 + (i % 4) * 7; _o.position.set(Math.cos(a) * r - 4, Math.sin(a) * r * 0.75 + 3, -8 + (i % 3) * 6); _o.rotation.set(0, 0, 0); _o.scale.setScalar(1.4 + (i % 3) * 0.9); _o.updateMatrix(); gm.setMatrixAt(i, _o.matrix); gm.setColorAt(i, _c.set("rgb(" + (i % 3 === 2 ? d.feather : d.puff) + ")")); } ex.add(gm);
      const h = new T.Mesh(new T.PlaneGeometry(1, 1), basicAdd("rgb(" + (d.puff || "255,255,255") + ")", d.rarity === "mythic" || d.rarity === "legendary" ? 0.6 : 0.4)); h.material.userData.own = true; h.position.set(-3, 3, -20); h.scale.set(96, 80, 1); ex.add(h); }
    const shn = sheenOn(b, spec.skin); if (shn) shn.material.userData.own = true;
    for (const hl of b.hulls) hl.visible = false; // samlad.5: clean 3D studio portraits without thick black 2D-style ink outlines
    return g;
  }
  /* shop pose: wings raised at the top of the stroke (the hero silhouette), body turned 3/4 towards the camera */
  function poseShop(b, palId, phi, blink) {
    ST.poseSwift(b, { menu: false, palId, vy: 0, since: null, dead: false, blink: !!blink, happy: false }, 2.0, true);
    const spc = !!(b.vis && b.p && b.p.perch); // species pass: non-swift species are shown perched (folded wings, profile) so the body, beak and tail read as that species instead of a generic flying swift
    if (spc && b.fw) foldWings(b, true);
    if (b.fw && ST.poseFeather) ST.poseFeather(b.fw, spc ? { phi: 0, w: 0, dive: 1, dead: 0, amp: 0.4, rm: true, t: 2, glideOsc: 0, profile: Object.assign({}, ST.FLIGHT_BASE[b.plan] || ST.FLIGHT_BASE.tornisA, { dive: SC.foldP.elev, diveFold: 1 }) } : { phi, w: 1, dive: 0, dead: 0, amp: 1, rm: false, t: 2, glideOsc: 0, profile: ST.FLIGHT_BASE[b.plan] || ST.FLIGHT_BASE.tornisA });
    b.rig.position.set(0, 0, 0); b.rig.rotation.set(spc ? 0.12 : 0.22, spc ? -0.34 : -0.32, spc ? 0.10 + (b.p.perch.pitch || 0.6) * 0.45 : 0.1);
    const vs = b.vis ? Math.min(1.18, Math.max(0.7, b.vis.s)) : 1; b.rig.scale.setScalar(vs); // species pass: size reads in the shop too (clamped to the card)
    const sc = b.root.getObjectByName("scarfTails"); if (sc && ST.poseScarfTails) ST.poseScarfTails(sc, 2.0 + phi, 0, false, null);
  }
  function renderPreview(obj, px, t, wide) {
    const gl = shopGL(); if (!gl) return null;
    if (obj.parent !== SH.scene) SH.scene.add(obj);
    gl.setPixelRatio(1); gl.setSize(px, px, false);
    const b = obj.userData.bird; if (b) { b.root.rotation.y = -0.25 + (t == null ? 0 : Math.sin(t * 0.8) * 0.6); b.root.rotation.x = 0.08; }
    const spc = !!obj.userData.species;
    obj.position.set(wide ? 24 : spc ? 2 : 0, spc ? -3 : -10, 0);
    SH.cam.position.set(0, 5, wide ? 175 : spc ? 104 : 128); SH.cam.lookAt(0, 0, 0); SH.cam.aspect = 1; SH.cam.updateProjectionMatrix();
    gl.clear(); gl.render(SH.scene, SH.cam); SH.renders++;
    return SH.cv;
  }
  function specKey(spec) { return [spec.kind, spec.bird, spec.skin, spec.scarf, spec.hat, spec.trail, spec.effect, Array.isArray(spec.pal) ? spec.pal.join(",") : ""].join("|"); }
  function swapIn(el, url, size, key) { const img = new Image(); img.alt = ""; img.className = "s3d-img"; img.width = size; img.height = size; img.src = url; img.decoding = "async"; el.innerHTML = ""; el.appendChild(img); el.classList.remove("s3d-wait"); el.classList.add("s3d-on"); if (key) el.dataset.s3dDone = key; }
  SC.decorate = function (root, opts) {
    if (SH.failed || !root) return; SH.idleSince = 0; SH.rm = !!(opts && opts.rm); SH.root = root; SH.roots.add(root);
    const els = root.querySelectorAll("[data-s3d]"); if (!SH.live || !SH.live.el.isConnected || root.contains(SH.live.el)) SH.live = null;
    const queued = new Set(SH.queue.map(q => q.el));
    for (const el of els) { let spec; try { spec = JSON.parse(el.dataset.s3d); } catch (e) { continue; }
      const size = Math.min(240, Math.max(36, +spec.size || 72)), key = specKey(spec);
      if (el.dataset.live === "1" && !SH.rm && !lowTier()) { SH.live = { el, spec, key, size: Math.max(size, 120) }; continue; }
      if (el.classList.contains("s3d-on") && el.dataset.s3dDone === key) continue;
      if (SH.cache.has(key)) swapIn(el, SH.cache.get(key), size, key); else if (!queued.has(el)) { const job = { el, spec, key, size }; if (size >= 92 || el.closest(".dwp-hero-art, .sp2-hero-bird, .shop-shelf-art")) SH.queue.unshift(job); else SH.queue.push(job); queued.add(el); } } /* UI 2.0: hero/season/shelf 3D previews render first */
    SC.stats.shopQueued = SH.queue.length;
  };
  H.post = function (S, o) {
    let open = false;
    for (const rt of SH.roots) { if (!rt || !rt.isConnected) { SH.roots.delete(rt); continue; } if (rt.getClientRects().length > 0) open = true; }
    if (!open) { SH.queue.length = 0; SH.live = null; if (SH.gl && (SH.idleSince = SH.idleSince || T0()) && T0() - SH.idleSince > 3) disposeShopGL(); return; }
    SH.idleSince = 0;
    let budget = lowTier() ? 2 : 6;
    while (budget-- > 0 && SH.queue.length) { const j = SH.queue.shift(); if (!document.contains(j.el)) continue;
      if (SH.cache.has(j.key)) { swapIn(j.el, SH.cache.get(j.key), j.size, j.key); continue; }
      let url = null; const obj = buildPreview(j.spec); try { const cv = renderPreview(obj, 256, null, obj.userData.wide); if (cv) url = cv.toDataURL("image/png"); } finally { disposeObj(obj); }
      if (url) { SH.cache.set(j.key, url); swapIn(j.el, url, j.size, j.key); SC.stats.shopSnapshots = (SC.stats.shopSnapshots || 0) + 1; } }
    const L2 = SH.live; if (L2 && document.contains(L2.el)) {
      if (SH.liveKey !== L2.key) { if (SH.liveObj) disposeObj(SH.liveObj); SH.liveObj = buildPreview(L2.spec); SH.liveKey = L2.key;
        L2.el.innerHTML = ""; const c = document.createElement("canvas"); c.className = "s3d-live"; c.width = c.height = 240; c.style.width = c.style.height = L2.size + "px"; L2.el.appendChild(c); L2.el.classList.add("s3d-on"); L2.cv = c; }
      SH.frame = (SH.frame || 0) + 1; if (SH.frame % 2 === 0) { const t = T0(), b = SH.liveObj.userData.bird; if (b) poseShop(b, L2.spec.bird, (t * 1.1) % 1, (t % 3.2) < 0.12);
        const cv = renderPreview(SH.liveObj, 240, t, SH.liveObj.userData.wide); if (cv && L2.cv) { const x = L2.cv.getContext("2d"); x.clearRect(0, 0, 240, 240); x.drawImage(cv, 0, 0); } SC.stats.liveFrames = (SC.stats.liveFrames || 0) + 1; } }
  };

  /* debug/test: the exact shop thumbnail for a spec (same build + render path as the queue), as a PNG data URL */
  SC.debugThumb = function (spec) { const gl = shopGL(); if (!gl) return null; const obj = buildPreview(spec); try { const cv = renderPreview(obj, 192, null, obj.userData.wide); return cv ? cv.toDataURL("image/png") : null; } finally { disposeObj(obj); } };
  /* rebuild the menu tree for another season (debug / midnight change); keeps the current theme decor */
  SC.setScene = function (scene, season) { scene = SCENES.includes(scene) ? scene : SC.scene; season = SEASONS.includes(season) ? season : SC.season; if (scene === SC.scene && season === SC.season) return; const old = SC.tree; R.fg.remove(old);
    old.traverse(n => { if (n.geometry) n.geometry.dispose(); }); for (const m of old.userData.mats) m.dispose(); SC.tree = buildTree(season, scene); if (WX.theme !== undefined) buildDecor(WX.theme); SC.stats.sceneBuilds = (SC.stats.sceneBuilds || 0) + 1; };
  SC.setSeason = function (season) { if (!SEASONS.includes(season) || season === SC.season) return; SC.setScene(SC.scene, season); };
  SC.debugSet = function (w) { if (!w) return; if (SCENES.includes(w)) { SC.sceneOverride = w; SC.setScene(w, SC.season); } else if (SEASONS.includes(w)) SC.setSeason(w); else if (window.DW_LIVING && DW_LIVING.WEATHERS.includes(w)) WX.override = w; else WX.themeOverride = w; };
  window.DW_SEASON = { debugSet: SC.debugSet, theme: () => WX.theme, weather: () => WX.cur, scene: () => SC.scene, season: () => SC.season };
  SC.installed = true;
}
SC.install = install;
})();
