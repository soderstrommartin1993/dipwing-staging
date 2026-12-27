/* ============================================================
   DIPWING — src/social-core.js · Klubbar (flockar), vänner, snabbchatt och Tornis-pins (Martin t336u/t337u).
   BAKOM FLAGGA ?social=1. Utan flaggan definierar modulen bara window.DWSocial (enabled=false); inget läses/skrivs.
   Logik, innehåll, moderering, sparning och en LOKAL mock-backend. Ingen DOM här (UI = src/game/48-social-ui.js).
   - Ingen fritext någonstans: snabbchatt och emotes skickas som ID ur fasta listor och ritas från lokala tabeller.
   - Egen versionerad sparnyckel pfb_social_v1 (+ backup). Huvudsparfilen pfb_save_v2 rörs ALDRIG.
   - Ekonomi 3.1: klubbelöningar är bara kosmetiska (pins, ramar, titel, klubbstjärnor). 0 Coins, 0 Guldfjädrar, 0 kistor, 0 XP.
   - Anti-farm: bara slutförda rundor räknas (klarad bana / ≥ 40 hinder i Endless), aldrig fortsatta rundor eller sandlåda,
     max 6 per dygn och 30 per vecka per spelare. Belöningar max en gång per spelare och vecka, även om man byter klubb.
   - Transport: samma abstraktion som review/stor-modes (send(obj, reliable)/onmessage). Inga externa tjänster.
   ============================================================ */
