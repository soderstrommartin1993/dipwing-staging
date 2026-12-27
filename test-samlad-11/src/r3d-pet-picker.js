/* Dipwing — src/r3d-pet-picker.js
   Premium Ateljé pet picker, loaded ONLY with ?pets=1 (see 72-render3d.js). Presentation + save
   of the equipped companion. Never touches S/sim, never writes any key except via PetEquip.write
   (pfb_pet_equipped_v1). No purchases, no prices. */
(function () {
  "use strict";
  if (typeof window === "undefined" || !/[?&]pets=1\b/.test(location.search)) return;

  const T = (k, v) => { try { return window.I18N ? I18N.t(k, v) : k; } catch (e) { return k; } };
  const IDS = (window.PetEquip && PetEquip.IDS) || ["seglarunge", "ugglunge", "molntuss"];

  const CSS = `
#atelierOv{position:fixed;inset:0;z-index:80;display:flex;flex-direction:column;justify-content:flex-end;background:linear-gradient(180deg,rgba(8,12,36,.28) 0%,rgba(8,12,36,.55) 28%,rgba(10,14,40,.78) 100%);padding:env(safe-area-inset-top,0px) 12px calc(12px + env(safe-area-inset-bottom,0px));box-sizing:border-box;pointer-events:auto;touch-action:manipulation;}
/* feedback1: the shared .overlay class sets pointer-events:none (only .card re-enables it). The panel is not a .card, so every tap fell through to Hem. */
#atelierOv .dwa-panel,#atelierOv button{pointer-events:auto;}
#atelierOv[hidden]{display:none !important;}
#atelierOv .dwa-panel{position:relative;max-height:min(78vh,720px);display:flex;flex-direction:column;border-radius:24px;background:linear-gradient(165deg,rgba(28,38,92,.94),rgba(12,16,48,.97));border:2px solid #e8c36a;box-shadow:0 8px 0 rgba(8,10,30,.85),0 18px 36px rgba(5,8,28,.5),inset 0 1px 0 rgba(255,236,170,.4);color:#fff6e8;overflow:hidden;font-family:Nunito,system-ui,sans-serif;}
#atelierOv .dwa-head{display:flex;align-items:flex-start;gap:10px;padding:12px 12px 8px;flex-shrink:0;}
#atelierOv .dwa-titles{flex:1;min-width:0;}
#atelierOv .dwa-titles h1{margin:0;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:28px;line-height:1;color:#fff6e8;letter-spacing:0;}
#atelierOv .dwa-titles p{margin:6px 0 0;font-size:12px;line-height:1.35;color:#d9c9a0;}
#atelierOv .dwa-x{flex-shrink:0;width:44px;height:44px;border-radius:16px;border:2px solid #e8c36a;background:linear-gradient(180deg,rgba(50,60,120,.9),rgba(18,22,60,.95));color:#fff6e8;font-size:22px;cursor:pointer;box-shadow:0 3px 0 rgba(8,10,30,.85),inset 0 1px 0 rgba(255,236,170,.35);}
#atelierOv .dwa-x:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(8,10,30,.85);}
#atelierOv .dwa-list{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 12px 14px;display:flex;flex-direction:column;gap:8px;}
#atelierOv .dwa-card{display:grid;grid-template-columns:72px 1fr;grid-template-rows:auto auto;gap:2px 10px;align-items:center;padding:8px 10px 10px;border-radius:18px;border:2px solid rgba(232,195,106,.45);background:linear-gradient(165deg,rgba(36,48,110,.8),rgba(16,20,56,.9));color:inherit;text-align:left;box-shadow:inset 0 1px 0 rgba(255,236,170,.18);min-height:72px;}
#atelierOv .dwa-card[data-sel="1"]{border-color:#e8c36a;box-shadow:0 0 0 1px #e8c36a,0 0 16px rgba(255,196,80,.35),inset 0 1px 0 rgba(255,236,170,.35);}
#atelierOv .dwa-card[data-locked="1"]{opacity:.78;border-style:dashed;border-color:rgba(232,195,106,.32);}
#atelierOv .dwa-art{grid-row:1 / span 2;width:72px;height:72px;border-radius:16px;background:radial-gradient(circle at 50% 40%,#2a3a7a,#141a40);box-shadow:inset 0 0 0 1.5px rgba(232,195,106,.35);display:flex;align-items:center;justify-content:center;overflow:hidden;}
#atelierOv .dwa-art svg{width:64px;height:64px;}
#atelierOv .dwa-meta{grid-column:2;min-width:0;}
#atelierOv .dwa-name{display:flex;align-items:center;gap:6px;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:18px;line-height:1.1;}
#atelierOv .dwa-pill{font-family:Nunito,system-ui,sans-serif;font-weight:800;font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:#1A1433;background:linear-gradient(180deg,#ffe58a,#e8c36a);border-radius:999px;padding:2px 7px;}
#atelierOv .dwa-lock{font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:#e8c36a;}
#atelierOv .dwa-desc{margin:3px 0 0;font-size:12px;line-height:1.35;color:#d9c9a0;}
#atelierOv .dwa-actions{grid-column:2;display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;}
#atelierOv .dwa-btn{min-height:44px;min-width:44px;padding:0 14px;border-radius:14px;border:2px solid #1A1433;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:15px;cursor:pointer;color:#1A1433;background:linear-gradient(180deg,#ffe58a,#e0a42a);box-shadow:0 3px 0 #1A1433;}
#atelierOv .dwa-btn:active{transform:translateY(2px);box-shadow:0 1px 0 #1A1433;}
#atelierOv .dwa-btn[disabled]{background:#4a5070;color:#c8c0b0;border-style:dashed;box-shadow:none;cursor:default;transform:none;}
#atelierOv .dwa-btn.ghost{background:transparent;color:#fff6e8;border-color:#e8c36a;box-shadow:0 3px 0 rgba(8,10,30,.7);}
#atelierOv .dwa-foot{flex-shrink:0;display:flex;justify-content:center;padding:4px 12px 12px;}
#atelierOv .dwa-back{min-width:160px;}
#atelierOv .dwa-wide{display:flex;align-items:center;gap:12px;width:100%;min-height:54px;margin:0;padding:6px 16px 6px 12px;border-radius:20px;cursor:pointer;text-align:left;color:var(--m2-cream,#fff6e8);background:linear-gradient(165deg,rgba(40,49,110,.94),rgba(16,21,56,.96));border:2px solid var(--m2-gold,#e8c36a);box-shadow:0 4px 0 rgba(8,10,30,.85),0 10px 20px rgba(5,8,28,.4),inset 0 1px 0 rgba(255,236,170,.42),inset 0 -8px 14px rgba(0,0,0,.26);font:inherit;}
#atelierOv-entry.dwa-wide .dwa-wicon{width:36px;height:36px;flex-shrink:0;display:flex;}
#atelierOv-entry.dwa-wide .dwa-wtitle{display:block;font-family:"Baloo 2",Nunito,system-ui,sans-serif;font-weight:800;font-size:15px;line-height:1.1;}
#atelierOv-entry.dwa-wide .dwa-wsub{display:block;font-size:11px;color:#d9c9a0;margin-top:1px;}
body.id-v1 #menuOv #menuCard.dw2 .dw2-wides.dwa-split{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
@media (max-height:620px){
  #atelierOv .dwa-panel{max-height:86vh;}
  #atelierOv .dwa-titles h1{font-size:22px;}
  #atelierOv .dwa-art{width:60px;height:60px;}
  #atelierOv .dwa-art svg{width:54px;height:54px;}
  #atelierOv .dwa-card{grid-template-columns:60px 1fr;padding:6px 8px 8px;}
}
@media (prefers-reduced-motion:reduce){
  #atelierOv .dwa-bob,#atelierOv .dwa-flap,#atelierOv .dwa-blink{transform-box:fill-box;transform-origin:center;animation:dwa-blink 3.4s ease-in-out infinite;}
#atelierOv .dwa-glow{animation:none !important;}
}
@keyframes dwa-bob{from{transform:translateY(2px)}to{transform:translateY(-2px)}}
@keyframes dwa-flap{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
@keyframes dwa-blink{0%,88%,100%{transform:scaleY(1)}93%{transform:scaleY(.1)}}
@keyframes dwa-glow{from{opacity:.55}to{opacity:1}}
#atelierOv .dwa-bob{animation:dwa-bob 1.2s ease-in-out infinite alternate;}
#atelierOv .dwa-flap{transform-box:fill-box;transform-origin:center;animation:dwa-flap .28s ease-in-out infinite;}
#atelierOv .dwa-blink{transform-box:fill-box;transform-origin:center;animation:dwa-blink 3.4s ease-in-out infinite;}
#atelierOv .dwa-glow{animation:dwa-glow 1s ease-in-out infinite alternate;}
`;

  function art(id) {
    if (id === null) {
      return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="22" fill="none" stroke="#e8c36a" stroke-width="2.2" stroke-dasharray="4 4"/><path d="M22 40c3-8 17-8 20 0" fill="none" stroke="#d9c9a0" stroke-width="2" stroke-linecap="round"/><circle cx="32" cy="26" r="5" fill="none" stroke="#d9c9a0" stroke-width="2"/></svg>`;
    }
    if (id === "seglarunge") { // baby swift: mini Tornis, no scarf; eager wing flaps
      return `<svg viewBox="0 0 64 64" aria-hidden="true"><g class="dwa-bob">
        <ellipse cx="29" cy="38" rx="17" ry="13" fill="#3B4CC0" stroke="#1A1433" stroke-width="1.8"/>
        <ellipse cx="32" cy="43" rx="10" ry="6.5" fill="#FFF1DC"/>
        <path d="M13 36l-8-3M13 40l-8 3" stroke="#232B7A" stroke-width="3" stroke-linecap="round"/>
        <circle cx="42" cy="26" r="11" fill="#4F63E0" stroke="#1A1433" stroke-width="1.8"/>
        <path d="M36 16l-2-6M42 15l1-6M47 17l4-5" stroke="#4F63E0" stroke-width="3" stroke-linecap="round"/>
        <circle cx="45" cy="25" r="4.4" fill="#fff" stroke="#1A1433" stroke-width="1"/><circle cx="46.2" cy="25.4" r="2.4" fill="#1A1433"/><circle cx="47" cy="24.3" r=".9" fill="#fff"/>
        <ellipse cx="40" cy="31" rx="2.6" ry="1.6" fill="#FF8A70" opacity=".8"/>
        <path d="M52 26l8 3-8 3z" fill="#FFB830" stroke="#1A1433" stroke-width="1.2" stroke-linejoin="round"/>
        <ellipse class="dwa-flap" cx="27" cy="30" rx="8" ry="13" fill="#232B7A" stroke="#1A1433" stroke-width="1.6"/>
      </g></svg>`;
    }
    if (id === "ugglunge") { // owlet with big amber eyes that blink
      return `<svg viewBox="0 0 64 64" aria-hidden="true"><g class="dwa-bob">
        <path d="M14 22l-3-12 11 6zM50 22l3-12-11 6z" fill="#6B4224" stroke="#1A1433" stroke-width="1.6" stroke-linejoin="round"/>
        <ellipse cx="32" cy="38" rx="19" ry="19" fill="#8A5A34" stroke="#1A1433" stroke-width="1.8"/>
        <ellipse cx="32" cy="44" rx="11" ry="12" fill="#F1DCB4"/>
        <path d="M27 42l2 2 2-2M33 42l2 2 2-2M30 48l2 2 2-2" fill="none" stroke="#8A5A34" stroke-width="1.3" stroke-linecap="round"/>
        <ellipse cx="32" cy="28" rx="17" ry="12" fill="#E8C79A"/>
        <g class="dwa-blink"><circle cx="24" cy="28" r="7" fill="#fff" stroke="#1A1433" stroke-width="1.2"/><circle cx="40" cy="28" r="7" fill="#fff" stroke="#1A1433" stroke-width="1.2"/>
        <circle cx="24" cy="28.5" r="4.4" fill="#F2B233"/><circle cx="40" cy="28.5" r="4.4" fill="#F2B233"/><circle cx="24" cy="28.8" r="2.3" fill="#1A1433"/><circle cx="40" cy="28.8" r="2.3" fill="#1A1433"/>
        <circle cx="22.8" cy="26.6" r="1" fill="#fff"/><circle cx="38.8" cy="26.6" r="1" fill="#fff"/></g>
        <path d="M29.5 33.5l2.5 4 2.5-4z" fill="#F2A230" stroke="#1A1433" stroke-width="1.1" stroke-linejoin="round"/>
        <ellipse cx="22" cy="56" rx="4" ry="2.2" fill="#F2A230"/><ellipse cx="42" cy="56" rx="4" ry="2.2" fill="#F2A230"/>
      </g></svg>`;
    }
    return `<svg viewBox="0 0 64 64" aria-hidden="true"><g class="dwa-bob"> <!-- molntuss: cloud puff with a face -->
      <g fill="#FFFFFF" stroke="#1A1433" stroke-width="1.8">
        <circle cx="19" cy="38" r="11"/><circle cx="45" cy="38" r="11"/><circle cx="25" cy="26" r="11"/><circle cx="40" cy="25" r="12"/><ellipse cx="32" cy="42" rx="17" ry="10"/>
      </g>
      <g fill="#FFFFFF"><circle cx="19" cy="38" r="9.6"/><circle cx="45" cy="38" r="9.6"/><circle cx="25" cy="26" r="9.6"/><circle cx="40" cy="25" r="10.6"/><ellipse cx="32" cy="42" rx="15.6" ry="8.6"/></g>
      <ellipse cx="32" cy="47" rx="14" ry="4.4" fill="#CFE0FF"/>
      <ellipse cx="25" cy="36" rx="2.2" ry="3.2" fill="#1A1433"/><ellipse cx="39" cy="36" rx="2.2" ry="3.2" fill="#1A1433"/><circle cx="24.4" cy="34.8" r=".8" fill="#fff"/><circle cx="38.4" cy="34.8" r=".8" fill="#fff"/>
      <ellipse cx="20" cy="41" rx="3" ry="1.8" fill="#FFA8B8"/><ellipse cx="44" cy="41" rx="3" ry="1.8" fill="#FFA8B8"/>
      <path d="M28 42q4 3.6 8 0" fill="none" stroke="#1A1433" stroke-width="1.6" stroke-linecap="round"/>
      <g class="dwa-glow" fill="#9FD8FF"><circle cx="22" cy="55" r="1.6"/><circle cx="32" cy="58" r="1.4"/><circle cx="42" cy="55" r="1.6"/></g>
    </g></svg>`;
  }

  function pawIcon() {
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="30" rx="10" ry="8.2" fill="#e8c36a" stroke="#1A1433" stroke-width="2"/><circle cx="12.5" cy="18.5" r="4.2" fill="#e8c36a" stroke="#1A1433" stroke-width="2"/><circle cx="20" cy="13.2" r="4.2" fill="#e8c36a" stroke="#1A1433" stroke-width="2"/><circle cx="28.4" cy="13.2" r="4.2" fill="#e8c36a" stroke="#1A1433" stroke-width="2"/><circle cx="35.6" cy="18.5" r="4.2" fill="#e8c36a" stroke="#1A1433" stroke-width="2"/></svg>`;
  }

  let ov, list, entry, browse = undefined; // undefined = no in-memory preview

  function equippedId() { try { return window.PetEquip ? PetEquip.read().id : "seglarunge"; } catch (e) { return "seglarunge"; } }
  function unlocked(id) { try { return window.PetEquip ? PetEquip.isUnlocked(id) : id === "seglarunge" || id == null; } catch (e) { return id === "seglarunge" || id == null; } }
  function soundOn() { try { return !(window.GapsPrefs && GapsPrefs.get("petSound") === false); } catch (e) { return true; } }

  function applyPreview(id) {
    browse = id;
    try { if (window.R3D_KRYP && R3D_KRYP.preview) R3D_KRYP.preview(id); } catch (e) {}
  }
  function clearPreview() {
    browse = undefined;
    try { if (window.R3D_KRYP && R3D_KRYP.preview) R3D_KRYP.preview(); } catch (e) {}
  }

  function playPreview(id) {
    if (id == null || !soundOn()) return;
    try { if (window.R3D_KRYP && R3D_KRYP.previewSound) R3D_KRYP.previewSound(id); } catch (e) {}
  }

  function recName(id) { return id == null ? "atelier_none" : "pet_" + id + "_name"; }
  function recDesc(id) { return id == null ? "atelier_none_desc" : "pet_" + id + "_desc"; }
  function recEarn(id) { return id == null ? "" : "pet_" + id + "_earn"; }

  function renderList() {
    if (!list) return;
    const eq = equippedId();
    const sel = browse !== undefined ? browse : eq;
    const rows = [null].concat(IDS);
    list.innerHTML = "";
    for (const id of rows) {
      const lock = !unlocked(id);
      const on = eq === id;
      const card = document.createElement("div");
      card.className = "dwa-card";
      card.setAttribute("data-pet", id == null ? "none" : id);
      card.setAttribute("data-sel", sel === id ? "1" : "0");
      card.setAttribute("data-locked", lock ? "1" : "0");
      const artW = document.createElement("div"); artW.className = "dwa-art"; artW.innerHTML = art(id);
      const meta = document.createElement("div"); meta.className = "dwa-meta";
      const name = document.createElement("div"); name.className = "dwa-name";
      const nm = document.createElement("span"); nm.textContent = T(recName(id)); name.appendChild(nm);
      if (on) { const p = document.createElement("span"); p.className = "dwa-pill"; p.textContent = T("atelier_equipped"); name.appendChild(p); }
      else if (lock) { const p = document.createElement("span"); p.className = "dwa-lock"; p.textContent = T("atelier_locked"); name.appendChild(p); }
      const desc = document.createElement("p"); desc.className = "dwa-desc";
      if (lock && id && window.PetEquip && typeof PetEquip.albumProgress === "function") {
        const prog = PetEquip.albumProgress(id);
        desc.textContent = prog ? (document.documentElement.lang === "en" ? prog.textEn : prog.textSv) : T(recEarn(id));
      } else {
        desc.textContent = lock && id ? T(recEarn(id)) : T(recDesc(id));
      }
      meta.appendChild(name); meta.appendChild(desc);
      const actions = document.createElement("div"); actions.className = "dwa-actions";
      if (!lock) {
        const b = document.createElement("button"); b.type = "button"; b.className = "dwa-btn";
        b.setAttribute("data-act", on ? "unequip" : "equip");
        b.textContent = on ? (id == null ? T("atelier_equipped") : T("atelier_unequip")) : T("atelier_equip");
        if (on && id == null) b.disabled = true;
        b.addEventListener("click", ev => { ev.stopPropagation(); choose(id, on && id != null); });
        actions.appendChild(b);
        if (id && soundOn()) {
          const s = document.createElement("button"); s.type = "button"; s.className = "dwa-btn ghost";
          s.setAttribute("data-act", "sound"); s.textContent = T("atelier_sound");
          s.addEventListener("click", ev => { ev.stopPropagation(); applyPreview(id); playPreview(id); renderList(); });
          actions.appendChild(s);
        }
      }
      card.appendChild(artW); card.appendChild(meta); card.appendChild(actions);
      card.addEventListener("click", () => { if (!lock) { applyPreview(id); if (id && soundOn()) playPreview(id); } renderList(); });
      list.appendChild(card);
    }
    try { if (window.DW_COLLECT_UI) DW_COLLECT_UI.atelier(list, renderList); } catch (e) {} // event-collect: ladder cosmetics (equip with real taps)
  }

  function choose(id, unequip) {
    if (!unlocked(unequip ? null : id)) return;
    const next = unequip ? null : id;
    if (!window.PetEquip) return;
    const r = PetEquip.write(next);
    if (!r.ok) return;
    clearPreview();
    try { if (window.R3D_KRYP && R3D_KRYP.reloadEquip) R3D_KRYP.reloadEquip(); } catch (e) {}
    try { if (window.AudioFX) AudioFX.click(); } catch (e) {}
    renderList();
  }

  function open() {
    if (!ov) return;
    syncLang();
    ov.hidden = false;
    ov.removeAttribute("hidden");
    try { if (window.AudioFX) AudioFX.click(); } catch (e) {}
    applyPreview(equippedId());
    renderList();
    const x = ov.querySelector(".dwa-x"); if (x) x.focus();
  }
  function close() {
    if (!ov) return;
    ov.hidden = true;
    clearPreview();
    try { if (window.AudioFX) AudioFX.click(); } catch (e) {}
  }

  function mountOverlay() {
    if (ov && ov.isConnected) return ov;
    if (!document.getElementById("dwaPetCss")) {
      const st = document.createElement("style"); st.id = "dwaPetCss"; st.textContent = CSS; document.head.appendChild(st);
    }
    ov = document.createElement("div");
    ov.className = "overlay"; ov.id = "atelierOv"; ov.hidden = true;
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "atelierTitle");
    ov.innerHTML = `<div class="dwa-panel"><div class="dwa-head"><div class="dwa-titles"><h1 id="atelierTitle"></h1><p id="atelierSub"></p></div><button type="button" class="dwa-x" data-atelier-close="1" aria-label="">✕</button></div><div class="dwa-list" id="atelierList"></div><div class="dwa-foot"><button type="button" class="dwa-btn ghost dwa-back" data-atelier-close="1"></button></div></div>`;
    document.body.appendChild(ov);
    list = ov.querySelector("#atelierList");
    ov.querySelector("#atelierTitle").textContent = T("atelier_title");
    ov.querySelector("#atelierSub").textContent = T("atelier_sub");
    const x = ov.querySelector(".dwa-x"); x.setAttribute("aria-label", T("atelier_close"));
    x.addEventListener("click", ev => { ev.stopPropagation(); close(); });
    const bk = ov.querySelector(".dwa-back"); bk.textContent = T("atelier_back"); bk.addEventListener("click", ev => { ev.stopPropagation(); close(); });
    ov.addEventListener("click", e => { if (e.target === ov) close(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && ov && !ov.hidden) close(); });
    return ov;
  }

  function mountEntry() {
    if (entry && entry.isConnected) return entry;
    const host = document.querySelector("#menuOv .dw2-wides");
    if (!host) return null;
    entry = document.createElement("button");
    entry.type = "button";
    entry.id = "atelierOv-entry";
    entry.className = "dwa-wide";
    entry.setAttribute("data-dwv2", "1");
    entry.setAttribute("aria-haspopup", "dialog");
    entry.innerHTML = `<span class="dwa-wicon" aria-hidden="true">${pawIcon()}</span><span class="dwa-wtxt"><b class="dwa-wtitle"></b><small class="dwa-wsub"></small></span>`;
    entry.querySelector(".dwa-wtitle").textContent = T("atelier_entry");
    entry.querySelector(".dwa-wsub").textContent = T("atelier_entry_sub");
    entry.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); open(); });
    host.appendChild(entry);
    host.classList.add("dwa-split");
    return entry;
  }

  function mountClosetLink() {
    const tabs = document.getElementById("closetTabs");
    if (!tabs || document.getElementById("atelierClosetBtn")) return;
    const b = document.createElement("button");
    b.type = "button"; b.id = "atelierClosetBtn"; b.className = "ctab";
    b.textContent = T("atelier_entry");
    b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation();
      try { const ovb = document.getElementById("birdsOv"); if (ovb) ovb.hidden = true; } catch (e) {}
      open();
    });
    tabs.appendChild(b);
  }

  function syncLang() {
    if (entry) {
      const t = entry.querySelector(".dwa-wtitle"), s = entry.querySelector(".dwa-wsub");
      if (t) t.textContent = T("atelier_entry");
      if (s) s.textContent = T("atelier_entry_sub");
    }
    const cb = document.getElementById("atelierClosetBtn"); if (cb) cb.textContent = T("atelier_entry");
    if (ov) {
      const h = ov.querySelector("#atelierTitle"), p = ov.querySelector("#atelierSub"), x = ov.querySelector(".dwa-x");
      if (h) h.textContent = T("atelier_title");
      if (p) p.textContent = T("atelier_sub");
      if (x) x.setAttribute("aria-label", T("atelier_close"));
      const bk = ov.querySelector(".dwa-back"); if (bk) bk.textContent = T("atelier_back");
      if (!ov.hidden) renderList();
    }
  }

  function boot() {
    try {
      mountOverlay();
      mountEntry();
      mountClosetLink();
      syncLang();
    } catch (e) { try { console.warn("atelier-picker", e); } catch (e2) {} }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.addEventListener("load", boot);
  const mo = new MutationObserver(() => { if (!entry || !entry.isConnected) mountEntry(); mountClosetLink(); });
  if (document.body) mo.observe(document.body, { childList: true, subtree: true });

  window.PetPicker = { open, close, render: renderList, boot };
})();
