/* ============================================================
   DIPWING — src/modes-styles.js · isolerad CSS för Spellägen/Topplistor/Multiplayer/Rankat (?modes=1).
   Premiumstil enligt butiksskissen (stor-ui-premium-ref): navy glas, guldkanter, kraftiga kort, fet vit displayfont.
   Tokens --mo-* faller tillbaka på premiumlagrets tokens om de finns (review/stor-ui-premium), annars egna värden.
   Injiceras ENDAST med flaggan (lazy från src/game/47-modes.js).
   ============================================================ */
(function () {
"use strict";
window.MODES_STYLES = `
:root{--mo-navy:var(--dwp-navy,#16204a);--mo-glass:rgba(24,34,84,.88);--mo-gold:var(--dwp-gold,#f2c14e);--mo-gold-2:#ffe08a;--mo-text:#fff;--mo-muted:#c9d2f7;
--mo-green:#4fd27a;--mo-coral:#ff6b4a;--mo-violet:#8f6bff;--mo-r:18px;--mo-font:"Baloo 2","Fredoka","Nunito",system-ui,sans-serif;--mo-shadow:0 6px 0 rgba(5,9,30,.55),0 10px 24px rgba(5,9,30,.45)}
#moOv{position:fixed;inset:0;z-index:41;display:flex;flex-direction:column;color:var(--mo-text);font-family:"Nunito",system-ui,sans-serif;text-align:left;
background:radial-gradient(120% 70% at 50% 0%,rgba(70,90,190,.55),rgba(12,19,50,0) 60%),linear-gradient(180deg,rgba(14,22,60,.97),rgba(8,12,34,.99));
padding:calc(10px + env(safe-area-inset-top,0px)) 12px calc(12px + env(safe-area-inset-bottom,0px));overflow:hidden;-webkit-tap-highlight-color:transparent}
#moOv[hidden],#moRest[hidden]{display:none}
#moOv *,#moRest *{box-sizing:border-box}
.mo-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.mo-back{width:44px;height:44px;border-radius:50%;border:3px solid var(--mo-gold);background:linear-gradient(180deg,#2a3a86,#16204a);color:#fff;font:900 22px/1 var(--mo-font);box-shadow:var(--mo-shadow);cursor:pointer;flex:0 0 auto}
.mo-h1{flex:1;margin:0;font:900 30px/1 var(--mo-font);text-shadow:0 3px 0 rgba(5,9,30,.7)}
.mo-tabs{display:flex;gap:5px;padding:5px;border-radius:999px;background:rgba(6,10,32,.6);border:2px solid rgba(242,193,78,.4);margin-bottom:10px}
.mo-tab{flex:1;min-height:40px;border-radius:999px;border:0;background:transparent;color:var(--mo-muted);font:800 13px/1.1 var(--mo-font);cursor:pointer;padding:4px 4px}
.mo-tab.on{background:linear-gradient(180deg,#ffe08a,#f2b33a);color:#3a2408;box-shadow:inset 0 -3px 0 rgba(140,80,10,.45)}
.mo-scroll{flex:1;overflow:auto;padding:2px 2px 16px;scrollbar-width:none}.mo-scroll::-webkit-scrollbar{display:none}
.mo-card{position:relative;background:var(--mo-glass);border:2.5px solid rgba(242,193,78,.75);border-radius:var(--mo-r);padding:12px;margin-bottom:10px;box-shadow:var(--mo-shadow);overflow:hidden}
.mo-card.hero{background:linear-gradient(160deg,#3550c8 0%,#1d2a78 55%,#141c52 100%);border-color:var(--mo-gold)}
.mo-card.hc{background:linear-gradient(160deg,#5a2240,#2a1236 70%);border-color:#ff8a5a}
.mo-card.ev{background:linear-gradient(160deg,#2b5a7a,#132a48 70%)}
.mo-card h3{margin:0 0 2px;font:900 21px/1.1 var(--mo-font);display:flex;align-items:center;gap:8px}
.mo-card p{margin:2px 0 8px;color:var(--mo-muted);font-size:13px;line-height:1.3}
.mo-kicker{display:inline-block;font:800 11px/1 var(--mo-font);letter-spacing:.6px;text-transform:uppercase;color:#3a2408;background:linear-gradient(180deg,#ffe08a,#f2b33a);border-radius:999px;padding:4px 8px;margin-bottom:6px}
.mo-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mo-btn{min-height:44px;padding:8px 16px;border-radius:14px;border:2.5px solid #7a4a08;background:linear-gradient(180deg,#ffd35c,#f29a1a);color:#3a1d02;font:900 17px/1 var(--mo-font);box-shadow:0 4px 0 #8a4a06;cursor:pointer}
.mo-btn.green{background:linear-gradient(180deg,#7fe39a,#2fb35a);border-color:#145a2a;box-shadow:0 4px 0 #145a2a;color:#06280f}
.mo-btn.ghost{background:rgba(255,255,255,.08);border-color:rgba(242,193,78,.7);color:#fff;box-shadow:none}
.mo-btn[disabled]{opacity:.5;cursor:default}
.mo-pill{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:rgba(6,10,32,.55);border:1.5px solid rgba(242,193,78,.55);font:800 12px/1 var(--mo-font);color:#fff}
.mo-ms{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:6px 0 8px}
.mo-m{border-radius:12px;padding:6px 4px;text-align:center;background:rgba(6,10,32,.45);border:2px solid rgba(255,255,255,.18);font:800 11px/1.15 var(--mo-font);color:var(--mo-muted)}
.mo-m b{display:block;font-size:16px;color:#fff}.mo-m.done{border-color:var(--mo-green)}.mo-m.bank{border-color:var(--mo-gold);color:#fff}
.mo-chest{display:block;width:30px;height:24px;margin:2px auto 3px;border-radius:5px 5px 4px 4px;border:2px solid #1a1433;position:relative}
.mo-chest:after{content:"";position:absolute;left:-2px;right:-2px;top:7px;height:3px;background:#1a1433}
.mo-chest.silver{background:linear-gradient(180deg,#eef3f8,#9aa9b8)}.mo-chest.guld{background:linear-gradient(180deg,#ffe48a,#d39a1c)}.mo-chest.mastar{background:linear-gradient(180deg,#ff9a7a,#c43a5a)}
.mo-chips{display:flex;gap:6px;overflow:auto;margin-bottom:8px;scrollbar-width:none}.mo-chips::-webkit-scrollbar{display:none}
.mo-chip{flex:0 0 auto;min-height:36px;padding:6px 12px;border-radius:999px;border:2px solid rgba(242,193,78,.55);background:rgba(6,10,32,.5);color:#fff;font:800 13px/1 var(--mo-font);cursor:pointer}
.mo-chip.on{background:linear-gradient(180deg,#ffe08a,#f2b33a);color:#3a2408;border-color:#7a4a08}
.mo-seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(6,10,32,.5);margin-bottom:8px}
.mo-seg button{flex:1;min-height:34px;border:0;border-radius:9px;background:transparent;color:var(--mo-muted);font:800 13px/1 var(--mo-font);cursor:pointer}
.mo-seg button.on{background:#2c3c8e;color:#fff;box-shadow:inset 0 0 0 2px var(--mo-gold)}
.mo-lb{list-style:none;margin:0;padding:0}
.mo-lb li{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:14px;margin-bottom:6px;background:rgba(6,10,32,.45);border:2px solid rgba(255,255,255,.12)}
.mo-lb li.me{border-color:var(--mo-gold);background:rgba(242,193,78,.16)}
.mo-rk{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 15px/1 var(--mo-font);background:#2c3c8e;flex:0 0 auto}
.mo-rk.r1{background:linear-gradient(180deg,#ffe08a,#d39a1c);color:#3a2408}.mo-rk.r2{background:linear-gradient(180deg,#f2f6fa,#9aa9b8);color:#1a1433}.mo-rk.r3{background:linear-gradient(180deg,#f0b07a,#a8642a);color:#2a1206}
.mo-nm{flex:1;min-width:0;font-weight:800;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mo-nm small{display:block;color:var(--mo-muted);font-weight:700;font-size:11px}
.mo-sc{font:900 18px/1 var(--mo-font);text-align:right}.mo-sc small{display:block;font:700 11px/1.2 "Nunito",sans-serif;color:var(--mo-muted)}
.mo-note{font-size:12px;color:var(--mo-muted);line-height:1.35;margin:6px 2px}
.mo-qr{display:flex;flex-direction:column;align-items:center;gap:8px;margin:8px 0}
.mo-qr canvas,.mo-qr img{background:#fff;border-radius:14px;padding:10px;border:3px solid var(--mo-gold);width:min(70vw,260px);height:auto;image-rendering:pixelated}
.mo-code{width:100%;min-height:64px;border-radius:12px;border:2px solid rgba(242,193,78,.6);background:rgba(6,10,32,.6);color:#fff;font:600 11px/1.3 ui-monospace,monospace;padding:8px;resize:vertical}
.mo-video{width:100%;max-height:240px;border-radius:14px;border:3px solid var(--mo-gold);background:#000;object-fit:cover}
.mo-mode{display:flex;align-items:center;gap:10px;padding:10px;border-radius:14px;margin-bottom:6px;background:rgba(6,10,32,.45);border:2px solid rgba(255,255,255,.14);cursor:pointer;width:100%;color:#fff;text-align:left;font:inherit}
.mo-mode.on{border-color:var(--mo-gold);background:rgba(242,193,78,.14)}.mo-mode[disabled]{opacity:.55;cursor:default}
.mo-mode b{display:block;font:900 16px/1.1 var(--mo-font)}.mo-mode small{color:var(--mo-muted);font-size:12px}
.mo-badge{width:96px;height:96px;margin:4px auto 6px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 30px/1 var(--mo-font);border:4px solid var(--mo-gold);box-shadow:var(--mo-shadow)}
.mo-badge.brons{background:radial-gradient(circle at 35% 30%,#f0b07a,#8a4a1a)}.mo-badge.silver{background:radial-gradient(circle at 35% 30%,#fff,#8a9aab)}.mo-badge.guld{background:radial-gradient(circle at 35% 30%,#fff2a8,#c9901a)}
.mo-badge.diamant{background:radial-gradient(circle at 35% 30%,#d8f6ff,#3a8fd6)}.mo-badge.mastare{background:radial-gradient(circle at 35% 30%,#ffb0c8,#7a2ac4)}
.mo-bar{height:12px;border-radius:999px;background:rgba(6,10,32,.6);overflow:hidden;border:1.5px solid rgba(255,255,255,.2)}.mo-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffe08a,#f2b33a)}
.mo-status{font:800 13px/1.3 var(--mo-font);color:var(--mo-gold-2);margin:6px 0}
#moRest{position:fixed;inset:0;z-index:42;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(6,10,30,.62);color:#fff;font-family:"Nunito",system-ui,sans-serif}
#moRest .mo-card{width:min(420px,100%);max-height:92vh;overflow:auto}
#moRest .mo-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
#moRest .mo-actions .mo-btn{font-size:15px;padding:8px 6px}
body.mo-mirror #gameCanvas,body.mo-mirror #gl3d{transform:scaleX(-1)}
@media (max-width:340px){.mo-h1{font-size:25px}.mo-tab{font-size:11.5px}.mo-card h3{font-size:18px}.mo-btn{font-size:15px;min-height:40px;padding:7px 12px}.mo-m{font-size:10px}}
@media (max-height:600px){.mo-card{padding:9px;margin-bottom:8px}.mo-card p{margin-bottom:5px}}
@media (prefers-reduced-motion:reduce){#moOv *,#moRest *{transition:none!important;animation:none!important}}
body.reduced-motion #moOv *,body.reduced-motion #moRest *{transition:none!important;animation:none!important}

/* lobby före match (t351u) */
.mo-lobby{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}
.mo-pl{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 8px;border-radius:var(--mo-r);background:var(--mo-glass);border:3px solid rgba(242,193,78,.35);box-shadow:var(--mo-shadow);text-align:center;min-width:0}
.mo-pl.ready{border-color:var(--mo-green);box-shadow:0 0 0 2px rgba(79,210,122,.35),var(--mo-shadow)}
.mo-pl.gone{opacity:.6;border-style:dashed}
.mo-pl .mo-av{width:72px;height:72px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#3a52b8,#16204a);border:3px solid var(--mo-gold);overflow:hidden;font-size:36px}
.mo-pl .mo-av img{width:100%;height:100%;object-fit:contain}
.mo-pl b{font:900 17px/1.1 var(--mo-font);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mo-pl small{color:var(--mo-muted);font:700 12px/1.2 "Nunito",system-ui,sans-serif}
.mo-pins{display:flex;gap:4px;min-height:24px;justify-content:center}.mo-pins span{width:24px;height:24px;display:grid;place-items:center}
.mo-redo{width:100%;min-height:52px;border-radius:14px;border:3px solid rgba(255,255,255,.25);background:linear-gradient(180deg,#3a4a96,#222d66);color:#fff;font:900 20px/1 var(--mo-font);letter-spacing:.06em;cursor:pointer;box-shadow:inset 0 -4px 0 rgba(0,0,0,.3)}
.mo-redo[aria-pressed="true"]{background:linear-gradient(180deg,#6ee59a,#2fae5c);border-color:#c9ffd9;color:#06301a}
.mo-redo:disabled{cursor:default;opacity:.85}
.mo-pl.nudge .mo-redo:not(:disabled){animation:moPulse 0.9s ease-in-out infinite}
@keyframes moPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
.mo-bubble{position:absolute;top:-10px;left:50%;transform:translateX(-50%);background:#fff;color:#16204a;border-radius:12px;padding:3px 9px;font:800 13px/1.2 var(--mo-font);white-space:nowrap;box-shadow:var(--mo-shadow)}
.mo-qc{display:flex;flex-wrap:wrap;gap:6px}.mo-qc button{min-height:40px;border-radius:999px;border:2px solid rgba(242,193,78,.45);background:rgba(6,10,32,.55);color:#fff;font:800 13px/1 var(--mo-font);padding:0 12px;cursor:pointer}
.mo-timer{height:8px;border-radius:999px;background:rgba(6,10,32,.6);overflow:hidden;margin:6px 0}.mo-timer i{display:block;height:100%;background:linear-gradient(90deg,var(--mo-gold),var(--mo-coral))}
.mo-code.big{font:800 15px/1.5 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em;min-height:96px}
#moCount{position:fixed;inset:0;z-index:45;display:grid;place-items:center;pointer-events:none;font:900 120px/1 var(--mo-font,"Baloo 2",system-ui,sans-serif);color:#fff;text-shadow:0 6px 0 rgba(5,9,30,.7),0 0 30px rgba(242,193,78,.6)}
#moCount span{animation:moPop .9s ease-out both}
@keyframes moPop{0%{transform:scale(1.6);opacity:0}25%{transform:scale(1);opacity:1}100%{transform:scale(.9);opacity:.85}}
@media (prefers-reduced-motion:reduce){.mo-pl.nudge .mo-redo:not(:disabled),#moCount span{animation:none}}
.mo-sm{min-height:40px;padding:6px 12px;font-size:14px}
.mo-in{flex:1;min-width:0;min-height:44px;border-radius:12px;border:2px solid rgba(242,193,78,.7);background:rgba(6,10,32,.7);color:#fff;font:700 15px/1 var(--mo-font);padding:8px 12px}
.mo-in::placeholder{color:#8f9bd6}
.mo-fc{font:900 15px/1.2 var(--mo-font);letter-spacing:.4px;color:var(--mo-gold-2);word-break:break-all;user-select:all}
.mo-season{margin:0 0 6px!important;font:800 12px/1.2 var(--mo-font);color:var(--mo-gold-2)!important}
.mo-fl li{min-height:44px}

/* duo-lobby (pt365u) */
.mo-duohero h3{font-size:24px}
.mo-roomcode{margin:6px auto 4px;text-align:center;font:900 54px/1 var(--mo-font);letter-spacing:.12em;color:var(--mo-gold-2);text-shadow:0 4px 0 rgba(5,9,30,.7),0 0 24px rgba(242,193,78,.45);user-select:all;padding-left:.12em}
.mo-roomcard .mo-qr canvas,.mo-roomcard .mo-qr img{width:min(46vw,170px)}
.mo-codein{width:100%;box-sizing:border-box;text-align:center;font:900 40px/1 var(--mo-font)!important;letter-spacing:.3em;text-transform:uppercase;min-height:64px!important;margin:6px 0 8px;padding-left:.3em!important}
.mo-chiprow{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px}
.mo-pill.ok{border-color:rgba(79,210,122,.8);color:#c9ffd9}
.mo-pl.wait{border-style:dashed;opacity:.9}
.mo-pl .mo-av.mo-q{font:900 34px/1 var(--mo-font);color:var(--mo-muted)}
.mo-status.mo-err{color:#ffb3a3}
.mo-dots::after{content:"";display:inline-block;width:1.2em;text-align:left;animation:moDots 1.2s steps(4,end) infinite}
@keyframes moDots{0%{content:""}25%{content:"."}50%{content:".."}75%{content:"..."}}
.mo-btn.mo-sm{min-height:36px;font-size:14px;padding:6px 12px}
`;
})();