(function () {
"use strict";
const KEY = "pfb_social_v1", BACKUP = "pfb_social_v1_backup", FLAG_KEY = "pfb_social_flag", MOCK_KEY = "pfb_social_mock_v1";
const CURRENT_V = 1;

function flagOn() {
  try {
    const q = new URLSearchParams(location.search).get("social");
    if (q === "1") return true;
    if (q === "0") return false;
    const raw = window.SafeStorage ? SafeStorage.get(FLAG_KEY) : localStorage.getItem(FLAG_KEY);
    return raw === "1";
  } catch (e) { return false; }
}
const ENABLED = flagOn();

/* ---------- clock (injectable) + Europe/Stockholm day/ISO week ---------- */
let _now = null;
const now = () => (_now == null ? Date.now() : _now);
function setNow(ms) { _now = ms == null ? null : Number(ms); }
function stockholmDay(ms) {
  const t = ms == null ? now() : ms;
  try {
    const s = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  } catch (e) {}
  const y = new Date(t).getUTCFullYear(), ls = m => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.getTime() + 3600e3; };
  return new Date(t + (t >= ls(2) && t < ls(9) ? 2 : 1) * 3600e3).toISOString().slice(0, 10);
}
function isoWeek(day) {
  const d = new Date(day + "T12:00:00Z"), wd = d.getUTCDay() || 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - wd));
  const y = thu.getUTCFullYear(), jan1 = Date.UTC(y, 0, 1);
  return y + "-W" + String(Math.ceil(((thu - jan1) / 86400000 + 1) / 7)).padStart(2, "0");
}
const weekdayIndex = day => (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7; // mån = 0
function hash32(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return h >>> 0; }
function randId(prefix, n) {
  const A = "abcdefghijkmnpqrstuvwxyz23456789"; let s = "";
  try { const u = new Uint8Array(n); crypto.getRandomValues(u); for (const b of u) s += A[b % A.length]; }
  catch (e) { for (let i = 0; i < n; i++) s += A[(Math.random() * A.length) | 0]; }
  return prefix + s;
}

/* ---------- content: 24 snabbchattfraser + 16 Tornis-pins ---------- */
const PHRASES = Object.freeze([
  { id: "hej", sv: "Hej!", cat: "halsa" }, { id: "hejda", sv: "Hej då!", cat: "halsa" }, { id: "ses", sv: "Ses i morgon!", cat: "halsa" },
  { id: "valkommen", sv: "Välkommen till flocken!", cat: "halsa" },
  { id: "bra", sv: "Bra flugit!", cat: "bra" }, { id: "snyggt", sv: "Snyggt!", cat: "bra" }, { id: "gg", sv: "GG!", cat: "bra" },
  { id: "wow", sv: "Wow!", cat: "bra" }, { id: "nara", sv: "Så nära!", cat: "bra" },
  { id: "lycka", sv: "Lycka till!", cat: "lag" }, { id: "kor", sv: "Kör hårt!", cat: "lag" }, { id: "vanta", sv: "Vänta på mig!", cat: "lag" },
  { id: "med", sv: "Jag hänger med!", cat: "lag" }, { id: "ihop", sv: "Vi klarar det ihop!", cat: "lag" }, { id: "forsiktig", sv: "Försiktigt här!", cat: "lag" },
  { id: "fokus", sv: "Fokus nu!", cat: "lag" },
  { id: "vila", sv: "Vi vilar en stund.", cat: "rast" }, { id: "vidare", sv: "Vi kör vidare!", cat: "rast" }, { id: "taut", sv: "Vi tar ut belöningarna!", cat: "rast" },
  { id: "entill", sv: "En bana till?", cat: "rast" },
  { id: "veckomal", sv: "Veckomålet är nära!", cat: "klubb" }, { id: "tack", sv: "Tack!", cat: "klubb" }, { id: "heja", sv: "Heja flocken!", cat: "klubb" },
  { id: "oj", sv: "Oj då!", cat: "klubb" }
]);
const PHRASE_CATS = Object.freeze({ halsa: "Hälsningar", bra: "Beröm", lag: "Lagspel", rast: "Rastplats", klubb: "Klubben" });
/* unlock: default | club (veckomålets roterande pin) | clubMaster | friends:n | runs:n | days:n | event:jul */
const PINS = Object.freeze([
  { id: "glad", sv: "Glad Tornis", eyes: "happy", acc: "", unlock: "default" },
  { id: "vinka", sv: "Vinka", eyes: "open", acc: "wave", unlock: "default" },
  { id: "gg", sv: "GG", eyes: "happy", acc: "gg", unlock: "default" },
  { id: "tumme", sv: "Toppen", eyes: "open", acc: "check", unlock: "default" },
  { id: "oj", sv: "Oj!", eyes: "wide", acc: "sweat", beak: "open", unlock: "default" },
  { id: "tack", sv: "Tack", eyes: "happy", acc: "heart", unlock: "default" },
  { id: "flocken", sv: "Flocken", eyes: "happy", acc: "flock", unlock: "club" },
  { id: "fest", sv: "Fest", eyes: "happy", acc: "party", beak: "open", unlock: "club" },
  { id: "eld", sv: "Het runda", eyes: "angry", acc: "fire", unlock: "club" },
  { id: "kram", sv: "Kram", eyes: "closed", acc: "hug", unlock: "club" },
  { id: "mastare", sv: "Mästarflock", eyes: "star", acc: "laurel", unlock: "clubMaster" },
  { id: "hjarta", sv: "Vänskap", eyes: "heart", acc: "", unlock: "friends:1" },
  { id: "cool", sv: "Cool", eyes: "open", acc: "shades", unlock: "friends:5" },
  { id: "tanker", sv: "Funderar", eyes: "open", acc: "think", unlock: "runs:25" },
  { id: "sover", sv: "Sover", eyes: "closed", acc: "zzz", unlock: "days:7" },
  { id: "jul", sv: "God jul", eyes: "happy", acc: "santa", unlock: "event:jul" }
]);
const PIN_BY_ID = Object.freeze(Object.fromEntries(PINS.map(p => [p.id, p])));
const PHRASE_BY_ID = Object.freeze(Object.fromEntries(PHRASES.map(p => [p.id, p])));
const DEFAULT_WHEEL = Object.freeze(["p:hej", "e:glad", "p:bra", "e:gg", "p:lycka", "e:vinka", "p:tack", "e:tumme"]);
const CLUB_TAGS = Object.freeze(["Avslappnat", "Veckomålet", "Hardcore", "Nybörjare välkomna", "Kvällsflyg", "Samlare", "Svenska", "Duo & PvP"]);
const CLUB_COLORS = Object.freeze(["#3a6fe0", "#ff6b4a", "#4fd27a", "#f2c14e", "#9b6bff", "#2ec4d6"]);
const JOIN_TYPES = Object.freeze({ open: "Öppen", invite: "Med klubbkod", closed: "Stängd" });
const REPORT_CATS = Object.freeze({ namn: "Olämpligt namn", beteende: "Olämpligt beteende", fusk: "Fusk", annat: "Annat" });

/* procedural Tornis pin (inline SVG, < 2 KB each, no image files) */
function pinSvg(id, size) {
  const p = PIN_BY_ID[id] || PIN_BY_ID.glad, s = size || 48, D = "#14183a", B = "#3a6fe0", BD = "#2a4fb4", C = "#ff6b4a";
  const eye = (x, y) => {
    switch (p.eyes) {
      case "happy": return '<path d="M' + (x - 4) + " " + (y + 1) + " q4 -6 8 0" + '" stroke="' + D + '" stroke-width="2.6" fill="none" stroke-linecap="round"/>';
      case "closed": return '<path d="M' + (x - 4) + " " + y + " q4 3 8 0" + '" stroke="' + D + '" stroke-width="2.4" fill="none" stroke-linecap="round"/>';
      case "wide": return '<circle cx="' + x + '" cy="' + y + '" r="5.4" fill="#fff"/><circle cx="' + x + '" cy="' + y + '" r="2" fill="' + D + '"/>';
      case "star": return '<path d="M' + x + " " + (y - 5) + "l1.5 3.4 3.6.3-2.8 2.3.9 3.5-3.2-1.9-3.2 1.9.9-3.5-2.8-2.3 3.6-.3z" + '" fill="#ffd34d" stroke="#a8741a" stroke-width=".6"/>';
      case "heart": return '<path d="M' + x + " " + (y + 4) + "c-6-4-5-9-2.4-9 1.3 0 2.1.9 2.4 1.8.3-.9 1.1-1.8 2.4-1.8 2.6 0 3.6 5-2.4 9z" + '" fill="#ff3d6e"/>';
      case "angry": return '<circle cx="' + x + '" cy="' + (y + 1) + '" r="3.8" fill="#fff"/><circle cx="' + x + '" cy="' + (y + 1) + '" r="2.2" fill="' + D + '"/>' +
        '<path d="M' + (x - 5) + " " + (y - (x < 32 ? 6 : 3)) + "L" + (x + 5) + " " + (y - (x < 32 ? 3 : 6)) + '" stroke="' + D + '" stroke-width="2.4" stroke-linecap="round"/>';
      default: return '<circle cx="' + x + '" cy="' + y + '" r="4.2" fill="#fff"/><circle cx="' + (x + .6) + '" cy="' + (y + .4) + '" r="2.4" fill="' + D + '"/><circle cx="' + (x + 1.4) + '" cy="' + (y - .8) + '" r=".9" fill="#fff"/>';
    }
  };
  const beak = p.beak === "open" ? '<path d="M28.5 37h7l-3.5 6z" fill="#e8455f"/><path d="M28 36.6h8l-4 2.4z" fill="#2a2a3a"/>' : '<path d="M29 37h6l-3 3.6z" fill="#2a2a3a"/>';
  const A = {
    wave: '<path d="M49 41q11-12 7-24-8 5-11 18z" fill="' + BD + '"/>',
    gg: '<rect x="38" y="5" width="22" height="13" rx="6" fill="#f2c14e" stroke="#a8741a"/><text x="49" y="15" font-size="10" font-weight="900" text-anchor="middle" fill="#3a2600" font-family="sans-serif">GG</text>',
    check: '<circle cx="50" cy="13" r="8" fill="#4fd27a" stroke="#1d7a3e"/><path d="M46 13l3 3 5-6" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
    sweat: '<path d="M50 14q4 6 0 8-4-2 0-8z" fill="#8fd3ff"/>',
    heart: '<path d="M50 20c-7-5-6-11-3-11 1.6 0 2.6 1.1 3 2.2.4-1.1 1.4-2.2 3-2.2 3 0 4 6-3 11z" fill="#ff3d6e"/>',
    flock: '<path d="M12 12l5-2.5 5 2.5-5-1.2zM26 7l5-2.5 5 2.5-5-1.2zM40 12l5-2.5 5 2.5-5-1.2z" fill="#cfe0ff" stroke="#cfe0ff" stroke-width="1.4" stroke-linejoin="round"/>',
    party: '<path d="M24 19l8-17 8 17z" fill="#9b6bff" stroke="#f2c14e" stroke-width="1.4"/><circle cx="32" cy="2.5" r="2.4" fill="#f2c14e"/><circle cx="12" cy="14" r="1.6" fill="#4fd27a"/><circle cx="54" cy="10" r="1.6" fill="#ff6b4a"/><circle cx="50" cy="22" r="1.4" fill="#f2c14e"/>',
    fire: '<path d="M50 22c-6 0-8-5-5-10 1 3 3 3 3 0 0-3 2-6 4-7-1 4 4 6 4 11 0 4-3 6-6 6z" fill="#ff8a1f" stroke="#ffd34d" stroke-width="1"/>',
    hug: '<path d="M13 41q2 10 12 9M51 41q-2 10-12 9" stroke="' + BD + '" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M32 22c-5-3.6-4.3-7.8-2.2-7.8 1.1 0 1.8.8 2.2 1.6.3-.8 1.1-1.6 2.2-1.6 2.1 0 2.8 4.2-2.2 7.8z" fill="#ff3d6e"/>',
    laurel: '<path d="M14 46q-6-16 6-30M50 46q6-16-6-30" stroke="#f2c14e" stroke-width="3" fill="none" stroke-dasharray="4 2"/><path d="M32 2l2.4 5 5.4.6-4 3.6 1.1 5.3L32 13.8 27.1 16.5l1.1-5.3-4-3.6 5.4-.6z" fill="#ffd34d" stroke="#a8741a" stroke-width=".7"/>',
    shades: '<path d="M18 28h12l-1 6h-10zM34 28h12l-1 6h-10zM30 30h4" fill="#111" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/>',
    think: '<circle cx="52" cy="13" r="8" fill="#fff"/><circle cx="45" cy="23" r="2" fill="#fff"/><text x="52" y="17.5" font-size="12" font-weight="900" text-anchor="middle" fill="' + D + '" font-family="sans-serif">?</text>',
    zzz: '<text x="44" y="14" font-size="9" font-weight="900" fill="#cfe0ff" font-family="sans-serif">z</text><text x="50" y="9" font-size="11" font-weight="900" fill="#cfe0ff" font-family="sans-serif">Z</text>',
    santa: '<path d="M15 22q14-20 32-2z" fill="#e23b3b"/><path d="M45 20q8-6 10 4" stroke="#e23b3b" stroke-width="4" fill="none"/><circle cx="56" cy="25" r="3.4" fill="#fff"/><rect x="13" y="19" width="36" height="6" rx="3" fill="#fff"/>'
  };
  const tier = p.unlock === "default" ? "#26306e" : p.unlock === "clubMaster" ? "#5a3e0a" : /^club/.test(p.unlock) ? "#173d5e" : "#3b2363";
  return '<svg class="soc-pin" viewBox="0 0 64 64" width="' + s + '" height="' + s + '" role="img" aria-label="' + p.sv + '">' +
    '<circle cx="32" cy="32" r="30" fill="' + tier + '" stroke="#f2c14e" stroke-width="3"/>' +
    '<ellipse cx="32" cy="35" rx="19" ry="17" fill="' + B + '"/><path d="M14 31q18-20 36 0q-18-9-36 0z" fill="' + BD + '"/>' +
    '<ellipse cx="32" cy="42" rx="10.5" ry="7" fill="#e9f1ff"/>' + eye(25, 31) + eye(39, 31) + beak +
    '<path d="M14 47q18 10 36 0v5q-18 10-36 0z" fill="' + C + '"/><path d="M44 51l9 7-7 1z" fill="' + C + '"/>' + (A[p.acc] || "") + "</svg>";
}

/* ---------- moderation: names, codes, incoming messages ---------- */
const BAD = ["fan", "javla", "jaevla", "helvete", "fitta", "kuk", "hora", "horunge", "knull", "bog", "neger", "nigg", "fuck", "shit", "bitch", "cunt", "dick",
  "cock", "pussy", "whore", "slut", "nazi", "hitler", "rape", "porn", "porr", "sex", "anal", "piss", "fag", "retard", "mongo", "cp", "kys", "satan", "idiot", "hore", "jävla",
  "fitt", "kuk", "bajs", "skit", "dumhuvud", "cancer", "terror", "isis", "drog", "knark", "weed", "kill", "mord", "jude", "svartskalle", "blatte", "ass"];
const BAD_EXACT = new Set(["fan", "bog", "cp", "kys", "sex", "anal", "hora", "hore", "fag", "rape", "slut", "ass", "skit", "kill", "mord", "jude", "drog", "weed", "isis"]);
const RESERVED = ["dipwing", "admin", "moderator", "mod", "support", "grok", "official", "officiell", "personal", "tornis"];
function normName(s) {
  return String(s).toLowerCase().replace(/[0@4]/g, m => ({ "0": "o", "@": "a", "4": "a" })[m]).replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[5$]/g, "s").replace(/7/g, "t")
    .replace(/å/g, "a").replace(/[äæ]/g, "a").replace(/[öø]/g, "o").replace(/[éè]/g, "e").replace(/ü/g, "u");
}
function checkWords(s) {
  const n = normName(s), squash = n.replace(/[^a-z]/g, ""), toks = n.split(/[^a-z]+/).filter(Boolean);
  for (const w of BAD) {
    const wn = normName(w).replace(/[^a-z]/g, "");
    if (BAD_EXACT.has(wn) ? toks.includes(wn) || (toks.length > 1 && toks.join("") === wn) : squash.includes(wn)) return "word";
  }
  // spaced-out letters ("f u c k"): join single-letter runs and check again
  const singles = toks.filter(t => t.length === 1).join("");
  if (singles.length >= 3) for (const w of BAD) { const wn = normName(w).replace(/[^a-z]/g, ""); if (wn.length >= 3 && singles.includes(wn)) return "word"; }
  return null;
}
function validateText(raw, min, max, o) {
  const s = String(raw == null ? "" : raw).normalize("NFC").replace(/\s+/g, " ").trim();
  if (s.length < min || s.length > max) return { ok: false, reason: "length" };
  if (!/^[A-Za-zÅÄÖåäöÉéÜüÆæØø0-9 _-]+$/.test(s)) return { ok: false, reason: "chars" };
  if ((s.match(/\d/g) || []).length >= 5) return { ok: false, reason: "pii" }; // telefon-/personnummer
  if (/(https?|www|\.com|\.se|@|snap|insta|tiktok|discord|kik|whatsapp)/i.test(s)) return { ok: false, reason: "pii" };
  if (/^[A-ZÅÄÖ0-9 _-]{6,}$/.test(s) && /[A-ZÅÄÖ]{6,}/.test(s)) return { ok: false, reason: "caps" };
  const w = checkWords(s); if (w) return { ok: false, reason: w };
  if (o && o.reserved) { const n = normName(s).replace(/[^a-z]/g, ""); if (RESERVED.some(r => n.includes(r))) return { ok: false, reason: "reserved" }; }
  return { ok: true, name: s };
}
const validateClubName = raw => validateText(raw, 3, 20, { reserved: true });
const validatePlayerName = raw => validateText(raw, 3, 16, { reserved: true });
function anonName(id) { return "Seglare " + String(1000 + (hash32(id || "x") % 9000)); }
function displayName(name, id) { const v = validatePlayerName(name); return v.ok ? v.name : anonName(id); }
const CODE_A = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function codeChecksum(body) { let h = 7; for (const ch of body) h = (h * 31 + CODE_A.indexOf(ch) + 1) % CODE_A.length; return CODE_A[h]; }
function makeFriendCode(seed) { let body = "", h = hash32(seed); for (let i = 0; i < 7; i++) { body += CODE_A[h % CODE_A.length]; h = hash32(h + ":" + i + seed); } return "DW-" + body.slice(0, 4) + "-" + body.slice(4) + codeChecksum(body); }
function normalizeCode(raw) { const b = String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, ""); return b.length === 10 && b.startsWith("DW") ? b.slice(2) : b; }
function validateFriendCode(raw) {
  const b = normalizeCode(raw); if (b.length !== 8) return { ok: false, reason: "format" };
  if ([...b].some(ch => CODE_A.indexOf(ch) < 0)) return { ok: false, reason: "format" };
  if (codeChecksum(b.slice(0, 7)) !== b[7]) return { ok: false, reason: "checksum" };
  return { ok: true, code: "DW-" + b.slice(0, 4) + "-" + b.slice(4) };
}

