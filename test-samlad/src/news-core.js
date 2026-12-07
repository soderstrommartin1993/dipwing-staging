/* ============================================================
   DIPWING — src/news-core.js · In-game news inbox (Martin t337u, SPE-68).
   BAKOM FLAGGA ?news=1. Utan flaggan definierar modulen bara window.DWNews
   (enabled=false); inget läses eller skrivs, ingen UI-krok.
   Logik och sparning bara här (UI = src/game/49-news-ui.js).
   - Egen versionerad sparnyckel pfb_news_v1 (+ backup). Huvudsparfilen
     pfb_save_v2 rörs bara via SaveV2.earnCoins när en gåva hämtas.
   - Ekonomi 3.1: inga nya valutor. Gåvor kan bara ge Coins, max 15 C per
     gåva och 45 C per ISO-vecka (Stockholm). Aldrig Guldfjädrar, aldrig
     okända valutor. Gåvan hämtas en gång per sparfil.
   - Klockskydd: högstanivå för sedd tid, avvisar bakåtspolning över 2 min.
   - Matas av inbyggd lista, config/news-feed.json eller fjärrkonfig
     (samma validering).
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_news_v1", BACKUP = "pfb_news_v1_backup", FLAG_KEY = "pfb_news_flag";
const CURRENT_V = 1;
const BUDGET = Object.freeze({ maxGiftCoins: 15, weeklyGiftCoins: 45 });
const TYPES = Object.freeze(["patch", "event", "gift"]);
const SKEW_MS = 120000;
const LOOT = /\b(kist(a|or)|lootl[åa]d|loot ?box|chests?|eggs?|ägg|gacha|mystery box|surprise box)\b/i;

function flagOn() {
  try {
    const q = new URLSearchParams(location.search).get("news");
    if (q === "1") return true;
    if (q === "0") return false;
    const raw = window.SafeStorage ? SafeStorage.get(FLAG_KEY) : localStorage.getItem(FLAG_KEY);
    return raw === "1";
  } catch (e) { return false; }
}
const ENABLED = flagOn();

let _now = null;
const now = () => (_now == null ? Date.now() : _now);
function setNow(ms) { _now = ms == null ? null : Number(ms); }
function stockholmDay(ms) {
  const t = ms == null ? now() : ms;
  try {
    const s = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  } catch (e) {}
  return new Date(t + 3600e3).toISOString().slice(0, 10);
}
function isoWeek(day) {
  const d = new Date((day || stockholmDay()) + "T12:00:00Z"), wd = d.getUTCDay() || 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - wd));
  const y = thu.getUTCFullYear(), jan1 = Date.UTC(y, 0, 1);
  return y + "-W" + String(Math.ceil(((thu - jan1) / 86400000 + 1) / 7)).padStart(2, "0");
}
function lsGet(k) { try { return window.SafeStorage ? SafeStorage.get(k) : localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { return window.SafeStorage ? SafeStorage.set(k, v) : (localStorage.setItem(k, v), true); } catch (e) { return false; } }
function lsDel(k) { try { if (window.SafeStorage && SafeStorage.remove) SafeStorage.remove(k); else localStorage.removeItem(k); } catch (e) {} }

const DEFAULT_ITEMS = Object.freeze([
  Object.freeze({ id: "patch-inbox-2026-12", type: "patch", title: "Ny inkorg i menyn", body: "Uppdateringar, event och enstaka gåvor landar här. Gåvor hämtas bara en gång per sparfil, och bara med de Coins som redan finns i ekonomin.", publishedAt: "2026-12-06T08:00:00+01:00" }),
  Object.freeze({ id: "event-winter-note-2026", type: "event", title: "Vinterhimmel över ängen", body: "Säsongens tema är igång. Titta under Event när vinterbanorna är öppna — samma regler som vanligt, inga nya valutor.", publishedAt: "2026-12-01T08:00:00+01:00", startAt: "2026-12-01T00:00:00+01:00", endAt: "2027-01-07T23:59:59+01:00" }),
  Object.freeze({ id: "gift-welcome-15c", type: "gift", title: "Välkommen!", body: "Ett litet tack för att du flyger med Tornis. 15 Coins, en gång per sparfil.", publishedAt: "2026-12-06T08:00:00+01:00", gift: Object.freeze({ currency: "coins", amount: 15 }) })
]);

function blank() {
  return { v: CURRENT_V, read: {}, claimed: {}, claims: [], clockHighWater: 0, seenAt: 0 };
}
function normalize(d) {
  const o = blank();
  if (!d || typeof d !== "object") return o;
  o.v = Math.max(CURRENT_V, Number(d.v) > 0 ? Number(d.v) | 0 : CURRENT_V);
  if (d.read && typeof d.read === "object") Object.keys(d.read).forEach(k => { if (d.read[k]) o.read[k] = 1; });
  if (d.claimed && typeof d.claimed === "object") Object.keys(d.claimed).forEach(k => { if (d.claimed[k]) o.claimed[String(k).slice(0, 80)] = { at: Number(d.claimed[k].at) || 0, amount: Number(d.claimed[k].amount) || 0, week: String(d.claimed[k].week || "") }; });
  if (Array.isArray(d.claims)) o.claims = d.claims.slice(0, 200).map(c => c && typeof c === "object" ? { id: String(c.id || "").slice(0, 80), at: Number(c.at) || 0, amount: Number(c.amount) || 0, week: String(c.week || ""), tx: String(c.tx || "").slice(0, 160) } : null).filter(Boolean);
  o.clockHighWater = Math.max(0, Number(d.clockHighWater) || 0);
  o.seenAt = Math.max(0, Number(d.seenAt) || 0);
  /* keep unknown fields */
  Object.keys(d).forEach(k => { if (!(k in o)) o[k] = d[k]; });
  return o;
}

