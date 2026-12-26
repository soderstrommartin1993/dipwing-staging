/* ============================================================
   DIPWING — src/quests-profile.js · Quests + spelarprofil (Martin t329u). BAKOM FLAGGA ?qp=1.
   Logik, data och sparning. Ingen DOM här (UI = src/game/46-qp-ui.js, stil = src/qp-styles.js).
   - Flagga av (standard): modulen definierar bara window.QP. Inget läses/skrivs, inga hookar gör något.
   - Egen versionerad sparnyckel pfb_qp_v1 (+ backup). Huvudsparfilen pfb_save_v2 skrivs ALDRIG direkt;
     Coins går via SaveV2.earnCoins (idempotent tx "qp:…"), pass-XP via MONET.addSeasonXp.
   - Dagsgräns Europe/Stockholm. Deterministisk generator: samma dag + samma upplåsta världar ⇒ samma quests.
   - Anti-farm: progress räknas bara när en runda tar slut och bara för kvalificerande rundor
     (≥ 5 passerade hinder eller klarad bana). Inga quests av typen "dö 10 gånger", "spela N rundor", "flaxa N gånger".
   - Allt är kosmetiskt. Inga fördelar i spelet. Ekonomi 3.1: dag 3×15 C, vecka 300 C-ekv (se BUDGET).
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_qp_v1", BACKUP = "pfb_qp_v1_backup", FLAG_KEY = "pfb_qp_flag";
const CURRENT_V = 1;
const MIN_QUAL_OBS = 5;
const WORLDS = ["meadow", "tropic", "sunset", "winter", "magic"];
const WORLD_SV = { meadow: "Sommaräng", tropic: "Tropik", sunset: "Solnedgång", winter: "Vinter", magic: "Magi" };
const LEVELS_PER_WORLD = 40;

function flagOn() {
  try {
    const q = new URLSearchParams(location.search).get("qp");
    if (q === "1") return true;
    if (q === "0") return false;
    const raw = window.SafeStorage ? SafeStorage.get(FLAG_KEY) : localStorage.getItem(FLAG_KEY);
    return raw === "1";
  } catch (e) { return false; }
}
const ENABLED = flagOn();

/* ---------- clock (injectable) + Europe/Stockholm day ---------- */
let _now = null;
function now() { return _now == null ? Date.now() : _now; }
function setNow(ms) { _now = ms == null ? null : Number(ms); }
function lastSunday(y, m) { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; }
function stockholmOffsetH(ms) { // EU rule: CEST from last Sunday of March 01:00 UTC to last Sunday of October 01:00 UTC
  const y = new Date(ms).getUTCFullYear();
  const a = lastSunday(y, 2).getTime() + 3600e3, b = lastSunday(y, 9).getTime() + 3600e3;
  return ms >= a && ms < b ? 2 : 1;
}
function stockholmDay(ms) {
  const t = ms == null ? now() : ms;
  try {
    const s = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  } catch (e) {}
  return new Date(t + stockholmOffsetH(t) * 3600e3).toISOString().slice(0, 10);
}
function isoWeek(day) {
  const d = new Date(day + "T12:00:00Z"), wd = d.getUTCDay() || 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - wd));
  const y = thu.getUTCFullYear(), jan1 = Date.UTC(y, 0, 1);
  return y + "-W" + String(Math.ceil(((thu - jan1) / 86400000 + 1) / 7)).padStart(2, "0");
}
function hash32(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return h >>> 0; }

/* ---------- budget (Economy 3.1, /workspace/dipwing-econ4/coin_sources.json) ---------- */
const BUDGET = Object.freeze({
  dailyCoins: [35, 45, 70],           // quests.daily (unified 3-goal card)
  weeklyCoinsEq: 300,                 // quests.weekly (120 C + 105 C + Fjäderkista ≈ 75 C-ekv)
  chestCoinEq: Object.freeze({ fjader: 75, silver: 60, guld: 0, mastar: 0 }), // item_share × filler-C (econ-proto params.json)
  passXpPerDay: 60,                   // seglarpasset.xp_per_quest_day (dag 15+15+10 + passquests 2×70/vecka)
  planPerActiveDay: Object.freeze({ Casual: 51.43, Normal: 87.86, Aktiv: 87.86, Veteran: 87.86 })
});

/* ---------- quest templates ----------
   ev: pass (hinder), wpass (hinder i viss värld), clear (klarad bana, ej fortsatt), star2/star3 (klarad på ★★/★★★),
   creeps (kryp), coins (ban-Coins), daily (klarad Dagens bana), endless (poäng i EN Oändligt-runda, max-typ),
   evclear (klarad event-utmaning). Alla kräver att man faktiskt flyger igenom hinder. */