/* ---------- club goal math (pure; used by the client AND the mock server) ---------- */
const GOAL = Object.freeze({
  perMember: 10, minBasis: 5, maxMembers: 30, capDay: 6, capWeek: 30, minEndlessObs: 40, tiers: Object.freeze([0.25, 0.5, 0.75, 1])
});
/* rewards per tier: COSMETIC ONLY. Rotating club pin (t2) and frame (t3) by ISO week; owned → +1 klubbstjärna (pure cosmetic counter). */
const CLUB_PIN_ROT = Object.freeze(["flocken", "fest", "eld", "kram"]);
const FRAMES = Object.freeze([{ id: "f_flock", sv: "Flockram" }, { id: "f_storm", sv: "Stormram" }, { id: "f_ang", sv: "Ängsram" }, { id: "f_natt", sv: "Nattram" }]);
const TITLE_MASTER = "Mästarflock";
function weekNum(week) { const m = /W(\d+)/.exec(week || ""); return m ? +m[1] : 0; }
function tierRewards(week) {
  const w = weekNum(week);
  return [
    { tier: 1, stars: 1 },
    { tier: 2, pin: CLUB_PIN_ROT[w % CLUB_PIN_ROT.length] },
    { tier: 3, frame: FRAMES[w % FRAMES.length].id },
    { tier: 4, pin: "mastare", title: TITLE_MASTER, stars: 1 }
  ];
}
function goalTarget(basis) { return Math.max(GOAL.minBasis, Math.min(GOAL.maxMembers, basis | 0)) * GOAL.perMember; }
function goalState(basis, contribs) {
  const target = goalTarget(basis), counted = Object.values(contribs || {}).reduce((a, n) => a + Math.max(0, Math.min(GOAL.capWeek, n | 0)), 0);
  const progress = Math.min(1, counted / target);
  return { target, counted, progress, tiers: GOAL.tiers.map((t, i) => ({ tier: i + 1, at: Math.ceil(t * target), reached: counted >= Math.ceil(t * target) })) };
}
/* qualifies a finished run for the club goal: completed runs only */
function runQualifies(run) {
  if (!run) return { ok: false, reason: "none" };
  if (run.sim || run.sandbox) return { ok: false, reason: "sandbox" };
  if (run.continued) return { ok: false, reason: "continued" };
  if (run.cleared) return { ok: true };
  if ((run.mode === "endless" || run.mode === "hardcore") && (run.obstacles | 0) >= GOAL.minEndlessObs) return { ok: true };
  return { ok: false, reason: "not-completed" };
}

