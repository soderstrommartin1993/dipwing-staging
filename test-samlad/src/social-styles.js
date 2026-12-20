/* ============================================================
   DIPWING — src/social-styles.js · isolerad CSS för Klubb/Vänner/Pins/Snabbchatt (?social=1).
   Tokens --soc-* mappar på premiumlagrets --dwp-* (review/stor-ui-premium) med samma värden som reserv,
   så att skärmarna automatiskt följer premiumdesignen när grenarna slås ihop. Injiceras ENDAST med flaggan.
   ============================================================ */
(function () {
"use strict";
window.SOC_STYLES = `
:root{--soc-navy:var(--dwp-navy-2,#161d4a);--soc-navy-1:var(--dwp-navy-1,#26306e);--soc-ink:var(--dwp-ink,#070a22);--soc-gold:var(--dwp-gold,#f4c24e);
--soc-gold-hi:var(--dwp-gold-hi,#fff0b0);--soc-gold-lo:var(--dwp-gold-lo,#a8701a);--soc-orange:var(--dwp-orange,#ff9a2a);--soc-text:var(--dwp-text,#f7f4ff);
--soc-text-2:var(--dwp-text-2,#cdd1f3);--soc-card:var(--dwp-card,linear-gradient(170deg,#2c387c,#1a2256));--soc-green:#4fd27a;--soc-coral:#ff6b4a;
--soc-r:var(--dwp-r-lg,20px);--soc-r-s:var(--dwp-r-sm,11px);--soc-font:var(--dwp-display,"Baloo 2","Nunito",system-ui,sans-serif);--soc-shadow:var(--dwp-shadow,0 8px 22px rgba(4,6,24,.55))}
#socOv{position:fixed;inset:0;z-index:41;display:flex;flex-direction:column;color:var(--soc-text);font-family:"Nunito",system-ui,sans-serif;text-align:left;
background:radial-gradient(120% 70% at 50% 0%,rgba(60,80,170,.55),rgba(12,19,50,0) 60%),linear-gradient(180deg,rgba(14,22,60,.97),rgba(8,12,34,.99));
padding:calc(10px + env(safe-area-inset-top,0px)) 12px calc(12px + env(safe-area-inset-bottom,0px));overflow:hidden;-webkit-tap-highlight-color:transparent}
#socOv[hidden],#socWheel[hidden],#socToast[hidden]{display:none}
#socOv *,#socWheel *{box-sizing:border-box}
.soc-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.soc-back{flex:0 0 44px;width:44px;height:44px;border-radius:50%;border:3px solid var(--soc-gold);background:linear-gradient(180deg,#2a3a86,#16204a);color:#fff;font:900 22px/1 var(--soc-font);cursor:pointer}
.soc-h1{flex:1;margin:0;font:900 28px/1 var(--soc-font);text-shadow:0 3px 0 rgba(5,9,30,.7);display:flex;align-items:center;gap:8px;min-width:0}
.soc-h1 .soc-pin{flex:0 0 auto}
.soc-tabs{display:flex;gap:6px;margin:0 0 8px}
.soc-tab{flex:1 1 0;min-width:0;min-height:44px;border-radius:14px;border:2px solid rgba(244,194,78,.55);background:var(--soc-card);color:var(--soc-text-2);font:800 14px/1.1 var(--soc-font);cursor:pointer;padding:4px 2px}
.soc-tab.on{color:#2b1a00;background:linear-gradient(180deg,var(--soc-gold-hi),var(--soc-gold) 55%,var(--soc-gold-lo));border-color:var(--soc-gold-hi)}
.soc-scroll{flex:1;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding-bottom:12px}
.soc-panel{background:linear-gradient(170deg,rgba(40,50,112,.92),rgba(18,24,66,.94));border:2px solid rgba(244,194,78,.75);border-radius:var(--soc-r);padding:12px;margin:0 0 10px;box-shadow:var(--soc-shadow)}
.soc-sec{font:900 17px/1.2 var(--soc-font);margin:0 0 8px;display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.soc-sec small{font:700 12px/1.2 "Nunito",sans-serif;color:var(--soc-text-2)}
.soc-note{color:var(--soc-text-2);font-size:12.5px;line-height:1.35;margin:6px 0 0}
.soc-err{color:#ffb3a3;font-weight:800;font-size:13px;margin:6px 0 0}
.soc-btn{min-height:44px;padding:0 14px;border-radius:14px;border:2px solid var(--soc-gold-hi);background:linear-gradient(180deg,#ffcf5a,var(--soc-orange) 55%,#e0620e);color:#2b1300;font:900 15px/1 var(--soc-font);cursor:pointer;white-space:nowrap}
.soc-btn.ghost{background:var(--soc-card);color:var(--soc-text);border-color:rgba(244,194,78,.7)}
.soc-btn.small{min-height:44px;padding:0 10px;font-size:13px}
.soc-btn[disabled]{opacity:.55;cursor:default}
.soc-row{display:flex;align-items:center;gap:10px}
.soc-row .soc-grow{flex:1;min-width:0}
.soc-club{display:flex;align-items:center;gap:10px;padding:8px;border-radius:16px;background:rgba(8,12,40,.45);border:1px solid rgba(244,194,78,.35);margin:0 0 8px}
.soc-club b{display:block;font:900 16px/1.15 var(--soc-font);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.soc-club small{display:block;color:var(--soc-text-2);font-size:12px;margin-top:2px}
.soc-badge{flex:0 0 auto;border-radius:50%;padding:3px;background:var(--c,#3a6fe0);display:inline-flex}
.soc-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.soc-chip{font-size:11px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(244,194,78,.16);color:var(--soc-gold-hi);border:1px solid rgba(244,194,78,.4)}
.soc-input{width:100%;min-height:44px;border-radius:12px;border:2px solid rgba(244,194,78,.6);background:#0c1133;color:#fff;font:800 16px/1 "Nunito",sans-serif;padding:0 12px}
.soc-pick{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.soc-pick button{min-width:44px;min-height:44px;border-radius:12px;border:2px solid transparent;background:rgba(8,12,40,.5);color:var(--soc-text);font:800 13px/1.1 "Nunito",sans-serif;padding:2px 8px;cursor:pointer}
.soc-pick button.on{border-color:var(--soc-gold);background:rgba(244,194,78,.2)}
.soc-swatch{width:44px;height:44px;border-radius:50%!important;background:var(--c)!important}
.soc-goalbar{position:relative;height:18px;border-radius:999px;background:#0b1030;border:2px solid rgba(244,194,78,.6);margin:10px 0 22px}
.soc-goalbar>i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;background:linear-gradient(90deg,#4fd27a,#f4c24e)}
.soc-goalbar>u{position:absolute;top:-6px;width:4px;height:26px;margin-left:-2px;background:var(--soc-gold-hi);border-radius:2px;text-decoration:none}
.soc-goalbar>u.ok{background:var(--soc-green)}
.soc-goalbar>u span{position:absolute;top:28px;left:50%;transform:translateX(-50%);font:800 10px/1 "Nunito",sans-serif;color:var(--soc-text-2);white-space:nowrap}
.soc-rw{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.soc-rw>div{border-radius:14px;background:rgba(8,12,40,.5);border:1px solid rgba(244,194,78,.35);text-align:center;padding:6px 2px;font-size:11px;font-weight:800;color:var(--soc-text-2);min-width:0}
.soc-rw>div.ok{border-color:var(--soc-green);color:#fff}
.soc-rw .soc-star{font-size:26px;line-height:34px;color:var(--soc-gold)}
.soc-rw .soc-frame{display:inline-block;width:34px;height:34px;border-radius:9px;border:4px solid var(--soc-gold);box-shadow:inset 0 0 0 3px #3a6fe0}
.soc-mem{display:flex;align-items:center;gap:8px;min-height:46px;border-bottom:1px solid rgba(244,194,78,.18)}
.soc-mem:last-child{border-bottom:0}
.soc-mem b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}
.soc-role{font-size:10.5px;font-weight:900;padding:2px 6px;border-radius:999px;background:#3a6fe0}
.soc-role.leader{background:var(--soc-gold);color:#2b1a00}
.soc-cnt{font-size:12px;font-weight:800;color:var(--soc-text-2);white-space:nowrap}
.soc-more{width:44px;height:44px;border-radius:12px;border:0;background:transparent;color:var(--soc-text-2);font:900 20px/1 sans-serif;cursor:pointer}
.soc-acts{display:flex;gap:6px;flex-wrap:wrap;padding:0 0 8px}
.soc-feed{display:flex;flex-direction:column;gap:6px;max-height:210px;overflow:hidden}
.soc-msg{display:flex;align-items:center;gap:8px;font-size:13.5px}
.soc-msg em{font-style:normal;color:var(--soc-text-2);font-size:12px;white-space:nowrap;max-width:40%;overflow:hidden;text-overflow:ellipsis}
.soc-bub{background:#fff;color:#14183a;font-weight:800;border-radius:14px 14px 14px 4px;padding:5px 10px}
.soc-code{font:900 26px/1.1 var(--soc-font);letter-spacing:2px;color:var(--soc-gold-hi);text-align:center;margin:4px 0 8px}
.soc-pins{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.soc-pinc{display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px;border-radius:14px;background:rgba(8,12,40,.45);border:2px solid transparent;color:var(--soc-text);font:800 11px/1.15 "Nunito",sans-serif;text-align:center;cursor:pointer;min-height:44px}
.soc-pinc.lock{opacity:.5;filter:grayscale(.8)}
.soc-pinc.on{border-color:var(--soc-gold)}
.soc-pinc small{color:var(--soc-text-2);font-size:11px}
.soc-show{display:flex;gap:10px;justify-content:center;margin:4px 0 6px}
.soc-show>span{width:60px;height:60px;border-radius:50%;border:2px dashed rgba(244,194,78,.6);display:flex;align-items:center;justify-content:center}
.soc-seg{display:flex;gap:4px;background:#0b1030;border-radius:14px;padding:3px;margin:6px 0}
.soc-seg button{flex:1;min-height:44px;border:0;border-radius:11px;background:transparent;color:var(--soc-text-2);font:800 13px/1.1 "Nunito",sans-serif;cursor:pointer}
.soc-seg button.on{background:linear-gradient(180deg,var(--soc-gold-hi),var(--soc-gold));color:#2b1a00}
.soc-toggle{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:48px;font-weight:800;font-size:14px}
.soc-toggle button{flex:0 0 64px;height:36px;border-radius:999px;border:2px solid var(--soc-gold);background:#0b1030;position:relative;cursor:pointer}
.soc-toggle button::after{content:"";position:absolute;top:3px;left:3px;width:26px;height:26px;border-radius:50%;background:#8790c6;transition:left .18s}
.soc-toggle button.on{background:var(--soc-green)}
.soc-toggle button.on::after{left:31px;background:#fff}
#socWheel{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(5,8,26,.72)}
.soc-wheel{position:relative;width:min(300px,92vw);height:min(300px,92vw);border-radius:50%;background:radial-gradient(circle,rgba(40,50,112,.96) 30%,rgba(16,22,60,.97));border:3px solid var(--soc-gold);box-shadow:var(--soc-shadow);animation:socPop .22s ease-out}
.soc-wslot{position:absolute;width:76px;height:56px;margin:-28px 0 0 -38px;border-radius:16px;border:2px solid rgba(244,194,78,.7);background:var(--soc-card);color:#fff;font:800 12px/1.1 "Nunito",sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;padding:2px 4px;cursor:pointer}
.soc-wslot.sel{border-color:var(--soc-green);box-shadow:0 0 0 3px rgba(79,210,122,.5)}
.soc-wcenter{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;border:3px solid var(--soc-gold);background:#0c1133;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}
.soc-wlabel{position:absolute;left:0;right:0;bottom:-34px;text-align:center;font:900 15px/1 var(--soc-font);color:var(--soc-gold-hi)}
@keyframes socPop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
#socToast{position:fixed;left:50%;bottom:calc(18px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:70;background:linear-gradient(180deg,#2c387c,#161d4a);border:2px solid var(--soc-gold);color:#fff;border-radius:16px;padding:8px 14px;font:800 14px/1.2 "Nunito",sans-serif;box-shadow:var(--soc-shadow);display:flex;align-items:center;gap:8px;max-width:92vw;pointer-events:none}
.soc-pinbar{display:flex;align-items:center;gap:6px;justify-content:center;margin:8px 0 0}
.soc-pinbar button{width:48px;height:48px;border-radius:50%;border:2px solid rgba(244,194,78,.7);background:#0c1133;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#fff;font-size:20px}
.soc-pinrow{display:flex;gap:8px;align-items:center;justify-content:center;margin:6px 0}
@media (max-height:700px){body.soc-on #menuOv #menuCard.dw2 .dw2-wides{flex-direction:row}
body.soc-on #menuOv #menuCard.dw2 .dw2-wides>.dw2-wide{flex:1 1 0;min-width:0;gap:6px;padding-left:8px;padding-right:8px}
body.soc-on #menuOv .dw2-wide .dw2-wtxt{min-width:0}
body.soc-on #menuOv .dw2-wide .dw2-wtitle{display:block;white-space:normal;line-height:1.05;font-size:13.5px}
body.soc-on #menuOv .dw2-wide .dw2-wtxt small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px}
body.soc-on #menuOv #menuCard.dw2 .dw2-wides>.dw2-wide{padding-right:16px}
body.soc-on #menuOv .dw2-wide .dw2-wicon{transform:scale(.8);margin:0 -4px}
body.soc-on #menuOv .soc-wide .soc-pin{width:30px;height:30px}}
.soc-wide .soc-pin{flex:0 0 auto}
body.reduced-motion .soc-wheel,body.reduced-motion .soc-toggle button::after{animation:none;transition:none}
@media (prefers-reduced-motion:reduce){.soc-wheel,.soc-toggle button::after{animation:none;transition:none}}
@media (max-width:340px){.soc-h1{font-size:23px}.soc-tab{font-size:12.5px}.soc-wslot{width:66px;font-size:11px;margin-left:-33px}.soc-pins{grid-template-columns:repeat(4,1fr);gap:5px}}
`;
})();