const T = (id, ev, target, sv, extra) => Object.freeze(Object.assign({ id, ev, target, sv }, extra || {}));
const DAILY = Object.freeze({
  easy: Object.freeze([T("d_pass20", "pass", 20, "Flyg igenom {n} hinder"), T("d_clear1", "clear", 1, "Klara en bana"),
    T("d_creeps15", "creeps", 15, "Samla {n} kryp"), T("d_coins6", "coins", 6, "Plocka {n} ban-Coins")]),
  medium: Object.freeze([T("d_pass60", "pass", 60, "Flyg igenom {n} hinder"), T("d_clear2", "clear", 2, "Klara {n} banor"),
    T("d_creeps40", "creeps", 40, "Samla {n} kryp"), T("d_coins15", "coins", 15, "Plocka {n} ban-Coins"),
    T("d_wpass40", "wpass", 40, "Flyg igenom {n} hinder i {w}", { world: true }), T("d_daily1", "daily", 1, "Klara Dagens bana"),
    T("d_star2_1", "star2", 1, "Klara en bana på ★★")]),
  hard: Object.freeze([T("d_pass150", "pass", 150, "Flyg igenom {n} hinder"), T("d_clear5", "clear", 5, "Klara {n} banor"),
    T("d_creeps120", "creeps", 120, "Samla {n} kryp"), T("d_endless40", "endless", 40, "Nå {n} poäng i en Oändligt-runda"),
    T("d_star3_1", "star3", 1, "Klara en bana på ★★★"), T("d_star2_3", "star2", 3, "Klara {n} banor på ★★")])
});
const DAILY_REWARD = Object.freeze({ easy: { coins: 35, xp: 15 }, medium: { coins: 45, xp: 15 }, hard: { coins: 70, xp: 10 } });
const WEEKLY = Object.freeze({
  a: Object.freeze([T("w_pass500", "pass", 500, "Flyg igenom {n} hinder"), T("w_clear10", "clear", 10, "Klara {n} banor"), T("w_creeps250", "creeps", 250, "Samla {n} kryp")]),
  b: Object.freeze([T("w_pass1200", "pass", 1200, "Flyg igenom {n} hinder"), T("w_clear25", "clear", 25, "Klara {n} banor"),
    T("w_daily4", "daily", 4, "Klara Dagens bana {n} gånger"), T("w_creeps600", "creeps", 600, "Samla {n} kryp")]),
  c: Object.freeze([T("w_pass1800", "pass", 1800, "Flyg igenom {n} hinder"), T("w_star2_10", "star2", 10, "Klara {n} banor på ★★"),
    T("w_star3_4", "star3", 4, "Klara {n} banor på ★★★"), T("w_clear35", "clear", 35, "Klara {n} banor")])
});
const WEEKLY_REWARD = Object.freeze({ a: { coins: 120 }, b: { coins: 105 }, c: { chest: "fjader" } });
const PASS = Object.freeze([T("p_wclear3", "clear", 3, "Klara {n} banor i {w}", { world: true }), T("p_pass300", "pass", 300, "Flyg igenom {n} hinder"),
  T("p_creeps100", "creeps", 100, "Samla {n} kryp"), T("p_daily2", "daily", 2, "Klara Dagens bana {n} gånger"), T("p_coins30", "coins", 30, "Plocka {n} ban-Coins")]);
const PASS_REWARD = Object.freeze([{ xp: 70 }, { xp: 70, kryp: "gyllene" }]);
/* Event quests: only during the event window (src/events.js dates). Cosmetic rewards only, 0 Coins. */
const EVENT_Q = Object.freeze({
  jul: Object.freeze([T("e_jul_wpass", "wpass", 300, "Flyg igenom {n} hinder i Vinter", { worldId: "winter", reward: { avatar: "av_jul" } }),
    T("e_jul_ev", "evclear", 2, "Klara {n} jul-utmaningar", { reward: { title: "t_julstjarna" } }),
    T("e_jul_creeps", "creeps", 150, "Samla {n} kryp i juletid", { reward: { frame: "fr_jul" } })]),
  halloween: Object.freeze([T("e_hw_wpass", "wpass", 300, "Flyg igenom {n} hinder i Solnedgång", { worldId: "sunset", reward: { avatar: "av_halloween" } }),
    T("e_hw_ev", "evclear", 2, "Klara {n} halloween-utmaningar", { reward: { title: "t_pumpa" } }),
    T("e_hw_creeps", "creeps", 150, "Samla {n} kryp i skymningen", { reward: { banner: "bn_halloween" } })]),
  sommar: Object.freeze([T("e_so_wpass", "wpass", 300, "Flyg igenom {n} hinder i Sommaräng", { worldId: "meadow", reward: { avatar: "av_sommar" } }),
    T("e_so_clear", "clear", 8, "Klara {n} banor i midsommartid", { reward: { title: "t_midsommar" } })])
});
const EVENT_WINDOWS = Object.freeze({ jul: ["12-01", "01-06"], halloween: ["10-20", "11-03"], sommar: ["06-18", "08-15"] });

/* ---------- profile catalogue ---------- */
const TITLES = Object.freeze([
  ["t_ny", "Ny seglare", "start"], ["t_tornisvan", "Tornisvän", "start"],
  ["t_hinder_g", "Hinderjägare"], ["t_hinder_m", "Stormjägare"], ["t_banor_g", "Banvandrare"], ["t_banor_m", "Banlegend"],
  ["t_stjarnor_g", "Stjärnsamlare"], ["t_stjarnor_m", "Stjärnfurste"], ["t_kryp_g", "Krypvän"], ["t_kryp_m", "Eldflugevän"],
  ["t_varldar_g", "Världsresenär"], ["t_varldar_m", "Himlavandrare"], ["t_oandligt_g", "Oändlighetsflygare"], ["t_oandligt_m", "Evighetsseglare"],
  ["t_dagens_g", "Dagsflygare"], ["t_dagens_m", "Dagens hjälte"], ["t_uppdrag_g", "Uppdragsflygare"], ["t_uppdrag_m", "Uppdragsmästare"],
  ["t_trogen_g", "Trogen seglare"], ["t_trogen_m", "Seglarveteran"], ["t_felfri_g", "Felfri"], ["t_felfri_m", "Precisionsseglare"],
  ["t_julstjarna", "Julstjärna", "event"], ["t_pumpa", "Pumpaflygare", "event"], ["t_midsommar", "Midsommarsvala", "event"],
  ["t_vag_1", "Vägfarare", "flygvagen"], ["t_vag_10", "Långflygare", "flygvagen"], ["t_vag_25", "Horisontjägare", "flygvagen"], ["t_vag_50", "Flygvägens legend", "flygvagen"]
].map(([id, sv, src]) => Object.freeze({ id, sv, src: src || "bedrift" })));
const BIRD_AVATARS = ["tornis", "ang", "glod", "frost", "natt", "guld", "lagoon", "neon", "kosmos", "solglimt", "havsbris", "atelier", "stjarnseglare"];
const BIRD_SV = { tornis: "Tornis", ang: "Äng", glod: "Glöd", frost: "Frost", natt: "Natt", guld: "Guld-Tornis", lagoon: "Lagun", neon: "Neon", kosmos: "Kosmos", solglimt: "Solglimt", havsbris: "Havsbris", atelier: "Ateljé", stjarnseglare: "Stjärnseglare" };
const KRYP_AVATARS = [["gnat", "Knott", "#a8f5dc"], ["water-midge", "Sjömygg", "#b2f2e4"], ["neon-midge", "Neonmygg", "#ffd4ce"], ["snow-flea", "Snölopper", "#d6ecff"], ["star-plankton", "Stjärnplankton", "#d4f3ff"]];
const AVATARS = Object.freeze([].concat(
  BIRD_AVATARS.map(b => Object.freeze({ id: "av_" + b, kind: "bird", bird: b, sv: BIRD_SV[b], how: b === "tornis" ? "Från start" : "Äg fågeln" })),
  KRYP_AVATARS.map(([s, sv, col]) => Object.freeze({ id: "av_kryp_" + s, kind: "kryp", species: s, sv, col, how: "Samla 25 " + sv.toLowerCase() })),
  [["jul", "Julstjärna", "#E8434B"], ["halloween", "Pumpa", "#FF8A2A"], ["sommar", "Midsommarsol", "#FFD94A"]]
    .map(([e, sv, col]) => Object.freeze({ id: "av_" + e, kind: "event", event: e, sv, col, how: "Eventquest" }))
));
/* event ladders (src/event-collect.js, only with the collect flag): frames + badges the reward ladders hand out */
const EVC = slot => { try { const D = window.DW_COLLECT; return D && D.flagOn() ? D.CATALOG.cat[slot].map(d => Object.freeze({ id: d.id, sv: d.sv, col: d.col })) : []; } catch (e) { return []; } };
const EMBLEMS_EXTRA = Object.freeze([["em_vag_brons", "Flygvägen brons", "#B9773C"], ["em_vag_silver", "Flygvägen silver", "#E6ECF5"], ["em_vag_guld", "Flygvägen guld", "#FFD24A"]]
  .map(([id, sv, col]) => Object.freeze({ id, sv, col })).concat(EVC("emblem")));