let _doc = null, _overlay = null, _localFile = null, _hydrated = false;

function load() {
  if (!ENABLED) return blank();
  if (_doc) return _doc;
  const parse = s => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
  const raw = lsGet(KEY), bak = lsGet(BACKUP);
  let d = normalize(parse(raw));
  if (raw && parse(raw) == null) {
    try { lsSet(KEY + "_corrupt", raw); } catch (e) {}
    d = normalize(parse(bak)) || blank();
  }
  _doc = d;
  return _doc;
}
function save() {
  if (!ENABLED || !_doc) return false;
  const prev = lsGet(KEY);
  if (prev) lsSet(BACKUP, prev);
  return lsSet(KEY, JSON.stringify(_doc));
}
function touchClock() {
  const d = load(), t = now();
  if (t > d.clockHighWater) d.clockHighWater = t;
  d.seenAt = t;
  save();
  return d;
}
function clockSkew() {
  if (!ENABLED) return false;
  const d = load();
  return d.clockHighWater > 0 && now() + SKEW_MS < d.clockHighWater;
}

function validateItem(raw) {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "shape" };
  const id = String(raw.id || "").slice(0, 80);
  if (!/^[a-z0-9][a-z0-9:_-]{2,79}$/i.test(id)) return { ok: false, reason: "id" };
  const type = String(raw.type || "");
  if (TYPES.indexOf(type) < 0) return { ok: false, reason: "type" };
  const title = String(raw.title || "").trim().slice(0, 80);
  const body = String(raw.body || "").trim().slice(0, 800);
  if (!title || !body) return { ok: false, reason: "text" };
  if (LOOT.test(title) || LOOT.test(body)) return { ok: false, reason: "doctrine" };
  const publishedAt = Date.parse(raw.publishedAt);
  if (!Number.isFinite(publishedAt)) return { ok: false, reason: "publishedAt" };
  const startAt = raw.startAt ? Date.parse(raw.startAt) : publishedAt;
  const endAt = raw.endAt == null || raw.endAt === "" ? null : Date.parse(raw.endAt);
  if (!Number.isFinite(startAt) || (raw.endAt && !Number.isFinite(endAt))) return { ok: false, reason: "window" };
  let gift = null;
  if (type === "gift") {
    const g = raw.gift || {};
    const cur = String(g.currency || "coins");
    if (cur !== "coins") return { ok: false, reason: "currency" };
    const amount = Number(g.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > BUDGET.maxGiftCoins) return { ok: false, reason: "amount" };
    gift = { currency: "coins", amount };
  } else if (raw.gift) return { ok: false, reason: "gift-on-nongift" };
  return { ok: true, item: { id, type, title, body, publishedAt, startAt, endAt, gift } };
}
function validateFeed(rawItems) {
  const items = [], rejected = [];
  (Array.isArray(rawItems) ? rawItems : []).forEach(raw => {
    const r = validateItem(raw);
    if (r.ok) items.push(r.item); else rejected.push({ id: raw && raw.id, reason: r.reason });
  });
  return { items, rejected };
}
function sourceItems() {
  if (_overlay) return _overlay;
  if (_localFile && _localFile.length) return _localFile;
  try {
    const rem = window.DWRemote && DWRemote.newsFeed && DWRemote.newsFeed();
    if (rem && Array.isArray(rem.items) && rem.items.length) return rem.items;
  } catch (e) {}
  return DEFAULT_ITEMS;
}
function allValidated() { return validateFeed(sourceItems()).items; }
function inWindow(it, t) {
  const n = t == null ? now() : t;
  if (n < it.startAt) return false;
  if (it.endAt != null && n > it.endAt) return false;
  return true;
}
function feed(filter) {
  const items = allValidated().filter(it => inWindow(it)).sort((a, b) => b.publishedAt - a.publishedAt);
  if (!filter || filter === "all") return items;
  return items.filter(it => it.type === filter);
}
function isRead(id) { return !!load().read[id]; }
function isClaimed(id) { return !!load().claimed[id]; }
function unreadCount() { return feed().filter(it => !isRead(it.id)).length; }
function weekSpent(week) {
  const w = week || isoWeek(), d = load();
  let n = 0;
  d.claims.forEach(c => { if (c.week === w) n += c.amount | 0; });
  Object.keys(d.claimed).forEach(id => { const c = d.claimed[id]; if (c && c.week === w && !d.claims.some(x => x.id === id)) n += c.amount | 0; });
  return n;
}

