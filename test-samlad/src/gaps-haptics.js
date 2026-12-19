/* ============================================================
   DIPWING — src/gaps-haptics.js
   Short navigator.vibrate cues. Visual-only feel; never touches
   physics. Off when reduced motion is on (unless the player
   explicitly re-enabled haptics) and when the setting is off.
   ============================================================ */
(function () {
"use strict";
const PAT = {
  flap: [6],
  coin: [10],
  creep: [10],
  near: [12],
  bossHit: [18],
  score: [10],
  star: [14, 24, 14],
  crash: [25],
  clear: [14, 28, 14, 28, 18],
  click: [6]
};
function supported() {
  try { return typeof navigator !== "undefined" && typeof navigator.vibrate === "function"; }
  catch (e) { return false; }
}
function play(name) {
  if (!supported()) return false;
  try {
    if (!(window.GapsPrefs && GapsPrefs.hapticsOn())) return false;
  } catch (e) { return false; }
  const p = PAT[name] || PAT.click;
  try { return !!navigator.vibrate(p); } catch (e) { return false; }
}
window.GapsHaptics = { supported, play, PAT };
})();
