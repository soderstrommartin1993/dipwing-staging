/* Dipwing remote config (SPE-68). Local JSON first. No external fetch unless
   allowRemoteFetch is true AND a remoteEndpoint is set AND Martin has approved
   the destination. Default is local-only so test suites see no EXTERNAL_REQ. */
(function () {
"use strict";
const DEFAULTS = Object.freeze({
  version: 1,
  semverMin: "0.9.0-alpha.2",
  allowRemoteFetch: false,
  remoteEndpoint: null,
  flags: Object.freeze({ news: false, v2final: false }),
  events: Object.freeze([]),
  offers: Object.freeze([]),
  newsFeed: null,
  eventCollect: null
});
let _cfg = clone(DEFAULTS);
let _source = "embedded";
let _fetched = false;

function clone(o) { return JSON.parse(JSON.stringify(o)); }
function frozen(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    if (Array.isArray(o)) o.forEach(frozen);
    else Object.keys(o).forEach(k => frozen(o[k]));
    Object.freeze(o);
  }
  return o;
}
function asFlagMap(v) {
  const out = { news: false, v2final: false };
  if (!v || typeof v !== "object") return out;
  Object.keys(out).forEach(k => { if (v[k] === true) out[k] = true; if (v[k] === false) out[k] = false; });
  return out;
}
function sanitize(raw) {
  const d = clone(DEFAULTS);
  if (!raw || typeof raw !== "object") return d;
  if (Number(raw.version) >= 1) d.version = Number(raw.version) | 0;
  if (typeof raw.semverMin === "string") d.semverMin = raw.semverMin.slice(0, 32);
  d.allowRemoteFetch = raw.allowRemoteFetch === true;
  d.remoteEndpoint = typeof raw.remoteEndpoint === "string" && /^https:\/\//.test(raw.remoteEndpoint) ? raw.remoteEndpoint.slice(0, 300) : null;
  d.flags = asFlagMap(raw.flags);
  d.events = Array.isArray(raw.events) ? raw.events.slice(0, 40).map(e => (e && typeof e === "object" ? { id: String(e.id || "").slice(0, 80), start: e.start || null, end: e.end || null } : null)).filter(Boolean) : [];
  d.offers = Array.isArray(raw.offers) ? raw.offers.slice(0, 20).map(o => (o && typeof o === "object" ? { id: String(o.id || "").slice(0, 80), kind: String(o.kind || "info").slice(0, 20) } : null)).filter(Boolean) : [];
  d.newsFeed = raw.newsFeed && typeof raw.newsFeed === "object" ? raw.newsFeed : null;
  /* event collectibles + reward ladders (src/event-collect.js re-validates every field and enforces the Coins budget) */
  d.eventCollect = raw.eventCollect && typeof raw.eventCollect === "object" && JSON.stringify(raw.eventCollect).length < 40000 ? clone(raw.eventCollect) : null;
  if (!d.allowRemoteFetch) d.remoteEndpoint = null;
  return d;
}
function apply(raw, source) {
  _cfg = frozen(sanitize(raw));
  _source = source || "apply";
  try { if (window.DWNews && DWNews.ingestRemote) DWNews.ingestRemote(_cfg); } catch (e) {}
  try { if (window.DW_COLLECT && DW_COLLECT.ingestRemote) DW_COLLECT.ingestRemote(_cfg); } catch (e) {}
  return _cfg;
}
async function loadLocal() {
  try {
    const r = await fetch("config/remote-config.json", { cache: "no-store" });
    if (!r.ok) return _cfg;
    const raw = await r.json();
    return apply(raw, "local");
  } catch (e) { return _cfg; }
}
/* Networked fetch is a no-op unless explicitly armed. Never called from boot. */
async function fetchRemote() {
  const c = _cfg;
  if (!c.allowRemoteFetch || !c.remoteEndpoint) return { ok: false, reason: "disabled" };
  _fetched = true;
  try {
    const r = await fetch(c.remoteEndpoint, { cache: "no-store" });
    if (!r.ok) return { ok: false, reason: "http" };
    const raw = await r.json();
    apply(raw, "remote");
    return { ok: true };
  } catch (e) { return { ok: false, reason: "network" }; }
}

window.DWRemote = {
  defaults: DEFAULTS,
  current() { return _cfg; },
  source() { return _source; },
  fetched() { return _fetched; },
  flags() { return _cfg.flags; },
  events() { return _cfg.events; },
  offers() { return _cfg.offers; },
  newsFeed() { return _cfg.newsFeed; },
  eventCollect() { return _cfg.eventCollect; },
  allowRemoteFetch() { return _cfg.allowRemoteFetch === true && !!_cfg.remoteEndpoint; },
  apply, loadLocal, fetchRemote,
  /* tests only: reset memory, never writes */
  __reset() { _cfg = frozen(clone(DEFAULTS)); _source = "embedded"; _fetched = false; }
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { loadLocal(); });
else loadLocal();
})();
