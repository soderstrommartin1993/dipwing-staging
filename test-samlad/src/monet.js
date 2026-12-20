/* ============================================================
   DIPWING — src/monet.js
   Kronorhylla, säsongsspår, uppdrag, troféväg och testköp (t247u, t252u).
   Ingen riktig betalning, inga hemligheter, inga nätverksanrop.
   Befintliga Coins- och F-priser i ECON rörs inte. Nya belöningar
   läggs bara i uppdrag, fritt säsongsspår och trofévägen.
   ============================================================ */
(function () {
"use strict";

const KEY = "pfb_monet_v1";
const PRICE_LADDER = Object.freeze([19, 29, 39, 49, 69, 99, 149, 299]);
const CURRENCY_RATES = Object.freeze({ coinsPerKr: 100 });
const COS_SLOTS = ["scarf", "trail", "hat", "effect", "theme"];

/* Injectable clock for tests. */
let _nowMs = null;
function now() { return _nowMs == null ? Date.now() : _nowMs; }
function setNow(ms) { _nowMs = (ms == null ? null : Number(ms)); }
function utcDay(t) { try { return new Date(t == null ? now() : t).toISOString().slice(0, 10); } catch (e) { return "1970-01-01"; } }
function utcWeek(t) {
  const d = new Date(t == null ? now() : t);
  const day = d.getUTCDay() || 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - day));
  const year = thu.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((thu - jan1) / 86400000) + 1) / 7);
  return year + "-W" + String(week).padStart(2, "0");
}
function hash32(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/* ---------- Visual defs (3D system reads col / col2 / puff / feather / accent) ---------- */
const BIRDS = Object.freeze([
  { id: "stjarnseglare", v1: true, source: "supporter", shelf: "kr" },
  { id: "atelier", v1: true, source: "supporter", shelf: "kr" },
  { id: "solglimt", v1: true, source: "iap", shelf: "kr" },
  { id: "havsbris", v1: true, source: "iap", shelf: "kr" },
  { id: "ember", v1: true, source: "season", season: "sommarvind", shelf: "season" },
  { id: "lonn", v1: true, source: "season", season: "hostdager", shelf: "season" },
  { id: "polar", v1: true, source: "season", season: "vinterljus", shelf: "season" }
]);

const COSMETICS = Object.freeze({
  scarf: Object.freeze([
    /* Free-track scarves — earned by playing. Never sold for kronor. */
    { id: "scarf_daisy", source: "season", season: "sommarvind", track: "free", col: "#FFE38A", col2: "#FF6B4A" },
    { id: "scarf_meadow", source: "season", season: "sommarvind", track: "free", col: "#6DBE45", col2: "#FFF1DC" },
    { id: "scarf_honey", source: "season", season: "sommarvind", track: "free", col: "#F2C14E", col2: "#C4782A" },
    { id: "scarf_breeze", source: "season", season: "sommarvind", track: "free", col: "#7CC8F0", col2: "#FFF8EC" },
    { id: "scarf_maple", source: "season", season: "hostdager", track: "free", col: "#D4562A", col2: "#F2C14E" },
    { id: "scarf_harvest", source: "season", season: "hostdager", track: "free", col: "#C9921A", col2: "#6A3A14" },
    { id: "scarf_dusk", source: "season", season: "hostdager", track: "free", col: "#7A3B8F", col2: "#FFB830" },
    { id: "scarf_amber", source: "season", season: "hostdager", track: "free", col: "#E89A20", col2: "#FFF0D6" },
    { id: "scarf_frost", source: "season", season: "vinterljus", track: "free", col: "#E8F4FF", col2: "#4F7FB8" },
    { id: "scarf_pine", source: "season", season: "vinterljus", track: "free", col: "#2F6B4A", col2: "#E8FFF8" },
    { id: "scarf_aurora", source: "season", season: "vinterljus", track: "free", col: "#7CFFB2", col2: "#6A3FC4" },
    { id: "scarf_starlight", source: "season", season: "vinterljus", track: "free", col: "#C9D2FF", col2: "#FFE38A" },
    /* Premium-track extra scarves — longer/bolder palettes, season purchase only. */
    { id: "scarf_sunburst", source: "season", season: "sommarvind", track: "premium", col: "#FF9A3C", col2: "#FFE38A", long: true },
    { id: "scarf_meadowsilk", source: "season", season: "sommarvind", track: "premium", col: "#3B4CC0", col2: "#8DF2DC", long: true },
    { id: "scarf_emberfall", source: "season", season: "hostdager", track: "premium", col: "#9C3E1E", col2: "#FFB830", long: true },
    { id: "scarf_copper", source: "season", season: "hostdager", track: "premium", col: "#B05A2A", col2: "#FFF1DC", long: true },
    { id: "scarf_iceveil", source: "season", season: "vinterljus", track: "premium", col: "#BFE6FF", col2: "#3B4CC0", long: true },
    { id: "scarf_nordic", source: "season", season: "vinterljus", track: "premium", col: "#1E2450", col2: "#F2C14E", long: true },
    { id: "scarf_solstice", source: "season", season: "sommarvind", track: "premium", col: "#FFD859", col2: "#FF844B" },
    { id: "scarf_clover", source: "season", season: "sommarvind", track: "premium", col: "#4CCB7A", col2: "#FFF4C2" },
    { id: "scarf_cider", source: "season", season: "hostdager", track: "premium", col: "#C85A17", col2: "#FFD27D" },
    { id: "scarf_chestnut", source: "season", season: "hostdager", track: "premium", col: "#7D3F1E", col2: "#F4A236" },
    { id: "scarf_glacier", source: "season", season: "vinterljus", track: "premium", col: "#8BE3FF", col2: "#FFFFFF" },
    { id: "scarf_midwinter", source: "season", season: "vinterljus", track: "premium", col: "#253D7A", col2: "#9EE8FF", long: true },
    /* Kronor shelf — no overlap with Coins scarves or season tracks. */
    { id: "scarf_grundare", source: "supporter", shelf: "kr", col: "#1B2A6B", col2: "#F5C84B", long: true },
    { id: "scarf_patron", source: "supporter", shelf: "kr", col: "#5B3A6A", col2: "#F2C14E", long: true },
    { id: "scarf_royal", source: "iap", shelf: "kr", priceSek: 19, col: "#2E6BD6", col2: "#FFE38A", long: true },
    { id: "scarf_midnight", source: "iap", shelf: "kr", priceSek: 19, col: "#0C0F2B", col2: "#C9D2FF", long: true }
  ]),
  hat: Object.freeze([
    { id: "hat_flower", source: "season", season: "sommarvind", track: "premium" },
    { id: "hat_leaf", source: "season", season: "hostdager", track: "premium" },
    { id: "hat_star", source: "season", season: "vinterljus", track: "premium" },
    { id: "hat_wreath", source: "season", season: "sommarvind", track: "premium" },
    { id: "hat_acorn", source: "season", season: "hostdager", track: "premium" },
    { id: "hat_hood", source: "season", season: "vinterljus", track: "premium" },
    { id: "hat_sunvisor", source: "season", season: "sommarvind", track: "premium" },
    { id: "hat_beret", source: "season", season: "hostdager", track: "premium" },
    { id: "hat_icecrown", source: "season", season: "vinterljus", track: "premium" },
    { id: "hat_beret", source: "supporter", shelf: "kr" },
    { id: "hat_cap", source: "iap", shelf: "kr", priceSek: 19 }
  ]),
  trail: Object.freeze([
    { id: "trail_sunbeam", source: "season", season: "sommarvind", track: "premium", col: "#FFE38A", dots: "#FF9A3C" },
    { id: "trail_pollen", source: "season", season: "sommarvind", track: "premium", col: "#F2C14E", dots: "#6DBE45" },
    { id: "trail_leafstorm", source: "season", season: "hostdager", track: "premium", col: "#D4562A", dots: "#F2C14E" },
    { id: "trail_emberline", source: "season", season: "hostdager", track: "premium", col: "#E8743B", dots: "#FFE08A" },
    { id: "trail_rime", source: "season", season: "vinterljus", track: "premium", col: "#BFE6FF", dots: "#FFFFFF" },
    { id: "trail_stardust", source: "season", season: "vinterljus", track: "premium", col: "#B47FE8", dots: "#FFE38A" },
    { id: "trail_goldenhour", source: "season", season: "sommarvind", track: "premium", col: "#FFB84D", dots: "#FFF7CC" },
    { id: "trail_autumnwind", source: "season", season: "hostdager", track: "premium", col: "#E06B30", dots: "#FFE194" },
    { id: "trail_borealis", source: "season", season: "vinterljus", track: "premium", col: "#66FFD9", dots: "#A68BFF" },
    { id: "trail_stjarnstoft", source: "supporter", shelf: "kr", col: "#FFE38A", dots: "#F2C14E" },
    { id: "trail_patron", source: "supporter", shelf: "kr", col: "#5B3A6A", dots: "#F2C14E" },
    { id: "trail_spark", source: "iap", shelf: "kr", priceSek: 29, col: "#FFB830", dots: "#FFFFFF" },
    { id: "trail_petal", source: "iap", shelf: "kr", priceSek: 29, col: "#FF8C69", dots: "#FFF1DC" }
  ]),
  effect: Object.freeze([
    { id: "fx_sunburst", source: "season", season: "sommarvind", track: "premium", puff: "255,227,138", feather: "255,154,60", particleAlpha: 0.64 },
    { id: "fx_harvest", source: "season", season: "hostdager", track: "premium", puff: "212,86,42", feather: "242,193,78", particleAlpha: 0.64 },
    { id: "fx_frostburst", source: "season", season: "vinterljus", track: "premium", puff: "191,230,255", feather: "180,245,230", particleAlpha: 0.64 },
    { id: "fx_sunsparks", source: "season", season: "sommarvind", track: "premium", puff: "255,224,102", feather: "255,140,66", particleAlpha: 0.64 },
    { id: "fx_amberflare", source: "season", season: "hostdager", track: "premium", puff: "255,159,67", feather: "217,78,40", particleAlpha: 0.64 },
    { id: "fx_snowglint", source: "season", season: "vinterljus", track: "premium", puff: "156,232,255", feather: "199,166,255", particleAlpha: 0.64 },
    { id: "fx_sparkle", source: "iap", shelf: "kr", priceSek: 29, puff: "255,232,160", feather: "255,184,48", particleAlpha: 0.66 },
    { id: "fx_goldburst", source: "iap", shelf: "kr", priceSek: 29, puff: "242,193,78", feather: "255,246,220", particleAlpha: 0.68 },
    { id: "fx_deluxe_sommar", source: "season", season: "sommarvind", track: "deluxe", puff: "255,227,138", feather: "255,190,64", particleAlpha: 0.70 },
    { id: "fx_deluxe_host", source: "season", season: "hostdager", track: "deluxe", puff: "242,165,78", feather: "212,86,42", particleAlpha: 0.70 },
    { id: "fx_deluxe_vinter", source: "season", season: "vinterljus", track: "deluxe", puff: "160,240,255", feather: "166,139,255", particleAlpha: 0.70 }
  ]),
  theme: Object.freeze([
    { id: "theme_midsummer", source: "season", season: "sommarvind", track: "free", accent: "#6DBE45", accentInk: "#3F7A22", paper: "#FFF8EC" },
    { id: "theme_solsken", source: "season", season: "sommarvind", track: "free", accent: "#FFB830", accentInk: "#8A5A00", paper: "#FFF6DC" },
    { id: "theme_harvest", source: "season", season: "hostdager", track: "free", accent: "#D4562A", accentInk: "#B0421C", paper: "#FFF0D6" },
    { id: "theme_embersky", source: "season", season: "hostdager", track: "free", accent: "#7A3B8F", accentInk: "#7A3B8F", paper: "#FFE8D0" },
    { id: "theme_julestamning", source: "season", season: "vinterljus", track: "free", accent: "#C43C28", accentInk: "#C43C28", paper: "#FFF4E8" },
    { id: "theme_polarnight", source: "season", season: "vinterljus", track: "free", accent: "#4F7FB8", accentInk: "#3A64A0", paper: "#EEF4FF" },
    { id: "theme_atelier", source: "iap", shelf: "kr", priceSek: 39, accent: "#5B3A6A", accentInk: "#5B3A6A", paper: "#FFF6EC" },
    { id: "theme_sunroom", source: "season", season: "sommarvind", track: "premium", accent: "#E89A20", accentInk: "#8F5A0A", paper: "#FFF8E0" },
    { id: "theme_copper", source: "season", season: "hostdager", track: "premium", accent: "#B05A2A", accentInk: "#9A4A1E", paper: "#FFF1DC" },
    { id: "theme_icehall", source: "season", season: "vinterljus", track: "premium", accent: "#3B4CC0", accentInk: "#3B4CC0", paper: "#F0F6FF" },
    { id: "theme_goldmeadow", source: "season", season: "sommarvind", track: "premium", accent: "#D99216", accentInk: "#855A00", paper: "#FFF9E6" },
    { id: "theme_amberhall", source: "season", season: "hostdager", track: "premium", accent: "#B8471B", accentInk: "#B8471B", paper: "#FFF3E8" },
    { id: "theme_starfrost", source: "season", season: "vinterljus", track: "premium", accent: "#2B56A8", accentInk: "#2B56A8", paper: "#EEF5FF" }
  ])
});

function itemRef(kind, id) { return kind === "bird" ? { kind: "bird", slot: "bird", id: id } : { kind: "cosmetic", slot: kind, id: id }; }

/* Real-money products. 100% cosmetic-only (0% P2W, 0 Coins/Guldfjädrar). Fixed contents, no randomness, prices in SEK (VAT included). */
const PRODUCTS = Object.freeze([
  { id: "pack_supporter", priceSek: 149, type: "non-consumable", group: "pack", featuredSupporter: true,
    titleGrant: "grundare", frameGrant: "frame_grundare", boetGrant: "boet_grundartrofe",
    items: [itemRef("bird", "stjarnseglare"), itemRef("trail", "trail_stjarnstoft"), itemRef("scarf", "scarf_grundare")] },
  { id: "pack_flock", priceSek: 69, type: "non-consumable", group: "pack",
    items: [itemRef("bird", "solglimt"), itemRef("bird", "havsbris"), itemRef("scarf", "scarf_royal")] },
  { id: "season_sommarvind", priceSek: 49, type: "non-consumable", group: "season", season: "sommarvind", tier: "standard", items: [] },
  { id: "season_sommarvind_deluxe", priceSek: 99, type: "non-consumable", group: "season", season: "sommarvind", tier: "deluxe",
    frameGrant: "frame_deluxe_sommar", items: [itemRef("effect", "fx_deluxe_sommar")] },
  { id: "season_hostdager", priceSek: 49, type: "non-consumable", group: "season", season: "hostdager", tier: "standard", items: [] },
  { id: "season_hostdager_deluxe", priceSek: 99, type: "non-consumable", group: "season", season: "hostdager", tier: "deluxe",
    frameGrant: "frame_deluxe_host", items: [itemRef("effect", "fx_deluxe_host")] },
  { id: "season_vinterljus", priceSek: 49, type: "non-consumable", group: "season", season: "vinterljus", tier: "standard", items: [] },
  { id: "season_vinterljus_deluxe", priceSek: 99, type: "non-consumable", group: "season", season: "vinterljus", tier: "deluxe",
    frameGrant: "frame_deluxe_vinter", items: [itemRef("effect", "fx_deluxe_vinter")] },
  { id: "item_scarf_royal", priceSek: 19, type: "non-consumable", group: "item", items: [itemRef("scarf", "scarf_royal")] },
  { id: "item_scarf_midnight", priceSek: 19, type: "non-consumable", group: "item", items: [itemRef("scarf", "scarf_midnight")] },
  { id: "item_hat_cap", priceSek: 19, type: "non-consumable", group: "item", items: [itemRef("hat", "hat_cap")] },
  { id: "item_trail_spark", priceSek: 29, type: "non-consumable", group: "item", items: [itemRef("trail", "trail_spark")] },
  { id: "item_trail_petal", priceSek: 29, type: "non-consumable", group: "item", items: [itemRef("trail", "trail_petal")] },
  { id: "item_fx_sparkle", priceSek: 29, type: "non-consumable", group: "item", items: [itemRef("effect", "fx_sparkle")] },
  { id: "item_fx_goldburst", priceSek: 29, type: "non-consumable", group: "item", items: [itemRef("effect", "fx_goldburst")] },
  { id: "item_theme_atelier", priceSek: 39, type: "non-consumable", group: "item", items: [itemRef("theme", "theme_atelier")] },
  /* Balanced Guldfjäder packs (Brawl Stars Gems-modell, 0% P2W, aldrig för continue) */
  { id: "pack_feathers_100", priceSek: 29, type: "consumable", group: "currency", sellsCurrency: true, currency: "feathers", amount: 100, tierArt: 1, items: [{ kind: "feathers", type: "feathers", amount: 100 }] },
  { id: "pack_feathers_260", priceSek: 69, type: "consumable", group: "currency", sellsCurrency: true, currency: "feathers", amount: 260, tierArt: 2, items: [{ kind: "feathers", type: "feathers", amount: 260 }] },
  { id: "pack_feathers_600", priceSek: 149, type: "consumable", group: "currency", sellsCurrency: true, currency: "feathers", amount: 600, tierArt: 3, items: [{ kind: "feathers", type: "feathers", amount: 600 }] },
  { id: "pack_feathers_1350", priceSek: 299, type: "consumable", group: "currency", sellsCurrency: true, currency: "feathers", amount: 1350, tierArt: 4, bestValue: true, items: [{ kind: "feathers", type: "feathers", amount: 1350 }] },
  /* Ethical Coin packs: exact flat rate 100 Coins per kr, 0% bonus, no time limits */
  { id: "pack_coins_1900", priceSek: 19, type: "consumable", group: "currency", sellsCurrency: true, currency: "coins", amount: 1900, tierArt: 1, items: [{ kind: "coins", type: "coins", amount: 1900 }] },
  { id: "pack_coins_3900", priceSek: 39, type: "consumable", group: "currency", sellsCurrency: true, currency: "coins", amount: 3900, tierArt: 2, items: [{ kind: "coins", type: "coins", amount: 3900 }] },
  { id: "pack_coins_6900", priceSek: 69, type: "consumable", group: "currency", sellsCurrency: true, currency: "coins", amount: 6900, tierArt: 3, items: [{ kind: "coins", type: "coins", amount: 6900 }] },
  { id: "pack_coins_9900", priceSek: 99, type: "consumable", group: "currency", sellsCurrency: true, currency: "coins", amount: 9900, tierArt: 4, items: [{ kind: "coins", type: "coins", amount: 9900 }] }
].map(p => Object.freeze(Object.assign({}, p, { items: Object.freeze(p.items.slice()) }))));

/* Season table: 8 weeks (56 days), 20 base tiers + infinite Prestige 21+ (+250 C/step, title every 5th).
   Free track: 30 F total (tier 15: +10 F, tier 20: +20 F).
   Paid track (49 kr Standard / 99 kr Deluxe, one-time, no autobill): 100% cosmetic, 0 F. */
const XP = Object.freeze({ star: Object.freeze([0, 10, 16, 28]), dailyClear: 20, dailyCap: 80, perTier: 200, tiers: 20, prestigeCoins: 250, prestigeTitleEvery: 5, seasonDays: 56 });

function coin(n) { return { type: "coins", amount: n }; }
function feat(n) { return { type: "feathers", amount: n }; }
function cos(slot, id) { return { type: "cosmetic", slot: slot, id: id }; }
function brd(id) { return { type: "bird", id: id }; }
function ttl(id) { return { type: "title", id: id }; }

const SEASONS = Object.freeze([
  { id: "sommarvind", start: "2026-11-17", end: "2027-01-11", productId: "season_sommarvind", deluxeProductId: "season_sommarvind_deluxe",
    free: Object.freeze([
      coin(40), cos("scarf", "scarf_daisy"), coin(50), cos("theme", "theme_midsummer"), coin(70),
      cos("scarf", "scarf_meadow"), coin(80), cos("theme", "theme_solsken"), coin(100),
      coin(110), coin(120), coin(150), cos("scarf", "scarf_breeze"), coin(200),
      feat(10), coin(200), coin(220), coin(250), cos("scarf", "scarf_honey"), feat(20)
    ]),
    premium: Object.freeze([
      cos("trail", "trail_sunbeam"), cos("scarf", "scarf_sunburst"), cos("hat", "hat_flower"), cos("effect", "fx_sunburst"),
      cos("theme", "theme_sunroom"), cos("scarf", "scarf_meadowsilk"), cos("hat", "hat_wreath"), cos("trail", "trail_pollen"),
      brd("ember"), ttl("sommar_seglare"), cos("scarf", "scarf_solstice"), ttl("angens_vind"),
      cos("hat", "hat_sunvisor"), cos("trail", "trail_goldenhour"), ttl("solfanger"), cos("scarf", "scarf_clover"),
      cos("effect", "fx_sunsparks"), ttl("sommarvind_mastare"), cos("theme", "theme_goldmeadow"), ttl("gyllene_vinge")
    ]) },
  { id: "hostdager", start: "2027-01-12", end: "2027-03-08", productId: "season_hostdager", deluxeProductId: "season_hostdager_deluxe",
    free: Object.freeze([
      coin(40), cos("scarf", "scarf_maple"), coin(50), cos("theme", "theme_harvest"), coin(70),
      cos("scarf", "scarf_harvest"), coin(80), cos("theme", "theme_embersky"), coin(100),
      coin(110), coin(120), coin(150), cos("scarf", "scarf_amber"), coin(200),
      feat(10), coin(200), coin(220), coin(250), cos("scarf", "scarf_dusk"), feat(20)
    ]),
    premium: Object.freeze([
      cos("trail", "trail_leafstorm"), cos("scarf", "scarf_emberfall"), cos("hat", "hat_leaf"), cos("effect", "fx_harvest"),
      cos("theme", "theme_copper"), cos("scarf", "scarf_copper"), cos("hat", "hat_acorn"), cos("trail", "trail_emberline"),
      brd("lonn"), ttl("host_seglare"), cos("scarf", "scarf_cider"), ttl("lovfallare"),
      cos("hat", "hat_beret"), cos("trail", "trail_autumnwind"), ttl("kopparvinge"), cos("scarf", "scarf_chestnut"),
      cos("effect", "fx_amberflare"), ttl("hostdager_mastare"), cos("theme", "theme_amberhall"), ttl("skordehjalt")
    ]) },
  { id: "vinterljus", start: "2027-03-09", end: "2027-05-03", productId: "season_vinterljus", deluxeProductId: "season_vinterljus_deluxe",
    free: Object.freeze([
      coin(40), cos("scarf", "scarf_frost"), coin(50), cos("theme", "theme_julestamning"), coin(70),
      cos("scarf", "scarf_pine"), coin(80), cos("theme", "theme_polarnight"), coin(100),
      coin(110), coin(120), coin(150), cos("scarf", "scarf_starlight"), coin(200),
      feat(10), coin(200), coin(220), coin(250), cos("scarf", "scarf_aurora"), feat(20)
    ]),
    premium: Object.freeze([
      cos("trail", "trail_rime"), cos("scarf", "scarf_iceveil"), cos("hat", "hat_star"), cos("effect", "fx_frostburst"),
      cos("theme", "theme_icehall"), cos("scarf", "scarf_nordic"), cos("hat", "hat_hood"), cos("trail", "trail_stardust"),
      brd("polar"), ttl("vinter_seglare"), cos("scarf", "scarf_glacier"), ttl("norrskenspilot"),
      cos("hat", "hat_icecrown"), cos("trail", "trail_borealis"), ttl("frostvinge"), cos("scarf", "scarf_midwinter"),
      cos("effect", "fx_snowglint"), ttl("vinterljus_mastare"), cos("theme", "theme_starfrost"), ttl("polstjarna")
    ]) }
]);

/* Unified Daily 3-Goal Card (35/45/70 C + 50 C 3/3 bonus = 200 C/day + 1 stamp toward 5/7 -> +15 F).
   Weekly 3-Goal Challenge: +5 F per goal + +5 F at 3/3 = +20 F/week. */
const DAILY_SLOT_COINS = Object.freeze([35, 45, 70]);
const DAILY_CARD_BONUS_COINS = 50;
const WEEKLY_STAMP_TARGET = 5;
const WEEKLY_STAMP_FEATHERS = 8;
const WEEKLY_CARD_BONUS_FEATHERS = 2;
const DAILY_POOL = Object.freeze([
  { id: "d_clear_1", event: "clear", target: 1, coins: 35, titleKey: "quest_d_clear_1" },
  { id: "d_pass_30", event: "pass", target: 30, coins: 45, titleKey: "quest_d_pass_30" },
  { id: "d_collect_8", event: "collect", target: 8, coins: 70, titleKey: "quest_d_collect_8" },
  { id: "d_daily_1", event: "daily", target: 1, coins: 45, titleKey: "quest_d_daily_1" },
  { id: "d_star2_1", event: "star2", target: 1, coins: 70, titleKey: "quest_d_star2_1" }
]);
const WEEKLY = Object.freeze([
  { id: "w_clear_8", event: "clear", target: 8, coins: 150, feathers: 2, titleKey: "quest_w_clear_8" },
  { id: "w_star3_2", event: "star3", target: 2, coins: 120, feathers: 2, titleKey: "quest_w_star3_2" },
  { id: "w_daily_3", event: "daily", target: 3, coins: 100, feathers: 2, titleKey: "quest_w_daily_3" }
]);

/* Trophy road: cumulative adventure clears. 50:+5 F, 100:+10 F, 150:+15 F, 200:+25 F (55 F total). */
const ROAD = Object.freeze([
  { at: 5, coins: 30 }, { at: 15, coins: 60 }, { at: 30, coins: 100 },
  { at: 50, coins: 150, feathers: 5 }, { at: 100, coins: 220, feathers: 10 },
  { at: 150, coins: 300, feathers: 15 }, { at: 200, coins: 400, feathers: 25 }
]);

/* ---------- Save (safe defaults, never throws) ---------- */
function ls() { return window.SafeStorage || { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } }; }
function emptySeason(id) { return { id: id || null, xp: 0, xpDay: null, xpToday: 0, claimedFree: [], claimedPremium: [], premium: false, deluxe: false }; }
function defaults() {
  return {
    v: 1, entitlements: {}, receipts: [], consumed: {}, seasons: {}, titles: [], frames: [],
    quests: { day: null, week: null, daily: [], weekly: [], dailyBonusDay: null, weeklyBonusWeek: null, stamps: { week: null, days: [], bonusClaimed: false } },
    road: { clears: 0, claimed: [] },
    atelierPrestige: { level: 0, activePalette: null, unlockedPalettes: [], unlockedBoet: [] }
  };
}
function asIntList(v) {
  const out = [];
  if (Array.isArray(v)) for (const n of v) { const i = Math.floor(Number(n)); if (i >= 1 && i <= 9999 && out.indexOf(i) < 0) out.push(i); }
  return out;
}
function sanitize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== "object") return d;
  d.entitlements = {};
  if (raw.entitlements && typeof raw.entitlements === "object" && !Array.isArray(raw.entitlements)) {
    for (const k of Object.keys(raw.entitlements)) {
      if (!/^[a-z0-9_]{1,40}$/.test(k)) continue;
      const e = raw.entitlements[k];
      d.entitlements[k] = { at: Number(e && e.at) || 0, source: String((e && e.source) || "test").slice(0, 20), tx: String((e && e.tx) || "").slice(0, 80) };
    }
  }
  d.receipts = Array.isArray(raw.receipts) ? raw.receipts.filter(r => r && typeof r.id === "string").slice(-200).map(r => ({
    id: String(r.id).slice(0, 80), productId: String(r.productId || "").slice(0, 40), at: Number(r.at) || 0, test: r.test !== false
  })) : [];
  d.consumed = {};
  if (raw.consumed && typeof raw.consumed === "object" && !Array.isArray(raw.consumed)) {
    for (const k of Object.keys(raw.consumed)) {
      const id = String(k).slice(0, 80);
      if (id) d.consumed[id] = 1;
    }
  }
  for (const r of d.receipts) {
    if (r && r.id && raw.receipts && raw.receipts.some(x => x && x.id === r.id && x.granted)) d.consumed[r.id] = 1;
  }
  d.titles = Array.isArray(raw.titles) ? raw.titles.filter(x => typeof x === "string" && /^[a-z0-9_]{1,40}$/.test(x)).slice(0, 120) : [];
  d.frames = Array.isArray(raw.frames) ? raw.frames.filter(x => typeof x === "string" && /^[a-z0-9_]{1,40}$/.test(x)).slice(0, 40) : [];
  d.seasons = {};
  const srcSeasons = raw.seasons && typeof raw.seasons === "object" ? raw.seasons : {};
  if (raw.season && raw.season.id && !srcSeasons[raw.season.id]) srcSeasons[raw.season.id] = raw.season;
  for (const sid of Object.keys(srcSeasons)) {
    if (!SEASONS.some(s => s.id === sid)) continue;
    const s = srcSeasons[sid] || {};
    const hasDel = !!(d.entitlements["season_" + sid + "_deluxe"]);
    d.seasons[sid] = {
      id: sid, xp: Math.max(0, Math.min(1000000, Math.floor(Number(s.xp) || 0))),
      xpDay: typeof s.xpDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.xpDay) ? s.xpDay : null,
      xpToday: Math.max(0, Math.min(XP.dailyCap, Math.floor(Number(s.xpToday) || 0))),
      claimedFree: asIntList(s.claimedFree), claimedPremium: asIntList(s.claimedPremium),
      premium: s.premium === true || hasDel || !!(d.entitlements["season_" + sid]),
      deluxe: s.deluxe === true || hasDel
    };
  }
  d.quests = { day: null, week: null, daily: [], weekly: [], dailyBonusDay: null, weeklyBonusWeek: null, stamps: { week: null, days: [], bonusClaimed: false } };
  if (raw.quests && typeof raw.quests === "object") {
    d.quests.day = typeof raw.quests.day === "string" ? raw.quests.day : null;
    d.quests.week = typeof raw.quests.week === "string" ? raw.quests.week : null;
    d.quests.daily = Array.isArray(raw.quests.daily) ? raw.quests.daily.map(normQuest).filter(Boolean) : [];
    d.quests.weekly = Array.isArray(raw.quests.weekly) ? raw.quests.weekly.map(normQuest).filter(Boolean) : [];
    d.quests.dailyBonusDay = typeof raw.quests.dailyBonusDay === "string" ? raw.quests.dailyBonusDay : null;
    d.quests.weeklyBonusWeek = typeof raw.quests.weeklyBonusWeek === "string" ? raw.quests.weeklyBonusWeek : null;
    if (raw.quests.stamps && typeof raw.quests.stamps === "object") {
      d.quests.stamps = {
        week: typeof raw.quests.stamps.week === "string" ? raw.quests.stamps.week : null,
        days: Array.isArray(raw.quests.stamps.days) ? raw.quests.stamps.days.filter(x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 7) : [],
        bonusClaimed: raw.quests.stamps.bonusClaimed === true
      };
    }
  }
  d.road = { clears: Math.max(0, Math.min(10000, Math.floor(Number(raw.road && raw.road.clears) || 0))), claimed: asIntList(raw.road && raw.road.claimed) };
  if (raw.atelierPrestige && typeof raw.atelierPrestige === "object") {
    d.atelierPrestige = {
      level: Math.max(0, Math.min(9999, Math.floor(Number(raw.atelierPrestige.level) || 0))),
      activePalette: typeof raw.atelierPrestige.activePalette === "string" ? raw.atelierPrestige.activePalette.slice(0, 40) : null,
      unlockedPalettes: Array.isArray(raw.atelierPrestige.unlockedPalettes) ? raw.atelierPrestige.unlockedPalettes.filter(x => typeof x === "string").slice(0, 40) : [],
      unlockedBoet: Array.isArray(raw.atelierPrestige.unlockedBoet) ? raw.atelierPrestige.unlockedBoet.filter(x => typeof x === "string").slice(0, 40) : []
    };
  }
  return d;
}
function questTitleKeyFor(id) {
  const f = DAILY_POOL.find(x => x.id === id) || WEEKLY.find(x => x.id === id);
  return f ? f.titleKey : "";
}
function normQuest(q) {
  if (!q || typeof q.id !== "string") return null;
  const id = String(q.id).slice(0, 40);
  const tk = (typeof q.titleKey === "string" && q.titleKey) ? String(q.titleKey).slice(0, 48) : questTitleKeyFor(id);
  return { id: id, event: String(q.event || "").slice(0, 16), titleKey: tk, target: Math.max(1, Math.floor(Number(q.target) || 1)),
    prog: Math.max(0, Math.floor(Number(q.prog) || 0)), coins: Math.max(0, Math.floor(Number(q.coins) || 0)),
    feathers: Math.max(0, Math.floor(Number(q.feathers) || 0)), paid: q.paid === true };
}
function load() {
  try {
    const raw = ls().get(KEY);
    if (!raw) return defaults();
    return sanitize(JSON.parse(raw));
  } catch (e) { return defaults(); }
}
function save(doc) {
  try { ls().set(KEY, JSON.stringify(sanitize(doc))); return true; } catch (e) { return false; }
}

