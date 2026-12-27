/* ============================================================
   DIPWING — src/boet-styles.js · isolerad CSS för Boet (ägg, kläckning, fåglar, avel, odds) och kläckscenen (?eggs=1).
   Tokens --egg-* mappar på premiumlagrets --dwp-* (review/stor-ui-premium) med samma värden som reserv.
   Kläckscenen följer kistscenens stil (review/stor-chests f64767b, r3d-chest-stage.js): navy premiumbakgrund tonad av
   rariteten, långsamt roterande ljusstrålar, svävande partiklar, vinjett, studs-in, pulserande "tryck"-knapp. Bara CSS/SVG,
   ingen WebGL och inget beroende av R3D_CHESTS (finns inte på den här basen). Injiceras ENDAST med flaggan.
   ============================================================ */
(function () {
"use strict";
window.EGG_STYLES = `
:root{--egg-navy:var(--dwp-navy-2,#161d4a);--egg-ink:var(--dwp-ink,#070a22);--egg-gold:var(--dwp-gold,#f4c24e);--egg-gold-hi:var(--dwp-gold-hi,#fff0b0);
--egg-gold-lo:var(--dwp-gold-lo,#a8701a);--egg-orange:var(--dwp-orange,#ff9a2a);--egg-text:var(--dwp-text,#f7f4ff);--egg-text-2:var(--dwp-text-2,#cdd1f3);
--egg-card:var(--dwp-card,linear-gradient(170deg,#2c387c,#1a2256));--egg-r:var(--dwp-r-lg,20px);--egg-r-s:var(--dwp-r-sm,11px);
--egg-font:var(--dwp-display,"Baloo 2","Nunito",system-ui,sans-serif);--egg-shadow:var(--dwp-shadow,0 8px 22px rgba(4,6,24,.55))}
#eggOv{position:fixed;inset:0;z-index:41;display:flex;flex-direction:column;color:var(--egg-text);font-family:"Nunito",system-ui,sans-serif;text-align:left;
background:radial-gradient(120% 70% at 50% 0%,rgba(60,80,170,.55),rgba(12,19,50,0) 60%),linear-gradient(180deg,rgba(14,22,60,.97),rgba(8,12,34,.99));
padding:calc(10px + env(safe-area-inset-top,0px)) 12px calc(12px + env(safe-area-inset-bottom,0px));overflow:hidden;-webkit-tap-highlight-color:transparent}
#eggOv[hidden],#eggRv[hidden],#eggToast[hidden]{display:none}
#eggOv *,#eggRv *{box-sizing:border-box}
.egg-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.egg-back{flex:0 0 44px;width:44px;height:44px;border-radius:50%;border:3px solid var(--egg-gold);background:linear-gradient(180deg,#2a3a86,#16204a);color:#fff;font:900 22px/1 var(--egg-font);cursor:pointer}
.egg-h1{flex:1;margin:0;font:900 28px/1 var(--egg-font);text-shadow:0 3px 0 rgba(5,9,30,.7);display:flex;align-items:center;gap:8px;min-width:0}
.egg-wallet{flex:0 0 auto;padding:6px 12px;border-radius:999px;background:rgba(8,12,40,.72);border:2px solid rgba(244,194,78,.7);font:900 14px/1 var(--egg-font);white-space:nowrap}
.egg-tabs{display:flex;gap:6px;margin:0 0 8px}
.egg-tab{flex:1 1 0;min-width:0;min-height:44px;border-radius:14px;border:2px solid rgba(244,194,78,.55);background:var(--egg-card);color:var(--egg-text-2);font:800 14px/1.1 var(--egg-font);cursor:pointer;padding:4px 2px}
.egg-tab.on{color:#2b1a00;background:linear-gradient(180deg,var(--egg-gold-hi),var(--egg-gold) 55%,var(--egg-gold-lo));border-color:var(--egg-gold-hi)}
.egg-scroll{flex:1;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding-bottom:12px}
.egg-panel{background:linear-gradient(170deg,rgba(40,50,112,.92),rgba(18,24,66,.94));border:2px solid rgba(244,194,78,.75);border-radius:var(--egg-r);padding:12px;margin:0 0 10px;box-shadow:var(--egg-shadow)}
.egg-sec{font:900 17px/1.2 var(--egg-font);margin:0 0 8px;display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.egg-sec small{font:700 12px/1.2 "Nunito",sans-serif;color:var(--egg-text-2)}
.egg-note{color:var(--egg-text-2);font-size:12.5px;line-height:1.35;margin:6px 0 0}
.egg-btn{min-height:44px;padding:0 14px;border-radius:14px;border:2px solid var(--egg-gold-hi);background:linear-gradient(180deg,#ffcf5a,var(--egg-orange) 55%,#e0620e);color:#2b1300;font:900 15px/1 var(--egg-font);cursor:pointer;white-space:nowrap}
.egg-btn.ghost{background:var(--egg-card);color:var(--egg-text);border-color:rgba(244,194,78,.7)}
.egg-btn.small{padding:0 10px;font-size:13px}
.egg-btn.warn{background:linear-gradient(180deg,#ff8a6a,#e0442a);color:#fff;border-color:#ffd2c4}
.egg-btn[disabled]{opacity:.5;cursor:default}
.egg-slots{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.egg-slot{position:relative;min-height:150px;border-radius:16px;padding:8px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;text-align:center;
background:radial-gradient(90% 70% at 50% 35%,rgba(255,236,170,.16),rgba(8,12,40,.55) 70%),linear-gradient(180deg,#5a3a1e,#3a2410);border:2px solid rgba(244,194,78,.55);box-shadow:inset 0 -10px 18px rgba(0,0,0,.35)}
.egg-slot.locked{background:rgba(8,12,40,.55);border-style:dashed;opacity:.85}
.egg-top .egg-h1.egg-h1{white-space:nowrap;min-width:0}
html[lang="en"] .egg-top .egg-h1.egg-h1{font-size:16.5px!important;gap:4px}
html[lang="en"] .egg-top .egg-h1.egg-h1>:first-child{width:20px!important;height:auto!important;flex:none}
#eggOv .egg-nav{margin:6px 0 0}#eggOv .egg-scroll{min-height:0}
.egg-slot.empty{background:radial-gradient(75% 60% at 50% 44%,rgba(255,222,140,.42),rgba(255,222,140,0) 75%),linear-gradient(180deg,#4a5cc4,#27317c)}
.egg-slot.locked:has(.egg-nest3d){background:radial-gradient(75% 60% at 50% 66%,rgba(150,170,255,.28),rgba(150,170,255,0) 75%),linear-gradient(180deg,#323f8c,#1d2660);opacity:1;isolation:isolate}
.egg-nest3d{display:flex;align-items:center;justify-content:center;width:104px;height:78px;overflow:hidden;margin:auto 0}
.egg-nest3d .s3d-img{width:104px;height:104px;flex:none}
.egg-slot.locked .egg-nest3d{filter:saturate(.45) brightness(.8)}
.egg-slot.ready{border-color:var(--egg-gold-hi);box-shadow:0 0 18px rgba(255,210,63,.5),inset 0 -10px 18px rgba(0,0,0,.35)}
.egg-slot b{font:900 14px/1.1 var(--egg-font)}
.egg-slot small{font-size:11.5px;color:var(--egg-text-2);line-height:1.25}
.egg-nest{width:86px;height:26px;margin-top:-14px;border-radius:50%;background:radial-gradient(60% 60% at 50% 40%,#8a5a2a,#4a2c12);box-shadow:inset 0 3px 0 rgba(255,220,150,.35)}
.egg-bar{width:100%;height:9px;border-radius:9px;background:rgba(8,12,40,.7);overflow:hidden;border:1px solid rgba(244,194,78,.4)}
.egg-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--egg-gold),#ffe08a)}
.egg-acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;width:100%}
.egg-acts .egg-btn{flex:1 1 auto}
.egg-list{display:grid;grid-template-columns:1fr;gap:8px}
.egg-item{display:flex;align-items:center;gap:10px;padding:8px;border-radius:16px;background:rgba(8,12,40,.45);border:1px solid rgba(244,194,78,.35)}
.egg-item .egg-grow{flex:1;min-width:0}
.egg-item b{display:block;font:900 15px/1.15 var(--egg-font);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.egg-item small{display:block;color:var(--egg-text-2);font-size:12px;margin-top:2px}
.egg-tag{display:inline-block;padding:2px 8px;border-radius:999px;font:900 11px/1.4 var(--egg-font);color:#1a1440;background:var(--rc,#e4d6b4);margin-right:4px}
.egg-odds{display:flex;height:8px;border-radius:6px;overflow:hidden;margin-top:5px;background:rgba(8,12,40,.7)}
.egg-odds i{display:block;height:100%}
.egg-svg{flex:0 0 auto;filter:drop-shadow(0 3px 0 rgba(5,9,30,.6))}
.egg-svg.glow{filter:drop-shadow(0 3px 0 rgba(5,9,30,.6)) drop-shadow(0 0 8px var(--gc,#ffd23f))}
.egg-birdart{flex:0 0 auto;border-radius:14px;background:radial-gradient(circle at 50% 45%,rgba(255,255,255,.18),rgba(8,12,40,.4) 70%);border:2px solid var(--rc,#e4d6b4)}
.egg-tbl{width:100%;border-collapse:collapse;font-size:12px}
.egg-tbl th,.egg-tbl td{padding:4px 3px;border-bottom:1px solid rgba(244,194,78,.18);text-align:right}
.egg-tbl th:first-child,.egg-tbl td:first-child{text-align:left}
.egg-tbl th{color:var(--egg-text-2);font-weight:800}
.egg-chip{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:rgba(8,12,40,.6);border:1px solid rgba(244,194,78,.4);font-size:12px;font-weight:800}
#eggToast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483001;max-width:92vw;padding:10px 16px;border-radius:16px;background:rgba(8,12,40,.94);border:2px solid var(--egg-gold);color:#fff;font:800 14px/1.25 "Nunito",sans-serif;box-shadow:var(--egg-shadow)}
/* Hem tile: Boet beside Daglig belöning (one row, the menu does not grow) */
body.egg-on #menuOv #menuCard.dw2 .dw2-wides{flex-direction:row}
body.egg-on #menuOv #menuCard.dw2 .dw2-wides>.dw2-wide{flex:1 1 0;min-width:0;gap:6px;padding-left:8px;padding-right:10px}
body.egg-on #menuOv #menuCard.dw2 .dw2-wides>.dw2-wide .dw2-wtitle,body.egg-on #menuOv #menuCard.dw2 .dw2-wides>.dw2-wide .dw2-wsub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
body.egg-on #menuOv #menuCard.dw2 .dw2-wides>#dailyBtn{flex:1.45 1 0}
.egg-wide .egg-svg{flex:0 0 auto}
/* ---- hatch reveal (chest-stage style) ---- */
#eggRv{position:fixed;inset:0;z-index:2147483000;overflow:hidden;color:#fff;font-family:"Nunito","Baloo 2",system-ui,sans-serif;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;--tA:rgba(79,156,255,.45);--tR:rgba(255,255,255,.09);--tM:rgba(255,240,190,.8)}
.egrv-bg{position:absolute;inset:0;background:radial-gradient(120% 75% at 50% 52%,var(--tA) 0%,rgba(23,32,92,0) 46%),radial-gradient(140% 100% at 50% 40%,#1B2A6B 0%,#111A4A 42%,#070B26 100%)}
.egrv-rays{position:absolute;left:50%;top:46%;width:220vmax;height:220vmax;margin:-110vmax 0 0 -110vmax;background:repeating-conic-gradient(from 0deg,var(--tR) 0deg 7deg,transparent 7deg 18deg);-webkit-mask:radial-gradient(circle,#000 0%,rgba(0,0,0,.55) 18%,transparent 42%);mask:radial-gradient(circle,#000 0%,rgba(0,0,0,.55) 18%,transparent 42%);animation:egrvSpin 70s linear infinite}
.egrv-mote{position:absolute;bottom:-12px;width:var(--s);height:var(--s);border-radius:50%;background:radial-gradient(circle,var(--tM) 0%,transparent 70%);opacity:0;animation:egrvMote var(--d) linear var(--dl) infinite}
.egrv-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(115% 85% at 50% 50%,transparent 52%,rgba(2,4,18,.72) 100%)}
.egrv-top{position:absolute;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top,0px) + 10px) 12px 0;display:flex;align-items:center;gap:8px;z-index:3}
.egrv-title{min-width:0;padding:7px 14px;border-radius:999px;background:linear-gradient(#1E2B6E,#131C4F);border:2px solid #E9B949;box-shadow:0 2px 0 #0A0F33,0 0 18px rgba(233,185,73,.25);font-weight:900;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#FFE7A6}
.egrv-sp{flex:1 1 0}
.egrv-skip{font:inherit;cursor:pointer;border-radius:16px;min-height:44px;padding:0 16px;font-weight:900;font-size:15px;color:#FFE7A6;background:rgba(10,15,48,.78);border:2px solid rgba(233,185,73,.75);box-shadow:0 2px 0 #050820}
.egrv-skip[hidden]{display:none}
.egrv-egg{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);z-index:2;cursor:pointer}
.egrv-egg.drop{animation:egrvDrop .9s cubic-bezier(.3,1.5,.5,1) both}
.egrv-egg.wob svg{animation:egrvWob .35s ease-in-out}
.egrv-egg.gone{opacity:0;transform:translate(-50%,-50%) scale(1.6);transition:opacity .35s,transform .35s}
.egrv-prompt{position:absolute;left:0;right:0;top:calc(44% + 108px);text-align:center;z-index:2;pointer-events:none;transition:opacity .3s}
.egrv-prompt b{display:inline-block;padding:10px 20px;border-radius:999px;background:linear-gradient(#FFDB72,#E8A82A);color:#1A1440;font-weight:900;font-size:18px;box-shadow:0 3px 0 #8A5A10,0 0 24px rgba(255,201,63,.45);animation:egrvPulse 1.2s ease-in-out infinite}
.egrv-pips{display:flex;justify-content:center;gap:8px;margin-top:12px}
.egrv-pip{width:14px;height:14px;border-radius:50%;border:2px solid #E9B949;background:rgba(8,12,40,.6)}
.egrv-pip.on{background:#FFD23F;box-shadow:0 0 10px #FFD23F}
.egrv-flash{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle at 50% 44%,#fff 0%,var(--fc,#ffd23f) 35%,transparent 75%);z-index:2}
.egrv-flash.go{animation:egrvFlash .6s ease-out}
.egrv-card{position:absolute;left:50%;top:50%;width:min(330px,88vw);transform:translate(-50%,-50%) scale(.8);opacity:0;transition:opacity .35s,transform .45s cubic-bezier(.3,1.4,.5,1);z-index:3;
border-radius:24px;padding:14px 14px 12px;text-align:center;background:linear-gradient(170deg,rgba(40,50,112,.97),rgba(16,22,62,.98));border:3px solid var(--rc,#FFD23F);box-shadow:0 0 0 2px rgba(5,9,30,.8),0 0 34px var(--rcA,rgba(255,210,63,.45)),0 18px 30px rgba(2,4,18,.6)}
.egrv-card.on{opacity:1;transform:translate(-50%,-50%) scale(1)}
.egrv-ban{display:inline-block;margin:-26px 0 6px;padding:4px 16px;border-radius:999px;background:var(--rc,#FFD23F);color:#1A1440;font:900 14px/1.3 var(--egg-font);box-shadow:0 3px 0 rgba(5,9,30,.6)}
.egrv-name{font:900 22px/1.15 var(--egg-font);margin:4px 0 6px}
.egrv-dna{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;text-align:left;font-size:13px;margin:8px 0 10px;padding:8px 10px;border-radius:14px;background:rgba(8,12,40,.55)}
.egrv-dna span{color:var(--egg-text-2)}
.egrv-honest{font-size:11.5px;color:var(--egg-text-2);margin:0 0 10px}
@keyframes egrvSpin{to{transform:rotate(360deg)}}
@keyframes egrvMote{0%{transform:translateY(0);opacity:0}15%{opacity:.9}100%{transform:translateY(-105vh);opacity:0}}
@keyframes egrvDrop{0%{transform:translate(-50%,-160%) scale(.9)}100%{transform:translate(-50%,-50%) scale(1)}}
@keyframes egrvWob{0%,100%{transform:rotate(0)}25%{transform:rotate(-9deg)}75%{transform:rotate(9deg)}}
@keyframes egrvPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes egrvFlash{0%{opacity:0}25%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.egrv-rays,.egrv-mote,.egrv-prompt b{animation:none!important}.egrv-egg.drop,.egrv-egg.wob svg{animation:none!important}.egrv-flash.go{animation:none}.egrv-card{transition:opacity .3s}}
body.reduced-motion .egrv-rays,body.reduced-motion .egrv-mote,body.reduced-motion .egrv-prompt b,body.reduced-motion .egrv-egg.drop,body.reduced-motion .egrv-egg.wob svg{animation:none!important}

.egg-name{margin-top:8px;display:flex;flex-direction:column;gap:4px}
.egg-name-in{width:100%;min-height:44px;border-radius:12px;border:2px solid rgba(244,194,78,.7);background:rgba(8,12,40,.72);color:var(--egg-text);font:800 16px/1.2 "Nunito",sans-serif;padding:8px 10px}
.egg-decor-placed{display:flex;gap:8px;align-items:center;margin:0 0 8px;flex-wrap:wrap}
.egg-decor-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
.egg-decor{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:8px;border-radius:14px;border:2px solid rgba(244,194,78,.45);background:rgba(8,12,40,.4);min-width:0}
.egg-decor.on{border-color:var(--egg-gold-hi)}
.egg-decor.locked{opacity:.7}
.egg-decor b{font:800 13px/1.2 var(--egg-font)}
.egg-decor small{color:var(--egg-text-2);font-size:12px}
@media (max-width:340px){.egg-decor-grid{grid-template-columns:1fr}}
@media (max-width:340px){.egg-h1{font-size:22px}.egg-tab{font-size:12.5px}.egg-slot{min-height:138px}}
/* Boets första vy: sekundär ingång + kläckta fåglar */
.egg-more-entry{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;min-height:52px;margin:0 0 8px;padding:7px 14px;border-radius:18px;border:2px solid rgba(244,194,78,.55);background:var(--egg-card);color:var(--egg-text);text-align:left;cursor:pointer;font-family:var(--egg-font)}
.egg-more-entry .egg-more-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.egg-more-entry b{font:900 16px/1.2 var(--egg-font)}
.egg-more-entry small{font:700 12.5px/1.3 var(--egg-font);color:var(--egg-text-2)}
.egg-more-entry .egg-more-chev{font:900 26px/1 var(--egg-font);color:var(--egg-gold-hi)}
.egg-more-list{display:flex;flex-direction:column;gap:2px;margin-top:4px}
.egg-hatched-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:8px}
.egg-hatched-b{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;padding:6px 4px;border-radius:14px;background:rgba(8,12,40,.4)}
.egg-hatched-b b{font:800 13px/1.2 var(--egg-font);max-width:100%;text-align:center;overflow-wrap:anywhere}
.egg-hatched-b .egg-btn{min-height:40px;padding:4px 10px}
.egg-hatched-all{display:block;margin:8px 0 0 auto}
`;
})();
