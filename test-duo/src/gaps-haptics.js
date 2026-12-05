/* ============================================================
   DIPWING — src/gaps-haptics.js
   Short navigator.vibrate cues. Visual-only feel; never touches
   physics. Off when reduced motion is on (unless the player
   explicitly re-enabled haptics) and when the setting is off.
   ============================================================ */
(function () {
"use strict";
const PAT = {
  flap: [12],
  near: [8, 20, 8],
  score: [16],
  star: [20, 30, 20],
  crash: [40, 30, 50],
  clear: [20, 40, 20, 40, 30],
  click: [8]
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