function markRead(id) {
  if (!ENABLED) return { ok: false, reason: "flag" };
  if (clockSkew()) return { ok: false, reason: "clock" };
  const it = allValidated().find(x => x.id === id);
  if (!it) return { ok: false, reason: "unknown" };
  const d = touchClock();
  d.read[id] = 1;
  save();
  return { ok: true };
}
function markAllRead() {
  if (!ENABLED) return { ok: false, reason: "flag" };
  if (clockSkew()) return { ok: false, reason: "clock" };
  const d = touchClock();
  feed().forEach(it => { d.read[it.id] = 1; });
  save();
  return { ok: true };
}
function claim(id) {
  if (!ENABLED) return { ok: false, reason: "flag" };
  if (clockSkew()) return { ok: false, reason: "clock" };
  const it = allValidated().find(x => x.id === id);
  if (!it) return { ok: false, reason: "unknown" };
  if (it.type !== "gift" || !it.gift) return { ok: false, reason: "not-gift" };
  if (!inWindow(it)) return { ok: false, reason: "window" };
  const d = touchClock();
  if (d.claimed[id]) return { ok: false, reason: "duplicate", duplicate: true };
  const week = isoWeek();
  const amount = it.gift.amount | 0;
  if (weekSpent(week) + amount > BUDGET.weeklyGiftCoins) return { ok: false, reason: "budget" };
  const tx = "news-gift:" + id;
  let pay = { ok: false, reason: "save" };
  try {
    if (!window.SaveV2 || !SaveV2.earnCoins) return { ok: false, reason: "save" };
    pay = SaveV2.earnCoins(amount, tx, "news-gift");
  } catch (e) { return { ok: false, reason: "save" }; }
  if (!pay.ok && !pay.duplicate) return { ok: false, reason: pay.reason || "pay" };
  d.claimed[id] = { at: now(), amount, week };
  d.claims.push({ id, at: now(), amount, week, tx });
  d.read[id] = 1;
  save();
  return { ok: true, amount, balance: pay.balance, duplicatePay: !!pay.duplicate, tx };
}

function setFeed(items) {
  const r = validateFeed(items);
  _overlay = r.items.map(it => ({
    id: it.id, type: it.type, title: it.title, body: it.body,
    publishedAt: new Date(it.publishedAt).toISOString(),
    startAt: it.startAt ? new Date(it.startAt).toISOString() : undefined,
    endAt: it.endAt == null ? undefined : new Date(it.endAt).toISOString(),
    gift: it.gift ? { currency: it.gift.currency, amount: it.gift.amount } : undefined
  }));
  return r;
}
function ingestRemote(cfg) {
  if (!cfg || !cfg.newsFeed) return { ok: false, reason: "empty" };
  const items = Array.isArray(cfg.newsFeed.items) ? cfg.newsFeed.items : (Array.isArray(cfg.newsFeed) ? cfg.newsFeed : []);
  return setFeed(items);
}
async function hydrateFromFile() {
  if (!ENABLED || _hydrated) return;
  _hydrated = true;
  try {
    const r = await fetch("config/news-feed.json", { cache: "no-store" });
    if (!r.ok) return;
    const raw = await r.json();
    const items = raw && raw.items;
    if (Array.isArray(items) && items.length) {
      const v = validateFeed(items);
      _localFile = items;
      if (window.DWNewsUI && DWNewsUI.refresh) DWNewsUI.refresh();
      return v;
    }
  } catch (e) {}
}

function __reset() {
  _doc = null; _overlay = null; _localFile = null; _hydrated = false; _now = null;
  if (ENABLED) { lsDel(KEY); lsDel(BACKUP); }
}

window.DWNews = {
  enabled: ENABLED, KEY, BACKUP, FLAG_KEY, CURRENT_V, BUDGET, TYPES, DEFAULT_ITEMS,
  now, setNow, stockholmDay, isoWeek, clockSkew, validateItem, validateFeed,
  feed, unreadCount, isRead, isClaimed, weekSpent, markRead, markAllRead, claim,
  setFeed, ingestRemote, hydrateFromFile, load, save, touchClock, __reset,
  sourceItems
};
if (ENABLED) {
  load();
  touchClock();
  hydrateFromFile();
  try { if (window.DWRemote && DWRemote.newsFeed && DWRemote.newsFeed()) ingestRemote(DWRemote.current()); } catch (e) {}
}
})();