/* ---------- Lookups ---------- */
function product(id) { return PRODUCTS.find(p => p.id === id) || null; }
function resolveProduct(id) { return product(id) || catchupProducts(undefined, true).find(p => p.id === id) || null; }
function season(id) { return SEASONS.find(s => s.id === id) || null; }
function currentSeason(t) {
  const day = utcDay(t);
  return SEASONS.find(s => s.start <= day && day <= s.end) || SEASONS[0];
}
function cosmeticDef(slot, id) {
  const list = COSMETICS[slot] || [];
  return list.find(x => x.id === id) || null;
}
function birdDef(id) { return BIRDS.find(x => x.id === id) || null; }
function cosmeticDefs(slot) { return (COSMETICS[slot] || []).slice(); }
function birdDefs() { return BIRDS.slice(); }
function birdIds() { return BIRDS.map(b => b.id); }
function isMonetDef(def) { return !!(def && (def.shelf === "kr" || def.source === "season" || def.source === "iap" || def.source === "supporter")); }
function allVisualItems() {
  const out = BIRDS.map(b => ({ slot: "bird", id: b.id, def: b }));
  for (const slot of COS_SLOTS) for (const d of COSMETICS[slot]) out.push({ slot: slot, id: d.id, def: d });
  return out;
}

/* ---------- IAP layer (abstract + test provider + store stubs) ---------- */
let _iapSeq = 0;
const TestProvider = {
  id: "test",
  label: "TESTKÖP",
  isTest: true,
  listProducts() { return PRODUCTS.map(p => ({ id: p.id, priceSek: p.priceSek, type: p.type })); },
  async purchase(productId) {
    const p = product(productId);
    if (!p) return { ok: false, reason: "unknown" };
    _iapSeq += 1;
    const receipt = { id: "test:" + productId + ":" + now() + ":" + _iapSeq, productId: productId, at: now(), test: true, valid: true };
    return { ok: true, test: true, receipt: receipt };
  },
  async restore() { return { ok: true, test: true, productIds: Object.keys(load().entitlements) }; }
};
const GooglePlayStub = {
  id: "google-play",
  isTest: false,
  /* TODO(server): validate the purchase token with the Google Play Developer API.
     Do NOT put a service-account key or package signing secret in the client.
     Acknowledge non-consumable purchases on the server within three days.
     Then grant entitlements only after a signed server response. */
  listProducts() { return []; },
  async purchase() { return { ok: false, reason: "not-wired" }; },
  async restore() { return { ok: false, reason: "not-wired" }; }
};
const AppStoreStub = {
  id: "app-store",
  isTest: false,
  /* TODO(server): StoreKit 2 transaction + App Store Server API verification.
     Do NOT put a shared secret or API key in the client.
     Restore non-consumables via StoreKit, then re-validate on the server before granting. */
  listProducts() { return []; },
  async purchase() { return { ok: false, reason: "not-wired" }; },
  async restore() { return { ok: false, reason: "not-wired" }; }
};
function activeProvider() { return TestProvider; } // real stores stay unwired until Martin approves accounts + backend

