/* ============================================================
   DIPWING — src/r3d-events.js (säsongsevent, Martin t272u/t273u) — 3D presentation add-on, test/--3d builds only.
   Wraps Render3D's world steps after the studio/showcase add-ons. VISUAL ONLY: never writes S, never touches the game
   RNG, storage, input, timing, collision or hitboxes. Data comes from window.DW_EVENTS (src/events.js + 39-events.js).
   A. Menu (active event, "Säsongsteman" on): Jul = snowy tree (winter season) + baubles in the canopy + guaranteed snow,
      Halloween = autumn tree + low fog bank + moon. (String lights, Santa/witch hat, pumpkins and bats are the showcase's
      theme decor; the menu world swap to the snowy Vinter / dusk kit is DW_EVENTS.menuWorld.)
   B. Event courses: night/dusk sky + dimmed light, stars, moon, fog bank and themed background props (lit pines, snow
      drifts, gingerbread houses, candy canes, pumpkins, gnarled trees, lantern posts, fences). Props sit BEHIND the
      gameplay plane (z < 0, background scene); gate skins come from the gate palette (render3d.js SKIN_TEX).
   Budget: ≤ 2 instanced draws per prop kind (body + glow), 2 kinds per course, moon 2, fog 1 → ≤ 7 extra draws.
   Reduced motion: no drift / no twinkle. Low tier: half the props, no fog bank.
   ============================================================ */