/* ---------- save (versioned, own key, backup) ---------- */
function fresh() {
  const id = randId("p_", 10);
  return { v: CURRENT_V, me: { id, code: makeFriendCode(id), created: now() },
    settings: { quickChat: "friends", emotesFromStrangers: true, friendRequests: "code" },
    club: null, friends: [], pending: { in: [], out: [] }, blocked: [], reports: [],
    pins: { owned: Object.fromEntries(PINS.filter(p => p.unlock === "default").map(p => [p.id, 0])), wheel: DEFAULT_WHEEL.slice(), showcase: ["glad", "vinka", "gg"] },
    stats: { day: "", dayN: 0, week: "", weekN: 0, total: 0, activeDays: 0, decDays: 0, decRuns: 0 },
    rewards: {}, stars: 0, frames: [], frame: null, titles: [], title: null };
}
let _doc = null, _readOnly = false;
function migrate(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  if (d.v == null) { // v0 = early prototype shape: { friends:["DW-…"], blocked:[…], wheel:[…] }
    const n = fresh();
    if (Array.isArray(d.friends)) for (const c of d.friends) { const v = validateFriendCode(c); if (v.ok && !n.friends.some(f => f.code === v.code)) n.friends.push({ id: "c_" + normalizeCode(v.code).toLowerCase(), code: v.code, name: "", since: now() }); }
    if (Array.isArray(d.blocked)) n.blocked = [...new Set(d.blocked.filter(x => typeof x === "string"))];
    if (Array.isArray(d.wheel)) n.pins.wheel = sanitizeWheel(d.wheel);
    n.migratedFrom = 0; return n;
  }
  if (typeof d.v !== "number") return null;
  if (d.v > CURRENT_V) { _readOnly = true; return d; } // newer app wrote this: keep it untouched (read-only)
  const n = fresh();
  for (const k of Object.keys(d)) n[k] = d[k]; // keep unknown fields
  n.v = CURRENT_V;
  n.settings = Object.assign(fresh().settings, d.settings || {});
  if (!["all", "friends", "off"].includes(n.settings.quickChat)) n.settings.quickChat = "friends";
  n.pins = Object.assign(fresh().pins, d.pins || {}); n.pins.wheel = sanitizeWheel(n.pins.wheel);
  n.pins.showcase = (Array.isArray(n.pins.showcase) ? n.pins.showcase : []).filter(id => PIN_BY_ID[id] && n.pins.owned[id] != null).slice(0, 3);
  n.blocked = [...new Set((n.blocked || []).filter(x => typeof x === "string"))];
  n.friends = (Array.isArray(n.friends) ? n.friends : []).filter(f => f && typeof f.id === "string").slice(0, 100);
  n.stats = Object.assign(fresh().stats, d.stats || {});
  if (!d.me || typeof d.me.id !== "string") n.me = fresh().me;
  return n;
}
function sanitizeWheel(w) {
  const out = (Array.isArray(w) ? w : []).map(x => String(x)).filter(x => /^p:/.test(x) ? PHRASE_BY_ID[x.slice(2)] : /^e:/.test(x) ? PIN_BY_ID[x.slice(2)] : false).slice(0, 8);
  for (const x of DEFAULT_WHEEL) { if (out.length >= 8) break; if (!out.includes(x)) out.push(x); }
  return out;
}
function store() { return window.SafeStorage ? { get: k => SafeStorage.get(k), set: (k, v) => SafeStorage.set(k, v), del: k => { try { SafeStorage.remove ? SafeStorage.remove(k) : localStorage.removeItem(k); } catch (e) {} } }
  : { get: k => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v), del: k => localStorage.removeItem(k) }; }