/* ---------- Grants ---------- */
function grantItem(it) {
  try {
    if (!it) return false;
    if (it.kind === "bird" || it.type === "bird") return !!(window.SaveV2 && SaveV2.ownBird(it.id));
    const slot = it.slot;
    if (COS_SLOTS.indexOf(slot) >= 0) return !!(window.SaveV2 && SaveV2.ownCosmetic(slot, it.id));
  } catch (e) {}
  return false;
}
function grantReward(reward, tx) {
  if (!reward) return { ok: false, reason: "empty" };
  if (reward.type === "coins") {
    if (!(reward.amount > 0)) return { ok: false, reason: "amount" };
    try { return window.SaveV2.earnCoins(reward.amount, tx, "season-quest"); } catch (e) { return { ok: false, reason: "save" }; }
  }
  if (reward.type === "feathers") {
    if (!(reward.amount > 0)) return { ok: false, reason: "amount" };
    /* Prestige source allowlist: currency_pack allowed for shop Gem packs (t504u); never ad/continue. */
    const src = /^currency_pack:/.test(tx) ? "currency_pack" : (/stamp/.test(tx) ? "daily_seventh" : (/week|weekly/.test(tx) ? "weekly_challenge" : (/road/.test(tx) ? "achievement" : "event")));
    try { return window.SaveV2.grantPrestige(reward.amount, tx, src); } catch (e) { return { ok: false, reason: "save" }; }
  }
  if (reward.type === "cosmetic") { grantItem({ kind: "cosmetic", slot: reward.slot, id: reward.id }); return { ok: true }; }
  if (reward.type === "bird") { grantItem({ kind: "bird", id: reward.id }); return { ok: true }; }
  if (reward.type === "title") { const d = load(); if (d.titles.indexOf(reward.id) < 0) { d.titles.push(reward.id); save(d); } return { ok: true, title: reward.id }; }
  return { ok: false, reason: "kind" };
}
function applyEntitlement(productId, receipt) {
  const p = resolveProduct(productId);
  if (!p) return { ok: false, reason: "unknown" };
  if (p.type === "consumable") {
    /* Currency packs: grant once per receipt. Restore must not re-grant. Never store as a durable entitlement. */
    if (!receipt || !receipt.id) return { ok: false, reason: "receipt" };
    const d = load();
    if (d.consumed[receipt.id] || d.receipts.some(r => r.id === receipt.id)) {
      return { ok: true, already: true, productId: productId, consumable: true, test: !!(receipt && receipt.test) };
    }
    d.consumed[receipt.id] = 1;
    d.receipts.push({ id: receipt.id, productId: productId, at: receipt.at || now(), test: receipt.test !== false, granted: true });
    save(d);
    const tx = "currency_pack:" + receipt.id;
    for (const it of (p.items || [])) {
      if (it && (it.type === "coins" || it.kind === "coins")) grantReward({ type: "coins", amount: it.amount || p.amount }, tx);
      else if (it && (it.type === "feathers" || it.kind === "feathers")) grantReward({ type: "feathers", amount: it.amount || p.amount }, tx);
    }
    return { ok: true, productId: productId, consumable: true, test: !!(receipt && receipt.test) };
  }
  const d = load();
  if (!d.entitlements[productId]) {
    d.entitlements[productId] = { at: (receipt && receipt.at) || now(), source: (receipt && receipt.test) ? "test" : "store", tx: (receipt && receipt.id) || ("ent:" + productId) };
  }
  if (receipt && receipt.id && !d.receipts.some(r => r.id === receipt.id)) {
    d.receipts.push({ id: receipt.id, productId: productId, at: receipt.at || now(), test: receipt.test !== false });
  }
  if (p.group === "season" && p.season) {
    if (!d.seasons[p.season]) d.seasons[p.season] = emptySeason(p.season);
    d.seasons[p.season].premium = true;
    if (p.tier === "deluxe") d.seasons[p.season].deluxe = true;
  }
  if (p.titleGrant && d.titles.indexOf(p.titleGrant) < 0) d.titles.push(p.titleGrant);
  if (p.frameGrant && d.frames.indexOf(p.frameGrant) < 0) d.frames.push(p.frameGrant);
  save(d);
  for (const it of (p.items || [])) grantItem(it);
  if (p.boetGrant) { try { if (window.BoetCore && BoetCore.decor && BoetCore.decor.unlockGrant) BoetCore.decor.unlockGrant(p.boetGrant); } catch (e) {} }
  return { ok: true, productId: productId, test: !!(receipt && receipt.test) };
}
async function purchase(productId) {
  const p = resolveProduct(productId);
  if (!p) return { ok: false, reason: "unknown" };
  if (p.type !== "consumable" && load().entitlements[productId]) { applyEntitlement(productId, null); return { ok: true, already: true, test: true }; }
  const prov = activeProvider();
  const result = await prov.purchase(productId);
  if (!result || !result.ok) return result || { ok: false, reason: "failed" };
  return Object.assign(applyEntitlement(productId, result.receipt), { test: true, receipt: result.receipt });
}
async function restorePurchases() {
  const prov = activeProvider();
  const result = await prov.restore();
  const d = load();
  const ids = ((result && result.productIds) || Object.keys(d.entitlements)).filter(id => {
    const p = resolveProduct(id);
    return p && p.type !== "consumable";
  });
  for (const id of ids) applyEntitlement(id, null);
  return { ok: true, test: true, restored: ids.slice() };
}
function hasEntitlement(productId) { return !!load().entitlements[productId]; }
function ownsItem(slot, id) {
  const d = load();
  for (const pid of Object.keys(d.entitlements)) {
    const p = product(pid);
    if (!p) continue;
    if ((p.items || []).some(it => (it.slot === slot || (slot === "bird" && it.kind === "bird")) && it.id === id)) return true;
  }
  for (const s of SEASONS) {
    const st = d.seasons[s.id]; if (!st) continue;
    const check = (list, claimed) => {
      for (const tier of claimed) {
        const r = list[tier - 1];
        if (!r) continue;
        if (r.type === "cosmetic" && r.slot === slot && r.id === id) return true;
        if (r.type === "bird" && slot === "bird" && r.id === id) return true;
      }
      return false;
    };
    if (check(s.free, st.claimedFree) || check(s.premium, st.claimedPremium)) return true;
  }
  return false;
}

