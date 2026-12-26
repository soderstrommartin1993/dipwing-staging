/* ============================================================
   DIPWING — src/r3d-chest-stage.js · full-screen chest OPENING STAGE (Martin t340u). PRESENTATION ONLY.
   A dedicated overlay (own DOM layer + one WebGL canvas; never the menu scene): navy premium backdrop tinted by the chest tier,
   slowly turning light rays, soft motes, vignette. Sequence: drop-in with bounce + dust/sparkles → "Tryck för att öppna" →
   taps shake/charge the chest (visual only; an upgrade flash plays ONLY when the caller's result says the roll was upgraded) →
   burst (R3D_CHESTS reveal FX, tinted by the best rarity) → item cards one by one (rotating 3D model from the studio/gear
   renderers, name, type, rarity banner, duplicate conversion) with a "kvar" counter and "Hoppa över" → summary grid + "Samla in".
   HONEST: the outcome is the caller's data (opts.items / opts.upgradedFrom). Tapping never changes what is inside.
   API (added to window.R3D_CHESTS; needs THREE_R3D + r3d-chests.js; uses R3D_STUDIO / R3D_GEAR_EXTRA / IDENTITY when present):
     R3D_CHESTS.openStage(host?, { tier, items:[{id,name,type,rarity,model:{kind:'bird'|'gear'|'scarf'|'coins'|'feather',bird,item,col},
                                     dup:{text,gain:[{n,cur}]}, isNew}], upgradedFrom?, quality?, rm?, sfx?, onCollect?, onClose? })
       → stage { el, state(), tap(), skip(), collect(), step(dt), info(), dispose() }
     R3D_CHESTS.sampleLoot(n, maxRarity, opts) → demo items (debug / demo page only, not real loot)
   SFX: opts.sfx(name, cue) or, by default, window.DW_MENU_SFX.cue(cue) — existing audio cues only, no new assets, never unlocks audio.
   Reduced motion: no ray rotation, no shake, no flash, no bounce; fades only. Low tier: dpr 1, fewer motes, no antialias.
   In-game debug (3D build): ?chestopen=<tier>&items=<n>&rarity=<max>[&upgraded=<fromTier>]; ?chestpreview=<tier>&rarity= is an alias.
   ============================================================ */
