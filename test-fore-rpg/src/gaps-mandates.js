/* ============================================================
   DIPWING — src/gaps-mandates.js
   Rotating daily + weekly MANDATES for Dagens bana only.
   Not a quest system and not a shop hook. No new currency.
   Progress lives on pfb_daily_mandates_v1. The monet branch's
   quests should plug into GapsGoals.next() later (see GAPS_impl.md).
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_daily_mandates_v1";

const DAILY_POOL = [
  { id: "pass_15", event: "pass", target: 15 },
  { id: "pass_30", event: "pass", target: 30 },
  { id: "near_3", event: "near", target: 3 },
  { id: "beat_best", event: "beat", target: 1 },
  { id: "clear_course", event: "clear", target: 1 },
  { id: "reach_finale", event: "finale", target: 1 }
];
const WEEKLY_POOL = [
  { id: "week_clear_3", event: "week_clear", target: 3 },
  { id: "week_play_5", event: "week_play", target: 5 }
];

function mix(h) {
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}
function utcWeek(date) {
  const d = new Date(date + "T12:00:00Z");
  const t = Date.UTC(d.getUTCFullYear(), 0, 1);
  return d.getUTCFullYear() + "-W" + String(Math.floor((d.getTime() - t) / 604800000) + 1).padStart(2, "0");
}
function pickDaily(date) {
  const h = mix((window.RNG && RNG.dailySeed) ? RNG.dailySeed(date + "#mand") : mix(date.split("-").join("") | 0));
  const a = DAILY_POOL[h % DAILY_POOL.length];
  const b = DAILY_POOL[(h >>> 8) % DAILY_POOL.length];
  const list = [a];
  if (b.id !== a.id) list.push(b);
  else list.push(DAILY_POOL[(h >>> 16) % DAILY_POOL.length]);
  if (list[1] && list[1].id === list[0].id) {
    list[1] = DAILY_POOL[(DAILY_POOL.indexOf(list[0]) + 1) % DAILY_POOL.length];
  }
  return list.map(p => ({ id: p.id, event: p.event, target: p.target, prog: 0, done: false }));
}
function pickWeekly(week) {
  const h = mix(week.split("").reduce((a, c) => a + c.charCodeAt(0), 0) ^ 0x51A7);
  const p = WEEKLY_POOL[h % WEEKLY_POOL.length];
  return { id: p.id, event: p.event, target: p.target, prog: 0, done: false, week };
}

function load() {
  try {
    const d = JSON.parse((window.SafeStorage && SafeStorage.get(KEY)) || "null");
    if (!d || d.v !== 1) return { v: 1, date: null, week: null, daily: [], weekly: null, hist: {} };
    if (!Array.isArray(d.daily)) d.daily = [];
    if (!d.hist || typeof d.hist !== "object") d.hist = {};
    return d;
  } catch (e) { return { v: 1, date: null, week: null, daily: [], weekly: null, hist: {} }; }
}
function save(d) {
  try {
    const ks = Object.keys(d.hist || {});
    while (ks.length > 21) { delete d.hist[ks.shift()]; }
    if (window.SafeStorage) SafeStorage.set(KEY, JSON.stringify(d));
  } catch (e) {}
}
function ensure(date) {
  date = date || (window.Daily && Daily.today && Daily.today()) || new Date().toISOString().slice(0, 10);
  const week = utcWeek(date);
  const d = load();
  if (d.date !== date) {
    d.date = date;
    d.daily = pickDaily(date);
  }
  if (d.week !== week) {
    d.week = week;
    d.weekly = pickWeekly(week);
  }
  if (!d.weekly) d.weekly = pickWeekly(week);
  save(d);
  return d;
}
function bump(event, amount, extra) {
  const d = ensure();
  let changed = false;
  const n = Math.max(1, amount | 0);
  for (const m of d.daily) {
    if (m.done) continue;
    if (m.event !== event) continue;
    if (event === "beat") {
      const best = extra && (extra.prevBest | 0);
      const score = extra && (extra.score | 0);
      if (best > 0 && score > best) { m.prog = 1; m.done = true; changed = true; }
      continue;
    }
    if (event === "clear" || event === "finale") {
      m.prog = 1; m.done = true; changed = true;
      continue;
    }
    m.prog = Math.min(m.target, (m.prog | 0) + n);
    if (m.prog >= m.target) { m.done = true; }
    changed = true;
  }
  if (d.weekly && !d.weekly.done && d.weekly.event === event) {
    d.weekly.prog = Math.min(d.weekly.target, (d.weekly.prog | 0) + n);
    if (d.weekly.prog >= d.weekly.target) d.weekly.done = true;
    changed = true;
  }
  if (changed) save(d);
  return d;
}
function onCourseEnd(res) {
  if (!res) return ensure();
  const info = res.info || (window.Daily && Daily.info && Daily.info(res.date));
  const finaleAt = info ? Math.max(1, (info.target | 0) - ((window.Daily && Daily.FINALE) || 12)) : 0;
  if ((res.score | 0) > 0) bump("pass", res.score | 0);
  if (res.nears | 0) bump("near", res.nears | 0);
  if ((res.score | 0) >= finaleAt && finaleAt) bump("finale", 1);
  if (res.cleared) {
    bump("clear", 1);
    bump("week_clear", 1);
  }
  bump("week_play", 1);
  if ((res.score | 0) && (res.prevBest | 0) && (res.score | 0) > (res.prevBest | 0)) bump("beat", 1, { prevBest: res.prevBest, score: res.score });
  return load();
}
function title(m) {
  if (!m) return "";
  try { return (window.I18N && I18N.t("mandate_" + m.id, { n: m.target })) || m.id; }
  catch (e) { return m.id; }
}
function openDaily() {
  const d = ensure();
  const undone = (d.daily || []).find(m => !m.done);
  if (undone) return { kind: "mandate", text: title(undone), meta: undone.prog + "/" + undone.target, plug: "daily-mandate" };
  if (d.weekly && !d.weekly.done) return { kind: "mandate", text: title(d.weekly), meta: d.weekly.prog + "/" + d.weekly.target, plug: "daily-mandate" };
  return null;
}

window.GapsMandates = { KEY, ensure, load, bump, onCourseEnd, title, openDaily, pickDaily, pickWeekly, utcWeek };
})();