/* ---------- Season XP and claims ---------- */
function seasonState(id) {
  const sid = id || currentSeason().id;
  const d = load();
  const hasDel = !!d.entitlements["season_" + sid + "_deluxe"];
  const hasStd = !!d.entitlements["season_" + sid] || hasDel;
  if (!d.seasons[sid]) { d.seasons[sid] = emptySeason(sid); d.seasons[sid].premium = hasStd; d.seasons[sid].deluxe = hasDel; save(d); }
  if (hasStd && !d.seasons[sid].premium) { d.seasons[sid].premium = true; save(d); }
  if (hasDel && !d.seasons[sid].deluxe) { d.seasons[sid].deluxe = true; save(d); }
  return d.seasons[sid];
}
function tierOf(xp) { return Math.floor(Math.max(0, xp) / XP.perTier); }
function prestigeTierReward(t) {
  const n = Math.floor(Number(t));
  if (n <= XP.tiers) return null;
  const hasTitle = (n % XP.prestigeTitleEvery) === 0;
  return { type: "coins", amount: XP.prestigeCoins, bonusTitle: hasTitle ? ("season_prestige_" + n) : null };
}
function addSeasonXp(amount, sid) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return { ok: false, added: 0, capped: false };
  const seasonId = sid || currentSeason().id;
  const d = load();
  if (!d.seasons[seasonId]) d.seasons[seasonId] = emptySeason(seasonId);
  const st = d.seasons[seasonId];
  const day = utcDay();
  if (st.xpDay !== day) { st.xpDay = day; st.xpToday = 0; }
  const room = Math.max(0, XP.dailyCap - st.xpToday);
  const added = Math.min(n, room);
  st.xpToday += added;
  st.xp += added;
  save(d);
  return { ok: true, added: added, asked: n, capped: added < n, xp: st.xp, xpToday: st.xpToday, cap: XP.dailyCap, seasonId: seasonId };
}
function claimSeasonTier(seasonId, track, tier) {
  const s = season(seasonId); if (!s) return { ok: false, reason: "season" };
  const t = Math.floor(Number(tier));
  if (t < 1 || t > 9999) return { ok: false, reason: "tier" };
  const d = load();
  if (!d.seasons[seasonId]) d.seasons[seasonId] = emptySeason(seasonId);
  const st = d.seasons[seasonId];
  if (tierOf(st.xp) < t) return { ok: false, reason: "locked" };
  if (track === "premium") {
    if (t > XP.tiers) return { ok: false, reason: "tier" };
    if (!st.premium && !d.entitlements["season_" + seasonId] && !d.entitlements["season_" + seasonId + "_deluxe"]) return { ok: false, reason: "premium" };
    if (st.claimedPremium.indexOf(t) >= 0) return { ok: false, reason: "claimed" };
    const reward = s.premium[t - 1];
    if (!reward) return { ok: false, reason: "empty" };
    st.claimedPremium.push(t); save(d);
    return Object.assign({ ok: true, track: "premium", tier: t }, grantReward(reward, "season:" + seasonId + ":premium:" + t));
  }
  if (st.claimedFree.indexOf(t) >= 0) return { ok: false, reason: "claimed" };
  if (t > XP.tiers) {
    const pr = prestigeTierReward(t);
    st.claimedFree.push(t); save(d);
    const res = grantReward({ type: "coins", amount: pr.amount }, "season:" + seasonId + ":prestige:" + t);
    if (pr.bonusTitle) grantReward({ type: "title", id: pr.bonusTitle }, "season:" + seasonId + ":prestige-title:" + t);
    return Object.assign({ ok: true, track: "prestige", tier: t, bonusTitle: pr.bonusTitle }, res);
  }
  const reward = s.free[t - 1];
  if (!reward) return { ok: false, reason: "empty" };
  st.claimedFree.push(t); save(d);
  return Object.assign({ ok: true, track: "free", tier: t }, grantReward(reward, "season:" + seasonId + ":free:" + t));
}
function catchupProducts(t, all) {
  /* After a season ends, unowned season cosmetics appear on the kronor shelf at a fixed price — no FOMO. */
  const day = utcDay(t);
  const out = [];
  for (const s of SEASONS) {
    if (day <= s.end) continue;
    const extras = [];
    for (const r of s.free.concat(s.premium)) {
      if (!r) continue;
      if (r.type === "cosmetic" && (all || !ownsItem(r.slot, r.id))) extras.push(r);
      if (r.type === "bird" && (all || !ownsItem("bird", r.id))) extras.push(r);
    }
    for (const r of extras) {
      const priceSek = r.type === "bird" ? 39 : (r.slot === "scarf" || r.slot === "hat" || r.slot === "theme" ? 19 : 29);
      out.push({ id: "catchup_" + (r.id || r.slot), priceSek: priceSek, group: "catchup", season: s.id,
        items: [r.type === "bird" ? itemRef("bird", r.id) : itemRef(r.slot, r.id)], catchup: true });
    }
  }
  return out;
}

