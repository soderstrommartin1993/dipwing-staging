/* ============================================================
   DIPWING — src/qp-styles.js · isolerad CSS-modul för Quests + Profil (?qp=1).
   Stil enligt butiksskissen (stor-ui-premium-ref): navy glaspaneler, guldkanter, kraftiga kort, fet vit displayfont.
   Alla färger/mått är CSS-variabler (--qp-*) så att premium-designsystemet (review/stor-ui-premium) kan ta över
   genom att bara mappa sina tokens hit (se QUESTS_PROFILE.md · Merge-plan). Injiceras ENDAST när flaggan är på.
   ============================================================ */
(function () {
"use strict";
window.QP_STYLES = `
:root{--qp-navy:#16204a;--qp-navy-2:#0c1332;--qp-glass:rgba(24,34,84,.86);--qp-glass-2:rgba(38,52,118,.78);--qp-gold:#f2c14e;--qp-gold-2:#ffe08a;
--qp-gold-deep:#a8741a;--qp-text:#ffffff;--qp-muted:#c3cdf5;--qp-green:#4fd27a;--qp-coral:#ff6b4a;--qp-r:18px;--qp-r-s:12px;
--qp-font:var(--font-display,"Baloo 2","Fredoka","Nunito",system-ui,sans-serif);--qp-shadow:0 6px 0 rgba(5,9,30,.55),0 10px 24px rgba(5,9,30,.45)}
#qpOv{position:fixed;inset:0;z-index:40;display:flex;flex-direction:column;color:var(--qp-text);font-family:"Nunito",system-ui,sans-serif;
background:radial-gradient(120% 70% at 50% 0%,rgba(60,80,170,.55),rgba(12,19,50,.0) 60%),linear-gradient(180deg,rgba(14,22,60,.97),rgba(8,12,34,.99));text-align:left;
padding:calc(10px + env(safe-area-inset-top,0px)) 12px calc(12px + env(safe-area-inset-bottom,0px));overflow:hidden;-webkit-tap-highlight-color:transparent}
#qpOv[hidden]{display:none}
#qpOv *{box-sizing:border-box}
.qp-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.qp-back{width:44px;height:44px;border-radius:50%;border:3px solid var(--qp-gold);background:linear-gradient(180deg,#2a3a86,#16204a);color:#fff;font:900 22px/1 var(--qp-font);
box-shadow:var(--qp-shadow);cursor:pointer;flex:0 0 auto}
.qp-h1{flex:1;margin:0;font:900 30px/1 var(--qp-font);letter-spacing:.3px;text-shadow:0 3px 0 rgba(5,9,30,.7);display:flex;align-items:center;gap:8px}
.qp-h1 .qp-ico{font-size:28px}
.qp-sub{color:var(--qp-muted);font-size:12.5px;margin:-2px 0 8px 54px}
.qp-tabs{display:flex;gap:6px;padding:5px;border-radius:999px;background:rgba(6,10,32,.55);border:2px solid rgba(242,193,78,.35);margin-bottom:10px}
.qp-tab{flex:1;min-height:40px;border-radius:999px;border:0;background:transparent;color:var(--qp-muted);font:800 13.5px/1.1 var(--qp-font);cursor:pointer;position:relative;padding:4px 6px}
.qp-tab.on{background:linear-gradient(180deg,#ffe08a,#f2b33a);color:#3a2408;box-shadow:inset 0 -3px 0 rgba(140,80,10,.45)}
.qp-tab .qp-dot{position:absolute;top:4px;right:8px;width:9px;height:9px;border-radius:50%;background:var(--qp-coral);border:2px solid #fff}
.qp-scroll{flex:1;overflow:auto;padding:2px 2px 16px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.qp-scroll::-webkit-scrollbar{display:none}
.qp-panel{background:var(--qp-glass);border:2.5px solid rgba(242,193,78,.75);border-radius:var(--qp-r);padding:12px;margin-bottom:10px;box-shadow:var(--qp-shadow)}
.qp-sec{font:900 18px/1.1 var(--qp-font);margin:4px 2px 8px;display:flex;align-items:center;gap:6px;text-shadow:0 2px 0 rgba(5,9,30,.6)}
.qp-sec small{margin-left:auto;font:700 11.5px/1 "Nunito",sans-serif;color:var(--qp-muted);background:rgba(6,10,32,.5);padding:5px 9px;border-radius:999px}
.qp-quest{display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center;background:var(--qp-glass-2);border:2px solid rgba(255,255,255,.14);border-radius:var(--qp-r-s);padding:10px 11px;margin-bottom:8px}
.qp-quest.done{border-color:var(--qp-gold);background:linear-gradient(180deg,rgba(90,70,20,.55),rgba(38,52,118,.8))}
.qp-quest.paid{opacity:.62}
.qp-qt{font:800 15px/1.2 "Nunito",sans-serif;text-align:left}
.qp-tier{display:inline-block;font:900 10px/1 var(--qp-font);text-transform:uppercase;letter-spacing:.6px;padding:3px 6px;border-radius:6px;margin-right:6px;vertical-align:2px;background:#2f8f5a}
.qp-tier.medium{background:#2f6fbf}.qp-tier.hard{background:#b2452e}.qp-tier.pass{background:#7a3fd8}.qp-tier.ev{background:#c2393f}
.qp-bar{grid-column:1/2;height:12px;border-radius:999px;background:rgba(5,9,30,.6);border:1.5px solid rgba(255,255,255,.18);overflow:hidden;position:relative}
.qp-bar i{position:absolute;inset:0 auto 0 0;background:linear-gradient(180deg,#8ff0a8,#33b862);border-radius:999px}
.qp-bar b{position:absolute;inset:0;font:800 9.5px/12px "Nunito",sans-serif;text-align:center;color:#fff;text-shadow:0 1px 1px #000}
.qp-rw{grid-row:1/3;grid-column:2;display:flex;flex-direction:column;align-items:center;gap:6px;min-width:84px}
.qp-pill{display:inline-flex;align-items:center;gap:4px;background:linear-gradient(180deg,#ffe9a8,#f2c14e);color:#3a2408;font:900 13px/1 var(--qp-font);padding:6px 9px;border-radius:999px;border:2px solid #fff3c4;white-space:nowrap}
.qp-pill.xp{background:linear-gradient(180deg,#d9c2ff,#9b6ae8);color:#1d0b44;border-color:#efe4ff}
.qp-pill.cos{background:linear-gradient(180deg,#bfefff,#5fb8e8);color:#06263a;border-color:#e6f8ff}
.qp-btn{min-height:40px;border-radius:12px;border:2.5px solid #fff3c4;background:linear-gradient(180deg,#ffe08a,#f2a92e);color:#3a2408;font:900 14px/1 var(--qp-font);padding:0 12px;cursor:pointer;box-shadow:0 4px 0 #a8741a}
.qp-btn:disabled{filter:grayscale(.8);opacity:.55;box-shadow:none;cursor:default}
.qp-btn.ghost{background:rgba(6,10,32,.5);color:#fff;border-color:rgba(242,193,78,.6);box-shadow:none;min-height:34px;font-size:12px}
.qp-note{color:var(--qp-muted);font-size:12px;line-height:1.35;margin:6px 2px}
.qp-chests{display:flex;gap:8px;flex-wrap:wrap}
.qp-chest{display:flex;align-items:center;gap:6px;background:rgba(6,10,32,.5);border-radius:12px;padding:6px 10px;font:800 12.5px/1 "Nunito",sans-serif;border:2px solid var(--c,#7cc0ee)}
.qp-chest i{width:18px;height:14px;border-radius:4px 4px 3px 3px;background:var(--c,#7cc0ee);box-shadow:inset 0 -5px 0 rgba(0,0,0,.25),inset 0 2px 0 rgba(255,255,255,.5)}
/* profile */
.qp-hero{position:relative;border-radius:var(--qp-r);border:3px solid var(--qp-gold);overflow:hidden;box-shadow:var(--qp-shadow);margin-bottom:10px;padding:14px 12px 12px;
background:linear-gradient(135deg,var(--bn-a,#7CC66A),var(--bn-b,#2E7D4F))}
.qp-hero:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,12,34,.05),rgba(8,12,34,.62));pointer-events:none}
.qp-hero>*{position:relative;z-index:1}
.qp-hrow{display:flex;gap:12px;align-items:center}
.qp-ava{width:92px;height:92px;border-radius:50%;flex:0 0 auto;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#3a56b8,#16204a);
border:5px solid var(--fr,#C9D6FF);box-shadow:0 0 0 3px rgba(8,12,34,.7),0 6px 14px rgba(0,0,0,.45);overflow:hidden}
.qp-ava img,.qp-ava svg{width:88%;height:auto;display:block}
.qp-name{font:900 24px/1.05 var(--qp-font);text-shadow:0 3px 0 rgba(5,9,30,.75);word-break:break-word;display:flex;align-items:center;gap:6px}
.qp-edit{border:0;background:rgba(255,255,255,.18);color:#fff;border-radius:8px;width:30px;height:30px;font-size:15px;cursor:pointer}
.qp-title{display:inline-block;margin-top:5px;font:900 13px/1 var(--qp-font);color:#3a2408;background:linear-gradient(180deg,#ffe9a8,#f2c14e);padding:5px 10px;border-radius:999px;border:2px solid #fff3c4}
.qp-chips{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
.qp-chip{display:inline-flex;align-items:center;gap:5px;background:rgba(6,10,32,.62);border:2px solid rgba(242,193,78,.7);padding:5px 9px;border-radius:999px;font:800 12px/1 "Nunito",sans-serif}
.qp-namebox{display:flex;gap:6px;margin-top:10px}
.qp-namebox input{flex:1;min-width:0;height:40px;border-radius:10px;border:2px solid var(--qp-gold);background:#0c1332;color:#fff;font:800 16px "Nunito",sans-serif;padding:0 10px}
.qp-err{color:#ffb4a4;font-size:12px;margin-top:4px;min-height:14px}
.qp-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.qp-stat{background:var(--qp-glass);border:2.5px solid rgba(242,193,78,.6);border-radius:14px;padding:9px 6px 8px;text-align:center;box-shadow:0 4px 0 rgba(5,9,30,.5)}
.qp-stat b{display:block;font:900 21px/1 var(--qp-font);color:var(--qp-gold-2);text-shadow:0 2px 0 rgba(5,9,30,.7)}
.qp-stat span{display:block;margin-top:4px;font:700 11px/1.15 "Nunito",sans-serif;color:var(--qp-muted)}
.qp-favs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.qp-fav{aspect-ratio:1/0.9;border-radius:14px;border:2.5px solid rgba(242,193,78,.7);background:radial-gradient(circle at 50% 30%,#3a56b8,#16204a);display:grid;place-items:center;position:relative;overflow:hidden}
.qp-fav img{width:84%}
.qp-fav em{position:absolute;bottom:4px;left:0;right:0;text-align:center;font:800 11px/1 var(--qp-font);font-style:normal;text-shadow:0 1px 2px #000}
.qp-ach{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:center;background:var(--qp-glass-2);border-radius:12px;padding:9px 10px;margin-bottom:7px;border:2px solid rgba(255,255,255,.12)}
.qp-medal{width:40px;height:40px;border-radius:50%;grid-row:1/3;display:grid;place-items:center;font:900 15px/1 var(--qp-font);border:3px solid rgba(255,255,255,.7);background:#39446e;color:#fff}
.qp-medal.brons{background:radial-gradient(circle at 35% 30%,#f1b98a,#a8642e)}.qp-medal.silver{background:radial-gradient(circle at 35% 30%,#ffffff,#9aa6b8)}
.qp-medal.guld{background:radial-gradient(circle at 35% 30%,#fff1b0,#d39a1e)}.qp-medal.mastare{background:radial-gradient(circle at 35% 30%,#ffb19c,#d8402a)}
.qp-an{font:800 14px/1.15 "Nunito",sans-serif;display:flex;gap:6px;align-items:center}
.qp-pips{margin-left:auto;display:flex;gap:3px}
.qp-pips i{width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,.2)}
.qp-pips i.brons{background:#c98a4b}.qp-pips i.silver{background:#dfe5ee}.qp-pips i.guld{background:#f2c14e}.qp-pips i.mastare{background:#ff6b4a}
.qp-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.qp-item{border-radius:12px;border:2.5px solid rgba(255,255,255,.18);background:rgba(6,10,32,.5);padding:6px 4px;text-align:center;color:#fff;cursor:pointer;min-height:84px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font:800 10.5px/1.1 "Nunito",sans-serif}
.qp-item.on{border-color:var(--qp-gold);box-shadow:0 0 0 2px rgba(242,193,78,.4)}
.qp-item.locked{opacity:.45;filter:grayscale(.7)}
.qp-item .qp-mini{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;overflow:hidden;background:radial-gradient(circle at 50% 35%,#3a56b8,#16204a)}
.qp-item .qp-mini img,.qp-item .qp-mini svg{width:90%}
.qp-titles{display:grid;grid-template-columns:repeat(2,1fr);gap:7px}
.qp-titles .qp-item{min-height:44px;font-size:12.5px}
body.qp-on .quest-box,body.qp-on #dailyMissions{display:none!important}
body.qp-on .dw2-avatar-art img{width:100%;height:100%;object-fit:contain;display:block}
@media (max-height:600px){.qp-h1{font-size:24px}.qp-ava{width:72px;height:72px}.qp-stat b{font-size:18px}.qp-grid{grid-template-columns:repeat(4,1fr)}}
@media (prefers-reduced-motion:reduce){#qpOv *{transition:none!important;animation:none!important}}
`;
})();