const PET_AVATARS_PLANNED = Object.freeze(["seglarunge", "ugglunge", "molntuss"]); // husdjursströmmen (stor-kryp-pets, t363u) – visas låsta "kommer"
const FRAMES = Object.freeze([["fr_std", "Standard", "#C9D6FF"], ["fr_brons", "Brons", "#C98A4B"], ["fr_silver", "Silver", "#D6DEE8"],
  ["fr_guld", "Guld", "#F2C14E"], ["fr_mastare", "Mästare", "#FF6B4A"], ["fr_jul", "Jul", "#E8434B"],
  ["fr_vag_brons", "Flygväg brons", "#B9773C"], ["fr_vag_silver", "Flygväg silver", "#E6ECF5"], ["fr_vag_guld", "Flygväg guld", "#FFD24A"]].map(([id, sv, col]) => Object.freeze({ id, sv, col })).concat(EVC("frame")));
const BANNERS = Object.freeze([["bn_meadow", "Sommaräng", "#7CC66A", "#2E7D4F"], ["bn_tropic", "Tropik", "#33C1B1", "#0E6C78"], ["bn_sunset", "Solnedgång", "#FF9A5A", "#7A2E6A"],
  ["bn_winter", "Vinter", "#BFE6FF", "#3C628F"], ["bn_magic", "Magi", "#B47FE8", "#2C1A55"], ["bn_natt", "Natthimmel", "#2E3778", "#090B22"], ["bn_halloween", "Halloween", "#FF8A2A", "#2A1438"]]
  .map(([id, sv, a, b]) => Object.freeze({ id, sv, a, b })));
/* Bedrifter: 10 spår × brons/silver/guld/mästare = 40. Belöningar: kosmetik + en Guld-/Mästarkista per spår (livstid, 0 Coins-ekv filler). */
const TIERS = ["brons", "silver", "guld", "mastare"];
const TIER_SV = { brons: "Brons", silver: "Silver", guld: "Guld", mastare: "Mästare" };
const TRACKS = Object.freeze([
  ["hinder", "Hinderjägare", "Flyg igenom hinder", "obstacles", [250, 1000, 5000, 20000]],
  ["banor", "Banvandrare", "Klara olika banor", "levels", [10, 50, 120, 200]],
  ["stjarnor", "Stjärnsamlare", "Samla stjärnor på banorna", "stars", [30, 150, 400, 600]],
  ["kryp", "Krypvän", "Samla kryp", "creeps", [100, 500, 2000, 8000]],
  ["varldar", "Världsresenär", "Klara alla banor i en värld", "worlds", [1, 2, 4, 5]],
  ["oandligt", "Oändlig", "Bästa poäng i Oändligt", "endless", [25, 50, 100, 150]],
  ["dagens", "Dagens bana", "Klara Dagens bana", "daily", [3, 10, 30, 100]],
  ["uppdrag", "Uppdragsflygare", "Slutför quests", "quests", [10, 50, 150, 400]],
  ["trogen", "Trogen seglare", "Dagar med minst en riktig runda", "activeDays", [3, 14, 45, 120]],
  ["felfri", "Felfri", "Banor klarade på ★★★", "star3", [5, 25, 75, 200]]
].map(([id, sv, desc, stat, th]) => Object.freeze({ id, sv, desc, stat, th: Object.freeze(th) })));
const SILVER_REWARD = { banor: { banner: "bn_tropic" }, stjarnor: { banner: "bn_sunset" }, varldar: { banner: "bn_natt" }, oandligt: { banner: "bn_magic" }, dagens: { banner: "bn_winter" } };
const ACHIEVEMENTS = Object.freeze([].concat(...TRACKS.map(tr => TIERS.map((tier, i) => {
  const reward = {};
  if (tier === "silver" && SILVER_REWARD[tr.id]) Object.assign(reward, SILVER_REWARD[tr.id]);
  if (tier === "guld") { reward.title = "t_" + tr.id + "_g"; reward.chest = "guld"; }
  if (tier === "mastare") { reward.title = "t_" + tr.id + "_m"; reward.chest = "mastar"; }
  return Object.freeze({ id: tr.id + "_" + tier, track: tr.id, tier, idx: i, target: tr.th[i], stat: tr.stat, sv: tr.sv + " · " + TIER_SV[tier], reward: Object.freeze(reward) });
}))));

/* ---------- Flygvägen (trophy road): finite Coins part + ENDLESS cosmetic part (Martin, steering 2026-12-05) ----------
   Finite part = Economy 3.1 "flygvagen.total_coins" 14 000 C, paid by the Flygvägen system itself (today MONET.ROAD), NOT by QP.
   Past its end (FINITE_END clears) the road continues forever: every ENDLESS_STEP clears = one endless level.
   Endless levels give titles / frames / emblems only — never Coins, F, chests or XP. Shown on the profile. */