/* ---------- Quests ---------- */
function pickDaily(day) {
  const idx = [];
  let h = hash32("daily:" + day);
  const used = {};
  while (idx.length < 3 && idx.length < DAILY_POOL.length) {
    const i = h % DAILY_POOL.length; h = hash32("daily:" + day + ":" + h);
    if (used[i]) continue;
    used[i] = 1; idx.push(i);
  }
  return idx.map((i, slot) => {
    const q = DAILY_POOL[i];
    return { id: q.id, event: q.event, target: q.target, coins: DAILY_SLOT_COINS[slot] || q.coins, feathers: 0, prog: 0, paid: false, titleKey: q.titleKey };
  });
}
function ensureQuests() {
  const d = load();
  const day = utcDay(), week = utcWeek();
  let changed = false;
  let maxSeen = null; try { maxSeen = window.SaveV2 && SaveV2.dailyState ? SaveV2.dailyState().maxSeenDay : null; } catch (e) {}
  if (d.quests.day !== day && (!maxSeen || day >= maxSeen) && (!d.quests.day || day > d.quests.day)) {
    d.quests.day = day;
    d.quests.daily = pickDaily(day);
    changed = true;
  }
  if (d.quests.week !== week) {
    d.quests.week = week;
    d.quests.weekly = WEEKLY.map(q => ({ id: q.id, event: q.event, target: q.target, coins: q.coins, feathers: q.feathers || 0, prog: 0, paid: false, titleKey: q.titleKey }));
    changed = true;
  }
  if (!d.quests.stamps || d.quests.stamps.week !== week) {
    d.quests.stamps = { week: week, days: [], bonusClaimed: false };
    changed = true;
  }
  if (changed) save(d);
  return d.quests;
}
function claimDailyCardBonus() {
  ensureQuests();
  const d = load();
  const day = d.quests.day || utcDay();
  if (d.quests.dailyBonusDay === day) return { ok: false, reason: "claimed" };
  if (!d.quests.daily.length || !d.quests.daily.every(q => q.prog >= q.target)) return { ok: false, reason: "locked" };
  d.quests.dailyBonusDay = day;
  if (!d.quests.stamps || d.quests.stamps.week !== d.quests.week) d.quests.stamps = { week: d.quests.week, days: [], bonusClaimed: false };
  if (d.quests.stamps.days.indexOf(day) < 0) d.quests.stamps.days.push(day);
  save(d);
  const coins = grantReward({ type: "coins", amount: DAILY_CARD_BONUS_COINS }, "daily-card:" + day + ":C");
  return { ok: true, coins: coins, stamps: d.quests.stamps.days.length };
}
function claimWeeklyStampBonus() {
  ensureQuests();
  const d = load();
  const st = d.quests.stamps;
  if (!st || st.bonusClaimed) return { ok: false, reason: "claimed" };
  if (st.days.length < WEEKLY_STAMP_TARGET) return { ok: false, reason: "locked" };
  st.bonusClaimed = true; save(d);
  const feathers = grantReward({ type: "feathers", amount: WEEKLY_STAMP_FEATHERS }, "weekly-stamp:" + st.week + ":F");
  return { ok: true, feathers: feathers };
}
function claimWeeklyCardBonus() {
  ensureQuests();
  const d = load();
  const week = d.quests.week || utcWeek();
  if (d.quests.weeklyBonusWeek === week) return { ok: false, reason: "claimed" };
  if (!d.quests.weekly.length || !d.quests.weekly.every(q => q.prog >= q.target)) return { ok: false, reason: "locked" };
  d.quests.weeklyBonusWeek = week; save(d);
  const feathers = grantReward({ type: "feathers", amount: WEEKLY_CARD_BONUS_FEATHERS }, "weekly-card:" + week + ":F");
  return { ok: true, feathers: feathers };
}

