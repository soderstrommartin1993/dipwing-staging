/* Dipwing — src/utrustning.js
   Utrustning, inventory och drops anpassat till Dipwing (Martin t765u–t775u). Lokalt, ej publicerat.
   - Platser: Huvud, Halsduk, Vingar, Kropp, Svans, Följeslagare, Amulett, Relik (från RPG-prototypen).
   - Följeslagare = Seglarunge / Ugglunge / Molntuss. Kryp blir aldrig husdjur.
   - Gear ändrar utseendet. Vissa gear lyser eller gnistrar (bara kosmetiskt).
   - Funktion runt flygningen: Amulett drar kryp mot fågeln (bara krypens presentationslager).
     Relik ger lite mer DNA-material från uppätna kryp — kopplat till krypmaterialets lager (creeps.js, samma nyckel pfb_creeps_material_v1).
   - Ingen sköld, inga lättare hinder, ingen ändrad flygfysik, inga träffytor ändras.
   - Allt tjänas i spelet. Inget kan köpas. Inga betalda slumpdrops. Inga skjutande fiender, ingen handel.
   - Egen slump (Math.random) — rör aldrig spelets seedade RNG, Director eller sim-core. */
(function () {
  "use strict";
  var KEY = "pfb_utrustning_v1";
  var CAP = 24;
  var isEn = function () { try { return !!(window.I18N && I18N.lang === "en"); } catch (e) { return false; } };
  var t = function (sv, en) { return isEn() ? en : sv; };
  var pct = function (p) { if (p > 0 && p < 0.001) return isEn() ? "<0.1 %" : "<0,1 %"; var v = Math.round(p * 1000) / 10; return String(v).replace(".", isEn() ? "." : ",") + " %"; };

  var SLOTS = [
    { id: "huvud", sv: "Huvud", en: "Head" },
    { id: "halsduk", sv: "Halsduk", en: "Scarf" },
    { id: "vingar", sv: "Vingar", en: "Wings" },
    { id: "kropp", sv: "Kropp", en: "Body" },
    { id: "svans", sv: "Svans", en: "Tail" },
    { id: "foljeslagare", sv: "Följeslagare", en: "Companion" },
    { id: "amulett", sv: "Amulett", en: "Amulet" },
    { id: "relik", sv: "Relik", en: "Relic" }
  ];
  var RARITY = {
    vanlig:   { sv: "Vanlig",   en: "Common", col: "#c9ceda", glow: 0 },
    magisk:   { sv: "Magisk",   en: "Magic",  col: "#6fd38a", glow: 1 },
    sallsynt: { sv: "Sällsynt", en: "Rare",   col: "#5aa9ff", glow: 2 },
    unik:     { sv: "Unik",     en: "Unique", col: "#ff9a3c", glow: 3 }
  };
  var RORDER = ["vanlig", "magisk", "sallsynt", "unik"];

  /* Droppkällor: chans att något föremål droppar, och hur droppet fördelas på raritet. */
  var SOURCES = {
    kryp:    { sv: "Uppätet kryp", en: "Eaten critter", chance: 0.06, rar: { vanlig: 0.75, magisk: 0.20, sallsynt: 0.045, unik: 0.005 } },
    gyllene: { sv: "Uppätet gyllene kryp", en: "Eaten golden critter", chance: 0.25, rar: { vanlig: 0.40, magisk: 0.40, sallsynt: 0.17, unik: 0.03 } },
    bana:    { sv: "Avklarad bana", en: "Cleared level", chance: 0.30, rar: { vanlig: 0.55, magisk: 0.32, sallsynt: 0.11, unik: 0.02 } },
    boss:    { sv: "Besegrad boss", en: "Defeated boss", chance: 1.00, rar: { vanlig: 0.10, magisk: 0.45, sallsynt: 0.35, unik: 0.10 } }
  };
  var SORDER = ["kryp", "gyllene", "bana", "boss"];

  /* fx: kosmetisk effekt. pull: krypdragningsradie i px (0 = ingen). dna: extra DNA-material (andel, läggs till krypmaterialets lager av creeps.js). */
  var ITEMS = [
    { id: "flygargoggles", slot: "huvud", r: "vanlig", sv: "Flygargoggles", en: "Pilot goggles", look: "goggles" },
    { id: "fjaderkrona", slot: "huvud", r: "sallsynt", sv: "Fjäderkrona", en: "Feather crown", look: "crown", fx: "glow" },
    { id: "molnhalsduk", slot: "halsduk", r: "vanlig", sv: "Molnhalsduk", en: "Cloud scarf", look: "scarf", col: "#dbeafe" },
    { id: "glodhalsduk", slot: "halsduk", r: "magisk", sv: "Glödhalsduk", en: "Ember scarf", look: "scarf", col: "#ff8a4c", fx: "spark" },
    { id: "vindvingar", slot: "vingar", r: "vanlig", sv: "Vindvingar", en: "Wind wings", look: "wingtips", col: "#bfe3ff" },
    { id: "glodvingar", slot: "vingar", r: "sallsynt", sv: "Glödvingar", en: "Ember wings", look: "wingtips", col: "#ffb347", fx: "glow" },
    { id: "dunvast", slot: "kropp", r: "vanlig", sv: "Dunväst", en: "Down vest", look: "vest", col: "#f3e3c3" },
    { id: "stjarnvast", slot: "kropp", r: "unik", sv: "Stjärnväst", en: "Star vest", look: "vest", col: "#b9a6ff", fx: "spark" },
    { id: "svansband", slot: "svans", r: "vanlig", sv: "Svansband", en: "Tail ribbon", look: "ribbon", col: "#ffd1e8" },
    { id: "stjarnsvans", slot: "svans", r: "sallsynt", sv: "Stjärnsvans", en: "Star tail", look: "ribbon", col: "#ffe08a", fx: "spark" },
    { id: "krypamulett", slot: "amulett", r: "magisk", sv: "Krypamulett", en: "Critter amulet", look: "amulet", col: "#9be38a", pull: 46 },
    { id: "guldkrypsamulett", slot: "amulett", r: "sallsynt", sv: "Guldkrypsamulett", en: "Golden critter amulet", look: "amulet", col: "#ffd24a", pull: 64, fx: "glow" },
    { id: "bankorel", slot: "relik", r: "magisk", sv: "Bärnstensrelik", en: "Amber relic", look: "relic", col: "#ffb347", dna: 0.10 },
    { id: "stjarnrelik", slot: "relik", r: "unik", sv: "Stjärnrelik", en: "Star relic", look: "relic", col: "#c9b6ff", dna: 0.20, fx: "spark" }
  ];
  var byId = {}; ITEMS.forEach(function (it) { byId[it.id] = it; });

  function fresh() { return { v: 1, inv: [], eq: {}, dnaPending: 0, found: 0, log: [] }; }
  function load() {
    var o = fresh();
    try {
      var raw = window.SafeStorage ? SafeStorage.get(KEY) : localStorage.getItem(KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && p.v === 1) {
        if (Array.isArray(p.inv)) o.inv = p.inv.filter(function (x) { return x && byId[x.id]; }).slice(0, CAP);
        if (p.eq && typeof p.eq === "object") Object.keys(p.eq).forEach(function (s) {
          var uid = p.eq[s]; if (o.inv.some(function (x) { return x.uid === uid && byId[x.id].slot === s; })) o.eq[s] = uid;
        });
        o.dnaPending = Math.max(0, Number(p.dnaPending) || 0);
        o.found = Math.max(0, p.found | 0);
        if (Array.isArray(p.log)) o.log = p.log.slice(-12);
      }
    } catch (e) {}
    return o;
  }
  var D = load();
  function save() { try { var s = JSON.stringify(D); if (window.SafeStorage) SafeStorage.set(KEY, s); else localStorage.setItem(KEY, s); } catch (e) {} }

  function itemOf(uid) { for (var i = 0; i < D.inv.length; i++) if (D.inv[i].uid === uid) return D.inv[i]; return null; }
  function equipped(slot) { var uid = D.eq[slot]; var e = uid ? itemOf(uid) : null; return e ? byId[e.id] : null; }
  function isEquipped(uid) { for (var s in D.eq) if (D.eq[s] === uid) return true; return false; }
  function slotOfUid(uid) { for (var s in D.eq) if (D.eq[s] === uid) return s; return null; }

  function name(it) { return isEn() ? it.en : it.sv; }
  function rname(r) { return isEn() ? RARITY[r].en : RARITY[r].sv; }
  function slotName(s) { for (var i = 0; i < SLOTS.length; i++) if (SLOTS[i].id === s) return isEn() ? SLOTS[i].en : SLOTS[i].sv; return s; }

  function effectLines(it) {
    var L = [];
    L.push(t("Utseende: syns på fågeln under flygningen.", "Look: visible on the bird while flying."));
    if (it.fx === "glow") L.push(t("Kosmetiskt: lyser upp runt fågeln.", "Cosmetic: glows around the bird."));
    if (it.fx === "spark") L.push(t("Kosmetiskt: gnistrar runt fågeln.", "Cosmetic: sparkles around the bird."));
    if (!it.fx) L.push(t("Ingen ljus- eller gnisteffekt.", "No glow or sparkle effect."));
    if (it.pull) L.push(t("Drar kryp inom " + it.pull + " px mjukt mot fågeln, så fler kryp kan bli uppätna. Påverkar inte hinder eller flygning.", "Gently pulls critters within " + it.pull + " px toward the bird, so more critters can be eaten. Does not affect obstacles or flight."));
    if (it.dna) L.push(t("Ger " + pct(it.dna) + " mer DNA-material från uppätna kryp. Läggs till i krypmaterialets lager.", "Gives " + pct(it.dna) + " more DNA material from eaten critters. Added to your critter material stock."));
    L.push(t("Ger ingen kraft: ingen sköld, inga lättare hinder, ingen ändrad flygning.", "Gives no power: no shield, no easier obstacles, no changed flight."));
    return L;
  }
  function dropLines(it) {
    return SORDER.map(function (k) {
      var s = SOURCES[k];
      var pool = ITEMS.filter(function (x) { return x.r === it.r; }).length;
      var p = s.chance * s.rar[it.r] / pool;
      return (isEn() ? s.en : s.sv) + ": " + pct(p);
    });
  }

  /* ---------- drops ---------- */
  var uidSeq = 0;
  function rollDrop(srcKey) {
    var s = SOURCES[srcKey]; if (!s) return null;
    if (Math.random() >= s.chance) return null;
    var x = Math.random(), acc = 0, r = "vanlig";
    for (var i = 0; i < RORDER.length; i++) { acc += s.rar[RORDER[i]]; if (x < acc) { r = RORDER[i]; break; } }
    var pool = ITEMS.filter(function (it) { return it.r === r; });
    if (!pool.length) pool = ITEMS.filter(function (it) { return it.r === "vanlig"; });
    return pool[Math.floor(Math.random() * pool.length)];
  }
  var pending = [];
  function grant(srcKey) {
    var S = window.S;
    if (S && S.simMode) return null;
    var it = rollDrop(srcKey);
    if (!it) return null;
    D.found++;
    var full = D.inv.length >= CAP;
    if (!full) D.inv.push({ uid: Date.now().toString(36) + "-" + (++uidSeq) + "-" + Math.floor(Math.random() * 1e6).toString(36), id: it.id, src: srcKey, at: Date.now() });
    D.log.push({ id: it.id, src: srcKey, full: full, at: Date.now() }); D.log = D.log.slice(-12);
    save();
    pending.push({ it: it, src: srcKey, full: full });
    showDropToast(it, srcKey, full);
    return it;
  }

  /* ---------- run tracking (poll, no sim changes) ---------- */
  var lastCol = null, lastGold = null, wasClear = false, runActive = false, dnaFrac = 0;
  function tick() {
    var S = window.S; if (!S) return;
    var playing = S.state === "playing" || S.state === "dying" || S.state === "ready" || S.state === "countdown";
    var col = 0, gold = 0;
    try { if (window.Creeps && Creeps.inspect) { var ins = Creeps.inspect(); col = ins.runCollected | 0; gold = ins.runGolden | 0; } } catch (e) {}
    if (lastCol == null || col < lastCol) { lastCol = col; lastGold = gold; }
    else if (col > lastCol) {
      var d = col - lastCol, g = Math.max(0, Math.min(d, gold - lastGold));
      lastCol = col; lastGold = gold;
      if (!S.simMode) {
        for (var i = 0; i < d - g; i++) grant("kryp");
        for (var j = 0; j < g; j++) grant("gyllene");
      }
    }
    var clear = S.state === "clear";
    if (clear && !wasClear && !S.simMode && S.runMode !== "scout") grant("bana");
    wasClear = clear;
    runActive = playing;
  }
  setInterval(tick, 120);

  function hookBoss() {
    try {
      var V = window.Vingtrad;
      if (V && typeof V.recordBossDefeat === "function" && !V.__utrHook) {
        var orig = V.recordBossDefeat;
        V.recordBossDefeat = function () { var r = orig.apply(this, arguments); try { grant("boss"); } catch (e) {} return r; };
        V.__utrHook = true;
      }
    } catch (e) {}
  }
  setTimeout(hookBoss, 800);

  function popup(txt, col) {
    var S = window.S; if (!S || !S.bird || !Array.isArray(S.popups) || S.simMode) return;
    try { S.popups.push({ x: S.bird.x + 10, y: S.bird.y - 40, t: 0, txt: txt, near: true }); } catch (e) {}
  }
  function showDropToast(it, srcKey, full) {
    var S = window.S;
    var src = SOURCES[srcKey];
    var msg = t("Dropp: ", "Drop: ") + name(it) + " (" + rname(it.r) + ")" + (full ? t(" – inventoryt är fullt", " – inventory full") : "");
    if (S && (S.state === "playing" || S.state === "dying")) popup(msg, RARITY[it.r].col);
    var el = document.getElementById("utrDropToast");
    if (!el) { el = document.createElement("div"); el.id = "utrDropToast"; document.body.appendChild(el); }
    el.style.borderColor = RARITY[it.r].col;
    el.innerHTML = "<b style='color:" + RARITY[it.r].col + "'>" + esc(t("Hittat föremål", "Item found")) + "</b><br>" + esc(name(it)) + " · " + esc(rname(it.r)) + "<br><small>" + esc((isEn() ? src.en : src.sv)) + (full ? esc(t(" · inventoryt är fullt", " · inventory full")) : "") + "</small>";
    el.classList.add("show");
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove("show"); }, 3200);
  }

  /* ---------- kryp attraction (presentation layer only) ---------- */
  function dnaBonus() { var r = equipped("relik"); return r && r.dna ? r.dna : 0; }
  function krypPull() { var a = equipped("amulett"); return a && a.pull ? a.pull : 0; }

  /* ---------- cosmetic drawing on the bird ---------- */
  var trail = [], sparks = [], lastDraw = 0;
  function draw(ctx, S) {
    if (!ctx || !S || !S.bird) return;
    if (S.state === "menu") return;
    var b = S.bird, now = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    var dt = Math.min(0.1, Math.max(0, now - lastDraw)); lastDraw = now;
    var rm = false; try { rm = !!(window.DW_reducedMotion && DW_reducedMotion()); } catch (e) {}
    ctx.save();
    // trail from tail gear
    var sv = equipped("svans");
    if (sv && (S.state === "playing" || S.state === "dying")) {
      trail.push({ x: b.x - 14, y: b.y + 4, t: 0 });
    }
    for (var i = trail.length - 1; i >= 0; i--) { trail[i].t += dt; trail[i].x -= 60 * dt; if (trail[i].t > 0.5) trail.splice(i, 1); }
    if (sv) for (var k = 0; k < trail.length; k++) {
      var p = trail[k], a = 1 - p.t / 0.5;
      ctx.globalAlpha = 0.55 * a; ctx.fillStyle = sv.col || "#fff";
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.2 * a + 0.6, 0, Math.PI * 2); ctx.fill();
      if (sv.fx === "spark" && k % 3 === 0) { ctx.globalAlpha = 0.8 * a; ctx.fillStyle = "#fff"; ctx.fillRect(p.x - 1, p.y - 5 * a - 2, 1.6, 1.6); }
    }
    ctx.globalAlpha = 1;
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot || 0);
    var hg = equipped("huvud"), hs = equipped("halsduk"), vg = equipped("vingar"), kp = equipped("kropp"), am = equipped("amulett"), rl = equipped("relik");
    if (vg) { ctx.fillStyle = vg.col; ctx.strokeStyle = "rgba(20,20,40,.6)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-20, -9); ctx.lineTo(-15, 3); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    if (kp) { ctx.fillStyle = kp.col; ctx.strokeStyle = "rgba(40,25,10,.65)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(-2, 4, 8, 6, 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(-7, 3); ctx.lineTo(3, 5); ctx.stroke(); }
    if (sv) { ctx.fillStyle = sv.col; ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-20, 0); ctx.lineTo(-19, 6); ctx.closePath(); ctx.fill(); }
    if (hs) { ctx.fillStyle = hs.col; ctx.strokeStyle = "rgba(20,20,40,.5)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(5, 5, 6, 2.6, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3, 6); ctx.lineTo(-1, 14); ctx.lineTo(3, 13); ctx.lineTo(6, 7); ctx.closePath(); ctx.fill(); }
    if (hg) {
      if (hg.look === "goggles") { ctx.fillStyle = "rgba(120,200,255,.85)"; ctx.strokeStyle = "#3a2a12"; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(6, -5, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(2, -6); ctx.lineTo(-8, -8); ctx.stroke(); }
      else { ctx.fillStyle = "#ffd24a"; ctx.strokeStyle = "#6b4a00"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(2, -15); ctx.lineTo(5, -10); ctx.lineTo(8, -16); ctx.lineTo(10, -9); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
    if (am) { ctx.fillStyle = am.col; ctx.strokeStyle = "#2b2118"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(7, 10, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    if (rl) { ctx.fillStyle = rl.col; ctx.strokeStyle = "#2b2118"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-6, 9); ctx.lineTo(-2, 6); ctx.lineTo(1, 10); ctx.lineTo(-3, 13); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    // glow / sparkle from some gear, scaled by rarity (cosmetic only)
    var fxLevel = 0, fxKind = null, fxCol = "#fff";
    [hg, hs, vg, kp, sv, am, rl].forEach(function (it) { if (it && it.fx) { var g = RARITY[it.r].glow; if (g >= fxLevel) { fxLevel = g; fxKind = it.fx; fxCol = it.col || RARITY[it.r].col; } } });
    if (fxKind) {
      var pulse = rm ? 0.7 : 0.55 + 0.25 * Math.sin(now * (3 + fxLevel));
      var rad = 18 + fxLevel * 3;
      var grd = ctx.createRadialGradient(0, 0, 6, 0, 0, rad);
      grd.addColorStop(0, hexA(fxCol, 0.0)); grd.addColorStop(0.6, hexA(fxCol, 0.22 * pulse + 0.05 * fxLevel)); grd.addColorStop(1, hexA(fxCol, 0));
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();
      if (fxKind === "spark" && !rm && Math.random() < 0.25 + 0.12 * fxLevel) sparks.push({ a: Math.random() * Math.PI * 2, r: 10 + Math.random() * 10, t: 0, life: 0.45 });
      if (fxKind === "glow" && fxLevel >= 2 && !rm && Math.random() < 0.12) sparks.push({ a: Math.random() * Math.PI * 2, r: 12 + Math.random() * 8, t: 0, life: 0.5 });
    }
    for (var s = sparks.length - 1; s >= 0; s--) {
      var sp = sparks[s]; sp.t += dt; if (sp.t > sp.life) { sparks.splice(s, 1); continue; }
      var q = 1 - sp.t / sp.life, sx = Math.cos(sp.a) * sp.r, sy = Math.sin(sp.a) * sp.r - sp.t * 8;
      ctx.globalAlpha = q; ctx.strokeStyle = "#fffbe6"; ctx.lineWidth = 1.2;
      var L = 2 + 2 * q;
      ctx.beginPath(); ctx.moveTo(sx - L, sy); ctx.lineTo(sx + L, sy); ctx.moveTo(sx, sy - L); ctx.lineTo(sx, sy + L); ctx.stroke();
    }
    ctx.restore();
  }
  function hexA(hex, a) {
    var h = String(hex || "#ffffff").replace("#", ""); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16); return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a.toFixed(3) + ")";
  }

  /* ---------- UI ---------- */
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var CSS = "#utrOv{position:fixed;inset:0;z-index:10050;background:rgba(4,8,22,.72);display:flex;align-items:center;justify-content:center;padding:10px}" +
    "#utrOv[hidden]{display:none}" +
    ".utr-card{width:min(420px,100%);max-height:96vh;overflow:auto;border-radius:22px;border:2.5px solid #2b2118;background:linear-gradient(180deg,#14264f,#0d1a38);color:#f4f7ff;padding:12px 12px 16px;font:700 13px/1.3 Nunito,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)}" +
    ".utr-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}.utr-head h2{margin:0;font:800 22px/1.1 'Baloo 2',Nunito,sans-serif;color:#ffe699}" +
    ".utr-x{width:40px;height:40px;border-radius:12px;border:2px solid #2b2118;background:#22386b;color:#fff;font-size:18px}" +
    ".utr-note{margin:4px 0 8px;color:#cfe2ff;font-size:12px}" +
    ".utr-doll{display:grid;grid-template-columns:1fr 92px 1fr;gap:6px;align-items:center}" +
    ".utr-col{display:flex;flex-direction:column;gap:6px}" +
    ".utr-bird{height:120px;border-radius:18px;background:radial-gradient(circle at 50% 40%,#2d4a86,#16264c);display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden}" +
    ".utr-slot{min-height:50px;border-radius:12px;border:2px solid rgba(160,185,235,.45);background:rgba(10,20,46,.8);color:#eaf1ff;padding:4px 6px;text-align:left;font:700 11px/1.2 Nunito,sans-serif}" +
    ".utr-slot small{display:block;color:#a9bce4;font-size:10px}.utr-slot b{display:block;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".utr-slot.sel{border-color:#ffd86b}" +
    ".utr-h{margin:12px 0 6px;font:800 15px/1.2 'Baloo 2',Nunito,sans-serif;color:#ffe699}" +
    ".utr-inv{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}" +
    ".utr-cell{min-width:0;min-height:58px;overflow:hidden;border-radius:10px;border:2px solid #556;background:rgba(8,16,38,.85);color:#fff;font:700 10.5px/1.15 Nunito,sans-serif;padding:3px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}" +
    ".utr-cell.empty{opacity:.35}.utr-cell.on{outline:2px solid #fff}.utr-cell .eq{font-size:9px;color:#ffe08a}.utr-cell span,.utr-cell small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".utr-det{margin-top:8px;border-radius:14px;border:1.5px solid rgba(160,185,235,.4);background:rgba(8,16,38,.7);padding:8px 10px}" +
    ".utr-det ul{margin:4px 0 6px 16px;padding:0}.utr-det li{margin:2px 0}" +
    ".utr-btns{display:flex;gap:8px;margin-top:6px}.utr-btn{flex:1;min-height:44px;border-radius:12px;border:2px solid #2b2118;background:linear-gradient(180deg,#ffd86b,#f59e0b);color:#241604;font:900 14px Nunito,sans-serif}" +
    ".utr-btn.sec{background:#22386b;color:#fff}.utr-btn:disabled{opacity:.5}" +
    ".utr-table{width:100%;border-collapse:collapse;font-size:11.5px}.utr-table th,.utr-table td{padding:3px 4px;border-bottom:1px solid rgba(160,185,235,.25);text-align:right}.utr-table th:first-child,.utr-table td:first-child{text-align:left}" +
    "#utrDropToast{position:fixed;left:50%;top:84px;transform:translateX(-50%);z-index:10060;min-width:200px;max-width:86vw;padding:8px 14px;border-radius:14px;border:2px solid #fff;background:rgba(10,18,40,.94);color:#fff;font:800 13px/1.3 Nunito,sans-serif;text-align:center;opacity:0;pointer-events:none;transition:opacity .2s}" +
    "#utrDropToast.show{opacity:1}" +
    "#utrOpenBtn{margin-top:10px}" +
    ".bs-bird-tabs.utr-four .bs-btab{font-size:12px;padding-left:4px;padding-right:4px}";
  function ensureStyle() { if (document.getElementById("utrStyles")) return; var s = document.createElement("style"); s.id = "utrStyles"; s.textContent = CSS; document.head.appendChild(s); }

  var selUid = null, selSlot = null, ov = null;
  function companionName() {
    var id = "seglarunge";
    try { if (window.PetEquip && PetEquip.read) id = PetEquip.read().id; } catch (e) {}
    if (id === null) return t("Ingen", "None");
    return { seglarunge: t("Seglarunge", "Swiftlet"), ugglunge: t("Ugglunge", "Owlet"), molntuss: t("Molntuss", "Cloudpuff") }[id] || t("Seglarunge", "Swiftlet");
  }
  function birdSvg() {
    var parts = '<ellipse cx="46" cy="52" rx="24" ry="17" fill="#ffc93f" stroke="#7a4a10" stroke-width="2"/><circle cx="62" cy="42" r="12" fill="#ffd86b" stroke="#7a4a10" stroke-width="2"/><circle cx="66" cy="39" r="2.2" fill="#1b1b2b"/><path d="M72 43 L82 46 L72 49 Z" fill="#f08a24"/>';
    var vg = equipped("vingar"), kp = equipped("kropp"), sv = equipped("svans"), hs = equipped("halsduk"), hg = equipped("huvud"), am = equipped("amulett"), rl = equipped("relik");
    var glow = null; [vg, kp, sv, hs, hg, am, rl].forEach(function (it) { if (it && it.fx && (!glow || RARITY[it.r].glow > RARITY[glow.r].glow)) glow = it; });
    var pre = glow ? '<circle cx="46" cy="50" r="' + (30 + RARITY[glow.r].glow * 3) + '" fill="' + hexA(glow.col || RARITY[glow.r].col, 0.28) + '"/>' : "";
    if (sv) parts += '<path d="M24 50 L10 44 L12 58 Z" fill="' + sv.col + '"/>';
    parts += '<ellipse cx="40" cy="52" rx="13" ry="8" fill="' + (vg ? vg.col : "#e8862a") + '" stroke="#7a4a10" stroke-width="1.5"/>';
    if (kp) parts += '<ellipse cx="44" cy="57" rx="12" ry="8" fill="' + kp.col + '" opacity=".9"/>';
    if (hs) parts += '<path d="M54 50 Q62 55 70 51 L68 56 Q60 60 53 55 Z" fill="' + hs.col + '"/><path d="M56 55 L52 68 L58 66 Z" fill="' + hs.col + '"/>';
    if (hg) parts += hg.look === "goggles" ? '<circle cx="66" cy="38" r="5" fill="#78c8ff" stroke="#3a2a12" stroke-width="1.5"/>' : '<path d="M56 33 L59 24 L63 31 L67 22 L71 32 Z" fill="#ffd24a" stroke="#6b4a00"/>';
    if (am) parts += '<circle cx="60" cy="62" r="4" fill="' + am.col + '" stroke="#2b2118"/>';
    if (rl) parts += '<path d="M36 64 L41 60 L45 65 L40 69 Z" fill="' + rl.col + '" stroke="#2b2118"/>';
    if (glow && glow.fx === "spark") parts += '<path d="M18 26 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2 Z" fill="#fffbe6"/><path d="M76 70 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5 Z" fill="#fffbe6"/>';
    return '<svg viewBox="0 0 92 90" width="92" height="90" aria-hidden="true">' + pre + parts + "</svg>";
  }
  function slotBtn(s) {
    if (s.id === "foljeslagare") return '<button type="button" class="utr-slot' + (selSlot === s.id ? " sel" : "") + '" data-slot="' + s.id + '"><small>' + esc(slotName(s.id)) + "</small><b>" + esc(companionName()) + "</b></button>";
    var it = equipped(s.id);
    return '<button type="button" class="utr-slot' + (selSlot === s.id ? " sel" : "") + '" data-slot="' + s.id + '" style="' + (it ? "border-color:" + RARITY[it.r].col : "") + '"><small>' + esc(slotName(s.id)) + "</small><b>" + esc(it ? name(it) : t("Tom", "Empty")) + "</b></button>";
  }
  function detailHtml() {
    if (selSlot === "foljeslagare" && !selUid) {
      return '<div class="utr-det" data-det="pet"><b>' + esc(t("Följeslagare", "Companion")) + ": " + esc(companionName()) + "</b><p>" + esc(t("Följeslagare är Seglarunge, Ugglunge och Molntuss. Kryp äts och samlas i Kryp-albumet och blir aldrig husdjur. Byt följeslagare under fliken Husdjur.", "Companions are Swiftlet, Owlet and Cloudpuff. Critters are eaten and collected in the Critter album and never become pets. Change companion under the Pets tab.")) + "</p></div>";
    }
    var e = selUid ? itemOf(selUid) : (selSlot && D.eq[selSlot] ? itemOf(D.eq[selSlot]) : null);
    if (!e) return '<div class="utr-det" data-det="none">' + esc(t("Tryck på ett föremål i inventoryt för att se raritet, droppchans och vad det gör innan du utrustar.", "Tap an item in the inventory to see rarity, drop chance and what it does before you equip it.")) + "</div>";
    var it = byId[e.id], on = isEquipped(e.uid);
    return '<div class="utr-det" data-det="' + esc(it.id) + '"><b style="color:' + RARITY[it.r].col + '">' + esc(name(it)) + "</b> · " + esc(rname(it.r)) + " · " + esc(slotName(it.slot)) + (on ? " · " + esc(t("Utrustad", "Equipped")) : "") +
      "<ul>" + effectLines(it).map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>" +
      "<b>" + esc(t("Droppchans för just detta föremål", "Drop chance for this item")) + "</b><ul>" + dropLines(it).map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>" +
      '<div class="utr-btns">' + (on ? '<button type="button" class="utr-btn sec" data-unequip="' + esc(e.uid) + '">' + esc(t("Ta av", "Unequip")) + "</button>" : '<button type="button" class="utr-btn" data-equip="' + esc(e.uid) + '">' + esc(t("Utrusta", "Equip")) + "</button>") + "</div></div>";
  }
  function tableHtml() {
    var h = '<table class="utr-table"><thead><tr><th>' + esc(t("Källa", "Source")) + "</th><th>" + esc(t("Dropp", "Drop")) + "</th>" + RORDER.map(function (r) { return '<th style="color:' + RARITY[r].col + '">' + esc(rname(r)) + "</th>"; }).join("") + "</tr></thead><tbody>";
    SORDER.forEach(function (k) { var s = SOURCES[k]; h += "<tr><td>" + esc(isEn() ? s.en : s.sv) + "</td><td>" + pct(s.chance) + "</td>" + RORDER.map(function (r) { return "<td>" + pct(s.chance * s.rar[r]) + "</td>"; }).join("") + "</tr>"; });
    return h + "</tbody></table><p class=\"utr-note\">" + esc(t("Siffrorna per raritet är chansen att ett föremål av den rariteten droppar. Allt hittas genom att spela och kan inte köpas.", "The per-rarity numbers are the chance that an item of that rarity drops. Everything is found by playing and cannot be bought.")) + "</p>";
  }
  function render() {
    if (!ov) return;
    var left = ["huvud", "halsduk", "vingar", "kropp"].map(function (id) { return slotBtn(SLOTS.filter(function (s) { return s.id === id; })[0]); }).join("");
    var right = ["svans", "foljeslagare", "amulett", "relik"].map(function (id) { return slotBtn(SLOTS.filter(function (s) { return s.id === id; })[0]); }).join("");
    var cells = "";
    for (var i = 0; i < CAP; i++) {
      var e = D.inv[i];
      if (!e) { cells += '<div class="utr-cell empty" aria-hidden="true"></div>'; continue; }
      var it = byId[e.id];
      cells += '<button type="button" class="utr-cell' + (selUid === e.uid ? " on" : "") + '" data-uid="' + esc(e.uid) + '" style="border-color:' + RARITY[it.r].col + '"><span>' + esc(name(it)) + '</span><small style="color:' + RARITY[it.r].col + '">' + esc(rname(it.r)) + "</small>" + (isEquipped(e.uid) ? '<span class="eq">' + esc(t("Utrustad", "Equipped")) + "</span>" : "") + "</button>";
    }
    ov.querySelector(".utr-card").innerHTML = '<div class="utr-head"><h2>' + esc(t("Utrustning", "Equipment")) + '</h2><button type="button" class="utr-x" id="utrClose" aria-label="' + esc(t("Stäng", "Close")) + '">✕</button></div>' +
      '<p class="utr-note">' + esc(t("Utrusta fågeln med föremål du hittar när du flyger. Gear ändrar utseendet och hjälper runt flygningen, men ger ingen kraft.", "Equip your bird with items found while flying. Gear changes the look and helps around the flight, but gives no power.")) + "</p>" +
      '<div class="utr-doll"><div class="utr-col">' + left + '</div><div class="utr-bird">' + birdSvg() + '</div><div class="utr-col">' + right + "</div></div>" +
      '<div class="utr-h">' + esc(t("Inventory", "Inventory")) + " · " + D.inv.length + "/" + CAP + '</div><div class="utr-inv">' + cells + "</div>" +
      detailHtml() +
      '<div class="utr-h">' + esc(t("Droppchanser", "Drop chances")) + "</div>" + tableHtml();
  }
  function open() {
    ensureStyle();
    if (!ov) {
      ov = document.createElement("div"); ov.id = "utrOv"; ov.hidden = true;
      ov.innerHTML = '<div class="utr-card" role="dialog" aria-modal="true" aria-label="Utrustning"></div>';
      ov.addEventListener("click", function (ev) {
        var el = ev.target.closest ? ev.target.closest("button") : null;
        if (ev.target === ov || (el && el.id === "utrClose")) { ov.hidden = true; return; }
        if (!el) return;
        if (el.dataset.uid) { selUid = el.dataset.uid; selSlot = null; render(); return; }
        if (el.dataset.slot) { selSlot = el.dataset.slot; selUid = null; render(); return; }
        if (el.dataset.equip) { var e = itemOf(el.dataset.equip); if (e) { D.eq[byId[e.id].slot] = e.uid; save(); selUid = e.uid; render(); } return; }
        if (el.dataset.unequip) { var s = slotOfUid(el.dataset.unequip); if (s) { delete D.eq[s]; save(); } render(); return; }
      });
      document.body.appendChild(ov);
    }
    D = load();
    render(); ov.hidden = false;
    var tt = document.getElementById("utrDropToast"); if (tt) tt.classList.remove("show");
  }
  function close() { if (ov) ov.hidden = true; }

  function injectEntry() {
    var mb = document.getElementById("bsMyBirdOv");
    if (!mb || mb.hidden) return;
    var tabs = mb.querySelector(".bs-bird-tabs"); if (!tabs) return;
    var btn = document.getElementById("utrTabBtn");
    if (!btn) {
      btn = document.createElement("button"); btn.type = "button"; btn.id = "utrTabBtn"; btn.className = "bs-btab"; btn.setAttribute("role", "tab");
      btn.addEventListener("click", function () { try { AudioFX.click(); } catch (e) {} open(); });
      tabs.appendChild(btn);
    }
    tabs.classList.add("utr-four");
    var lbl = t("Utrustning", "Equipment"); if (btn.textContent !== lbl) btn.textContent = lbl;
  }
  function boot() {
    ensureStyle();
    if (typeof MutationObserver !== "undefined") { var mo = new MutationObserver(function () { try { injectEntry(); } catch (e) {} }); mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] }); }
    setInterval(injectEntry, 700);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  window.Utrustning = {
    open: open, close: close, draw: draw, krypPull: krypPull, dnaBonus: dnaBonus,
    data: function () { return JSON.parse(JSON.stringify(D)); },
    grant: grant, items: ITEMS, sources: SOURCES, slots: SLOTS,
    equip: function (uid) { var e = itemOf(uid); if (!e) return false; D.eq[byId[e.id].slot] = uid; save(); return true; },
    reset: function () { D = fresh(); save(); }
  };
})();
