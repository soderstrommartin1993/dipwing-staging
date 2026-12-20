/* ============================================================
   DIPWING — src/r3d-icons.js (Block 4: cached 3D snapshot UI icons)
   window.R3D_ICONS.mount(el, { kind, id?, size })
   - Single shared offscreen WebGL snapshot renderer (0 rAF loops, 0 per-icon WebGL contexts)
   - Static dataURL cache by kind:id:size (<8ms/snapshot)
   - Studio-shaded vector SVG fallback when THREE_R3D is unavailable or quality === "low"
   ============================================================ */
(function () {
  "use strict";

  const CACHE = Object.create(null);
  let _gl = null; // lazy shared offscreen renderer { renderer, scene, cam, canvas }

  function can3D() {
    try {
      if (!window.THREE_R3D) return false;
      if (window.R3D && (R3D.tier === "low" || R3D.quality === "low")) return false;
      if (document.body && document.body.classList.contains("r3d-low")) return false;
      return true;
    } catch (e) { return false; }
  }

  function ensureGL() {
    if (_gl) return _gl;
    try {
      const T = window.THREE_R3D;
      if (!T || !T.WebGLRenderer) return null;
      const canvas = document.createElement("canvas");
      canvas.width = 112; canvas.height = 112;
      const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      renderer.setSize(112, 112, false);
      const scene = new T.Scene();
      const cam = new T.PerspectiveCamera(34, 1, 0.1, 30);
      cam.position.set(0, 0.25, 3.3);
      cam.lookAt(0, 0, 0);
      const amb = new T.HemisphereLight(0xfff6e0, 0x2a3568, 1.35);
      const key = new T.DirectionalLight(0xfff0c8, 1.6);
      key.position.set(2.2, 3.0, 2.8);
      const rim = new T.DirectionalLight(0x88b4ff, 0.75);
      rim.position.set(-2.5, 1.2, -1.8);
      scene.add(amb, key, rim);
      _gl = { T, renderer, scene, cam, canvas };
      return _gl;
    } catch (e) { return null; }
  }

  function buildMesh(T, kind, id) {
    const g = new T.Group();
    const metal = (c, r, m) => new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.26 : r, metalness: m == null ? 0.72 : m });
    if (kind === "coin") {
      const disc = new T.Mesh(new T.CylinderGeometry(0.76, 0.76, 0.18, 28), metal(0xffc93c, 0.22, 0.78));
      disc.rotation.x = Math.PI / 2;
      const rim = new T.Mesh(new T.TorusGeometry(0.72, 0.08, 12, 28), metal(0xffe994, 0.18, 0.85));
      const star = new T.Mesh(new T.OctahedronGeometry(0.28, 0), metal(0xfff4c2, 0.16, 0.9));
      star.scale.set(1, 1, 0.45);
      g.add(disc, rim, star);
      g.rotation.set(0.18, -0.32, 0.08);
    } else if (kind === "feather") {
      const vane = new T.Mesh(new T.ConeGeometry(0.42, 1.45, 12), metal(0xffd257, 0.28, 0.65));
      vane.scale.set(1.0, 1.0, 0.24);
      const quill = new T.Mesh(new T.CylinderGeometry(0.04, 0.03, 1.7, 8), metal(0xfff6d8, 0.3, 0.3));
      quill.position.y = -0.15;
      g.add(vane, quill);
      g.rotation.set(0.12, 0.22, -0.52);
    } else if (kind === "trophy" || kind === "medal") {
      const col = id === "silver" ? 0xdbe6f6 : id === "bronze" ? 0xe0955a : 0xffcb3c;
      const cup = new T.Mesh(new T.CylinderGeometry(0.56, 0.34, 0.72, 20), metal(col, 0.2, 0.84));
      cup.position.y = 0.22;
      const stem = new T.Mesh(new T.CylinderGeometry(0.12, 0.16, 0.38, 14), metal(col, 0.24, 0.8));
      stem.position.y = -0.3;
      const base = new T.Mesh(new T.CylinderGeometry(0.44, 0.5, 0.22, 18), metal(0x2b3678, 0.4, 0.35));
      base.position.y = -0.58;
      const hL = new T.Mesh(new T.TorusGeometry(0.24, 0.055, 10, 18), metal(col, 0.2, 0.85));
      hL.position.set(-0.52, 0.24, 0);
      const hR = hL.clone(); hR.position.x = 0.52;
      g.add(cup, stem, base, hL, hR);
      g.rotation.set(0.12, -0.28, 0);
    } else if (kind === "gift") {
      const box = new T.Mesh(new T.BoxGeometry(1.05, 0.82, 1.05), metal(0xff6b4a, 0.34, 0.18));
      box.position.y = -0.12;
      const lid = new T.Mesh(new T.BoxGeometry(1.16, 0.24, 1.16), metal(0xff8466, 0.3, 0.2));
      lid.position.y = 0.38;
      const r1 = new T.Mesh(new T.BoxGeometry(0.22, 0.92, 1.1), metal(0xffd257, 0.22, 0.75));
      r1.position.y = -0.08;
      const r2 = new T.Mesh(new T.BoxGeometry(1.1, 0.92, 0.22), metal(0xffd257, 0.22, 0.75));
      r2.position.y = -0.08;
      const bow = new T.Mesh(new T.TorusKnotGeometry(0.2, 0.06, 28, 8, 2, 3), metal(0xffe68a, 0.2, 0.8));
      bow.position.y = 0.6;
      g.add(box, lid, r1, r2, bow);
      g.rotation.set(0.24, -0.45, 0);
    } else if (kind === "bird") {
      const body = new T.Mesh(new T.SphereGeometry(0.62, 18, 16), metal(0x3b6ee8, 0.32, 0.15));
      body.scale.set(1.08, 0.92, 0.96);
      const belly = new T.Mesh(new T.SphereGeometry(0.46, 16, 14), metal(0xfff4d6, 0.42, 0.05));
      belly.position.set(0.14, -0.16, 0.24);
      const beak = new T.Mesh(new T.ConeGeometry(0.18, 0.42, 12), metal(0xffa726, 0.3, 0.2));
      beak.rotation.z = -Math.PI / 2; beak.position.set(0.76, 0.04, 0.08);
      const wing = new T.Mesh(new T.SphereGeometry(0.36, 14, 12), metal(0x5288ff, 0.3, 0.2));
      wing.scale.set(1.1, 0.55, 0.45); wing.position.set(-0.06, 0.06, 0.54);
      g.add(body, belly, beak, wing);
      g.rotation.set(0.08, -0.25, 0.06);
    } else {
      // world / compass emblem
      const colMap = { meadow: 0x6dbe45, tropic: 0x2fbfaa, sunset: 0xff8a5a, winter: 0x8cbeff, magic: 0xbe82ff };
      const c = colMap[id] || 0xf4c24e;
      const orb = new T.Mesh(new T.IcosahedronGeometry(0.66, 1), metal(c, 0.28, 0.35));
      const ring = new T.Mesh(new T.TorusGeometry(0.84, 0.075, 10, 28), metal(0xffe694, 0.2, 0.85));
      ring.rotation.x = 1.1;
      g.add(orb, ring);
      g.rotation.set(0.2, -0.3, 0.15);
    }
    return g;
  }

  function snapshot3D(kind, id, size) {
    if (!can3D()) return null;
    const key = kind + ":" + (id || "") + ":" + size;
    if (CACHE[key]) return CACHE[key];
    const gl = ensureGL();
    if (!gl) return null;
    try {
      const px = Math.max(32, Math.min(112, Math.round(size * 2)));
      gl.renderer.setSize(px, px, false);
      const mesh = buildMesh(gl.T, kind, id);
      gl.scene.add(mesh);
      gl.renderer.render(gl.scene, gl.cam);
      const url = gl.canvas.toDataURL("image/png");
      gl.scene.remove(mesh);
      mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      if (url && url.length > 64) { CACHE[key] = url; return url; }
    } catch (e) {}
    return null;
  }

  function fallbackSvg(kind, id, size) {
    const s = size || 20;
    const wrap = body => '<svg class="r3d-ico r3d-ico-svg" width="' + s + '" height="' + s + '" viewBox="0 0 32 32" aria-hidden="true" style="width:' + s + 'px;height:' + s + 'px;vertical-align:-0.18em;flex:none;display:inline-block">' + body + "</svg>";
    if (kind === "coin") {
      return wrap('<defs><radialGradient id="rcg" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#fff5b8"/><stop offset="55%" stop-color="#ffc83b"/><stop offset="100%" stop-color="#b8720a"/></radialGradient></defs><circle cx="16" cy="16" r="13.5" fill="url(#rcg)" stroke="#1a1433" stroke-width="2"/><circle cx="16" cy="16" r="9.5" fill="none" stroke="#fff2b0" stroke-width="1.4" opacity=".8"/><path d="M16 9.5l2 4.3 4.6.6-3.4 3.2.8 4.6L16 20l-4 2.2.8-4.6-3.4-3.2 4.6-.6z" fill="#fff7d1"/>');
    }
    if (kind === "feather") {
      return wrap('<defs><linearGradient id="rfg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff4b8"/><stop offset="55%" stop-color="#ffb830"/><stop offset="100%" stop-color="#b85d0a"/></linearGradient></defs><path d="M25 5C18 6 11 12 9 20l-2.5 5.5 2 1.2L11 22c7-1 14-7 15-15z" fill="url(#rfg)" stroke="#1a1433" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.5 23.5L22 9" stroke="#fff9de" stroke-width="1.6" stroke-linecap="round"/>');
    }
    if (kind === "bird") {
      return wrap('<defs><linearGradient id="rbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#69a0ff"/><stop offset="100%" stop-color="#2848b8"/></linearGradient></defs><ellipse cx="15" cy="17" rx="10" ry="8.5" fill="url(#rbg)" stroke="#1a1433" stroke-width="2"/><ellipse cx="16" cy="20" rx="6.5" ry="4.5" fill="#fff4d6"/><path d="M24 14l5.5 2.2L24 19z" fill="#ffa726" stroke="#1a1433" stroke-width="1.6" stroke-linejoin="round"/><circle cx="19" cy="13.5" r="2.2" fill="#fff"/><circle cx="19.6" cy="13.5" r="1.1" fill="#1a1433"/>');
    }
    if (kind === "gift") {
      return wrap('<rect x="5" y="13" width="22" height="14" rx="3" fill="#ff6b4a" stroke="#1a1433" stroke-width="2"/><rect x="4" y="9" width="24" height="5.5" rx="2" fill="#ff8a6b" stroke="#1a1433" stroke-width="2"/><rect x="14" y="9" width="4" height="18" fill="#ffd257"/><path d="M16 9c-3-4.5-7-3.5-6-1s4 2 6 1c2 1 5 1.5 6-1s-3-3.5-6 1z" fill="#ffe68a" stroke="#1a1433" stroke-width="1.5"/>');
    }
    if (kind === "trophy" || kind === "medal") {
      const top = id === "silver" ? "#eef5ff" : id === "bronze" ? "#f4b17a" : "#fff0a6";
      const bot = id === "silver" ? "#8fa6c9" : id === "bronze" ? "#a65722" : "#d98b16";
      return wrap('<defs><linearGradient id="rtg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="' + top + '"/><stop offset="100%" stop-color="' + bot + '"/></linearGradient></defs><path d="M9 6h14v7c0 4.5-3 7.5-7 7.5S9 17.5 9 13V6z" fill="url(#rtg)" stroke="#1a1433" stroke-width="2"/><path d="M9 8H5.5c0 4 1.5 6 3.5 6M23 8h3.5c0 4-1.5 6-3.5 6" fill="none" stroke="' + bot + '" stroke-width="2.4" stroke-linecap="round"/><rect x="14" y="20.5" width="4" height="4" fill="' + bot + '"/><rect x="10" y="24.5" width="12" height="3.5" rx="1.5" fill="#26306e" stroke="#1a1433" stroke-width="1.6"/>');
    }
    const c = ({ meadow: "#6dbe45", tropic: "#2fbfaa", sunset: "#ff8a5a", winter: "#8cbeff", magic: "#be82ff" })[id] || "#f4c24e";
    return wrap('<circle cx="16" cy="16" r="11" fill="' + c + '" stroke="#1a1433" stroke-width="2"/><ellipse cx="16" cy="16" rx="13.5" ry="5" transform="rotate(-24 16 16)" fill="none" stroke="#ffe694" stroke-width="2"/>');
  }

  function iconHtml(kind, id, size) {
    const s = size || 20;
    const url = snapshot3D(kind, id, s);
    if (url) {
      return '<img class="r3d-ico" src="' + url + '" width="' + s + '" height="' + s + '" alt="" aria-hidden="true" style="width:' + s + 'px;height:' + s + 'px;vertical-align:-0.18em;flex:none;display:inline-block;object-fit:contain">';
    }
    return fallbackSvg(kind, id, s);
  }

  const EMOJI_RE = /^[s ]*(?:🪙|🐤|🏆|🥇|🥈|🥉|🎁|🪶|🌿|🌺|🌅|❄️?|✨|🔥|⚡|⭐|🎯|🧭|👑|🎉)[️s ]*/u;

  function mount(el, opts) {
    if (!el || !opts || !opts.kind) return false;
    const kind = opts.kind, id = opts.id || "", size = opts.size || 20;
    const sig = kind + ":" + id + ":" + size;
    // Detect medal tier from raw emoji if present
    const raw = (el.textContent || "").trim();
    let effId = id;
    if (kind === "medal" || kind === "trophy") {
      if (raw.includes("🥈")) effId = "silver";
      else if (raw.includes("🥉")) effId = "bronze";
      else if (raw.includes("🥇") || raw.includes("🏆")) effId = "gold";
    }
    // Strip leading emoji text node without wiping other child elements
    const first = el.firstChild;
    if (first && first.nodeType === 3) {
      const cleaned = first.nodeValue.replace(EMOJI_RE, "");
      if (cleaned !== first.nodeValue) first.nodeValue = cleaned;
    }
    const existing = el.querySelector(":scope > .r3d-ico");
    if (existing && el.dataset.r3dIco === sig + ":" + effId) return true;
    if (existing) existing.remove();
    const wrap = document.createElement("span");
    wrap.innerHTML = iconHtml(kind, effId, size);
    const node = wrap.firstElementChild;
    if (node) {
      el.insertBefore(node, el.firstChild);
      el.dataset.r3dIco = sig + ":" + effId;
      return true;
    }
    return false;
  }

  const TARGETS = [
    ["#featherPill", { kind: "coin", size: 20 }],
    ["#readyBtn", { kind: "bird", size: 24 }],
    ["#dailyClaimBtn", { kind: "gift", size: 24 }],
    ["#dailyTitle", { kind: "gift", size: 32 }],
    ["#clearRewardSlot", { kind: "gift", size: 28 }],
    ["#medal", { kind: "medal", size: 56 }],
    ["#medalClear", { kind: "trophy", size: 48 }],
  ];

  function mountAll() {
    for (const [sel, opts] of TARGETS) {
      const el = document.querySelector(sel);
      if (el) mount(el, opts);
    }
    document.querySelectorAll(".worldTag").forEach(el => {
      const txt = (el.textContent || "").trim();
      if (!txt || /🪶/.test(txt)) {
        mount(el, { kind: "feather", size: 20 });
      }
    });
  }

  function observeTargets() {
    if (typeof MutationObserver === "undefined") return;
    let scheduled = false;
    const kick = () => {
      if (scheduled) return;
      scheduled = true;
      queueMicrotask(() => { scheduled = false; mountAll(); });
    };
    const obs = new MutationObserver(kick);
    for (const [sel] of TARGETS) {
      const el = document.querySelector(sel);
      if (el) obs.observe(el, { childList: true, characterData: true, subtree: false });
    }
  }

  window.R3D_ICONS = Object.freeze({ mount, iconHtml, mountAll });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { mountAll(); observeTargets(); });
  } else {
    mountAll(); observeTargets();
  }
})();