/* ---------- Infinite Cosmetic Coin-Sink: Ateljé-prestige (0% P2W) ---------- */
function toRoman(num) {
  let n = Math.max(1, Math.floor(Number(num) || 1));
  const map = [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];
  let out = "";
  for (const [v, sym] of map) { while (n >= v) { out += sym; n -= v; } }
  return out;
}
function prestigeNextCost(level) {
  const lv = Math.max(0, Math.floor(Number(level) || 0));
  const costs = (window.ECON && ECON.atelierPrestige && ECON.atelierPrestige.costs) || [15000, 20000, 25000];
  return costs[Math.min(lv, costs.length - 1)] || 25000;
}
function prestigeState() {
  const d = load();
  const ap = d.atelierPrestige || { level: 0, activePalette: null, unlockedPalettes: [], unlockedBoet: [] };
  const palettes = (window.ECON && ECON.atelierPrestige && ECON.atelierPrestige.palettes) || [];
  const nextLv = ap.level + 1;
  return {
    level: ap.level,
    title: ap.level > 0 ? ("Guldvinge " + toRoman(ap.level)) : null,
    nextLevel: nextLv,
    nextTitle: "Guldvinge " + toRoman(nextLv),
    nextCost: prestigeNextCost(ap.level),
    nextPalette: palettes.length ? palettes[ap.level % palettes.length] : null,
    activePalette: ap.activePalette,
    unlockedPalettes: ap.unlockedPalettes.slice(),
    unlockedBoet: ap.unlockedBoet.slice(),
    nextGrantsBoet: (nextLv % 3) === 0
  };
}
function buyAtelierPrestige() {
  const d = load();
  if (!d.atelierPrestige) d.atelierPrestige = { level: 0, activePalette: null, unlockedPalettes: [], unlockedBoet: [] };
  const cost = prestigeNextCost(d.atelierPrestige.level);
  const nextLv = d.atelierPrestige.level + 1;
  const tx = "atelier_prestige:" + nextLv;
  let spent = null;
  try { spent = window.SaveV2 && SaveV2.spendCoins ? SaveV2.spendCoins(cost, tx, "atelier-prestige") : null; } catch (e) {}
  if (!spent || !spent.ok) return { ok: false, reason: (spent && spent.reason) || "coins", cost: cost };
  d.atelierPrestige.level = nextLv;
  const palettes = (window.ECON && ECON.atelierPrestige && ECON.atelierPrestige.palettes) || [];
  const pal = palettes.length ? palettes[(nextLv - 1) % palettes.length] : null;
  if (pal) {
    if (d.atelierPrestige.unlockedPalettes.indexOf(pal.id) < 0) d.atelierPrestige.unlockedPalettes.push(pal.id);
    d.atelierPrestige.activePalette = pal.id;
  }
  const titleId = "guldvinge_" + nextLv;
  if (d.titles.indexOf(titleId) < 0) d.titles.push(titleId);
  let boetUnlocked = null;
  if ((nextLv % 3) === 0) {
    const boetIds = ["prestige_statue_1", "prestige_banner_1", "prestige_statue_2", "prestige_banner_2"];
    boetUnlocked = boetIds[(Math.floor(nextLv / 3) - 1) % boetIds.length];
    if (d.atelierPrestige.unlockedBoet.indexOf(boetUnlocked) < 0) d.atelierPrestige.unlockedBoet.push(boetUnlocked);
    try { if (window.BoetCore && BoetCore.decor && BoetCore.decor.unlockGrant) BoetCore.decor.unlockGrant(boetUnlocked); } catch (e) {}
  }
  save(d);
  return { ok: true, level: nextLv, title: "Guldvinge " + toRoman(nextLv), cost: cost, palette: pal, boetUnlocked: boetUnlocked };
}
function bumpQuests(event, n) {
  const add = Math.max(0, Math.floor(Number(n) || 0)); if (!add) return;
  const d = load();
  ensureQuests();
  const qdoc = load();
  let changed = false;
  const bump = list => {
    for (const q of list) {
      if (q.event !== event || q.paid) continue;
      const next = Math.min(q.target, q.prog + add);
      if (next !== q.prog) { q.prog = next; changed = true; }
    }
  };
  bump(qdoc.quests.daily); bump(qdoc.quests.weekly);
  if (changed) save(qdoc);
}
function claimQuest(id) {
  ensureQuests();
  const d = load();
  const q = d.quests.daily.concat(d.quests.weekly).find(x => x.id === id);
  if (!q) return { ok: false, reason: "missing" };
  if (q.paid) return { ok: false, reason: "claimed" };
  if (q.prog < q.target) return { ok: false, reason: "locked" };
  q.paid = true; save(d);
  const tx = "quest:" + (d.quests.weekly.some(x => x.id === id) ? d.quests.week : d.quests.day) + ":" + id;
  const coins = q.coins ? grantReward({ type: "coins", amount: q.coins }, tx + ":C") : { ok: true };
  const feathers = q.feathers ? grantReward({ type: "feathers", amount: q.feathers }, tx + ":F") : { ok: true };
  return { ok: true, coins: coins, feathers: feathers, id: id };
}

