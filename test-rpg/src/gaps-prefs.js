/* ============================================================
   DIPWING — src/gaps-prefs.js
   Local player preferences for the gaps pass (haptics, contrast,
   analytics consent, export reminder). Own key pfb_gaps_prefs_v1
   so SaveV2 / economy files stay untouched. Exported via the
   generic pfb_* save-transfer path.
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_gaps_prefs_v1";
const defaults = () => ({
  v: 1,
  haptics: true,
  hapticsExplicit: false,
  contrast: false,
  analyticsConsent: false,
  exportHintAt: 0,
  exportHintDismissed: false,
  lastExportAt: 0,
  trailerSeen: false,
  guides: false, // stor polish: assist – show flight-path / gap guides everywhere
  ghost: true // team top 3: 3D PB/friend ghost bird on by default
});
function load() {
  try {
    const d = JSON.parse((window.SafeStorage && SafeStorage.get(KEY)) || "null");
    if (!d || typeof d !== "object" || d.v !== 1) return defaults();
    return Object.assign(defaults(), d);
  } catch (e) { return defaults(); }
}
function save(d) {
  try { if (window.SafeStorage) SafeStorage.set(KEY, JSON.stringify(d)); } catch (e) {}
  return d;
}
const api = {
  KEY,
  load,
  get(k) { return load()[k]; },
  set(k, v) {
    const d = load();
    d[k] = v;
    save(d);
    if (k === "contrast") { try { document.body.classList.toggle("dw-hi-contrast", !!d.contrast); } catch (e) {} }
    return d;
  },
  hapticsOn() {
    try {
      if (window.DW_reducedMotion && DW_reducedMotion() && !load().hapticsExplicit) return false;
    } catch (e) {}
    return !!load().haptics;
  },
  toggleHaptics() {
    const d = load();
    const on = api.hapticsOn();
    d.haptics = !on;
    d.hapticsExplicit = true;
    save(d);
    return d.haptics;
  },
  ghostOn() { return load().ghost !== false; },
  toggleGhost() {
    const d = load();
    d.ghost = !(d.ghost !== false);
    save(d);
    return d.ghost;
  },
  toggleContrast() {
    const d = load();
    d.contrast = !d.contrast;
    save(d);
    try { document.body.classList.toggle("dw-hi-contrast", !!d.contrast); } catch (e) {}
    return d.contrast;
  },
  apply() {
    try { document.body.classList.toggle("dw-hi-contrast", !!load().contrast); } catch (e) {}
  }
};
window.GapsPrefs = api;
})();