function parse(raw) { if (raw == null || raw === "") return { empty: true }; try { return { d: JSON.parse(raw) }; } catch (e) { return { bad: true }; } }
function load() {
  if (_doc) return _doc;
  const st = store(); let how = "new";
  let r = parse(st.get(KEY)), d = r.d !== undefined ? migrate(r.d) : null;
  if (d) how = d.migratedFrom === 0 ? "migrated" : _readOnly ? "future" : "ok";
  else if (!r.empty) { const b = parse(st.get(BACKUP)); d = b.d !== undefined ? migrate(b.d) : null; how = d ? "backup" : "reset"; }
  _doc = d || fresh(); _doc.__how = how;
  return _doc;
}
function save() {
  if (!_doc || _readOnly) return false;
  try { const st = store(), prev = st.get(KEY); const out = Object.assign({}, _doc); delete out.__how;
    if (prev) { const p = parse(prev); if (p.d) st.set(BACKUP, prev); }
    st.set(KEY, JSON.stringify(out)); return true; } catch (e) { return false; }
}
function reset() { _doc = null; _readOnly = false; }
function wipe() { const st = store(); st.del(KEY); st.del(BACKUP); st.del(MOCK_KEY); _doc = null; _readOnly = false; }

/* ---------- unlocks ---------- */
function grantPin(d, id) { if (!PIN_BY_ID[id]) return false; if (d.pins.owned[id] != null) return false; d.pins.owned[id] = now(); return true; }
function checkUnlocks(d) {
  const got = [];
  for (const p of PINS) {
    const m = /^(friends|runs|days):(\d+)$/.exec(p.unlock); let ok = false;
    if (m) ok = (m[1] === "friends" ? d.friends.length : m[1] === "runs" ? d.stats.total : d.stats.activeDays) >= +m[2];
    else if (p.unlock === "event:jul") ok = d.stats.decRuns >= 10;
    if (ok && grantPin(d, p.id)) got.push(p.id);
  }
  return got;
}

/* ---------- run hook (client side caps; the server enforces the same caps) ---------- */
function onRunEnd(run) {
  if (!ENABLED && !(window.DWSocial && DWSocial.__force)) return { counted: false, reason: "off" };
  const q = runQualifies(run); if (!q.ok) return { counted: false, reason: q.reason };
  const d = load(), day = stockholmDay(), week = isoWeek(day);
  if (d.stats.day !== day) { d.stats.day = day; d.stats.dayN = 0; d.stats.activeDays++; if (day.slice(5, 7) === "12") d.stats.decDays++; }
  if (d.stats.week !== week) { d.stats.week = week; d.stats.weekN = 0; }
  if (d.stats.dayN >= GOAL.capDay) { save(); return { counted: false, reason: "cap-day" }; }
  if (d.stats.weekN >= GOAL.capWeek) { save(); return { counted: false, reason: "cap-week" }; }
  d.stats.dayN++; d.stats.weekN++; d.stats.total++; if (day.slice(5, 7) === "12") d.stats.decRuns++;
  const unlocked = checkUnlocks(d); save();
  if (d.club && backend) try { backend.contribute(me(), d.club.id); } catch (e) {}
  return { counted: true, unlocked };
}
function me() { const d = load(); let name = ""; try { if (window.QP && QP.enabled) { const p = QP.profileView(); if (p.hasName) name = p.name; } } catch (e) {} return { id: d.me.id, code: d.me.code, name: name || d.me.name || "" }; }

/* club rewards: granted on the client from the server's goal state; once per player per ISO week per tier (club hopping gives nothing extra) */
function applyClubRewards(view) {
  const d = load(), out = []; if (!view || !view.goal || !view.week) return out;
  const myContrib = (view.members.find(m => m.id === d.me.id) || {}).week | 0;
  if (myContrib < 1) return out; // eligible = in the club AND at least one counted run there this week
  const got = d.rewards[view.week] = d.rewards[view.week] || [];
  const rw = tierRewards(view.week);
  for (const t of view.goal.tiers) {
    if (!t.reached || got.includes(t.tier)) continue;
    got.push(t.tier); const r = rw[t.tier - 1], g = { tier: t.tier, items: [] };
    if (r.pin) { if (grantPin(d, r.pin)) g.items.push("pin:" + r.pin); else { d.stars++; g.items.push("stars:1"); } }
    if (r.frame) { if (!d.frames.includes(r.frame)) { d.frames.push(r.frame); g.items.push("frame:" + r.frame); } else { d.stars++; g.items.push("stars:1"); } }
    if (r.title && !d.titles.includes(r.title)) { d.titles.push(r.title); g.items.push("title:" + r.title); }
    if (r.stars) { d.stars += r.stars; g.items.push("stars:" + r.stars); }
    out.push(g);
  }
  // keep at most 12 weeks of reward history
  const ks = Object.keys(d.rewards).sort(); while (ks.length > 12) delete d.rewards[ks.shift()];
  save(); return out;
}