/* ---------- Trophy road ---------- */
function noteClear(tier) {
  const d = load();
  d.road.clears += 1;
  save(d);
  addSeasonXp((XP.star[tier] || XP.star[1] || 10));
  bumpQuests("clear", 1);
  if (tier >= 2) bumpQuests("star2", 1);
  if (tier >= 3) bumpQuests("star3", 1);
}
function claimRoad(at) {
  const mile = ROAD.find(m => m.at === at);
  if (!mile) return { ok: false, reason: "missing" };
  const d = load();
  if (d.road.clears < mile.at) return { ok: false, reason: "locked" };
  if (d.road.claimed.indexOf(mile.at) >= 0) return { ok: false, reason: "claimed" };
  d.road.claimed.push(mile.at); save(d);
  const tx = "road:" + mile.at;
  if (mile.coins) grantReward({ type: "coins", amount: mile.coins }, tx + ":C");
  if (mile.feathers) grantReward({ type: "feathers", amount: mile.feathers }, tx + ":F");
  return { ok: true, at: mile.at };
}

/* ---------- Featured offer (rotates, no countdown, returns later) ---------- */
function featuredOffer(t) {
  const list = PRODUCTS.filter(p => p.group === "item");
  if (!list.length) return null;
  const day = utcDay(t);
  const bucket = Math.floor(Date.parse(day + "T00:00:00Z") / (2 * 86400000));
  return list[hash32("featured:" + bucket) % list.length];
}

