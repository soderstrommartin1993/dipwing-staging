/* ============================================================
   DIPWING — src/vingtrad.js · Vingträdet (samlad.5 Fas 2)
   Path of Exile-inspirerat passivt färdighetsträd (67 noder):
   - 3 sammankopplade startklasser i ring: Stormseglaren, Skattjägaren, Väktaren
   - 3 startnoder + 39 transportnoder + 19 Notables + 6 Keystones = 67 noder
   - 1 färdighetspoäng per spelarnivå + bonuspoäng för första besegrade boss (nivå 20/40)
   - Respec: gratis första gången, därefter rimlig Coin-kostnad (100 % earn-only)
   - Automatiskt avstängt i Hardcore, Daglig bana & Duo (0 effekt)
   - Rör ALDRIG src/sim-core.js!
   ============================================================ */
(function () {
"use strict";

const STORAGE_KEY = "pfb_vingtrad_v1";
const MAP_SIZE = 1400;
const CX = 700, CY = 700;

/* ---------- Klasser ---------- */
const CLASSES = Object.freeze({
  storm: {
    id: "storm",
    color: "#38e8ff",
    glow: "rgba(56,232,255,0.45)",
    sv: { name: "Stormseglaren", short: "Rytm, fartringar & near-miss" },
    en: { name: "Stormglider", short: "Rhythm, speed rings & near-miss" }
  },
  treasure: {
    id: "treasure",
    color: "#facc15",
    glow: "rgba(250,204,21,0.45)",
    sv: { name: "Skattjägaren", short: "Coins, kryp, magnet & XP" },
    en: { name: "Treasure Hunter", short: "Coins, critters, magnet & XP" }
  },
  guardian: {
    id: "guardian",
    color: "#a78bfa",
    glow: "rgba(167,139,250,0.45)",
    sv: { name: "Väktaren", short: "Stabilitet, boss-skada & vindsköld" },
    en: { name: "Warden", short: "Stability, boss damage & wind shield" }
  },
  bridge: {
    id: "bridge",
    color: "#fcd34d",
    glow: "rgba(252,211,77,0.35)",
    sv: { name: "Vindbro", short: "Fri hybridväg mellan grenar" },
    en: { name: "Wind Bridge", short: "Free hybrid path between branches" }
  }
});

/* ---------- Polär hjälpare runt (700, 700) ---------- */
function pt(deg, r) {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.round(CX + Math.cos(rad) * r), y: Math.round(CY + Math.sin(rad) * r) };
}

/* ---------- 63 Noder: 3 start + 39 transport + 15 Notables + 6 Keystones ---------- */
// Sektorer:
//   Stormseglaren: centrum -30° (övre höger, -80° .. +20°)
//   Skattjägaren:  centrum +90° (nedåt, +40° .. +140°)
//   Väktaren:      centrum +210° (övre vänster, +160° .. +260°)
function mk(id, cls, tier, deg, r, icon, fx, sv, en) {
  const p = pt(deg, r);
  return Object.freeze({ id, cls, tier, x: p.x, y: p.y, icon, fx: Object.freeze(fx || {}), sv: Object.freeze(sv), en: Object.freeze(en) });
}

const NODES = Object.freeze([
  /* ===== 3 STARTKLASSER I RING (r = 148) ===== */
  mk("s_origin", "storm", "origin", -30, 148, "wind",
    { ringScorePct: 8, nearMissPct: 6 },
    { name: "Stormseglarens Sigill", desc: "Startnod för Stormseglaren. +8 % fartringspoäng och +6 % near-miss-poäng." },
    { name: "Stormglider's Seal", desc: "Starting node for Stormglider. +8% speed-ring score and +6% near-miss score." }),

  mk("t_origin", "treasure", "origin", 90, 148, "coin",
    { coinPct: 6, magnetPct: 8 },
    { name: "Skattjägarens Sigill", desc: "Startnod för Skattjägaren. +6 % Coin-intäkt och +8 % magnetradie." },
    { name: "Treasure Hunter's Seal", desc: "Starting node for Treasure Hunter. +6% Coin gain and +8% magnet radius." }),

  mk("g_origin", "guardian", "origin", 210, 148, "shield",
    { windRecoveryPct: 8, bossDmgPct: 6 },
    { name: "Väktarens Sigill", desc: "Startnod för Väktaren. +8 % mjukare vindby-återhämtning och +6 % boss-skada." },
    { name: "Warden's Seal", desc: "Starting node for Warden. +8% smoother gust recovery and +6% boss damage." }),

  /* ===== 3 HYBRIDBROAR I DEN INRE RINGEN (r = 152) ===== */
  mk("b_st", "bridge", "travel", 30, 152, "compass",
    { ringScorePct: 4, coinPct: 3 },
    { name: "Passadvindens Bro", desc: "Binder samman Stormseglaren och Skattjägaren. +4 % fartringspoäng, +3 % Coins." },
    { name: "Tradewind Bridge", desc: "Links Stormglider and Treasure Hunter. +4% speed-ring score, +3% Coins." }),

  mk("b_tg", "bridge", "travel", 150, 152, "compass",
    { coinPct: 3, windRecoveryPct: 4 },
    { name: "Kompassens Bro", desc: "Binder samman Skattjägaren och Väktaren. +3 % Coins, +4 % vindåterhämtning." },
    { name: "Compass Bridge", desc: "Links Treasure Hunter and Warden. +3% Coins, +4% gust recovery." }),

  /* ===== 4 NYA SIGNATUR-NOTABLES (SPE-114: Vindskärare, Fartkedja, Husdjurssynergi, Fenixfjäder) ===== */
  mk("s_windcutter", "storm", "notable", -48, 592, "wind",
    { windCutter: 1 },
    { name: "Vindskärare", desc: "3 near-miss i rad ger 2,5 s mjukare glidflykt med lugnare fallfart och vindspår." },
    { name: "Wind Cutter", desc: "3 near-misses in a row grant 2.5 s of smoother glide with gentler fall speed and wind trails." }),

  mk("s_speedchain", "storm", "notable", -12, 592, "ring",
    { speedChain: 1 },
    { name: "Fartkedja", desc: "Fartringar i rad bygger poängmultiplikator (×1,5 → ×2 → ×2,5). En missad ring nollställer kedjan." },
    { name: "Speed Chain", desc: "Consecutive speed rings build a score multiplier (×1.5 → ×2 → ×2.5). Missing a ring resets the chain." }),

  mk("t_petsynergy", "treasure", "notable", 72, 592, "paw",
    { petSynergy: 1 },
    { name: "Husdjurssynergi", desc: "Ditt aktiva husdjur flyger ut var 10:e sekund och fångar närmaste missade mynt eller kryp." },
    { name: "Pet Synergy", desc: "Your active pet swoops out every 10 seconds to grab the nearest missed coin or critter." }),

  mk("g_phoenix", "guardian", "notable", 192, 592, "phoenix",
    { phoenixFeather: 1 },
    { name: "Fenixfjäder", desc: "1 gång per runda överlever du en rörkrasch: röret sprängs med eldvåg och 0,65 s skydd, mot halverad streak." },
    { name: "Phoenix Feather", desc: "Once per run, survive a pipe crash: the pipe shatters in a fiery burst with 0.65 s grace, halving your streak." }),

  mk("b_gs", "bridge", "travel", 270, 152, "compass",
    { windRecoveryPct: 4, nearMissPct: 4 },
    { name: "Zenit-Bron", desc: "Binder samman Väktaren och Stormseglaren. +4 % vindåterhämtning, +4 % near-miss." },
    { name: "Zenith Bridge", desc: "Links Warden and Stormglider. +4% gust recovery, +4% near-miss." }),

  /* ===== STORMSEGLAREN (19 noder: 12 travel + 5 Notables + 2 Keystones) ===== */
  // Övre gren (-55° .. -76°) — Near-Miss & Flow
  mk("s_t1", "storm", "travel", -52, 232, "spark",
    { nearMissPct: 5 },
    { name: "Skarp Kant", desc: "+5 % bonuspoäng vid near-miss." },
    { name: "Razor Edge", desc: "+5% bonus score on near-miss." }),
  mk("s_t2", "storm", "travel", -66, 308, "spark",
    { nearMissPct: 6 },
    { name: "Fjäderlätt Marginal", desc: "+6 % bonuspoäng vid near-miss." },
    { name: "Hairline Margin", desc: "+6% bonus score on near-miss." }),
  mk("s_n1", "storm", "notable", -56, 386, "star",
    { nearMissPct: 14, flowBonusPct: 10 },
    { name: "Nära-Flow", desc: "Stor nod: +14 % near-miss-poäng och +10 % snabbare flow-streak." },
    { name: "Near-Flow", desc: "Notable: +14% near-miss score and +10% faster flow streak." }),
  mk("s_t3", "storm", "travel", -74, 444, "spark",
    { nearMissPct: 5, ringScorePct: 4 },
    { name: "Vindskär", desc: "+5 % near-miss-poäng och +4 % fartringspoäng." },
    { name: "Wind Shear", desc: "+5% near-miss score and +4% speed-ring score." }),
  mk("s_n2", "storm", "notable", -78, 526, "star",
    { nearMissPct: 15, ringBoostDurPct: 8 },
    { name: "Luftbåge", desc: "Stor nod: +15 % near-miss-poäng och +8 % längre fartrings-boost." },
    { name: "Air Arc", desc: "Notable: +15% near-miss score and +8% longer speed-ring boost." }),
  mk("s_k1", "storm", "keystone", -66, 594, "keystone",
    { nearMissPct: 60, flowDouble: 1, ksKnifeEdge: 1 },
    { name: "Knivsegg", desc: "Nyckelsten: Hög precision belönas kraftigt men kräver skarpare linjer.",
      upside: "+60 % near-miss-poäng och dubbel flow-streak",
      downside: "Near-miss-zonen är 20 % smalare" },
    { name: "Knife's Edge", desc: "Keystone: High precision is heavily rewarded but demands tighter lines.",
      upside: "+60% near-miss score and double flow streak",
      downside: "Near-miss zone is 20% narrower" }),

  // Mittengren (-30°) — Aerodynamik & Rytm
  mk("s_t4", "storm", "travel", -30, 244, "wind",
    { ringScorePct: 5 },
    { name: "Medvind", desc: "+5 % bonuspoäng från fartringar." },
    { name: "Tailwind", desc: "+5% bonus score from speed rings." }),
  mk("s_t5", "storm", "travel", -30, 336, "wind",
    { ringBoostDurPct: 6 },
    { name: "Strömlinje", desc: "+6 % längre boost från fartringar." },
    { name: "Streamline", desc: "+6% longer boost from speed rings." }),
  mk("s_n3", "storm", "notable", -30, 426, "star",
    { ringScorePct: 16, ringBoostDurPct: 10 },
    { name: "Vindfång", desc: "Stor nod: +16 % fartringspoäng och +10 % längre fartrings-boost." },
    { name: "Windcatcher", desc: "Notable: +16% speed-ring score and +10% longer speed-ring boost." }),
  mk("s_t6", "storm", "travel", -42, 494, "wind",
    { ringScorePct: 6 },
    { name: "Glidrytm", desc: "+6 % fartringspoäng." },
    { name: "Glide Rhythm", desc: "+6% speed-ring score." }),
  mk("s_t7", "storm", "travel", -18, 494, "wind",
    { ringBoostDurPct: 5, nearMissPct: 4 },
    { name: "Termikskjuts", desc: "+5 % fartrings-boost och +4 % near-miss-poäng." },
    { name: "Thermal Kick", desc: "+5% speed-ring boost and +4% near-miss score." }),

  // Undre gren (-8° .. +16°) — Fartringar & Virvel
  mk("s_t8", "storm", "travel", -8, 232, "ring",
    { ringScorePct: 5 },
    { name: "Ringfokus", desc: "+5 % bonuspoäng från fartringar." },
    { name: "Ring Focus", desc: "+5% bonus score from speed rings." }),
  mk("s_t9", "storm", "travel", 6, 308, "ring",
    { ringBoostDurPct: 5 },
    { name: "Virvelspår", desc: "+5 % längre fartrings-boost." },
    { name: "Vortex Wake", desc: "+5% longer speed-ring boost." }),
  mk("s_n4", "storm", "notable", -4, 386, "star",
    { ringScorePct: 15, ringCoinBonus: 1 },
    { name: "Strömryttare", desc: "Stor nod: +15 % fartringspoäng och varje fartring ger +1 extra Coin." },
    { name: "Current Rider", desc: "Notable: +15% speed-ring score and every speed ring grants +1 extra Coin." }),
  mk("s_t10", "storm", "travel", 14, 444, "ring",
    { ringScorePct: 6 },
    { name: "Jetström", desc: "+6 % bonuspoäng från fartringar." },
    { name: "Jetstream", desc: "+6% bonus score from speed rings." }),
  mk("s_n5", "storm", "notable", 18, 526, "star",
    { ringScorePct: 18, flowBonusPct: 12 },
    { name: "Fartvirvel", desc: "Stor nod: +18 % fartringspoäng och +12 % flow-streak-bonus." },
    { name: "Speed Vortex", desc: "Notable: +18% speed-ring score and +12% flow streak bonus." }),
  mk("s_k2", "storm", "keystone", 4, 594, "keystone",
    { ringScorePct: 45, ringBoostDurPct: 20, magnetPct: -15, ksEyeOfStorm: 1 },
    { name: "Orkanens Öga", desc: "Nyckelsten: Maximal utdelning ur fartringar mot snävare tajming.",
      upside: "+45 % fartringspoäng och +20 % längre boost",
      downside: "-15 % magnetradie och +8 % högre fartrings-toppfart" },
    { name: "Eye of the Hurricane", desc: "Keystone: Maximum payoff from speed rings at tighter timing.",
      upside: "+45% speed-ring score and +20% longer boost",
      downside: "-15% magnet radius and +8% higher speed-ring peak speed" }),
  mk("s_t11", "storm", "travel", -30, 560, "wind",
    { ringScorePct: 5, nearMissPct: 5 },
    { name: "Stormkärna", desc: "+5 % fartringspoäng och +5 % near-miss-poäng." },
    { name: "Storm Core", desc: "+5% speed-ring score and +5% near-miss score." }),
  mk("s_t12", "storm", "travel", 28, 360, "compass",
    { ringScorePct: 4, coinPct: 4 },
    { name: "Gyllene Bris", desc: "Yttre koppling mot Skattjägaren. +4 % fartringspoäng, +4 % Coins." },
    { name: "Golden Breeze", desc: "Outer link toward Treasure Hunter. +4% speed-ring score, +4% Coins." }),

  /* ===== SKATTJÄGAREN (19 noder: 12 travel + 5 Notables + 2 Keystones) ===== */
  // Höger gren (+68° .. +44°) — Coins & Guldmynt
  mk("t_t1", "treasure", "travel", 68, 232, "coin",
    { coinPct: 4 },
    { name: "Skarp Blick", desc: "+4 % Coins från mynt och hinder." },
    { name: "Keen Eye", desc: "+4% Coins from pickups and obstacles." }),
  mk("t_t2", "treasure", "travel", 54, 308, "coin",
    { coinPct: 5 },
    { name: "Myntglans", desc: "+5 % Coins under rundan." },
    { name: "Coin Gleam", desc: "+5% Coins during the run." }),
  mk("t_n1", "treasure", "notable", 64, 386, "star",
    { coinPct: 12, rareCoinPct: 15 },
    { name: "Guldöga", desc: "Stor nod: +12 % Coins och +15 % högre chans på silver- och guldmynt." },
    { name: "Gold Eye", desc: "Notable: +12% Coins and +15% higher chance for silver and gold coins." }),
  mk("t_t3", "treasure", "travel", 46, 444, "coin",
    { coinPct: 5, rareCoinPct: 5 },
    { name: "Skattspår", desc: "+5 % Coins och +5 % chans på sällsynta mynt." },
    { name: "Treasure Trail", desc: "+5% Coins and +5% rare coin chance." }),
  mk("t_n2", "treasure", "notable", 42, 526, "star",
    { coinPct: 14, creepBonusPct: 15 },
    { name: "Skattkarta", desc: "Stor nod: +14 % Coins och +15 % kryp-belöning." },
    { name: "Treasure Map", desc: "Notable: +14% Coins and +15% critter reward." }),
  mk("t_k1", "treasure", "keystone", 54, 594, "keystone",
    { coinPct: 35, rareCoinPct: 40, xpPct: -10, ksGreedCompass: 1 },
    { name: "Girigbukens Kompass", desc: "Nyckelsten: Enorm Coin-skörd på bekostnad av XP och skydd.",
      upside: "+35 % Coins och +40 % chans på sällsynta mynt",
      downside: "-10 % XP-takt och inga vindsköld-laddningar" },
    { name: "Miser's Compass", desc: "Keystone: Huge Coin harvest at the expense of XP and protection.",
      upside: "+35% Coins and +40% rare coin chance",
      downside: "-10% XP rate and no wind-shield charges" }),

  // Mittengren (+90°) — Magnet & Kryp
  mk("t_t4", "treasure", "travel", 90, 244, "magnet",
    { magnetPct: 6 },
    { name: "Vinddrag", desc: "+6 % magnetradie för mynt och kryp." },
    { name: "Draft Pull", desc: "+6% magnet radius for coins and critters." }),
  mk("t_t5", "treasure", "travel", 90, 336, "magnet",
    { magnetPct: 7 },
    { name: "Bärnstensglöd", desc: "+7 % magnetradie för mynt och kryp." },
    { name: "Amber Pull", desc: "+7% magnet radius for coins and critters." }),
  mk("t_n3", "treasure", "notable", 90, 426, "star",
    { magnetPct: 18, creepBonusPct: 12 },
    { name: "Magnetvinge", desc: "Stor nod: +18 % magnetradie och +12 % kryp-bonus." },
    { name: "Magnet Wing", desc: "Notable: +18% magnet radius and +12% critter bonus." }),
  mk("t_t6", "treasure", "travel", 78, 494, "coin",
    { coinPct: 5 },
    { name: "Fjäderpung", desc: "+5 % Coins under rundan." },
    { name: "Feather Pouch", desc: "+5% Coins during the run." }),
  mk("t_t7", "treasure", "travel", 102, 494, "xp",
    { xpPct: 6 },
    { name: "Lärd Flygare", desc: "+6 % XP-takt efter kvalificerade rundor." },
    { name: "Learned Flyer", desc: "+6% XP rate after qualifying runs." }),

  // Vänster gren (+112° .. +136°) — Kryp & XP
  mk("t_t8", "treasure", "travel", 112, 232, "xp",
    { xpPct: 5 },
    { name: "Snabb Insikt", desc: "+5 % XP-takt." },
    { name: "Quick Insight", desc: "+5% XP rate." }),
  mk("t_t9", "treasure", "travel", 126, 308, "xp",
    { creepBonusPct: 8 },
    { name: "Krypjakt", desc: "+8 % extra värde från insamlade kryp." },
    { name: "Critter Hunt", desc: "+8% extra value from collected critters." }),
  mk("t_n4", "treasure", "notable", 116, 386, "star",
    { creepBonusPct: 20, magnetPct: 10 },
    { name: "Krypsamlare", desc: "Stor nod: +20 % kryp-bonus och +10 % magnetradie." },
    { name: "Critter Collector", desc: "Notable: +20% critter bonus and +10% magnet radius." }),
  mk("t_t10", "treasure", "travel", 134, 444, "xp",
    { xpPct: 6 },
    { name: "Stjärnkarta", desc: "+6 % XP-takt." },
    { name: "Star Chart", desc: "+6% XP rate." }),
  mk("t_n5", "treasure", "notable", 138, 526, "star",
    { xpPct: 16, coinPct: 8 },
    { name: "Erfarenhetsvind", desc: "Stor nod: +16 % XP-takt och +8 % Coins." },
    { name: "Wind of Wisdom", desc: "Notable: +16% XP rate and +8% Coins." }),
  mk("t_k2", "treasure", "keystone", 124, 594, "keystone",
    { magnetPct: 40, xpPct: 25, ksMidasWind: 1 },
    { name: "Midas-Vind", desc: "Nyckelsten: Stark magnet och snabb XP, men fartringar ger ingen fartboost.",
      upside: "+40 % magnetradie och +25 % XP-takt",
      downside: "Fartringar ger ingen fartboost (bara bonuspoäng)" },
    { name: "Midas Wind", desc: "Keystone: Strong magnet and fast XP, but speed rings grant no speed boost.",
      upside: "+40% magnet radius and +25% XP rate",
      downside: "Speed rings give no speed boost (bonus score only)" }),
  mk("t_t11", "treasure", "travel", 90, 560, "coin",
    { coinPct: 5, xpPct: 5 },
    { name: "Skattkärna", desc: "+5 % Coins och +5 % XP-takt." },
    { name: "Treasure Core", desc: "+5% Coins and +5% XP rate." }),
  mk("t_t12", "treasure", "travel", 148, 360, "compass",
    { xpPct: 4, windRecoveryPct: 4 },
    { name: "Väktarens Skatt", desc: "Yttre koppling mot Väktaren. +4 % XP-takt, +4 % vindåterhämtning." },
    { name: "Warden's Hoard", desc: "Outer link toward Warden. +4% XP rate, +4% gust recovery." }),

  /* ===== VÄKTAREN (19 noder: 12 travel + 5 Notables + 2 Keystones) ===== */
  // Undre gren (+188° .. +164°) — Stabilitet & Vindåterhämtning
  mk("g_t1", "guardian", "travel", 188, 232, "shield",
    { windRecoveryPct: 5 },
    { name: "Fast Kurs", desc: "+5 % mjukare återhämtning efter vindbyar." },
    { name: "Steady Course", desc: "+5% smoother recovery after wind gusts." }),
  mk("g_t2", "guardian", "travel", 174, 308, "shield",
    { windRecoveryPct: 6 },
    { name: "Tung Fjäderdräkt", desc: "+6 % bättre motstånd mot sidvind." },
    { name: "Heavy Plumage", desc: "+6% better resistance against gusts." }),
  mk("g_n1", "guardian", "notable", 184, 386, "star",
    { windRecoveryPct: 14 },
    { name: "Vindankare", desc: "Stor nod: +14 % mjukare återhämtning efter vindbyar och termik." },
    { name: "Wind Anchor", desc: "Notable: +14% smoother recovery after wind gusts and thermals." }),
  mk("g_t3", "guardian", "travel", 166, 444, "shield",
    { windRecoveryPct: 5, bossDmgPct: 3 },
    { name: "Järnvinge", desc: "+5 % vindåterhämtning och +3 % boss-skada." },
    { name: "Iron Wing", desc: "+5% gust recovery and +3% boss damage." }),
  mk("g_n2", "guardian", "notable", 162, 526, "star",
    { shieldChargeEvery: 16, windRecoveryPct: 8 },
    { name: "Sköldladdning", desc: "Stor nod: Var 16:e felfria hinder laddar 1 vindsköld (max 1, aldrig mot mark)." },
    { name: "Shield Charge", desc: "Notable: Every 16 clean obstacles charges 1 wind shield (max 1, never vs ground)." }),
  mk("g_k1", "guardian", "keystone", 174, 594, "keystone",
    { shieldChargeEvery: 12, coinPct: -15, ksShieldForge: 1 },
    { name: "Sköldsmide", desc: "Nyckelsten: Skicklighetsladdad vindsköld snabbare, men mindre Coin-skörd.",
      upside: "Laddar 1 vindsköld var 12:e hinder eller var 4:e fartring (max 1)",
      downside: "-15 % Coin-intäkt under rundan" },
    { name: "Shieldforge", desc: "Keystone: Faster skill-charged wind shield, at lower Coin income.",
      upside: "Charges 1 wind shield every 12 obstacles or 4 speed rings (max 1)",
      downside: "-15% Coin income during the run" }),

  // Mittengren (+210°) — Balans & Stålvinge
  mk("g_t4", "guardian", "travel", 210, 244, "shield",
    { bossDmgPct: 5 },
    { name: "Skarp Näbb", desc: "+5 % skada mot bossar och minibossar." },
    { name: "Keen Beak", desc: "+5% damage against bosses and minibosses." }),
  mk("g_t5", "guardian", "travel", 210, 336, "shield",
    { bossPhasePct: 6 },
    { name: "Fasrytm", desc: "+6 % snabbare fasbonus i bossfajter." },
    { name: "Phase Rhythm", desc: "+6% faster phase bonus in boss fights." }),
  mk("g_n3", "guardian", "notable", 210, 426, "star",
    { windRecoveryPct: 12, bossDmgPct: 10 },
    { name: "Stålvinge", desc: "Stor nod: +12 % vindåterhämtning och +10 % boss-skada." },
    { name: "Steelwing", desc: "Notable: +12% gust recovery and +10% boss damage." }),
  mk("g_t6", "guardian", "travel", 198, 494, "shield",
    { windRecoveryPct: 5 },
    { name: "Lugnt Glid", desc: "+5 % mjukare vindby-återhämtning." },
    { name: "Calm Glide", desc: "+5% smoother gust recovery." }),
  mk("g_t7", "guardian", "travel", 222, 494, "boss",
    { bossDmgPct: 6 },
    { name: "Boss-Fokus", desc: "+6 % skada mot bossar." },
    { name: "Boss Focus", desc: "+6% damage against bosses." }),

  // Övre gren (+232° .. +256°) — Boss-skada & Fasbonus
  mk("g_t8", "guardian", "travel", 232, 232, "boss",
    { bossDmgPct: 5 },
    { name: "Jägarinstinkt", desc: "+5 % skada mot bossar." },
    { name: "Hunter Instinct", desc: "+5% damage against bosses." }),
  mk("g_t9", "guardian", "travel", 246, 308, "boss",
    { bossPhasePct: 7 },
    { name: "Fasbrytare", desc: "+7 % snabbare fasbonus mot bossar." },
    { name: "Phase Breaker", desc: "+7% faster phase bonus against bosses." }),
  mk("g_n4", "guardian", "notable", 236, 386, "star",
    { bossDmgPct: 14, bossPhasePct: 10 },
    { name: "Bossbrytare", desc: "Stor nod: +14 % boss-skada och +10 % snabbare fasbonus." },
    { name: "Bossbreaker", desc: "Notable: +14% boss damage and +10% faster phase bonus." }),
  mk("g_t10", "guardian", "travel", 254, 444, "boss",
    { bossDmgPct: 6 },
    { name: "Tung Stöt", desc: "+6 % boss-skada." },
    { name: "Heavy Strike", desc: "+6% boss damage." }),
  mk("g_n5", "guardian", "notable", 258, 526, "star",
    { bossPhasePct: 16, bossDmgPct: 10 },
    { name: "Fasväktare", desc: "Stor nod: +16 % fasbonus och +10 % boss-skada." },
    { name: "Phase Warden", desc: "Notable: +16% phase bonus and +10% boss damage." }),
  mk("g_k2", "guardian", "keystone", 244, 594, "keystone",
    { bossDmgPct: 30, bossPhasePct: 25, ksGiantSlayer: 1 },
    { name: "Jättejägare", desc: "Nyckelsten: Förödande mot bossar, men vindbyar slår hårdare i vanliga banor.",
      upside: "+30 % boss-skada och +25 % snabbare fasbonus",
      downside: "+12 % starkare vindbyar i vanliga banor" },
    { name: "Giant Slayer", desc: "Keystone: Devastating against bosses, but gusts hit harder in normal levels.",
      upside: "+30% boss damage and +25% faster phase bonus",
      downside: "+12% stronger wind gusts in normal levels" }),
  mk("g_t11", "guardian", "travel", 210, 560, "boss",
    { bossDmgPct: 5, windRecoveryPct: 5 },
    { name: "Väktarkärna", desc: "+5 % boss-skada och +5 % vindåterhämtning." },
    { name: "Warden Core", desc: "+5% boss damage and +5% gust recovery." }),
  mk("g_t12", "guardian", "travel", 268, 360, "compass",
    { bossDmgPct: 4, nearMissPct: 4 },
    { name: "Stormväktarens Länk", desc: "Yttre koppling mot Stormseglaren. +4 % boss-skada, +4 % near-miss." },
    { name: "Stormwarden Link", desc: "Outer link toward Stormglider. +4% boss damage, +4% near-miss." })
]);

/* ---------- Kopplingar (kanter) ---------- */
const EDGES = Object.freeze([
  // Inre klassring (alla 3 klasser sammankopplade!)
  ["s_origin", "b_st"], ["b_st", "t_origin"],
  ["t_origin", "b_tg"], ["b_tg", "g_origin"],
  ["g_origin", "b_gs"], ["b_gs", "s_origin"],

  // Stormseglaren
  ["s_origin", "s_t1"], ["s_origin", "s_t4"], ["s_origin", "s_t8"],
  ["s_t1", "s_t2"], ["s_t2", "s_n1"], ["s_n1", "s_t3"], ["s_t3", "s_n2"], ["s_n2", "s_k1"],
  ["s_t4", "s_t5"], ["s_t5", "s_n3"], ["s_n3", "s_t6"], ["s_n3", "s_t7"],
  ["s_t6", "s_t11"], ["s_t7", "s_t11"], ["s_t6", "s_n2"], ["s_t7", "s_n5"],
  ["s_t11", "s_k1"], ["s_t11", "s_k2"],
  ["s_t8", "s_t9"], ["s_t9", "s_n4"], ["s_n4", "s_t10"], ["s_t10", "s_n5"], ["s_n5", "s_k2"],
  ["s_t1", "s_t4"], ["s_t4", "s_t8"], ["s_n1", "s_n3"], ["s_n3", "s_n4"],
  ["s_t9", "s_t12"], ["s_t12", "t_t2"], // yttre hybridbro Storm <-> Skatt

  // Skattjägaren
  ["t_origin", "t_t1"], ["t_origin", "t_t4"], ["t_origin", "t_t8"],
  ["t_t1", "t_t2"], ["t_t2", "t_n1"], ["t_n1", "t_t3"], ["t_t3", "t_n2"], ["t_n2", "t_k1"],
  ["t_t4", "t_t5"], ["t_t5", "t_n3"], ["t_n3", "t_t6"], ["t_n3", "t_t7"],
  ["t_t6", "t_t11"], ["t_t7", "t_t11"], ["t_t6", "t_n2"], ["t_t7", "t_n5"],
  ["t_t11", "t_k1"], ["t_t11", "t_k2"],
  ["t_t8", "t_t9"], ["t_t9", "t_n4"], ["t_n4", "t_t10"], ["t_t10", "t_n5"], ["t_n5", "t_k2"],
  ["t_t1", "t_t4"], ["t_t4", "t_t8"], ["t_n1", "t_n3"], ["t_n3", "t_n4"],
  ["t_t9", "t_t12"], ["t_t12", "g_t2"], // yttre hybridbro Skatt <-> Väktare

  // Väktaren
  ["g_origin", "g_t1"], ["g_origin", "g_t4"], ["g_origin", "g_t8"],
  ["g_t1", "g_t2"], ["g_t2", "g_n1"], ["g_n1", "g_t3"], ["g_t3", "g_n2"], ["g_n2", "g_k1"],
  ["g_t4", "g_t5"], ["g_t5", "g_n3"], ["g_n3", "g_t6"], ["g_n3", "g_t7"],
  ["g_t6", "g_t11"], ["g_t7", "g_t11"], ["g_t6", "g_n2"], ["g_t7", "g_n5"],
  ["g_t11", "g_k1"], ["g_t11", "g_k2"],
  ["g_t8", "g_t9"], ["g_t9", "g_n4"], ["g_n4", "g_t10"], ["g_t10", "g_n5"], ["g_n5", "g_k2"],
  ["g_t1", "g_t4"], ["g_t4", "g_t8"], ["g_n1", "g_n3"], ["g_n3", "g_n4"],
  ["g_t9", "g_t12"], ["g_t12", "s_t2"], // yttre hybridbro Väktare <-> Storm
  // Kopplingar till de 4 nya Signatur-Notables
  ["s_t6", "s_windcutter"], ["s_t11", "s_windcutter"],
  ["s_t7", "s_speedchain"], ["s_t11", "s_speedchain"],
  ["t_t6", "t_petsynergy"], ["t_t11", "t_petsynergy"],
  ["g_t6", "g_phoenix"], ["g_t11", "g_phoenix"]
]);

const NODE_MAP = Object.create(null);
const ADJ = Object.create(null);
for (const n of NODES) { NODE_MAP[n.id] = n; ADJ[n.id] = []; }
for (const [a, b] of EDGES) {
  if (NODE_MAP[a] && NODE_MAP[b]) {
    if (!ADJ[a].includes(b)) ADJ[a].push(b);
    if (!ADJ[b].includes(a)) ADJ[b].push(a);
  }
}

const ORIGIN_IDS = Object.freeze(["s_origin", "t_origin", "g_origin"]);

/* ---------- Sparning (SafeStorage -> respekterar pfb_sam_ i staging) ---------- */
function defaultState() {
  return { v: 1, allocated: [], respecsUsed: 0, bossBonuses: [] };
}

function loadState() {
  try {
    const raw = window.SafeStorage ? SafeStorage.get(STORAGE_KEY) : localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const d = JSON.parse(raw);
    const out = defaultState();
    if (Array.isArray(d.allocated)) out.allocated = d.allocated.filter(id => !!NODE_MAP[id]);
    out.respecsUsed = Math.max(0, d.respecsUsed | 0);
    if (Array.isArray(d.bossBonuses)) out.bossBonuses = d.bossBonuses.filter(x => typeof x === "string");
    return out;
  } catch (e) { return defaultState(); }
}

let state = loadState();
const listeners = [];

function persist() {
  try {
    const s = JSON.stringify(state);
    if (window.SafeStorage) SafeStorage.set(STORAGE_KEY, s);
    else localStorage.setItem(STORAGE_KEY, s);
  } catch (e) {}
  for (const fn of listeners) { try { fn(state); } catch (e) {} }
}

/* ---------- Spelarnivå & Färdighetspoäng ---------- */
const MAX_POINTS = 34;
const MAX_KEYSTONES = 2;

function levelToSkillPoints(unlockedLevel) {
  const u = Math.max(1, Math.min(200, Math.floor(Number(unlockedLevel) || 1)));
  // Snabb start dag 1: bana 1–5 ger 1 p/bana (5 p => första Notable efter ~5 banor),
  // därefter 19 p jämnt spridda över bana 6–200 => max 24 banpoäng + 10 bosspoäng = 34 poäng.
  if (u <= 5) return u;
  return 5 + Math.min(19, Math.floor(((u - 5) * 19) / 195));
}

function getPlayerLevel() {
  let lvl = 1;
  try {
    if (window.MONET && MONET.currentSeason && MONET.seasonState && MONET.tierOf) {
      const s = MONET.currentSeason(), st = MONET.seasonState(s.id);
      const tier = MONET.tierOf(st.xp || 0);
      lvl = Math.max(lvl, tier + 1);
    }
  } catch (e) {}
  try {
    if (window.DipwingStars && DipwingStars.totalStars) {
      const stars = DipwingStars.totalStars() | 0;
      lvl = Math.max(lvl, 1 + Math.floor(stars / 8));
    }
  } catch (e) {}
  try {
    const raw = window.SafeStorage ? SafeStorage.get("pfb_save_v2") : localStorage.getItem("pfb_save_v2");
    if (raw) {
      const d = JSON.parse(raw);
      const unl = (d && d.progress && d.progress.unlocked) || (d && d.unlocked) || 1;
      lvl = Math.max(lvl, Math.min(200, unl | 0));
    }
  } catch (e) {}
  return Math.max(1, Math.min(200, lvl | 0));
}

function getTestBonusPoints() {
  try {
    const q = new URLSearchParams(location.search);
    const vp = q.get("vtpts");
    if (vp != null && /^\d+$/.test(vp)) return Math.min(MAX_POINTS, Number(vp));
    if (q.get("showall") === "1" || (window.GAME_BUILD && GAME_BUILD.testUnlockAll)) return 18;
  } catch (e) {}
  return 0;
}

function syncBossBonuses() {
  try {
    const raw = window.SafeStorage ? SafeStorage.get("pfb_boss_v1") : localStorage.getItem("pfb_boss_v1");
    if (!raw) return;
    const d = JSON.parse(raw);
    if (!d || typeof d !== "object") return;
    let changed = false;
    const mark = key => { if (key && !state.bossBonuses.includes(key)) { state.bossBonuses.push(key); changed = true; } };
    if (d.defeated && typeof d.defeated === "object") {
      for (const k of Object.keys(d.defeated)) if (d.defeated[k]) mark("boss:" + k);
    }
    if (d.worlds && typeof d.worlds === "object") {
      for (const w of Object.keys(d.worlds)) {
        const wd = d.worlds[w];
        if (wd && wd.minibossDefeated) mark("mini:" + w);
        if (wd && wd.bossDefeated) mark("boss:" + w);
      }
    }
    if (changed) persist();
  } catch (e) {}
}

function recordBossDefeat(bossKey) {
  if (!bossKey || typeof bossKey !== "string") return false;
  if (state.bossBonuses.includes(bossKey)) return false;
  state.bossBonuses.push(bossKey);
  persist();
  return true;
}

function getTotalPoints() {
  syncBossBonuses();
  const base = levelToSkillPoints(getPlayerLevel()) + Math.min(10, state.bossBonuses.length);
  const testPts = getTestBonusPoints();
  return Math.min(MAX_POINTS, Math.max(base, testPts));
}

function getAllocatedKeystones() {
  let c = 0;
  for (const id of state.allocated) if (NODE_MAP[id] && NODE_MAP[id].tier === "keystone") c++;
  return c;
}

function getSpentPoints() { return state.allocated.length; }
function getAvailablePoints() { return Math.max(0, getTotalPoints() - getSpentPoints()); }

/* ---------- Allokering & Respec ---------- */
function isAllocated(id) { return state.allocated.includes(id); }

function canAllocate(id) {
  if (!NODE_MAP[id]) return { ok: false, reason: "invalid" };
  if (isAllocated(id)) return { ok: false, reason: "owned" };
  if (getAvailablePoints() <= 0) return { ok: false, reason: "nopoints" };
  if (NODE_MAP[id].tier === "keystone" && getAllocatedKeystones() >= MAX_KEYSTONES) return { ok: false, reason: "max_keystones" };
  // Första noden kan vara vilken som helst av de 3 startklasserna!
  if (state.allocated.length === 0) {
    return ORIGIN_IDS.includes(id) ? { ok: true } : { ok: false, reason: "origin" };
  }
  // Annars måste noden vara kopplad till en redan aktiverad nod (eller vara en startklass om man vill öppna ny)
  const neighbors = ADJ[id] || [];
  for (const nb of neighbors) if (isAllocated(nb)) return { ok: true };
  return { ok: false, reason: "unconnected" };
}

function allocate(id) {
  const c = canAllocate(id);
  if (!c.ok) return c;
  state.allocated.push(id);
  persist();
  return { ok: true, id, available: getAvailablePoints() };
}

function getRespecCost() {
  if (state.allocated.length === 0) return 0;
  if (state.respecsUsed === 0) return 0; // Första återställningen är GRATIS!
  return 150 + Math.min(350, (state.respecsUsed - 1) * 50);
}

function respec() {
  if (state.allocated.length === 0) return { ok: false, reason: "empty" };
  const cost = getRespecCost();
  if (cost > 0) {
    if (!window.SaveV2 || !SaveV2.spendCoins) return { ok: false, reason: "no_wallet" };
    const tx = "vingtrad-respec:" + Date.now() + ":" + state.respecsUsed;
    const r = SaveV2.spendCoins(cost, tx, "vingtrad-respec");
    if (!r || !r.ok) return { ok: false, reason: "coins", cost };
  }
  state.allocated = [];
  state.respecsUsed++;
  persist();
  return { ok: true, cost, available: getAvailablePoints() };
}

/* ---------- Rättvisa tävlingslägen (Hardcore, Daglig & Duo = 0 effekt) ---------- */
function isActiveForMode(runMode, isHardcore) {
  if (isHardcore) return false;
  const m = String(runMode || "adventure").toLowerCase();
  if (m === "hardcore" || m === "daily" || m === "duo" || m === "scout" || m === "p2p" || m === "room") return false;
  try {
    if (window.ModesCore && ModesCore.active && ModesCore.active()) {
      const mk = ModesCore.currentKind ? ModesCore.currentKind() : "";
      if (mk === "duo" || mk === "daily" || mk === "hardcore") return false;
    }
  } catch (e) {}
  return m === "adventure" || m === "endless";
}

const NEUTRAL_STATS = Object.freeze({
  active: false,
  nodeCount: 0,
  ringScoreMul: 1,
  ringBoostDurMul: 1,
  ringBoostSpeedMul: 1,
  ringBoostDisabled: false,
  ringCoinBonus: 0,
  nearMissMul: 1,
  nearMissZoneMul: 1,
  flowBonusMul: 1,
  flowDouble: false,
  coinMul: 1,
  rareCoinMul: 1,
  creepMul: 1,
  magnetMul: 1,
  xpMul: 1,
  windRecoveryMul: 1, // < 1 betyder mjukare vindby; > 1 betyder starkare vindby (Jättejägare)
  bossDmgMul: 1,
  bossPhaseMul: 1,
  shieldChargeEvery: 0, // 0 = ingen sköld; >0 = ladda 1 sköld per N felfria hinder (aldrig passiv odödlighet)
  shieldRingEvery: 0,   // 0 = ingen; 4 = ladda 1 sköld per 4 fartringar (Sköldsmide)
  phoenixFeather: false,
  windCutter: false,
  speedChain: false,
  petSynergy: false
});

function computeStats(runMode, isHardcore, overrideAllocated) {
  if (!isActiveForMode(runMode, isHardcore)) return NEUTRAL_STATS;
  const alloc = Array.isArray(overrideAllocated) ? overrideAllocated : state.allocated;
  if (!alloc.length) return Object.freeze(Object.assign({}, NEUTRAL_STATS, { active: true }));

  let ringScorePct = 0, ringBoostDurPct = 0, ringCoinBonus = 0;
  let nearMissPct = 0, flowBonusPct = 0, flowDouble = false;
  let coinPct = 0, rareCoinPct = 0, creepBonusPct = 0, magnetPct = 0, xpPct = 0;
  let windRecoveryPct = 0, bossDmgPct = 0, bossPhasePct = 0;
  let shieldChargeEvery = 0;
  let ksKnifeEdge = false, ksEyeOfStorm = false, ksGreedCompass = false, ksMidasWind = false, ksShieldForge = false, ksGiantSlayer = false;
  let phoenixFeather = false, windCutter = false, speedChain = false, petSynergy = false;

  for (const id of alloc) {
    const n = NODE_MAP[id];
    if (!n || !n.fx) continue;
    const f = n.fx;
    if (f.ringScorePct) ringScorePct += f.ringScorePct;
    if (f.ringBoostDurPct) ringBoostDurPct += f.ringBoostDurPct;
    if (f.ringCoinBonus) ringCoinBonus += f.ringCoinBonus;
    if (f.nearMissPct) nearMissPct += f.nearMissPct;
    if (f.flowBonusPct) flowBonusPct += f.flowBonusPct;
    if (f.flowDouble) flowDouble = true;
    if (f.coinPct) coinPct += f.coinPct;
    if (f.rareCoinPct) rareCoinPct += f.rareCoinPct;
    if (f.creepBonusPct) creepBonusPct += f.creepBonusPct;
    if (f.magnetPct) magnetPct += f.magnetPct;
    if (f.xpPct) xpPct += f.xpPct;
    if (f.windRecoveryPct) windRecoveryPct += f.windRecoveryPct;
    if (f.bossDmgPct) bossDmgPct += f.bossDmgPct;
    if (f.bossPhasePct) bossPhasePct += f.bossPhasePct;
    if (f.shieldChargeEvery) shieldChargeEvery = shieldChargeEvery ? Math.min(shieldChargeEvery, f.shieldChargeEvery) : f.shieldChargeEvery;
    if (f.ksKnifeEdge) ksKnifeEdge = true;
    if (f.ksEyeOfStorm) ksEyeOfStorm = true;
    if (f.ksGreedCompass) ksGreedCompass = true;
    if (f.ksMidasWind) ksMidasWind = true;
    if (f.ksShieldForge) ksShieldForge = true;
    if (f.ksGiantSlayer) ksGiantSlayer = true;
    if (f.phoenixFeather) phoenixFeather = true;
    if (f.windCutter) windCutter = true;
    if (f.speedChain) speedChain = true;
    if (f.petSynergy) petSynergy = true;
  }

  // Avvägningar & hårda balanstak (aldrig passiv odödlighet eller sönderbruten ekonomi)
  if (ksGreedCompass) shieldChargeEvery = 0; // Girigbukens Kompass stänger av sköldladdningar
  const clampedWindRec = Math.min(35, Math.max(0, windRecoveryPct)); // max 35 % vinddämpning
  let windRecoveryMul = 1 - clampedWindRec / 100;
  if (ksGiantSlayer) windRecoveryMul *= 1.12; // Jättejägare: +12 % starkare vindbyar

  return Object.freeze({
    active: true,
    nodeCount: alloc.length,
    ringScoreMul: 1 + Math.min(1.5, Math.max(-0.5, ringScorePct / 100)),
    ringBoostDurMul: 1 + Math.min(0.6, Math.max(-0.5, ringBoostDurPct / 100)),
    ringBoostSpeedMul: ksEyeOfStorm ? 1.08 : 1.0,
    ringBoostDisabled: ksMidasWind,
    ringCoinBonus: Math.min(2, ringCoinBonus),
    nearMissMul: 1 + Math.min(1.5, Math.max(-0.5, nearMissPct / 100)),
    nearMissZoneMul: ksKnifeEdge ? 0.8 : 1.0,
    flowBonusMul: 1 + Math.min(0.6, flowBonusPct / 100),
    flowDouble,
    coinMul: 1 + Math.min(0.85, Math.max(-0.3, coinPct / 100)),
    rareCoinMul: 1 + Math.min(1.0, rareCoinPct / 100),
    creepMul: 1 + Math.min(0.8, creepBonusPct / 100),
    magnetMul: 1 + Math.min(0.75, Math.max(-0.25, magnetPct / 100)),
    xpMul: 1 + Math.min(0.75, Math.max(-0.2, xpPct / 100)),
    windRecoveryMul,
    bossDmgMul: 1 + Math.min(0.85, bossDmgPct / 100),
    bossPhaseMul: 1 + Math.min(0.75, bossPhasePct / 100),
    shieldChargeEvery: shieldChargeEvery,
    shieldRingEvery: (ksShieldForge && !ksGreedCompass) ? 4 : 0,
    phoenixFeather,
    windCutter,
    speedChain,
    petSynergy
  });
}

/* ---------- Publika API ---------- */
const api = {
  MAP_SIZE, CX, CY,
  CLASSES, NODES, EDGES, NODE_MAP, ADJ, ORIGIN_IDS, NEUTRAL_STATS,
  getState: () => ({ allocated: state.allocated.slice(), respecsUsed: state.respecsUsed, bossBonuses: state.bossBonuses.slice() }),
  reload: () => { state = loadState(); },
  getPlayerLevel,
  getTotalPoints,
  getSpentPoints,
  MAX_POINTS, MAX_KEYSTONES, levelToSkillPoints, getAllocatedKeystones,
  getAvailablePoints,
  isAllocated,
  canAllocate,
  allocate,
  getRespecCost,
  respec,
  recordBossDefeat,
  isActiveForMode,
  computeStats,
  onChange: fn => { if (typeof fn === "function") listeners.push(fn); },
  // För deterministiska exploit-tester:
  _setStateForTest(alloc) { state.allocated = Array.isArray(alloc) ? alloc.filter(id => !!NODE_MAP[id]) : []; },
  _allNodeIds: () => NODES.map(n => n.id)
};

window.Vingtrad = api;
})();