/* ---------- incoming message filter (P2P/multiplayer/club feed) ---------- */
const _rate = {};
function relationOf(d, from) {
  if (d.friends.some(f => f.id === from)) return "friend";
  if (d.club && d.club.memberIds && d.club.memberIds.includes(from)) return "club";
  return "stranger";
}
function acceptIncoming(msg, ctx) {
  const d = load(); if (!msg || typeof msg !== "object") return { ok: false, reason: "shape" };
  const from = String(msg.from || (ctx && ctx.from) || ""), kind = msg.k, id = String(msg.id || "");
  if (d.blocked.includes(from)) return { ok: false, reason: "blocked" };
  if (kind === "qc") { if (!PHRASE_BY_ID[id]) return { ok: false, reason: "unknown" }; }
  else if (kind === "em") { if (!PIN_BY_ID[id]) return { ok: false, reason: "unknown" }; }
  else return { ok: false, reason: "kind" };
  const rel = (ctx && ctx.relation) || relationOf(d, from);
  if (kind === "qc") { const s = d.settings.quickChat; if (s === "off") return { ok: false, reason: "muted" }; if (s === "friends" && rel === "stranger") return { ok: false, reason: "stranger" }; }
  if (kind === "em" && rel === "stranger" && !d.settings.emotesFromStrangers) return { ok: false, reason: "muted" };
  const t = now(), r = _rate["in:" + from] = (_rate["in:" + from] || []).filter(x => t - x < 5000);
  if (r.length >= 4) return { ok: false, reason: "rate" };
  r.push(t);
  // NOTE: any text the sender attached is ignored; we render only our own table
  return { ok: true, kind, id, from, rel, text: kind === "qc" ? PHRASE_BY_ID[id].sv : PIN_BY_ID[id].sv };
}
function canSend(key) { const t = now(), r = _rate["out:" + (key || "x")] = (_rate["out:" + (key || "x")] || []).filter(x => t - x < 5000); if (r.length >= 3 || (r.length && t - r[r.length - 1] < 1000)) return false; r.push(t); return true; }

/* link a modes-style transport: { send(obj, reliable), onmessage }. Messages carry only { t:"soc", k, id }. */
function link(tr, o) {
  o = o || {}; const prev = tr.onmessage, listeners = [];
  tr.onmessage = m => { if (m && m.t === "soc") { const r = acceptIncoming({ from: o.peerId, k: m.k, id: m.id }, { relation: o.relation }); if (r.ok) listeners.forEach(f => { try { f(r); } catch (e) {} }); } else if (prev) prev(m); };
  const send = (k, id) => { if (k === "qc" ? !PHRASE_BY_ID[id] : !PIN_BY_ID[id]) return { ok: false, reason: "unknown" }; if (!canSend("link:" + (o.peerId || ""))) return { ok: false, reason: "rate" }; tr.send({ t: "soc", k, id }, true); return { ok: true }; };
  return { sendQuick: id => send("qc", id), sendEmote: id => send("em", id), on: f => listeners.push(f), close() { tr.onmessage = prev; } };
}

/* ---------- report / block (client) ---------- */
function block(id) { const d = load(); if (!id || id === d.me.id) return false; if (!d.blocked.includes(id)) d.blocked.push(id); d.friends = d.friends.filter(f => f.id !== id); save(); try { backend && backend.block(me(), id); } catch (e) {} return true; }
function unblock(id) { const d = load(); d.blocked = d.blocked.filter(x => x !== id); save(); }
function report(target, cat, ctx, alsoBlock) {
  if (!REPORT_CATS[cat]) return { ok: false, reason: "cat" };
  const d = load(), r = { target: String(target), cat, ctx: String(ctx || "").slice(0, 24), at: now() };
  d.reports.push(r); while (d.reports.length > 50) d.reports.shift();
  if (alsoBlock !== false && /^p_|^bot_/.test(target)) block(target);
  save(); try { backend && backend.report(me(), r); } catch (e) {}
  return { ok: true };
}

/* ============================================================
   MockServer — the backend logic, pure and serialisable. Used in-browser (LocalBackend, state in localStorage)
   and by tools/social/mock-server.mjs (127.0.0.1 only). A real server later must implement the same API.
   ============================================================ */
