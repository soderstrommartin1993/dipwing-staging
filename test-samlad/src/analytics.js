/* ============================================================
   DIPWING — src/analytics.js (gaps pass: consent-first local log)
   - In-memory ring buffer (last 200 events) always, this session only.
   - A longer local log is written ONLY after explicit consent
     (GapsPrefs.analyticsConsent). Nothing is sent anywhere.
   - Backend facade is a no-op: TODO(backend) after a CMP exists.
   - window.__DW_SIM sessions are never logged.
   ============================================================ */
(function () {
"use strict";

const CAP = 200, PERSIST_CAP = 400, PKEY = "pfb_gaps_analytics_v1";
const buf = [];
let seq = 0;

function consented() {
  try { return !!(window.GapsPrefs && GapsPrefs.get("analyticsConsent")); }
  catch (e) { return false; }
}
function emit(name, data) {
  if (window.__DW_SIM) return;
  const ev = { seq: ++seq, t: Date.now(), name: String(name), data: data || null };
  try {
    buf.push(ev);
    if (buf.length > CAP) buf.splice(0, buf.length - CAP);
  } catch (e) {}
  if (!consented()) return;
  try {
    let d = { v: 1, events: [] };
    try { d = JSON.parse((window.SafeStorage && SafeStorage.get(PKEY)) || "null") || d; } catch (e) {}
    if (!d.events) d.events = [];
    d.events.push(ev);
    if (d.events.length > PERSIST_CAP) d.events = d.events.slice(-PERSIST_CAP);
    if (window.SafeStorage) SafeStorage.set(PKEY, JSON.stringify(d));
  } catch (e) {}
}

/* TODO(backend): a future consented transport may POST the export()
   payload after a certified CMP. This function must stay a no-op until
   then so suite 99-robustness (zero external requests) remains green. */
const Transport = {
  available() { return false; },
  async send() { return { ok: false, reason: "no-backend" }; }
};

const api = {
  emit,
  list(n) {
    const k = Math.max(1, Math.min(CAP, n || 50));
    return buf.slice(-k).reverse();
  },
  count() { return buf.length; },
  clear() { buf.length = 0; },
  export() {
    let persisted = [];
    try {
      const d = JSON.parse((window.SafeStorage && SafeStorage.get(PKEY)) || "null");
      if (d && Array.isArray(d.events)) persisted = d.events;
    } catch (e) {}
    return JSON.stringify({ v: 1, consent: consented(), events: buf.slice(), persisted });
  },
  consented,
  setConsent(on) {
    try { if (window.GapsPrefs) GapsPrefs.set("analyticsConsent", !!on); } catch (e) {}
    if (window.Analytics) Analytics.emit("consent_change", { on: !!on });
    return !!on;
  },
  Transport
};

window.Analytics = api;
})();