const FLYGVAGEN = Object.freeze({ finiteCoins: 14000, finiteEnd: 200, endlessStep: 25, metric: "clears",
  endless: Object.freeze([
    [1, { title: "t_vag_1" }], [3, { emblem: "em_vag_brons" }], [5, { frame: "fr_vag_brons" }], [10, { title: "t_vag_10" }],
    [15, { frame: "fr_vag_silver" }], [20, { emblem: "em_vag_silver" }], [25, { title: "t_vag_25" }], [30, { frame: "fr_vag_guld" }],
    [40, { emblem: "em_vag_guld" }], [50, { title: "t_vag_50" }]
  ].map(([lv, rw]) => Object.freeze({ lv, reward: Object.freeze(rw) }))) });
function flygvagenView(clears) {
  const c = int0(clears), F = FLYGVAGEN, past = Math.max(0, c - F.finiteEnd);
  const level = c >= F.finiteEnd ? Math.floor(past / F.endlessStep) : 0;
  const next = F.endless.find(e => e.lv > level) || null;
  // beyond the last listed reward the road keeps counting; every 25th endless level repeats a cosmetic "stjärnsteg" badge (no new items)
  return { clears: c, finiteEnd: F.finiteEnd, finiteDone: c >= F.finiteEnd, endlessLevel: level,
    toNext: c >= F.finiteEnd ? F.endlessStep - (past % F.endlessStep) : F.finiteEnd - c, nextReward: next };
}
/* ---------- player name: local, profanity-safe, no PII ---------- */
const BAD = ["fan", "javla", "jaevla", "helvete", "fitta", "kuk", "hora", "horunge", "knull", "bog", "neger", "nigg", "fuck", "shit", "bitch", "cunt", "dick",
  "cock", "pussy", "whore", "slut", "nazi", "hitler", "rape", "porn", "porr", "sex", "anal", "piss", "fag", "retard", "mongo", "cp", "kys", "satan", "idiot", "hore", "jävla"];
const BAD_EXACT = new Set(["fan", "bog", "cp", "kys", "sex", "anal", "kuk", "hora", "hore", "fag", "rape", "slut"]); // short words: only flag as whole token
function normName(s) {
  return String(s).toLowerCase().replace(/[0@4]/g, m => ({ "0": "o", "@": "a", "4": "a" })[m]).replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
    .replace(/å/g, "a").replace(/[äæ]/g, "a").replace(/[öø]/g, "o").replace(/é/g, "e");
}
function validateName(raw) {
  const s = String(raw == null ? "" : raw).normalize("NFC").replace(/\s+/g, " ").trim();
  if (s.length < 3 || s.length > 16) return { ok: false, reason: "length" };
  if (!/^[A-Za-zÅÄÖåäöÉéÜüÆæØø0-9 _-]+$/.test(s)) return { ok: false, reason: "chars" };
  if ((s.match(/\d/g) || []).length >= 5) return { ok: false, reason: "pii" }; // telefon-/personnummer
  if (/(https?|www|\.com|\.se|@)/i.test(s)) return { ok: false, reason: "pii" };
  const n = normName(s), squash = n.replace(/[^a-z]/g, ""), toks = n.split(/[^a-z]+/).filter(Boolean);
  for (const w of BAD) {
    const wn = normName(w).replace(/[^a-z]/g, "");
    if (BAD_EXACT.has(wn) ? toks.includes(wn) : squash.includes(wn)) return { ok: false, reason: "word" };
  }
  return { ok: true, name: s };
}

/* ---------- adapters (wallet / season XP / game reads); tests may replace ---------- */
const adapters = {
  earnCoins(amount, tx) { try { return window.SaveV2 && SaveV2.earnCoins ? SaveV2.earnCoins(amount, tx, "quest") : { ok: false }; } catch (e) { return { ok: false }; } },
  addXp(n) { try { return window.MONET && MONET.addSeasonXp ? MONET.addSeasonXp(n) : { ok: false }; } catch (e) { return { ok: false }; } },
  ownedBirds() { try { return window.SaveV2 ? SaveV2.ownedBirds() : ["tornis"]; } catch (e) { return ["tornis"]; } },
  unlockedWorlds() {
    try { const u = window.SaveV2 ? (SaveV2.get("unlocked") | 0) : 1; return WORLDS.filter((w, i) => u >= i * LEVELS_PER_WORLD + 1); } catch (e) { return ["meadow"]; }
  },
  gameStats() { return readGameStats(); },
  roadClears() { try { return window.MONET && MONET.load ? (MONET.load().road.clears | 0) : null; } catch (e) { return null; } }
};
function setAdapters(o) { Object.assign(adapters, o || {}); }

function readGameStats() { // retro stats from existing systems (read-only)
  const out = { levels: 0, stars: 0, star3: 0, worlds: 0, endless: 0, creeps: 0, creepSpecies: {}, daily: 0, bestScore: 0 };
  try {
    const SV = window.SaveV2;
    if (SV) {
      const c = SV.get("cleared") || {}, cs = SV.get("clearedSky") || {};
      const set = new Set(Object.keys(c).filter(k => c[k]).concat(Object.keys(cs).filter(k => cs[k])));
      out.levels = set.size;
      out.endless = Math.max(SV.getEndlessBest ? (SV.getEndlessBest("classic") | 0) : 0, SV.getEndlessBest ? (SV.getEndlessBest("sky") | 0) : 0);
      const best = SV.get("best") || {}; out.bestScore = Math.max(out.endless, ...Object.values(best).map(x => x | 0), 0);
      for (let wi = 0; wi < WORLDS.length; wi++) {
        let all = true;
        for (let l = 1; l <= LEVELS_PER_WORLD; l++) {
          const g = window.DipwingStars && DipwingStars.getLevel ? DipwingStars.getLevel(WORLDS[wi], l) : null;
          const cl = g ? g.cleared : {};
          const n = (cl[1] ? 1 : 0) + (cl[2] ? 1 : 0) + (cl[3] ? 1 : 0);
          out.stars += n; if (cl[3]) out.star3++;
          if (!set.has(String(wi * LEVELS_PER_WORLD + l)) && !cl[1]) all = false;
        }
        if (all) out.worlds++;
      }
    }
  } catch (e) {}
  try { const col = window.Creeps && Creeps.collection ? Creeps.collection() : null; if (col) { out.creeps = col.total | 0; out.creepSpecies = col.bySpecies || {}; } } catch (e) {}
  try { const raw = window.SafeStorage ? SafeStorage.get("pfb_daily_v1") : null; const d = raw ? JSON.parse(raw) : null;
    if (d && d.days) out.daily = Object.values(d.days).filter(x => x && x.cleared).length; } catch (e) {}
  return out;
}

