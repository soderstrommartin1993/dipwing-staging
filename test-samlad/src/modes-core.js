/* ============================================================
   DIPWING — src/modes-core.js · Spellägen, topplistor, hardcore-resan, rankat, eventlägen (Martin t330u–t338u)
   REN LOGIK: ingen DOM, ingen lagring, ingen nätverkstrafik, ingen Math.random. Laddas bara med ?modes=1
   (lazy från src/game/47-modes.js) och av node-verktygen (tools/modes/*) via globalThis.
   Fysiken (src/sim-core.js) rörs aldrig: alla lägen spelar befintliga banor/Director med samma fysik för alla.
   ============================================================ */
(function (root) {
"use strict";
const VERSION = "modes-core-2";

/* ---------- tid och frön ---------- */
function stockholmDay(ms) {
  try { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms)); }
  catch (e) { return new Date(ms + 3600e3).toISOString().slice(0, 10); }
}
function isoWeek(day) { // "YYYY-MM-DD" -> "YYYY-Www"
  const [y, m, d] = day.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, d));
  const dn = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - dn + 3);
  const fy = t.getUTCFullYear(), f = new Date(Date.UTC(fy, 0, 4));
  const w = 1 + Math.round(((t - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7);
  return fy + "-W" + String(w).padStart(2, "0");
}
function fnv(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const SEEDS = {
  weekly: week => fnv("dipwing-weekly-tournament-v1#" + week),
  endlessSeason: season => fnv("dipwing-endless-season-v1#" + season),
  event: (day, kind) => fnv("dipwing-event-v1#" + kind + "#" + day),
  ranked: (matchId) => fnv("dipwing-ranked-v1#" + matchId),
  race: (sessionId, round) => fnv("dipwing-race-v1#" + sessionId + "#" + (round | 0))
};

/* ---------- säsonger (STANDARDVÄRDE – Martin beslutar: 28 dagar = 4 hela ISO-veckor, startar en måndag) ---------- */
const SEASON = { DAYS: 28, EPOCH: "2026-11-02" }; // S1 = 2026-11-02..2026-11-29, S2 = 11-30..12-27, …
function dayNum(day) { const [y, m, d] = day.split("-").map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 864e5); }
function dayStr(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
function seasonIndex(day) { return Math.max(0, Math.floor((dayNum(day) - dayNum(SEASON.EPOCH)) / SEASON.DAYS) + 1); } // 0 = före första säsongen
function seasonOf(day) { return "S" + seasonIndex(day); }
function seasonRange(day) { // {id, index, start, end, daysLeft}
  const i = seasonIndex(day), a = dayNum(SEASON.EPOCH) + (i - 1) * SEASON.DAYS;
  if (i < 1) return { id: "S0", index: 0, start: null, end: dayStr(dayNum(SEASON.EPOCH) - 1), daysLeft: dayNum(SEASON.EPOCH) - dayNum(day) };
  return { id: "S" + i, index: i, start: dayStr(a), end: dayStr(a + SEASON.DAYS - 1), daysLeft: a + SEASON.DAYS - dayNum(day) };
}
function seasonWeeks(id) { // "S2" -> de fyra ISO-veckorna som hör till säsongen
  const i = Number(String(id).replace(/^S/, "")); if (!(i >= 1)) return [];
  const a = dayNum(SEASON.EPOCH) + (i - 1) * SEASON.DAYS, out = [];
  for (let k = 0; k < SEASON.DAYS; k += 7) out.push(isoWeek(dayStr(a + k)));
  return out;
}

/* ---------- topplistor ---------- */
/* seed: vilken bana en inlämning MÅSTE ha (så ingen kan välja ett lätt frö): daily/weekly/level/journey/match = bunden, free = fritt (bara lokalt). */
const BOARDS = [
  { id: "daily", sv: "Dagens utmaning", period: "day", seed: "daily", desc: "Samma bana för alla i världen i dag" },
  { id: "weekly", sv: "Veckoturnering", period: "week", seed: "weekly", desc: "Veckans fasta Oändligt-bana – längst vinner" },
  { id: "season", sv: "Säsongen", period: "season", seed: "weekly", agg: "weekly", desc: "Summan av dina bästa veckoflygningar under säsongens fyra veckor" },
  { id: "hardcore", sv: "Hardcore-resan", period: "week", seed: "journey", desc: "Flest banor i rad med ett liv" },
  { id: "level", sv: "Per bana", period: "all", seed: "level", desc: "Bästa poäng per bana och stjärnnivå" },
  { id: "endless", sv: "Oändligt (lokalt)", period: "season", seed: "free", localOnly: true, desc: "Din längsta flygning i Oändligt – bara på den här enheten (fritt frö kan inte verifieras mot andra)" },
  { id: "ranked", sv: "Rankat", period: "season", seed: "match", desc: "Säsongens rankingpoäng" }
];
const SCOPES = [{ id: "friends", sv: "Vänner" }, { id: "se", sv: "Sverige" }, { id: "world", sv: "Världen" }];
const TEAMS = [{ id: "solo", sv: "Solo" }, { id: "team", sv: "Lag" }];
function periodKey(board, day) {
  const b = BOARDS.find(x => x.id === board); if (!b) throw new Error("board");
  return b.period === "day" ? day : b.period === "week" ? isoWeek(day) : b.period === "season" ? seasonOf(day) : "all";
}
function boardKey(o) { // {board, day, level, tier, team}
  const team = o.team === "team" ? "team" : "solo";
  const lv = o.board === "level" ? ":L" + (o.level | 0) + "T" + (o.tier | 0 || 1) : "";
  return o.board + ":" + periodKey(o.board, o.day) + lv + ":" + team;
}

/* Poäng: hinder avgör alltid först (längst/flest vinner). Bonusar är små tie-breakers som bara kan fås
   genom att faktiskt passera hinder: precision (genom mitten av luckan) högst 3 per hinder och kryp högst 1 per hinder.
   Allt räknas om av validatorn ur inputloggen – klientens siffror litas aldrig på. */
const SCORE = { PASS: 10, PREC_TIGHT: 0.12, PREC_LOOSE: 0.25, PREC_MAX: 3, KRYP_MAX_PER_PASS: 1 };
function precisionGrade(dy, gap) { const r = Math.abs(dy) / Math.max(1, gap); return r <= SCORE.PREC_TIGHT ? 3 : r <= SCORE.PREC_LOOSE ? 1 : 0; }
function points(passed, precision, kryp) {
  const p = Math.max(0, passed | 0);
  const prec = Math.min(p * SCORE.PREC_MAX, Math.max(0, precision | 0));
  const k = Math.min(p * SCORE.KRYP_MAX_PER_PASS, Math.max(0, kryp | 0));
  return p * SCORE.PASS + prec + k;
}
function cmpEntry(a, b) { // bättre först
  if (!!a.cleared !== !!b.cleared) return a.cleared ? -1 : 1;
  if ((a.passed | 0) !== (b.passed | 0)) return (b.passed | 0) - (a.passed | 0);
  if ((a.points | 0) !== (b.points | 0)) return (b.points | 0) - (a.points | 0);
  return (a.at || 0) - (b.at || 0); // tidigast inskickad vinner vid exakt lika
}
/* Lokal topplista (samma regler som mockservern). Bäst per spelare och nyckel. */
function makeBoard() {
  const rows = {}; // key -> {playerId -> entry}
  return {
    add(key, e) {
      const m = rows[key] || (rows[key] = {}); const prev = m[e.player];
      if (!prev || cmpEntry(e, prev) < 0) { m[e.player] = e; return true; } return false;
    },
    entries(key) { // "season:S2:solo" = summan av spelarens bästa veckoresultat i säsongen (samma bundna veckofrö för alla)
      const m = /^season:(S\d+):(solo|team)$/.exec(key); if (!m) return Object.values(rows[key] || {});
      const agg = {};
      for (const w of seasonWeeks(m[1])) for (const e of Object.values(rows["weekly:" + w + ":" + m[2]] || {})) {
        const a = agg[e.player] || (agg[e.player] = { player: e.player, name: e.name, country: e.country, passed: 0, points: 0, weeks: 0, cleared: false, at: 0, verified: true, src: e.src });
        a.passed += e.passed | 0; a.points += e.points | 0; a.weeks++; a.at = Math.max(a.at, e.at || 0); a.verified = a.verified && !!e.verified; a.name = e.name; }
      return Object.values(agg);
    },
    top(key, scope, opts) {
      const o = opts || {}; let list = this.entries(key);
      if (scope === "friends") { const f = new Set(o.friends || []); list = list.filter(e => f.has(e.player) || e.player === o.me); }
      else if (scope === "se") list = list.filter(e => e.country === "SE");
      list.sort(cmpEntry);
      return list.slice(0, o.n || 50).map((e, i) => Object.assign({ rank: i + 1 }, e));
    },
    dump() { return JSON.parse(JSON.stringify(rows)); }, load(d) { for (const k in d) rows[k] = d[k]; }
  };
}

/* ---------- inputlogg (anti-fusk steg 1: rimlighetskontroll innan omspelning) ---------- */
const LOG = { V: 1, FMT: "dipwing-run-log", MAX_FLAPS_PER_SEC: 14, MAX_TICKS: 120 * 60 * 30, MIN_TICKS_PER_PASS: 120 * 1.2 };
function sanity(log) {
  const why = [];
  if (!log || log.v !== LOG.V || log.fmt !== LOG.FMT) return { ok: false, why: ["format"] };
  if (!BOARDS.some(b => b.id === log.board)) why.push("board");
  if (!log.spec || !["level", "endless", "daily"].includes(log.spec.kind) || (log.spec.seed >>> 0) !== log.seed) why.push("spec");
  if (!Number.isInteger(log.seed) || log.seed < 0 || log.seed > 0xFFFFFFFF) why.push("seed");
  if (!Array.isArray(log.steps)) why.push("steps"); else {
    let prev = -Infinity;
    for (let i = 0; i < log.steps.length; i++) {
      const s = log.steps[i];
      if (!Number.isInteger(s) || s < 0 || s <= prev) { why.push("step-order"); break; }
      // fler än 14 tryck inom en sekund (120 fysiksteg) är inte mänskligt
      if (i >= LOG.MAX_FLAPS_PER_SEC && s - log.steps[i - LOG.MAX_FLAPS_PER_SEC] < 120) { why.push("flap-rate"); break; }
      prev = s;
    }
    if (log.steps.length && log.steps[log.steps.length - 1] > (log.ticks | 0)) why.push("step-after-end");
  }
  if (!Number.isInteger(log.ticks) || log.ticks < 0 || log.ticks > LOG.MAX_TICKS) why.push("ticks");
  if ((log.score | 0) > Math.ceil((log.ticks | 0) / LOG.MIN_TICKS_PER_PASS) + 2) why.push("score-vs-time");
  if (typeof log.player !== "string" || !/^[a-z0-9_-]{4,40}$/i.test(log.player)) why.push("player");
  return { ok: !why.length, why };
}

/* ---------- anti-fusk steg 1b: sammanhang (körs av server/adapter före omspelning) ----------
   Klientens siffror litas aldrig på. Här stoppas det som omspelningen inte ser: inskickning i fel tid, fel bana för tavlan
   (bundet frö), metronom-fusk (≥ 24 exakt lika flaxintervall i rad är inte mänskligt), dubbletter och översvämning. */
const GUARD = { MAX_AGE_MS: 15 * 60e3, MAX_FUTURE_MS: 2 * 60e3, SUBMITS_PER_HOUR: 40, METRONOME_RUN: 24, MAX_TIER: 3, CHAIN_MAX: 2000 };
function runStartMs(log) { return Number(log.at) - ((log.ticks | 0) * 1000) / 120; }
function runDay(log) { return stockholmDay(runStartMs(log)); } // tavlans dag/vecka/säsong följer rundans START, inte slutet
function metronome(steps) {
  let run = 1; if (!Array.isArray(steps)) return false;
  for (let i = 2; i < steps.length; i++) { if (steps[i] - steps[i - 1] === steps[i - 1] - steps[i - 2]) { if (++run >= GUARD.METRONOME_RUN) return true; } else run = 1; }
  return false;
}
function sanityContext(log, now, o) {
  const op = o || {}, why = []; const b = BOARDS.find(x => x.id === (log && log.board));
  if (!log || !b) return { ok: false, why: ["board"] };
  if (b.localOnly && !op.allowLocalOnly) why.push("local-only-board");
  const at = Number(log.at);
  if (!Number.isFinite(at)) why.push("at");
  else { if (now - at > (op.maxAgeMs != null ? op.maxAgeMs : GUARD.MAX_AGE_MS)) why.push("stale"); if (at - now > GUARD.MAX_FUTURE_MS) why.push("future"); }
  const sp = log.spec || {};
  if (Number.isFinite(at)) {
    if (b.seed === "daily" && !(sp.kind === "daily" && sp.date === runDay(log))) why.push("seed-daily");
    if (b.seed === "weekly" && !(sp.kind === "endless" && (sp.seed >>> 0) === SEEDS.weekly(isoWeek(runDay(log))))) why.push("seed-weekly");
  }
  if (b.seed === "level" || b.seed === "journey") {
    if (sp.kind !== "level" || !Number.isInteger(sp.level) || sp.level < 1 || sp.level > HC.LAP) why.push("seed-level");
    if (!Number.isInteger(sp.tier || 1) || (sp.tier || 1) < 1 || (sp.tier || 1) > GUARD.MAX_TIER) why.push("tier");
  }
  if (metronome(log.steps)) why.push("metronome");
  return { ok: !why.length, why };
}
function logHash(log) { return fnv([log.player, log.board, log.seed, log.ticks, log.score, (log.steps || []).join(",")].join("|")); }
function makeGuard(o) { // minnesbaserad: dubbletter (återuppspelad logg) och max inlämningar per spelare och timme
  const lim = Object.assign({}, GUARD, o || {}), seen = new Set(), per = {};
  return {
    check(log, now, o) { // o.chain: banor i en Hardcore-kedja räknas inte mot timgränsen (dubblettskyddet gäller ändå)
      const h = logHash(log); if (seen.has(h)) return { ok: false, why: ["duplicate"] };
      const a = (per[log.player] || []).filter(t => now - t < 3600e3); per[log.player] = a;
      if (!(o && o.chain) && a.length >= lim.SUBMITS_PER_HOUR) return { ok: false, why: ["rate-limit"] };
      return { ok: true };
    },
    commit(log, now, o) { seen.add(logHash(log)); if (!(o && o.chain)) (per[log.player] = per[log.player] || []).push(now); }
  };
}
/* Hardcore-resans kedja: varje bana är en egen verifierad logg; servern kräver bana 1..n i följd (rätt bana och ★-nivå), stigande tid,
   alla klarade utom möjligen den sista. Poäng = antal klarade banor. */
function sanityChain(chain, now, o) {
  if (!Array.isArray(chain) || !chain.length || chain.length > GUARD.CHAIN_MAX) return { ok: false, why: ["chain-length"], failedAt: -1 };
  let prevAt = -Infinity, player = null;
  for (let i = 0; i < chain.length; i++) {
    const l = chain[i], fail = why => ({ ok: false, why, failedAt: i });
    const s = sanity(l); if (!s.ok) return fail(s.why);
    if (l.board !== "hardcore") return fail(["board"]);
    const c = hcCourse(i + 1); if (l.spec.level !== c.level || (l.spec.tier || 1) !== c.tier) return fail(["chain-order"]);
    if (player == null) player = l.player; else if (l.player !== player) return fail(["chain-player"]);
    if (!(Number(l.at) > prevAt)) return fail(["chain-time"]); prevAt = Number(l.at);
    if (i < chain.length - 1 && !l.cleared) return fail(["chain-cleared"]);
    const last = i === chain.length - 1, ctx = sanityContext(l, now, { maxAgeMs: last ? ((o && o.lastMaxAgeMs) || GUARD.MAX_AGE_MS) : ((o && o.olderMaxAgeMs) || 8 * 864e5) });
    if (!ctx.ok) return fail(ctx.why);
  }
  return { ok: true, why: [], passed: chain.filter(l => l.cleared).length };
}

/* ---------- Hardcore-resan (t334u/t335u) ---------- */
const HC = {
  MILESTONES: [
    { at: 5, id: "m5", chest: "silver", title: "t_hc_5", sv: "Silverkista + titel Resenär" },
    { at: 10, id: "m10", chest: "guld", title: "t_hc_10", sv: "Guldkista + titel Uthållig" },
    { at: 20, id: "m20", chest: "guld", frame: "f_hc_storm", title: "t_hc_20", sv: "Guldkista + ram Stormram + titel Stormseglare" },
    { at: 40, id: "m40", chest: "mastar", frame: "f_hc_master", title: "t_hc_40", sv: "Mästarkista + ram Stormens mästare + titel Stormens mästare" }
  ],
  TITLES: { t_hc_5: "Resenär", t_hc_10: "Uthållig", t_hc_20: "Stormseglare", t_hc_40: "Stormens mästare" },
  /* Hardcore-resans ekonomi (STANDARDVÄRDEN – Martin har inte beslutat): resan ger ingen valuta utöver ekonomi 3.1. Milstolpskistor är poster i lägets egen sparfil
     (inga Coins/F/pass-XP), max 1 per milstolpe och vecka (4 per vecka totalt); titlar och ramar är bedrifter (behålls alltid). Allt som redan tjänas på banorna
     (Coins ur vanligt spel) följer ekonomi 3.1 oförändrat. Kistinnehåll/öppning kopplas in först när Martin beslutat. */
  ECON: { extraCoins: 0, extraFeathers: 0, passXp: 0, chestsPerMilestonePerWeek: 1, chestRecordsOnly: true },
  LAP: 200 // banor per varv; efter bana 200 börjar nästa varv om på bana 1 med nästa ★-nivå (★★, sedan ★★★ för alltid) ⇒ resan blir oändlig med redan exploitgranskade banor
};
function hcCourse(n) { const k = Math.max(1, n | 0) - 1, lap = Math.floor(k / HC.LAP); return { n: k + 1, lap, level: (k % HC.LAP) + 1, tier: Math.min(3, lap + 1) }; }
function hcNew(o) {
  return { v: 1, id: String(o.id), startedAt: o.now | 0, level: 1, cleared: 0, status: "ready", banked: [], earnedTitles: [], chain: [],
    team: !!o.team, members: [{ id: String(o.player), joinedAt: 1, flown: 0, alive: true, host: true }], history: [] };
}
/* Nivå klar. week = ISO-vecka, claims = {week: [milestoneIds]} (spelarens egna). Joinare tjänar bara på egna flugna banor. */
function hcClear(J, week, claims, result) {
  if (J.status !== "flying" && J.status !== "ready") return { ok: false, why: "status" };
  const res = result || {}; const out = { ok: true, newly: [], level: J.level };
  const survivors = J.members.filter(m => m.alive && res[m.id] !== "crash");
  if (J.team && !survivors.length) return hcCrash(J);
  for (const m of J.members) {
    const flew = m.alive; // en död partner flyger inte banan (kommer tillbaka nästa bana)
    if (flew && res[m.id] !== "crash") m.flown++;
    m.alive = true; // tillbaka till nästa bana om någon klarade den
  }
  J.cleared++; J.history.push({ level: J.level, by: survivors.map(m => m.id) });
  const me = J.members[0];
  for (const ms of HC.MILESTONES) {
    if (me.flown !== ms.at) continue;
    if (!J.earnedTitles.includes(ms.title)) J.earnedTitles.push(ms.title); // titlar/ramar = bedrift (behålls alltid)
    const used = (claims && claims[week]) || [];
    if (!used.includes(ms.id)) { J.banked.push({ id: ms.id, chest: ms.chest, frame: ms.frame || null, week }); out.newly.push(ms.id); }
    else out.newly.push(ms.id + ":redan-i-veckan");
  }
  J.level = J.level + 1; J.status = "rest";
  return out;
}
function hcCrash(J) { // alla döda (solo: spelaren) ⇒ omstart från bana 1, osäkrade kistor försvinner
  const lost = J.banked.slice(); J.banked = []; J.status = "over"; J.endedAt = J.level;
  return { ok: true, over: true, lost, reached: J.cleared };
}
function hcMemberCrash(J, id) { const m = J.members.find(x => x.id === id); if (m) m.alive = false; return J.members.some(x => x.alive) ? { ok: true, over: false } : hcCrash(J); }
function hcChoose(J, choice, o) {
  if (J.status !== "rest" && !(J.status === "paused" && choice === "resume")) return { ok: false, why: "status" };
  if (choice === "continue" || choice === "resume") { J.status = "flying"; return { ok: true, level: J.level }; }
  if (choice === "invite") { // nya spelare hoppar in från NÄSTA bana; deras egna milstolpar räknas från 0
    const ids = (o && o.players) || []; if (J.members.length + ids.length > 4) return { ok: false, why: "full" };
    for (const id of ids) J.members.push({ id: String(id), joinedAt: J.level, flown: 0, alive: true, host: false });
    J.team = J.members.length > 1; J.status = "flying"; return { ok: true, level: J.level, team: J.team };
  }
  if (choice === "pause") { J.status = "paused"; J.pausedAt = (o && o.now) | 0; return { ok: true }; }
  if (choice === "cashout") { const paid = J.banked.slice(); J.banked = []; J.status = "cashed"; return { ok: true, paid, reached: J.cleared }; }
  return { ok: false, why: "choice" };
}
/* Vad en medspelare får: bara milstolpar för banor hen själv flugit. */
function hcMemberMilestones(m) { return HC.MILESTONES.filter(ms => m.flown >= ms.at).map(ms => ms.id); }

/* ---------- Rankat (t336u p3) ---------- */
const RANK = {
  TIERS: [{ id: "brons", sv: "Brons", min: 0 }, { id: "silver", sv: "Silver", min: 300 }, { id: "guld", sv: "Guld", min: 600 },
    { id: "diamant", sv: "Diamant", min: 900 }, { id: "mastare", sv: "Mästare", min: 1200 }],
  WIN: 24, LOSS: 16, SPREAD: 8, MIN_PASSED: 5, SAME_OPP_PER_DAY: 3
};
function rankOf(pts) {
  const p = Math.max(0, pts | 0); let t = RANK.TIERS[0];
  for (const x of RANK.TIERS) if (p >= x.min) t = x;
  const div = t.id === "mastare" ? 0 : 3 - Math.min(2, Math.floor((p - t.min) / 100)); // III → I
  return { tier: t.id, sv: t.sv + (div ? " " + ["", "I", "II", "III"][div] : ""), div, pts: p };
}
/* Ett rankat resultat. Ingen poäng om ingen kom ≥ 5 hinder (passiv samverkan ger noll) eller om samma motståndare
   redan räknats 3 gånger i dag (anti-farm). Brons III kan inte tappa poäng (nybörjarskydd). */
function rankMatch(me, opp, res, ctx) {
  const c = ctx || {}; const counted = (c.sameOppToday | 0) >= RANK.SAME_OPP_PER_DAY;
  if (counted || Math.max(res.mePassed | 0, res.oppPassed | 0) < RANK.MIN_PASSED) return { delta: 0, why: counted ? "same-opp-cap" : "no-contest" };
  const diff = Math.max(-1, Math.min(1, ((opp | 0) - (me | 0)) / 400));
  let delta = 0;
  if ((res.mePassed | 0) > (res.oppPassed | 0)) delta = Math.round(RANK.WIN + RANK.SPREAD * diff);
  else if ((res.mePassed | 0) < (res.oppPassed | 0)) delta = -Math.round(RANK.LOSS - RANK.SPREAD * diff);
  if (delta < 0 && (me | 0) < 100) delta = 0;
  return { delta, why: delta > 0 ? "win" : delta < 0 ? "loss" : "draw" };
}
function seasonReset(pts) { return Math.min(600, Math.floor(Math.max(0, pts | 0) * 0.5)); } // max Guld III-start nästa säsong

/* ---------- Roterande eventlägen (t336u p4, t338u) ---------- */
/* Modifierare är RENT VISUELLA (fysik, hitbox, fart och frön är oförändrade) ⇒ samma rättvisa och samma exploitregler som banan. */
const EVENTS = {
  mirror: { id: "mirror", sv: "Spegelvänd bana", ico: "🪞", desc: "Banan kommer från vänster – samma bana, samma fysik", visual: "mirror" },
  dark: { id: "dark", sv: "Mörkerflygning", ico: "✨", desc: "Natt – eldflugor lyser upp nästa lucka", visual: "dark", lightAheadSec: 1.1, minLightPx: 230 },
  storm: { id: "storm", sv: "Stormvind", ico: "🌪️", desc: "Banor med mycket vind och byar – stormväder", visual: "storm", minWind: 8 }
};
const DEFAULT_REMOTE = Object.freeze({ v: 1, events: { rotation: "daily", order: ["mirror", "dark", "storm"], enabled: { mirror: true, dark: true, storm: true }, override: null }, boards: { enabled: true }, news: [] });
const REMOTE_ALLOWED = { v: 1, events: { rotation: 1, order: 1, enabled: 1, override: 1 }, boards: { enabled: 1 }, news: 1 };
/* Fjärrkonfiguration: vitlistade fält. Allt som liknar fysik/fart/lucka/frö avvisas, så en serverinställning aldrig kan ändra rättvisan. */
function validateRemote(cfg) {
  const why = [];
  if (!cfg || cfg.v !== 1) return { ok: false, why: ["v"], cfg: DEFAULT_REMOTE };
  const walk = (o, allow, p) => { for (const k of Object.keys(o)) { if (!(k in allow)) why.push(p + k); else if (allow[k] !== 1 && o[k] && typeof o[k] === "object") walk(o[k], allow[k], p + k + "."); } };
  walk(cfg, REMOTE_ALLOWED, "");
  const ev = cfg.events || {};
  if (ev.order && (!Array.isArray(ev.order) || ev.order.some(x => !EVENTS[x]))) why.push("events.order");
  if (ev.override != null && !EVENTS[ev.override]) why.push("events.override");
  if (ev.rotation && !["daily", "weekend", "off"].includes(ev.rotation)) why.push("events.rotation");
  return why.length ? { ok: false, why, cfg: DEFAULT_REMOTE } : { ok: true, why, cfg };
}
function activeEvent(day, cfg) {
  const c = (cfg && cfg.events) || DEFAULT_REMOTE.events;
  if (c.rotation === "off") return null;
  if (c.override && EVENTS[c.override] && (!c.enabled || c.enabled[c.override] !== false)) return EVENTS[c.override];
  const order = (c.order || DEFAULT_REMOTE.events.order).filter(id => !c.enabled || c.enabled[id] !== false);
  if (!order.length) return null;
  const [y, m, d] = day.split("-").map(Number); const dn = Math.floor(Date.UTC(y, m - 1, d) / 864e5);
  if (c.rotation === "weekend") { const wd = new Date(dn * 864e5).getUTCDay(); if (wd !== 0 && wd !== 6 && wd !== 5) return null; return EVENTS[order[Math.floor(dn / 7) % order.length]]; }
  return EVENTS[order[dn % order.length]];
}
/* Vilken befintlig bana eventet spelar i dag (bara redan exploitgranskade kampanjbanor, ★-nivå, deras egna frön). */
function eventCourse(day, ev, levelData) {
  const pool = [];
  for (const w of levelData.worlds || Object.keys(levelData.byWorld)) {
    const wid = typeof w === "string" ? w : w.id, W = levelData.byWorld[wid]; if (!W) continue;
    W.levels.forEach((L, i) => { const t = L.tiers[0]; const wind = t.familyPlan.filter(f => f === "wind" || f === "gust").length;
      if (i < 4 || i > 30 || (wid !== "meadow" && wid !== "tropic")) return; if (ev.id !== "storm" || wind >= ev.minWind) pool.push({ level: W.start + i, world: wid, local: i + 1, wind, target: t.target, seed: t.seed }); });
  }
  if (!pool.length) return null;
  return pool[fnv(day + "#" + ev.id) % pool.length];
}
/* Mörkerflygning: ljuset måste nå minst lightAheadSec framåt vid banans högsta fart (reaktionsmarginal). */
function darkLightPx(maxSpeed) { const e = EVENTS.dark; return Math.max(e.minLightPx, Math.ceil(maxSpeed * e.lightAheadSec)); }

/* ---------- multiplayer: regler (transportoberoende) ---------- */
const MP = {
  MODES: [
    { id: "race", sv: "PvP-race 1 mot 1", desc: "Samma bana – den som kommer längst vinner", players: 2, net: "p2p" },
    { id: "duo", sv: "Duo (samarbete)", desc: "Klarar en av er banan kommer kompisen tillbaka på nästa", players: 2, net: "p2p" },
    { id: "hcrace", sv: "Hardcore-race", desc: "Samma bansekvens, ett liv – längst vinner", players: 2, net: "p2p" },
    { id: "duohc", sv: "Duo-hardcore", desc: "Hardcore-resan tillsammans – kraschar båda börjar ni om", players: 2, net: "p2p" },
    { id: "ghost", sv: "Spökrace", desc: "Flyg mot din egen eller en kompis bästa runda", players: 1, net: "none" },
    { id: "rescue", sv: "Duo online med räddning", desc: "En räddning per runda (serverfas)", players: 2, net: "server" },
    { id: "lbs", sv: "Sista fågeln kvar", desc: "10–20 spelare på samma bana (serverfas)", players: 20, net: "server" },
    { id: "relay", sv: "Stafett i lag", desc: "Lag turas om på samma bana (serverfas)", players: 8, net: "server" }
  ],
  PROTO: 1, STATE_EVERY: 6, INPUT_EVERY: 60, INTERP_TICKS: 18
};
function raceJudge(a, b) { // {passed, ticks, crashed}: längst vinner; lika ⇒ den som överlevde längst; annars oavgjort
  if ((a.passed | 0) !== (b.passed | 0)) return (a.passed | 0) > (b.passed | 0) ? "a" : "b";
  if (!!a.crashed !== !!b.crashed) return a.crashed ? "b" : "a";
  if ((a.ticks | 0) !== (b.ticks | 0)) return (a.ticks | 0) > (b.ticks | 0) ? "a" : "b";
  return "draw";
}
/* Duo på en bana: klarar minst en ⇒ banan klar, döda partners kommer tillbaka; båda kraschar ⇒ omstart. */
function duoLevel(results) { const ids = Object.keys(results); const any = ids.some(k => results[k] === "clear"); return { cleared: any, restart: !any, revive: any ? ids.filter(k => results[k] !== "clear") : [] }; }
/* Spöke: interpolera motståndarens tillstånd vid tick t (buffer sorterad på t). */
function ghostAt(buf, t) {
  if (!buf.length) return null;
  if (t <= buf[0].t) return Object.assign({}, buf[0], { extrap: false });
  for (let i = 1; i < buf.length; i++) if (buf[i].t >= t) { const a = buf[i - 1], b = buf[i], k = (t - a.t) / Math.max(1, b.t - a.t);
    return { t, y: a.y + (b.y - a.y) * k, camX: a.camX + (b.camX - a.camX) * k, score: a.score, alive: a.alive && b.alive, extrap: false }; }
  const l = buf[buf.length - 1], dt = Math.min(24, t - l.t); // max 0,2 s extrapolering, sedan fryses spöket
  return { t, y: l.y + (l.vy || 0) * dt / 120, camX: l.camX + (l.speed || 0) * dt / 120, score: l.score, alive: l.alive, extrap: true, stale: t - l.t > 24 };
}
/* ---------- Lobby före match (Martin t351u) ----------
   Alla trycker REDO ⇒ gemensam 3-2-1 från en delad starttid. 30 s-klocka startar när första spelaren är redo.
   Kompisar (duo/vänner): de som inte är redo puffas, värden kan starta ändå eller sparka.
   Okända (PvP via server, senare): den som inte är redo tas bort, de redo går tillbaka till kön. */
const LOBBY = { READY_MS: 30000, COUNTDOWN_MS: 3000, MIN_PLAYERS: 2 };
function lobbyStatus(L, now, cfg) {
  const c = Object.assign({}, LOBBY, cfg || {}), P = L.players || [];
  const present = P.filter(p => !p.gone);
  if (present.length < c.MIN_PLAYERS) return { phase: "waiting", missing: P.filter(p => p.gone).map(p => p.id) };
  if (present.every(p => p.ready)) return { phase: "go" };
  if (L.firstReadyAt == null) return { phase: "idle" };
  const left = c.READY_MS - (now - L.firstReadyAt);
  if (left > 0) return { phase: "timer", leftMs: left };
  const unready = present.filter(p => !p.ready).map(p => p.id), ready = present.filter(p => p.ready).map(p => p.id);
  if (L.kind === "strangers") return { phase: "remove", remove: unready, requeue: ready };
  return { phase: "nudge", unready, hostCanStart: true, hostCanKick: true };
}
function encodeMsg(type, body) { return JSON.stringify(Object.assign({ p: MP.PROTO, k: type }, body || {})); }
function decodeMsg(s) { try { const m = JSON.parse(s); return m && m.p === MP.PROTO && typeof m.k === "string" ? m : null; } catch (e) { return null; } }

/* ---------- servervägar (beslutsunderlag; inget köps eller driftsätts) ---------- */
const SERVER_OPTIONS = [
  { id: "p2p-qr", sv: "Wifi/QR peer-to-peer (nu)", costSekMonth: [0, 0], note: "Ingen server. Fungerar bäst på samma wifi; ibland över internet via gratis publik STUN." },
  { id: "serverless", sv: "Serverlös topplista + validering (t.ex. Cloudflare Workers/Durable Objects eller Supabase)", costSekMonth: [0, 300], note: "Topplistor, inputlogg-validering i kö, fjärrkonfig. Realtids-PvP via WebRTC-signalering." },
  { id: "vps", sv: "Egen VPS (t.ex. Hetzner/Fly.io) med Node + headless-validering", costSekMonth: [60, 400], note: "Full kontroll; matchmaking + signalering + validering i samma tjänst." },
  { id: "turn", sv: "TURN-relä för mobilnät (t.ex. Twilio/Cloudflare Calls eller egen coturn)", costSekMonth: [0, 500], note: "Behövs för ~10–20 % av anslutningarna bakom strikt NAT; kostar per GB." },
  { id: "managed-mp", sv: "Färdig spelbackend (t.ex. Nakama/Heroic Cloud, PlayFab, Photon)", costSekMonth: [0, 4000], note: "Matchmaking, vänner, klubbar, topplistor; gratisnivåer finns, pris växer med samtidiga spelare." }
];

const API = { VERSION, stockholmDay, isoWeek, fnv, SEEDS, BOARDS, SCOPES, TEAMS, seasonOf, periodKey, boardKey, SCORE, precisionGrade, points, cmpEntry, makeBoard,
  LOG, sanity, SEASON, seasonIndex, seasonRange, seasonWeeks, dayNum, dayStr, GUARD, runStartMs, runDay, metronome, sanityContext, makeGuard, logHash, sanityChain, hcCourse, HC, hcNew, hcClear, hcCrash, hcMemberCrash, hcChoose, hcMemberMilestones, RANK, rankOf, rankMatch, seasonReset,
  EVENTS, DEFAULT_REMOTE, validateRemote, activeEvent, eventCourse, darkLightPx, MP, LOBBY, lobbyStatus, raceJudge, duoLevel, ghostAt, encodeMsg, decodeMsg, SERVER_OPTIONS };
root.DWModesCore = API;
if (typeof module === "object" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