(function () {
"use strict";
const CH = window.R3D_CHESTS; if (!CH || CH.openStage) return;
const TIERS = CH.TIERS, RARS = CH.RARITIES, RN = CH.RARITY_NAMES, RFX = CH.RARITY_FX;
const TINT = { feather: "#E0A15A", silver: "#A9C2E0", gold: "#FFC93F", master: "#9C6BFF" };
const RCOL = { common: "#E4D6B4", uncommon: "#5FD67F", rare: "#4F9CFF", epic: "#B07CFF", mythic: "#FF8636", legendary: "#FFD23F" };
const CUE = { drop: "swoosh", tap: "click", upgrade: "levelUp", burst: "unlock", card: "chirp", cardRare: "medal", cardLegendary: "fanfare", dup: "coin", collect: "coin", skip: "swoosh" };
const CUR = { C: "Coins", SP: "SP", F: "Fjädrar" };
const DEF_PAL = ["#3B4CC0", "#232B7A", "#4F63E0", "#1C2266", "#FFF1DC", "#FF6B4A", "#FFB830"];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sstep = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const outBounce = x => { const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; };
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + a + ")"; };
const rIdx = r => typeof r === "number" ? clamp(r | 0, 0, 5) : Math.max(0, RARS.indexOf(r));

const CSS = `
.dwcs{position:fixed;inset:0;z-index:2147483000;overflow:hidden;font-family:"Nunito","Baloo 2",system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;outline:none;opacity:0;transition:opacity .35s ease}
.dwcs.in-host{position:absolute}
.dwcs.on{opacity:1}.dwcs.out{opacity:0;transition:opacity .3s ease}
.dwcs-bg{position:absolute;inset:0;background:radial-gradient(120% 75% at 50% 58%,var(--tintA) 0%,rgba(23,32,92,.0) 46%),radial-gradient(140% 100% at 50% 40%,#1B2A6B 0%,#111A4A 42%,#070B26 100%)}
.dwcs-rays{position:absolute;left:50%;top:58%;width:220vmax;height:220vmax;margin:-110vmax 0 0 -110vmax;background:repeating-conic-gradient(from 0deg,var(--tintR) 0deg 7deg,transparent 7deg 18deg);-webkit-mask:radial-gradient(circle,#000 0%,rgba(0,0,0,.55) 18%,transparent 42%);mask:radial-gradient(circle,#000 0%,rgba(0,0,0,.55) 18%,transparent 42%);animation:dwcsSpin 70s linear infinite;opacity:.9}
.dwcs-motes{position:absolute;inset:0;pointer-events:none}
.dwcs-mote{position:absolute;bottom:-12px;width:var(--s);height:var(--s);border-radius:50%;background:radial-gradient(circle,var(--tintM) 0%,transparent 70%);opacity:0;animation:dwcsMote var(--d) linear var(--dl) infinite}
.dwcs-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(115% 85% at 50% 50%,transparent 52%,rgba(2,4,18,.72) 100%)}
.dwcs-gl{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.dwcs-fx{position:absolute;inset:0;pointer-events:none}
.dwcs-dust{position:absolute;width:44px;height:22px;margin:-11px 0 0 -22px;border-radius:50%;background:radial-gradient(circle,rgba(230,214,190,.55),transparent 70%);animation:dwcsDust .9s ease-out forwards}
.dwcs-spark{position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;background:#FFF3C4;clip-path:polygon(50% 0,61% 39%,100% 50%,61% 61%,50% 100%,39% 61%,0 50%,39% 39%);animation:dwcsSpark .8s ease-out forwards;filter:drop-shadow(0 0 6px var(--tintS))}
.dwcs-flash{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle at 50% 58%,#fff 0%,var(--flashC) 35%,transparent 75%)}
.dwcs-flash.go{animation:dwcsFlash .55s ease-out}
.dwcs-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top,0px) + 10px) 12px 0;display:flex;align-items:center;gap:8px;z-index:3}
.dwcs-title{flex:0 1 auto;min-width:0;padding:7px 14px;border-radius:999px;background:linear-gradient(#1E2B6E,#131C4F);border:2px solid #E9B949;box-shadow:0 2px 0 #0A0F33,0 0 18px rgba(233,185,73,.25);font-weight:900;font-size:16px;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#FFE7A6}
.dwcs-count{flex:0 0 auto;padding:6px 11px;border-radius:999px;background:rgba(8,12,40,.72);border:1.5px solid rgba(255,216,122,.45);font-weight:800;font-size:14px;color:#fff;white-space:nowrap}
.dwcs-count[hidden],.dwcs-skip[hidden]{display:none}
.dwcs-sp{flex:1 1 0}
.dwcs-skip,.dwcs-collect{font:inherit;cursor:pointer;border:0;border-radius:16px;min-height:44px;min-width:44px;-webkit-tap-highlight-color:transparent}
.dwcs-skip{padding:0 16px;white-space:nowrap;font-weight:900;font-size:15px;color:#FFE7A6;background:rgba(10,15,48,.78);border:2px solid rgba(233,185,73,.75);box-shadow:0 2px 0 #050820}
.dwcs-skip:focus-visible,.dwcs-collect:focus-visible{outline:3px solid #fff;outline-offset:2px}
.dwcs-prompt{position:absolute;left:0;right:0;top:calc(var(--chestY) + 34px);text-align:center;pointer-events:none;opacity:0;transition:opacity .3s}
.dwcs-prompt.on{opacity:1}
.dwcs-prompt b{display:inline-block;padding:10px 20px;border-radius:999px;background:linear-gradient(#FFDB72,#E8A82A);color:#1A1440;font-weight:900;font-size:18px;box-shadow:0 3px 0 #8A5A10,0 0 24px rgba(255,201,63,.45);animation:dwcsPulse 1.2s ease-in-out infinite}
.dwcs-pips{display:flex;justify-content:center;gap:8px;margin-top:12px}
.dwcs-pip{width:14px;height:14px;border-radius:50%;border:2px solid #E9B949;background:rgba(8,12,40,.6);transition:background .2s,box-shadow .2s}
.dwcs-pip.on{background:var(--tintP);box-shadow:0 0 10px var(--tintP)}
.dwcs-up{display:block;margin-top:10px;font-weight:900;font-size:17px;color:#FFE7A6;text-shadow:0 0 12px rgba(255,201,63,.8);opacity:0;transition:opacity .25s}
.dwcs-up.on{opacity:1}
.dwcs-card{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 66px);width:min(86vw,340px);height:min(calc(100% - 210px),470px);margin-left:calc(min(86vw,340px) / -2);display:flex;flex-direction:column;border-radius:24px;padding:0 0 14px;background:linear-gradient(180deg,#22307A 0%,#151E55 55%,#0F1644 100%);border:3px solid var(--rc);box-shadow:0 0 0 2px #0A0F33,0 0 34px var(--rcA),inset 0 1px 0 rgba(255,255,255,.18);overflow:hidden;opacity:0;pointer-events:none;z-index:2}
.dwcs-card.show{animation:dwcsCardIn .5s cubic-bezier(.2,1.3,.4,1) forwards}
.dwcs-card.legendary.show{animation:dwcsCardIn .55s cubic-bezier(.2,1.3,.4,1) forwards,dwcsLeg 1.6s ease-in-out .55s infinite}
.dwcs-banner{flex:0 0 auto;padding:8px 10px 7px;text-align:center;background:linear-gradient(180deg,var(--rcL),var(--rc));color:#141235;font-weight:900;font-size:15px;letter-spacing:2px;text-transform:uppercase;box-shadow:0 2px 0 rgba(0,0,0,.25)}
.dwcs-tag{position:absolute;right:10px;top:44px;padding:3px 9px;border-radius:9px;font-weight:900;font-size:12px;letter-spacing:.6px;background:#7A4CFF;color:#fff;box-shadow:0 2px 0 #3A1F8A}
.dwcs-tag.dup{background:#3E4A86;box-shadow:0 2px 0 #1C2350}
.dwcs-slot{flex:1 1 auto;min-height:0;position:relative;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 55%,var(--rcA) 0%,transparent 62%)}
.dwcs-slot canvas{width:100%;height:100%;display:block;object-fit:contain}
.dwcs-name{padding:2px 14px 0;text-align:center;font-weight:900;font-size:clamp(20px,6.4vw,26px);line-height:1.15;text-shadow:0 2px 0 rgba(0,0,0,.35)}
.dwcs-type{text-align:center;font-weight:800;font-size:14px;color:#FFD87A;margin-top:2px}
.dwcs-dup{margin:10px 14px 0;padding:8px 10px;border-radius:12px;background:rgba(5,8,30,.55);border:1.5px solid rgba(255,216,122,.4);text-align:center;font-weight:800;font-size:14px;line-height:1.3;color:#fff}
.dwcs-dup b{color:#FFD87A}
.dwcs-hint{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);text-align:center;font-weight:800;font-size:14px;color:rgba(255,255,255,.75);pointer-events:none;opacity:0;transition:opacity .3s}
.dwcs-hint.on{opacity:1}
.dwcs-sum{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding:calc(env(safe-area-inset-top,0px) + 64px) 14px calc(env(safe-area-inset-bottom,0px) + 14px);opacity:0;pointer-events:none;transition:opacity .35s;z-index:4;background:linear-gradient(180deg,rgba(7,11,38,.55),rgba(7,11,38,.82))}
.dwcs-sum.on{opacity:1;pointer-events:auto}
.dwcs-sum h2{margin:0 0 10px;font-size:22px;font-weight:900;color:#FFE7A6;text-shadow:0 2px 0 rgba(0,0,0,.4)}
.dwcs-grid{width:min(100%,380px);flex:0 1 auto;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:2px}
.dwcs-tile{position:relative;border-radius:14px;padding:4px 4px 6px;background:linear-gradient(180deg,#22307A,#121A4C);border:2.5px solid var(--rc);box-shadow:0 0 12px var(--rcA);text-align:center;min-width:0;opacity:0;animation:dwcsTile .35s ease-out forwards}
.dwcs-tile canvas{width:100%;aspect-ratio:1;display:block}
.dwcs-tile i{display:block;font-style:normal;font-weight:900;font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:var(--rc)}
.dwcs-tile b{display:block;font-size:12px;line-height:1.15;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dwcs-tile small{display:block;font-size:10px;font-weight:800;color:#FFD87A;line-height:1.2}
.dwcs-collect{margin-top:auto;min-height:54px;width:min(100%,320px);font-weight:900;font-size:20px;color:#1A1440;background:linear-gradient(#FFDB72,#E8A82A);box-shadow:0 4px 0 #8A5A10,0 0 26px rgba(255,201,63,.45);flex:0 0 auto}
.dwcs-sum .dwcs-grid{margin-bottom:12px}
@keyframes dwcsSpin{to{transform:rotate(360deg)}}
@keyframes dwcsMote{0%{transform:translateY(0);opacity:0}12%{opacity:var(--o)}85%{opacity:var(--o)}100%{transform:translateY(calc(-100vh - 30px)) translateX(var(--dx));opacity:0}}
@keyframes dwcsDust{0%{transform:translate(0,0) scale(.4);opacity:.9}100%{transform:translate(var(--dx),-10px) scale(2.4);opacity:0}}
@keyframes dwcsSpark{0%{transform:translate(0,0) scale(.2) rotate(0);opacity:1}100%{transform:translate(var(--dx),var(--dy)) scale(1) rotate(90deg);opacity:0}}
@keyframes dwcsFlash{0%{opacity:0}18%{opacity:.95}100%{opacity:0}}
@keyframes dwcsPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes dwcsCardIn{0%{opacity:0;transform:translateY(38vh) scale(.25) rotate(-10deg)}60%{opacity:1}100%{opacity:1;transform:none}}
@keyframes dwcsFade{0%{opacity:0}100%{opacity:1}}
@keyframes dwcsLeg{0%,100%{box-shadow:0 0 0 2px #0A0F33,0 0 30px var(--rcA)}50%{box-shadow:0 0 0 2px #0A0F33,0 0 56px var(--rc)}}
@keyframes dwcsTile{0%{opacity:0;transform:scale(.8)}100%{opacity:1;transform:none}}
.dwcs.rm .dwcs-rays,.dwcs.rm .dwcs-mote,.dwcs.rm .dwcs-prompt b,.dwcs.rm .dwcs-card.legendary.show{animation:none}
.dwcs.rm .dwcs-mote{opacity:var(--o);bottom:var(--y)}
.dwcs.rm .dwcs-card.show{opacity:1;animation:dwcsFade .35s ease-out}
.dwcs.rm .dwcs-tile{opacity:1;animation:dwcsFade .3s ease-out}
.dwcs.rm .dwcs-flash,.dwcs.rm .dwcs-fx{display:none}
@media (max-width:360px){.dwcs-top{gap:6px;padding-left:8px;padding-right:8px}.dwcs-title{font-size:13px;padding:6px 10px}.dwcs-count{font-size:13px;padding:5px 8px}.dwcs-skip{font-size:14px;padding:0 12px}}
@media (max-height:620px){.dwcs-card{top:calc(env(safe-area-inset-top,0px) + 58px);height:min(calc(100% - 170px),470px)}.dwcs-name{font-size:20px}.dwcs-dup{margin-top:6px;padding:6px 8px;font-size:13px}.dwcs-title{font-size:14px;padding:6px 11px}.dwcs-sum{padding-top:58px}.dwcs-sum h2{font-size:19px;margin-bottom:6px}}
`;
function injectCSS() { if (document.getElementById("dwcs-style")) return; const st = document.createElement("style"); st.id = "dwcs-style"; st.textContent = CSS; document.head.appendChild(st); }

/* ---------- demo loot (debug + demo page only; real callers pass their own result) ---------- */
const POOL = {
  common: [{ id: "hat_party", name: "Partyhatt", type: "Hatt", model: { kind: "gear", item: "hat_party" } }, { id: "glasses_shades", name: "Solglasögon", type: "Glasögon", model: { kind: "gear", item: "glasses_shades" } }, { id: "rodhake", name: "Rödhake", type: "Fågel", model: { kind: "bird", bird: "rodhake" } }],
  uncommon: [{ id: "hat_tophat", name: "Hög hatt", type: "Hatt", model: { kind: "gear", item: "hat_tophat" } }, { id: "scarf_gold", name: "Guldhalsduk", type: "Halsduk", model: { kind: "scarf", col: "#FFC83A", col2: "#FF8A3A" } }, { id: "hat_santa", name: "Tomteluva", type: "Hatt", model: { kind: "gear", item: "hat_santa" } }],
  rare: [{ id: "kungsfiskare", name: "Kungsfiskare", type: "Fågel", model: { kind: "bird", bird: "kungsfiskare" } }, { id: "lunnefagel", name: "Lunnefågel", type: "Fågel", model: { kind: "bird", bird: "lunnefagel" } }],
  epic: [{ id: "hat_wizard", name: "Trollkarlshatt", type: "Hatt", model: { kind: "gear", item: "hat_wizard" } }, { id: "uggla", name: "Uggla", type: "Fågel", model: { kind: "bird", bird: "uggla" } }],
  mythic: [{ id: "natt", name: "Natt", type: "Fågel", model: { kind: "bird", bird: "natt" } }, { id: "kolibri", name: "Kolibri", type: "Fågel", model: { kind: "bird", bird: "kolibri" } }],
  legendary: [{ id: "kungsorn", name: "Kungsörn", type: "Fågel", model: { kind: "bird", bird: "kungsorn" } }, { id: "havsorn", name: "Havsörn", type: "Fågel", model: { kind: "bird", bird: "havsorn" } }]
};
function sampleLoot(n, maxR, opts) {
  opts = opts || {}; n = clamp(n | 0 || 4, 1, 12); const top = rIdx(maxR == null ? "legendary" : maxR), out = [];
  for (let i = 0; i < n; i++) {
    const r = n === 1 ? top : Math.round(top * (i / (n - 1)) ** 1.4), rar = RARS[r], pool = POOL[rar];
    if (i === 1 && n >= 4) { out.push({ id: "coins", name: "+150 Coins", type: "Valuta", rarity: "common", model: { kind: "coins" }, isNew: false }); continue; }
    const it = Object.assign({}, pool[i % pool.length], { rarity: rar, isNew: true });
    if (i === 2 && n >= 3) { it.isNew = false; it.dup = { text: "Dubblett – nedgraderad", gain: [{ n: 150, cur: "C" }, { n: 15, cur: "SP" }] }; }
    out.push(it);
  }
  return out;
}

/* ---------- stage ---------- */
function openStage(host, opts) {
  opts = opts || {}; injectCSS();
  const T = opts.T || window.THREE_R3D; if (!T) throw new Error("THREE_R3D missing");
  const tier = TIERS.includes(opts.tier) ? opts.tier : "feather";
  const fromTier = (opts.upgradedFrom || (opts.result && opts.result.upgradedFrom)) || null;
  const startTier = fromTier && TIERS.includes(fromTier) && fromTier !== tier ? fromTier : tier;
  const low = opts.quality === "low";
  const rm = opts.rm != null ? !!opts.rm : (() => { try { return document.body.classList.contains("reduced-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } })(); // game setting or OS setting
  const items = (opts.items && opts.items.length ? opts.items : sampleLoot(4, "rare")).map(it => Object.assign({}, it, { rarity: RARS[rIdx(it.rarity)] }));
  const best = RARS[items.reduce((m, it) => Math.max(m, rIdx(it.rarity)), 0)];
  const TAPS = clamp(opts.taps | 0 || 3, 1, 5);
  host = host || document.body; const inHost = host !== document.body;
  const sfx = name => { try { if (opts.sfx === false) return; if (typeof opts.sfx === "function") return opts.sfx(name, CUE[name]); const M = window.DW_MENU_SFX; if (M && M.cue) M.cue(CUE[name]); } catch (e) {} };

  // ---- DOM
  const el = document.createElement("div"); el.className = "dwcs" + (inHost ? " in-host" : "") + (rm ? " rm" : "") + (low ? " low" : "");
  el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.tabIndex = -1;
  const setTint = t => { const c = TINT[t]; el.style.setProperty("--tintA", hexA(c, 0.42)); el.style.setProperty("--tintR", hexA(c, 0.11)); el.style.setProperty("--tintM", hexA(c, 0.85)); el.style.setProperty("--tintS", c); el.style.setProperty("--tintP", c); el.style.setProperty("--flashC", hexA(c, 0.55)); };
  setTint(startTier);
  const nm = low ? 7 : 16; let motes = ""; for (let i = 0; i < nm; i++) { const s = 4 + (i * 37 % 9), d = 9 + (i * 53 % 7), x = (i * 61 + 13) % 100; motes += `<span class="dwcs-mote" style="left:${x}%;--s:${s}px;--d:${d}s;--dl:${-(i * 1.7 % d).toFixed(1)}s;--o:${(0.35 + (i % 4) * 0.12).toFixed(2)};--dx:${(i % 2 ? 1 : -1) * (10 + i * 3 % 30)}px;--y:${(i * 29 + 7) % 90}%"></span>`; }
  el.innerHTML = `<div class="dwcs-bg"></div><div class="dwcs-rays"></div><div class="dwcs-motes">${motes}</div><canvas class="dwcs-gl"></canvas><div class="dwcs-fx"></div><div class="dwcs-vig"></div><div class="dwcs-flash"></div>
<div class="dwcs-top"><div class="dwcs-title"></div><div class="dwcs-count" hidden></div><div class="dwcs-sp"></div><button type="button" class="dwcs-skip">Hoppa över</button></div>
<div class="dwcs-prompt" aria-live="polite"><b>Tryck för att öppna</b><div class="dwcs-pips">${"<span class='dwcs-pip'></span>".repeat(TAPS)}</div><span class="dwcs-up">Uppgraderad!</span></div>
<div class="dwcs-card" aria-live="polite"><div class="dwcs-banner"></div><span class="dwcs-tag"></span><div class="dwcs-slot"><canvas></canvas></div><div class="dwcs-name"></div><div class="dwcs-type"></div><div class="dwcs-dup" hidden></div></div>
<div class="dwcs-hint">Tryck för nästa</div>
<div class="dwcs-sum" aria-live="polite"><h2>Belöningar</h2><div class="dwcs-grid"></div><button type="button" class="dwcs-collect">Samla in</button></div>`;
  host.appendChild(el);
  const $ = s => el.querySelector(s), title = $(".dwcs-title"), count = $(".dwcs-count"), skipB = $(".dwcs-skip"), prompt = $(".dwcs-prompt"), pips = [...el.querySelectorAll(".dwcs-pip")], upB = $(".dwcs-up");
  const card = $(".dwcs-card"), cardCv = $(".dwcs-slot canvas"), hint = $(".dwcs-hint"), sum = $(".dwcs-sum"), grid = $(".dwcs-grid"), collectB = $(".dwcs-collect"), fxL = $(".dwcs-fx"), flashL = $(".dwcs-flash"), cv = $(".dwcs-gl");
  const setTitle = t => { title.textContent = CH.NAMES[t] || t; el.setAttribute("aria-label", CH.NAMES[t] || t); };
  setTitle(startTier);

  // ---- WebGL (one context: chest scene full-screen + item scene rendered into a viewport and copied to the card/tile canvases)
  const gl = new T.WebGLRenderer({ canvas: cv, antialias: !low, alpha: true, powerPreference: "low-power" }); gl.setClearColor(0x000000, 0); gl.outputColorSpace = T.SRGBColorSpace;
  const lights = sc => { sc.add(new T.HemisphereLight(0xffffff, 0x444466, 1.5)); const s = new T.DirectionalLight(0xffffff, 2.0); s.position.set(-0.6, 1, 0.9); sc.add(s); const r = new T.DirectionalLight(0xffffff, 1.3); r.position.set(0.7, 0.3, -0.6); sc.add(r); };
  const scene = new T.Scene(); lights(scene); const cam = new T.OrthographicCamera(0, 1, 0, -1, 1, 4000); cam.position.set(0, 0, 1000);
  const iScene = new T.Scene(); lights(iScene); const iCam = new T.OrthographicCamera(-52, 52, 52, -52, 1, 2000); iCam.position.set(0, 4, 600); iCam.lookAt(0, 4, 0);
  const kit = CH.makeKit(T, {}); const ch = CH.create({ T, kit, tier: startTier, quality: low ? "low" : "high", rm }); scene.add(ch.group);
  let W = 1, H = 1, dpr = 1, cs = 1, restY = 0;
  function layout() {
    const r = el.getBoundingClientRect(); W = Math.max(200, r.width || innerWidth); H = Math.max(300, r.height || innerHeight); dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 2);
    gl.setPixelRatio(dpr); gl.setSize(W, H, false); cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.updateProjectionMatrix();
    cs = Math.min(W * 0.52 / 64, H * 0.2 / 44); restY = H * 0.6; el.style.setProperty("--chestY", restY + "px");
  }
  layout(); const onResize = () => layout(); addEventListener("resize", onResize);

  // ---- item models
  const ST = window.R3D_STUDIO, I = window.IDENTITY;
  function poseBird(b, t) {
    try {
      ST.poseSwift(b, { menu: false, palId: "tornis", vy: 0, since: null, dead: false, blink: false, happy: false }, 2 + t, true);
      const prof = (ST.FLIGHT_BASE && (ST.FLIGHT_BASE[b.plan] || ST.FLIGHT_BASE.tornisA));
      if (b.fw && ST.poseFeather && prof) ST.poseFeather(b.fw, { phi: rm ? 0.06 : (t * 1.25) % 1, w: 1, dive: 0, dead: 0, amp: 1, rm: false, t: 2 + t, glideOsc: 0, profile: prof });
      b.rig.position.set(0, 0, 0); b.rig.rotation.set(0.22, -0.28, 0.1); const vs = b.vis ? clamp(b.vis.s, 0.7, 1.15) : 1; b.rig.scale.setScalar(vs);
      const sc = b.root.getObjectByName("scarfTails"); if (sc && ST.poseScarfTails) ST.poseScarfTails(sc, 2 + t, 0, rm, null);
    } catch (e) {}
  }
  const owned = [];
  function buildModel(it) {
    const m = it.model || {}, g = new T.Group(); g.userData.kind = m.kind || "feather";
    try {
      if (ST && ST.makeSwift && (m.kind === "bird" || m.kind === "gear" || m.kind === "scarf")) {
        const bid = m.kind === "bird" ? (m.bird || it.id) : (m.bird || "tornis");
        const pal = m.pal || (I && I.BIRD_PAL && (I.BIRD_PAL[bid] || I.BIRD_PAL.tornis)) || DEF_PAL, plan = (ST.BIRD_PLAN && ST.BIRD_PLAN[bid]) || "tornisA";
        const b = ST.makeSwift(pal, plan), swift = plan === "tornisA" || plan === "glod" || plan === "frost";
        if (m.kind === "scarf") ST.buildScarf(b, m.col || "#FFC83A", m.col2); else if (swift) ST.buildScarf(b, pal[5]);
        const gid = m.item || it.id; if (m.kind === "gear" && ST.ITEMS && ST.ITEMS[gid]) ST.equipItem(b, gid);
        poseBird(b, 0); b.root.position.y = -6; g.add(b.root); g.userData.bird = b; return g;
      }
    } catch (e) { CH.stageErr = String(e && e.message || e); }
    if (m.kind === "coins") {
      const mat = new T.MeshLambertMaterial({ color: 0xFFC93F, emissive: 0x3A2400 }), edge = new T.MeshLambertMaterial({ color: 0xD99A1E }); owned.push(mat, edge);
      const geo = new T.CylinderGeometry(15, 15, 4.2, 28); owned.push(geo);
      for (let i = 0; i < 4; i++) { const c = new T.Mesh(geo, [edge, mat, mat]); c.position.set((i % 2 ? 6 : -5) + (i === 3 ? 2 : 0), -20 + i * 4.9, i * 0.5); c.rotation.set(0.12, i * 0.7, 0.04 * (i - 1.5)); g.add(c); }
      const top = new T.Mesh(geo, [edge, mat, mat]); top.position.set(4, 14, 6); top.rotation.set(1.25, 0, 0.2); g.add(top); return g;
    }
    const fm = new T.MeshBasicMaterial({ color: new T.Color(RCOL[it.rarity] || "#FFFFFF"), vertexColors: true, side: T.DoubleSide }); owned.push(fm);
    const f = new T.Mesh(kit.featherGeo, fm); f.scale.setScalar(30); f.rotation.set(0, 0, Math.PI / 2 - 0.5); g.add(f); return g;
  }
  function disposeModel(g) { if (!g) return; g.parent && g.parent.remove(g); g.traverse(o => { if (o.geometry && o.geometry !== kit.featherGeo && o.geometry !== kit.starGeo && !o.geometry.userData.shared) { try { o.geometry.dispose(); } catch (e) {} } }); }
  function renderItem(g, t, px, target, yaw) { // item scene → bottom-left viewport of the GL canvas → copy into a 2D canvas
    if (!g) return; const b = g.userData.bird;
    if (b) { poseBird(b, t); b.root.rotation.y = yaw != null ? yaw : rm ? -0.25 : -0.25 + Math.sin(t * 0.9) * 1.1 + t * 0.35; b.root.rotation.x = 0.08; } else g.rotation.y = yaw != null ? yaw + 0.6 : rm ? 0.4 : t * 1.1;
    if (g.parent !== iScene) iScene.add(g);
    const S = Math.min(px, W, H); gl.setScissorTest(true); gl.setViewport(0, 0, S, S); gl.setScissor(0, 0, S, S); gl.clear(); gl.render(iScene, iCam); gl.setScissorTest(false);
    const c2 = target.getContext("2d"), dp = Math.round(S * dpr); if (target.width !== dp) { target.width = dp; target.height = dp; }
    c2.clearRect(0, 0, dp, dp); try { c2.drawImage(cv, 0, cv.height - dp, dp, dp, 0, 0, dp, dp); } catch (e) {}
    gl.setViewport(0, 0, W, H); gl.clear();
  }

  // ---- FX helpers (DOM; skipped under reduced motion)
  function dust(x, y) { if (rm) return; for (let i = 0; i < (low ? 4 : 7); i++) { const d = document.createElement("div"); d.className = "dwcs-dust"; d.style.left = (x + (i - 3) * 16) + "px"; d.style.top = y + "px"; d.style.setProperty("--dx", ((i - 3) * 22) + "px"); fxL.appendChild(d); setTimeout(() => d.remove(), 950); } }
  function sparks(x, y, n) { if (rm) return; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + 0.3, r = 60 + (i * 37 % 50), s = document.createElement("div"); s.className = "dwcs-spark"; s.style.left = x + "px"; s.style.top = y + "px"; s.style.setProperty("--dx", Math.cos(a) * r + "px"); s.style.setProperty("--dy", Math.sin(a) * r * 0.8 - 20 + "px"); fxL.appendChild(s); setTimeout(() => s.remove(), 850); } }
  function flash() { if (rm) return; flashL.classList.remove("go"); void flashL.offsetWidth; flashL.classList.add("go"); }

  // ---- state machine
  let st = "drop", t = 0, sT = 0, taps = 0, shakeT = 0, landed = false, ci = -1, cardM = null, cardT = 0, upgraded = false, dead = false, raf = 0, last = performance.now(), collected = false;
  const L = { drops: 0, taps: 0, cards: 0, flashes: 0, sfx: [] }; const _sfx = sfx; const sfxL = n => { L.sfx.push(n); _sfx(n); };
  const go = s => { st = s; sT = 0; el.dataset.state = s; };
  go("drop"); sfxL("drop");
  function showCard(i) {
    ci = i; disposeModel(cardM); cardM = null; cardT = 0; const it = items[i]; const rc = RCOL[it.rarity];
    card.className = "dwcs-card " + it.rarity; card.style.setProperty("--rc", rc); card.style.setProperty("--rcA", hexA(rc, 0.38)); card.style.setProperty("--rcL", hexA(rc, 0.75));
    $(".dwcs-banner").textContent = RN[it.rarity]; $(".dwcs-name").textContent = it.name || it.id || ""; $(".dwcs-type").textContent = it.type || "";
    const tag = $(".dwcs-tag"); tag.className = "dwcs-tag" + (it.dup ? " dup" : ""); tag.textContent = it.dup ? "DUBBLETT" : it.isNew === false ? "" : "NYTT"; tag.hidden = !tag.textContent;
    const dupE = $(".dwcs-dup"); if (it.dup) { const g = (it.dup.gain || []).map(x => "+" + x.n + " " + (CUR[x.cur] || x.cur)).join(" · "); dupE.innerHTML = "<b>" + esc(it.dup.text || "Dubblett") + "</b>" + (g ? " → " + esc(g) : ""); dupE.hidden = false; } else dupE.hidden = true;
    void card.offsetWidth; card.classList.add("show");
    count.hidden = false; count.textContent = (items.length - i - 1) + " kvar"; hint.classList.add("on");
    cardM = buildModel(it); L.cards++;
    sfxL(it.rarity === "legendary" ? "cardLegendary" : rIdx(it.rarity) >= 2 ? "cardRare" : "card"); if (it.dup) setTimeout(() => sfxL("dup"), 280);
  }
  function toSummary() {
    if (st === "summary" || st === "closing") return; disposeModel(cardM); cardM = null; card.classList.remove("show"); card.style.opacity = "0"; hint.classList.remove("on"); prompt.classList.remove("on");
    if (!ch.revealed) { ch.open(best); ch.update(2.2); }
    go("summary"); skipB.hidden = true; count.hidden = true; ch.fxK = 0.25;
    grid.innerHTML = ""; const S = Math.min(140, Math.round((Math.min(W, 380) - 40) / 3));
    items.forEach((it, i) => {
      const rc = RCOL[it.rarity], tile = document.createElement("div"); tile.className = "dwcs-tile"; tile.style.setProperty("--rc", rc); tile.style.setProperty("--rcA", hexA(rc, 0.35)); tile.style.animationDelay = (rm ? 0 : i * 0.06) + "s";
      const tc = document.createElement("canvas"); tile.appendChild(tc);
      const g = (it.dup ? (it.dup.gain || []).map(x => "+" + x.n + " " + (CUR[x.cur] || x.cur)).join(" · ") : "");
      tile.insertAdjacentHTML("beforeend", `<i>${esc(RN[it.rarity])}</i><b>${esc(it.name || it.id)}</b>${g ? `<small>${esc(g)}</small>` : ""}`); grid.appendChild(tile);
      const m = buildModel(it); renderItem(m, 0.6 + i * 0.4, S, tc, -0.3); disposeModel(m);
    });
    sum.classList.add("on"); setTimeout(() => { try { collectB.focus({ preventScroll: true }); } catch (e) {} }, 50); sfxL("collect");
  }
  function tap() {
    if (dead) return;
    if (st === "drop" && landed) go("prompt");
    if (st === "prompt") {
      taps++; L.taps++; pips.forEach((p, i) => p.classList.toggle("on", i < taps)); shakeT = rm ? 0 : 0.34; ch.charge = taps / TAPS * 0.9; sfxL("tap");
      if (fromTier && !upgraded && startTier !== tier && taps === Math.min(2, TAPS)) { upgraded = true; ch.setTier(tier); setTint(tier); setTitle(tier); upB.classList.add("on"); flash(); L.flashes++; sfxL("upgrade"); sparks(W / 2, restY - 40 * cs, low ? 6 : 10); }
      if (taps >= TAPS) { go("burst"); prompt.classList.remove("on"); ch.charge = 0; ch.open(best); flash(); L.flashes++; sfxL("burst"); sparks(W / 2, restY - 30 * cs, low ? 8 : 14); }
      return;
    }
    if (st === "cards" && cardT > (rm ? 0.15 : 0.35)) { if (ci + 1 < items.length) showCard(ci + 1); else toSummary(); }
  }
  function skip() { if (st === "summary" || st === "closing") return; sfxL("skip"); toSummary(); }
  function close() { if (dead || st === "closing") return; go("closing"); el.classList.add("out"); setTimeout(() => { dispose(); if (opts.onClose) try { opts.onClose(); } catch (e) {} }, rm ? 120 : 320); }
  function collect() { if (collected) return; collected = true; if (opts.onCollect) try { opts.onCollect(items); } catch (e) {} close(); }
  el.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; e.preventDefault(); tap(); });
  el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { if (e.target.closest && e.target.closest("button")) return; e.preventDefault(); tap(); } else if (e.key === "Escape") { e.preventDefault(); st === "summary" ? collect() : skip(); } });
  skipB.addEventListener("click", e => { e.stopPropagation(); skip(); });
  collectB.addEventListener("click", e => { e.stopPropagation(); collect(); });

  function step(dt) {
    if (dead) return; dt = clamp(dt || 0, 0, 0.1); t += dt; sT += dt; cardT += dt;
    const g = ch.group; let y = restY, s = cs, rx = 0, rz = 0;
    if (st === "drop") {
      const D = rm ? 0.01 : 0.9, k = clamp(sT / D, 0, 1); y = rm ? restY : -120 + (restY + 120) * outBounce(k);
      if (!landed && (rm || k > 0.36)) { landed = true; L.drops++; dust(W / 2, restY + 6); sparks(W / 2, restY - 30 * cs, low ? 4 : 8); }
      if (k >= 1 && sT > D + (rm ? 0.2 : 0.15)) { go("prompt"); prompt.classList.add("on"); }
    } else if (st === "prompt") { prompt.classList.add("on"); }
    else if (st === "burst") { if (sT > (rm ? 0.6 : 1.25)) { go("cards"); showCard(0); } }
    if (st === "cards" || st === "summary") { const k = rm ? 1 : sstep(sT / 0.5); const tY = H * 0.95; y = st === "summary" ? tY : restY + (tY - restY) * k; s = cs * (st === "summary" ? 0.72 : 1 - 0.28 * k); ch.fxK = st === "summary" ? 0.2 : 1 - 0.75 * k; }
    if (shakeT > 0) { shakeT = Math.max(0, shakeT - dt); const k = shakeT / 0.34; rz = Math.sin(t * 58) * 0.09 * k; rx = Math.sin(t * 41) * 0.03 * k; s *= 1 + 0.06 * k; }
    if (st === "prompt" && !rm) s *= 1 + 0.018 * taps * Math.sin(t * 9);
    g.position.set(W / 2, -y, 0); g.scale.setScalar(s); g.rotation.set(rx, 0, rz);
    ch.update(dt);
    gl.setViewport(0, 0, W, H); gl.clear();
    if (cardM && st === "cards") { const r = cardCv.getBoundingClientRect(); renderItem(cardM, cardT, Math.max(64, Math.min(r.width, r.height)), cardCv); }
    gl.render(scene, cam);
  }
  function loop() { if (dead) return; const now = performance.now(); step((now - last) / 1000); last = now; raf = requestAnimationFrame(loop); }
  function dispose() { if (dead) return; dead = true; cancelAnimationFrame(raf); removeEventListener("resize", onResize); disposeModel(cardM); try { ch.dispose(); } catch (e) {} owned.forEach(o => { try { o.dispose(); } catch (e) {} }); try { gl.dispose(); gl.forceContextLoss && gl.forceContextLoss(); } catch (e) {} el.remove(); if (CH.stage === api) CH.stage = null; }
  const api = { el, state: () => st, tap, skip, collect, close, step, dispose, items, tier, upgradedFrom: fromTier,
    info: () => ({ state: st, tier: ch.tier, startTier, finalTier: tier, upgraded, taps, card: ci, items: items.length, best, rm, low, chest: ch.state, cards: L.cards, flashes: L.flashes, sfx: L.sfx.slice(), err: CH.stageErr || null }) };
  requestAnimationFrame(() => el.classList.add("on")); try { el.focus({ preventScroll: true }); } catch (e) {}
  if (opts.manual) { /* tests drive step() */ } else raf = requestAnimationFrame(loop);
  CH.stage = api; return api;
}
CH.openStage = openStage; CH.sampleLoot = sampleLoot; CH.STAGE_VERSION = "stage-1.0";

/* ---------- in-game debug entry (?chestopen= / ?chestpreview=) ---------- */
try {
  const Q = new URLSearchParams(location.search), q = Q.get("chestopen") != null ? Q.get("chestopen") : Q.get("chestpreview");
  if (q != null && !window.__DW_CHESTS_DEMO_PAGE) {
    const tier = TIERS.includes(q) ? q : "gold", n = parseInt(Q.get("items"), 10) || (Q.get("chestopen") != null ? 5 : 1), rar = RFX[Q.get("rarity")] ? Q.get("rarity") : "legendary";
    const up = TIERS.includes(Q.get("upgraded")) ? Q.get("upgraded") : null, rmQ = Q.get("rm") === "1" ? true : undefined;
    const start = () => { const S3 = window.Render3D; const low = S3 && S3._R && S3._R.quality === "low"; CH.debugStage = openStage(document.body, { tier, items: sampleLoot(n, rar), upgradedFrom: up, quality: low ? "low" : "high", rm: rmQ, onClose: () => { CH.debugStage = null; } }); };
    if (document.readyState === "complete") setTimeout(start, 300); else addEventListener("load", () => setTimeout(start, 300));
  }
} catch (e) { CH.stageErr = String(e && e.message || e); }
})();