/* ---------- generator (pure, deterministic) ---------- */
function inst(tpl, kind, slot, ctx, seed, reward) {
  const q = { id: kind + ":" + slot + ":" + tpl.id, tpl: tpl.id, kind, slot, ev: tpl.ev, target: tpl.target, prog: 0, done: false, paid: false, reward: Object.assign({}, reward || tpl.reward || {}) };
  if (tpl.world) { const ws = (ctx && ctx.worlds && ctx.worlds.length) ? ctx.worlds : ["meadow"]; q.world = ws[hash32(seed + ":w:" + tpl.id) % ws.length]; }
  if (tpl.worldId) q.world = tpl.worldId;
  return q;
}
function pick(list, seed, exclude) {
  const pool = list.filter(t => !(exclude || []).includes(t.id));
  return pool.length ? pool[hash32(seed) % pool.length] : list[0];
}
function dailyQuests(day, ctx) {
  return ["easy", "medium", "hard"].map(tier => inst(pick(DAILY[tier], "qp-daily:" + day + ":" + tier), "d", tier, ctx, "qp-daily:" + day, DAILY_REWARD[tier]));
}
function rerollQuest(day, tier, current, ctx, n) { // same tier only ⇒ the budget and difficulty stay fixed
  const ex = (current || []).map(q => q.tpl);
  return inst(pick(DAILY[tier], "qp-reroll:" + day + ":" + tier + ":" + (n | 0), ex), "d", tier, ctx, "qp-reroll:" + day + ":" + (n | 0), DAILY_REWARD[tier]);
}
function weeklyQuests(week, ctx) { return ["a", "b", "c"].map(s => inst(pick(WEEKLY[s], "qp-week:" + week + ":" + s), "w", s, ctx, "qp-week:" + week, WEEKLY_REWARD[s])); }
function passQuests(week, ctx) {
  const a = pick(PASS, "qp-pass:" + week + ":0"), b = pick(PASS, "qp-pass:" + week + ":1", [a.id]);
  return [inst(a, "p", "0", ctx, "qp-pass:" + week, PASS_REWARD[0]), inst(b, "p", "1", ctx, "qp-pass:" + week, PASS_REWARD[1])];
}
function md(day) { return day.slice(5); }
function inWindow(day, w) { const x = md(day); return w[0] <= w[1] ? x >= w[0] && x <= w[1] : x >= w[0] || x <= w[1]; }
function eventFor(day) {
  try { // follow src/events.js when present (respects its on/off switches and ?event=)
    if (window.DW_EVENTS && typeof DW_EVENTS.active === "function") { const e = DW_EVENTS.active(new Date(day + "T12:00:00")); return e && EVENT_Q[e.id] ? e.id : null; }
    if (window.DW_EVENTS_DATA && DW_EVENTS_DATA.eventForDate) { const e = DW_EVENTS_DATA.eventForDate(new Date(day + "T12:00:00")); return e && EVENT_Q[e.id] ? e.id : null; }
  } catch (e) {}
  for (const id of ["jul", "halloween"]) if (inWindow(day, EVENT_WINDOWS[id])) return id; // sommar is off in events.js
  return null;
}
function eventQuests(evId, year) { return (EVENT_Q[evId] || []).map((t, i) => inst(t, "e", evId + year + "_" + i, null, "qp-ev:" + evId + year)); }