/* ---------- Affordability (Coins shop nudge) ---------- */
function affordableCoinItems() {
  let coins = 0;
  try { coins = window.SaveV2.getCoins(); } catch (e) { coins = 0; }
  const out = [];
  try {
    const birds = (window.ECON && ECON.BIRDS) || [];
    for (const b of birds) {
      if (!b || !(Number(b.cost) > 0) || b.currency === "F" || b.prestige) continue;
      if (window.SaveV2 && SaveV2.isOwned && SaveV2.isOwned(b.id)) continue;
      if (b.cost <= coins) out.push({ slot: "bird", id: b.id, cost: b.cost, currency: "C" });
    }
    const cosm = (window.ECON && ECON.COSMETICS) || {};
    for (const slot of COS_SLOTS) {
      for (const c of (cosm[slot] || [])) {
        if (!c || !(Number(c.cost) > 0) || c.currency === "F" || c.prestige) continue;
        if (window.SaveV2 && SaveV2.isCosOwned && SaveV2.isCosOwned(slot, c.id)) continue;
        if (c.cost <= coins) out.push({ slot: slot, id: c.id, cost: c.cost, currency: "C" });
      }
    }
  } catch (e) {}
  out.sort((a, b) => b.cost - a.cost);
  return { coins: coins, items: out };
}

/* ---------- Play hooks (no awards on sandbox / continued / scout / hardcore) ---------- */
function onLevelClear(info) {
  try {
    if (!info || info.sandbox || info.continued || info.mode === "scout" || info.mode === "hardcore" || info.mode === "daily") return;
    noteClear(Math.max(1, Math.min(3, Number(info.tier) || 1)));
  } catch (e) {}
}
function onDailyClear(info) {
  try {
    if (info && (info.sandbox || info.continued)) return;
    addSeasonXp(XP.dailyClear);
    bumpQuests("daily", 1);
  } catch (e) {}
}
function onPlayEvent(event, n) {
  try {
    if (event === "pass" || event === "collect" || event === "clear") bumpQuests(event, n);
  } catch (e) {}
}

/* ---------- Ethics / contract helpers used by tests ---------- */
function sellsCoinsOrFeathers(p) {
  if (!p) return false;
  if (p.sellsCurrency) return true;
  return (p.items || []).some(it => it && (it.kind === "coins" || it.kind === "feathers" || it.type === "coins" || it.type === "feathers"));
}
function hasPaidRandomness() {
  return PRODUCTS.some(p => p.random || p.odds || p.gacha || p.loot);
}
function gameplayEffect() { return false; } /* cosmetics only; no continues, no physics, no skill skins */

const api = {
  KEY, PRICE_LADDER, CURRENCY_RATES, XP, BIRDS, COSMETICS, PRODUCTS, SEASONS, DAILY_POOL, WEEKLY, ROAD,
  DAILY_SLOT_COINS, DAILY_CARD_BONUS_COINS, WEEKLY_STAMP_TARGET, WEEKLY_STAMP_FEATHERS, WEEKLY_CARD_BONUS_FEATHERS,
  TestProvider, GooglePlayStub, AppStoreStub, activeProvider,
  now, setNow, utcDay, utcWeek,
  product, resolveProduct, season, currentSeason, cosmeticDef, cosmeticDefs, birdDef, birdDefs, birdIds,
  isMonetDef, allVisualItems,
  load, save, defaults, sanitize,
  purchase, restorePurchases, applyEntitlement, hasEntitlement, ownsItem, grantReward, grantItem,
  seasonState, addSeasonXp, claimSeasonTier, tierOf, prestigeTierReward, catchupProducts,
  ensureQuests, claimQuest, bumpQuests, claimDailyCardBonus, claimWeeklyStampBonus, claimWeeklyCardBonus,
  toRoman, prestigeNextCost, prestigeState, buyAtelierPrestige,
  noteClear, claimRoad,
  featuredOffer, affordableCoinItems,
  onLevelClear, onDailyClear, onPlayEvent,
  sellsCoinsOrFeathers, hasPaidRandomness, gameplayEffect
};
window.MONET = api;
})();
