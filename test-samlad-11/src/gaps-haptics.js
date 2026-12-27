/* ============================================================
   DIPWING — src/gaps-haptics.js
   Short navigator.vibrate cues. Visual-only feel; never touches
   physics. Off when reduced motion is on (unless the player
   explicitly re-enabled haptics), when the haptics setting is off,
   and when the game is muted. No-ops where vibrate is unsupported.
   ============================================================ */
(function () {
"use strict";
const PAT = {
  flap: [7],
  coin: [8, 18, 12],
  silverCoin: [10, 16, 14],
  goldCoin: [12, 18, 16, 18, 10],
  speedRing: [10, 20, 18],
  creep: [8],
  near: [12],
  bossEnter: [16, 40, 22],
  bossHit: [14, 22, 20],
  score: [8],
  star: [12, 22, 14],
  reward: [12, 24, 12, 24, 18],
  crash: [22, 28, 18],
  clear: [12, 26, 12, 26, 18],
  click: [5],
  hatchCrack: [10],
  hatchReveal: [12, 20, 14]
};
const COOLDOWN = { flap: 45, coin: 40, click: 30, near: 120, crash: 200, bossHit: 80 };
const last = Object.create(null);

function supported() {
  try { return typeof navigator !== "undefined" && typeof navigator.vibrate === "function"; }
  catch (e) { return false; }
}
function reduced() {
  try { return !!(window.DW_reducedMotion && DW_reducedMotion()); } catch (e) { return false; }
}
function muted() {
  try { if (window.AudioFX && AudioFX.muted) return true; } catch (e) {}
  try {
    const btn = document.getElementById("muteBtn");
    if (btn && btn.getAttribute("aria-pressed") === "true") return true;
  } catch (e) {}
  try {
    if (window.SafeStorage && SafeStorage.get("pfb_muted_v1") === "1") return true;
  } catch (e) {}
  return false;
}
function play(name) {
  if (!supported()) return false;
  try {
    if (!(window.GapsPrefs && GapsPrefs.hapticsOn())) return false;
  } catch (e) { return false; }
  if (muted()) return false;
  const key = PAT[name] ? name : "click";
  const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  const wait = COOLDOWN[key] || 0;
  if (wait && last[key] && now - last[key] < wait) return false;
  last[key] = now;
  let p = PAT[key] || PAT.click;
  if (reduced() && key !== "crash" && key !== "bossHit") {
    p = [Math.min(8, Array.isArray(p) ? p[0] : 6)];
  }
  try { return !!navigator.vibrate(p); } catch (e) { return false; }
}
window.GapsHaptics = { supported, play, PAT };
})();