/* ---------- save doc ---------- */
function emptyDoc() {
  return { v: CURRENT_V, createdAt: null, lastDay: null, skew: false,
    daily: { day: null, list: [], rerolls: 0 }, weekly: { week: null, list: [] }, pass: { week: null, list: [] }, event: { key: null, list: [] },
    stats: { runs: 0, qualRuns: 0, obstacles: 0, creeps: 0, coinsPicked: 0, clears: 0, dailyClears: 0, questsDone: 0, activeDays: 0, lastActiveDay: null, bestRun: 0 },
    ach: {}, unlocked: { titles: ["t_ny", "t_tornisvan"], avatars: ["av_tornis"], frames: ["fr_std"], banners: ["bn_meadow"], emblems: [] },
    road: { endlessLevel: 0 },
    profile: { name: "", avatar: "av_tornis", title: "t_ny", frame: "fr_std", banner: "bn_meadow", emblem: null, favorites: ["tornis"] },
    chests: [], kryp: [], payouts: {}, seen: {} };
}
const arr = (x, max) => Array.isArray(x) ? x.slice(0, max || 200) : [];
const obj = x => (x && typeof x === "object" && !Array.isArray(x)) ? x : {};
const int0 = (x, max) => { const n = Math.floor(Number(x)); return Number.isFinite(n) && n > 0 ? Math.min(n, max || 1e9) : 0; };
function normQuest(q) {
  q = obj(q); if (typeof q.id !== "string") return null;
  return Object.assign({}, q, { target: Math.max(1, int0(q.target)), prog: int0(q.prog), done: !!q.done, paid: !!q.paid, reward: obj(q.reward) });
}
function normalize(d) { // keeps unknown fields (forward compatible), clamps known ones
  const e = emptyDoc(), out = Object.assign({}, d);
  out.v = Math.max(CURRENT_V, int0(d.v));
  for (const k of ["daily", "weekly", "pass", "event"]) { out[k] = Object.assign({}, e[k], obj(d[k])); out[k].list = arr(out[k].list, 8).map(normQuest).filter(Boolean); }
  out.daily.rerolls = int0(out.daily.rerolls, 9);
  out.stats = Object.assign({}, e.stats, obj(d.stats)); for (const k of Object.keys(e.stats)) if (k !== "lastActiveDay") out.stats[k] = int0(out.stats[k]);
  out.ach = Object.assign({}, obj(d.ach));
  out.unlocked = Object.assign({}, e.unlocked, obj(d.unlocked)); for (const k of Object.keys(e.unlocked)) out.unlocked[k] = Array.from(new Set(e.unlocked[k].concat(arr(out.unlocked[k]).filter(x => typeof x === "string"))));
  out.profile = Object.assign({}, e.profile, obj(d.profile)); out.profile.favorites = arr(out.profile.favorites, 3).filter(x => typeof x === "string");
  if (out.profile.name && !validateName(out.profile.name).ok) out.profile.name = "";
  out.road = Object.assign({}, e.road, obj(d.road)); out.road.endlessLevel = int0(out.road.endlessLevel, 100000);
  out.chests = arr(d.chests, 100); out.kryp = arr(d.kryp, 100); out.payouts = obj(d.payouts); out.seen = obj(d.seen);
  return out;
}
/* Versioned migrations. 0 = no qp doc yet (first activation): retro bedrifter from existing progress, no Coins. */
const MIGRATIONS = {
  0: d => { const e = emptyDoc(); e.createdAt = stockholmDay(); e.migratedFrom = 0; return Object.assign(e, obj(d), { v: 1 }); }
};
function migrateDoc(d) {
  let x = (d && typeof d === "object" && !Array.isArray(d)) ? Object.assign({}, d) : {};
  let v = int0(x.v);
  while (v < CURRENT_V) { const step = MIGRATIONS[v]; if (!step) throw new Error("qp: no migration from v" + v); x = step(x); v = int0(x.v); }
  return normalize(x); // v > CURRENT_V: accepted as-is, never lowered, unknown fields preserved
}
function rget(k) { try { return window.SafeStorage ? SafeStorage.get(k) : localStorage.getItem(k); } catch (e) { return null; } }
function rset(k, v) { try { return window.SafeStorage ? SafeStorage.set(k, v) : (localStorage.setItem(k, v), true); } catch (e) { return false; } }
let _doc = null;
function loadFrom(raw, backupRaw) {
  if (raw == null) return { doc: migrateDoc(null), via: "new" };
  try { return { doc: migrateDoc(JSON.parse(raw)), via: "doc" }; } catch (e) {}
  try { if (backupRaw != null) return { doc: migrateDoc(JSON.parse(backupRaw)), via: "backup" }; } catch (e) {}
  return { doc: migrateDoc(null), via: "reset" };
}
function load() {
  if (_doc) return _doc;
  const raw = rget(KEY), r = loadFrom(raw, rget(BACKUP));
  if (r.via === "backup" || r.via === "reset") { try { rset("pfb_qp_v1_corrupt", String(raw).slice(0, 20000)); } catch (e) {} }
  _doc = r.doc; _doc._via = r.via;
  if (r.via !== "doc") save();
  return _doc;
}
function save() {
  if (!_doc) return false;
  const prev = rget(KEY); if (prev != null) rset(BACKUP, prev);
  const copy = Object.assign({}, _doc); delete copy._via;
  return rset(KEY, JSON.stringify(copy));
}
function reset() { _doc = null; }

/* ---------- refresh: day/week rollover (clock-skew safe) ---------- */
function ctx() { return { worlds: adapters.unlockedWorlds() }; }
function refresh() {
  const d = load(), day = stockholmDay(), week = isoWeek(day);
  if (d.lastDay && day < d.lastDay) { d.skew = true; return d; } // clock rolled back: keep today's set, nothing regenerates
  d.skew = false;
  let ch = false;
  if (d.daily.day !== day) { d.daily = { day, list: dailyQuests(day, ctx()), rerolls: 0 }; ch = true; }
  if (d.weekly.week !== week) { d.weekly = { week, list: weeklyQuests(week, ctx()) }; d.pass = { week, list: passQuests(week, ctx()) }; ch = true; }
  const ev = eventFor(day), key = ev ? ev + ":" + (md(day) < "07-01" && ev === "jul" ? Number(day.slice(0, 4)) - 1 : day.slice(0, 4)) : null;
  if (d.event.key !== key) { d.event = { key, list: ev ? eventQuests(ev, key.split(":")[1]) : [] }; ch = true; }
  if (d.lastDay !== day) { d.lastDay = day; ch = true; }
  if (ch) save();
  evalAchievements(true);
  return d;
}
function allQuests(d) { return [].concat(d.daily.list, d.weekly.list, d.pass.list, d.event.list); }

