/* ============================================================
   DIPWING — src/r3d-gear-extra.js · five extra head/eye cosmetics modelled from existing studio geometry (Martin t321u, "saknade modeller").
   Presentation only. Registers into R3D_STUDIO.ITEMS (the same table the shop 3D preview and equipItem read) – nothing else changes:
   the ids are NOT in ECON.COSMETICS, so no shop card, price, save or economy path knows them yet. Reuses: the head/eyes sockets and bird
   metrics (headR/eyeR/eyeZ), the cylinder/cone/sphere/box primitives and vertex-colour merge of the studio items (same look as hat_* / goggles),
   zero textures. Loaded lazily with r3d-chests.js, only for ?chestpreview= / ?modelpreview=.
   Debug: ?modelpreview=hat_wizard[,glasses_shades]  puts the item(s) on the perched menu bird.
   ============================================================ */
(function () {
"use strict";
const GX = window.R3D_GEAR_EXTRA = { VERSION: "gear-extra-1.0", ids: [], meta: {}, installed: false };
const T = window.THREE_R3D, ST = window.R3D_STUDIO; if (!T || !ST || !ST.ITEMS) return;
const M = (x, y, z, rx, ry, rz, sx, sy, sz) => { const m = new T.Matrix4(); m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx == null ? 1 : sx, sy == null ? sx : sy, sz == null ? sx : sz)); return m; };
function part(geo, mtx, col) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (!g.getAttribute("normal")) g.computeVertexNormals(); g.applyMatrix4(mtx); const n = g.getAttribute("position").count, c = new T.Color(col), cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; } g.setAttribute("color", new T.Float32BufferAttribute(cols, 3)); g.computeVertexNormals(); return g; }
function merge(parts) { let n = 0; for (const p of parts) n += p.getAttribute("position").count; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.getAttribute("position").array, o * 3); nor.set(p.getAttribute("normal").array, o * 3); col.set(p.getAttribute("color").array, o * 3); o += p.getAttribute("position").count; p.dispose(); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("normal", new T.BufferAttribute(nor, 3)); g.setAttribute("color", new T.BufferAttribute(col, 3)); g.computeBoundingSphere(); return g; }
const cyl = n => new T.CylinderGeometry(1, 1, 1, n || 12), cone = n => new T.ConeGeometry(1, 1, n || 12), sph = () => new T.SphereGeometry(1, 8, 6), box = () => new T.BoxGeometry(1, 1, 1);
const DEFS = {
  /* Hög hatt: brim + tall crown + coral band (Uncommon, ~0.4 pd as a variant of the studio hat body) */
  hat_tophat: { slot: "head", name: "Hög hatt", rarity: "uncommon", build(m) { const k = m.headR / 7.4; return merge([part(cyl(16), M(0, 0.9 * k, 0, 0, 0, 0, 8.2 * k, 1 * k, 8.2 * k), "#2A2438"), part(cyl(14), M(0, 5 * k, 0, 0, 0, 0, 4.9 * k, 8 * k, 4.9 * k), "#3A3350"),
    part(cyl(14), M(0, 2.4 * k, 0, 0, 0, 0, 5.05 * k, 1.5 * k, 5.05 * k), "#FF6B4A"), part(cyl(14), M(0, 9.1 * k, 0, 0, 0, 0, 4.7 * k, 0.5 * k, 4.7 * k), "#4A4266")]); } },
  /* Trollkarlshatt: brim + bent cone + gold band and star studs (Epic) */
  hat_wizard: { slot: "head", name: "Trollkarlshatt", rarity: "epic", build(m) { const k = m.headR / 7.4, g = [part(cyl(16), M(0, 0.8 * k, 0, 0, 0, 0, 8.8 * k, 0.9 * k, 8.8 * k), "#3D2478"), part(cone(14), M(-0.2 * k, 5.4 * k, 0, 0, 0, 0.08, 5.2 * k, 9 * k, 5.2 * k), "#5B38B0"),
    part(cone(10), M(-2.1 * k, 11 * k, 0, 0, 0, 0.55, 2.6 * k, 5 * k, 2.6 * k), "#5B38B0"), part(cyl(14), M(-0.1 * k, 2 * k, 0, 0, 0, 0.03, 5.5 * k, 1.1 * k, 5.5 * k), "#FFD23F")];
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; g.push(part(cone(4), M(Math.cos(a) * 3.6 * k, 6.4 * k + (i % 2) * 1.6 * k, Math.sin(a) * 3.6 * k, 0, a, 0, 0.9 * k, 1.5 * k, 0.9 * k), "#FFE27A")); } return merge(g); } },
  /* Tomteluva: leaning red cone, white trim and pompom (Jul event) */
  hat_santa: { slot: "head", name: "Tomteluva", rarity: "uncommon", build(m) { const k = m.headR / 7.4; return merge([part(cone(14), M(-1.3 * k, 4.6 * k, 0, 0, 0, 0.3, 5.6 * k, 8.4 * k, 5.6 * k), "#D8343A"), part(cyl(16), M(0, 1.1 * k, 0, 0, 0, 0, 6.2 * k, 1.8 * k, 6.2 * k), "#FFFFFF"),
    part(sph(), M(-5.3 * k, 7.9 * k, 0, 0, 0, 0, 1.7 * k), "#FFFFFF")]); } },
  /* Partyhatt: three-colour striped cone + gold pompom (Common) */
  hat_party: { slot: "head", name: "Partyhatt", rarity: "common", build(m) { const k = m.headR / 7.4, r = y => 4.6 * k * (1 - (y - 0.6 * k) / (8.6 * k)), g = [part(cone(12), M(0, 4.9 * k, 0, 0, 0, 0, 4.6 * k, 8.6 * k, 4.6 * k), "#FF6B9E")];
    for (const [y, c] of [[2.4, "#FFE04D"], [5, "#4FA8FF"]]) g.push(part(cyl(12), M(0, y * k, 0, 0, 0, 0, r(y * k) * 1.04, 1.1 * k, r(y * k) * 1.04), c)); g.push(part(sph(), M(0, 9.4 * k, 0, 0, 0, 0, 1.3 * k), "#FFD23F")); return merge(g); } },
  /* Solglasögon: dark lenses with a glint, thin frame and a head strap (variant of the studio goggles) */
  glasses_shades: { slot: "eyes", name: "Solglasögon", rarity: "common", build(m) { const g = [], r = m.eyeR * 1.2;
    for (const zs of [1, -1]) { const z = zs * (m.eyeZ + m.eyeR * 0.6); g.push(part(cyl(14), M(0, 0, z, Math.PI / 2, 0, 0, r * 1.14, 1.2, r * 1.14), "#14141C")); g.push(part(cyl(14), M(0.1, 0, z + zs * 0.15, Math.PI / 2, 0, 0, r, 1.2, r), "#232A44")); g.push(part(box(), M(r * 0.35, r * 0.4, z + zs * 0.7, 0, 0, 0.5, r * 0.8, 0.5, 0.5), "#8FA3D8")); }
    g.push(part(box(), M(0, 0, 0, 0, 0, 0, 1.2, 1, m.eyeZ * 1.2), "#14141C")); g.push(part(cyl(16), M(-m.headR * 0.45, 0, 0, 0, 0, 0, m.headR * 0.92, 1.0, m.headR * 1.02), "#14141C")); return merge(g); } }
};
function install() { if (GX.installed) return; for (const id of Object.keys(DEFS)) { if (!ST.ITEMS[id]) ST.ITEMS[id] = DEFS[id]; GX.ids.push(id); GX.meta[id] = { name: DEFS[id].name, slot: DEFS[id].slot, rarity: DEFS[id].rarity }; } GX.installed = true; }
install();
/* debug: ?modelpreview=id[,id] equips the item(s) on the perched menu bird (re-equips when the bird is rebuilt) */
function previewHook(API) { const q = new URLSearchParams(location.search).get("modelpreview"); if (!q) return; const ids = q.split(",").filter(id => ST.ITEMS[id]); if (!ids.length) return;
  const R = API._R, H = API._H, prev = H.after; H.after = function (S, o) { if (prev) prev.call(this, S, o); try { const b = R.sbird; if (b && b.__gx !== ids.join()) { b.__gx = ids.join(); for (const id of ids) ST.equipItem(b, id); for (const hl of b.hulls || []) hl.visible = true; } } catch (e) { GX.err = String(e && e.message || e); } }; }
if (window.R3D_SHOWCASE && window.R3D_SHOWCASE.install) { const orig = window.R3D_SHOWCASE.install; window.R3D_SHOWCASE.install = function (API) { orig.call(this, API); try { previewHook(API); } catch (e) { GX.err = String(e && e.message || e); } }; }
GX.DEFS = DEFS;
})();
