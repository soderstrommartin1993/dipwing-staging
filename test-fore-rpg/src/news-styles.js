/* News inbox styles. Injected only when ?news=1 (see inject). Isolated selectors. */
(function () {
"use strict";
const CSS = `
#newsBtn{position:relative;}
#newsBtn .news-ico{width:22px;height:22px;display:block;}
#newsBtn .news-ico path{fill:none;stroke:#ffe9b0;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round;}
#newsBadge{position:absolute;top:-3px;right:-3px;min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:linear-gradient(180deg,#ff7a3a,#d43a12);color:#fff8ee;font:800 10px/16px "Nunito",system-ui,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.4);pointer-events:none;}
#newsOv{position:fixed;inset:0;z-index:90;display:flex;align-items:flex-end;justify-content:center;background:rgba(6,8,24,.62);padding:0;pointer-events:auto;}
#newsOv[hidden]{display:none !important;}
#newsOv .news-card{width:min(430px,100%);height:min(92vh,760px);max-height:calc(100% - env(safe-area-inset-top,0px));margin:0;background:linear-gradient(180deg,#1a2154 0%,#121738 55%,#0d1028 100%);border:1.5px solid #e9b84a;border-bottom:none;border-radius:22px 22px 0 0;box-shadow:0 -12px 40px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,236,170,.35);color:#fff4df;display:flex;flex-direction:column;overflow:hidden;animation:newsUp .28s ease-out;}
#newsOv .news-top{display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top,0px)) 12px 8px;flex:none;}
#newsOv .news-back{flex:none;width:40px;height:40px;border-radius:50%;border:1.5px solid #e9b84a;background:linear-gradient(165deg,rgba(38,46,104,.92),rgba(15,19,52,.94));color:#fff4df;font-size:22px;line-height:1;cursor:pointer;}
#newsOv .news-h1{flex:1;margin:0;font:800 22px/1.1 "Baloo 2","Fredoka","Nunito",system-ui,sans-serif;letter-spacing:.3px;color:#fff4df;}
#newsOv .news-all{border:0;background:none;color:#e9b84a;font:800 12px/1 "Nunito",system-ui,sans-serif;cursor:pointer;padding:8px 6px;}
#newsOv .news-tabs{display:flex;gap:6px;padding:0 12px 10px;flex:none;overflow-x:auto;scrollbar-width:none;}
#newsOv .news-tabs::-webkit-scrollbar{display:none;}
#newsOv .news-tab{flex:none;border:1.5px solid rgba(233,184,74,.4);background:rgba(15,19,52,.6);color:#d9cfb8;border-radius:999px;padding:7px 12px;font:800 12px/1 "Nunito",system-ui,sans-serif;cursor:pointer;}
#newsOv .news-tab.on{background:linear-gradient(180deg,#ffd061,#ff9a2e);color:#2b1300;border-color:#ffe3a0;}
#newsOv .news-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 12px calc(16px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch;}
#newsOv .news-item{position:relative;margin:0 0 10px;padding:12px 12px 12px 14px;border-radius:16px;background:linear-gradient(165deg,rgba(38,46,104,.7),rgba(15,19,52,.88));border:1px solid rgba(233,184,74,.28);box-shadow:inset 0 1px 0 rgba(255,236,170,.16);}
#newsOv .news-item.unread{border-color:rgba(233,184,74,.7);box-shadow:0 0 0 1px rgba(233,184,74,.25),inset 0 1px 0 rgba(255,236,170,.25);}
#newsOv .news-item.unread::before{content:"";position:absolute;left:5px;top:16px;width:6px;height:6px;border-radius:50%;background:#e9b84a;}
#newsOv .news-k{display:inline-block;margin:0 0 6px;padding:3px 8px;border-radius:999px;font:800 10px/1 "Nunito",system-ui,sans-serif;letter-spacing:.4px;text-transform:uppercase;}
#newsOv .news-k.patch{background:rgba(120,170,255,.2);color:#c9dcff;}
#newsOv .news-k.event{background:rgba(255,176,80,.2);color:#ffd9a0;}
#newsOv .news-k.gift{background:rgba(80,200,140,.2);color:#bff3d2;}
#newsOv .news-item h3{margin:0 0 6px;font:800 16px/1.2 "Baloo 2","Nunito",system-ui,sans-serif;}
#newsOv .news-item p{margin:0;font:600 13px/1.45 "Nunito",system-ui,sans-serif;color:#d9cfb8;}
#newsOv .news-claim{display:block;width:100%;margin-top:10px;border:0;border-radius:999px;padding:10px 14px;font:800 14px/1 "Nunito",system-ui,sans-serif;cursor:pointer;background:linear-gradient(180deg,#ffd061,#ff8a22);color:#2b1300;box-shadow:0 3px 0 #a8420c;}
#newsOv .news-claim:disabled{background:#3a4270;color:#d9cfb8;box-shadow:none;cursor:default;}
#newsOv .news-empty{text-align:center;padding:40px 16px;color:#d9cfb8;font:600 14px/1.4 "Nunito",system-ui,sans-serif;}
#newsOv .news-note{margin:8px 0 0;font:600 12px/1.35 "Nunito",system-ui,sans-serif;color:var(--dwp-text-2,#cdd1f3);}
@keyframes newsUp{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){#newsOv .news-card{animation:none}}
body.reduced-motion #newsOv .news-card{animation:none}
`;
function inject() {
  if (window.DWNews && DWNews.enabled === false) return;
  if (!window.DWNews || !DWNews.enabled) return;
  if (document.getElementById("newsStyles")) return;
  const s = document.createElement("style");
  s.id = "newsStyles";
  s.textContent = CSS;
  document.head.appendChild(s);
}
window.DWNewsStyles = { inject, CSS };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", inject);
else inject();
})();