const ADJ = ["Snabba", "Glada", "Modiga", "Lugna", "Kloka", "Pigga", "Lilla", "Vilda", "Starka", "Sega", "Ljusa", "Kvicka"];
const BIRD = ["Svalan", "Måsen", "Tärnan", "Seglaren", "Lärkan", "Ugglan", "Finken", "Trasten", "Mesen", "Falken", "Tranan", "Ejdern"];
function botName(seed) { const h = hash32(seed); return ADJ[h % ADJ.length] + " " + BIRD[(h >>> 8) % BIRD.length]; }
class MockServer {
  constructor(state) { this.s = state && state.clubs ? state : MockServer.seed(); }
  static seed() {
    const clubs = {}, mk = (id, name, n, join, tags, color, badge) => {
      const members = []; for (let i = 0; i < n; i++) members.push({ id: "bot_" + id + "_" + i, name: botName(id + i), role: i === 0 ? "leader" : i < 3 ? "vice" : "member", joinedAt: 0, bot: true });
      clubs[id] = { id, name, color, badge, tags, join, code: makeFriendCode("club" + id).replace("DW-", "KL-"), members, weeks: {}, feed: [], reports: {} };
    };
    mk("c_storm", "Stormseglarna", 18, "open", ["Veckomålet", "Hardcore", "Svenska"], "#3a6fe0", "eld");
    mk("c_ang", "Ängsflocken", 9, "open", ["Avslappnat", "Nybörjare välkomna"], "#4fd27a", "glad");
    mk("c_natt", "Nattsvalorna", 26, "invite", ["Kvällsflyg", "Samlare"], "#9b6bff", "sover");
    mk("c_full", "Fulla boet", 30, "open", ["Duo & PvP"], "#ff6b4a", "fest");
    const players = {}; for (let i = 0; i < 8; i++) { const id = "bot_p" + i; players[id] = { id, name: botName("p" + i), code: makeFriendCode(id), bot: true, friends: [], inbox: [] }; }
    return { v: 1, clubs, players, seq: 1 };
  }
  _player(m) { const P = this.s.players; if (!P[m.id]) P[m.id] = { id: m.id, name: "", code: m.code, friends: [], inbox: [], blocked: [] }; const p = P[m.id]; if (m.code) p.code = m.code; p.name = m.name || ""; p.blocked = p.blocked || []; return p; }
  _clubOf(id) { for (const c of Object.values(this.s.clubs)) if (c.members.some(m => m.id === id)) return c; return null; }
  _week(c, week) {
    const w = c.weeks[week] = c.weeks[week] || { basis: c.members.length, contrib: {}, day: {} };
    const ks = Object.keys(c.weeks).sort(); while (ks.length > 3) delete c.weeks[ks.shift()];
    return w;
  }
  _botWeek(c, week, member, uptoDay) { // deterministic bot activity: some idle, others 0–4 completed runs per day
    if (hash32(member.id + week) % 4 === 0) return 0;
    let n = 0; for (let i = 0; i <= uptoDay; i++) n += hash32(member.id + week + i) % 5;
    return Math.min(GOAL.capWeek, n);
  }
  clubSummary(c) { return { id: c.id, name: c.reports && Object.keys(c.reports).length >= 3 ? "Klubb under granskning" : c.name, color: c.color, badge: c.badge, tags: c.tags, join: c.join, members: c.members.length, max: GOAL.maxMembers }; }
  listClubs(m) { this._player(m); return { ok: true, clubs: Object.values(this.s.clubs).filter(c => c.join !== "closed" || c.members.some(x => x.id === m.id)).map(c => this.clubSummary(c)) }; }
  createClub(m, o) {
    const p = this._player(m); if (this._clubOf(m.id)) return { ok: false, reason: "in-club" };
    const v = validateClubName(o && o.name); if (!v.ok) return { ok: false, reason: "name-" + v.reason };
    if (Object.values(this.s.clubs).some(c => normName(c.name) === normName(v.name))) return { ok: false, reason: "name-taken" };
    const tags = (o.tags || []).filter(t => CLUB_TAGS.includes(t)).slice(0, 3), join = JOIN_TYPES[o.join] ? o.join : "open";
    const id = "c_" + (this.s.seq++) + "_" + (hash32(v.name) % 1e4);
    this.s.clubs[id] = { id, name: v.name, color: CLUB_COLORS.includes(o.color) ? o.color : CLUB_COLORS[0], badge: PIN_BY_ID[o.badge] ? o.badge : "glad", tags, join,
      code: makeFriendCode("club" + id).replace("DW-", "KL-"), members: [{ id: p.id, name: p.name, role: "leader", joinedAt: Date.now() }], weeks: {}, feed: [], reports: {} };
    return { ok: true, id };
  }
  joinClub(m, id, code) {
    const p = this._player(m), c = this.s.clubs[id]; if (!c) return { ok: false, reason: "no-club" };
    if (this._clubOf(m.id)) return { ok: false, reason: "in-club" };
    if (c.members.length >= GOAL.maxMembers) return { ok: false, reason: "full" };
    if (c.join === "closed") return { ok: false, reason: "closed" };
    if (c.join === "invite" && String(code || "").toUpperCase().replace(/\s/g, "") !== c.code) return { ok: false, reason: "code" };
    c.members.push({ id: p.id, name: p.name, role: "member", joinedAt: Date.now() }); // no level/trophy requirement exists at all
    c.feed.push({ at: Date.now(), from: "sys", k: "join", id: p.id }); c.feed = c.feed.slice(-30);
    return { ok: true };
  }
  leaveClub(m) {
    const c = this._clubOf(m.id); if (!c) return { ok: false, reason: "no-club" };
    const was = c.members.find(x => x.id === m.id); c.members = c.members.filter(x => x.id !== m.id);
    if (was && was.role === "leader" && c.members.length) { const nx = c.members.find(x => x.role === "vice") || c.members[0]; nx.role = "leader"; }
    if (!c.members.length) delete this.s.clubs[c.id];
    return { ok: true };
  }
  /* leaders may only remove for behaviour (never for "low level" – there are no power levels); reason must be a fixed category */
  removeMember(m, target, reason) {
    const c = this._clubOf(m.id); if (!c) return { ok: false, reason: "no-club" };
    const by = c.members.find(x => x.id === m.id); if (!by || by.role !== "leader") return { ok: false, reason: "role" };
    if (reason !== "beteende") return { ok: false, reason: "reason" };
    if (target === m.id || !c.members.some(x => x.id === target)) return { ok: false, reason: "target" };
    c.members = c.members.filter(x => x.id !== target); return { ok: true };
  }
  contribute(m, id, day) {
    const c = this.s.clubs[id]; if (!c || !c.members.some(x => x.id === m.id)) return { ok: false, reason: "not-member" };
    day = day || stockholmDay(); const w = this._week(c, isoWeek(day));
    const dk = m.id + ":" + day; if ((w.day[dk] | 0) >= GOAL.capDay) return { ok: false, reason: "cap-day" };
    if ((w.contrib[m.id] | 0) >= GOAL.capWeek) return { ok: false, reason: "cap-week" };
    w.day[dk] = (w.day[dk] | 0) + 1; w.contrib[m.id] = (w.contrib[m.id] | 0) + 1;
    for (const k of Object.keys(w.day)) if (!k.endsWith(day)) delete w.day[k];
    return { ok: true, week: w.contrib[m.id] };
  }
  clubView(m, day) {
    const c = this._clubOf(m.id); if (!c) return { ok: true, club: null };
    day = day || stockholmDay(); const week = isoWeek(day), w = this._week(c, week), wd = weekdayIndex(day);
    const members = c.members.map(x => ({ id: x.id, name: x.bot ? x.name : displayName(x.name, x.id), role: x.role, week: x.bot ? this._botWeek(c, week, x, wd) : Math.min(GOAL.capWeek, w.contrib[x.id] | 0), bot: !!x.bot }));
    const contribs = Object.fromEntries(members.map(x => [x.id, x.week]));
    return { ok: true, week, club: Object.assign(this.clubSummary(c), { code: c.members.find(x => x.id === m.id).role !== "member" || c.join === "invite" ? c.code : null }),
      role: c.members.find(x => x.id === m.id).role, members, goal: goalState(w.basis, contribs), feed: c.feed.slice(-20) };
  }
  post(m, kind, id) {
    const c = this._clubOf(m.id); if (!c) return { ok: false, reason: "no-club" };
    if (kind === "qc" ? !PHRASE_BY_ID[id] : kind === "em" ? !PIN_BY_ID[id] : true) return { ok: false, reason: "unknown" };
    const t = Date.now(), mine = c.feed.filter(f => f.from === m.id && t - f.at < 5000); if (mine.length >= 3) return { ok: false, reason: "rate" };
    c.feed.push({ at: t, from: m.id, k: kind, id }); c.feed = c.feed.slice(-30);
    // demo: a club bot answers with an emote now and then
    const bots = c.members.filter(x => x.bot); if (bots.length && hash32(t + id) % 2 === 0) { const b = bots[hash32(id + t) % bots.length]; c.feed.push({ at: t + 1, from: b.id, k: "em", id: ["glad", "tumme", "gg", "tack"][hash32(b.id + t) % 4] }); }
    return { ok: true };
  }
  friendRequest(m, code) {
    const p = this._player(m), v = validateFriendCode(code); if (!v.ok) return { ok: false, reason: "code-" + v.reason };
    const t = Object.values(this.s.players).find(x => x.code === v.code); if (!t) return { ok: false, reason: "not-found" };
    if (t.id === p.id) return { ok: false, reason: "self" };
    if ((t.blocked || []).includes(p.id) || p.blocked.includes(t.id)) return { ok: false, reason: "not-found" }; // do not reveal blocks
    if (p.friends.includes(t.id)) return { ok: false, reason: "already" };
    if (p.friends.length >= 100) return { ok: false, reason: "max" };
    if (t.bot) { p.friends.push(t.id); t.friends.push(p.id); return { ok: true, accepted: true, id: t.id }; } // demo bots accept at once
    t.inbox = (t.inbox || []).filter(r => r.from !== p.id).concat([{ from: p.id, at: Date.now() }]).slice(-50);
    return { ok: true, accepted: false, id: t.id };
  }
  respond(m, from, accept) {
    const p = this._player(m), t = this.s.players[from]; p.inbox = (p.inbox || []).filter(r => r.from !== from);
    if (accept && t && !p.friends.includes(from)) { p.friends.push(from); t.friends.push(p.id); }
    return { ok: true };
  }
  removeFriend(m, id) { const p = this._player(m), t = this.s.players[id]; p.friends = p.friends.filter(x => x !== id); if (t) t.friends = t.friends.filter(x => x !== p.id); return { ok: true }; }
  friendsView(m) {
    const p = this._player(m), P = this.s.players;
    return { ok: true, friends: p.friends.filter(id => P[id]).map(id => ({ id, code: P[id].code, name: P[id].bot ? P[id].name : displayName(P[id].name, id), online: !!P[id].bot && hash32(id + stockholmDay()) % 3 !== 0 })),
      incoming: (p.inbox || []).filter(r => P[r.from] && !p.blocked.includes(r.from)).map(r => ({ id: r.from, name: displayName(P[r.from].name, r.from) })),
      demoCodes: Object.values(P).filter(x => x.bot && !p.friends.includes(x.id)).slice(0, 2).map(x => x.code) };
  }
  block(m, id) { const p = this._player(m); if (!p.blocked.includes(id)) p.blocked.push(id); this.removeFriend(m, id); return { ok: true }; }
  report(m, r) {
    const c = Object.values(this.s.clubs).find(x => x.id === r.target);
    if (c) { c.reports = c.reports || {}; c.reports[m.id] = r.cat; } // 3 distinct reporters ⇒ club name hidden until review
    this.s.reports = (this.s.reports || []).concat([{ by: m.id, target: r.target, cat: r.cat, at: r.at }]).slice(-500); // retention: 30 days in a real server
    return { ok: true };
  }
  exportState() { return JSON.parse(JSON.stringify(this.s)); }
}
const API = ["listClubs", "createClub", "joinClub", "leaveClub", "removeMember", "contribute", "clubView", "post", "friendRequest", "respond", "removeFriend", "friendsView", "block", "report"];
/* LocalBackend: async facade over MockServer, state persisted in localStorage (this browser only = "lokal server") */
function LocalBackend() {
  const st = store(); let srv;
  try { const raw = st.get(MOCK_KEY); srv = new MockServer(raw ? JSON.parse(raw) : null); } catch (e) { srv = new MockServer(null); }
  const b = { kind: "local", server: srv };
  for (const k of API) b[k] = (...a) => { const r = srv[k](...a); try { st.set(MOCK_KEY, JSON.stringify(srv.s)); } catch (e) {} return Promise.resolve(r); };
  return b;
}
/* HttpBackend: talks to tools/social/mock-server.mjs on THIS machine only (?socialsrv=<port>) */
function HttpBackend(port) {
  const base = "http://127.0.0.1:" + (port | 0) + "/v1/social/", b = { kind: "http" };
  for (const k of API) b[k] = (...a) => fetch(base + k, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: a }) }).then(r => r.json()).catch(() => ({ ok: false, reason: "offline" }));
  return b;
}
let backend = null;
if (ENABLED) {
  try { const p = new URLSearchParams(location.search).get("socialsrv"); backend = p && /^\d{2,5}$/.test(p) ? HttpBackend(+p) : LocalBackend(); } catch (e) { backend = LocalBackend(); }
}

window.DWSocial = {
  enabled: ENABLED, KEY, BACKUP, MOCK_KEY, FLAG_KEY, CURRENT_V,
  PHRASES, PHRASE_CATS, PINS, PIN_BY_ID, PHRASE_BY_ID, DEFAULT_WHEEL, CLUB_TAGS, CLUB_COLORS, JOIN_TYPES, REPORT_CATS, GOAL, FRAMES, CLUB_PIN_ROT, TITLE_MASTER,
  now, setNow, stockholmDay, isoWeek, weekdayIndex, hash32,
  pinSvg, validateClubName, validatePlayerName, validateFriendCode, makeFriendCode, displayName, anonName, checkWords,
  goalTarget, goalState, runQualifies, tierRewards, applyClubRewards,
  load, save, reset, wipe, migrate, sanitizeWheel, isReadOnly: () => _readOnly,
  onRunEnd, me, acceptIncoming, canSend, link, block, unblock, report, checkUnlocks, grantPin,
  MockServer, LocalBackend, HttpBackend, API,
  get backend() { return backend; }, set backend(b) { backend = b; }
};
})();