/* ---------- progress (only at run end) ---------- */
let _acc = { runId: null, coins: 0 }, _mark = { runId: null, score: 0, creeps: 0 };
function acc(ev, n, runId) { if (!ENABLED && !_force) return; if (_acc.runId !== runId) _acc = { runId, coins: 0 }; if (ev === "collect") _acc.coins += int0(n, 1000); }
function takeAcc(runId) { const c = _acc.runId === runId ? _acc.coins : 0; _acc = { runId, coins: 0 }; return c; }
let _force = false; // tests: run the logic without the URL flag
function qualifies(r) { return !!r && (int0(r.obstacles) >= MIN_QUAL_OBS || (r.cleared && !r.continued)); }
/* r: {mode, world, cleared, tier, continued, sandbox, score, obstacles, creeps, coins} */
function onRunEnd(r) {
  if (!ENABLED && !_force) return { ok: false, reason: "off" };
  if (!r || r.sandbox || r.sim) return { ok: false, reason: "ignored" };
  const d = refresh();
  d.stats.runs++;
  if (!qualifies(r)) { save(); return { ok: true, qualified: false, progressed: 0 }; }
  const obs = int0(r.obstacles, 5000), creeps = int0(r.creeps, 5000), coins = int0(r.coins, 500);
  const clean = !r.continued, cleared = !!r.cleared && clean, tier = Math.max(1, Math.min(3, int0(r.tier) || 1));
  const s = d.stats; s.qualRuns++; s.obstacles += obs; s.creeps += creeps; s.coinsPicked += coins;
  if (cleared && r.mode !== "daily" && r.mode !== "event") s.clears++;
  if (cleared && r.mode === "daily") s.dailyClears++;
  if (clean) s.bestRun = Math.max(s.bestRun, int0(r.score, 1e6));
  if (s.lastActiveDay !== d.lastDay) { s.lastActiveDay = d.lastDay; s.activeDays++; }
  const advCleared = cleared && (r.mode === "adventure" || !r.mode || r.mode === "classic" || r.mode === "sky");
  const gain = q => {
    switch (q.ev) {
      case "pass": return obs;
      case "wpass": return r.world === q.world ? obs : 0;
      case "creeps": return creeps;
      case "coins": return coins;
      case "clear": return advCleared && (!q.world || q.world === r.world) ? 1 : 0;
      case "star2": return advCleared && tier >= 2 ? 1 : 0;
      case "star3": return advCleared && tier >= 3 ? 1 : 0;
      case "daily": return cleared && r.mode === "daily" ? 1 : 0;
      case "evclear": return cleared && r.mode === "event" ? 1 : 0;
      case "endless": return clean && r.mode === "endless" ? { max: int0(r.score, 1e6) } : 0;
      default: return 0;
    }
  };
  let progressed = 0;
  for (const q of allQuests(d)) {
    if (q.done) continue;
    const g = gain(q); if (!g) continue;
    const next = typeof g === "object" ? Math.max(q.prog, Math.min(q.target, g.max)) : Math.min(q.target, q.prog + g);
    if (next !== q.prog) { q.prog = next; progressed++; }
    if (q.prog >= q.target) q.done = true;
  }
  save(); evalAchievements(true);
  return { ok: true, qualified: true, progressed };
}
function reroll(slotTier) {
  const d = refresh();
  if (d.skew) return { ok: false, reason: "clock" };
  if (d.daily.rerolls >= 1) return { ok: false, reason: "used" };
  const i = d.daily.list.findIndex(q => q.slot === slotTier); if (i < 0) return { ok: false, reason: "missing" };
  const cur = d.daily.list[i]; if (cur.paid || cur.done) return { ok: false, reason: "done" };
  d.daily.list[i] = rerollQuest(d.daily.day, slotTier, d.daily.list, ctx(), d.daily.rerolls);
  d.daily.rerolls++; save();
  return { ok: true, quest: d.daily.list[i] };
}
function grantCosmetic(d, rw) {
  const add = (k, id) => { if (id && !d.unlocked[k].includes(id)) { d.unlocked[k].push(id); d.seen[k + ":" + id] = 0; } };
  add("titles", rw.title); add("avatars", rw.avatar); add("frames", rw.frame); add("banners", rw.banner); add("emblems", rw.emblem);
}
function periodOf(d, q) { return q.kind === "d" ? d.daily.day : (q.kind === "w" || q.kind === "p") ? d.weekly.week : d.event.key; }
function claim(id) {
  const d = refresh();
  const q = allQuests(d).find(x => x.id === id);
  if (!q) return { ok: false, reason: "missing" };
  if (q.paid) return { ok: false, reason: "claimed" };
  if (!q.done) return { ok: false, reason: "locked" };
  const per = periodOf(d, q), tx = "qp:" + per + ":" + q.id, rw = q.reward || {}, out = { ok: true, id, coins: 0, xp: 0 };
  if (rw.coins) { const r = adapters.earnCoins(rw.coins, tx + ":C"); if (!r || (!r.ok && !r.duplicate)) return { ok: false, reason: "wallet" }; out.coins = r.ok ? rw.coins : 0; }
  q.paid = true; d.stats.questsDone++;
  if (rw.xp) { const r = adapters.addXp(rw.xp); out.xp = r && r.added != null ? r.added : rw.xp; }
  if (rw.chest) { d.chests.push({ rarity: rw.chest, src: tx, at: stockholmDay() }); out.chest = rw.chest; }
  if (rw.kryp) { d.kryp.push({ id: rw.kryp, src: tx }); out.kryp = rw.kryp; }
  grantCosmetic(d, rw);
  const pday = d.lastDay; d.payouts[pday] = int0(d.payouts[pday]) + out.coins + (rw.chest ? BUDGET.chestCoinEq[rw.chest] || 0 : 0);
  const keys = Object.keys(d.payouts).sort(); while (keys.length > 120) delete d.payouts[keys.shift()];
  save(); evalAchievements(true);
  return out;
}

/* ---------- bedrifter ---------- */
function statValues() {
  const d = load(), g = adapters.gameStats() || {};
  return { obstacles: d.stats.obstacles, levels: g.levels | 0, stars: g.stars | 0, creeps: Math.max(g.creeps | 0, d.stats.creeps), worlds: g.worlds | 0,
    endless: Math.max(g.endless | 0, 0), daily: Math.max(g.daily | 0, d.stats.dailyClears), quests: d.stats.questsDone, activeDays: d.stats.activeDays, star3: g.star3 | 0,
    creepSpecies: g.creepSpecies || {}, bestScore: Math.max(g.bestScore | 0, d.stats.bestRun) };
}
function evalAchievements(silent) {
  const d = load(), v = statValues(), fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (d.ach[a.id]) continue;
    if ((v[a.stat] | 0) >= a.target) {
      d.ach[a.id] = stockholmDay(); fresh.push(a.id);
      grantCosmetic(d, a.reward);
      if (a.reward.chest) d.chests.push({ rarity: a.reward.chest, src: "ach:" + a.id, at: stockholmDay() });
    }
  }
  // frames: count tiers; avatars: owned birds + kryp species ≥ 25
  const cnt = t => ACHIEVEMENTS.filter(a => a.tier === t && d.ach[a.id]).length;
  const fr = [["fr_brons", cnt("brons") >= 5], ["fr_silver", cnt("silver") >= 5], ["fr_guld", cnt("guld") >= 5], ["fr_mastare", cnt("mastare") >= 3]];
  for (const [id, okk] of fr) if (okk && !d.unlocked.frames.includes(id)) { d.unlocked.frames.push(id); fresh.push(id); }
  for (const b of adapters.ownedBirds()) { const id = "av_" + b; if (AVATARS.some(a => a.id === id) && !d.unlocked.avatars.includes(id)) d.unlocked.avatars.push(id); }
  for (const [s] of KRYP_AVATARS) if ((v.creepSpecies[s] | 0) >= 25 && !d.unlocked.avatars.includes("av_kryp_" + s)) d.unlocked.avatars.push("av_kryp_" + s);
  const rc = roadClears(), fv = flygvagenView(rc);
  if (fv.endlessLevel > d.road.endlessLevel) d.road.endlessLevel = fv.endlessLevel;
  for (const e of FLYGVAGEN.endless) if (d.road.endlessLevel >= e.lv) { const k = Object.keys(e.reward)[0], id = e.reward[k], list = d.unlocked[k + "s"];
    if (list && !list.includes(id)) { grantCosmetic(d, e.reward); fresh.push(id); } }
  if (fresh.length || !silent) save();
  return fresh;
}
function roadClears() { const r = adapters.roadClears(); return r == null ? load().stats.clears : r; }
function achievementView() {
  const d = load(), v = statValues();
  return TRACKS.map(tr => {
    const tiers = ACHIEVEMENTS.filter(a => a.track === tr.id);
    const got = tiers.filter(a => d.ach[a.id]).length, next = tiers.find(a => !d.ach[a.id]);
    return { id: tr.id, sv: tr.sv, desc: tr.desc, value: v[tr.stat] | 0, got, tier: got ? TIERS[got - 1] : null, next: next ? { tier: next.tier, target: next.target } : null, tiers: tiers.map(a => ({ id: a.id, tier: a.tier, target: a.target, done: !!d.ach[a.id], reward: a.reward })) };
  });
}