(function () {
"use strict";
const EV = { installed: false, course: null, menu: null, built: {}, stats: { draws: 0 }, err: null };
window.R3D_EVENTS = { install, info: () => ({ installed: EV.installed, course: EV.course, menu: EV.menu, draws: EV.stats.draws, kinds: Object.keys(EV.built), err: EV.err }) };
function install(API) {
  const R = API._R, H = API._H, L = API._lib, T = L.T, SC = window.R3D_SHOWCASE;
  const glowT = L.glowTex(), DC = L.DC || 760;
  const M4 = () => new T.Matrix4(), _e = new T.Euler(), _q = new T.Quaternion(), _v = new T.Vector3(), _s = new T.Vector3(), _o = new T.Object3D();
  function trs(x, y, z, rx, ry, rz, sx, sy, sz) { const m = M4(); _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); m.compose(_v.set(x, y, z), _q, _s.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz)); return m; }
  function merge(parts) { const P = [], N = [], C = [], c = new T.Color();
    for (const [geo, m, col] of parts) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(m); g.computeVertexNormals(); const p = g.getAttribute("position"), n = g.getAttribute("normal"); c.set(col);
      for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(c.r, c.g, c.b); } g.dispose(); geo.dispose(); }
    const out = new T.BufferGeometry(); out.setAttribute("position", new T.Float32BufferAttribute(P, 3)); out.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); out.setAttribute("color", new T.Float32BufferAttribute(C, 3)); return out; }
  const cone = n => new T.ConeGeometry(1, 1, n || 8), cyl = (n, a, b) => new T.CylinderGeometry(a == null ? 1 : a, b == null ? 1 : b, 1, n || 8), sph = (a, b) => new T.SphereGeometry(1, a || 8, b || 6), box = () => new T.BoxGeometry(1, 1, 1);
  const hsh = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul((b | 0) + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

  /* ---------- prop kinds: [body parts], [glow parts] in a unit-ish local frame (y up from the ground, px units) ---------- */
  const KINDS = {
    pinelit() { const b = [[cyl(6, 0.6, 0.8), trs(0, 12, 0, 0, 0, 0, 7, 24, 7), "#4A3222"]], g = [];
      [[0, 30, 46, 58], [0, 70, 38, 50], [0, 104, 28, 42], [0, 132, 18, 34]].forEach(([x, y, r, h], i) => { b.push([cone(9), trs(x, y + h / 2, 0, 0, i * 0.4, 0, r, h, r), i % 2 ? "#1F5A3C" : "#24683F"]); b.push([cone(9), trs(x, y + h * 0.78, 0, 0, i * 0.4, 0, r * 0.62, h * 0.42, r * 0.62), "#EEF5FF"]); });
      const cols = ["#FF4B4B", "#FFD84A", "#4BD1FF", "#7CFF6B", "#FF8AD8"];
      for (let i = 0; i < 16; i++) { const y = 32 + i * 7.2, r = 44 - i * 2.2, a = i * 2.4; g.push([sph(5, 4), trs(Math.cos(a) * r, y, Math.sin(a) * r + 6, 0, 0, 0, 3.4), cols[i % 5]]); }
      g.push([new T.IcosahedronGeometry(1, 0), trs(0, 172, 0, 0, 0, 0.78, 8, 8, 3), "#FFE27A"]);
      return { b, g, h: 175, sp: 230, n: 12, d: [260, 620] }; },
    pinelit2() { const k = KINDS.pinelit(); k.sp = 170; k.n = 14; k.d = [520, 980]; return k; },
    snowdrift() { const b = []; for (let i = 0; i < 5; i++) b.push([sph(9, 6), trs(-50 + i * 24, 4, (i % 2) * 10, 0, 0, 0, 30 + (i % 3) * 8, 10 + (i % 2) * 6, 22), i % 2 ? "#F4F8FF" : "#E6EEFA"]);
      return { b, g: [], h: 20, sp: 210, n: 12, d: [200, 520] }; },
    ginger() { const b = [[box(), trs(0, 30, 0, 0, 0, 0, 70, 60, 50), "#B8743A"], [box(), trs(-20, 78, 0, 0, 0, 0.72, 52, 6, 56), "#F7F2EA"], [box(), trs(20, 78, 0, 0, 0, -0.72, 52, 6, 56), "#F7F2EA"],
        [box(), trs(-19, 74, 0, 0, 0, 0.72, 50, 8, 54), "#8A4B22"], [box(), trs(19, 74, 0, 0, 0, -0.72, 50, 8, 54), "#8A4B22"], [box(), trs(0, 1.5, 0, 0, 0, 0, 74, 3, 54), "#F7F2EA"],
        [box(), trs(22, 98, -8, 0, 0, 0, 10, 22, 10), "#8A4B22"]], g = [];
      for (const [x, y] of [[-20, 36], [20, 36]]) { g.push([box(), trs(x, y, 25.5, 0, 0, 0, 14, 16, 1), "#FFD27A"]); b.push([box(), trs(x, y, 25.2, 0, 0, 0, 18, 20, 1), "#F7F2EA"]); }
      g.push([box(), trs(0, 14, 25.5, 0, 0, 0, 12, 26, 1), "#FFB04A"]);
      for (let i = 0; i < 6; i++) g.push([sph(5, 4), trs(-30 + i * 12, 64 - Math.abs(i - 2.5) * 0, 26, 0, 0, 0, 3), ["#FF4B4B", "#7CFF6B", "#FFD84A"][i % 3]]);
      return { b, g, h: 110, sp: 260, n: 10, d: [300, 700] }; },
    candycane() { const b = [], g = []; for (let i = 0; i < 9; i++) b.push([cyl(8), trs(0, 6 + i * 12, 0, 0, 0, 0, 4.5, 12, 4.5), i % 2 ? "#D7263D" : "#FFFFFF"]);
      for (let i = 0; i < 6; i++) { const a = i / 5 * Math.PI; b.push([sph(7, 5), trs(-12 + Math.cos(a) * 12, 108 + Math.sin(a) * 12, 0, 0, 0, 0, 5), i % 2 ? "#D7263D" : "#FFFFFF"]); }
      return { b, g, h: 120, sp: 190, n: 12, d: [220, 460] }; },
    pumpkin() { const b = [], g = [];
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; b.push([sph(10, 8), trs(Math.cos(a) * 9, 20, Math.sin(a) * 9, 0, a, 0, 13, 19, 10), i % 2 ? "#E8701E" : "#F58A2A"]); }
      b.push([cyl(6, 0.6, 0.9), trs(0, 42, 0, 0, 0, 0.3, 3, 10, 3), "#4C7A2A"]); b.push([sph(6, 4), trs(16, 40, 0, 0, 0, 0.6, 9, 3, 5), "#3F6E22"]);
      g.push([cone(3), trs(-7, 24, 19, Math.PI / 2, 0, 0, 4, 3, 4), "#FFD24A"], [cone(3), trs(7, 24, 19, Math.PI / 2, 0, 0, 4, 3, 4), "#FFD24A"], [box(), trs(0, 13, 19.5, 0, 0, 0, 16, 4, 1), "#FFB04A"]);
      return { b, g, h: 48, sp: 150, n: 14, d: [200, 520], glowHalo: "#FFB04A" }; },
    deadtree() { const b = []; const seg = (x0, y0, x1, y1, r0, r1) => { const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy); b.push([cyl(6, r1, r0), trs((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(-dx, dy), 1, len, 1), "#2B1E2E"]); };
      seg(0, 0, -6, 70, 9, 6); seg(-6, 70, 4, 140, 6, 3.5); seg(4, 140, -10, 190, 3.5, 1.2); seg(-6, 70, -50, 112, 4, 1.6); seg(-50, 112, -70, 104, 1.6, 0.8); seg(2, 120, 46, 150, 3, 1.2); seg(46, 150, 62, 176, 1.2, 0.6); seg(-2, 100, 30, 96, 2.5, 1);
      return { b, g: [], h: 190, sp: 240, n: 12, d: [300, 760] }; },
    lanternpost() { const b = [[cyl(6), trs(0, 50, 0, 0, 0, 0, 3, 100, 3), "#2A1E36"], [box(), trs(9, 98, 0, 0, 0, 0, 20, 3, 3), "#2A1E36"], [cone(4), trs(18, 106, 0, 0, Math.PI / 4, 0, 8, 6, 8), "#2A1E36"]],
        g = [[box(), trs(18, 92, 0, 0, Math.PI / 4, 0, 8, 12, 8), "#FFC46A"]];
      return { b, g, h: 110, sp: 260, n: 10, d: [220, 520], glowHalo: "#FFB04A" }; },
    fence() { const b = []; for (let i = 0; i < 5; i++) b.push([box(), trs(-48 + i * 24, 18 + (i % 2) * 3, 0, 0, 0, (i % 3 - 1) * 0.08, 6, 38 + (i % 2) * 6, 4), "#3A2A26"]);
      b.push([box(), trs(0, 26, 1, 0, 0, 0.04, 110, 4, 3), "#4A3630"], [box(), trs(0, 12, 1, 0, 0, -0.03, 110, 4, 3), "#4A3630"]);
      return { b, g: [], h: 44, sp: 130, n: 14, d: [180, 360] }; }
  };
  function kind(k) {
    if (EV.built[k]) return EV.built[k];
    const def = KINDS[k](), lo = R.quality === "low", n = lo ? Math.ceil(def.n / 2) : def.n;
    const body = new T.InstancedMesh(merge(def.b), new T.MeshLambertMaterial({ vertexColors: true }), n); body.frustumCulled = false; body.count = 0; body.name = "ev-" + k; R.bg.add(body);
    let glow = null; if (def.g.length) { glow = new T.InstancedMesh(merge(def.g), new T.MeshBasicMaterial({ vertexColors: true, fog: false }), n); glow.frustumCulled = false; glow.count = 0; glow.name = "ev-" + k + "-glow"; R.bg.add(glow); }
    const items = Array.from({ length: n }, (_, i) => ({ bx: i * def.sp + hsh(i, k.length) * def.sp * 0.6, d: def.d[0] + hsh(i, 3 + k.length) * (def.d[1] - def.d[0]), s: 0.82 + hsh(i, 11) * 0.36, ry: (hsh(i, 5) - 0.5) * 0.8 }));
    return (EV.built[k] = { k, def, body, glow, items, span: n * def.sp });
  }
  function hideKinds(except) { for (const k in EV.built) { if (except && except.includes(k)) continue; const E = EV.built[k]; E.body.count = 0; E.body.visible = false; if (E.glow) { E.glow.count = 0; E.glow.visible = false; } } }
  function placeKind(E, S, nightK) {
    const cam = R.bgCam, camx = cam.position.x, gy = S.H - S.groundH;
    let i = 0; for (const it of E.items) {
      const x = L.wrapX(it.bx, camx, E.span + 400); _o.position.set(x, -gy - 2, -it.d); _o.rotation.set(0, it.ry, 0); _o.scale.setScalar(it.s * 1.35); _o.updateMatrix();
      E.body.setMatrixAt(i, _o.matrix); if (E.glow) E.glow.setMatrixAt(i, _o.matrix); i++; }
    E.body.count = i; E.body.visible = true; E.body.instanceMatrix.needsUpdate = true; E.body.material.color.setScalar(nightK);
    if (E.glow) { E.glow.count = i; E.glow.visible = true; E.glow.instanceMatrix.needsUpdate = true; }
  }
  /* ---------- moon + fog bank ---------- */
  const moon = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.MeshBasicMaterial({ color: "#F4F1DE", fog: false, transparent: true, opacity: 0.98 })); moon.name = "ev-moon"; moon.visible = false; R.bg.add(moon);
  const moonGlow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: "#F4F1DE", map: glowT, transparent: true, opacity: 0.55, depthWrite: false, fog: false })); moonGlow.name = "ev-moon-glow"; moonGlow.visible = false; R.bg.add(moonGlow);
  moonGlow.renderOrder = -1;
  const fogN = 9, fog = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: "#C9C2E6", map: glowT, transparent: true, opacity: 0.32, depthWrite: false, fog: false }), fogN); fog.name = "ev-fog"; fog.frustumCulled = false; fog.count = 0; fog.visible = false; R.bg.add(fog);
  function placeMoon(S, col, big, menu) {
    const cam = R.bgCam, v = R.view, d = 2600, k = (DC + d) / DC; moon.material.color.set(col); moonGlow.material.color.set(col);
    const x = cam.position.x + (menu ? -0.22 : 0.22) * v.viewW * k, y = cam.position.y + (menu ? 0.36 : 0.3) * v.viewH * k, r = (big ? 70 : 38) * k;
    moon.position.set(x, y, -d); moon.scale.setScalar(r); moonGlow.position.set(x, y, -d - 1); moonGlow.scale.setScalar(r * 5.2); moon.visible = moonGlow.visible = true;
  }
  function placeFog(S, col, t, rm) {
    if (R.quality === "low") { fog.visible = false; fog.count = 0; return; }
    const cam = R.bgCam, gy = S.H - S.groundH; fog.material.color.set(col);
    for (let i = 0; i < fogN; i++) { const d = 160 + (i % 3) * 140, span = 3200, x = L.wrapX(i * 360 + (rm ? 0 : t * (10 + (i % 3) * 4)), cam.position.x, span);
      _o.position.set(x, -gy + 30 + (i % 2) * 26, -d); _o.rotation.set(0, 0, 0); _o.scale.set(620 + (i % 4) * 120, 120 + (i % 3) * 30, 1); _o.updateMatrix(); fog.setMatrixAt(i, _o.matrix); }
    fog.count = fogN; fog.visible = true; fog.instanceMatrix.needsUpdate = true;
  }
  /* ---------- sky/light override for a course (restored by forcing a palette re-apply on exit) ---------- */
  const LIGHT0 = {};
  function applyCourseSky(c) {
    const W = R.world; if (!W) return;
    if (R.bg.background && R.bg.background.dispose && R.bg.background !== EV.skyTex) { /* kit-owned texture: do not dispose, the kit reuses it */ }
    EV.skyTex = L.gradTex(c.sky[0], c.sky[1]); R.bg.background = EV.skyTex; R.bg.fog.color.set(c.fog);
    LIGHT0.hemi = W.hemi.intensity; LIGHT0.sun = W.sunL.intensity; LIGHT0.fgHemi = R.fgHemi.intensity;
    W.hemi.intensity = LIGHT0.hemi * 0.62; W.sunL.intensity = LIGHT0.sun * 0.45; W.hemi.color.set(c.fog).lerp(new T.Color("#FFFFFF"), 0.55);
    W.sun.visible = false; if (W.glow) W.glow.visible = false; W.stars.visible = !!c.stars;
  }
  function restoreSky() {
    const W = R.world; if (!W) return;
    if (LIGHT0.hemi != null) { W.hemi.intensity = LIGHT0.hemi; W.sunL.intensity = LIGHT0.sun; }
    W.sun.visible = true; if (W.glow) W.glow.visible = true;
    if (R.bg.background === EV.skyTex) R.bg.background = null; if (EV.skyTex) { EV.skyTex.dispose(); EV.skyTex = null; }
    R.worldKey = null; // next frame: setWorldPalette re-applies the world's own sky/fog/light (studio kit included)
  }
  /* ---------- menu extras ---------- */
  let baubles = null;
  function ensureBaubles() {
    const tree = SC && SC.tree; if (!tree) return;
    const D = tree.userData.decor; if (baubles && baubles.parent === D) return;
    const base = tree.userData.leaves.userData.base || [], pick = base.filter((q, i) => i % 3 === 0 && q[1] > -4).slice(0, 22), n = pick.length;
    const m = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), new T.MeshLambertMaterial({ color: 0xffffff, emissive: new T.Color("#331010") }), n), cols = ["#E8434B", "#FFD84A", "#E8434B", "#4BA3FF", "#F2F2F2"];
    pick.forEach((q, i) => { _o.position.set(q[0] + (hsh(i, 1) - 0.5) * q[3], q[1] - q[3] * 0.7, q[2] + q[3] * 0.55); _o.rotation.set(0, 0, 0); _o.scale.setScalar(1.25 + hsh(i, 2) * 0.5); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); m.setColorAt(i, new T.Color(cols[i % cols.length])); });
    m.name = "ev-baubles"; m.frustumCulled = false; D.add(m); baubles = m;
  }
  function menuUpdate(S, o, t) {
    const theme = SC && SC.WX ? SC.WX.theme : null, evId = theme && theme.event, e = evId && window.DW_EVENTS ? DW_EVENTS.EVENTS.find(x => x.id === evId) : null;
    EV.menu = evId || null;
    // tree season: snowy for Jul, autumn for Halloween; restore the real season when the event theme goes away
    if (e && e.treeSeason && SC.setSeason) { if (EV.season0 == null) EV.season0 = SC.season; if (SC.season !== e.treeSeason) { SC.setSeason(e.treeSeason); baubles = null; } }
    else if (EV.season0 != null && SC.setSeason) { const s0 = EV.season0; EV.season0 = null; if (SC.season !== s0) { SC.setSeason(s0); baubles = null; } }
    // weather: guaranteed snow for Jul (unless a ?weather= debug override is set)
    if (SC.WX) { if (e && e.menuWeather && (SC.WX.override == null || EV.wxSet)) { SC.WX.override = e.menuWeather; EV.wxSet = true; } else if (!e && EV.wxSet) { SC.WX.override = null; EV.wxSet = false; } }
    const dec = theme ? theme.decor : [];
    if (dec.includes("baubles")) ensureBaubles(); else if (baubles) { baubles.parent && baubles.parent.remove(baubles); baubles.geometry.dispose(); baubles.material.dispose(); baubles = null; }
    if (dec.includes("moon")) placeMoon(S, "#FFE9B0", true, true); else moon.visible = moonGlow.visible = false;
    if (dec.includes("fog")) placeFog(S, "#B9A8D8", t, !!o.rm); else { fog.visible = false; fog.count = 0; }
  }
  /* ---------- per frame ---------- */
  const prevUpd = H.updateWorld;
  H.updateWorld = function (S, o) {
    prevUpd.call(this, S, o);
    try {
      const t = o.rm ? 0 : (S.time || 0), c = window.DW_EVENTS && DW_EVENTS.courseNow ? DW_EVENTS.courseNow() : null;
      if ((c && c.id) !== EV.course) { if (EV.course) restoreSky(); EV.course = c ? c.id : null; if (c) applyCourseSky(c); }
      if (c) {
        if (R.worldKey == null) return; // palette re-apply pending
        hideKinds(c.props); for (const k of c.props) placeKind(kind(k), S, 0.78);
        if (c.moon) placeMoon(S, c.moon, !!c.bigMoon, false); else moon.visible = moonGlow.visible = false;
        if (c.fogBank) placeFog(S, c.fog, t, !!o.rm); else { fog.visible = false; fog.count = 0; }
      } else {
        hideKinds(null);
        if (S.state === "menu") menuUpdate(S, o, t); else { moon.visible = moonGlow.visible = false; fog.visible = false; fog.count = 0; }
      }
      let d = (moon.visible ? 2 : 0) + (fog.visible ? 1 : 0); for (const k in EV.built) { const E = EV.built[k]; d += (E.body.visible ? 1 : 0) + (E.glow && E.glow.visible ? 1 : 0); } d += baubles ? 1 : 0; EV.stats.draws = d;
    } catch (e) { EV.err = String(e && e.stack || e).slice(0, 300); }
  };
  EV.installed = true;
}
})();