/* ---------- profile ---------- */
function prestigeEarned() { // earned Guldfjädrar only (purchased currency_pack F never counts)
  try {
    const g = window.SaveV2 ? SaveV2.get("grants") || {} : {};
    let n = 0; for (const k of Object.keys(g)) if (k.indexOf("prestige:") === 0 && g[k] && g[k].source !== "currency_pack") n += int0(g[k].amount);
    if (g.retroPrestigeDetails && !g["prestige:retro"]) n += int0(g.retroPrestigeDetails.amount);
    return n;
  } catch (e) { return 0; }
}
function collectionPct() {
  try {
    const E = window.ECON; if (!E || !window.SaveV2) return 0;
    const birds = (E.BIRDS || []).filter(b => !b.legacy), cos = E.COSMETICS || {};
    let have = 0, total = 0;
    for (const b of birds) { total++; if (SaveV2.isOwned(b.id)) have++; }
    for (const slot of Object.keys(cos)) for (const c of cos[slot] || []) { total++; if (c.def || SaveV2.isCosOwned(slot, c.id)) have++; }
    return total ? Math.round(have / total * 100) : 0;
  } catch (e) { return 0; }
}
function profileView() {
  const d = load(), v = statValues();
  return { name: d.profile.name || "Seglare", hasName: !!d.profile.name, avatar: d.profile.avatar, title: d.profile.title, frame: d.profile.frame, banner: d.profile.banner,
    emblem: d.profile.emblem, favorites: d.profile.favorites.slice(0, 3), prestige: prestigeEarned(),
    stats: { bestScore: v.bestScore, stars: v.stars, collection: collectionPct(), runs: d.stats.runs, kryp: v.creeps, levels: v.levels, quests: d.stats.questsDone },
    road: flygvagenView(roadClears()),
    achievements: ACHIEVEMENTS.filter(a => d.ach[a.id]).length, achievementsTotal: ACHIEVEMENTS.length, unlocked: JSON.parse(JSON.stringify(d.unlocked)) };
}
function setProfile(field, value) {
  const d = load(), p = d.profile;
  if (field === "name") { const r = validateName(value); if (!r.ok) return r; p.name = r.name; save(); return { ok: true }; }
  const map = { avatar: "avatars", title: "titles", frame: "frames", banner: "banners" };
  if (map[field]) { if (!d.unlocked[map[field]].includes(value)) return { ok: false, reason: "locked" }; p[field] = value; save(); return { ok: true }; }
  if (field === "emblem") { if (value !== null && !TRACKS.some(t => t.id === value && d.ach[t.id + "_brons"]) && !d.unlocked.emblems.includes(value)) return { ok: false, reason: "locked" }; p.emblem = value; save(); return { ok: true }; }
  if (field === "favorites") {
    const own = adapters.ownedBirds(), list = arr(value, 3).filter((x, i, a) => typeof x === "string" && own.includes(x) && a.indexOf(x) === i);
    if (!list.length) return { ok: false, reason: "empty" }; p.favorites = list; save(); return { ok: true };
  }
  return { ok: false, reason: "field" };
}

/* ---------- views for the UI ---------- */
function questText(q) {
  const t = [].concat(DAILY.easy, DAILY.medium, DAILY.hard, WEEKLY.a, WEEKLY.b, WEEKLY.c, PASS, ...Object.values(EVENT_Q)).find(x => x.id === q.tpl);
  return t ? t.sv.replace("{n}", q.target).replace("{w}", WORLD_SV[q.world] || "") : q.tpl;
}
function questView() {
  const d = refresh(), wrap = q => Object.assign({}, q, { text: questText(q) });
  return { day: d.daily.day, week: d.weekly.week, skew: d.skew, rerollLeft: d.skew ? 0 : Math.max(0, 1 - d.daily.rerolls),
    daily: d.daily.list.map(wrap), weekly: d.weekly.list.map(wrap), pass: d.pass.list.map(wrap), event: d.event.list.map(wrap), eventId: d.event.key ? d.event.key.split(":")[0] : null,
    chests: d.chests.slice(), claimable: allQuests(d).filter(q => q.done && !q.paid).length };
}
function maxCoinsEqPerWeek() { return BUDGET.dailyCoins.reduce((a, b) => a + b, 0) * 7 + BUDGET.weeklyCoinsEq; }

window.QP = {
  KEY, BACKUP, CURRENT_V, MIN_QUAL_OBS, BUDGET, DAILY, WEEKLY, PASS, EVENT_Q, TITLES, AVATARS, PET_AVATARS_PLANNED, FRAMES, BANNERS, TRACKS, TIERS, TIER_SV, ACHIEVEMENTS, WORLD_SV, FLYGVAGEN, EMBLEMS_EXTRA, flygvagenView,
  get enabled() { return ENABLED || _force; },
  _force(on) { _force = !!on; },
  now, setNow, stockholmDay, isoWeek, hash32,
  dailyQuests, weeklyQuests, passQuests, eventQuests, rerollQuest, eventFor,
  migrateDoc, loadFrom, load, save, reset, refresh, setAdapters,
  acc, takeAcc, qualifies, onRunEnd, reroll, claim,
  evalAchievements, achievementView, statValues, prestigeEarned, collectionPct, profileView, setProfile, validateName,
  questView, questText, maxCoinsEqPerWeek
};
})();
