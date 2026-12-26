(function () {
"use strict";
/* DIPWING — RPG-prototyp ovanpå nuvarande spel (feat/rpg-on-current).
   Separat lager: rör inte sim-core, fysik eller befintliga lägen. Öppnas bara via "RPG-prototyp".
   Vänster joystick styr fågeln ENDAST upp/ner. Framåt går automatiskt. */
var KEY = "dw_rpg_proto_v1";
var SLOTS = [
  { id: "huvud", name: "Huvud", role: "Precision och kritisk chans" },
  { id: "halsduk", name: "Halsduk", role: "Combo och rörelse" },
  { id: "vingar", name: "Vingar", role: "Attackhastighet" },
  { id: "kropp", name: "Kropp", role: "HP och skydd" },
  { id: "svans", name: "Svans", role: "Smidighet" },
  { id: "foljeslagare", name: "Följeslagare", role: "Stöd" },
  { id: "amulett", name: "Amulett", role: "Element" },
  { id: "relik", name: "Relik", role: "Unik effekt" }
];
var PETS = ["Seglarunge", "Ugglunge", "Molntuss"];
var RARITY = [
  { id: "vanlig", name: "Vanlig", col: "#C9CEDA", n: 1 },
  { id: "magisk", name: "Magisk", col: "#6FD38A", n: 2 },
  { id: "sallsynt", name: "Sällsynt", col: "#5AA9FF", n: 3 },
  { id: "sallsynt", name: "Sällsynt", col: "#5AA9FF", n: 4 },
  { id: "sallsynt", name: "Sällsynt", col: "#5AA9FF", n: 5 },
  { id: "unik", name: "Unik", col: "#E07A3F", n: 6 }
];
/* Rariteter som i Path of Exile, med svenska namn: Vanlig (normal), Magisk (1–2 affixer),
   Sällsynt (rare; tidigare Episk och Legendarisk räknas nu som Sällsynt), Unik. */
var CLASSES = {
  storm: { name: "Stormseglare", desc: "Attack, fart och combo. Eld och blixt.", col: "#6FB6FF", plan: "tornisA", pal: ["#3B4CC0", "#232B7A", "#4F63E0", "#1C2266", "#FFF1DC", "#FF6B4A", "#FFB830"], asc: "Åskvinge" },
  skatt: { name: "Skattjägaren", desc: "Loot, material och gear-droppar.", col: "#FFC857", plan: "kungsfiskare", pal: ["#1F8FA8", "#155E70", "#33B5C9", "#0E4654", "#FFF4D6", "#FFB830", "#FFE08A"], asc: "Kartläsaren" },
  vakt: { name: "Väktaren", desc: "HP, sköld och skydd.", col: "#9BE38A", plan: "uggla", pal: ["#8A6A4A", "#5A4230", "#A8845E", "#3E2C1E", "#F6E7CF", "#C9A36A", "#FFD27A"], asc: "Boets Sköld" }
};
var MATS = { runstoft: "Runstoft", stormkarnor: "Stormkärnor", glodkol: "Glödkol", bossfragment: "Bossfragment" };

/* ---------- stats ---------- */
function baseStats() {
  return { dmg: 10, atkspd: 1, crit: 0.05, critmult: 1.5, fire: 0, elec: 0, maxhp: 5, armor: 0, shield: 0, fireRes: 0, elecRes: 0, frostRes: 0, poisonRes: 0,
    loot: 0, rarity: 0, mats: 0, combo: 0, pierce: 0, multi: 0, burn: 0, chain: 0, leech: 0, flags: {} };
}
function addStats(a, s) { for (var k in s) { if (k === "flags") { for (var f in s.flags) a.flags[f] = true; } else a[k] = (a[k] || 0) + s[k]; } return a; }

/* ---------- skill tree: PoE-struktur, egna Dipwing-noder ---------- */
var SMALL = {
  storm: [
    ["Vasst Näbbhugg", { dmg: 1.2 }, "+12 % fjäderskada"],
    ["Snabba Vingslag", { atkspd: 0.05 }, "+5 % attackhastighet"],
    ["Skarpt Öga", { crit: 0.015 }, "+1,5 % kritisk chans"],
    ["Djup Träff", { critmult: 0.12 }, "+12 % kritisk skada"],
    ["Glödfjäder", { fire: 1.5 }, "+1,5 eldskada per träff"],
    ["Gnistrande Dun", { elec: 1.5 }, "+1,5 blixtskada per träff"],
    ["Stridsrytm", { combo: 0.06 }, "+6 % skada per combo-steg"],
    ["Genomträngande Fjäder", { pierce: 0.08 }, "+8 % chans att fjädern går genom en fiende"]
  ],
  skatt: [
    ["Fyndnäsa", { loot: 0.05 }, "+5 % chans att fiender droppar gear"],
    ["Glänsande Byte", { rarity: 0.04 }, "+4 % chans till högre raritet"],
    ["Materialsamlare", { mats: 0.08 }, "+8 % material från fiender"],
    ["Bytesinstinkt", { dmg: 0.6 }, "+6 % skada"],
    ["Snabb Plockning", { atkspd: 0.03 }, "+3 % attackhastighet"],
    ["Lyckofjäder", { crit: 0.01 }, "+1 % kritisk chans"],
    ["Skattkänsla", { loot: 0.04, mats: 0.04 }, "+4 % chans till gear-dropp och +4 % material"],
    ["Vaksam Samlare", { maxhp: 0.25 }, "+0,25 max HP"]
  ],
  vakt: [
    ["Tät Fjäderdräkt", { maxhp: 0.4 }, "+0,4 max HP"],
    ["Hornplåt", { armor: 0.04 }, "4 % chans att en träff inte gör skada"],
    ["Vindsköld", { shield: 0.2 }, "+0,2 sköld som återkommer efter en stund"],
    ["Stadig Kropp", { armor: 0.03 }, "3 % chans att en träff inte gör skada"],
    ["Motståndskraft", { maxhp: 0.3, fireRes: 0.06, elecRes: 0.06, frostRes: 0.06, poisonRes: 0.06 }, "+0,3 max HP och +6 % motstånd mot eld, blixt, frost och gift"],
    ["Skyddande Dun", { shield: 0.15 }, "+0,15 sköld"],
    ["Värnslag", { dmg: 0.7 }, "+7 % skada"],
    ["Lugn Puls", { leech: 0.02 }, "2 % chans att återfå HP när en fiende besegras"]
  ],
  neutral: [
    ["Kraftfull Stöt", { dmg: 0.9 }, "+9 % skada"],
    ["Seglivad", { maxhp: 0.3 }, "+0,3 max HP"],
    ["Snabb Avfyrning", { atkspd: 0.04 }, "+4 % attackhastighet"],
    ["Precisionsblick", { crit: 0.012 }, "+1,2 % kritisk chans"],
    ["Fyndchans", { loot: 0.035 }, "+3,5 % chans till gear-dropp"]
  ]
};
var NOTABLE = {
  storm: [
    ["Kluven Fjäderstorm", { multi: 1, dmg: -1.5 }, "Skjuter en extra fjäder, men varje fjäder gör 15 % mindre skada"],
    ["Åskkedja", { chain: 1 }, "Blixtskada hoppar till en fiende i närheten"],
    ["Antändande Träff", { burn: 1, fire: 2 }, "Träffar antänder fienden: eldskada över tid"],
    ["Stormkritik", { crit: 0.06, critmult: 0.3 }, "+6 % kritisk chans och +30 % kritisk skada"],
    ["Stridstempo", { atkspd: 0.15 }, "+15 % attackhastighet"],
    ["Genomborrande Storm", { pierce: 0.35 }, "+35 % chans att fjädern går genom fiender"],
    ["Blixtsnabb Salva", { atkspd: 0.1, elec: 2 }, "+10 % attackhastighet och +2 blixtskada"],
    ["Glödhet Precision", { crit: 0.04, fire: 2 }, "+4 % kritisk chans och +2 eldskada"]
  ],
  skatt: [
    ["Elitens Byte", { flags: { eliteGear: 1 } }, "Elitefiender droppar alltid gear"],
    ["Modifierad Jakt", { flags: { modLoot: 1 }, loot: 0.1 }, "Fiender med modifier droppar oftare gear och mer material"],
    ["Skattkammarblick", { rarity: 0.15 }, "+15 % chans till högre raritet"],
    ["Materialflöde", { mats: 0.3 }, "+30 % material"],
    ["Samlarinstinkt", { loot: 0.15 }, "+15 % chans till gear-dropp"],
    ["Bytesdelning", { flags: { petLoot: 1 } }, "Följeslagaren plockar droppar åt dig och ger +10 % material"],
    ["Kartlagd Rutt", { loot: 0.08, rarity: 0.08 }, "+8 % chans till gear-dropp och +8 % chans till högre raritet"],
    ["Full Packning", { mats: 0.15, maxhp: 0.5 }, "+15 % material och +0,5 max HP"]
  ],
  vakt: [
    ["Fjädersköld", { shield: 1 }, "+1 sköld som återkommer"],
    ["Järndräkt", { armor: 0.15, maxhp: 1 }, "+15 % chans att stå emot en träff och +1 max HP"],
    ["Livskraft", { maxhp: 2 }, "+2 max HP"],
    ["Återhämtande Vind", { leech: 0.12 }, "12 % chans att återfå HP när en fiende besegras"],
    ["Törne", { flags: { thorns: 1 } }, "Fiender som träffar dig tar skada tillbaka"],
    ["Orubblig", { flags: { steady: 1 }, armor: 0.08 }, "Modifierares effekter över tid gör mindre skada"],
    ["Glödande Motdrag", { fire: 3, burn: 1 }, "+3 eldskada, och träffar kan antända fienden"],
    ["Befäst Bo", { maxhp: 1.5, shield: 0.5 }, "+1,5 max HP och +0,5 sköld"],
    ["Vaksam Krets", { armor: 0.1, maxhp: 0.5 }, "10 % chans att stå emot en träff och +0,5 max HP"]
  ]
};
var KEYSTONE = {
  storm: [
    ["Himmelsspjut", { flags: { spear: 1 }, dmg: 6 }, "Fjädrar blir spjut: +60 % skada och går alltid genom fiender, men attackhastigheten halveras"],
    ["Tvillingvingar", { multi: 1, flags: { twin: 1 } }, "Skjuter alltid två fjädrar. Du kan inte göra kritiska träffar"],
    ["Stormhjärta", { flags: { stormheart: 1 }, elec: 4 }, "Var fjärde träff släpper en blixt som träffar alla fiender nära målet"]
  ],
  skatt: [
    ["Girigt Bo", { flags: { greedy: 1 }, loot: 0.5 }, "+50 % chans till gear-dropp, men fiender har 25 % mer HP"],
    ["Bytesjägare", { flags: { hunter: 1 } }, "Vanliga fiender droppar aldrig material, men elites och bossar droppar dubbelt gear"],
    ["Lyckokast", { flags: { luck: 1 }, rarity: 0.3 }, "Raritet slås två gånger och det bästa gäller"]
  ],
  vakt: [
    ["Stenbyst", { flags: { stone: 1 }, maxhp: 3 }, "+3 max HP, men du gör 20 % mindre skada"],
    ["Sköldpuls", { flags: { pulse: 1 }, shield: 2 }, "+2 sköld. Skölden återkommer dubbelt så snabbt men max HP minskar med 1"],
    ["Sista Fjädern", { flags: { lastfeather: 1 } }, "När du har 1 HP kvar gör du 50 % mer skada och får en sköld"]
  ]
};

function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

var TREE = null;
var TREE_C = 700; // Vingträdets karta är 1400×1400 med centrum 700,700
function buildTree() {
  if (TREE) return TREE;
  var nodes = [], edges = [];
  function add(n) { n.id = nodes.length; n.links = []; n.x += TREE_C; n.y += TREE_C; nodes.push(n); return n; }
  function link(a, b) { if (!a || !b || a === b) return; if (a.links.indexOf(b.id) >= 0) return; a.links.push(b.id); b.links.push(a.id); edges.push([a.id, b.id]); }
  function P(deg, r) { var a = deg * Math.PI / 180; return [Math.cos(a) * r, Math.sin(a) * r]; }
  var nIdx = { storm: 0, skatt: 0, vakt: 0 };
  function small(reg, deg, r, kind) {
    var pool = SMALL[reg], p = pool[(Math.floor(deg * 7 + r) % pool.length + pool.length) % pool.length];
    var q = P(deg, r);
    return add({ kind: kind || "small", region: reg, x: q[0], y: q[1], name: p[0], desc: p[2], stats: p[1] });
  }
  function travel(reg, deg, r) {
    var q = P(deg, r);
    return add({ kind: "travel", region: reg, x: q[0], y: q[1], name: "Vindväg", desc: "Transportnod. Ingen egen bonus, men den leder vidare.", stats: {} });
  }
  function notable(reg, deg, r) {
    var pool = NOTABLE[reg], d = pool[nIdx[reg]++ % pool.length], q = P(deg, r);
    return add({ kind: "notable", region: reg, x: q[0], y: q[1], name: d[0], desc: d[2], stats: d[1] });
  }
  function keystone(reg, ki, deg, r) {
    var d = KEYSTONE[reg][ki], q = P(deg, r);
    return add({ kind: "keystone", region: reg, x: q[0], y: q[1], name: d[0], desc: d[2], stats: d[1] });
  }
  // kedja av noder längs en radie
  function radial(reg, deg, r0, r1, count, a, b) {
    var prev = a;
    for (var i = 1; i <= count; i++) { var n = small(reg, deg, r0 + (r1 - r0) * i / (count + 1)); link(prev, n); prev = n; }
    link(prev, b);
  }
  // kedja längs en båge
  function arc(reg, deg0, deg1, r, count, a, b, useTravel) {
    var prev = a;
    for (var i = 1; i <= count; i++) { var d = deg0 + (deg1 - deg0) * i / (count + 1); var n = useTravel ? travel(reg, d, r) : small(reg, d, r); link(prev, n); prev = n; }
    link(prev, b);
  }
  // kluster: notable med små noder i en båge runt sig. Returnerar { hub, entry }
  function cluster(reg, deg, r, faceDeg, count, orbit) {
    orbit = orbit || 40;
    var hub = notable(reg, deg, r), q = P(deg, r), mem = [];
    for (var k = 0; k < count; k++) {
      var a = (faceDeg + (k - (count - 1) / 2) * 62) * Math.PI / 180;
      var p = SMALL[reg][((k + Math.abs(Math.floor(deg))) % SMALL[reg].length)];
      mem.push(add({ kind: "small", region: reg, x: q[0] + Math.cos(a) * orbit, y: q[1] + Math.sin(a) * orbit, name: p[0], desc: p[2], stats: p[1] }));
    }
    mem.forEach(function (m) { link(hub, m); });
    for (var j = 0; j < mem.length - 1; j++) link(mem[j], mem[j + 1]);
    return { hub: hub, entry: mem[Math.floor(mem.length / 2)], members: mem };
  }
  // hjul: ring av små noder, notable i mitten nås via två ekrar
  function wheel(reg, deg, r, spokes) {
    var hub = notable(reg, deg, r), q = P(deg, r), ring = [];
    for (var k = 0; k < 8; k++) {
      var a = (deg + k * 45) * Math.PI / 180;
      var p = SMALL[reg][k % SMALL[reg].length];
      ring.push(add({ kind: "small", region: reg, x: q[0] + Math.cos(a) * 46, y: q[1] + Math.sin(a) * 46, name: p[0], desc: p[2], stats: p[1] }));
    }
    for (var j = 0; j < 8; j++) link(ring[j], ring[(j + 1) % 8]);
    (spokes || [0, 4]).forEach(function (s) { link(hub, ring[s]); });
    return { hub: hub, ring: ring };
  }

  var starts = {};
  var angOf = { storm: -90, skatt: 150, vakt: 30 };
  var order = ["storm", "vakt", "skatt"];
  ["storm", "skatt", "vakt"].forEach(function (c) {
    var q = P(angOf[c], 150);
    starts[c] = add({ kind: "start", cls: c, region: c, x: q[0], y: q[1], name: CLASSES[c].name + " – start", desc: "Klassens startnod. Härifrån bygger du utåt.", stats: {} });
  });
  // inre ring av transportnoder mellan startnoderna
  for (var oi = 0; oi < 3; oi++) arc(order[oi], angOf[order[oi]], angOf[order[oi]] + 120, 150, 4, starts[order[oi]], starts[order[(oi + 1) % 3]], true);

  var out = { wheels: {}, cross: {} };
  ["storm", "skatt", "vakt"].forEach(function (c) {
    var A = angOf[c];
    // mittnav: korsväg där klassens grenar delar sig
    var hub = travel(c, A, 262);
    radial(c, A, 150, 262, 2, starts[c], hub);
    // inre kluster på var sida om navet
    [-1, 1].forEach(function (s) {
      var cl = cluster(c, A + s * 27, 318, A + s * 27 + 180, 4);
      link(hub, cl.entry);
    });
    // tre grenar utåt: två sidogrenar och en mittgren
    [-1, 1].forEach(function (s, si) {
      var B = A + s * 36;
      var w = wheel(c, B, 432, [4, 0]);
      // koppla navet till hjulets inre ringnod
      var inner = w.ring[s < 0 ? 6 : 2];
      var t = small(c, A + s * 30, 372); link(hub, t); link(t, inner);
      out.wheels[c + s] = w;
      // yttre kluster
      var oc = cluster(c, B + s * 6, 540, B + s * 6 + 180, 4, 36);
      var t2 = small(c, B + s * 3, 496); link(w.ring[s < 0 ? 2 : 6], t2); link(t2, oc.entry);
      // keystone längst ut
      var ks = keystone(c, si, B + s * 8, 628);
      var k1 = small(c, B + s * 7, 592); link(oc.hub, k1);
      var k2 = small(c, B + s * 7.5, 614); link(k1, k2); link(k2, ks);
    });
    // mittgren rakt ut
    var mw = cluster(c, A, 440, A + 180, 4);
    radial(c, A, 262, 440, 2, hub, mw.entry);
    var ks2 = keystone(c, 2, A, 612);
    var on = notable(c, A, 548);
    radial(c, A, 440, 548, 1, mw.hub, on);
    radial(c, A, 548, 612, 1, on, ks2);
    // koppla mittgrenen till sidohjulen (korsvägar inom klassen)
    [-1, 1].forEach(function (s) {
      var w = out.wheels[c + s];
      var side = w.ring[s < 0 ? 0 : 4];
      arc(c, A, A + s * 36, 440, 1, mw.members[s < 0 ? 0 : mw.members.length - 1], side, false);
    });
  });
  // korsvägar mellan klasserna: yttre båge mellan grannklassernas sidogrenar
  for (var ci = 0; ci < 3; ci++) {
    var c0 = order[ci], c1 = order[(ci + 1) % 3];
    var a0 = angOf[c0] + 44, a1 = angOf[c1] + 120 - 44;
    var w0 = out.wheels[c0 + 1], w1 = out.wheels[c1 + -1];
    var x0 = travel("neutral", a0, 452), x1 = travel("neutral", a1, 452);
    link(w0.ring[0], x0); link(w1.ring[4], x1);
    arc("neutral", a0, a1, 452, 3, x0, x1, true);
  }
  // Juvelplatser: egna noder som måste tas innan en juvel kan sättas i dem.
  [["storm", 20, 690], ["skatt", 140, 690], ["vakt", 260, 690]].forEach(function (q) {
    var near = null, bd = 1e9;
    nodes.forEach(function (n) {
      if (n.kind === "start") return;
      var dx = n.x - (TREE_C + Math.cos(q[1] * Math.PI / 180) * q[2]);
      var dy = n.y - (TREE_C + Math.sin(q[1] * Math.PI / 180) * q[2]);
      var d = dx * dx + dy * dy;
      if (d < bd) { bd = d; near = n; }
    });
    var pos = P(q[1], q[2]);
    var sock = add({ kind: "jewel", region: q[0], x: pos[0], y: pos[1], name: "Juvelplats", desc: "Sätt en juvel här när platsen är tagen.", stats: {} });
    if (near) link(near, sock);
  });
  TREE = { nodes: nodes, edges: edges, starts: starts, version: 3 };
  return TREE;
}

/* ascendancy: smaller specialization per class */
var ASC = {
  storm: { name: "Åskvinge", nodes: [
    ["Åskvinge", "Ascendancy-start för Stormseglare", {}],
    ["Kedjeblixt", "Blixtträffar hoppar till två extra fiender", { chain: 2, elec: 3 }],
    ["Stormurladdning", "Kritiska träffar utlöser en blixt som hoppar till en fiende", { flags: { critShock: 1 } }],
    ["Glödvinge", "Eldskada antänder alltid", { burn: 1, fire: 3 }],
    ["Flammande Stört", "Brinnande fiender exploderar när de besegras", { flags: { fireBurst: 1 } }],
    ["Stridsflykt", "+20 % attackhastighet och +10 % skada", { atkspd: 0.2, dmg: 1 }],
    ["Åskvädershjärta", "Var fjärde träff släpper en blixt som träffar alla fiender nära målet", { flags: { stormheart: 1 }, elec: 2 }],
    ["Askregn", "Brinnande fiender exploderar kraftigare och antänder grannar", { flags: { fireBurst: 1, ashRain: 1 }, fire: 2 }],
    ["Medvind", "+12 % attackhastighet och +4 % kritisk chans", { atkspd: 0.12, crit: 0.04 }]
  ], links: [[0, 1], [1, 2], [2, 6], [0, 3], [3, 4], [4, 7], [0, 5], [5, 8]], branches: [[1, 2, 6], [3, 4, 7], [5, 8]] },
  skatt: { name: "Kartläsaren", nodes: [
    ["Kartläsaren", "Ascendancy-start för Skattjägaren", {}],
    ["Rikligt Byte", "+25 % chans till gear-dropp", { loot: 0.25 }],
    ["Sällsynt Fynd", "Gear får oftare högre raritet", { rarity: 0.25 }],
    ["Materialsökare", "+40 % material", { mats: 0.4 }],
    ["Elitjägare", "Elites droppar ett extra gear", { flags: { eliteExtra: 1 } }],
    ["Dold Skatt", "Var tionde besegrade fiende ger ett garanterat gear", { flags: { tenth: 1 } }],
    ["Skattkarta", "Gear får högre föremålsnivå, så affixerna kan slå högre tiers", { flags: { mapIlvl: 1 }, rarity: 0.1 }],
    ["Fyndrik Mark", "+25 % material och +10 % chans till gear-dropp", { mats: 0.25, loot: 0.1 }],
    ["Gyllene Spår", "Bossar och elites ger ett extra material", { flags: { goldTrail: 1 } }]
  ], links: [[0, 1], [1, 2], [2, 6], [0, 3], [3, 4], [4, 7], [0, 5], [5, 8]], branches: [[1, 2, 6], [3, 4, 7], [5, 8]] },
  vakt: { name: "Boets Sköld", nodes: [
    ["Boets Sköld", "Ascendancy-start för Väktaren", {}],
    ["Starkare Sköld", "+2 sköld", { shield: 2 }],
    ["Sköldstöt", "När skölden tar en träff skadas fiender nära dig", { flags: { shieldBash: 1 } }],
    ["Järnkropp", "+3 max HP", { maxhp: 3 }],
    ["Orubbligt Bo", "Tar 1 mindre skada från brännande och elektriska effekter", { flags: { steadyHit: 1 }, armor: 0.1 }],
    ["Väktarens Vrede", "Ju lägre HP, desto mer skada", { flags: { rage: 1 } }],
    ["Sköldväv", "Skölden återkommer dubbelt så snabbt", { flags: { shieldWeave: 1 }, shield: 1 }],
    ["Orubblig Mur", "Modifierares effekter över tid gör hälften så stor skada", { flags: { steady: 1 }, maxhp: 1 }],
    ["Motanfall", "Fiender som träffar dig tar skada tillbaka", { flags: { thorns: 1 }, dmg: 1 }]
  ], links: [[0, 1], [1, 2], [2, 6], [0, 3], [3, 4], [4, 7], [0, 5], [5, 8]], branches: [[1, 2, 6], [3, 4, 7], [5, 8]] }
};

/* ---------- save ---------- */
var S = load();
migrateAll(); SK();
function fresh() { return { cls: null, alloc: [], asc: [], inv: [], eq: {}, mats: { runstoft: 0, stormkarnor: 0, glodkol: 0, bossfragment: 0 }, kills: 0, earned: 0, ascEarned: 0, level: 1, xp: 0, bossKills: 0, treeV: 3, market: null, listed: [], craftSel: null }; }
function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || "null"); if (o && typeof o === "object") return Object.assign(fresh(), o); } catch (e) {} return fresh(); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

/* Passiva poäng: per nivå (XP från besegrade fiender, elites och bossar), inte en per kill.
   Nivå 1 ger 1 poäng, varje ny nivå ger 1, så poängen är lika med nivån. Maxnivå 100 ger 100 poäng.
   Ingen XP-förlust vid död. */
var POINT_CAP = 100, LEVEL_CAP = 100, ASC_CAP = 4;
migrateProgress();
function xpNeed(lv) { return Math.round(6 + 2 * lv + 0.04 * lv * lv); }
function gainXp(n) {
  S.xp = (S.xp || 0) + n;
  var before = S.level || 1;
  while ((S.level || 1) < LEVEL_CAP && S.xp >= xpNeed(S.level || 1)) { S.xp -= xpNeed(S.level || 1); S.level = (S.level || 1) + 1; }
  if ((S.level || 1) >= LEVEL_CAP) S.xp = 0;
  if ((S.level || 1) > before) {
    if (F) { F.stats = totalStats(); toast("Nivå " + S.level + "! " + levelLine() + (S.level >= LEVEL_CAP ? " (maxnivå)" : " · ny passiv poäng")); levelUpFx(); }
    if (S.level >= 2) hint("point");
  }
}
function pointsTotal() { return Math.min(POINT_CAP, Math.max(1, S.level || 1)); }
function levelLine() { return "Nivå " + (S.level || 1) + " · " + pointsTotal() + " poäng"; }
function pointsUsed() { return Math.max(0, S.alloc.length - (S.cls ? 1 : 0)); }
function pointsLeft() { return pointsTotal() - pointsUsed(); }
/* Ascendancy: fasta poäng, 2 per besegrad boss, högst 4. */
function ascTrialsDone() {
  if (typeof S.ascTrials === "number") return S.ascTrials;
  return Math.min(2, S.bossKills || 0);
}
function ascTotal() { return Math.min(ASC_CAP, 2 * ascTrialsDone()); }
function ascUsed() { return Math.max(0, S.asc.length - (S.asc.length ? 1 : 0)); }
function ascLeft() { return ascTotal() - ascUsed(); }
function migrateProgress() {
  if (!S.level || S.level < 1) S.level = 1;
  if (S.progV !== 2 && S.progV !== 3) {
    // gamla sparningar fick 1 poäng per kill: räkna om tidigare kills till nivåer
    S.progV = 2;
    if ((S.kills || 0) > 0 && (S.level || 1) === 1 && !(S.xp > 0)) { var k = S.kills; S.level = 1; S.xp = 0; gainXp(k); }
  }
  if (S.progV !== 3) {
    // Nivå 100 och 1 poäng per nivå. Behåll nivån. XP inom nivån räknas om till samma andel av den nya kurvan.
    S.progV = 3;
    var oldNeed = 6 + (S.level || 1) * 2;
    if (S.xp > 0) S.xp = Math.min(xpNeed(S.level || 1) - 1, Math.round(S.xp / oldNeed * xpNeed(S.level || 1)));
  }
  if ((S.level || 1) > LEVEL_CAP) S.level = LEVEL_CAP;
  if (S.treeV !== 3) {
    // gammalt träd hade andra nod-id:n: behåll klassen och börja om från dess startnod
    S.treeV = 3;
    if (S.cls) S.alloc = [buildTree().starts[S.cls].id]; else S.alloc = [];
  }
  if (!Array.isArray(S.listed)) S.listed = [];
  // för många tagna noder efter poängändringen: ta bort de senast tagna
  while (pointsUsed() > pointsTotal() && S.alloc.length > 1) S.alloc.pop();
  if (S.asc.length && S.asc.some(function (i) { return i > 8; })) S.asc = [0];
  while (ascUsed() > ascTotal() && S.asc.length > 1) S.asc.pop();
}

function totalStats() {
  var st = baseStats();
  var T = buildTree();
  S.alloc.forEach(function (id) { var n = T.nodes[id]; if (n) addStats(st, n.stats || {}); });
  if (typeof jewelStats === "function") addStats(st, jewelStats());
  if (S.cls) S.asc.forEach(function (i) { var n = ASC[S.cls].nodes[i]; if (n) addStats(st, n[2] || {}); });
  SLOTS.forEach(function (sl) { var it = S.eq[sl.id]; if (it && !isUnid(it)) (it.stats || []).forEach(function (s) { addStats(st, s.s); }); });
  if (st.flags.stone) st.dmg *= 0.8; // Stenbyst: 20 % mindre skada
  if (st.flags.spear) st.atkspd *= 0.5;
  if (st.flags.pulse) st.maxhp -= 1;
  st.maxhp = Math.max(1, Math.round(st.maxhp));
  return st;
}

/* ---------- gear ---------- */
/* ---------- gear: bas, prefixes, suffixes (PoE-likt) ---------- */
var BASES = {
  huvud: [{ n: "Flygargoggles", ilvl: 1, imp: null }, { n: "Vindhjälm", ilvl: 4, imp: { t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, v: 1 } }, { n: "Fjäderkrona", ilvl: 8, imp: { t: "+{v} % kritisk skada", s: function (v) { return { critmult: v / 100 }; }, v: 10 } }, { n: "Stormhuva", ilvl: 12, imp: { t: "+{v} blixtskada", s: function (v) { return { elec: v }; }, v: 2 } }],
  halsduk: [{ n: "Molnhalsduk", ilvl: 1, imp: null }, { n: "Glödhalsduk", ilvl: 4, imp: { t: "+{v} eldskada", s: function (v) { return { fire: v }; }, v: 1 } }, { n: "Åskhalsduk", ilvl: 8, imp: { t: "+{v} blixtskada", s: function (v) { return { elec: v }; }, v: 1 } }, { n: "Resehalsduk", ilvl: 12, imp: { t: "+{v} % material", s: function (v) { return { mats: v / 100 }; }, v: 6 } }],
  vingar: [{ n: "Vindvingar", ilvl: 1, imp: null }, { n: "Stålspetsade vingar", ilvl: 4, imp: { t: "+{v} fjäderskada", s: function (v) { return { dmg: v }; }, v: 1 } }, { n: "Glödvingar", ilvl: 8, imp: { t: "+{v} eldskada", s: function (v) { return { fire: v }; }, v: 1 } }, { n: "Åskvingar", ilvl: 12, imp: { t: "+{v} % attackhastighet", s: function (v) { return { atkspd: v / 100 }; }, v: 4 } }],
  kropp: [{ n: "Dunväst", ilvl: 1, imp: { t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, v: 1 } }, { n: "Barkbrynja", ilvl: 4, imp: { t: "{v} % chans att stå emot en träff", s: function (v) { return { armor: v / 100 }; }, v: 3 } }, { n: "Stormväst", ilvl: 8, imp: { t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, v: 1 } }, { n: "Väktarväst", ilvl: 12, imp: { t: "+{v} sköld", s: function (v) { return { shield: v }; }, v: 1 } }],
  svans: [{ n: "Solfjäderssvans", ilvl: 1, imp: null }, { n: "Strömlinjesvans", ilvl: 4, imp: { t: "+{v} % attackhastighet", s: function (v) { return { atkspd: v / 100 }; }, v: 2 } }, { n: "Glödstjärt", ilvl: 8, imp: { t: "+{v} eldskada", s: function (v) { return { fire: v }; }, v: 1 } }, { n: "Åskstjärt", ilvl: 12, imp: { t: "+{v} blixtskada", s: function (v) { return { elec: v }; }, v: 1 } }],
  foljeslagare: [{ n: "Seglarunge", ilvl: 1, imp: { t: "+{v} % material", s: function (v) { return { mats: v / 100 }; }, v: 4 } }, { n: "Ugglunge", ilvl: 5, imp: { t: "+{v} % chans till gear-dropp", s: function (v) { return { loot: v / 100 }; }, v: 3 } }, { n: "Molntuss", ilvl: 10, imp: { t: "+{v} sköld", s: function (v) { return { shield: v }; }, v: 1 } }],
  amulett: [{ n: "Glödamulett", ilvl: 1, imp: { t: "+{v} eldskada", s: function (v) { return { fire: v }; }, v: 1 } }, { n: "Åskamulett", ilvl: 4, imp: { t: "+{v} blixtskada", s: function (v) { return { elec: v }; }, v: 1 } }, { n: "Bärnstensamulett", ilvl: 8, imp: { t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, v: 1 } }, { n: "Vindamulett", ilvl: 12, imp: { t: "+{v} % attackhastighet", s: function (v) { return { atkspd: v / 100 }; }, v: 3 } }],
  relik: [{ n: "Stormrelik", ilvl: 1, imp: { t: "+{v} blixtskada", s: function (v) { return { elec: v }; }, v: 1 } }, { n: "Glödrelik", ilvl: 4, imp: { t: "+{v} eldskada", s: function (v) { return { fire: v }; }, v: 1 } }, { n: "Boets relik", ilvl: 8, imp: { t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, v: 1 } }, { n: "Skattrelik", ilvl: 12, imp: { t: "+{v} % chans till gear-dropp", s: function (v) { return { loot: v / 100 }; }, v: 4 } }]
};
/* Affix: id, kind (p/s), slots, tiers från lägst till högst [krävd föremålsnivå, min, max], text, stat */
var ALLS = null;
var AFFIXES = [
  { id: "pdmg", k: "p", slots: ALLS, t: "+{v} fjäderskada", s: function (v) { return { dmg: v }; }, tiers: [[1, 1, 2], [5, 2, 4], [10, 4, 6], [16, 6, 9], [28, 9, 12], [42, 12, 16], [58, 16, 21], [76, 21, 27]] },
  { id: "pdmgp", k: "p", slots: ["vingar", "svans", "relik", "halsduk", "amulett"], t: "+{v} % skada", s: function (v) { return { dmg: v / 10 }; }, tiers: [[1, 5, 10], [6, 10, 16], [12, 16, 24], [26, 24, 32], [42, 32, 42], [60, 42, 54], [80, 54, 68]] },
  { id: "php", k: "p", slots: ["kropp", "huvud", "svans", "relik", "foljeslagare"], t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, tiers: [[1, 1, 1], [7, 1, 2], [14, 2, 3], [30, 3, 4], [50, 4, 5], [72, 5, 7]] },
  { id: "pfire", k: "p", slots: ["amulett", "vingar", "halsduk", "relik", "svans"], t: "+{v} eldskada", s: function (v) { return { fire: v }; }, tiers: [[1, 1, 3], [6, 3, 5], [12, 5, 8], [26, 8, 11], [42, 11, 15], [60, 15, 20], [80, 20, 26]] },
  { id: "pelec", k: "p", slots: ["amulett", "vingar", "huvud", "relik", "svans"], t: "+{v} blixtskada", s: function (v) { return { elec: v }; }, tiers: [[1, 1, 3], [6, 3, 5], [12, 5, 8], [26, 8, 11], [42, 11, 15], [60, 15, 20], [80, 20, 26]] },
  { id: "pshield", k: "p", slots: ["kropp", "svans", "huvud", "foljeslagare"], t: "+{v} sköld", s: function (v) { return { shield: v }; }, tiers: [[1, 1, 1], [9, 1, 2], [16, 2, 3], [32, 3, 4], [52, 4, 5], [74, 5, 6]] },
  { id: "pcritm", k: "p", slots: ["huvud", "vingar", "amulett"], t: "+{v} % kritisk skada", s: function (v) { return { critmult: v / 100 }; }, tiers: [[1, 8, 14], [6, 14, 22], [12, 22, 32], [28, 32, 42], [46, 42, 54], [66, 54, 68], [84, 68, 84]] },
  { id: "saspd", k: "s", slots: ["vingar", "halsduk", "svans", "amulett"], t: "+{v} % attackhastighet", s: function (v) { return { atkspd: v / 100 }; }, tiers: [[1, 3, 6], [5, 6, 9], [11, 9, 13], [26, 13, 17], [44, 17, 21], [64, 21, 26], [82, 26, 31]] },
  { id: "scrit", k: "s", slots: ["huvud", "amulett", "vingar", "relik"], t: "+{v} % kritisk chans", s: function (v) { return { crit: v / 100 }; }, tiers: [[1, 2, 4], [6, 4, 6], [12, 6, 9], [28, 9, 12], [46, 12, 15], [66, 15, 18], [84, 18, 22]] },
  { id: "sarmor", k: "s", slots: ["kropp", "huvud", "svans"], t: "{v} % chans att stå emot en träff", s: function (v) { return { armor: v / 100 }; }, tiers: [[1, 3, 6], [6, 6, 9], [12, 9, 13], [28, 13, 17], [46, 17, 21], [66, 21, 25], [84, 25, 30]] },
  { id: "sloot", k: "s", slots: ["foljeslagare", "relik", "halsduk", "amulett"], t: "+{v} % chans till gear-dropp", s: function (v) { return { loot: v / 100 }; }, tiers: [[1, 3, 6], [6, 6, 10], [12, 10, 15], [28, 15, 20], [46, 20, 25], [66, 25, 30]] },
  { id: "smats", k: "s", slots: ["foljeslagare", "halsduk", "relik"], t: "+{v} % material", s: function (v) { return { mats: v / 100 }; }, tiers: [[1, 6, 10], [6, 10, 16], [12, 16, 24], [28, 24, 32], [46, 32, 40], [66, 40, 50]] },
  { id: "scombo", k: "s", slots: ["halsduk", "svans", "vingar"], t: "+{v} % skada per combo-steg", s: function (v) { return { combo: v / 100 }; }, tiers: [[1, 3, 5], [6, 5, 8], [12, 8, 12], [28, 12, 16], [46, 16, 20], [66, 20, 25]] },
  { id: "sleech", k: "s", slots: ALLS, t: "{v} % chans att återfå 1 HP vid besegrad fiende", s: function (v) { return { leech: v / 100 }; }, tiers: [[3, 4, 8], [9, 8, 14], [26, 14, 20], [46, 20, 26], [68, 26, 32]] },
  { id: "shp", k: "s", slots: ["kropp", "huvud", "relik", "foljeslagare", "svans"], t: "+{v} max HP", s: function (v) { return { maxhp: v }; }, tiers: [[2, 1, 1], [10, 1, 2], [30, 2, 3], [50, 3, 4], [72, 4, 6]] },
  { id: "sfres", k: "s", slots: null, t: "+{v} % eldmotstånd", s: function (v) { return { fireRes: v / 100 }; }, tiers: [[1, 6, 10], [12, 10, 16], [28, 16, 22], [48, 22, 28], [70, 28, 35]] },
  { id: "seres", k: "s", slots: null, t: "+{v} % blixtmotstånd", s: function (v) { return { elecRes: v / 100 }; }, tiers: [[1, 6, 10], [12, 10, 16], [28, 16, 22], [48, 22, 28], [70, 28, 35]] },
  { id: "scres", k: "s", slots: null, t: "+{v} % frostmotstånd", s: function (v) { return { frostRes: v / 100 }; }, tiers: [[1, 6, 10], [12, 10, 16], [28, 16, 22], [48, 22, 28], [70, 28, 35]] },
  { id: "spres", k: "s", slots: null, t: "+{v} % giftmotstånd", s: function (v) { return { poisonRes: v / 100 }; }, tiers: [[1, 6, 10], [12, 10, 16], [28, 16, 22], [48, 22, 28], [70, 28, 35]] }
];
function itemLevelNow() { return Math.max(1, Math.min(100, S.level || 1)); }
function affixById(id) { for (var i = 0; i < AFFIXES.length; i++) if (AFFIXES[i].id === id) return AFFIXES[i]; return null; }
function tierFor(a, ilvl) { var best = -1; for (var i = 0; i < a.tiers.length; i++) if (a.tiers[i][0] <= ilvl) best = i; return best; }
function rollAffix(a, ilvl) {
  var ti = tierFor(a, ilvl); if (ti < 0) return null;
  // lägre tiers kan också slås, så att inte alla affixer blir högsta möjliga
  if (ti > 0 && Math.random() < 0.35) ti--;
  var tr = a.tiers[ti];
  var v = tr[1] + Math.floor(Math.random() * (tr[2] - tr[1] + 1));
  return { id: a.id, k: a.k, tier: a.tiers.length - ti, v: v, min: tr[1], max: tr[2], text: a.t.replace("{v}", String(v)), s: a.s(v) };
}
function affixCounts(ri) {
  // 0 vanlig, 1 ovanlig (magisk), 2 sällsynt, 3 episk, 4 legendarisk
  if (ri === 0) return [0, 0];
  if (ri === 1) { var r = Math.random(); return r < 0.34 ? [1, 0] : r < 0.67 ? [0, 1] : [1, 1]; }
  var total = ri === 2 ? 3 + (Math.random() < 0.5 ? 1 : 0) : ri === 3 ? 4 + (Math.random() < 0.5 ? 1 : 0) : 5 + (Math.random() < 0.5 ? 1 : 0);
  var p = Math.min(3, Math.max(total - 3, Math.round(total / 2) + (Math.random() < 0.5 ? 0 : (Math.random() < 0.5 ? -1 : 1))));
  var s = Math.min(3, total - p);
  return [p, s];
}
var uid = 1;
function rollItem(slotId, rarityBoost, elem, ilvl) {
  var r = Math.random() + rarityBoost;
  var ri = r > 1.35 ? 4 : r > 1.1 ? 3 : r > 0.8 ? 2 : r > 0.45 ? 1 : 0;
  var slot = slotId || SLOTS[Math.floor(Math.random() * SLOTS.length)].id;
  ilvl = ilvl || itemLevelNow();
  var bases = BASES[slot].filter(function (b) { return b.ilvl <= ilvl; });
  // högre föremålsnivå gynnar senare baser
  var base = bases[Math.random() < 0.55 ? bases.length - 1 : Math.floor(Math.random() * bases.length)];
  var counts = affixCounts(ri);
  var used = {};
  function pick(kind, n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var pool = AFFIXES.filter(function (a) { return a.k === kind && !used[a.id] && (!a.slots || a.slots.indexOf(slot) >= 0) && tierFor(a, ilvl) >= 0; });
      if (elem === "fire" && kind === "p" && !used.pfire) { var f = affixById("pfire"); if (pool.indexOf(f) < 0 && tierFor(f, ilvl) >= 0) pool.push(f); }
      if (elem === "elec" && kind === "p" && !used.pelec) { var e2 = affixById("pelec"); if (pool.indexOf(e2) < 0 && tierFor(e2, ilvl) >= 0) pool.push(e2); }
      if (!pool.length) break;
      var a = pool[Math.floor(Math.random() * pool.length)];
      used[a.id] = true;
      var ra = rollAffix(a, ilvl); if (ra) out.push(ra);
    }
    return out;
  }
  var prefixes = pick("p", counts[0]);
  var suffixes = pick("s", counts[1]);
  var implicit = base.imp ? { text: base.imp.t.replace("{v}", String(base.imp.v)), s: base.imp.s(base.imp.v) } : null;
  if (ri === 3 || ri === 4) ri = 2; // Episk och Legendarisk blir Sällsynt (PoE: normal, magisk, sällsynt, unik)
  var it = { uid: uid++, slot: slot, base: base.n, name: base.n, rarity: ri, ilvl: ilvl, implicit: implicit, prefixes: prefixes, suffixes: suffixes, v: 2 };
  it.identified = ri === 0; // vanliga är identifierade från början, magiska och sällsynta droppar oidentifierade
  syncItemStats(it);
  // Unika föremål: sällsynt, egen raritet. Utan rarity-boost kan de bara komma från elites/boss via boost.
  if (ri >= 3 && Math.random() < (ri === 4 ? 0.5 : 0.12)) return makeUnique(slot, ilvl);
  return it;
}
/* ---------- unika föremål: fasta egna effekter, inga slumpade affixer ---------- */
var UNIQUES = [
  { id: "stormfjader", name: "Stormfjädern", slot: "vingar", base: "Åskvingar", ilvl: 6, lines: [{ t: "+3 blixtskada", s: { elec: 3 } }, { t: "+10 % attackhastighet", s: { atkspd: 0.1 } }], u: { t: "Unik: 15 % chans att en träff släpper en blixt som hoppar till en fiende i närheten", s: { flags: { uqStorm: 1 } } } },
  { id: "askkrona", name: "Askkronan", slot: "huvud", base: "Fjäderkrona", ilvl: 5, lines: [{ t: "+20 % kritisk skada", s: { critmult: 0.2 } }, { t: "+2 eldskada", s: { fire: 2 } }], u: { t: "Unik: träffar antänder alltid fienden", s: { burn: 1 } } },
  { id: "vandrarens", name: "Vandrarens Halsduk", slot: "halsduk", base: "Resehalsduk", ilvl: 4, lines: [{ t: "+12 % material", s: { mats: 0.12 } }], u: { t: "Unik: var tionde besegrade fiende ger ett garanterat gear", s: { flags: { tenth: 1 } } } },
  { id: "frostdun", name: "Frostdunet", slot: "kropp", base: "Stormväst", ilvl: 6, lines: [{ t: "+2 max HP", s: { maxhp: 2 } }], u: { t: "Unik: träffade fiender blir bromsade", s: { flags: { uqFrost: 1 } } } },
  { id: "vindsvans", name: "Virvelsvansen", slot: "svans", base: "Strömlinjesvans", ilvl: 4, lines: [{ t: "+6 % attackhastighet", s: { atkspd: 0.06 } }, { t: "+1 fjäderskada", s: { dmg: 1 } }], u: { t: "Unik: +20 % chans att fjädern går genom en fiende", s: { pierce: 0.2 } } },
  { id: "trogna", name: "Trogna Ugglungen", slot: "foljeslagare", base: "Ugglunge", ilvl: 5, lines: [{ t: "+8 % chans till gear-dropp", s: { loot: 0.08 } }], u: { t: "Unik: följeslagaren ger +20 % material", s: { mats: 0.2 } } },
  { id: "hjartsten", name: "Boets Hjärtesten", slot: "amulett", base: "Bärnstensamulett", ilvl: 6, lines: [{ t: "+1 max HP", s: { maxhp: 1 } }, { t: "+1 sköld", s: { shield: 1 } }], u: { t: "Unik: skada från brännande, elektriska och giftiga effekter minskar med 30 %", s: { flags: { uqGuard: 1 } } } },
  { id: "stormfurstens", name: "Stormfurstens Relik", slot: "relik", base: "Stormrelik", ilvl: 10, boss: true, lines: [{ t: "+3 blixtskada", s: { elec: 3 } }, { t: "+2 fjäderskada", s: { dmg: 2 } }], u: { t: "Unik: blixtskada hoppar till en extra fiende", s: { chain: 1 } } },
  { id: "tistelvinge", name: "Tistelvingen", slot: "vingar", base: "Stålspetsade vingar", ilvl: 8, lines: [{ t: "+3 fjäderskada", s: { dmg: 3 } }], u: { t: "Unik: 25 % chans att en träffad fiende blöder och tar skada över tid", s: { flags: { uqThorn: 1 } } } }
];
function makeUnique(slotId, ilvl) {
  ilvl = ilvl || itemLevelNow();
  var pool = UNIQUES.filter(function (u) { return (!slotId || u.slot === slotId) && u.ilvl <= Math.max(ilvl, 4); });
  if (!pool.length) pool = UNIQUES.filter(function (u) { return !slotId || u.slot === slotId; });
  if (!pool.length) pool = UNIQUES;
  var U = pool[Math.floor(Math.random() * pool.length)];
  var base = BASES[U.slot].filter(function (b) { return b.n === U.base; })[0] || BASES[U.slot][0];
  var implicit = base.imp ? { text: base.imp.t.replace("{v}", String(base.imp.v)), s: base.imp.s(base.imp.v) } : null;
  var it = { uid: uid++, slot: U.slot, base: base.n, name: U.name, rarity: 5, ilvl: Math.max(ilvl, U.ilvl), implicit: implicit, prefixes: [], suffixes: [], v: 2, uniq: U.id,
    fixed: U.lines.map(function (l) { return { text: l.t, s: l.s }; }), unique: { text: U.u.t, s: U.u.s } };
  it.identified = false;
  syncItemStats(it);
  return it;
}
function syncItemStats(it) {
  var st = [];
  if (it.implicit) st.push(it.implicit);
  (it.prefixes || []).forEach(function (a) { st.push({ text: a.text, s: a.s }); });
  (it.suffixes || []).forEach(function (a) { st.push({ text: a.text, s: a.s }); });
  (it.fixed || []).forEach(function (f) { st.push(f); });
  if (it.unique) st.push(it.unique);
  it.stats = st;
  return it;
}
/* Gamla föremål (före prefix/suffix) görs om: behåller sina värden men delas upp i prefix och suffix utan dubbletter. */
function migrateItem(it) {
  if (!it || it.v === 2) return it;
  var slot = it.slot;
  it.base = it.name; it.ilvl = it.ilvl || 1; it.implicit = null; it.prefixes = []; it.suffixes = []; it.v = 2;
  var seen = {};
  (it.stats || []).forEach(function (s) {
    if (/^Legendarisk/.test(s.text)) { it.unique = s; return; }
    var key = Object.keys(s.s || {}).filter(function (k) { return k !== "flags"; })[0] || s.text;
    if (seen[key]) return; seen[key] = true;
    var kind = (key === "dmg" || key === "maxhp" || key === "fire" || key === "elec" || key === "shield" || key === "critmult") ? "p" : "s";
    var m = String(s.text).match(/(\d+)/);
    var v = m ? Number(m[1]) : 0;
    var a = { id: "old_" + key, k: kind, tier: 0, v: v, min: v, max: v, text: s.text, s: s.s, old: true };
    if (kind === "p" && it.prefixes.length < 3) it.prefixes.push(a); else if (it.suffixes.length < 3) it.suffixes.push(a);
  });
  syncItemStats(it);
  return it;
}
function normalizeRarity(it) {
  if (!it) return it;
  if (it.rarity === 3 || it.rarity === 4) it.rarity = 2;
  if (it.identified == null) it.identified = true; // tidigare föremål var alltid synliga
  if (it.rarity === 0 && !it.uniq) { it.prefixes = []; it.suffixes = []; syncItemStats(it); }
  return it;
}
function migrateAll() {
  (S.inv || []).forEach(function (it) { normalizeRarity(migrateItem(it)); });
  SLOTS.forEach(function (sl) { if (S.eq[sl.id]) normalizeRarity(migrateItem(S.eq[sl.id])); });
  (S.listed || []).forEach(function (L) { if (L && L.it) normalizeRarity(L.it); });
  if (typeof S.scrolls !== "number") S.scrolls = 0;
}
function isUnid(it) { return !!it && it.identified === false; }
function rarityName(it) {
  if (isUnid(it)) return "Oidentifierad";
  if (it.rarity === 3 || it.rarity === 4) return "Sällsynt";
  return RARITY[it.rarity] ? RARITY[it.rarity].name : "Vanlig";
}
function itemTitle(it) { return isUnid(it) ? "Oidentifierad " + it.base : it.name; }
function affixLine(a) {
  return "<small class='rpg-aff " + (a.k === "p" ? "p" : "s") + "'>" + a.text + " <span class='rng'>(" + a.min + "–" + a.max + ")" + (a.tier ? " · T" + a.tier : "") + "</span></small>";
}
function itemHtml(it) {
  migrateItem(it);
  var slot = SLOTS.filter(function (s) { return s.id === it.slot; })[0];
  var h = "<small class='rpg-base'>Bas: " + it.base + " · Föremålsnivå " + it.ilvl + "</small>";
  if (isUnid(it)) return h + "<small class='rpg-unid'>Oidentifierad. Använd en identifieringsscroll för att se prefix, suffix och effekter.</small>";
  if (it.implicit) h += "<small class='rpg-impl'>Implicit: " + it.implicit.text + "</small>";
  if (it.prefixes.length) h += "<small class='rpg-ah'>Prefix (" + it.prefixes.length + "/3)</small>" + it.prefixes.map(affixLine).join("");
  if (it.suffixes.length) h += "<small class='rpg-ah'>Suffix (" + it.suffixes.length + "/3)</small>" + it.suffixes.map(affixLine).join("");
  if (it.uniq) h += (it.fixed || []).map(function (f) { return "<small class='rpg-uniq'>" + f.text + "</small>"; }).join("");
  else if (!it.prefixes.length && !it.suffixes.length) h += "<small>Inga affixer</small>";
  if (it.unique) h += "<small class='rpg-uniq'>" + it.unique.text + "</small>";
  return h;
}

/* ---------- Active Skills + Support Gems (tillägg 1.1) ---------- */
var TAGN = { Projectile: "Projektil", Area: "Område", Elemental: "Element", Movement: "Rörelse", Defensive: "Defensiv", Channelled: "Kanaliserad", Attack: "Attack", Charged: "Laddning" };
var START_SKILL = { storm: "blixt", skatt: "falk", vakt: "vind" };
function startSkill() { var m = { storm: "blixt", skatt: "falk", vakt: "vind" }; return (S && S.cls && m[S.cls]) || "fjader"; }
/* Gem-nivå följer karaktärsnivån. Kvalitet 0–20 % växer med nivån. */
function gemLevel() { return Math.max(1, Math.min(100, S.level || 1)); }
function gemQuality() { return Math.min(20, Math.floor(((S.level || 1) - 1) / 5)); }
function gemMul() { return (1 + (gemLevel() - 1) * 0.03) * (1 + gemQuality() * 0.004); }
var ACTIVE = {
  fjader: { name: "Fjäderprojektil", tags: ["Projectile", "Attack", "Charged"], cd: 0.48, cost: 0, desc: "Skjuter en snabb fjäder framåt mot närmaste fiende." },
  vind: { name: "Vindstöt", tags: ["Area", "Attack", "Charged"], cd: 0.95, cost: 6, desc: "Kort tryckvåg framför fågeln som träffar alla nära och knuffar dem." },
  blixt: { name: "Blixtkedja", tags: ["Elemental", "Attack"], cd: 0.85, cost: 8, desc: "Blixt mot närmaste fiende som hoppar vidare till upp till 2 fiender." },
  svarm: { name: "Fjädersvärm", tags: ["Projectile", "Attack", "Charged"], cd: 0.8, cost: 4, desc: "Fyra mindre fjädrar i solfjäder." },
  bubbla: { name: "Skyddsbubbla", tags: ["Defensive"], cd: 4.2, cost: 12, desc: "Egen plats. Används automatiskt när en träff är på väg eller HP är lågt. En bubbla tar nästa träff." },
  rusch: { name: "Vingrusch", tags: ["Movement"], cd: 3.0, cost: 10, desc: "Egen plats. Används automatiskt när en krock är nära. Kort osårbar rusch som skadar fiender." },
  falk: { name: "Falkblick", tags: ["Projectile", "Attack", "Charged"], cd: 0.7, cost: 2, desc: "Snabb fjäder som markerar träffad fiende. Markerade tar 35 % mer skada." },
  stormkall: { name: "Stormkall", tags: ["Channelled", "Elemental", "Attack", "Charged"], cd: 0.25, cost: 0, desc: "Laddar upp i 1,2 s och släpper en kraftig stråle mot en fiende." }
};
var ACTIVE_ORDER = ["fjader", "vind", "blixt", "svarm", "bubbla", "rusch", "falk", "stormkall"];
var SUPPORTS = {
  multishot: { name: "Flerfjäder", tags: ["Projectile"], compat: ["fjader", "svarm", "falk"], desc: "Tre projektiler i spridning.", trade: "60 % skada per projektil, 15 % längre cooldown." },
  piercing: { name: "Genomträngning", tags: ["Projectile"], compat: ["fjader", "svarm", "falk"], desc: "Går igenom upp till 3 fiender.", trade: "20 % mindre skada per träff." },
  chain: { name: "Kedja", tags: ["Projectile"], compat: ["fjader", "svarm", "falk", "blixt"], desc: "Träffen hoppar vidare till upp till 2 fiender.", trade: "30 % mindre skada per hopp." },
  homing: { name: "Målsökande", tags: ["Projectile"], compat: ["fjader", "svarm", "falk"], desc: "Projektiler söker sig mot fiender, men svänger begränsat.", trade: "25 % långsammare projektil, 10 % mindre skada." },
  explosive: { name: "Explosion", tags: ["Area"], compat: ["fjader", "svarm", "falk", "vind", "stormkall"], desc: "Exploderar vid träff och skadar fiender nära.", trade: "15 % mindre direkt skada, 20 % längre cooldown." },
  rapid: { name: "Snabbhet", tags: ["Attack"], compat: ["fjader", "svarm", "falk", "vind", "blixt", "stormkall", "bubbla", "rusch"], desc: "35 % kortare cooldown.", trade: "22 % mindre skada och kostar energi." },
  charged: { name: "Uppladdning", tags: ["Charged"], compat: ["fjader", "svarm", "falk", "stormkall", "vind"], desc: "Laddar upp till 1,2 s före varje attack. Håll höger sida för full laddning.", trade: "Längre tid mellan attacker, oladdad träff ger bara 70 % skada." },
  frost: { name: "Frost", tags: ["Elemental"], compat: ["fjader", "svarm", "falk", "vind", "blixt", "stormkall", "bubbla"], desc: "Träffade fiender bromsas i 1,6 s.", trade: "15 % mindre skada. Elites och tunga bromsas bara lite." },
  storm: { name: "Storm", tags: ["Elemental"], compat: ["fjader", "svarm", "falk", "vind", "blixt", "stormkall", "rusch"], desc: "Extra blixtskada och en kedjeblixt till en fiende nära.", trade: "Kräver 4 energi per attack." },
  ret: { name: "Återkomst", tags: ["Projectile"], compat: ["fjader", "svarm", "falk"], desc: "Projektilen vänder och flyger tillbaka, och kan träffa igen.", trade: "25 % längre cooldown." },
  split: { name: "Delning", tags: ["Projectile"], compat: ["fjader", "svarm", "falk"], desc: "Delar sig i två efter första träffen.", trade: "Delprojektilerna gör 50 % skada." },
  knockback: { name: "Knuff", tags: ["Area"], compat: ["fjader", "svarm", "falk", "vind", "rusch", "bubbla", "stormkall"], desc: "Trycker träffade fiender bakåt.", trade: "15 % mindre skada. Tunga fiender och elites flyttas kortare." }
};
var SUPPORT_ORDER = ["multishot", "piercing", "chain", "homing", "explosive", "rapid", "charged", "frost", "storm", "ret", "split", "knockback"];
function freshSkills() { var st = startSkill(); return { owned: [st], active: st, sup: [], links: {}, gems: 0, guard: null, move: null, v: 2 }; }
function SK() {
  if (!S.skills || typeof S.skills !== "object") S.skills = freshSkills();
  var k = S.skills;
  var ss = startSkill();
  if (!Array.isArray(k.owned) || !k.owned.length) k.owned = [ss];
  if (S.cls && k.owned.indexOf(ss) < 0) k.owned.push(ss);
  if (k.v !== 2) {
    // tidigare började alla med Fjäderprojektil. Klassens startskill blir anfallsskill om inget annat valts.
    k.v = 2;
    if (S.cls && (k.active === "fjader" || !k.active) && ss !== "fjader") k.active = ss;
  }
  if (k.active === "bubbla" || k.active === "rusch") k.active = ss; // försvar och rörelse har egna platser
  if (!k.active || k.owned.indexOf(k.active) < 0) k.active = k.owned[0];
  if (!Array.isArray(k.sup)) k.sup = [];
  if (!k.links || typeof k.links !== "object") k.links = {};
  if (k.owned.indexOf("bubbla") >= 0 && !k.guard) k.guard = "bubbla";
  if (k.owned.indexOf("rusch") >= 0 && !k.move) k.move = "rusch";
  return k;
}
function supportSlots() { var lv = (S.level || 1); return lv >= 30 ? 3 : lv >= 12 ? 2 : 1; }
function nextSlotAt() { var n = supportSlots(); return n === 1 ? 12 : n === 2 ? 30 : null; }
function linksOf(a) { var k = SK(); if (!Array.isArray(k.links[a])) k.links[a] = [null, null, null]; return k.links[a]; }
function activeSupports(a) { var n = supportSlots(); return linksOf(a).slice(0, n).filter(function (x) { return x && SUPPORTS[x]; }); }
function compatReason(a, sup) {
  var sp = SUPPORTS[sup], ac = ACTIVE[a];
  if (!sp || !ac) return "Okänd gem";
  // Taggarna styr: skillen måste ha minst en av supportens taggar. Undantag står i compat (t.ex. Kedja på Blixtkedja).
  var shares = sp.tags.some(function (t) { return ac.tags.indexOf(t) >= 0; });
  if (!shares && sp.compat.indexOf(a) < 0) return sp.name + " kräver " + sp.tags.map(function (t) { return TAGN[t]; }).join("/") + " och passar inte " + ac.name + " (" + ac.tags.map(function (t) { return TAGN[t]; }).join(", ") + ").";
  if (a === "bubbla" || a === "rusch") return ac.name + " har en egen plats och tar inga supports här.";
  return null;
}
function linkSupport(a, slot, sup) {
  var k = SK();
  if (k.sup.indexOf(sup) < 0) return "Du har inte den gemen än.";
  if (slot >= supportSlots()) return "Platsen är låst. Fler platser låses upp genom spel.";
  var why = compatReason(a, sup); if (why) return why;
  var L = linksOf(a);
  for (var i = 0; i < 3; i++) if (i !== slot && L[i] === sup) return sup === "ret" ? "Return sitter redan på den här skillen. Dubbla identiska supports är inte tillåtna." : SUPPORTS[sup].name + " sitter redan på den här skillen. Dubbla identiska supports är inte tillåtna.";
  L[slot] = sup; save(); return null;
}
function unlinkSupport(a, slot) { linksOf(a)[slot] = null; save(); }

/* Beräknar attackens beteende för en skill med givna supports. Används både av striden och förhandsvisningen. */
function skillProfile(a, sups) {
  var A = ACTIVE[a];
  var P = { a: a, sups: sups.slice(), tags: A.tags.slice(), cd: A.cd, cost: A.cost, dmgMul: 1, count: 1, spread: 0, pierce: 0, chain: 0, homing: false,
    explosive: false, frost: false, storm: false, ret: false, split: false, knock: 0, charge: 0, speed: 250, proj: false, notes: [] };
  if (a === "fjader" || a === "falk") { P.proj = true; P.speed = a === "falk" ? 330 : 260; }
  if (a === "svarm") { P.proj = true; P.count = 4; P.spread = 34; P.dmgMul = 0.45; P.speed = 230; }
  if (a === "blixt") P.chain = 2;
  if (a === "vind") P.knock = 26;
  var has = function (s) { return sups.indexOf(s) >= 0; };
  if (has("multishot")) { P.count += 2; P.spread = Math.max(P.spread, 26); P.dmgMul *= 0.6; P.cd *= 1.15; }
  if (has("piercing")) { P.pierce += 3; P.dmgMul *= 0.8; }
  if (has("chain")) { P.chain += 2; }
  if (has("homing")) { P.homing = true; P.speed *= 0.75; P.dmgMul *= 0.9; }
  if (has("explosive")) { P.explosive = true; P.dmgMul *= 0.85; P.cd *= 1.2; }
  if (has("rapid")) { P.cd *= 0.65; P.dmgMul *= 0.78; P.cost += 3; }
  if (has("charged")) { P.charge = 1.2; }
  if (has("frost")) { P.frost = true; P.dmgMul *= 0.85; }
  if (has("storm")) { P.storm = true; P.cost += 4; }
  if (has("ret")) { P.ret = true; P.cd *= 1.25; }
  if (has("split")) { P.split = true; }
  if (has("knockback")) { P.knock += 34; P.dmgMul *= 0.85; }
  if (a === "stormkall") P.charge = Math.max(P.charge, 1.2);
  return P;
}
function profileLines(P) {
  var L = [];
  var A = ACTIVE[P.a];
  if (P.proj) L.push(P.count + (P.count > 1 ? " projektiler" : " projektil") + (P.spread ? " i spridning" : ""));
  if (P.pierce) L.push("går igenom " + P.pierce + " fiender");
  if (P.chain) L.push("hoppar till " + P.chain + " fiender");
  if (P.homing) L.push("söker mål");
  if (P.explosive) L.push("exploderar vid träff");
  if (P.frost) L.push("bromsar");
  if (P.storm) L.push("blixtskada + kedjeblixt");
  if (P.ret) L.push("återvänder");
  if (P.split) L.push("delar sig vid träff");
  if (P.knock) L.push("knuffar bakåt");
  if (P.charge) L.push("laddas " + P.charge.toFixed(1).replace(".", ",") + " s");
  if (P.a === "bubbla") L.push("skyddar mot en träff");
  if (P.a === "rusch") L.push("kort osårbar rusch");
  if (P.a === "falk") L.push("markerar svag punkt");
  L.push("skada " + Math.round(P.dmgMul * 100) + " % per träff");
  L.push("cooldown " + P.cd.toFixed(2).replace(".", ",") + " s");
  if (P.cost) L.push("energi " + P.cost);
  return L;
}
function dropGem(m) {
  var k = SK();
  var chance = m.elite ? 0.34 : 0.11;
  if (Math.random() >= chance) return null;
  var missingA = ACTIVE_ORDER.filter(function (a) { return k.owned.indexOf(a) < 0; });
  var missingS = SUPPORT_ORDER.filter(function (s) { return k.sup.indexOf(s) < 0; });
  var got = null;
  if (missingA.length && (m.elite ? Math.random() < 0.45 : Math.random() < 0.25)) { got = { kind: "active", id: missingA[Math.floor(Math.random() * missingA.length)] }; k.owned.push(got.id); }
  else if (missingS.length) { got = { kind: "support", id: missingS[Math.floor(Math.random() * missingS.length)] }; k.sup.push(got.id); }
  else if (missingA.length) { got = { kind: "active", id: missingA[0] }; k.owned.push(got.id); }
  if (got) { k.gems++; spawnGemDrop(m, got); }
  return got;
}

function uncutState() {
  if (!S.uncut || typeof S.uncut !== "object") S.uncut = { skill: 0, support: 0 };
  if (typeof S.uncut.skill !== "number") S.uncut.skill = 0;
  if (typeof S.uncut.support !== "number") S.uncut.support = 0;
  return S.uncut;
}
function missingSkills() { var k = SK(); return ACTIVE_ORDER.filter(function (a) { return k.owned.indexOf(a) < 0; }); }
function missingSupports() { var k = SK(); return SUPPORT_ORDER.filter(function (x) { return k.sup.indexOf(x) < 0; }); }
function chooseUncut(kind, id) {
  var u = uncutState(), k = SK();
  if (kind === "skill") {
    if (u.skill <= 0 || !ACTIVE[id] || k.owned.indexOf(id) >= 0) return false;
    u.skill--; k.owned.push(id);
    if (id === "bubbla") k.guard = "bubbla";
    if (id === "rusch") k.move = "rusch";
  } else {
    if (u.support <= 0 || !SUPPORTS[id] || k.sup.indexOf(id) >= 0) return false;
    u.support--; k.sup.push(id);
  }
  save();
  return true;
}
function dropUncut(m) {
  var u = uncutState();
  var got = [];
  if (m.boss) {
    u.skill++; u.support++; got.push("skill", "support");
  } else {
    var chance = m.elite ? 0.16 : 0.06;
    if (Math.random() < chance) {
      var kind = Math.random() < 0.5 ? "skill" : "support";
      u[kind]++; got.push(kind);
    }
  }
  return got;
}
function appendUncutChoices(parent, refresh) {
  var u = uncutState();
  if (!u.skill && !u.support) return;
  var card = el("div", "rpg-card");
  card.appendChild(el("div", "", "<b>Oslipade gems</b> <small>Välj vilken saknad skill eller support den blir. Inget köps.</small>"));
  if (u.skill) {
    card.appendChild(el("small", "", "Oslipad skill-gem: " + u.skill + " st"));
    var row = el("div", "rpg-skillrow");
    var miss = missingSkills();
    if (!miss.length) row.appendChild(el("small", "", "Alla skills är redan hittade. Den oslipade skill-gemen sparas."));
    miss.forEach(function (id) {
      var b = el("button", "rpg-btn", ACTIVE[id].name); b.type = "button";
      b.addEventListener("click", function () { if (chooseUncut("skill", id)) refresh(); });
      row.appendChild(b);
    });
    card.appendChild(row);
  }
  if (u.support) {
    card.appendChild(el("small", "", "Oslipad support-gem: " + u.support + " st"));
    var row2 = el("div", "rpg-skillrow");
    var missS = missingSupports();
    if (!missS.length) row2.appendChild(el("small", "", "Alla supports är redan hittade. Den oslipade support-gemen sparas."));
    missS.forEach(function (id) {
      var b = el("button", "rpg-btn", SUPPORTS[id].name); b.type = "button";
      b.addEventListener("click", function () { if (chooseUncut("support", id)) refresh(); });
      row2.appendChild(b);
    });
    card.appendChild(row2);
  }
  parent.appendChild(card);
}

function spawnGemDrop(m, got) {
  if (!F || !F.scene || !F.T) return;
  var col = got.kind === "active" ? "#ff5a7a" : "#4fd1a5";
  var mesh = new F.T.Mesh(new F.T.IcosahedronGeometry(6, 0), new F.T.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.35 }));
  mesh.position.set(m.x, m.y + 10, 6);
  F.scene.add(mesh);
  F.drops.push({ mesh: mesh, t: 2.6 });
}

/* ---------- DOM ---------- */
var root, view = "closed";
function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function css() {
  var st = document.createElement("style");
  st.textContent = [
    "#rpgEntry{position:fixed;top:calc(236px + env(safe-area-inset-top));right:10px;left:auto;transform:none;z-index:9000;border:1.5px solid #E8C36A;background:rgba(16,22,52,.88);color:#FFE7A8;font:700 13px/1 system-ui,sans-serif;padding:10px 14px;border-radius:999px;min-height:44px;box-shadow:0 4px 14px rgba(0,0,0,.35)}",
    ".rpg-modal{position:absolute;inset:0;z-index:20;background:rgba(4,8,20,.72);display:flex;align-items:center;justify-content:center;padding:18px}",
    ".rpg-input{width:100%;min-height:44px;border-radius:10px;border:1.5px solid rgba(232,195,106,.6);background:rgba(12,18,44,.9);color:#fff;font:600 14px system-ui;padding:6px 10px;box-sizing:border-box;margin-top:4px}",
    ".rpg-filters{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}",
    ".rpg-fl small{font-size:12px;color:#cfd6ea}",
    ".rpg-listing{margin-top:8px}",
    "#rpgRoot{position:fixed;inset:0;z-index:20000;background:#0b1024;color:#F4F1E8;font-family:system-ui,-apple-system,sans-serif;overflow:hidden;touch-action:none}",
    "#rpgRoot[hidden]{display:none}",
    ".rpg-top{position:absolute;top:0;left:0;right:0;height:56px;display:flex;align-items:center;gap:4px;padding:6px 6px;padding-top:calc(6px + env(safe-area-inset-top));background:linear-gradient(180deg,rgba(8,12,30,.92),rgba(8,12,30,.55));z-index:5}",
    ".rpg-top h2{font-size:15px;margin:0;flex:1;font-weight:800;white-space:nowrap}",
    ".rpg-bag{min-width:44px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center}",
    ".rpg-btn{border:1.5px solid rgba(232,195,106,.8);background:rgba(20,28,64,.9);color:#FFE7A8;border-radius:12px;min-height:44px;padding:0 12px;font:700 13px system-ui;}",
    ".rpg-top .rpg-btn{padding:0 8px}",
    ".rpg-btn.primary{background:linear-gradient(180deg,#3fbf6a,#2a8f4c);color:#fff;border-color:#bff0cf}",
    ".rpg-panel{position:absolute;inset:0;overflow:auto;padding:68px 14px 20px;touch-action:pan-y}",
    ".rpg-card{background:rgba(18,26,58,.92);border:1px solid rgba(232,195,106,.45);border-radius:16px;padding:14px;margin:0 0 12px}",
    ".rpg-class{display:block;width:100%;text-align:left;margin:0 0 10px;padding:14px;border-radius:16px;border:2px solid rgba(255,255,255,.15);background:rgba(18,26,58,.95);color:#fff;min-height:72px}",
    ".rpg-class b{display:block;font-size:18px}",
    ".rpg-class small{color:#cfd6ea;font-size:13px}",
    ".rpg-hubgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}",
    ".rpg-hubgrid .rpg-btn{min-height:64px;font-size:15px}",
    "#rpgGL{position:absolute;inset:0;width:100%;height:100%;display:block}",
    "#rpgFire{--cool:0;--charge:0;position:absolute;right:16px;bottom:28px;width:96px;height:96px;min-width:44px;min-height:44px;border-radius:50%;border:2px solid #ffe7a8;background:radial-gradient(circle at 35% 28%,#4d73c4,#142044 72%);color:#fff6d8;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;box-shadow:0 8px 18px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.25);font:800 12px system-ui;padding:10px;touch-action:none;overflow:hidden}",
    "#rpgFire .rpg-fire-ring{position:absolute;inset:4px;border-radius:50%;pointer-events:none;background:conic-gradient(rgba(255,211,106,.95) calc(var(--charge) * 1%), rgba(120,170,255,.55) 0 calc((100 - var(--cool)) * 1%), rgba(8,12,28,.55) 0);-webkit-mask:radial-gradient(farthest-side, transparent calc(100% - 6px), #000 calc(100% - 5px));mask:radial-gradient(farthest-side, transparent calc(100% - 6px), #000 calc(100% - 5px))}",
    "#rpgFire b,#rpgFire small{position:relative;z-index:1}",
    "#rpgFire b{font-size:12px;line-height:1.1;text-align:center}",
    "#rpgFire small{font-size:11px;opacity:.85;font-weight:700}",
    "#rpgFire.on{transform:scale(.96);background:radial-gradient(circle at 35% 30%,#e0b24a,#7a4e12 72%);color:#1a1208}",
    "#rpgJoy{position:absolute;width:120px;height:120px;border-radius:50%;border:2px solid rgba(232,195,106,.85);background:rgba(14,24,60,.45);pointer-events:none;opacity:.45;z-index:4}",
    "#rpgJoy.on{opacity:.9}",
    "#rpgKnob{position:absolute;width:56px;height:56px;border-radius:50%;left:32px;top:32px;background:radial-gradient(circle at 35% 30%,#fff3c4,#d9a93c);border:2px solid #fff1c2;box-shadow:0 2px 8px rgba(0,0,0,.4)}",
    ".rpg-hp{position:absolute;left:12px;top:64px;z-index:5;font-size:13px;font-weight:800}",
    ".rpg-hpbar{width:140px;height:10px;border-radius:6px;background:rgba(0,0,0,.45);overflow:hidden;border:1px solid rgba(255,255,255,.3)}",
    ".rpg-hpbar i{display:block;height:100%;background:linear-gradient(90deg,#ff5a6a,#ff9a6a)}",
    ".rpg-toast{position:absolute;left:50%;transform:translateX(-50%);top:auto;bottom:auto;top:118px;z-index:6;background:rgba(10,14,34,.86);border:1px solid rgba(232,195,106,.6);padding:8px 12px;border-radius:12px;font-size:13px;max-width:86%;text-align:center;pointer-events:none}",
    ".rpg-char{position:relative;height:430px;margin-top:4px}",
    ".rpg-slot{position:absolute;width:78px;height:78px;border-radius:14px;border:2px solid rgba(232,195,106,.55);background:rgba(12,18,44,.92);color:#dfe6f7;font-size:11px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:4px}",
    ".rpg-slot b{font-size:11px;color:#FFE7A8}",
    ".rpg-slot span{font-size:10px;line-height:1.15;margin-top:2px}",
    "#rpgCharBird{position:absolute;left:50%;top:50%;width:180px;height:200px;transform:translate(-50%,-50%)}",
    ".rpg-inv{display:flex;flex-direction:column;gap:8px}",
    ".rpg-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:8px}",
    ".rpg-cell{aspect-ratio:1;border-radius:10px;border:2px solid rgba(255,255,255,.18);background:rgba(8,12,30,.9);padding:2px;display:flex;align-items:center;justify-content:center;position:relative}",
    ".rpg-cell img,.rpg-cell canvas{width:100%;height:100%;object-fit:contain;pointer-events:none}",
    ".rpg-cell.sel{box-shadow:0 0 0 2px #fff inset}",
    ".rpg-cell .unid{position:absolute;right:2px;bottom:1px;font-size:10px;font-weight:800;color:#f3e2b3;text-shadow:0 1px 2px #000}",
    ".rpg-slot img{width:42px;height:42px;object-fit:contain;pointer-events:none}",
    ".rpg-unid{color:#f3e2b3!important}",
    ".rpg-item{border:1.5px solid;border-radius:12px;padding:8px 10px;background:rgba(12,18,44,.9);text-align:left;color:#fff}",
    ".rpg-item small{display:block;color:#cfd6ea}",
    "#rpgTreeCv{position:absolute;inset:0;width:100%;height:100%;touch-action:none}",
    ".rpg-treebar{position:absolute;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:5;display:flex;gap:6px;align-items:center}",
    ".rpg-info{position:absolute;left:10px;right:10px;bottom:64px;z-index:6;background:rgba(10,14,34,.94);border:1px solid rgba(232,195,106,.6);border-radius:14px;padding:10px 12px;font-size:13px}",
    ".rpg-base{color:#aeb8d4!important;font-size:12px}",
    ".rpg-impl{color:#d8c48a!important}",
    ".rpg-ah{color:#E8C36A!important;font-weight:800;margin-top:4px;font-size:12px;letter-spacing:.3px}",
    ".rpg-aff.p{color:#bcd4ff!important}",
    ".rpg-aff.s{color:#c8f0d0!important}",
    ".rpg-aff .rng{color:#9aa4c0}",
    ".rpg-uniq{color:#FFB23A!important}",
    ".rpg-eq{margin-top:8px;border-top:1px solid rgba(232,195,106,.3);padding-top:6px}",
    ".rpg-skillrow{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}",
    ".rpg-skill{min-height:56px;border-radius:12px;border:1.5px solid rgba(255,255,255,.18);background:rgba(12,18,44,.9);color:#fff;text-align:left;padding:6px 10px}",
    ".rpg-skill b{display:block;font-size:14px}",
    ".rpg-skill small{font-size:12px;color:#cfd6ea}",
    ".rpg-skill.sel{border-color:#E8C36A;box-shadow:0 0 0 1px #E8C36A inset}",
    ".rpg-skill.locked,.rpg-gem.locked{opacity:.55}",
    ".rpg-slots3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin:10px 0}",
    ".rpg-sslot{min-height:60px;border-radius:12px;border:2px dashed rgba(79,209,165,.7);background:rgba(12,18,44,.9);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center}",
    ".rpg-sslot small{font-size:12px;color:#cfd6ea}",
    ".rpg-sslot b{font-size:13px}",
    ".rpg-sslot.sel{border-style:solid;border-color:#E8C36A}",
    ".rpg-sslot.locked{border-color:rgba(255,255,255,.2);color:#9aa4c0}",
    ".rpg-prof{margin-top:6px}",
    ".rpg-prof small,.rpg-card small{display:block;font-size:12.5px;color:#cfd6ea;line-height:1.35}",
    ".rpg-tag{display:inline-block;font-size:11px;border:1px solid rgba(232,195,106,.5);border-radius:999px;padding:1px 7px;margin:2px 3px 0 0;color:#FFE7A8}",
    ".rpg-cmp{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px}",
    ".rpg-cmp small{font-size:12px}",
    ".rpg-pvcv{width:100%;height:auto;border-radius:10px;margin-top:8px;display:block}",
    ".rpg-gems{display:flex;flex-direction:column;gap:8px;margin-top:8px}",
    ".rpg-gem{min-height:56px;border-radius:12px;border:1.5px solid rgba(79,209,165,.7);background:rgba(12,18,44,.9);color:#fff;text-align:left;padding:8px 10px}",
    ".rpg-gem b{font-size:14px}",
    ".rpg-gem small{display:block;font-size:12px;color:#cfd6ea}",
    ".rpg-gem .trade{color:#f0c58a}",
    ".rpg-gem.incompat{border-color:rgba(255,110,110,.6)}",
    ".bad{color:#ff9a9a!important}",
    ".rpg-skhud{position:absolute;right:12px;top:64px;z-index:5;font-size:12px;font-weight:800;text-align:right;max-width:190px}",
    ".rpg-enbar{width:120px;height:6px;border-radius:4px;background:rgba(0,0,0,.45);overflow:hidden;margin-left:auto;margin-top:3px;border:1px solid rgba(255,255,255,.25)}",
    ".rpg-enbar i{display:block;height:100%;background:linear-gradient(90deg,#4f8fff,#9fe4ff)}",
    ".rpg-legend{display:none;position:absolute;top:62px;bottom:auto;right:10px;left:auto;max-width:190px;text-align:right;z-index:5;font-size:11px;background:rgba(10,14,34,.7);padding:6px 8px;border-radius:10px;line-height:1.4}"
  ].join("\n");
  document.head.appendChild(st);
}

function menuVisible() {
  var m = document.getElementById("menuOv");
  return !m || !m.hidden;
}
function ensureEntry() {
  var b = document.getElementById("rpgEntry");
  if (!b) {
    b = el("button", "", "RPG-prototyp");
    b.id = "rpgEntry"; b.type = "button";
    b.setAttribute("aria-label", "Öppna RPG-prototypen");
    b.addEventListener("click", function (e) { e.stopPropagation(); openProto(); });
    document.body.appendChild(b);
  }
  var show = view === "closed" && menuVisible();
  b.style.display = show ? "block" : "none";
}

function openProto() {
  view = "open";
  if (!root) {
    root = el("div"); root.id = "rpgRoot";
    document.body.appendChild(root);
  }
  root.hidden = false;
  ensureEntry();
  ensure3D().then(function () { if (!S.cls) showClass(); else showHub(); }).catch(function () { if (!S.cls) showClass(); else showHub(); });
}
function closeProto() {
  stopFlight();
  view = "closed";
  if (root) root.hidden = true;
  ensureEntry();
}

var threeReady = null;
function loadScript(src) {
  return new Promise(function (res, rej) {
    var hit = Array.prototype.some.call(document.scripts, function (s) { return s.getAttribute("src") === src; });
    if (hit && (src.indexOf("three") < 0 || window.THREE_R3D)) return res();
    var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
}
function ensure3D() {
  if (threeReady) return threeReady;
  threeReady = loadScript("src/three-r3d.js").then(function () { return loadScript("src/r3d-studio.js"); });
  return threeReady;
}


function bagIconButton() {
  var b = el("button", "rpg-btn rpg-bag");
  b.type = "button";
  b.setAttribute("aria-label", "Påse");
  b.title = "Påse";
  b.innerHTML = "<svg viewBox='0 0 32 32' width='22' height='22' aria-hidden='true'><path d='M11 8c0-3 2-5 5-5s5 2 5 5' fill='none' stroke='#FFE7A8' stroke-width='2'/><path d='M8 11h16l2 15c.2 2-1.2 3.5-3.2 3.5H9.2C7.2 29.5 5.8 28 6 26z' fill='#c8923a' stroke='#FFE7A8' stroke-width='1.6'/><path d='M12 16h8' stroke='#5a3410' stroke-width='1.6' stroke-linecap='round'/></svg>";
  b.addEventListener("click", function () {
    showChar();
    var grid = document.getElementById("rpgInvGrid");
    if (grid && grid.scrollIntoView) grid.scrollIntoView({ block: "start" });
  });
  return b;
}
function topbar(title, back) {
  var t = el("div", "rpg-top");
  var b = el("button", "rpg-btn", back ? "‹ Tillbaka" : "‹ Spelet");
  b.type = "button";
  b.addEventListener("click", back || closeProto);
  t.appendChild(b);
  t.appendChild(el("h2", "", title));
  return t;
}

function showClass() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Välj klass", null));
  var p = el("div", "rpg-panel");
  p.appendChild(el("div", "rpg-card", "<b>RPG-prototyp</b><br><small>Byggd ovanpå nuvarande Dipwing. Vanliga lägen och tryckstyrning är oförändrade. Här väljer du klass, flyger med vänster joystick upp och ner, möter fiender med modifiers och bygger din karaktär.</small>"));
  ["storm", "skatt", "vakt"].forEach(function (c) {
    var btn = el("button", "rpg-class", "<b style='color:" + CLASSES[c].col + "'>" + CLASSES[c].name + "</b><small>" + CLASSES[c].desc + "</small><small>Startnod: " + CLASSES[c].name + " – start · Ascendancy: " + CLASSES[c].asc + "</small>");
    btn.type = "button"; btn.dataset.cls = c;
    btn.addEventListener("click", function () { requestClass(c); });
    p.appendChild(btn);
  });
  root.appendChild(p);
}
function requestClass(c) {
  var invested = S.cls && (pointsUsed() > 0 || S.asc.length > 1);
  if (!invested) { chooseClass(c); return; }
  var ov = el("div", "rpg-modal"); ov.id = "rpgClassWarn";
  ov.innerHTML = "<div class='rpg-card'><b>Byta klass?</b><br><small>Om du byter från " + CLASSES[S.cls].name + " till " + CLASSES[c].name + " nollställs färdighetsträdet (" + pointsUsed() + " tagna noder) och ascendancy (" + ascUsed() + " tagna noder). Poängen får du tillbaka. Gear, material och skills behålls.</small><div class='rpg-skillrow'><button type='button' class='rpg-btn' id='rpgClassNo'>Avbryt</button><button type='button' class='rpg-btn primary' id='rpgClassYes'>Byt och nollställ</button></div></div>";
  root.appendChild(ov);
  ov.querySelector("#rpgClassNo").addEventListener("click", function () { ov.remove(); });
  ov.querySelector("#rpgClassYes").addEventListener("click", function () { ov.remove(); chooseClass(c); });
}
function chooseClass(c) {
  S.cls = c;
  var T = buildTree();
  S.alloc = [T.starts[c].id];
  S.asc = [];
  S.treeV = 3;
  var k = SK(), ss = START_SKILL[c];
  if (k.owned.indexOf(ss) < 0) k.owned.push(ss);
  k.active = ss;
  k.v = 2;
  save();
  showHub();
}


var MAPS = [
  { id: "stormrevet", name: "Stormrevet", need: 20, mods: "Fler skyttar och storm", roles: ["skytt", "jagare", "stod"], reward: "stormkarnor" },
  { id: "askslatten", name: "Askslätten", need: 30, mods: "Svärmar och eld", roles: ["svarm", "jagare", "skytt"], reward: "glodkol" },
  { id: "isgraven", name: "Isgraven", need: 40, mods: "Vakter och frost", roles: ["vakt", "tung", "stod"], reward: "runstoft" },
  { id: "glodkratern", name: "Glödkratern", need: 60, mods: "Tunga fiender och eld", roles: ["tung", "skytt", "stod"], reward: "glodkol" },
  { id: "tidsspiralen", name: "Tidsspiralen", need: 80, mods: "Blandade roller", roles: ["jagare", "skytt", "vakt", "stod"], reward: "stormkarnor" },
  { id: "skuggvingen", name: "Skuggvingen", need: 92, mods: "Eliter oftare", roles: ["tung", "skytt", "svarm", "stod"], reward: "bossfragment" }
];
function mapsUnlocked() {
  return (S.trials && S.trials.stormfursten) || (S.bossKills || 0) > 0;
}
function mapBias() {
  if (!S.mapLog) S.mapLog = [];
  var recent = S.mapLog.slice(-4);
  var wins = recent.filter(function (x) { return x.win; }).length;
  if (recent.length >= 3 && wins >= 3) return 1;
  if (recent.length >= 2 && wins === 0) return -1;
  return 0;
}
function chooseMap() {
  var lv = S.level || 1;
  var open = MAPS.filter(function (m) { return lv >= m.need; });
  if (!open.length) open = [MAPS[0]];
  var bias = mapBias();
  var idx = Math.floor(Math.random() * open.length);
  if (bias > 0) idx = Math.min(open.length - 1, idx + 1);
  if (bias < 0) idx = Math.max(0, idx - 1);
  return open[idx];
}
function showMaps() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Endgame-kartor", showHub));
  var p = el("div", "rpg-panel");
  if (!mapsUnlocked()) {
    p.appendChild(el("div", "rpg-card", "<b>Kartor</b><br><small>Besegra Stormfursten för att öppna endgame-kartor.</small>"));
    root.appendChild(p); return;
  }
  var pick = chooseMap();
  S.mapOffer = pick.id;
  var bias = mapBias();
  p.appendChild(el("div", "rpg-card", "<b>Lokal kartväljare</b><br><small>Systemet väljer en karta efter nivå och hur tidigare kartor gick. Belöningen är samma sorts intjänade material som annars.</small><br><small>" + (bias > 0 ? "Du har klarat de senaste kartorna, så nästa blandning är lite hårdare." : bias < 0 ? "De senaste kartorna gick sämre, så nästa blandning är lite lugnare." : "Blandningen är normal.") + "</small>"));
  MAPS.forEach(function (m) {
    var locked = (S.level || 1) < m.need;
    var card = el("div", "rpg-card");
    card.style.borderColor = m.id === pick.id ? "#ffe7a8" : "#3a4a70";
    card.innerHTML = "<b style='color:#f3e2b3'>" + m.name + "</b>" + (m.id === pick.id ? " · föreslagen" : "") + "<br><small>" + m.mods + " · från nivå " + m.need + (locked ? " · låst" : "") + "</small>";
    if (!locked) {
      var b = el("button", "rpg-btn" + (m.id === pick.id ? " primary" : ""), "Flyg " + m.name); b.type = "button"; b.style.marginTop = "6px";
      b.addEventListener("click", function () { S.activeMap = m.id; startFlight(); });
      card.appendChild(b);
    }
    p.appendChild(card);
  });
  root.appendChild(p);
}
function showHub() {
  stopFlight();
  root.innerHTML = "";
  var hubTop = topbar("RPG-prototyp", null); hubTop.appendChild(bagIconButton()); root.appendChild(hubTop);
  var p = el("div", "rpg-panel");
  var c = CLASSES[S.cls];
  p.appendChild(el("div", "rpg-card", "<b style='color:" + c.col + "'>" + c.name + "</b><br><small>" + c.desc + "</small><br><small>" + levelLine() + " · Kvar att använda: " + pointsLeft() + " · XP " + Math.floor(S.xp || 0) + "/" + ((S.level || 1) >= LEVEL_CAP ? "max" : xpNeed(S.level || 1)) + " · Besegrade fiender: " + S.kills + "</small><br><small>Ascendancy-poäng: " + ascTotal() + " av " + ASC_CAP + " · Bossar besegrade: " + (S.bossKills || 0) + ". Poäng ges per nivå, ascendancy-poäng per boss.</small><br><small>Material: Runstoft " + S.mats.runstoft + " · Stormkärnor " + S.mats.stormkarnor + " · Glödkol " + S.mats.glodkol + " · Bossfragment " + S.mats.bossfragment + "</small>"));
  var g = el("div", "rpg-hubgrid");
  [["Flyg", startFlight], ["Karaktär", showChar], ["Färdighetsträd", function () { showTree(false); }], ["Ascendancy", function () { showTree(true); }], ["Skills och gems", function () { showSkills(); }], ["Hantverk", function () { showCraft(); }], ["Marknad", function () { showMarket(); }], ["Stash", function () { showStash(); }], ["Kartor", function () { showMaps(); }], ["Shop", function () { showShop(); }], ["Byt klass", function () { showClass(); }]].forEach(function (x) {
    var b = el("button", "rpg-btn" + (x[0] === "Flyg" ? " primary" : ""), x[0]); b.type = "button";
    b.addEventListener("click", x[1]); g.appendChild(b);
  });
  p.appendChild(g);
  p.appendChild(el("div", "rpg-card", "<small>Gear och material tjänas genom spel och kan inte köpas. Utseendet är separat från kraften.</small>"));
  root.appendChild(p);
}

/* ---------- 3D helpers ---------- */

function applyCosmetics() {
  if (!F || !F.bird || !F.bird.root) return;
  if (S.owned && S.owned.skin) {
    F.bird.root.traverse(function (o) {
      if (o.material && o.material.color && !o.userData.cos) {
        o.userData.cos = true;
        o.material = o.material.clone();
        o.material.color.offsetHSL(0.08, 0.15, 0.08);
        if (o.material.emissive) o.material.emissive.set("#6a4a10");
      }
    });
  }
  if (S.owned && S.owned.trail && F.bird && F.bird.root && !F.trailRibbon) {
    var rib = new F.T.Mesh(new F.T.ConeGeometry(4.5, 28, 6), new F.T.MeshBasicMaterial({ color: "#ffe08a", transparent: true, opacity: 0.9 }));
    rib.rotation.z = Math.PI / 2;
    rib.position.set(-22, -4, 3);
    F.bird.root.add(rib);
    F.trailRibbon = rib;
  }
  if (S.owned && S.owned.skin && F.scene && F.T && !F.skinMark) {
    var crown = new F.T.Mesh(new F.T.ConeGeometry(5, 12, 5), new F.T.MeshLambertMaterial({ color: "#ffd36a", emissive: "#a87418", emissiveIntensity: 0.35, flatShading: true }));
    crown.position.set(2, 16, 2);
    F.bird.root.add(crown);
    F.skinMark = crown;
  }
  if (S.owned && S.owned.pet && F.scene && F.T && !F.petMesh) {
    var T = F.T;
    var pet = new T.Group();
    var body = new T.Mesh(new T.SphereGeometry(7, 8, 6), new T.MeshLambertMaterial({ color: "#f0c36a", flatShading: true }));
    var wing = new T.Mesh(new T.ConeGeometry(4, 12, 4), new T.MeshLambertMaterial({ color: "#fff1c2", flatShading: true }));
    wing.rotation.z = 1.2; wing.position.set(-2, 3, 0);
    pet.add(body); pet.add(wing);
    F.scene.add(pet); F.petMesh = pet;
  }
}
function updateCosmetics(dt) {
  if (!F || !F.scene || !F.T) return;
  if (S.owned && S.owned.trail) {
    F.trailT = (F.trailT || 0) + dt;
    if (F.trailT > 0.08) {
      F.trailT = 0;
      var bit = new F.T.Mesh(new F.T.SphereGeometry(5.5, 6, 4), new F.T.MeshBasicMaterial({ color: "#ffe08a", transparent: true, opacity: 0.95 }));
      bit.position.set(-18 + (F.dashX || 0), F.birdY - 18, 6);
      F.scene.add(bit);
      F.fx.push({ mesh: bit, t: 0.9, grow: -0.2 });
    }
  }
  if (F.petMesh) F.petMesh.position.set(-28 + (F.dashX || 0), F.birdY + 22 + Math.sin(F.t * 3) * 3, 3);
}
function makeBirdMesh(cls) {
  var T = window.THREE_R3D, ST = window.R3D_STUDIO;
  if (!T || !ST || !ST.makeSwift) return null;
  var c = CLASSES[cls] || CLASSES.storm;
  var b = ST.makeSwift(c.pal, c.plan);
  try { ST.buildScarf(b, c.pal[5]); } catch (e) {}
  return b;
}
function poseBird(b, t, vy) {
  var ST = window.R3D_STUDIO;
  if (!b || !ST) return;
  try { ST.poseSwift(b, { menu: false, palId: "tornis", vy: vy || 0, since: null, dead: false, blink: false, happy: false }, t, false); } catch (e) {}
}

/* ---------- flight ---------- */
var F = null;
function startFlight() {
  stopFlight();
  root.innerHTML = "";
  var cv = document.createElement("canvas"); cv.id = "rpgGL";
  root.appendChild(cv);
  var top = topbar("RPG-flygning", showHub);
  var ch = el("button", "rpg-btn", "Karaktär"); ch.type = "button"; ch.addEventListener("click", showChar);
  var tr = el("button", "rpg-btn", "Träd"); tr.type = "button"; tr.addEventListener("click", function () { showTree(false); });
  top.appendChild(ch); top.appendChild(tr);
  top.appendChild(bagIconButton());
  root.appendChild(top);
  var hp = el("div", "rpg-hp", "<div id='rpgHpTxt'></div><div class='rpg-hpbar'><i id='rpgHpFill'></i></div><div id='rpgLootTxt' style='margin-top:4px;font-weight:600'></div>");
  root.appendChild(hp);
  var joy = el("div", "", "<div id='rpgKnob'></div>"); joy.id = "rpgJoy";
  root.appendChild(joy);
  var skh = el("div", "rpg-skhud", "<div id='rpgSkillHud'></div><div class='rpg-enbar'><i id='rpgEnergyFill'></i></div>");
  root.appendChild(skh);
  var fire = el("button", "rpg-fire", ""); fire.type = "button"; fire.id = "rpgFire";
  fire.setAttribute("aria-label", "Skjut");
  function fireName() { var a = SK().active; return (ACTIVE[a] && ACTIVE[a].name) || "Skjut"; }
  fire.innerHTML = "<i class='rpg-fire-ring'></i><b>" + fireName() + "</b><small>Skjut</small>";
  function pressFire(e) {
    if (!F || F.dead) return;
    F.fireHeld = true;
    F.fireTap = true;
    fire.classList.add("on");
    e.preventDefault();
  }
  function releaseFire() {
    if (!F) return;
    if (F.fireHeld) F.fireRelease = true;
    F.fireHeld = false;
    fire.classList.remove("on");
  }
  fire.addEventListener("pointerdown", function (e) {
    pressFire(e);
    try { fire.setPointerCapture(e.pointerId); } catch (err) {}
  });
  fire.addEventListener("pointerup", releaseFire);
  fire.addEventListener("pointercancel", releaseFire);
  root.appendChild(fire);
  var toast = el("div", "rpg-toast", "Håll vänster sida och dra upp eller ner. Fågeln flyger framåt själv och skjuter fjädrar.");
  toast.id = "rpgToast";
  toast.textContent = "Styr upp och ner med vänster joystick. Skjut med knappen nere till höger.";
  root.appendChild(toast);

  var T = window.THREE_R3D;
  var W = root.clientWidth || 390, H = root.clientHeight || 844;
  var renderer = null, scene = null, cam = null;
  if (T) {
    renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    scene = new T.Scene();
    scene.background = new T.Color("#2d4f7c");
    scene.fog = new T.Fog("#3c5f86", 700, 1600);
    cam = new T.PerspectiveCamera(50, W / H, 1, 3000);
    cam.position.set(0, 6, 440);
    cam.lookAt(0, -4, 0);
    scene.add(new T.HemisphereLight("#dfe8ff", "#2c4030", 1.0));
    var sun = new T.DirectionalLight("#fff4d6", 1.2); sun.position.set(-40, 80, 120); scene.add(sun);
    // ground
    var ground = new T.Mesh(new T.PlaneGeometry(2400, 600), new T.MeshLambertMaterial({ color: "#3c6a3a" }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -118, -80); scene.add(ground);
    // distant hills
    for (var hi = 0; hi < 8; hi++) {
      var hill = new T.Mesh(new T.SphereGeometry(90 + (hi % 3) * 30, 12, 8), new T.MeshLambertMaterial({ color: hi % 2 ? "#2c4a34" : "#35573a" }));
      hill.position.set(-500 + hi * 150, -150, -420); hill.scale.y = 0.55; scene.add(hill);
    }
  }
  var stats = totalStats();
  F = { cv: cv, renderer: renderer, scene: scene, cam: cam, T: T, W: W, H: H, t: 0, birdY: 0, vy: 0, joy: 0, joyOn: false,
    mobs: [], shots: [], drops: [], fx: [], hp: stats.maxhp, shield: stats.shield, stats: stats, scroll: 0, spawnT: 0.6, fireT: 0.2,
    invuln: 0, dead: false, energy: 100, bubble: 0, dash: 0, chargeT: 0, holdRight: false, uidSeq: 1, combo: 0, killsRun: 0, bird: null, decor: [], running: true, last: performance.now(), toastT: 3.2 };
  if (scene) {
    F.bird = makeBirdMesh(S.cls);
    if (F.bird) { F.bird.root.scale.setScalar(1.7); scene.add(F.bird.root); applyCosmetics(); }
    // side-view: bird faces +x. studio bird faces +x already.
  }
  if (scene && T) {
    F.bubbleMesh = new T.Mesh(new T.IcosahedronGeometry(24, 1), new T.MeshBasicMaterial({ color: "#9be3ff", wireframe: true, transparent: true, opacity: 0.8 }));
    F.bubbleMesh.visible = false; scene.add(F.bubbleMesh);
  }
  placeJoyRest();
  bindJoy();
  F.haz = []; F.poison = 0; F.frost = 0; F.boss = null; F.bossSpawned = false; F.shieldT = 0;
  F.eshots = []; F.booms = []; F.bubCd = 0; F.dashCd = 0;
  hint("steer");
  F.raf = requestAnimationFrame(loop);
  window.__rpg = api();
}
function stopFlight() { if (F) { F.running = false; if (F.raf) cancelAnimationFrame(F.raf); if (F.renderer) { try { F.renderer.dispose(); } catch (e) {} } F = null; } }

function placeJoyRest() {
  var joy = document.getElementById("rpgJoy"); if (!joy || !F) return;
  joy.style.left = "22px";
  joy.style.top = (F.H - 168) + "px";
  var k = document.getElementById("rpgKnob"); if (k) { k.style.top = "32px"; }
}
function bindJoy() {
  var id = null, oy = 0;
  function local(e) { var r = root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  root.addEventListener("pointerdown", function (e) {
    if (!F || F.dead) return;
    if (e.target.closest && e.target.closest("button")) return;
    var p = local(e);
    if (p.x > F.W * 0.48) return;
    if (p.y < F.H * 0.42) return;
    id = e.pointerId; oy = p.y; F.joyOn = true;
    var joy = document.getElementById("rpgJoy");
    joy.classList.add("on");
    joy.style.left = Math.max(8, Math.min(F.W * 0.42 - 120, p.x - 60)) + "px";
    joy.style.top = Math.max(F.H * 0.4, Math.min(F.H - 140, p.y - 60)) + "px";
    try { root.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  root.addEventListener("pointermove", function (e) {
    if (!F || id !== e.pointerId || !F.joyOn) return;
    var p = local(e);
    var dy = p.y - oy; // screen down positive
    var v = dy / 52;
    if (Math.abs(v) < 0.12) v = 0; else v = (v - Math.sign(v) * 0.12) / 0.88;
    F.joy = Math.max(-1, Math.min(1, v));
    var k = document.getElementById("rpgKnob");
    if (k) k.style.top = (32 + F.joy * 30) + "px";
  });
  function up(e) {
    if (F) F.holdRight = false;
    if (!F || id !== e.pointerId) return;
    id = null; F.joyOn = false; F.joy = 0;
    var joy = document.getElementById("rpgJoy"); if (joy) joy.classList.remove("on");
    var k = document.getElementById("rpgKnob"); if (k) k.style.top = "32px";
    placeJoyRest();
  }
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
}

var ROLES = [
  { id: "jagare", name: "Jägare", hp: 18, r: 11, col: "#c4543a", spd: 70 },
  { id: "vakt", name: "Vakt", hp: 34, r: 15, col: "#6d6a78", spd: 42 },
  { id: "skytt", name: "Skytt", hp: 22, r: 12, col: "#7a4ea3", spd: 50 },
  { id: "svarm", name: "Svärm", hp: 10, r: 8, col: "#d0a03a", spd: 80 },
  { id: "tung", name: "Tung fiende", hp: 60, r: 18, col: "#4d5d78", spd: 32 },
  { id: "stod", name: "Stödjare", hp: 26, r: 12, col: "#3e9a78", spd: 46 }
];
var MODS = [
  { id: "storm", name: "Stormladdad", col: "#7fd4ff", elem: "elec" },
  { id: "eld", name: "Brinnande", col: "#ff8a3a", elem: "fire" },
  { id: "pansrad", name: "Pansrad", col: "#c9d0dc", elem: null },
  { id: "skoldad", name: "Sköldad", col: "#9ad0ff", elem: null },
  { id: "explosiv", name: "Explosiv", col: "#ff5a4a", elem: "fire" },
  { id: "giftig", name: "Giftig", col: "#9be36a", elem: null },
  { id: "frost", name: "Frostbunden", col: "#c8f0ff", elem: null }
];

var ROLE_ORDER = ["jagare", "svarm", "skytt", "vakt", "tung", "stod"];
var ROLE_AT = { jagare: 0, svarm: 3, skytt: 7, vakt: 12, tung: 18, stod: 24 }; // besegrade fiender totalt innan rollen kan dyka upp
function roleById(id) { for (var i = 0; i < ROLES.length; i++) if (ROLES[i].id === id) return ROLES[i]; return ROLES[0]; }
function unlockedRoles() {
  var k = S.kills || 0;
  var list = ROLE_ORDER.filter(function (id) { return k >= ROLE_AT[id]; });
  if (!list.length) list = ["jagare"];
  return list;
}
function levelHpMul() { return 1 + ((S.level || 1) - 1) * 0.034; }

var SILT = null;

/* Artistens silhuetter (dipwing-varelse-silhuetter/creatures.js), anpassade till spelets THREE_R3D
   som saknar ExtrudeGeometry, Shape och DodecahedronGeometry. Plattorna byggs som egen BufferGeometry. */
function silSlabGeometry(T, pts, depth) {
  var p = pts.map(function (q) { return [q[0], q[1]]; });
  if (p.length > 2 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]) p.pop();
  var area = 0, i, j;
  for (i = 0; i < p.length; i++) { j = (i + 1) % p.length; area += p[i][0] * p[j][1] - p[j][0] * p[i][1]; }
  if (area < 0) p.reverse();
  function cross(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
  function inside(a, b, c, q) {
    return cross(a, b, q) >= -1e-7 && cross(b, c, q) >= -1e-7 && cross(c, a, q) >= -1e-7;
  }
  var idx = p.map(function (_, k) { return k; });
  var tris = [], guard = 0;
  while (idx.length > 3 && guard++ < 800) {
    var cut = false;
    for (i = 0; i < idx.length; i++) {
      var ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      var a = p[ia], b = p[ib], c = p[ic];
      if (cross(a, b, c) <= 1e-8) continue;
      var ok = true;
      for (var k = 0; k < idx.length; k++) {
        var ik = idx[k];
        if (ik === ia || ik === ib || ik === ic) continue;
        if (inside(a, b, c, p[ik])) { ok = false; break; }
      }
      if (!ok) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  var pos = [];
  var z0 = -depth / 2, z1 = depth / 2;
  tris.forEach(function (t) {
    var A = p[t[0]], B = p[t[1]], C = p[t[2]];
    pos.push(A[0], A[1], z1, B[0], B[1], z1, C[0], C[1], z1);
    pos.push(C[0], C[1], z0, B[0], B[1], z0, A[0], A[1], z0);
  });
  for (i = 0; i < p.length; i++) {
    var a2 = p[i], b2 = p[(i + 1) % p.length];
    pos.push(a2[0], a2[1], z0, b2[0], b2[1], z0, b2[0], b2[1], z1);
    pos.push(a2[0], a2[1], z0, b2[0], b2[1], z1, a2[0], a2[1], z1);
  }
  var geo = new SILT.BufferGeometry();
  geo.setAttribute("position", new SILT.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

const lamb = (c, o = {}) => new SILT.MeshLambertMaterial({ color: c, flatShading: true, ...o });

// Platt profil i XY, extruderad längs Z och centrerad. Ger skarp, kontrollerad kontur.
function slab(pts, depth, mat, z) {
  z = z || 0;
  var geo = silSlabGeometry(SILT, pts, depth);
  if (z) geo.translate(0, 0, z);
  return new SILT.Mesh(geo, mat);
}
// Lågpoly-kropp: icosaeder/dodecaeder, skalad.
function blob(r, mat, detail = 1) {
  return new SILT.Mesh(detail === 0 ? new SILT.IcosahedronGeometry(r, 0) : new SILT.IcosahedronGeometry(r, 1), mat);
}
function cone(rB, h, mat, seg = 5) { return new SILT.Mesh(new SILT.ConeGeometry(rB, h, seg), mat); }
function box(w, h, d, mat) { return new SILT.Mesh(new SILT.BoxGeometry(w, h, d), mat); }

// Öga med pupill förskjuten åt vänster (blicken mot spelaren) + argt ögonbryn.
function eye(g, x, y, z, s, o = {}) {
  const white = new SILT.Mesh(new SILT.SphereGeometry(s, 8, 6), new SILT.MeshBasicMaterial({ color: o.white || "#fff3c4" }));
  white.scale.set(1.15, 0.8, 0.6); white.position.set(x, y, z); g.add(white);
  const pupil = new SILT.Mesh(new SILT.SphereGeometry(s * 0.5, 6, 5), new SILT.MeshBasicMaterial({ color: "#140c18" }));
  pupil.scale.set(0.8, 1.1, 0.6); pupil.position.set(x - s * 0.42, y - s * 0.05, z + s * 0.35); g.add(pupil);
  if (o.brow !== false) {
    const b = slab([[x - s * 1.6, y + s * 0.55], [x + s * 1.3, y + s * 1.55], [x + s * 1.3, y + s * 0.95], [x - s * 1.5, y + s * 0.05]], s * 0.5, lamb(o.browCol || "#1c1422"), z + s * 0.1);
    g.add(b);
  }
  return white;
}

// ---------------------------------------------------------------- Jägare · korp
function buildJagare(r = 11) {
  const g = new SILT.Group();
  const body = lamb("#3a3348"), bodyLit = lamb("#4c4360"), wingC = lamb("#2a2436"), wingFar = lamb("#1e1a28");
  const beakC = lamb("#4a4652"), beakTip = lamb("#d8d2c4");

  // Bortre vinge: svept bakåt-upp, syns bakom den närmre.
  g.add(slab([
    [-0.2 * r, 0.35 * r], [0.55 * r, 1.35 * r], [1.55 * r, 2.05 * r], [2.35 * r, 2.25 * r],
    [2.05 * r, 1.75 * r], [2.45 * r, 1.6 * r], [1.95 * r, 1.25 * r], [2.2 * r, 1.0 * r],
    [1.55 * r, 0.8 * r], [1.7 * r, 0.5 * r], [0.8 * r, 0.25 * r],
  ], 0.12 * r, wingFar, -0.55 * r));

  // Stjärtfjädrar: kilformad, spretig solfjäder bakåt.
  g.add(slab([
    [0.9 * r, 0.25 * r], [2.35 * r, 0.75 * r], [2.15 * r, 0.35 * r], [2.6 * r, 0.3 * r],
    [2.25 * r, 0.0], [2.55 * r, -0.3 * r], [2.1 * r, -0.35 * r], [2.25 * r, -0.7 * r], [0.9 * r, -0.3 * r],
  ], 0.18 * r, wingC, -0.05 * r));

  // Kropp: långsträckt, framåtlutad, puckel över skuldran.
  const b = blob(r, body, 0); b.scale.set(1.35, 0.72, 0.62); b.rotation.z = -0.12; g.add(b);
  const chest = blob(r * 0.62, bodyLit, 0); chest.scale.set(1.0, 0.9, 0.8); chest.position.set(-0.75 * r, -0.15 * r, 0.05 * r); g.add(chest);

  // Hals + huvud med tydlig nackpuckel.
  g.add(slab([
    [-0.8 * r, 0.55 * r], [-1.25 * r, 1.05 * r], [-1.75 * r, 1.2 * r], [-2.15 * r, 0.95 * r],
    [-2.2 * r, 0.45 * r], [-1.8 * r, 0.05 * r], [-1.1 * r, -0.15 * r], [-0.7 * r, 0.0],
  ], 0.7 * r, body, 0));

  // Kraftig, lätt nedåtböjd korpnäbb med krok i spetsen.
  g.add(slab([
    [-2.0 * r, 0.9 * r], [-2.8 * r, 0.68 * r], [-3.45 * r, 0.3 * r], [-3.6 * r, 0.02 * r], [-3.42 * r, -0.2 * r],
    [-3.32 * r, 0.02 * r], [-3.05 * r, 0.14 * r], [-2.6 * r, 0.22 * r], [-2.05 * r, 0.25 * r],
  ], 0.34 * r, beakC, 0));
  g.add(slab([
    [-2.05 * r, 0.25 * r], [-2.75 * r, 0.12 * r], [-3.05 * r, 0.02 * r], [-2.6 * r, -0.02 * r], [-2.05 * r, 0.02 * r],
  ], 0.26 * r, beakTip, 0));
  // Struprugg / skäggfjädrar under näbben.
  g.add(slab([[-1.95 * r, 0.05 * r], [-2.35 * r, -0.35 * r], [-2.05 * r, -0.3 * r], [-2.15 * r, -0.6 * r], [-1.6 * r, -0.35 * r], [-1.3 * r, -0.1 * r]], 0.4 * r, body, 0));

  // Närmre vinge: högt lyft, svept bakåt, spretiga handpennor i bakkanten.
  g.add(slab([
    [-0.45 * r, 0.4 * r], [-0.15 * r, 1.25 * r], [0.55 * r, 2.05 * r], [1.35 * r, 2.55 * r], [1.95 * r, 2.7 * r],
    [1.7 * r, 2.2 * r], [2.2 * r, 2.1 * r], [1.75 * r, 1.7 * r], [2.15 * r, 1.45 * r],
    [1.55 * r, 1.2 * r], [1.8 * r, 0.9 * r], [1.1 * r, 0.75 * r], [0.4 * r, 0.3 * r],
  ], 0.14 * r, wingC, 0.5 * r));

  // Indragna klor under buken.
  g.add(slab([[-0.2 * r, -0.6 * r], [0.1 * r, -1.05 * r], [0.55 * r, -1.15 * r], [0.35 * r, -0.95 * r], [0.7 * r, -0.9 * r], [0.3 * r, -0.55 * r]], 0.2 * r, beakC, 0.2 * r));

  eye(g, -1.72 * r, 0.72 * r, 0.36 * r, 0.2 * r, { white: "#ffd36a", browCol: "#0f0c14" });
  return g;
}

// ---------------------------------------------------------------- Svärm · geting
function buildSvarm(r = 8) {
  const g = new SILT.Group();
  const yel = lamb("#e2a51f"), blk = lamb("#1e1822"), wingM = lamb("#d6ecff", { transparent: true, opacity: 0.78, side: SILT.DoubleSide });
  const wingEdge = lamb("#8fb6d8");

  // Bakkropp: avlång, avsmalnande till gadden.
  const abd = blob(r, yel, 0); abd.scale.set(1.55, 0.78, 0.72); abd.position.set(0.75 * r, -0.05 * r, 0); g.add(abd);
  // Svarta band, något bredare än kroppen så de syns i konturen som hack.
  [[0.35, 0.8], [1.05, 0.72], [1.65, 0.52]].forEach(([x, rr]) => {
    const band = new SILT.Mesh(new SILT.CylinderGeometry(r * rr, r * rr, r * 0.26, 7), blk);
    band.rotation.z = Math.PI / 2; band.position.set(x * r, -0.05 * r, 0); g.add(band);
  });
  // Getingmidja: smal.
  const waist = new SILT.Mesh(new SILT.CylinderGeometry(r * 0.15, r * 0.15, r * 0.75, 5), blk);
  waist.rotation.z = Math.PI / 2; waist.position.set(-0.55 * r, 0.02 * r, 0); g.add(waist);
  // Mellankropp.
  const th = blob(r * 0.62, blk, 1); th.scale.set(1.05, 1.0, 0.9); th.position.set(-1.05 * r, 0.1 * r, 0); g.add(th);
  // Huvud med stora fasettögon.
  const hd = blob(r * 0.5, blk, 1); hd.scale.set(0.9, 1.0, 1.0); hd.position.set(-1.75 * r, 0.05 * r, 0); g.add(hd);
  // Käkar/mandibler framåt.
  g.add(slab([[-2.05 * r, 0.05 * r], [-2.55 * r, -0.25 * r], [-2.3 * r, -0.3 * r], [-2.45 * r, -0.55 * r], [-2.0 * r, -0.3 * r]], 0.3 * r, yel, 0.1 * r));
  // Antenner: vinklade framåt-uppåt.
  [[0.0, 0.0], [0.0, -0.25]].forEach(([_, dz], i) => {
    const a1 = box(r * 0.08, r * 0.75, r * 0.08, blk); a1.position.set(-2.05 * r, 0.7 * r, (0.18 - i * 0.36) * r); a1.rotation.z = 0.55; g.add(a1);
    const a2 = box(r * 0.08, r * 0.55, r * 0.08, blk); a2.position.set(-2.45 * r, 1.12 * r, (0.18 - i * 0.36) * r); a2.rotation.z = 1.25; g.add(a2);
  });
  // Gadd: lång, rak, bakåt.
  const sting = cone(r * 0.16, r * 1.05, blk, 4); sting.rotation.z = -Math.PI / 2; sting.position.set(2.75 * r, -0.12 * r, 0); g.add(sting);

  // Två vingpar, smala och bakåtsvepta, uppåt.
  const wing = (pts, z, m) => g.add(slab(pts, 0.05 * r, m, z));
  wing([[-1.2 * r, 0.55 * r], [-0.7 * r, 1.8 * r], [0.6 * r, 2.75 * r], [1.9 * r, 2.9 * r], [1.4 * r, 2.3 * r], [0.2 * r, 1.4 * r], [-0.7 * r, 0.5 * r]], -0.35 * r, wingM);
  wing([[-1.0 * r, 0.5 * r], [-0.2 * r, 1.45 * r], [1.3 * r, 2.05 * r], [2.5 * r, 2.0 * r], [1.8 * r, 1.55 * r], [0.4 * r, 1.05 * r], [-0.6 * r, 0.4 * r]], 0.4 * r, wingM);
  // Ben: tre par, vikta nedåt-bakåt, kantiga.
  [-1.35, -1.05, -0.8].forEach((x, i) => {
    [-1, 1].forEach(sd => {
      const l1 = box(r * 0.09, r * 0.7, r * 0.09, blk); l1.position.set(x * r + 0.1 * r, -0.6 * r, sd * 0.35 * r); l1.rotation.z = -0.5 - i * 0.15; g.add(l1);
      const l2 = box(r * 0.08, r * 0.6, r * 0.08, blk); l2.position.set(x * r + 0.45 * r, -1.05 * r, sd * 0.38 * r); l2.rotation.z = -1.2; g.add(l2);
    });
  });
  // Fasettöga: stort, rött, argt.
  const ce = new SILT.Mesh(new SILT.SphereGeometry(r * 0.3, 7, 5), new SILT.MeshBasicMaterial({ color: "#d8342a" }));
  ce.scale.set(0.8, 1.15, 0.6); ce.position.set(-1.85 * r, 0.12 * r, 0.36 * r); g.add(ce);
  const gl = new SILT.Mesh(new SILT.SphereGeometry(r * 0.08, 5, 4), new SILT.MeshBasicMaterial({ color: "#ffd0c0" }));
  gl.position.set(-1.95 * r, 0.22 * r, 0.52 * r); g.add(gl);
  return g;
}

// ---------------------------------------------------------------- Skytt · luftskepp
function buildSkytt(r = 12) {
  const g = new SILT.Group();
  const env = lamb("#b9a27a"), envDark = lamb("#8c7652"), band = lamb("#5a4636");
  const gond = lamb("#6b4a86"), gondDark = lamb("#3a2a4a"), iron = lamb("#2a2430"), fin = lamb("#b5432f"), brass = lamb("#d9b36a");

  // Ballongkropp: lång, spetsig nos åt vänster, rundad akter.
  g.add(slab([
    [-2.75 * r, 0.55 * r], [-2.2 * r, 1.05 * r], [-1.2 * r, 1.35 * r], [0.4 * r, 1.4 * r], [1.6 * r, 1.2 * r],
    [2.25 * r, 0.8 * r], [2.35 * r, 0.5 * r], [2.2 * r, 0.2 * r], [1.4 * r, -0.05 * r], [0.0, -0.15 * r],
    [-1.4 * r, -0.05 * r], [-2.25 * r, 0.2 * r],
  ], 1.25 * r, env, 0));
  // Ribbor/band tvärs över ballongen.
  [-1.3, 0.1, 1.35].forEach((x, i) => {
    const h = [1.25, 1.55, 1.25][i];
    const bd = box(r * 0.16, r * h, r * 1.32, band); bd.position.set(x * r, 0.62 * r, 0); g.add(bd);
  });
  // Noskon i metall.
  const nose = cone(r * 0.28, r * 0.55, iron, 6); nose.rotation.z = Math.PI / 2; nose.position.set(-2.85 * r, 0.55 * r, 0); g.add(nose);

  // Stjärtfenor: stor övre fena, undre fena, sidofena.
  g.add(slab([[1.45 * r, 1.1 * r], [2.05 * r, 2.15 * r], [2.55 * r, 2.05 * r], [2.45 * r, 0.75 * r]], 0.14 * r, fin, 0));
  g.add(slab([[1.55 * r, 0.0], [2.1 * r, -0.75 * r], [2.5 * r, -0.65 * r], [2.4 * r, 0.2 * r]], 0.14 * r, fin, 0));
  const sideFin = slab([[1.5 * r, 0.75 * r], [2.55 * r, 1.05 * r], [2.6 * r, 0.35 * r], [1.6 * r, 0.3 * r]], 0.1 * r, envDark, 0);
  sideFin.rotation.x = Math.PI / 2; sideFin.position.z = 0; // ligger horisontellt
  // (sidofenan vrids: bygg om som horisontell platta)
  g.remove(sideFin);
  const sf = slab([[1.5 * r, -0.9 * r], [2.6 * r, -1.25 * r], [2.65 * r, 1.25 * r], [1.5 * r, 0.9 * r]], 0.1 * r, envDark, 0);
  sf.rotation.x = Math.PI / 2; sf.position.y = 0.5 * r; g.add(sf);

  // Propeller bak.
  const hub = new SILT.Mesh(new SILT.CylinderGeometry(r * 0.12, r * 0.12, r * 0.3, 6), brass); hub.rotation.z = Math.PI / 2; hub.position.set(2.55 * r, 0.5 * r, 0); g.add(hub);
  const prop = box(r * 0.08, r * 1.5, r * 0.16, iron); prop.position.set(2.72 * r, 0.5 * r, 0); prop.rotation.x = 0.4; g.add(prop);

  // Gondol: kantig, hängande under ballongen, framskjuten.
  g.add(slab([
    [-1.75 * r, -0.45 * r], [-1.55 * r, -1.35 * r], [0.75 * r, -1.35 * r], [1.05 * r, -0.45 * r],
  ], 0.95 * r, gond, 0));
  // Upphängning.
  [-1.2, 0.6].forEach(x => { const c = box(r * 0.07, r * 0.5, r * 0.07, iron); c.position.set(x * r, -0.3 * r, 0.35 * r); g.add(c); const c2 = c.clone(); c2.position.z = -0.35 * r; g.add(c2); });
  // Reling.
  const rail = box(r * 2.7, r * 0.1, r * 1.0, brass); rail.position.set(-0.35 * r, -0.45 * r, 0); g.add(rail);

  // Kanon: lång pipa framåt-vänster från gondolen, med mynningsring.
  const barrel = new SILT.Mesh(new SILT.CylinderGeometry(r * 0.17, r * 0.24, r * 1.9, 7), iron);
  barrel.rotation.z = Math.PI / 2; barrel.position.set(-2.45 * r, -0.95 * r, 0); g.add(barrel);
  const muzzle = new SILT.Mesh(new SILT.CylinderGeometry(r * 0.27, r * 0.27, r * 0.22, 7), brass);
  muzzle.rotation.z = Math.PI / 2; muzzle.position.set(-3.35 * r, -0.95 * r, 0); g.add(muzzle);
  const mount = box(r * 0.4, r * 0.45, r * 0.5, gondDark); mount.position.set(-1.6 * r, -0.95 * r, 0); g.add(mount);

  // Hyttfönster: smal, lysande springa – riktning utan gulligt öga.
  const slit = box(r * 0.55, r * 0.16, r * 0.05, new SILT.MeshBasicMaterial({ color: "#ffcf5a" }));
  slit.position.set(-1.05 * r, -0.85 * r, 0.49 * r); slit.rotation.z = -0.15; g.add(slit);
  const slit2 = box(r * 0.3, r * 0.16, r * 0.05, new SILT.MeshBasicMaterial({ color: "#ffcf5a" }));
  slit2.position.set(-0.35 * r, -0.85 * r, 0.49 * r); g.add(slit2);
  return g;
}

// ---------------------------------------------------------------- Vakt · sköldpadda
function buildVakt(r = 15) {
  const g = new SILT.Group();
  const shell = lamb("#4f6f45"), shellLit = lamb("#7d9a5e"), rim = lamb("#b8a36a"), skin = lamb("#6f8f5a"), skinDark = lamb("#4c6840"), beak = lamb("#cbbd8a");

  // Skal: hög, välvd kupol, något framåtlutad – läses som en sköld/vägg.
  g.add(slab([
    [-1.05 * r, -0.55 * r], [-1.2 * r, 0.25 * r], [-0.95 * r, 1.05 * r], [-0.35 * r, 1.6 * r], [0.45 * r, 1.7 * r],
    [1.1 * r, 1.35 * r], [1.45 * r, 0.65 * r], [1.5 * r, -0.1 * r], [1.3 * r, -0.55 * r],
  ], 1.35 * r, shell, 0));
  // Ryggkölar: tre taggiga pucklar längs skalets ovansida, bryter kupolen.
  [[-0.55, 1.35, 0.35], [0.15, 1.68, 0.45], [0.85, 1.45, 0.35]].forEach(([x, y, h]) => {
    g.add(slab([[(x - 0.28) * r, (y - 0.15) * r], [x * r, (y + h) * r], [(x + 0.3) * r, (y - 0.12) * r]], 0.3 * r, shellLit, 0.2 * r));
  });
  // Sköldplåtar (scutes) på sidan, ljusa kanter.
  [[-0.45, 0.75], [0.35, 0.9], [0.95, 0.45], [-0.3, 0.0], [0.55, 0.05]].forEach(([x, y]) => {
    const p = new SILT.Mesh(new SILT.CylinderGeometry(r * 0.3, r * 0.3, r * 0.08, 6), shellLit);
    p.rotation.x = Math.PI / 2; p.position.set(x * r, y * r, 0.7 * r); g.add(p);
  });
  // Främre sköldkant: tjock, lodrät kant som står mot spelaren.
  g.add(slab([
    [-1.45 * r, -0.75 * r], [-1.5 * r, 0.35 * r], [-1.25 * r, 1.1 * r], [-0.95 * r, 1.15 * r], [-1.12 * r, 0.3 * r], [-1.08 * r, -0.75 * r],
  ], 1.55 * r, rim, 0));
  // Bukplåt, platt undersida.
  g.add(slab([[-1.4 * r, -0.55 * r], [1.45 * r, -0.55 * r], [1.3 * r, -0.85 * r], [-1.25 * r, -0.85 * r]], 1.3 * r, rim, 0));

  // Huvud: framskjutet, lågt, med krokig näbb och arg panna.
  const hd = blob(r * 0.5, skin, 0); hd.scale.set(1.05, 0.95, 0.9); hd.position.set(-1.8 * r, -0.12 * r, 0); g.add(hd);
  g.add(slab([[-2.15 * r, 0.08 * r], [-2.55 * r, -0.02 * r], [-2.62 * r, -0.22 * r], [-2.48 * r, -0.36 * r], [-2.4 * r, -0.2 * r], [-2.2 * r, -0.3 * r], [-2.05 * r, -0.22 * r]], 0.42 * r, beak, 0));
  // Hals, tjock.
  const neck = box(r * 0.6, r * 0.55, r * 0.6, skinDark); neck.position.set(-1.45 * r, -0.25 * r, 0); g.add(neck);

  // Främre simfena: stor, paddellik, svept nedåt-framåt.
  g.add(slab([
    [-1.0 * r, -0.75 * r], [-1.55 * r, -1.35 * r], [-1.75 * r, -1.95 * r], [-1.35 * r, -1.85 * r], [-1.1 * r, -2.05 * r],
    [-0.85 * r, -1.7 * r], [-0.35 * r, -1.25 * r], [-0.3 * r, -0.8 * r],
  ], 0.22 * r, skin, 0.55 * r));
  // Bakre simfena, mindre, bakåt.
  g.add(slab([[0.95 * r, -0.75 * r], [1.55 * r, -1.2 * r], [1.95 * r, -1.45 * r], [1.7 * r, -1.1 * r], [1.35 * r, -0.8 * r]], 0.2 * r, skinDark, 0.45 * r));
  // Liten svans.
  g.add(slab([[1.4 * r, -0.6 * r], [1.9 * r, -0.75 * r], [1.45 * r, -0.85 * r]], 0.15 * r, skinDark, 0));

  eye(g, -2.02 * r, 0.04 * r, 0.36 * r, 0.15 * r, { white: "#ffd36a", browCol: "#1e2a18" });
  return g;
}

// ---------------------------------------------------------------- Tung · taggig blåsfisk
function buildTung(r = 18) {
  const g = new SILT.Group();
  const body = lamb("#5d6f8c"), belly = lamb("#a9b4c4"), spike = lamb("#e3e7ee"), spikeBase = lamb("#3b475c"), fin = lamb("#3f4d66"), lip = lamb("#2a2430");

  // Uppblåst, tung kropp, något längre än hög, plattare under.
  const b = blob(r * 1.15, body, 1); b.scale.set(1.12, 1.0, 0.95); g.add(b);
  const bel = blob(r * 0.95, belly, 1); bel.scale.set(1.1, 0.55, 0.9); bel.position.set(-0.05 * r, -0.55 * r, 0.05 * r); g.add(bel);

  // Långa taggar runt konturen, ojämna längder, lätt bakåtböjda.
  const N = 13;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2 + 0.12;
    // hoppa över munområdet framtill (runt 180 grader) och stjärtfenan (runt 0)
    const deg = ((a * 180 / Math.PI) % 360 + 360) % 360;
    if (deg > 160 && deg < 205) continue;
    if (deg > 340 || deg < 20) continue;
    const len = r * (0.75 + 0.25 * ((k * 7) % 3) / 2);
    const sp = cone(r * 0.2, len, spike, 4);
    const rr = r * 1.12;
    const cx = Math.cos(a) * rr * 1.1, cy = Math.sin(a) * rr;
    sp.position.set(cx + Math.cos(a) * len * 0.35, cy + Math.sin(a) * len * 0.35, (k % 2 ? 0.25 : -0.2) * r);
    sp.rotation.z = a - Math.PI / 2 + 0.18; // lätt bakåtlutade
    g.add(sp);
    const base = cone(r * 0.26, r * 0.22, spikeBase, 5);
    base.position.set(cx, cy, (k % 2 ? 0.25 : -0.2) * r); base.rotation.z = a - Math.PI / 2;
    g.add(base);
  }
  // Några taggar på den synliga sidan, kortare, för volym.
  [[-0.3, 0.45], [0.35, 0.3], [0.1, -0.35], [-0.45, -0.2], [0.55, -0.3]].forEach(([x, y], i) => {
    const sp = cone(r * 0.13, r * 0.45, spike, 4);
    sp.rotation.x = Math.PI / 2 - 0.3; sp.position.set(x * r, y * r, r * 1.05); g.add(sp);
  });

  // Mun: framskjuten näbb med underbett och tänder, åt vänster.
  // kort, hård näbb som sticker ut ur den runda kroppen, med underbett
  g.add(slab([
    [-1.0 * r, 0.3 * r], [-1.42 * r, 0.22 * r], [-1.5 * r, 0.02 * r], [-1.32 * r, -0.02 * r], [-1.4 * r, -0.1 * r], [-1.05 * r, -0.06 * r],
  ], 0.62 * r, belly, 0.12 * r));
  g.add(slab([
    [-1.0 * r, -0.1 * r], [-1.52 * r, -0.2 * r], [-1.56 * r, -0.4 * r], [-1.25 * r, -0.5 * r], [-0.95 * r, -0.42 * r],
  ], 0.66 * r, belly, 0.12 * r));
  const mouth = box(r * 0.36, r * 0.09, r * 0.7, lip); mouth.position.set(-1.28 * r, -0.08 * r, 0.12 * r); g.add(mouth);

  // Stjärtfena: kluven, bakåt.
  g.add(slab([
    [1.15 * r, 0.25 * r], [1.95 * r, 0.85 * r], [1.8 * r, 0.35 * r], [2.05 * r, 0.0], [1.8 * r, -0.35 * r], [1.95 * r, -0.85 * r], [1.15 * r, -0.25 * r],
  ], 0.14 * r, fin, 0));
  // Bröstfena på sidan.
  g.add(slab([[-0.1 * r, -0.05 * r], [0.55 * r, -0.35 * r], [0.35 * r, -0.6 * r], [-0.15 * r, -0.35 * r]], 0.08 * r, fin, 0.95 * r));

  // Öga: stort, stirrande, med tung benkam ovanför.
  eye(g, -0.7 * r, 0.42 * r, 0.92 * r, 0.27 * r, { white: "#fff6d8", brow: false });
  g.add(slab([[-1.15 * r, 0.62 * r], [-0.25 * r, 0.95 * r], [-0.2 * r, 0.75 * r], [-1.1 * r, 0.45 * r]], 0.35 * r, spikeBase, 0.85 * r));
  return g;
}

// ---------------------------------------------------------------- Stödjare · manet
function buildStod(r = 12) {
  const g = new SILT.Group();
  const bell = lamb("#9a6cc4", { transparent: true, opacity: 0.95 }), bellDark = lamb("#6f4696"), rim = lamb("#c9a3ea");
  const arm = lamb("#d8b8f2"), ten = lamb("#b98adf");

  // Klocka: hög kupol med spetsig hjässa, lätt framåtlutad.
  g.add(slab([
    [-1.35 * r, 0.05 * r], [-1.3 * r, 0.75 * r], [-0.9 * r, 1.35 * r], [-0.3 * r, 1.7 * r], [0.05 * r, 1.95 * r],
    [0.4 * r, 1.65 * r], [1.0 * r, 1.3 * r], [1.35 * r, 0.7 * r], [1.4 * r, 0.05 * r],
  ], 1.9 * r, bell, 0));
  // Uddig kjol: vågig/tandad nederkant.
  const skirt = [];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const x = -1.45 * r + (2.9 * r) * (i / n);
    skirt.push([x, 0.1 * r]);
    if (i < n) skirt.push([x + (2.9 * r) / n / 2, -0.35 * r - (i % 2) * 0.12 * r]);
  }
  skirt.push([1.45 * r, 0.3 * r]); skirt.push([-1.45 * r, 0.3 * r]);
  g.add(slab(skirt.reverse(), 2.0 * r, bellDark, 0));
  // Ljus kantlist.
  const band = box(r * 2.8, r * 0.1, r * 2.02, rim); band.position.set(0, 0.28 * r, 0); g.add(band);

  // Munarmar: tjockare, krusiga, i mitten.
  [[-0.25, 1.0], [0.2, 1.2]].forEach(([x, L], i) => {
    g.add(slab([
      [(x - 0.18) * r, 0.0], [(x - 0.3) * r, -0.5 * r], [(x - 0.12) * r, -0.9 * r], [(x - 0.32) * r, -L * 1.35 * r],
      [(x + 0.05) * r, -L * 1.55 * r], [(x + 0.02) * r, -L * 1.1 * r], [(x + 0.22) * r, -0.8 * r], [(x + 0.08) * r, -0.45 * r], [(x + 0.18) * r, 0.0],
    ], 0.25 * r, arm, (i ? -0.25 : 0.25) * r));
  });

  // Tentakler: långa, slingrande, driver bakåt (åt höger) – visar rörelseriktning.
  const tent = (x0, len, sway, z, w) => {
    const pts = [], back = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = -0.2 * r - len * t;
      const x = x0 + sway * t * t + Math.sin(t * Math.PI * 2.2 + x0) * r * 0.12 * t;
      pts.push([x - w * (1 - t * 0.7), y]);
      back.push([x + w * (1 - t * 0.7), y]);
    }
    g.add(slab(pts.concat(back.reverse()), 0.12 * r, ten, z));
  };
  tent(-1.15 * r, 1.9 * r, 0.9 * r, 0.55 * r, 0.09 * r);
  tent(-0.7 * r, 2.4 * r, 1.1 * r, -0.5 * r, 0.1 * r);
  tent(0.65 * r, 2.3 * r, 1.0 * r, 0.5 * r, 0.1 * r);
  tent(1.15 * r, 1.8 * r, 0.8 * r, -0.45 * r, 0.09 * r);
  tent(1.35 * r, 1.3 * r, 0.7 * r, 0.05 * r, 0.08 * r);

  // Ögon: smala, lysande, sneda – arg blick åt vänster.
  [-1, 1].forEach(() => {});
  const e = new SILT.Mesh(new SILT.SphereGeometry(r * 0.2, 7, 5), new SILT.MeshBasicMaterial({ color: "#b8ffd8" }));
  e.scale.set(1.3, 0.55, 0.5); e.rotation.z = -0.35; e.position.set(-0.55 * r, 0.85 * r, 0.92 * r); g.add(e);
  const e2 = e.clone(); e2.position.set(0.15 * r, 0.9 * r, 0.92 * r); e2.rotation.z = 0.3; g.add(e2);
  return g;
}


function buildMobMesh(m) {
  var T = F.T; if (!F.scene || !T) return;
  SILT = T;
  var role = m.role, r = role.r;
  var builders = { jagare: buildJagare, svarm: buildSvarm, skytt: buildSkytt, vakt: buildVakt, tung: buildTung, stod: buildStod };
  var g = builders[role.id] ? builders[role.id](r) : (function () {
    var gg = new T.Group();
    gg.add(new T.Mesh(new T.SphereGeometry(r, 14, 10), new T.MeshLambertMaterial({ color: role.col })));
    return gg;
  })();
  if (role.id === "skytt") {
    g.traverse(function (o) {
      if (o.isMesh && o.geometry && o.geometry.type === "CylinderGeometry" && o.position.x < -r * 2 && o.position.y < 0) m.barrel = o;
    });
  }
  if (role.id === "stod") {
    // Stödradien syns som en tunn ring av prickar, inte en trådbur över kroppen.
    var ring = new T.Group();
    for (var d = 0; d < 18; d++) {
      var ang = d * Math.PI * 2 / 18;
      var dot = new T.Mesh(new T.SphereGeometry(1.6, 6, 4), new T.MeshBasicMaterial({ color: "#7dffc4", transparent: true, opacity: 0.55 }));
      dot.position.set(Math.cos(ang) * 56, Math.sin(ang) * 56, 0);
      ring.add(dot);
    }
    g.add(ring); m.supportRing = ring;
  }
  m.mods.forEach(function (md, i) {
    // Modifiern syns som små tecken på kroppen, utan trådskal.
    if (md.id === "eld" || md.id === "explosiv") {
      for (var f = 0; f < 3; f++) {
        var fl = new T.Mesh(new T.ConeGeometry(2.2, 8, 5), new T.MeshBasicMaterial({ color: md.id === "explosiv" ? "#ff3a3a" : (f === 1 ? "#ffd36a" : "#ff6a2a") }));
        fl.position.set(-4 + f * 4, r * 1.15 + 4, r * 0.7); g.add(fl);
      }
    }
    if (md.id === "storm") {
      var bolt = new T.Mesh(new T.ConeGeometry(2.2, 9, 4), new T.MeshBasicMaterial({ color: "#bff0ff" }));
      bolt.position.set(r * 0.15, r * 1.05 + 2, r * 0.55); bolt.rotation.z = 0.5; g.add(bolt);
    }
    if (md.id === "frost") {
      for (var c = 0; c < 3; c++) { var ic = new T.Mesh(new T.ConeGeometry(1.6, 6, 4), new T.MeshBasicMaterial({ color: "#d8f8ff" })); ic.position.set(-5 + c * 5, -r * 0.85, r * 0.6); ic.rotation.z = Math.PI; g.add(ic); }
    }
    if (md.id === "giftig") {
      var gb = new T.Mesh(new T.SphereGeometry(2.6, 7, 5), new T.MeshBasicMaterial({ color: "#9be36a" })); gb.position.set(r * 0.45, -r * 0.35, r * 0.75); g.add(gb);
    }
    if (md.id === "pansrad" || md.id === "skoldad") {
      var pl = new T.Mesh(new T.BoxGeometry(2.2, r * 0.9, r * 0.7), new T.MeshLambertMaterial({ color: md.col })); pl.position.set(-r * 0.9, 0, r * 0.55); g.add(pl);
    }
  });
  if (m.elite) decorateElite(g, m, T, r);
  g.position.set(m.x, m.y, 0);
  F.scene.add(g); m.mesh = g;
  var lab = el("div", "", "");
  lab.style.cssText = "position:absolute;z-index:3;pointer-events:none;font:700 11px system-ui;color:#fff;text-shadow:0 1px 2px #000;transform:translate(-50%,-120%);white-space:nowrap;text-align:center";
  root.appendChild(lab); m.label = lab;
}

/* Eliter: större silhuett, krona eller horn som följer rollens form.
   Extra vingpar bara på fågel (Jägare) och geting (Svärm). Ingen trådbur. */
function decorateElite(g, m, T, r) {
  var md = m.mods[0];
  var many = m.mods.length >= 2;
  var accent = many ? "#ff4fd8" : (md ? md.col : "#ffd36a");
  var am = new T.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.4 });
  var gold = new T.MeshLambertMaterial({ color: many ? "#ff4fd8" : "#e8c36a", emissive: many ? "#ff4fd8" : "#e8c36a", emissiveIntensity: 0.25 });
  g.scale.setScalar(1.35);
  var id = m.role.id;
  var cx = 0, cy = r * 1.15;
  if (id === "jagare") { cx = -r * 1.55; cy = r * 1.28; }
  else if (id === "svarm") { cx = -r * 1.15; cy = r * 0.72; }
  else if (id === "skytt") { cx = -r * 0.2; cy = r * 1.48; }
  else if (id === "vakt") { cx = r * 0.2; cy = r * 1.95; }
  else if (id === "tung") { cx = -r * 0.1; cy = r * 1.7; }
  else if (id === "stod") { cx = r * 0.05; cy = r * 2.05; }
  for (var i = -1; i <= 1; i++) {
    var horn = new T.Mesh(new T.ConeGeometry(r * 0.13, r * (i === 0 ? 0.72 : 0.5), 5), i === 0 ? gold : am);
    horn.position.set(cx + i * r * 0.28, cy, r * 0.15);
    horn.rotation.z = -i * 0.32;
    g.add(horn);
  }
  if (id === "jagare" || id === "svarm") {
    var pts = id === "jagare" ? [
      [-0.15 * r, 0.15 * r], [0.45 * r, 0.95 * r], [1.25 * r, 1.55 * r], [1.85 * r, 1.62 * r],
      [1.55 * r, 1.28 * r], [1.95 * r, 1.12 * r], [1.45 * r, 0.88 * r], [1.7 * r, 0.62 * r], [0.85 * r, 0.42 * r], [0.2 * r, 0.05 * r]
    ] : [
      [-0.85 * r, 0.35 * r], [-0.25 * r, 1.15 * r], [0.85 * r, 1.85 * r], [1.9 * r, 1.9 * r],
      [1.35 * r, 1.4 * r], [0.15 * r, 0.85 * r], [-0.55 * r, 0.28 * r]
    ];
    [-1, 1].forEach(function (sd) {
      var w = slab(pts, 0.07 * r, am, sd * r * 0.95);
      g.add(w);
    });
  } else if (id === "vakt") {
    [-1, 1].forEach(function (sd) {
      var spike = new T.Mesh(new T.ConeGeometry(r * 0.12, r * 0.55, 4), am);
      spike.position.set(r * 0.55, r * 1.55, sd * r * 0.55);
      spike.rotation.x = sd * 0.7;
      g.add(spike);
    });
  } else if (id === "skytt") {
    var penn = slab([[0.2 * r, 1.35 * r], [0.55 * r, 1.95 * r], [1.15 * r, 1.55 * r], [0.45 * r, 1.25 * r]], 0.08 * r, am, 0);
    g.add(penn);
  } else if (id === "tung") {
    [-1, 1].forEach(function (sd) {
      var horn2 = new T.Mesh(new T.ConeGeometry(r * 0.1, r * 0.48, 4), am);
      horn2.position.set(sd * r * 0.7, r * 1.35, r * 0.2);
      horn2.rotation.z = -sd * 0.6;
      g.add(horn2);
    });
  } else if (id === "stod") {
    [-1, 1].forEach(function (sd) {
      var tip = new T.Mesh(new T.ConeGeometry(r * 0.1, r * 0.42, 4), am);
      tip.position.set(sd * r * 0.7, r * 1.55, 0);
      tip.rotation.z = -sd * 0.45;
      g.add(tip);
    });
  }
  if (md && (md.id === "pansrad" || md.id === "skoldad")) {
    var plate = new T.Mesh(new T.BoxGeometry(r * 0.18, r * 0.7, r * 0.45), am);
    plate.position.set(-r * 0.15, r * 0.15, r * 0.7);
    g.add(plate);
  }
}

function pickMods(elite) {
  var mods = [];
  function addOne() {
    var pool = MODS.filter(function (q) { return mods.indexOf(q) < 0; });
    if (pool.length) mods.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  if (elite) {
    addOne();
    if (Math.random() < 0.5) { addOne(); if (Math.random() < 0.5) addOne(); }
  } else if (Math.random() < 0.12) {
    addOne(); // vanliga fiender saknar oftast modifier
  }
  return mods;
}

function spawnMob(roleId, opt) {
  opt = opt || {};
  var elite = opt.elite != null ? opt.elite : Math.random() < 0.18;
  var role = roleId ? roleById(roleId) : ROLES[Math.floor(Math.random() * ROLES.length)];
  if (role.id === "svarm") elite = false;
  var mods = opt.mods || pickMods(elite);
  var hp = role.hp * (elite ? 2.1 : 1) * (F.stats.flags.greedy ? 1.25 : 1) * levelHpMul();
  var y = opt.y != null ? opt.y : -70 + Math.random() * 140;
  var m = { role: role, mods: mods, elite: elite, hp: hp, max: hp, x: opt.x != null ? opt.x : 96, y: y, tell: 1.3, atk: 1.6, burn: 0, mesh: null, label: null, shield: mods.some(function (q) { return q.id === "skoldad"; }) ? 1 : 0, uid: F.uidSeq++, slow: 0, mark: 0, aim: 0, healT: 2 };
  buildMobMesh(m);
  F.mobs.push(m);
  return m;
}

/* Våg: nya roller visas ensamma första gången, med namnet. I början blandas högst 2–3 roller. */
function spawnWave() {
  if (!S.seenRoles || typeof S.seenRoles !== "object") S.seenRoles = {};
  var open = unlockedRoles();
  if (S.activeMap) {
    var mp = MAPS.filter(function (m) { return m.id === S.activeMap; })[0];
    if (mp) {
      var pref = mp.roles.filter(function (id) { return open.indexOf(id) >= 0; });
      if (pref.length && Math.random() < (mapBias() > 0 ? 0.85 : mapBias() < 0 ? 0.55 : 0.7)) open = pref;
    }
  }
  var freshRole = null;
  for (var i = 0; i < open.length; i++) if (!S.seenRoles[open[i]]) { freshRole = open[i]; break; }
  if (freshRole) {
    S.seenRoles[freshRole] = true; save();
    var nm = roleById(freshRole).name;
    toast("Ny fiende: " + nm + (freshRole === "svarm" ? " (kommer i grupp)" : ""));
    F.introRole = freshRole;
    if (freshRole === "svarm") { var n = 3 + (Math.random() < 0.5 ? 1 : 0); for (var s = 0; s < n; s++) spawnMob("svarm", { x: 96 + s * 16, y: -30 + s * 20 }); }
    else spawnMob(freshRole, { elite: false });
    return;
  }
  var pool = open.slice();
  if ((S.kills || 0) < 30) pool = pool.slice(0, 3); // högst 3 roller blandade i början
  var id = pool[Math.floor(Math.random() * pool.length)];
  if (id === "svarm") {
    var cnt = 3 + (Math.random() < 0.5 ? 1 : 0);
    var y0 = -50 + Math.random() * 80;
    for (var q = 0; q < cnt; q++) spawnMob("svarm", { x: 96 + q * 15, y: y0 + (q - (cnt - 1) / 2) * 18 });
  } else spawnMob(id);
  if (Math.random() < 0.25 && (S.kills || 0) >= 6) {
    var id2 = pool[Math.floor(Math.random() * pool.length)];
    if (id2 === "svarm") { for (var z = 0; z < 3; z++) spawnMob("svarm", { x: 110 + z * 14, y: 30 + z * 14 }); }
    else spawnMob(id2);
  }
}

function project(x, y, z) {
  var T = F.T; if (!T || !F.cam) return { x: 0, y: 0 };
  var v = new T.Vector3(x, y, z || 0); v.project(F.cam);
  return { x: (v.x * 0.5 + 0.5) * F.W, y: (-v.y * 0.5 + 0.5) * F.H };
}

function shoot() {
  var st = F.stats;
  var n = 1 + (st.multi > 0 ? 1 : 0);
  for (var i = 0; i < n; i++) {
    var s = { x: -30, y: F.birdY + (n > 1 ? (i === 0 ? -6 : 6) : 0), vx: 260, dmg: st.dmg * (st.multi > 0 ? 0.85 : 1), mesh: null, vy: 0, pierce: st.flags.spear ? 3 : (Math.random() < st.pierce ? 1 : 0) };
    if (st.flags.spear) s.dmg = st.dmg * 1.6;
    if (F.scene && F.T) {
      var col = st.fire > st.elec ? "#ff9a3a" : st.elec > 0 ? "#9fe4ff" : "#fff4d0";
      if (S.owned && S.owned.skillfx) col = "#7dffc8";
      var mesh = new F.T.Mesh(new F.T.ConeGeometry(st.flags.spear ? 2.4 : 1.8, st.flags.spear ? 16 : 10, 6), new F.T.MeshBasicMaterial({ color: col }));
      mesh.rotation.z = -Math.PI / 2;
      mesh.position.set(s.x, s.y, 4);
      F.scene.add(mesh); s.mesh = mesh;
    }
    var tgt = null, bd = 1e9;
    F.mobs.forEach(function (m) { if (m.x > s.x) { var dd = m.x - s.x + Math.abs(m.y - s.y) * 0.5; if (dd < bd) { bd = dd; tgt = m; } } });
    if (tgt) { var dx = Math.max(20, tgt.x - s.x); s.vy = Math.max(-150, Math.min(150, (tgt.y - s.y) / dx * s.vx)); }
    F.shots.push(s);
  }
}

/* ---------- skill-strid ---------- */
var SHOT_CAP = 48;
function isHeavy(m) { return m.elite || m.role.id === "tung" || m.mods.some(function (q) { return q.id === "pansrad"; }); }
function nearestMob(x, y, exclude, maxD) {
  var best = null, bd = maxD || 1e9;
  F.mobs.forEach(function (o) { if (exclude && exclude[o.uid]) return; var dd = Math.hypot(o.x - x, o.y - y); if (dd < bd) { bd = dd; best = o; } });
  return best;
}
function fxBurst(x, y, col, r, life) {
  if (!F.scene || !F.T) return;
  if (S.owned && S.owned.fx) col = "#ffe27a";
  var mesh = new F.T.Mesh(new F.T.IcosahedronGeometry(r || 10, 1), new F.T.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.9 }));
  mesh.position.set(x, y, 5); F.scene.add(mesh);
  F.fx.push({ mesh: mesh, t: life || 0.3, grow: 2.2 });
}
function fxBeam(x1, y1, x2, y2, col, life, w) {
  if (!F.scene || !F.T) return;
  var len = Math.hypot(x2 - x1, y2 - y1);
  var mesh = new F.T.Mesh(new F.T.CylinderGeometry(w || 1.6, w || 1.6, len, 6), new F.T.MeshBasicMaterial({ color: col }));
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, 5);
  mesh.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
  F.scene.add(mesh);
  F.fx.push({ mesh: mesh, t: life || 0.18 });
}
function applyHit(m, dmg, P, opt) {
  opt = opt || {};
  var st = F.stats;
  dmg = dmg * (1 + st.combo * Math.min(5, F.combo));
  var crit = !st.flags.twin && Math.random() < st.crit;
  if (crit) dmg *= st.critmult;
  if (m.mods.some(function (q) { return q.id === "pansrad"; }) && !opt.pierce && !opt.fromBehind) dmg *= 0.6;
  if (m.shield > 0) { m.shield = 0; dmg *= 0.3; }
  dmg += st.fire + st.elec;
  if (st.flags.lastfeather && F.hp <= 1) dmg *= 1.5;
  if (st.flags.rage) dmg *= 1 + (1 - F.hp / st.maxhp) * 0.5;
  if (m.mark > 0) dmg *= 1.35;
  m.hp -= dmg;
  F.dmgDealt = (F.dmgDealt || 0) + dmg;
  m.flash = 0.1;
  fxBurst(m.x, m.y, crit ? "#ffe27a" : "#ffffff", crit ? 9 : 6, 0.16);
  if (st.burn || st.fire > 0 && Math.random() < 0.35) m.burn = 2.2;
  if (st.flags.wave && Math.random() < 0.2) { fxBurst(m.x, m.y, "#ffd36a", 16, 0.3); F.mobs.forEach(function (o) { if (o !== m && Math.hypot(o.x - m.x, o.y - m.y) < 60) o.hp -= 4 + st.fire + st.elec; }); }
  // Unika föremåls egna effekter
  if (st.flags.uqStorm && Math.random() < 0.15) { var hu = {}; hu[m.uid] = true; var nu = nearestMob(m.x, m.y, hu, 110); if (nu) { nu.hp -= 6 + st.elec; fxBeam(m.x, m.y, nu.x, nu.y, "#bff0ff", 0.18, 1.4); nu.shock = 2; } }
  if (st.flags.uqFrost) { m.slow = Math.max(m.slow, 1.2); m.slowF = 0.55; }
  if (st.flags.uqThorn && Math.random() < 0.25) m.thorn = 3;
  if (P) {
    if (P.frost) { var heavy = isHeavy(m); m.slow = heavy ? 0.7 : 1.6; m.slowF = heavy ? 0.8 : 0.45; }
    if (P.knock) { var kb = P.knock * (isHeavy(m) ? 0.35 : 1); m.x += kb; F.knockSeen = (F.knockSeen || 0) + 1; }
    if (P.a === "falk") m.mark = 3.0;
    if (P.storm) {
      m.hp -= 3 + st.elec;
      var ex = {}; ex[m.uid] = true;
      var o2 = nearestMob(m.x, m.y, ex, 80);
      if (o2) { o2.hp -= (3 + st.elec) * (o2.elite ? 0.6 : 1); fxBeam(m.x, m.y, o2.x, o2.y, "#bff0ff", 0.16, 1.2); }
    }
  }
  // Kedja från trädet/ascendancy: hoppar vidare så många gånger som texten säger (Åskkedja 1, Kedjeblixt 2)
  var jumps = (st.chain || 0) + (crit && st.flags.critShock ? 1 : 0);
  if (jumps > 0 && !opt.noChain) {
    var hs0 = {}; hs0[m.uid] = true;
    var from = m, cd = 4 + st.elec;
    for (var cj = 0; cj < jumps; cj++) {
      var nx = nearestMob(from.x, from.y, hs0, 95);
      if (!nx) break;
      hs0[nx.uid] = true;
      fxBeam(from.x, from.y, nx.x, nx.y, "#bff0ff", 0.18, 1.3);
      nx.hp -= cd; cd *= 0.75;
      from = nx;
    }
  }
  if (st.flags.stormheart && Math.random() < 0.25) F.mobs.forEach(function (o) { if (Math.hypot(o.x - m.x, o.y - m.y) < 70) o.hp -= 5 + st.elec; });
  return dmg;
}
function explodeAt(x, y, dmg, P, excludeUid) {
  fxBurst(x, y, "#ffb04a", 12, 0.32);
  F.mobs.forEach(function (o) {
    if (o.uid === excludeUid) return;
    if (Math.hypot(o.x - x, o.y - y) < 46 + o.role.r) { applyHit(o, dmg * 0.7, P, { pierce: true }); if (P.knock) o.x += 10; }
  });
}
function chainFrom(m, dmg, P, jumps, hitSet) {
  var from = m;
  for (var j = 0; j < jumps; j++) {
    var nx = nearestMob(from.x, from.y, hitSet, 95);
    if (!nx) break;
    hitSet[nx.uid] = true;
    dmg *= 0.7;
    fxBeam(from.x, from.y, nx.x, nx.y, P.a === "blixt" ? "#bfe9ff" : "#ffe08a", 0.2, 1.4);
    applyHit(nx, dmg, P, { pierce: true });
    from = nx;
  }
}
function shotColor(P, st) {
  if (P.frost) return "#bff4ff";
  if (P.storm || P.a === "blixt") return "#8fd8ff";
  if (P.explosive) return "#ffb04a";
  if (P.a === "falk") return "#ffe27a";
  return st.fire > st.elec ? "#ff9a3a" : st.elec > 0 ? "#9fe4ff" : "#fff4d0";
}
function spawnProj(P, x, y, ang, dmg, opt) {
  opt = opt || {};
  if (F.shots.length >= SHOT_CAP) return null;
  var st = F.stats;
  var s = { x: x, y: y, vx: Math.cos(ang) * P.speed, vy: Math.sin(ang) * P.speed, dmg: dmg, P: P, mesh: null, pierce: P.pierce,
    hit: {}, age: 0, returning: false, child: !!opt.child, splitDone: false, ret: P.ret && !opt.child, homing: P.homing };
  if (F.scene && F.T) {
    var big = P.sups.indexOf("charged") >= 0 && opt.charge >= 0.99;
    var mesh = new F.T.Mesh(new F.T.ConeGeometry(P.a === "svarm" || opt.child ? 1.3 : big ? 3 : 1.8, P.a === "svarm" || opt.child ? 7 : big ? 16 : 10, 6), new F.T.MeshBasicMaterial({ color: shotColor(P, st) }));
    mesh.position.set(s.x, s.y, 4);
    F.scene.add(mesh); s.mesh = mesh;
  }
  if (!P.homing) {
    // grundattacken siktar lätt mot närmaste fiende framför, som tidigare
    var tgt = null, bd = 1e9;
    F.mobs.forEach(function (m) { if (m.x > s.x) { var dd = m.x - s.x + Math.abs(m.y - s.y) * 0.5; if (dd < bd) { bd = dd; tgt = m; } } });
    if (tgt && Math.abs(ang) < 0.05) { var dx = Math.max(20, tgt.x - s.x); s.vy = Math.max(-150, Math.min(150, (tgt.y - s.y) / dx * s.vx)); }
  }
  F.shots.push(s);
  F.maxShots = Math.max(F.maxShots || 0, F.shots.length);
  return s;
}
function castSkill(chargeFrac) {
  var a = SK().active, sups = activeSupports(a);
  var P = skillProfile(a, sups);
  var st = F.stats;
  var cm = P.charge && a !== "stormkall" ? (0.7 + 0.8 * (chargeFrac || 0)) : (a === "stormkall" ? (1 + 0.8 * (chargeFrac || 0)) : 1);
  var base = st.dmg * P.dmgMul * cm * gemMul();
  F.lastCast = { a: a, P: P }; F.casts = (F.casts || 0) + 1;
  if (P.proj) {
    // Trädnoder som tidigare bara fanns i den gamla shoot(): extra fjäder, genomträngning och Himmelsspjut.
    var n = P.count + (st.multi > 0 ? Math.round(st.multi) : 0) + (st.flags.twin ? 1 : 0);
    var treeMul = (st.multi > 0 ? 0.85 : 1) * (st.flags.spear ? 1.6 : 1);
    for (var i = 0; i < n; i++) {
      var off = n > 1 ? (i - (n - 1) / 2) * (Math.max(P.spread, 14) * Math.PI / 180) / Math.max(1, (n - 1) / 2) : 0;
      var sp = spawnProj(P, -30, F.birdY + (n > 1 ? (i - (n - 1) / 2) * 3 : 0), off, base * treeMul, { charge: chargeFrac });
      if (sp) {
        if (st.flags.spear) { sp.pierce = Math.max(sp.pierce, 99); sp.spear = true; if (sp.mesh) sp.mesh.scale.set(1.3, 1.6, 1.3); }
        else if (Math.random() < (st.pierce || 0)) sp.pierce += 1;
      }
    }
    F.projCasts = (F.projCasts || 0) + 1;
  } else if (a === "vind") {
    fxBurst(-10, F.birdY, "#dff4ff", 16, 0.3);
    var hitAny = null;
    F.mobs.slice().forEach(function (m) {
      if (m.x > -46 && m.x < 70 && Math.abs(m.y - F.birdY) < 48) {
        applyHit(m, base * 0.9, P, { pierce: true });
        m.x += 26 * (isHeavy(m) ? 0.35 : 1);
        hitAny = m;
      }
    });
    if (P.explosive && hitAny) explodeAt(hitAny.x, hitAny.y, base, P, hitAny.uid);
  } else if (a === "blixt") {
    var t = nearestMob(-40, F.birdY, null, 200);
    if (t) {
      fxBeam(-36, F.birdY, t.x, t.y, "#bfe9ff", 0.2, 1.8);
      var hs = {}; hs[t.uid] = true;
      applyHit(t, base * 1.1, P, { pierce: true });
      chainFrom(t, base * 1.1, P, P.chain, hs);
    }
  } else if (a === "stormkall") {
    var t2 = nearestMob(-40, F.birdY, null, 260);
    if (t2) {
      fxBeam(-34, F.birdY, t2.x, t2.y, chargeFrac >= 0.99 ? "#ffffff" : "#9fd0ff", 0.28, 2 + 3 * (chargeFrac || 0));
      applyHit(t2, base * 2.6, P, { pierce: true });
      if (P.explosive) explodeAt(t2.x, t2.y, base * 2, P, t2.uid);
      if (P.chain) { var hs2 = {}; hs2[t2.uid] = true; chainFrom(t2, base * 2.6, P, P.chain, hs2); }
    }
  } else if (a === "bubbla") {
    F.bubble = 2.2;
    fxBurst(-46, F.birdY, "#9be3ff", 22, 0.4);
    if (P.frost || P.knock) F.mobs.forEach(function (m) { if (Math.hypot(m.x + 46, m.y - F.birdY) < 70) { if (P.frost) { m.slow = 1.6; m.slowF = isHeavy(m) ? 0.8 : 0.45; } if (P.knock) m.x += P.knock * (isHeavy(m) ? 0.35 : 1); } });
  } else if (a === "rusch") {
    F.dash = 0.45; F.invuln = Math.max(F.invuln, 0.5);
    F.mobs.forEach(function (m) { if (m.x > -70 && m.x < 110 && Math.abs(m.y - F.birdY) < 60) { applyHit(m, base * 1.4, P, { pierce: true }); } });
    if (P.storm) { var t3 = nearestMob(-20, F.birdY, null, 120); if (t3) fxBeam(-30, F.birdY, t3.x, t3.y, "#bff0ff", 0.2, 1.4); }
  }
}
/* Skyddsbubbla och Vingrusch: egna platser, används automatiskt. Ingen ny knapp. */
function threatIncoming() {
  var y = F.birdY, hit = false;
  (F.haz || []).forEach(function (h) {
    if (h.state === "done") return;
    var yy = h.y;
    if (h.vy && h.state === "active") yy += h.vy * 0.35;
    if (Math.abs(y - yy) < h.h / 2 + 12) hit = true;
  });
  F.mobs.forEach(function (m) {
    if (m.dead || m.boss) return;
    var shooter = m.role.id === "skytt" || m.mods.some(function (q) { return q.id === "storm" || q.id === "eld"; });
    if (shooter && m.x > -40 && m.x < 120 && Math.abs(m.y - y) < 22 && (m.aim > 0 || m.atk < 0.45)) hit = true;
  });
  (F.eshots || []).forEach(function (s) { if (s.x > -70 && s.x < 30 && Math.abs(s.y - y) < 16) hit = true; });
  return hit;
}
function collisionNear() {
  return F.mobs.some(function (m) { return !m.dead && !m.boss && m.x > -30 && m.x < 26 && Math.abs(m.y - F.birdY) < m.role.r + 14; }) ||
    (F.booms || []).some(function (b) { return b.t < 0.35 && Math.abs(b.x + 46) < 60 && Math.abs(b.y - F.birdY) < 40; });
}
function updateUtility(dt) {
  var k = SK();
  F.bubCd = Math.max(0, (F.bubCd || 0) - dt);
  F.dashCd = Math.max(0, (F.dashCd || 0) - dt);
  if (k.guard === "bubbla" && F.bubCd <= 0 && F.bubble <= 0) {
    var low = F.hp <= Math.max(2, F.stats.maxhp * 0.4);
    if ((threatIncoming() || low) && F.energy >= ACTIVE.bubbla.cost) {
      F.energy -= ACTIVE.bubbla.cost;
      F.bubble = 2.2; F.bubCd = ACTIVE.bubbla.cd;
      fxBurst(-46, F.birdY, "#9be3ff", 22, 0.4);
      F.autoBubble = (F.autoBubble || 0) + 1;
      toast("Skyddsbubbla aktiverad");
    }
  }
  if (k.move === "rusch" && F.dashCd <= 0 && collisionNear() && F.energy >= ACTIVE.rusch.cost) {
    F.energy -= ACTIVE.rusch.cost;
    F.dash = 0.45; F.invuln = Math.max(F.invuln, 0.5); F.dashCd = ACTIVE.rusch.cd;
    var P = skillProfile("rusch", []);
    F.mobs.forEach(function (m) { if (m.x > -70 && m.x < 110 && Math.abs(m.y - F.birdY) < 60) applyHit(m, F.stats.dmg * 1.4 * gemMul(), P, { pierce: true }); });
    F.autoDash = (F.autoDash || 0) + 1;
    toast("Vingrusch!");
  }
}
function updateSkills(dt) {
  var a = SK().active, sups = activeSupports(a);
  var P = skillProfile(a, sups);
  var st = F.stats;
  F.energy = Math.min(100, (F.energy == null ? 100 : F.energy) + 24 * dt);
  if (F.bubble > 0) F.bubble -= dt;
  if (F.dash > 0) F.dash -= dt;
  F.fireT -= dt;
  var charging = P.charge > 0;
  if (charging) {
    if (F.fireHeld && F.fireT <= 0) F.chargeT = Math.min(P.charge, (F.chargeT || 0) + dt);
    if (F.fireRelease) {
      F.fireRelease = false;
      if (F.fireT <= 0 && (F.chargeT || 0) > 0 && F.energy >= P.cost) {
        F.energy -= P.cost;
        castSkill(Math.min(1, F.chargeT / P.charge));
        F.fireT = P.cd / Math.max(0.4, st.atkspd);
      }
      F.chargeT = 0;
    }
  } else if (F.fireHeld || F.fireTap) {
    F.fireTap = false;
    if (F.fireT <= 0 && F.energy >= P.cost) {
      F.energy -= P.cost;
      castSkill(0);
      F.fireT = P.cd / Math.max(0.4, st.atkspd);
    }
  }
  var fireBtn = document.getElementById("rpgFire");
  if (fireBtn) {
    var nm = ACTIVE[a] ? ACTIVE[a].name : "Skjut";
    if (fireBtn.getAttribute("data-name") !== nm) { fireBtn.setAttribute("data-name", nm); fireBtn.innerHTML = "<i class='rpg-fire-ring'></i><b>" + nm + "</b><small>Skjut</small>"; }
    var cd = P.cd / Math.max(0.4, st.atkspd);
    var cool = cd > 0 ? Math.max(0, Math.min(1, F.fireT / cd)) : 0;
    var ch = charging && P.charge ? Math.max(0, Math.min(1, (F.chargeT || 0) / P.charge)) : 0;
    fireBtn.style.setProperty("--cool", String(Math.round(cool * 100)));
    fireBtn.style.setProperty("--charge", String(Math.round(ch * 100)));
    fireBtn.classList.toggle("charging", charging && (F.chargeT || 0) > 0);
    fireBtn.classList.toggle("cool", cool > 0.02);
  }
  updateUtility(dt);
  var hud = document.getElementById("rpgSkillHud");
  if (hud) {
    var kk = SK();
    var txt = ACTIVE[a].name + (sups.length ? " + " + sups.map(function (s) { return SUPPORTS[s].name; }).join(" + ") : "") + "<br><span style='font-weight:600;opacity:.85'>Gem " + gemLevel() + " · " + gemQuality() + " %</span>";
    if (kk.guard) txt += "<br><span style='font-weight:600'>Bubbla " + (F.bubCd > 0 ? Math.ceil(F.bubCd) + " s" : "redo") + "</span>";
    if (kk.move) txt += "<br><span style='font-weight:600'>Rusch " + (F.dashCd > 0 ? Math.ceil(F.dashCd) + " s" : "redo") + "</span>";
    if (charging && F.chargeT > 0) txt += " · laddar " + Math.round(Math.min(1, F.chargeT / P.charge) * 100) + " %";
    if (F.bubble > 0) txt += " · bubbla";
    hud.innerHTML = txt;
    var ef = document.getElementById("rpgEnergyFill"); if (ef) ef.style.width = Math.round(F.energy) + "%";
  }
}
function updateShots(dt) {
  for (var i = F.shots.length - 1; i >= 0; i--) {
    var s = F.shots[i];
    var P = s.P || skillProfile("fjader", []);
    s.age += dt;
    if (s.homing && !s.returning) {
      var tg = nearestMob(s.x, s.y, s.hit, 220);
      if (tg) {
        var want = Math.atan2(tg.y - s.y, tg.x - s.x), cur = Math.atan2(s.vy, s.vx);
        var d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
        var mx = 2.6 * dt; d = Math.max(-mx, Math.min(mx, d));
        var sp = Math.hypot(s.vx, s.vy); cur += d; s.vx = Math.cos(cur) * sp; s.vy = Math.sin(cur) * sp;
      }
    }
    if (s.ret && !s.returning && (s.x > 150 || s.age > 0.9)) { s.returning = true; s.vx = -Math.abs(s.vx) * 0.9; s.hit = {}; F.returns = (F.returns || 0) + 1; }
    s.x += s.vx * dt; s.y += (s.vy || 0) * dt;
    if (s.mesh) { s.mesh.position.set(s.x, s.y, 4); s.mesh.rotation.z = Math.atan2(s.vy, s.vx) - Math.PI / 2; }
    var remove = false;
    for (var j = 0; j < F.mobs.length; j++) {
      var m = F.mobs[j];
      if (s.hit[m.uid]) continue;
      if (Math.abs(s.x - m.x) < m.role.r + 6 && Math.abs(s.y - m.y) < m.role.r + 10) {
        s.hit[m.uid] = true;
        var dealt = applyHit(m, s.dmg * (s.child ? 0.5 : 1), P, { pierce: s.pierce > 0 || P.pierce > 0, fromBehind: s.returning });
        F.hitsLanded = (F.hitsLanded || 0) + 1;
        if (P.explosive) explodeAt(m.x, m.y, s.dmg, P, m.uid);
        if (P.chain) { var hs = {}; for (var q in s.hit) hs[q] = true; chainFrom(m, s.dmg, P, P.chain, hs); }
        if (P.split && !s.splitDone && !s.child) {
          s.splitDone = true;
          var ang = Math.atan2(s.vy, s.vx);
          spawnProj(P, m.x + 4, m.y, ang + 0.5, s.dmg, { child: true });
          spawnProj(P, m.x + 4, m.y, ang - 0.5, s.dmg, { child: true });
        }
        if (s.pierce > 0) { s.pierce--; } else { remove = true; }
        break;
      }
    }
    if (!remove && (s.x > 190 || s.x < -120 || Math.abs(s.y) > 150 || s.age > 3.2)) remove = true;
    if (remove) { if (s.mesh && F.scene) F.scene.remove(s.mesh); F.shots.splice(i, 1); }
  }
}
function updateFx(dt) {
  for (var i = F.fx.length - 1; i >= 0; i--) {
    var f = F.fx[i]; f.t -= dt;
    if (f.grow) f.mesh.scale.multiplyScalar(1 + f.grow * dt);
    if (f.t <= 0) { F.scene.remove(f.mesh); F.fx.splice(i, 1); }
  }
  if (F.bubbleMesh) {
    F.bubbleMesh.visible = F.bubble > 0;
    F.bubbleMesh.position.set(-46 + (F.dashX || 0), F.birdY, 0);
    F.bubbleMesh.rotation.y += dt;
  }
}

function fireEnemyShot(m) {
  if (!F.scene || !F.T) { if (Math.abs((m.aimY != null ? m.aimY : m.y) - F.birdY) < 14) hurtBird(1, "skott"); return; }
  var mesh = new F.T.Mesh(new F.T.SphereGeometry(3.2, 8, 6), new F.T.MeshBasicMaterial({ color: "#ffe27a" }));
  var ty = m.aimY != null ? m.aimY : F.birdY;
  var dx = -46 - m.x, dy = ty - m.y, d = Math.max(1, Math.hypot(dx, dy));
  var sp = 150;
  mesh.position.set(m.x, m.y, 5); F.scene.add(mesh);
  F.eshots.push({ mesh: mesh, x: m.x, y: m.y, vx: dx / d * sp, vy: dy / d * sp });
  F.enemyShots = (F.enemyShots || 0) + 1;
}
function updateEnemyShots(dt) {
  if (!F.eshots) return;
  for (var i = F.eshots.length - 1; i >= 0; i--) {
    var s = F.eshots[i];
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.mesh.position.set(s.x, s.y, 5);
    var gone = false;
    if (!F.dead && Math.abs(s.x + 46) < 12 && Math.abs(s.y - F.birdY) < 12) { hurtBird(1, "skott"); gone = true; }
    if (s.x < -160 || s.x > 200 || Math.abs(s.y) > 150) gone = true;
    if (gone) { F.scene.remove(s.mesh); F.eshots.splice(i, 1); }
  }
}
function startBoom(x, y) {
  var mesh = null;
  if (F.scene && F.T) {
    mesh = new F.T.Mesh(new F.T.IcosahedronGeometry(34, 1), new F.T.MeshBasicMaterial({ color: "#ffef6a", wireframe: true, transparent: true, opacity: 0.9 }));
    mesh.position.set(x, y, 6); F.scene.add(mesh);
  }
  F.booms.push({ x: x, y: y, t: 0.85, mesh: mesh });
  toast("Explosiv! Flytta dig ur ringen.");
}
function updateBooms(dt) {
  if (!F.booms) return;
  for (var i = F.booms.length - 1; i >= 0; i--) {
    var b = F.booms[i];
    b.t -= dt;
    if (b.mesh) { b.mesh.position.x -= 40 * dt; b.x -= 40 * dt; var p = 1 + (0.85 - b.t) * 0.4; b.mesh.scale.setScalar(p); b.mesh.material.color.set(Math.floor(F.t * 10) % 2 ? "#ffef6a" : "#ff4a3a"); }
    if (b.t <= 0) {
      fxBurst(b.x, b.y, "#ff5a3a", 26, 0.35);
      if (!F.dead && Math.abs(b.x + 46) < 46 && Math.abs(b.y - F.birdY) < 38) hurtBird(1, "explosiv");
      if (b.mesh && F.scene) F.scene.remove(b.mesh);
      F.booms.splice(i, 1);
    }
  }
}
function levelUpFx() {
  if (!F) return;
  fxBurst(-46, F.birdY, "#ffe08a", 18, 0.6);
  fxBurst(-46, F.birdY, "#fff6d0", 10, 0.45);
}
function hint(kind) {
  if (!S.hints) S.hints = {};
  if (S.hints[kind]) return;
  var order = ["steer", "point", "gear", "scroll", "skill"];
  var idx = order.indexOf(kind);
  for (var i = 0; i < idx; i++) if (!S.hints[order[i]] && !(order[i] === "steer")) return; // en sak i taget
  S.hints[kind] = true; save();
  var txt = {
    steer: "Håll vänster sida och dra upp eller ner. Fågeln flyger framåt själv.",
    point: "Du fick en passiv poäng. Öppna Träd och välj en nod.",
    gear: "Nytt gear! Öppna Karaktär för att se och utrusta det.",
    scroll: "Du hittade en identifieringsscroll. Oidentifierat gear visar sina egenskaper först när du använder en scroll.",
    skill: "Ny skill eller gem! Öppna Skills och gems för att välja."
  }[kind];
  if (txt && F) toast(txt);
}


var CHARM_DEFS = {
  vind: { name: "Vindcharm", desc: "Tar automatiskt emot en träff. Laddas av besegrade fiender." },
  glod: { name: "Glödcharm", desc: "Tar automatiskt emot eld." },
  frostc: { name: "Frostcharm", desc: "Tar bort frostbromsning." },
  giftc: { name: "Giftcharm", desc: "Tar bort gift." }
};
function charmAbsorb(why) {
  if (!S.charms || !F) return false;
  var want = why === "eld" ? "glod" : (why === "blixt" || why === "boss" || why === "krock" || why === "skott" || why === "explosiv") ? "vind" : null;
  if (!want) return false;
  for (var i = 0; i < S.charms.length; i++) {
    var c = S.charms[i];
    if (c.id === want && (c.charges || 0) > 0) {
      c.charges--;
      F.invuln = 0.7;
      toast(c.name + " tog emot");
      save();
      return true;
    }
  }
  return false;
}
function charmTick() {
  if (!S.charms || !F) return;
  S.charms.forEach(function (c) {
    if (c.id === "frostc" && F.frost > 0 && (c.charges || 0) > 0) { F.frost = 0; c.charges--; toast("Frostcharm löste frosten"); }
    if (c.id === "giftc" && F.poison > 0 && (c.charges || 0) > 0) { F.poison = 0; c.charges--; toast("Giftcharm löste giftet"); }
  });
}
function rechargeCharms() {
  if (!S.charms) return;
  S.charms.forEach(function (c) { if ((c.charges || 0) < (c.max || 2)) c.charges = (c.charges || 0) + 1; });
}
function hurtBird(dmg, why) {
  if (charmAbsorb(why)) return;
  if (F.invuln > 0 || F.dead) return;
  var elemHit = why === "blixt" || why === "eld" || why === "boss";
  // Orubbligt Bo: 1 mindre skada från brännande och elektriska effekter
  if (elemHit && F.stats.flags.steadyHit) dmg = Math.max(0, dmg - 1);
  if (F.stats.flags.uqGuard && elemHit) dmg *= 0.7;
  var res = 0;
  if (why === "eld") res = F.stats.fireRes || 0;
  else if (why === "blixt") res = F.stats.elecRes || 0;
  else if (why === "boss") res = F.stats.elecRes || 0;
  if (res > 0) {
    var chance = Math.min(0.75, res);
    if (Math.random() < chance) { F.invuln = 0.45; toast("Motståndet tog emot"); return; }
  }
  if (dmg <= 0) { F.invuln = 0.5; toast("Orubblig: effekten tog ingen skada"); return; }
  if (Math.random() < Math.min(0.6, F.stats.armor)) { toast("Stod emot!"); return; }
  if (F.bubble > 0) { F.bubble = 0; F.invuln = 0.6; toast("Skyddsbubblan tog träffen"); return; }
  if (F.shield > 0) {
    F.shield -= 1;
    if (F.stats.flags.shieldBash) F.mobs.forEach(function (m) { if (Math.abs(m.x + 46) < 50) m.hp -= 8; });
    toast("Skölden tog träffen");
  } else F.hp -= dmg;
  F.invuln = 0.9;
  F.combo = 0;
  if (F.hp <= 0) { F.dead = true; F.hp = 0; if (S.activeMap) { if (!S.mapLog) S.mapLog = []; S.mapLog.push({ id: S.activeMap, win: false }); S.activeMap = null; save(); } toast("Du föll. Tryck Flyg igen från menyn."); setTimeout(function () { if (F && F.dead) showHub(); }, 1400); }
}
function toast(msg) { var t = document.getElementById("rpgToast"); if (t) { t.textContent = msg; t.style.visibility = "visible"; F && (F.toastT = 2.2); } }

function st0Burn(m) { return m.burn > 0; }
function killMob(m) {
  if (m.dead) return; m.dead = true;
  F.killsRun++; S.kills++;
  if (S.kills % 8 === 0) rechargeCharms();
  gainXp(m.boss ? 30 : m.elite ? 4 : 1);
  if (m.boss) {
    ensureExtras();
    S.jewels.push({ id: "j" + Date.now(), name: "Stormjuvel", dmg: 1, res: 0.04 });
    if (!S.charms.length) {
      S.charms.push({ id: "vind", name: "Vindcharm", charges: 2, max: 2 });
      S.charms.push({ id: "glod", name: "Glödcharm", charges: 2, max: 2 });
      S.charms.push({ id: "frostc", name: "Frostcharm", charges: 2, max: 2 });
      S.charms.push({ id: "giftc", name: "Giftcharm", charges: 2, max: 2 });
    }
    S.bossKills = (S.bossKills || 0) + 1;
    F.haz.forEach(function (h) { h.state = "done"; });
    var bid = m.bossId || "stormfursten";
    if (!S.trials) S.trials = {};
    if (typeof S.ascTrials !== "number") S.ascTrials = Math.min(2, Math.max(0, (S.bossKills || 1) - 1));
    var gained = false;
    if (!S.trials[bid]) {
      S.trials[bid] = true;
      if (ascTrialsDone() < 2) { S.ascTrials = ascTrialsDone() + 1; gained = true; }
      else S.ascTrials = ascTrialsDone();
    }
    if (S.activeMap) {
      if (!S.mapLog) S.mapLog = [];
      S.mapLog.push({ id: S.activeMap, win: true });
      var mp = MAPS.filter(function (x) { return x.id === S.activeMap; })[0];
      if (mp && S.mats[mp.reward] != null) S.mats[mp.reward] += 1;
      S.activeMap = null;
    }
    var bname = m.role && m.role.name ? m.role.name : "Stormfursten";
    toast(bname + " besegrad!" + (gained ? " +2 ascendancy-poäng (" + ascTotal() + "/" + ASC_CAP + ")" : " Provet är redan klarat.") + " Bossfragment");
  }
  // Flammande Stört: brinnande fiender exploderar när de besegras
  if (st0Burn(m) && F.stats.flags.fireBurst) {
    var br = F.stats.flags.ashRain ? 80 : 60;
    fxBurst(m.x, m.y, "#ff7a2a", 18, 0.35);
    F.mobs.slice().forEach(function (o) { if (o !== m && Math.hypot(o.x - m.x, o.y - m.y) < br) { o.hp -= 10 + F.stats.fire * 2; if (F.stats.flags.ashRain) o.burn = 2.2; } });
  }
  F.combo++;
  var st = F.stats;
  if (Math.random() < st.leech && F.hp < st.maxhp) F.hp++;
  if (m.mods.some(function (q) { return q.id === "explosiv"; })) startBoom(m.x, m.y);
  // materials
  var matMul = 1 + st.mats + (st.flags.petLoot ? 0.1 : 0);
  var modded = m.mods.length > 0;
  if (!(st.flags.hunter && !m.elite)) {
    if (m.mods.some(function (q) { return q.id === "storm"; })) S.mats.stormkarnor += Math.round(1 * matMul) + (st.flags.modLoot ? 1 : 0);
    else if (m.mods.some(function (q) { return q.elem === "fire"; })) S.mats.glodkol += Math.round(1 * matMul);
    else S.mats.runstoft += Math.max(1, Math.round((m.elite ? 2 : 1) * matMul * (Math.random() < 0.7 ? 1 : 0)));
  }
  if (m.boss) { S.mats.bossfragment += 2 + (F.stats.flags.goldTrail ? 1 : 0); S.mats.runstoft += 3; }
  else if (m.elite && Math.random() < 0.35) S.mats.bossfragment++;
  if (m.elite && F.stats.flags.goldTrail) S.mats.runstoft += 1;
  // gear chance
  var chance = 0.4 + st.loot + (m.elite ? 0.45 : 0) + (modded && st.flags.modLoot ? 0.15 : 0);
  if (st.flags.eliteGear && m.elite) chance = 1;
  if (st.flags.hunter && !m.elite) chance = 0;
  if (st.flags.hunter && m.elite) chance = 1;
  var drops = 0;
  if (Math.random() < chance) drops++;
  if (m.elite && st.flags.eliteExtra) drops++;
  if (m.elite && st.flags.hunter) drops++;
  if (st.flags.tenth && S.kills % 10 === 0) drops = Math.max(drops, 1);
  var elem = m.mods.some(function (q) { return q.id === "storm"; }) ? "elec" : m.mods.some(function (q) { return q.elem === "fire"; }) ? "fire" : null;
  if (m.boss) drops = Math.max(drops, 2);
  for (var d = 0; d < drops; d++) {
    var boost = st.rarity + (m.elite ? 0.25 : 0) + (m.boss ? 0.6 : 0) + (st.flags.luck ? Math.random() * 0.3 : 0);
    var it = (m.boss && d === 0 && Math.random() < 0.6) ? makeUnique(null, itemLevelNow() + 3) : rollItem(null, boost, elem, st.flags.mapIlvl ? itemLevelNow() + 3 : undefined);
    if (m.boss && it.rarity < 2 && !it.uniq) { it = rollItem(null, boost + 0.4, elem); }
    if (m.elite && !m.boss && !it.uniq && Math.random() < 0.06) it = makeUnique(null, itemLevelNow());
    addToInv(it);
    spawnDrop(m, it);
  }
  // identifieringsscroll: tjänas i spelet, droppar ofta nog för nya spelare
  var scrollChance = m.boss ? 1 : m.elite ? 0.6 : 0.32;
  if ((S.scrolls || 0) === 0 && (S.kills || 0) <= 6) scrollChance = Math.max(scrollChance, 0.5);
  var gotScroll = Math.random() < scrollChance;
  if (gotScroll) { S.scrolls = (S.scrolls || 0) + 1; spawnScrollDrop(m); }
  fxBurst(m.x, m.y, m.boss ? "#ffd36a" : "#ffffff", m.boss ? 30 : 12, 0.35);
  var gd = dropGem(m);
  var ug = dropUncut(m);
  if (gd) {
    if (gd.kind === "active" && (gd.id === "bubbla" || gd.id === "rusch")) { var kk = SK(); if (gd.id === "bubbla") kk.guard = "bubbla"; else kk.move = "rusch"; }
    toast((gd.kind === "active" ? "Ny skill: " : "Ny support: ") + (gd.kind === "active" ? ACTIVE[gd.id].name : SUPPORTS[gd.id].name));
    hint("skill");
  } else if (ug && ug.length) {
    toast(ug.length > 1 ? "Oslipad skill-gem och oslipad support-gem" : (ug[0] === "skill" ? "Oslipad skill-gem" : "Oslipad support-gem"));
  } else if (drops) {
    var last = S.inv[S.inv.length - 1];
    toast("Dropp: " + itemTitle(last) + " (" + rarityName(last) + ")");
    hint("gear");
  } else if (gotScroll) { toast("Identifieringsscroll · " + S.scrolls + " st"); hint("scroll"); }
  else if (modded) toast(m.role.name + " besegrad · material");
  save();
  removeMob(m);
}
function spawnDrop(m, it) {
  if (!F.scene || !F.T) return;
  var col = RARITY[it.rarity].col;
  var dropCol = isUnid(it) ? "#b7aa8a" : col;
  var dropCv = gearCanvas(it.slot, dropCol);
  var dropTex = new F.T.CanvasTexture(dropCv);
  var mesh = new F.T.Mesh(new F.T.PlaneGeometry(34, 34), new F.T.MeshBasicMaterial({ map: dropTex, transparent: true, side: F.T.DoubleSide }));
  mesh.userData.flatIcon = true;
  mesh.position.set(m.x, m.y, 6);
  F.scene.add(mesh);
  // ljuspelare i raritetens färg, högre ju ovanligare
  var hgt = it.rarity >= 5 ? 70 : it.rarity >= 2 ? 52 : it.rarity >= 1 ? 38 : 26;
  var beam = new F.T.Mesh(new F.T.CylinderGeometry(1.6, 3.2, hgt, 8), new F.T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55 }));
  beam.position.set(m.x, m.y + hgt / 2, 5);
  F.scene.add(beam);
  F.drops.push({ mesh: mesh, t: 2.4 });
  F.drops.push({ mesh: beam, t: 2.4 });
}
function spawnScrollDrop(m) {
  if (!F.scene || !F.T) return;
  var mesh = new F.T.Mesh(new F.T.CylinderGeometry(2.4, 2.4, 9, 8), new F.T.MeshLambertMaterial({ color: "#f3e2b3", emissive: "#c8a85a", emissiveIntensity: 0.3 }));
  mesh.rotation.z = Math.PI / 2;
  mesh.position.set(m.x + 6, m.y + 8, 6);
  F.scene.add(mesh);
  F.drops.push({ mesh: mesh, t: 2.2 });
}
function removeMob(m) {
  if (m.mesh && F.scene) F.scene.remove(m.mesh);
  if (m.aimLine && F.scene) { F.scene.remove(m.aimLine); m.aimLine = null; }
  if (m.label) m.label.remove();
  var i = F.mobs.indexOf(m); if (i >= 0) F.mobs.splice(i, 1);
}

/* ---------- statuseffekter på fågeln ---------- */
function updateAilments(dt) {
  if (!F || F.dead) return;
  var st = F.stats;
  if (F.frost > 0) F.frost -= dt;
  F.prevBirdY = F.lastBirdY == null ? F.birdY : F.lastBirdY;
  F.lastBirdY = F.birdY;
  F.birdVy = (F.birdY - F.prevBirdY) / Math.max(dt, 0.001);
  F.stillT = Math.abs(F.birdVy) < 12 ? (F.stillT || 0) + dt : 0;
  F.band = F.birdY > 40 ? "top" : F.birdY < -36 ? "bottom" : "mid";
  if (F.band === F.lastBand) F.bandT = (F.bandT || 0) + dt; else { F.bandT = 0; F.lastBand = F.band; }
  charmTick();
  if (F.poison > 0) {
    F.poison -= dt;
    // Orubblig: effekter över tid gör hälften så stor skada
    var rate = 0.5 * (st.flags.steady ? 0.5 : 1) * (st.flags.uqGuard ? 0.7 : 1);
    F.poisonAcc = (F.poisonAcc || 0) + rate * dt * (1 - Math.min(0.75, (F.stats && F.stats.poisonRes) || 0));
    if (F.poisonAcc >= 1) { F.poisonAcc -= 1; F.hp -= 1; if (F.hp <= 0) { F.hp = 0; F.dead = true; toast("Giftet fällde dig."); setTimeout(function () { if (F && F.dead) showHub(); }, 1400); } }
  }
  // skölden återkommer efter en stund utan träff
  if (st.shield > 0 && F.shield < Math.floor(st.shield)) {
    F.shieldT = (F.shieldT || 0) + dt;
    var need = (st.flags.pulse || st.flags.shieldWeave) ? 3 : 6;
    if (F.shieldT >= need) { F.shieldT = 0; F.shield += 1; }
  }
}

/* ---------- boss: Stormfursten ---------- */
var BOSS_AT = 14; // besegrade fiender i flygningen innan bossen kommer
var LATER_BOSSES = [
  { id: "stormfursten", name: "Stormfursten", need: 1, hp: 420, col: "#5b3a8c", seq: null },
  { id: "krigsdirigenten", name: "Krigsdirigenten", need: 20, hp: 520, col: "#8a3d2c", seq: ["edges", "aim", "mid", "sweep", "top", "aim", "bottom", "sweepback"] },
  { id: "iskryparen", name: "Iskryparen", need: 40, hp: 640, col: "#6aa6c4", seq: ["bottom", "aim", "top", "mid", "sweepback", "aim", "edges", "sweep"] },
  { id: "vulkanarion", name: "Vulkanarion", need: 60, hp: 760, col: "#c24a22", seq: ["mid", "aim", "edges", "sweep", "bottom", "aim", "top", "sweepback"] },
  { id: "tidsvaktaren", name: "Tidsväktaren", need: 80, hp: 900, col: "#c4b06a", seq: ["sweep", "aim", "edges", "mid", "sweepback", "aim", "top", "bottom"] },
  { id: "skuggdraken", name: "Skuggdraken X", need: 92, hp: 1100, col: "#2c2438", seq: ["aim", "edges", "sweep", "mid", "aim", "top", "sweepback", "bottom"] }
];
function nextBoss() {
  if (!S.trials) S.trials = {};
  if ((S.bossKills || 0) > 0) S.trials.stormfursten = true;
  var lv = S.level || 1;
  for (var i = 0; i < LATER_BOSSES.length; i++) {
    var b = LATER_BOSSES[i];
    if (S.trials[b.id]) continue;
    if (i > 0 && !S.trials[LATER_BOSSES[i - 1].id]) return LATER_BOSSES[0];
    if (lv < b.need) return null;
    return b;
  }
  return LATER_BOSSES[LATER_BOSSES.length - 1];
}

function buildLaterBoss(g, T, id, R) {
  SILT = T;
  function mat(c, em, ei) { return new T.MeshLambertMaterial({ color: c, emissive: em || "#000000", emissiveIntensity: ei || 0, flatShading: true }); }
  function glow(c) { return new T.MeshBasicMaterial({ color: c }); }
  function eye(x, y, c, r) { var e = new T.Mesh(new T.SphereGeometry(r || 3.6, 8, 6), glow(c)); e.position.set(x, y, 0.42 * R); g.add(e); }
  if (id === "krigsdirigenten") {
    var gold = mat("#e8b12a", "#8a5a10", 0.28), dark = mat("#241c14"), wing = mat("#f6e2a0", "#d8b45a", 0.2), red = mat("#d13232", "#7a1414", 0.35);
    g.add(slab([[-1.5*R,0.05*R],[-0.9*R,0.48*R],[0.1*R,0.55*R],[0.85*R,0.28*R],[1.15*R,-0.05*R],[0.55*R,-0.42*R],[-0.4*R,-0.5*R],[-1.25*R,-0.28*R]], 0.62*R, gold, 0));
    g.add(slab([[-0.55*R,0.5*R],[-0.35*R,-0.46*R],[-0.12*R,-0.46*R],[-0.32*R,0.52*R]], 0.66*R, dark, 0.04*R));
    g.add(slab([[0.15*R,0.48*R],[0.32*R,-0.4*R],[0.52*R,-0.36*R],[0.36*R,0.46*R]], 0.66*R, dark, 0.04*R));
    g.add(slab([[-1.35*R,0.22*R],[-2.05*R,0.55*R],[-2.45*R,0.22*R],[-2.15*R,-0.18*R],[-1.45*R,-0.12*R]], 0.5*R, dark, 0));
    g.add(slab([[-2.15*R,0.42*R],[-2.35*R,1.15*R],[-1.95*R,0.62*R],[-1.7*R,1.22*R],[-1.45*R,0.42*R]], 0.14*R, gold, 0));
    g.add(slab([[-1.15*R,0.35*R],[-1.85*R,1.85*R],[-0.85*R,1.35*R],[-0.35*R,2.05*R],[0.05*R,0.55*R]], 0.07*R, wing, -0.38*R));
    g.add(slab([[-0.95*R,0.25*R],[-1.45*R,1.45*R],[-0.45*R,1.05*R],[0.05*R,1.55*R],[0.25*R,0.4*R]], 0.07*R, wing, 0.4*R));
    g.add(slab([[0.85*R,0.05*R],[1.85*R,0.55*R],[1.45*R,0.02*R],[1.95*R,-0.42*R],[0.95*R,-0.22*R]], 0.16*R, dark, 0));
    g.add(slab([[-0.15*R,-0.35*R],[0.05*R,-1.25*R],[0.28*R,-0.4*R]], 0.1*R, dark, 0.12*R));
    g.add(slab([[-0.55*R,-0.32*R],[-0.85*R,-1.15*R],[-0.25*R,-0.4*R]], 0.1*R, dark, 0.08*R));
    g.add(slab([[0.15*R,0.42*R],[1.15*R,1.05*R],[0.85*R,0.25*R],[1.35*R,-0.15*R],[0.35*R,-0.05*R]], 0.05*R, red, 0.22*R));
    eye(-2.05*R, 0.22*R, "#ff3b2e", 4.2);
  } else if (id === "iskryparen") {
    var ice = mat("#9adcf6", "#4a90b8", 0.3), deep = mat("#2c6d98"), shard = mat("#f2fdff", "#b7e7f8", 0.45);
    g.add(slab([[-1.7*R,0.05*R],[-1.05*R,0.62*R],[-0.15*R,0.78*R],[0.75*R,0.48*R],[1.35*R,0.05*R],[0.75*R,-0.42*R],[-0.25*R,-0.55*R],[-1.25*R,-0.32*R]], 0.78*R, ice, 0));
    g.add(slab([[-1.45*R,0.12*R],[-2.25*R,0.02*R],[-2.75*R,-0.28*R],[-2.25*R,-0.55*R],[-1.45*R,-0.32*R]], 0.48*R, deep, 0));
    [[-1.05,0.55,-1.35,1.85,-0.55,0.62],[-0.25,0.75,-0.2,2.15,0.25,0.7],[0.55,0.48,0.95,1.7,0.95,0.28],[1.05,0.12,1.85,0.7,1.25,-0.15],[-0.55,0.62,-0.75,1.45,-0.15,0.7]].forEach(function (q) {
      g.add(slab([[q[0]*R,q[1]*R],[q[2]*R,q[3]*R],[q[4]*R,q[5]*R]], 0.18*R, shard, 0.06*R));
    });
    g.add(slab([[-1.15*R,-0.28*R],[-1.55*R,-1.15*R],[-0.75*R,-0.42*R]], 0.16*R, deep, 0.18*R));
    g.add(slab([[-0.15*R,-0.48*R],[-0.25*R,-1.25*R],[0.25*R,-0.5*R]], 0.16*R, deep, 0.12*R));
    g.add(slab([[0.65*R,-0.35*R],[1.05*R,-1.1*R],[1.05*R,-0.22*R]], 0.16*R, deep, 0.08*R));
    eye(-2.2*R, -0.12*R, "#ffffff", 3.6);
  } else if (id === "vulkanarion") {
    var rock = mat("#2e1a16"), lava = mat("#ff6418", "#ff3a00", 0.65), flame = mat("#ffc04a", "#ff7a12", 0.7);
    g.add(slab([[-1.15*R,0.15*R],[-0.45*R,0.7*R],[0.45*R,0.62*R],[1.05*R,0.12*R],[0.62*R,-0.55*R],[-0.25*R,-0.68*R],[-1.05*R,-0.32*R]], 0.82*R, rock, 0));
    g.add(slab([[-0.95*R,0.4*R],[-1.55*R,0.95*R],[-2.25*R,0.72*R],[-2.45*R,0.28*R],[-1.85*R,0.12*R],[-1.25*R,0.08*R]], 0.52*R, rock, 0));
    g.add(slab([[-1.7*R,0.9*R],[-1.45*R,1.75*R],[-1.15*R,1.0*R],[-0.85*R,1.55*R],[-0.7*R,0.78*R]], 0.14*R, lava, 0));
    g.add(slab([[-0.35*R,0.55*R],[-1.15*R,2.05*R],[-0.35*R,1.45*R],[-0.45*R,2.45*R],[0.35*R,1.55*R],[0.75*R,2.15*R],[0.7*R,0.55*R]], 0.1*R, flame, -0.32*R));
    g.add(slab([[-0.15*R,0.42*R],[-0.75*R,1.55*R],[0.05*R,1.15*R],[0.45*R,1.85*R],[0.85*R,0.48*R]], 0.1*R, lava, 0.38*R));
    g.add(slab([[0.85*R,0.1*R],[1.85*R,0.75*R],[1.4*R,0.05*R],[1.95*R,-0.55*R],[0.95*R,-0.22*R]], 0.18*R, lava, 0));
    g.add(slab([[-0.45*R,-0.05*R],[0.35*R,0.02*R],[0.15*R,-0.38*R],[-0.35*R,-0.42*R]], 0.88*R, lava, 0.16*R));
    eye(-1.95*R, 0.48*R, "#ffe08a", 4);
  } else if (id === "tidsvaktaren") {
    var robe = mat("#46357a", "#2a1e52", 0.25), gold = mat("#f0d078", "#c9a24a", 0.4), wing = mat("#7a68c8", "#3e2e82", 0.22);
    g.add(slab([[-0.55*R,0.85*R],[0.25*R,0.95*R],[0.62*R,0.05*R],[0.28*R,-1.25*R],[-0.95*R,-1.28*R],[-1.05*R,0.05*R]], 0.55*R, robe, 0));
    g.add(slab([[-0.75*R,0.8*R],[-0.62*R,1.42*R],[-0.05*R,1.58*R],[0.32*R,1.18*R],[0.08*R,0.82*R]], 0.42*R, robe, 0));
    for (var ri = 0; ri < 14; ri++) {
      var ang = ri / 14 * Math.PI * 2;
      var seg = new T.Mesh(new T.BoxGeometry(0.32*R, 0.09*R, 0.08*R), gold);
      seg.position.set(-0.22*R + Math.cos(ang) * 0.95*R, -0.05*R + Math.sin(ang) * 0.95*R, 0.42*R);
      seg.rotation.z = ang + Math.PI / 2;
      g.add(seg);
    }
    g.add(slab([[-0.22*R,-0.05*R],[-0.12*R,0.55*R],[-0.02*R,-0.05*R]], 0.06*R, gold, 0.48*R));
    g.add(slab([[-0.22*R,-0.05*R],[0.28*R,-0.28*R],[-0.12*R,-0.12*R]], 0.06*R, gold, 0.48*R));
    g.add(slab([[-1.15*R,0.35*R],[-2.15*R,1.45*R],[-1.45*R,0.95*R],[-1.85*R,1.95*R],[-0.75*R,1.05*R],[-0.55*R,0.4*R]], 0.08*R, wing, -0.28*R));
    g.add(slab([[0.35*R,0.4*R],[1.45*R,1.45*R],[0.85*R,0.75*R],[1.65*R,1.85*R],[0.55*R,0.15*R]], 0.08*R, wing, 0.28*R));
    g.add(slab([[-0.5*R,1.42*R],[-0.28*R,2.1*R],[0.02*R,1.52*R],[0.28*R,2.05*R],[0.18*R,1.28*R]], 0.1*R, gold, 0));
    eye(-0.38*R, 1.15*R, "#ffe9a0", 3.4);
  } else {
    var body = mat("#16101f"), edge = mat("#7a32a0", "#d24cff", 0.4), mag = glow("#ff4ad8");
    g.add(slab([[-1.15*R,0.12*R],[-0.4*R,0.58*R],[0.55*R,0.48*R],[1.15*R,0.02*R],[0.55*R,-0.48*R],[-0.35*R,-0.55*R],[-1.1*R,-0.12*R]], 0.72*R, body, 0));
    g.add(slab([[-0.95*R,0.28*R],[-1.55*R,0.9*R],[-2.15*R,1.12*R],[-2.75*R,0.78*R],[-2.25*R,0.52*R],[-1.55*R,0.35*R],[-1.05*R,0.02*R]], 0.4*R, body, 0));
    g.add(slab([[-2.25*R,1.08*R],[-1.95*R,1.85*R],[-1.62*R,1.02*R]], 0.12*R, edge, 0.1*R));
    g.add(slab([[-0.55*R,0.38*R],[-1.55*R,1.75*R],[-0.65*R,1.15*R],[-0.15*R,2.25*R],[0.4*R,1.05*R],[0.25*R,0.32*R]], 0.1*R, edge, -0.38*R));
    g.add(slab([[-0.25*R,0.28*R],[-0.85*R,1.35*R],[0.15*R,1.0*R],[0.7*R,1.9*R],[0.95*R,0.35*R]], 0.1*R, body, 0.38*R));
    g.add(slab([[0.95*R,0.02*R],[1.95*R,0.62*R],[1.45*R,-0.02*R],[2.05*R,-0.58*R],[1.05*R,-0.22*R]], 0.16*R, edge, 0));
    var x1 = new T.Mesh(new T.BoxGeometry(1.05*R, 0.12*R, 0.08*R), mag);
    x1.position.set(0.05*R, 0.02*R, 0.48*R); x1.rotation.z = 0.75; g.add(x1);
    var x2 = x1.clone(); x2.rotation.z = -0.75; g.add(x2);
    eye(-2.15*R, 0.82*R, "#ff4ad8", 3.8);
  }
  g.children.forEach(function (ch) { ch.position.x -= 0.85 * R; });
}
function spawnBoss() {
  var T = F.T;
  var spec = nextBoss() || LATER_BOSSES[0];
  var role = { id: "boss", name: spec.name, hp: spec.hp, r: 30, col: spec.col, spd: 0 };
  var hp = role.hp * (F.stats.flags.greedy ? 1.25 : 1) * levelHpMul();
  var m = { role: role, mods: [{ id: "storm", name: "Stormladdad", col: "#7fd4ff", elem: "elec" }], elite: true, boss: true, bossId: spec.id, bossSeq: spec.seq, hp: hp, max: hp, x: 120, y: 0, tell: 0, atk: 99, burn: 0, mesh: null, label: null, shield: 0, uid: F.uidSeq++, slow: 0, mark: 0 };
  if (F.scene && T) {
    var g = new T.Group();
    // Stormfursten: stormdrake med lång hals, käke, horn, taggiga vingar och svans. Namnet behålls.
    SILT = T;
    var R = role.r;
    var bodyMat = new T.MeshLambertMaterial({ color: "#4a2d78", flatShading: true });
    var bellyMat = new T.MeshLambertMaterial({ color: "#7a58b0", flatShading: true });
    var wingMat = new T.MeshLambertMaterial({ color: "#2a1c48", flatShading: true });
    var wingLit = new T.MeshLambertMaterial({ color: "#6d4ea8", flatShading: true });
    var hornMat = new T.MeshLambertMaterial({ color: "#ffd36a", emissive: "#c9a24a", emissiveIntensity: 0.25 });
    var boltMat = new T.MeshBasicMaterial({ color: "#bff0ff" });
    g.add(slab([
      [-1.15 * R, 0.15 * R], [-0.7 * R, 0.55 * R], [0.15 * R, 0.62 * R], [0.95 * R, 0.42 * R],
      [1.35 * R, 0.05 * R], [1.05 * R, -0.42 * R], [0.2 * R, -0.62 * R], [-0.65 * R, -0.48 * R], [-1.2 * R, -0.12 * R]
    ], 0.85 * R, bodyMat, 0));
    g.add(slab([
      [-0.85 * R, -0.05 * R], [-0.2 * R, -0.28 * R], [0.7 * R, -0.22 * R], [0.95 * R, -0.42 * R],
      [0.15 * R, -0.55 * R], [-0.7 * R, -0.38 * R]
    ], 0.55 * R, bellyMat, 0.12 * R));
    // Lång S-hals framåt-uppåt.
    g.add(slab([
      [-0.85 * R, 0.35 * R], [-1.25 * R, 0.85 * R], [-1.7 * R, 1.25 * R], [-2.15 * R, 1.35 * R],
      [-2.05 * R, 0.95 * R], [-1.55 * R, 0.7 * R], [-1.15 * R, 0.25 * R], [-0.7 * R, 0.05 * R]
    ], 0.42 * R, bodyMat, 0));
    // Huvud med öppen käke och nos.
    g.add(slab([
      [-2.0 * R, 1.45 * R], [-2.45 * R, 1.62 * R], [-2.95 * R, 1.48 * R], [-3.35 * R, 1.22 * R],
      [-3.15 * R, 1.05 * R], [-2.7 * R, 1.12 * R], [-2.35 * R, 0.95 * R], [-1.95 * R, 1.05 * R]
    ], 0.48 * R, bodyMat, 0));
    g.add(slab([
      [-2.05 * R, 1.18 * R], [-2.65 * R, 1.08 * R], [-3.15 * R, 1.02 * R], [-3.28 * R, 0.88 * R],
      [-2.7 * R, 0.9 * R], [-2.15 * R, 0.98 * R], [-1.9 * R, 1.05 * R]
    ], 0.32 * R, bellyMat, 0.08 * R));
    // Bakåtsvepta horn.
    g.add(slab([[-2.25 * R, 1.55 * R], [-1.85 * R, 2.15 * R], [-1.55 * R, 2.05 * R], [-2.05 * R, 1.42 * R]], 0.16 * R, hornMat, 0.18 * R));
    g.add(slab([[-2.15 * R, 1.48 * R], [-1.7 * R, 1.95 * R], [-1.45 * R, 1.78 * R], [-1.95 * R, 1.32 * R]], 0.14 * R, hornMat, -0.22 * R));
    // Krona.
    g.add(slab([
      [-2.55 * R, 1.62 * R], [-2.48 * R, 2.05 * R], [-2.28 * R, 1.78 * R], [-2.12 * R, 2.18 * R],
      [-1.95 * R, 1.72 * R], [-2.2 * R, 1.55 * R]
    ], 0.12 * R, hornMat, 0));
    // Drakvingar förskjutna åt vänster så fingrarna syns innan högerkanten.
    function shiftWing(pts, dx) { return pts.map(function (q) { return [q[0] + dx * R, q[1]]; }); }
    g.add(slab(shiftWing([
      [-0.75 * R, 0.4 * R], [-1.15 * R, 1.35 * R], [-1.55 * R, 2.15 * R], [-1.15 * R, 1.85 * R],
      [-0.85 * R, 2.55 * R], [-0.45 * R, 1.9 * R], [-0.05 * R, 2.35 * R], [0.05 * R, 1.45 * R],
      [0.4 * R, 1.7 * R], [0.15 * R, 0.7 * R], [-0.25 * R, 0.3 * R]
    ], -0.7), 0.1 * R, wingMat, -0.45 * R));
    g.add(slab(shiftWing([
      [-0.95 * R, 0.3 * R], [-1.45 * R, 1.25 * R], [-1.95 * R, 2.2 * R], [-1.45 * R, 1.8 * R],
      [-1.15 * R, 2.75 * R], [-0.65 * R, 1.95 * R], [-0.15 * R, 2.5 * R], [-0.05 * R, 1.45 * R],
      [0.35 * R, 1.65 * R], [0.05 * R, 0.65 * R], [-0.4 * R, 0.2 * R]
    ], -0.55), 0.12 * R, wingLit, 0.5 * R));
    g.add(slab([
      [0.15 * R, 0.4 * R], [0.45 * R, 1.05 * R], [0.2 * R, 1.45 * R], [0.55 * R, 1.85 * R],
      [0.05 * R, 1.5 * R], [-0.15 * R, 1.9 * R], [-0.2 * R, 1.1 * R], [-0.35 * R, 0.4 * R]
    ], 0.14 * R, wingLit, 0.05 * R));
    // Ryggkam.
    [[-0.35, 0.55], [0.15, 0.62], [0.65, 0.5]].forEach(function (q) {
      g.add(slab([[ (q[0] - 0.16) * R, q[1] * R], [q[0] * R, (q[1] + 0.42) * R], [(q[0] + 0.18) * R, q[1] * R]], 0.1 * R, hornMat, 0));
    });
    var eye = new T.Mesh(new T.SphereGeometry(4.2, 8, 6), boltMat);
    eye.position.set(-2.55 * R, 1.38 * R, 0.28 * R); g.add(eye);
    var spark = new T.Mesh(new T.ConeGeometry(R * 0.08, R * 0.55, 4), boltMat);
    spark.position.set(-0.1 * R, 0.15 * R, 0.5 * R); spark.rotation.z = 0.8; g.add(spark);
    if (spec.id !== "stormfursten") {
      while (g.children.length) g.remove(g.children[0]);
      buildLaterBoss(g, T, spec.id, R);
    }
    g.position.set(m.x, m.y, 0);
    F.scene.add(g); m.mesh = g;
    var lab = el("div", "", "");
    lab.style.cssText = "position:absolute;z-index:3;pointer-events:none;font:800 12px system-ui;color:#ffe7a8;text-shadow:0 1px 2px #000;transform:translate(-50%,-120%);white-space:nowrap;text-align:center";
    root.appendChild(lab); m.label = lab;
  }
  F.mobs.push(m);
  F.boss = m; F.bossSpawned = true;
  F.bossT = 0; F.bossStep = 0; F.bossPhase = 1;
  toast("Boss: " + spec.name + "! Se upp för varningsfälten.");
}
var BOSS_SEQ = ["top", "aim", "bottom", "sweep", "mid", "aim", "edges", "sweepback"];
function bandMesh(y, h, col, op) {
  if (!F.scene || !F.T) return null;
  var mesh = new F.T.Mesh(new F.T.BoxGeometry(300, h, 3), new F.T.MeshBasicMaterial({ color: col, transparent: true, opacity: op }));
  mesh.position.set(-10, y, 8);
  F.scene.add(mesh);
  return mesh;
}
function addHaz(y, h, warn, active, col) {
  var hz = { y: y, h: h, warn: warn, active: active, t: 0, state: "warn", hit: false, col: col || "#ff5a4a", mesh: bandMesh(y, h, "#ffd36a", 0.22) };
  F.haz.push(hz);
  return hz;
}
function bossAttack(kind) {
  var by = F.birdY;
  if (kind === "top") addHaz(62, 62, 1.1, 0.5);
  else if (kind === "bottom") addHaz(-58, 62, 1.1, 0.5);
  else if (kind === "mid") addHaz(2, 58, 1.1, 0.5);
  else if (kind === "edges") { addHaz(66, 54, 1.1, 0.5); addHaz(-62, 54, 1.1, 0.5); }
  else if (kind === "aim") {
    addHaz(by, 46, 0.95, 0.4, "#ff8a3a");
    // eko: strax efter slår ett andra fält där fågeln är då, så fast rytm inte räddar
    F.echo = { t: 1.55 };
  } else if (kind === "sweep" || kind === "sweepback") {
    var hz = addHaz(kind === "sweep" ? 92 : -86, 40, 0.9, 3.2, "#c27bff");
    hz.vy = kind === "sweep" ? -62 : 62;
  }
}
function updateBoss(dt) {
  if (!F.bossSpawned && F.killsRun >= BOSS_AT && nextBoss()) spawnBoss();
  if (S.activeMap && F && !F.dead) {
    F.mapHazT = (F.mapHazT || 0) + dt;
    if (F.mapHazT > 3.4) {
      F.mapHazT = 0;
      addHaz(F.birdY, 44, 1.05, 0.45, "#ffb15a");
    }
  }
  var b = F.boss;
  if (b && !b.dead && F.mobs.indexOf(b) >= 0) {
    if (b.x > 74) b.x -= 30 * dt;
    b.y = Math.sin(F.t * 0.8) * 40;
    F.bossT += dt;
    var phase2 = b.hp < b.max * 0.5;
    if (phase2 && F.bossPhase === 1) { F.bossPhase = 2; toast((b.role.name || "Stormfursten") + " blir rasande!"); }
    var gap = phase2 ? 1.9 : 2.5;
    if (F.bossT >= gap) {
      F.bossT = 0;
      var seq = b.bossSeq || BOSS_SEQ;
      var kind = seq[F.bossStep % seq.length];
      if ((F.bandT || 0) > 1.4) kind = F.band === "top" ? "top" : F.band === "bottom" ? "bottom" : "mid";
      else if ((F.stillT || 0) > 1.1) kind = "aim";
      else if (Math.abs(F.birdVy || 0) > 40) kind = "aim";
      bossAttack(kind);
      F.bossStep++;
    }
    if (F.echo) { F.echo.t -= dt; if (F.echo.t <= 0) { addHaz(F.birdY, 46, 0.8, 0.4, "#ff8a3a"); F.echo = null; } }
    if (b.mesh) b.mesh.position.set(b.x, b.y, 0);
    if (b.label) {
      var p = project(b.x, b.y + b.role.r + 14, 0);
      b.label.style.left = p.x + "px"; b.label.style.top = p.y + "px";
      b.label.innerHTML = "Boss · " + (b.role.name || "Stormfursten") + "<br><span style='display:inline-block;width:70px;height:5px;background:#301020;border-radius:3px;vertical-align:middle'><i style='display:block;height:100%;width:" + Math.max(0, b.hp / b.max * 100) + "%;background:#ff5a6a;border-radius:3px'></i></span>";
    }
  }
  for (var i = F.haz.length - 1; i >= 0; i--) {
    var hz = F.haz[i];
    hz.t += dt;
    if (hz.state === "warn" && hz.t >= hz.warn) { hz.state = "active"; hz.t = 0; if (hz.mesh) { hz.mesh.material.color.set(hz.col); hz.mesh.material.opacity = 0.55; } }
    if (hz.state === "active") {
      if (hz.vy) hz.y += hz.vy * dt;
      if (!F.dead && Math.abs(F.birdY - hz.y) < hz.h / 2 + 6) {
        var before = F.hp;
        hurtBird(1, "boss");
        if (F.hp < before || F.shield >= 0) hz.hit = true;
      }
      if (hz.t >= hz.active) { hz.state = "done"; }
    }
    if (hz.mesh) hz.mesh.position.y = hz.y;
    if (hz.state === "done" || (b && b.dead) || !b) {
      if (hz.mesh && F.scene) F.scene.remove(hz.mesh);
      F.haz.splice(i, 1);
    }
  }
}

function loop(now) {
  if (!F || !F.running) return;
  var dt = Math.min(0.05, (now - F.last) / 1000); F.last = now;
  F.t += dt;
  var st = F.stats;
  // joystick vertical only. joy +1 = finger down = bird down
  var target = -F.joy * 150;
  var frostMul = F.frost > 0 ? 0.45 : 1;
  F.vy += (target * frostMul - F.vy) * Math.min(1, dt * 10 * frostMul);
  if (!F.joyOn) F.vy += (0 - F.vy) * Math.min(1, dt * 4);
  F.birdY += F.vy * dt;
  F.birdY = Math.max(-86, Math.min(92, F.birdY));
  F.scroll += dt * 80;
  if (F.invuln > 0) F.invuln -= dt;
  if (F.toastT > 0) { F.toastT -= dt; if (F.toastT <= 0) { var tt = document.getElementById("rpgToast"); if (tt) tt.style.visibility = "hidden"; } }

  if (!F.dead) {
    F.spawnT -= dt;
    if (F.spawnT <= 0) { if (!F.boss || F.boss.dead) spawnWave(); else if (Math.random() < 0.5) spawnWave(); F.spawnT = 1.15 + Math.random() * 0.7; }
    updateEnemyShots(dt);
    updateBooms(dt);
    updateBoss(dt);
    updateAilments(dt);
    updateSkills(dt);
  }

  if (F.bird) {
    F.dashX = F.dash > 0 ? Math.sin((0.45 - F.dash) / 0.45 * Math.PI) * 34 : 0;
    F.bird.root.position.set(-46 + F.dashX, F.birdY, 0);
    updateCosmetics(dt);
    poseBird(F.bird, F.t, -F.vy);
    F.bird.root.rotation.z = Math.max(-0.45, Math.min(0.45, F.vy / 280));
    F.bird.root.visible = !(F.invuln > 0 && Math.floor(F.t * 12) % 2 === 0);
  }

  // shots (skills + supports)
  updateShots(dt);
  updateFx(dt);

  for (var k = F.mobs.length - 1; k >= 0; k--) {
    var mb = F.mobs[k];
    if (!mb) continue;
    if (mb.slow > 0) mb.slow -= dt;
    if (mb.mark > 0) mb.mark -= dt;
    if (!mb.boss) mb.x -= (mb.role.spd + 40) * dt * (mb.slow > 0 ? (mb.slowF || 0.5) : 1);
    if (mb.role.id === "jagare") mb.y += Math.sign(F.birdY - mb.y) * Math.min(1, Math.abs(F.birdY - mb.y) / 4) * 34 * dt;
    if (mb.role.id === "vakt") { mb.y += Math.sin(F.t * 0.6 + mb.uid) * 4 * dt; }
    if (mb.role.id === "svarm") mb.y += Math.sin(F.t * 4 + mb.uid) * 10 * dt;
    if (mb.role.id === "stod" && !mb.dead) {
      var ally = null, ad = 1e9;
      F.mobs.forEach(function (o) { if (o !== mb && !o.dead && !o.boss && (o.role.id === "skytt" || o.hp < o.max)) { var d = Math.abs(o.x - mb.x); if (d < ad) { ad = d; ally = o; } } });
      if (ally) mb.y += Math.sign(ally.y - mb.y) * Math.min(28, Math.abs(ally.y - mb.y)) * dt;
    }
    if (mb.role.id === "stod" && !mb.dead) {
      mb.healT -= dt;
      if (mb.supportRing) mb.supportRing.rotation.z += dt * 0.8;
      if (mb.healT <= 0) {
        mb.healT = 2.2;
        var helped = 0;
        F.mobs.forEach(function (o) {
          if (o === mb || o.dead || o.boss) return;
          if (Math.hypot(o.x - mb.x, o.y - mb.y) < 56) { if (o.hp < o.max) { o.hp = Math.min(o.max, o.hp + o.max * 0.12); helped++; } if (o.shield <= 0 && Math.random() < 0.35) { o.shield = 1; helped++; } }
        });
        if (helped) fxBurst(mb.x, mb.y, "#7dffc4", 20, 0.35);
      }
    }
    if (mb.tell > 0) mb.tell -= dt;
    if (mb.burn > 0) { mb.burn -= dt; mb.hp -= 4 * dt; }
    if (mb.thorn > 0) { mb.thorn -= dt; mb.hp -= 3 * dt; }
    mb.atk -= dt;
    // Skytt förvarnar: siktlinje visas innan skottet
    if (mb.role.id === "skytt" && !mb.boss && mb.x < 130 && mb.x > -20) {
      if (mb.aim > 0) {
        mb.aim -= dt;
        if (mb.aimLine) { mb.aimLine.position.set((mb.x - 46) / 2, (mb.y + mb.aimY) / 2, 3); }
        if (mb.aim <= 0) {
          fireEnemyShot(mb);
          if (mb.aimLine && F.scene) { F.scene.remove(mb.aimLine); mb.aimLine = null; }
          mb.atk = 2.4;
        }
      } else if (mb.atk <= 0.7 && mb.atk > 0 && !mb.aimLine) {
        mb.aim = 0.7;
        var lead = Math.max(-28, Math.min(28, (F.birdVy || 0) * 0.35));
        mb.aimY = Math.max(-86, Math.min(92, F.birdY + lead));
        var supported = F.mobs.some(function (o) { return o !== mb && !o.dead && o.role.id === "stod" && Math.hypot(o.x - mb.x, o.y - mb.y) < 70; });
        if (supported) mb.aim = 0.55;
        if (F.scene && F.T) {
          var len = Math.hypot(mb.x + 46, mb.y - mb.aimY) + 20;
          mb.aimLine = new F.T.Mesh(new F.T.BoxGeometry(len, 1.6, 1), new F.T.MeshBasicMaterial({ color: "#ffef8a", transparent: true, opacity: 0.85 }));
          mb.aimLine.rotation.z = Math.atan2(mb.aimY - mb.y, -46 - mb.x);
          F.scene.add(mb.aimLine);
        }
      }
    }
    if (mb.tell <= 0 && mb.atk <= 0 && mb.x < 120 && mb.x > -40) {
      var storm = mb.mods.some(function (q) { return q.id === "storm"; });
      var fire = mb.mods.some(function (q) { return q.id === "eld"; });
      if (!mb.boss && (storm || fire) && Math.abs(mb.y - F.birdY) < (storm ? 28 : 18)) hurtBird(1, storm ? "blixt" : "eld");
      // Giftig: träffen förgiftar fågeln (skada över tid). Frostbunden: träffen bromsar fågelns rörelse.
      var giftig = mb.mods.some(function (q) { return q.id === "giftig"; }), frost = mb.mods.some(function (q) { return q.id === "frost"; });
      if (!mb.boss && (giftig || frost) && Math.abs(mb.y - F.birdY) < 24) {
        if (giftig) { F.poison = 3.0; toast("Förgiftad!"); }
        if (frost) { F.frost = 2.5 * (1 - Math.min(0.75, (F.stats && F.stats.frostRes) || 0)); toast("Frostbunden: rörelsen bromsas"); }
      }
      mb.atk = 2.0;
    }
    if (!mb.boss && Math.abs(mb.x + 46) < mb.role.r + 12 && Math.abs(mb.y - F.birdY) < mb.role.r * (mb.role.id === "vakt" ? 1.7 : 1) + 10) {
      hurtBird(1, "krock");
      if (mb.mods.some(function (q) { return q.id === "giftig"; })) F.poison = 3.0;
      if (mb.mods.some(function (q) { return q.id === "frost"; })) F.frost = 2.5 * (1 - Math.min(0.75, (F.stats && F.stats.frostRes) || 0));
      if (st.flags.thorns) mb.hp -= 6;
      mb.x -= 20;
    }
    if (mb.mesh && !mb.boss) {
      mb.mesh.position.set(mb.x, mb.y + Math.sin(F.t * 3 + mb.x) * 2, 0);
      mb.mesh.rotation.y = Math.sin(F.t * 2) * 0.2;
    }
    if (mb.label) {
      var p = project(mb.x, mb.y + mb.role.r + 6, 0);
      mb.label.style.left = p.x + "px"; mb.label.style.top = p.y + "px";
      var tags = (mb.elite ? "Elite · " : "") + mb.role.name;
      if (mb.mods.length) tags += "<br><span style='color:" + mb.mods[0].col + "'>" + mb.mods.map(function (q) { return q.name; }).join(" · ") + (mb.tell > 0 ? " ⚠" : "") + "</span>";
      if (mb.mark > 0) tags += "<br><span style='color:#ffe27a'>Markerad</span>";
      if (mb.slow > 0) tags += "<br><span style='color:#bff4ff'>Bromsad</span>";
      mb.label.innerHTML = tags;
    }
    if (mb.hp <= 0) killMob(mb);
    else if (mb.x < -170) removeMob(mb);
  }
  for (var d = F.drops.length - 1; d >= 0; d--) {
    var dr = F.drops[d]; dr.t -= dt; if (!dr.mesh.userData || !dr.mesh.userData.flatIcon) dr.mesh.rotation.y += dt * 3; dr.mesh.position.x -= 40 * dt;
    if (dr.t <= 0) { F.scene.remove(dr.mesh); F.drops.splice(d, 1); }
  }

  var hpT = document.getElementById("rpgHpTxt");
  if (hpT) hpT.textContent = "HP " + Math.max(0, Math.ceil(F.hp)) + " / " + st.maxhp + (F.shield > 0 ? " · Sköld " + Math.ceil(F.shield) : "");
  var fill = document.getElementById("rpgHpFill"); if (fill) fill.style.width = Math.max(0, F.hp / st.maxhp * 100) + "%";
  var lt = document.getElementById("rpgLootTxt"); if (lt) lt.textContent = levelLine() + " · Gear: " + S.inv.length + " · Scrolls: " + (S.scrolls || 0);

  if (F.renderer && F.scene) F.renderer.render(F.scene, F.cam);
  F.raf = requestAnimationFrame(loop);
}


var INV_COLS = 6;
function ensureInvCells() {
  if (!Array.isArray(S.inv)) S.inv = [];
  var used = {};
  S.inv.forEach(function (it) {
    if (it && typeof it.cell === "number" && it.cell >= 0 && Math.floor(it.cell) === it.cell && !used[it.cell]) used[it.cell] = true;
    else if (it) it.cell = null;
  });
  var changed = false;
  S.inv.forEach(function (it) {
    if (!it || it.cell != null) return;
    var i = 0;
    while (used[i]) i++;
    it.cell = i;
    used[i] = true;
    changed = true;
  });
  if (changed) save();
}
function firstFreeCell() {
  ensureInvCells();
  var used = {};
  S.inv.forEach(function (it) { if (it && typeof it.cell === "number") used[it.cell] = true; });
  var i = 0;
  while (used[i]) i++;
  return i;
}
function invCapacity() { return 24 + 6 * (S.extraRows || 0); }
function addToInv(it) {
  if (!it) return;
  if (!Array.isArray(S.inv)) S.inv = [];
  var cell = firstFreeCell();
  if (cell >= invCapacity()) {
    if (!Array.isArray(S.stash)) S.stash = [];
    it.cell = null;
    S.stash.push(it);
    toast("Inventoryt är fullt. Föremålet lades i stashet.");
    return;
  }
  it.cell = cell;
  S.inv.push(it);
}
function itemAtCell(cell) {
  ensureInvCells();
  for (var i = 0; i < S.inv.length; i++) if (S.inv[i] && S.inv[i].cell === cell) return i;
  return -1;
}
function moveInvCell(fromCell, toCell) {
  if (fromCell === toCell || toCell < 0) return;
  var a = itemAtCell(fromCell);
  if (a < 0) return;
  var b = itemAtCell(toCell);
  if (b < 0) S.inv[a].cell = toCell;
  else { var tmp = S.inv[a].cell; S.inv[a].cell = S.inv[b].cell; S.inv[b].cell = tmp; }
  save();
}

/* ---------- character ---------- */
var charRenderer = null;
var invSel = null;
var iconCache = {};
/* Egna Dipwing-former per gear-plats. Samma mesh används i ikon och som dropp. */
function buildGearMesh(T, slot, col) {
  SILT = T;
  var mat = new T.MeshLambertMaterial({ color: col, flatShading: true });
  var dark = new T.MeshLambertMaterial({ color: "#2a2438", flatShading: true });
  var trim = new T.MeshLambertMaterial({ color: "#e8c36a", flatShading: true });
  var g = new T.Group();
  function add(m) { g.add(m); return m; }
  if (slot === "huvud") {
    var dome = add(new T.Mesh(new T.SphereGeometry(1.05, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.65), mat));
    dome.scale.set(1.05, 0.9, 1);
    var brim = add(new T.Mesh(new T.CylinderGeometry(1.45, 1.5, 0.14, 16), dark));
    brim.position.y = -0.28;
    var crest = add(slab([[-0.15, 0.7], [0.05, 1.55], [0.55, 1.15], [0.25, 0.65]], 0.12, trim, 0));
    [-1, 1].forEach(function (sd) {
      var cheek = add(new T.Mesh(new T.BoxGeometry(0.22, 0.7, 0.55), mat));
      cheek.position.set(sd * 0.85, -0.15, 0.15);
    });
    var band = add(new T.Mesh(new T.CylinderGeometry(1.08, 1.08, 0.16, 14), trim));
    band.position.y = 0.05;
  } else if (slot === "halsduk") {
    var loop = add(new T.Mesh(new T.CylinderGeometry(0.85, 0.95, 0.42, 12), mat));
    loop.rotation.x = Math.PI / 2.2;
    add(slab([[0.15, -0.2], [0.55, -1.55], [0.95, -1.35], [0.7, -0.15], [0.35, 0.05]], 0.16, mat, 0.15));
    add(slab([[-0.15, -0.15], [-0.55, -1.35], [-0.15, -1.55], [0.15, -0.35]], 0.14, dark, -0.1));
    var knot = add(new T.Mesh(new T.SphereGeometry(0.28, 8, 6), trim));
    knot.position.set(0.15, -0.15, 0.45);
  } else if (slot === "vingar") {
    [-1, 1].forEach(function (sd) {
      var w = slab([
        [0, 0.15], [sd * 0.7, 0.85], [sd * 1.55, 1.15], [sd * 2.15, 0.75],
        [sd * 1.75, 0.45], [sd * 2.05, 0.15], [sd * 1.45, -0.05], [sd * 1.65, -0.4],
        [sd * 0.9, -0.35], [sd * 0.35, -0.15]
      ], 0.16, mat, sd * 0.08);
      add(w);
    });
    var hub = add(new T.Mesh(new T.SphereGeometry(0.28, 8, 6), trim));
  } else if (slot === "kropp") {
    add(slab([[-0.85, 1.05], [0.85, 1.05], [1.05, 0.35], [0.8, -1.05], [-0.8, -1.05], [-1.05, 0.35]], 0.7, mat, 0));
    add(slab([[-0.55, 0.85], [0.55, 0.85], [0.4, 0.15], [-0.4, 0.15]], 0.2, trim, 0.4));
    var belt = add(new T.Mesh(new T.BoxGeometry(1.7, 0.18, 0.78), dark));
    belt.position.y = -0.25;
    [-1, 1].forEach(function (sd) {
      var pad = add(new T.Mesh(new T.SphereGeometry(0.38, 8, 6), mat));
      pad.scale.set(1.1, 0.7, 0.8);
      pad.position.set(sd * 0.95, 0.75, 0);
    });
  } else if (slot === "svans") {
    [-2, -1, 0, 1, 2].forEach(function (i) {
      var f = slab([[-0.12, 0.7], [0.12, 0.7], [0.22, -0.9], [0, -1.35], [-0.22, -0.9]], 0.1, i % 2 ? dark : mat, i * 0.08);
      f.rotation.z = i * 0.32;
      f.position.y = 0.15;
      add(f);
    });
    var base = add(new T.Mesh(new T.SphereGeometry(0.32, 8, 6), trim));
    base.position.y = 0.75;
  } else if (slot === "foljeslagare") {
    var body = add(new T.Mesh(new T.SphereGeometry(0.72, 12, 9), mat));
    body.scale.set(1.25, 0.85, 0.8);
    var head = add(new T.Mesh(new T.SphereGeometry(0.42, 10, 8), mat));
    head.position.set(-0.7, 0.55, 0.05);
    var beak = add(new T.Mesh(new T.ConeGeometry(0.14, 0.55, 5), trim));
    beak.rotation.z = Math.PI / 2;
    beak.position.set(-1.2, 0.5, 0.05);
    add(slab([[0.2, 0.2], [0.7, 0.9], [1.35, 0.7], [1.05, 0.25], [1.4, 0.05], [0.7, -0.05], [0.15, -0.1]], 0.1, dark, 0.35));
    add(slab([[0.55, 0.05], [1.35, 0.25], [1.15, -0.05], [1.4, -0.35], [0.6, -0.25]], 0.1, mat, -0.1));
    var eye = add(new T.Mesh(new T.SphereGeometry(0.1, 6, 5), new T.MeshBasicMaterial({ color: "#fff6d8" })));
    eye.position.set(-0.85, 0.65, 0.32);
  } else if (slot === "amulett") {
    var chain = add(new T.Mesh(new T.CylinderGeometry(0.72, 0.72, 0.08, 16), trim));
    chain.rotation.x = Math.PI / 2.4;
    chain.position.y = 0.45;
    chain.scale.set(1, 1, 0.7);
    add(slab([[-0.45, 0.15], [0.45, 0.15], [0.55, -0.45], [0, -1.15], [-0.55, -0.45]], 0.22, mat, 0));
    var gem = add(new T.Mesh(new T.IcosahedronGeometry(0.28, 0), new T.MeshLambertMaterial({ color: "#bff0ff", emissive: "#7fd4ff", emissiveIntensity: 0.35 })));
    gem.position.set(0, -0.35, 0.2);
  } else {
    add(slab([[-0.7, -0.85], [0.7, -0.85], [0.85, -0.55], [-0.85, -0.55]], 0.7, dark, 0));
    add(slab([[-0.35, -0.5], [0.35, -0.5], [0.55, 0.35], [0, 1.25], [-0.55, 0.35]], 0.45, mat, 0));
    var core = add(new T.Mesh(new T.IcosahedronGeometry(0.28, 0), trim));
    core.position.set(0, 0.15, 0.28);
    [-1, 1].forEach(function (sd) {
      var horn = add(new T.Mesh(new T.ConeGeometry(0.12, 0.55, 5), trim));
      horn.position.set(sd * 0.45, 0.55, 0);
      horn.rotation.z = -sd * 0.5;
    });
  }
  return g;
}
function gearCanvas(slot, col) {
  var cv = document.createElement("canvas");
  cv.width = 160; cv.height = 160;
  paintGear(cv.getContext("2d"), slot, col);
  return cv;
}
function gearTone(col) {
  var unid = col === "#b7aa8a" || col === "#d8c48a" || col === "#cbb98a";
  return {
    unid: unid,
    base: unid ? "#d9cdb0" : col,
    hi: unid ? "#fff6e4" : "#fff4d2",
    mid: unid ? "#b7aa90" : col,
    lo: unid ? "#6d6456" : "#1c1630",
    ink: "#140f1c",
    accent: unid ? "#efe4c8" : "#ffe08a",
    gem: unid ? "#f7f1e2" : "#baf4ff"
  };
}
function gearPoly(ctx, pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 6; ctx.stroke(); }
}
function paintGear(ctx, slot, col) {
  var t = gearTone(col);
  ctx.clearRect(0, 0, 160, 160);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.save();
  ctx.shadowColor = "rgba(255,236,180,0.55)";
  ctx.shadowBlur = 10;
  if (slot === "huvud") {
    gearPoly(ctx, [[28, 78], [34, 46], [58, 26], [102, 26], [126, 46], [132, 78], [118, 92], [42, 92]], t.base, t.ink, 7);
    gearPoly(ctx, [[46, 40], [70, 30], [78, 52], [52, 58]], t.hi, null);
    gearPoly(ctx, [[22, 78], [138, 78], [132, 98], [28, 98]], t.accent, t.ink, 6);
    gearPoly(ctx, [[48, 62], [112, 62], [108, 76], [52, 76]], "#1a2438", t.ink, 4);
    gearPoly(ctx, [[74, 18], [86, 18], [92, 40], [68, 40]], t.accent, t.ink, 5);
    gearPoly(ctx, [[30, 92], [46, 92], [42, 124], [26, 118]], t.lo, t.ink, 5);
    gearPoly(ctx, [[114, 92], [130, 92], [134, 118], [118, 124]], t.lo, t.ink, 5);
  } else if (slot === "halsduk") {
    gearPoly(ctx, [[46, 28], [114, 28], [124, 52], [108, 70], [52, 70], [36, 52]], t.base, t.ink, 7);
    gearPoly(ctx, [[54, 36], [106, 36], [100, 50], [60, 50]], t.hi, null);
    gearPoly(ctx, [[58, 66], [86, 66], [78, 138], [42, 128], [50, 92]], t.base, t.ink, 6);
    gearPoly(ctx, [[84, 66], [112, 68], [128, 132], [96, 140], [90, 96]], t.lo, t.ink, 6);
    gearPoly(ctx, [[66, 58], [96, 58], [92, 78], [70, 78]], t.accent, t.ink, 5);
    ctx.strokeStyle = t.accent; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(56, 100); ctx.lineTo(74, 96); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(52, 116); ctx.lineTo(72, 112); ctx.stroke();
  } else if (slot === "vingar") {
    gearPoly(ctx, [[78, 78], [52, 42], [22, 28], [16, 52], [34, 62], [18, 78], [40, 86], [24, 108], [56, 100], [74, 112]], t.base, t.ink, 6);
    gearPoly(ctx, [[82, 78], [108, 42], [138, 28], [144, 52], [126, 62], [142, 78], [120, 86], [136, 108], [104, 100], [86, 112]], t.base, t.ink, 6);
    gearPoly(ctx, [[40, 46], [58, 58], [48, 70], [30, 58]], t.hi, null);
    gearPoly(ctx, [[120, 46], [102, 58], [112, 70], [130, 58]], t.hi, null);
    gearPoly(ctx, [[70, 70], [90, 70], [94, 96], [80, 112], [66, 96]], t.accent, t.ink, 5);
  } else if (slot === "kropp") {
    gearPoly(ctx, [[40, 46], [62, 34], [98, 34], [120, 46], [128, 78], [112, 132], [48, 132], [32, 78]], t.base, t.ink, 7);
    gearPoly(ctx, [[28, 42], [58, 30], [62, 58], [30, 66]], t.hi, t.ink, 5);
    gearPoly(ctx, [[132, 42], [102, 30], [98, 58], [130, 66]], t.hi, t.ink, 5);
    gearPoly(ctx, [[58, 52], [102, 52], [96, 86], [64, 86]], t.accent, t.ink, 5);
    gearPoly(ctx, [[46, 96], [114, 96], [110, 114], [50, 114]], t.lo, t.ink, 5);
    gearPoly(ctx, [[72, 94], [88, 94], [88, 116], [72, 116]], t.accent, t.ink, 4);
  } else if (slot === "svans") {
    gearPoly(ctx, [[80, 28], [96, 46], [92, 62], [68, 62], [64, 46]], t.accent, t.ink, 5);
    gearPoly(ctx, [[74, 58], [28, 78], [18, 118], [46, 108], [40, 138], [70, 112], [78, 142], [86, 112], [116, 138], [110, 108], [140, 118], [130, 78], [86, 58]], t.base, t.ink, 6);
    ctx.strokeStyle = t.ink; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(80, 64); ctx.lineTo(46, 112); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(80, 64); ctx.lineTo(80, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(80, 64); ctx.lineTo(114, 112); ctx.stroke();
    gearPoly(ctx, [[70, 70], [80, 66], [86, 92], [74, 96]], t.hi, null);
  } else if (slot === "foljeslagare") {
    gearPoly(ctx, [[46, 78], [62, 58], [98, 56], [118, 74], [112, 104], [78, 116], [48, 102]], t.base, t.ink, 6);
    gearPoly(ctx, [[40, 62], [52, 40], [78, 38], [86, 58], [70, 74], [46, 74]], t.base, t.ink, 6);
    gearPoly(ctx, [[40, 52], [16, 60], [40, 70]], t.accent, t.ink, 5);
    gearPoly(ctx, [[108, 78], [142, 62], [132, 92], [146, 108], [112, 100]], t.lo, t.ink, 5);
    gearPoly(ctx, [[70, 78], [104, 70], [112, 92], [78, 100]], t.hi, t.ink, 4);
    ctx.fillStyle = t.ink;
    ctx.beginPath(); ctx.arc(62, 52, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff8e8";
    ctx.beginPath(); ctx.arc(64, 50, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (slot === "amulett") {
    ctx.strokeStyle = t.ink; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(80, 62, 40, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    ctx.strokeStyle = t.accent; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(80, 62, 40, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
    gearPoly(ctx, [[80, 58], [112, 86], [80, 142], [48, 86]], t.base, t.ink, 7);
    gearPoly(ctx, [[80, 74], [98, 90], [80, 122], [62, 90]], t.gem, t.ink, 4);
    gearPoly(ctx, [[74, 84], [84, 84], [80, 100]], t.hi, null);
  } else {
    gearPoly(ctx, [[36, 118], [124, 118], [132, 140], [28, 140]], t.lo, t.ink, 6);
    gearPoly(ctx, [[52, 112], [108, 112], [100, 124], [60, 124]], t.accent, t.ink, 4);
    gearPoly(ctx, [[80, 16], [118, 52], [104, 112], [56, 112], [42, 52]], t.base, t.ink, 7);
    gearPoly(ctx, [[80, 32], [100, 56], [80, 96], [60, 56]], t.gem, t.ink, 4);
    gearPoly(ctx, [[28, 62], [48, 48], [52, 78], [30, 86]], t.accent, t.ink, 5);
    gearPoly(ctx, [[132, 62], [112, 48], [108, 78], [130, 86]], t.accent, t.ink, 5);
    ctx.strokeStyle = t.hi; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(80, 40); ctx.lineTo(72, 62); ctx.lineTo(86, 62); ctx.lineTo(76, 86); ctx.stroke();
  }
  ctx.restore();
}
function gearIcon(slot, col) {
  var key = slot + "|" + col + "|paint1";
  if (iconCache[key]) return iconCache[key];
  try { iconCache[key] = gearCanvas(slot, col).toDataURL("image/png"); }
  catch (e) { iconCache[key] = ""; }
  return iconCache[key];
}
function itemScore(it) {
  syncItemStats(it);
  var st = {};
  (it.stats || []).forEach(function (x) { for (var k in (x.s || {})) if (k !== "flags") st[k] = (st[k] || 0) + (x.s[k] || 0); });
  return st;
}
function compareHtml(a, b) {
  var A = itemScore(a), B = itemScore(b), keys = {};
  Object.keys(A).forEach(function (k) { keys[k] = 1; });
  Object.keys(B).forEach(function (k) { keys[k] = 1; });
  var names = { dmg: "skada", maxhp: "HP", fire: "eld", elec: "blixt", shield: "sköld", crit: "krit", critmult: "kritskada", atkspd: "attackhastighet", armor: "motstå", loot: "dropp", mats: "material", fireRes: "eldmotstånd", elecRes: "blixtmotstånd", frostRes: "frostmotstånd", poisonRes: "giftmotstånd" };
  var lines = [];
  Object.keys(keys).forEach(function (k) {
    var d = (A[k] || 0) - (B[k] || 0);
    if (Math.abs(d) < 0.001) return;
    var shown = Math.abs(d) < 1 ? Math.round(d * 100) + " %" : (Math.round(d * 10) / 10);
    lines.push("<small>" + (names[k] || k) + ": " + (d > 0 ? "+" : "") + shown + " mot utrustat</small>");
  });
  return lines.join("") || "<small>Samma värden som utrustat.</small>";
}
function showChar() {
  stopFlight();
  root.innerHTML = "";
  var charTop = topbar("Karaktär", showHub); charTop.appendChild(bagIconButton()); root.appendChild(charTop);
  var p = el("div", "rpg-panel");
  var c = CLASSES[S.cls];
  var st = totalStats();
  p.appendChild(el("div", "rpg-card", "<b style='color:" + c.col + "'>" + c.name + "</b> · <small>Skada " + st.dmg.toFixed(1) + " · Attackhastighet " + st.atkspd.toFixed(2) + " · Krit " + Math.round(st.crit * 100) + " % · HP " + st.maxhp + " · Sköld " + st.shield.toFixed(1) + "</small><br><small>Utseendet är separat från kraften. Gear köps inte, det droppas av fiender.</small>"));
  var wrap = el("div", "rpg-char");
  var birdCv = document.createElement("canvas"); birdCv.id = "rpgCharBird";
  wrap.appendChild(birdCv);
  // positions around bird, PoE-like paper doll
  var pos = {
    huvud: [50, 2], amulett: [78, 16], halsduk: [2, 16],
    vingar: [0, 42], kropp: [78, 42],
    svans: [2, 70], foljeslagare: [78, 70], relik: [50, 80]
  };
  SLOTS.forEach(function (sl) {
    var it = S.eq[sl.id];
    var b = el("button", "rpg-slot"); b.type = "button"; b.dataset.slot = sl.id;
    var xy = pos[sl.id];
    b.style.left = "calc(" + xy[0] + "% - " + (xy[0] > 40 && xy[0] < 60 ? 39 : 0) + "px)";
    if (xy[0] === 50) b.style.left = "calc(50% - 39px)";
    b.style.top = xy[1] + "%";
    if (it && isUnid(it)) { b.style.borderStyle = "dashed"; b.style.borderColor = "#d8c48a"; }
    else if (it) b.style.borderColor = RARITY[it.rarity].col;
    b.innerHTML = "<b>" + sl.name + "</b>" + (it ? "<img alt='' src='" + gearIcon(sl.id, isUnid(it) ? "#b7aa8a" : RARITY[it.rarity].col) + "'><span>" + (isUnid(it) ? "Oidentifierad" : it.name) + "</span>" : "<span>Tom</span>");
    b.addEventListener("click", function () { if (it) { addToInv(it); delete S.eq[sl.id]; save(); showChar(); } });
    wrap.appendChild(b);
  });
  p.appendChild(wrap);
  var eqc = el("div", "rpg-card");
  eqc.appendChild(el("div", "", "<b>Utrustat</b> <small>Tryck på en plats ovan för att ta av.</small>"));
  var anyEq = false;
  SLOTS.forEach(function (sl) { var it = S.eq[sl.id]; if (!it) return; anyEq = true; var d = el("div", "rpg-eq"); d.innerHTML = "<small>" + sl.name + "</small>" + itemHtml(it); eqc.appendChild(d); });
  if (!anyEq) eqc.appendChild(el("small", "", "Inget utrustat."));
  p.appendChild(eqc);
  var inv = el("div", "rpg-card");
  inv.appendChild(el("div", "", "<b>Inventory</b> <small>(" + S.inv.length + ") · Identifieringsscrolls: " + (S.scrolls || 0) + "</small>"));
  var list = el("div", "rpg-grid");
  list.id = "rpgInvGrid";
  ensureInvCells();
  if (invSel == null || invSel >= S.inv.length) invSel = S.inv.length ? 0 : null;
  var cells = invCapacity();
  S.inv.forEach(function (it) { if (it && it.cell >= cells) cells = Math.ceil((it.cell + 1) / INV_COLS) * INV_COLS; });
  var drag = null;
  for (var cell = 0; cell < cells; cell++) (function (cell) {
    var idx = itemAtCell(cell);
    var it = idx >= 0 ? S.inv[idx] : null;
    var box = el(it ? "button" : "div", "rpg-cell" + (it && idx === invSel ? " sel" : ""));
    if (it) box.type = "button";
    box.dataset.cell = String(cell);
    if (it) {
      box.style.borderColor = isUnid(it) ? "#d8c48a" : RARITY[it.rarity].col;
      if (isUnid(it)) box.style.borderStyle = "dashed";
      box.innerHTML = "<img alt='' src='" + gearIcon(it.slot, isUnid(it) ? "#b7aa8a" : RARITY[it.rarity].col) + "'>" + (isUnid(it) ? "<span class='unid'>?</span>" : "");
      box.setAttribute("aria-label", itemTitle(it));
      box.style.touchAction = "none";
      box.addEventListener("pointerdown", function (e) {
        drag = { idx: idx, from: cell, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
        try { box.setPointerCapture(e.pointerId); } catch (err) {}
      });
      box.addEventListener("pointermove", function (e) {
        if (!drag || drag.idx !== idx) return;
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
      });
      box.addEventListener("pointerup", function (e) {
        if (!drag || drag.idx !== idx) return;
        var moved = drag.moved;
        var from = drag.from;
        drag = null;
        if (!moved) { invSel = idx; showChar(); return; }
        var hit = document.elementFromPoint(e.clientX, e.clientY);
        var target = hit && hit.closest ? hit.closest("[data-cell]") : null;
        if (!target || !list.contains(target)) { showChar(); return; }
        moveInvCell(from, Number(target.dataset.cell));
        invSel = idx;
        showChar();
      });
      box.addEventListener("pointercancel", function () { drag = null; });
    }
    list.appendChild(box);
  })(cell);
  inv.appendChild(list);
  if (invSel != null && S.inv[invSel]) {
    var sel = S.inv[invSel], sslot = SLOTS.filter(function (s) { return s.id === sel.slot; })[0];
    var det = el("div", "rpg-eq");
    det.innerHTML = "<b style='color:" + (isUnid(sel) ? "#f3e2b3" : RARITY[sel.rarity].col) + "'>" + itemTitle(sel) + "</b> · " + rarityName(sel) + " · " + sslot.name + itemHtml(sel);
    var eq = S.eq[sel.slot];
    if (eq && !isUnid(sel) && !isUnid(eq)) {
      det.innerHTML += "<small>Jämför med utrustat " + eq.name + "</small>" + compareHtml(sel, eq);
    } else if (!eq && !isUnid(sel)) det.innerHTML += "<small>Ingen utrustad i den platsen.</small>";
    var rowb = el("div", "rpg-skillrow");
    if (isUnid(sel)) {
      var ib = el("button", "rpg-btn primary", "Identifiera (" + (S.scrolls || 0) + " scrolls)"); ib.type = "button";
      ib.disabled = !(S.scrolls > 0);
      ib.addEventListener("click", function () { if (S.scrolls > 0) { S.scrolls--; sel.identified = true; save(); showChar(); } });
      rowb.appendChild(ib);
    } else {
      var eb = el("button", "rpg-btn primary", "Utrusta"); eb.type = "button";
      eb.addEventListener("click", function () {
        var prev = S.eq[sel.slot];
        S.eq[sel.slot] = sel;
        S.inv.splice(invSel, 1);
        if (prev) addToInv(prev);
        invSel = null; save(); showChar();
      });
      rowb.appendChild(eb);
    }
    det.appendChild(rowb);
    inv.appendChild(det);
  }
  p.appendChild(inv);
  appendUncutChoices(p, showChar);
  ensureExtras();
  var charmTxt = S.charms.length ? S.charms.map(function (c) { return c.name + " " + (c.charges || 0) + "/" + (c.max || 2); }).join(" · ") : "Inga charms än. De droppar från bossar och används automatiskt.";
  var jewelTxt = "Juveler: " + S.jewels.length + " lösa · " + Object.keys(S.jewelSockets).length + " satta. Juvelplatser finns i färdighetsträdet.";
  p.appendChild(el("div", "rpg-card", "<b>Charms</b><br><small>" + charmTxt + "</small><br><small>" + jewelTxt + "</small>"));
  p.appendChild(el("div", "rpg-card", "<small>Material (intjänade): Runstoft " + S.mats.runstoft + " · Stormkärnor " + S.mats.stormkarnor + " · Glödkol " + S.mats.glodkol + " · Bossfragment " + S.mats.bossfragment + "</small>"));
  root.appendChild(p);
  drawCharBird(birdCv);
}
function drawCharBird(cv) {
  var T = window.THREE_R3D; if (!T) return;
  var w = 180, h = 200;
  var renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  var scene = new T.Scene();
  var cam = new T.PerspectiveCamera(35, w / h, 1, 500);
  cam.position.set(28, 10, 62); cam.lookAt(0, 0, 0);
  scene.add(new T.HemisphereLight("#ffffff", "#445", 1.2));
  var sun = new T.DirectionalLight("#fff", 1); sun.position.set(20, 30, 40); scene.add(sun);
  var b = makeBirdMesh(S.cls);
  if (b) { b.root.scale.setScalar(1.15); scene.add(b.root); }
  var t0 = performance.now();
  function tick(now) {
    if (!document.body.contains(cv)) { renderer.dispose(); return; }
    if (b) poseBird(b, (now - t0) / 1000, 0);
    renderer.render(scene, cam);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

/* ---------- tree ---------- */
var TV = null;
function showTree(asc) {
  stopFlight();
  root.innerHTML = "";
  var cv = document.createElement("canvas"); cv.id = "rpgTreeCv";
  root.appendChild(cv);
  root.appendChild(topbar(asc ? "Ascendancy" : "Färdighetsträd", showHub));
  var leg = el("div", "rpg-legend", asc ? "Ascendancy: " + ASC[S.cls].name + "<br>Mindre specialisering för klassen" : "Dra för att flytta · Nyp eller +/− för zoom<br>Liten nod · Notable · Keystone<br>Start: " + CLASSES[S.cls].name);
  root.appendChild(leg);
  var info = el("div", "rpg-info", "Tryck på en nod för att se vad den gör."); info.id = "rpgTreeInfo";
  root.appendChild(info);
  var bar = el("div", "rpg-treebar");
  var zin = el("button", "rpg-btn", "+"); zin.type = "button";
  var zout = el("button", "rpg-btn", "−"); zout.type = "button";
  var sw = el("button", "rpg-btn", asc ? "Färdighetsträd" : "Ascendancy"); sw.type = "button";
  sw.addEventListener("click", function () { showTree(!asc); });
  var pts = el("div", "", ""); pts.id = "rpgPts"; pts.style.cssText = "flex:1;font-size:12px;font-weight:700;text-align:center";
  bar.appendChild(zout); bar.appendChild(pts); bar.appendChild(zin); bar.appendChild(sw);
  root.appendChild(bar);

  var T = buildTree();
  var start = T.starts[S.cls];
  TV = { cv: cv, asc: asc, scale: asc ? 0.9 : 0.62, ox: 0, oy: 0, sel: null, drag: null };
  function resize() { var dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = root.clientWidth * dpr; cv.height = root.clientHeight * dpr; cv.style.width = root.clientWidth + "px"; cv.style.height = root.clientHeight + "px"; TV.dpr = dpr; }
  resize();
  // center on class start
  TV.ox = root.clientWidth / 2 - start.x * TV.scale;
  TV.oy = root.clientHeight / 2 - start.y * TV.scale + 10;
  if (asc) { TV.ox = root.clientWidth / 2; TV.oy = root.clientHeight * 0.5; }
  zin.addEventListener("click", function () { TV.scale = Math.min(1.8, TV.scale * 1.25); });
  zout.addEventListener("click", function () { TV.scale = Math.max(0.18, TV.scale / 1.25); });

  var down = null;
  cv.addEventListener("pointerdown", function (e) { down = { x: e.clientX, y: e.clientY, ox: TV.ox, oy: TV.oy, moved: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", function (e) {
    if (!down) return;
    var dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.hypot(dx, dy) > 6) down.moved = true;
    if (down.moved && !TV.asc) { TV.ox = down.ox + dx; TV.oy = down.oy + dy; }
  });
  cv.addEventListener("pointerup", function (e) {
    if (!down) return;
    if (!down.moved) tapTree(e.clientX, e.clientY);
    down = null;
  });
  cv.addEventListener("wheel", function (e) { e.preventDefault(); TV.scale = Math.max(0.18, Math.min(1.8, TV.scale * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: false });

  function frame() {
    if (!document.body.contains(cv) || !TV) return;
    drawTree();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  updatePts();
  window.__rpg = api();
}
function updatePts() {
  var p = document.getElementById("rpgPts"); if (!p || !TV) return;
  p.textContent = TV.asc ? ("Ascendancy: " + ascLeft() + " kvar") : (levelLine() + " · kvar: " + pointsLeft());
}
function allocatedSet() { var s = {}; S.alloc.forEach(function (i) { s[i] = true; }); return s; }
function canAlloc(n) {
  var set = allocatedSet();
  if (set[n.id]) return false;
  return n.links.some(function (id) { return set[id]; });
}
function tapTree(cx, cy) {
  var r = TV.cv.getBoundingClientRect();
  var x = cx - r.left, y = cy - r.top;
  if (TV.asc) { tapAsc(x, y); return; }
  var T = buildTree();
  var best = null, bd = 22;
  T.nodes.forEach(function (n) {
    var sx = n.x * TV.scale + TV.ox, sy = n.y * TV.scale + TV.oy;
    var d = Math.hypot(sx - x, sy - y);
    var rad = n.kind === "small" ? 10 : 16;
    if (d < Math.max(bd, rad * TV.scale + 8) && d < bd + 10) { if (d < bd) { bd = d; best = n; } }
  });
  var info = document.getElementById("rpgTreeInfo");
  if (!best) return;
  TV.sel = best.id;
  var set = allocatedSet();
  var html = "<b>" + best.name + "</b> · " + kindName(best.kind) + "<br>" + best.desc;
  if (set[best.id]) {
    html += "<br><small>Tagen</small>";
    if (best.kind !== "start") html += "<br><button type='button' class='rpg-btn' id='rpgRefund'>Ta bort noden (2 Runstoft)</button>";
    if (best.kind === "jewel") html += "<br><button type='button' class='rpg-btn' id='rpgJewel'>Sätt juvel</button>";
  }
  else if (canAlloc(best) && pointsLeft() > 0) {
    html += "<br><button type='button' class='rpg-btn' id='rpgAlloc'>Ta noden</button>";
  } else if (!canAlloc(best)) html += "<br><small>Kräver en väg från en nod du redan har.</small>";
  else html += "<br><small>Inga poäng kvar. Nya poäng kommer när du går upp i nivå (tak " + POINT_CAP + ").</small>";
  info.innerHTML = html;
  var b = document.getElementById("rpgAlloc");
  if (b) b.addEventListener("click", function () { S.alloc.push(best.id); save(); updatePts(); info.innerHTML = "<b>" + best.name + "</b><br>Tagen. " + best.desc; });
  var rb = document.getElementById("rpgRefund");
  if (rb) rb.addEventListener("click", function () { refundNode(best); });
  var jb = document.getElementById("rpgJewel");
  if (jb) jb.addEventListener("click", function () {
    ensureExtras();
    if (!S.jewels.length) { toast("Ingen juvel att sätta. Juveler droppar från bossar."); return; }
    S.jewelSockets[best.id] = S.jewels.pop();
    save(); toast("Juvel satt i " + best.name);
  });
}
function refundNode(n) {
  if (!n || n.kind === "start") return;
  if ((S.mats.runstoft || 0) < 2) { toast("Det krävs 2 Runstoft för att ta bort en nod. Guldfjädrar används inte."); return; }
  var next = S.alloc.filter(function (id) { return id !== n.id; });
  var start = S.cls ? buildTree().starts[S.cls].id : null;
  var seen = {};
  var q = start ? [start] : [];
  seen[start] = true;
  var T = buildTree();
  while (q.length) {
    var id = q.shift();
    var node = T.nodes[id];
    if (!node) continue;
    node.links.forEach(function (lk) {
      if (next.indexOf(lk) >= 0 && !seen[lk]) { seen[lk] = true; q.push(lk); }
    });
  }
  if (next.some(function (id) { return !seen[id]; })) { toast("Noden håller ihop andra tagna noder och kan inte tas bort."); return; }
  S.alloc = next;
  S.mats.runstoft -= 2;
  save();
  toast("Tog bort " + n.name + " för 2 Runstoft.");
  showTree(false);
}
function kindName(k) { return k === "start" ? "Startnod" : k === "notable" ? "Notable" : k === "keystone" ? "Keystone" : k === "jewel" ? "Juvelplats" : "Liten nod"; }
function ascPos(i) {
  var pts = [[0, 150], [-120, 60], [-150, -40], [120, 60], [150, -40], [0, 40], [-120, -150], [150, -150], [0, -80]];
  return pts[i] || [0, 0];
}
function tapAsc(x, y) {
  var A = ASC[S.cls];
  var best = -1, bd = 28;
  for (var i = 0; i < A.nodes.length; i++) {
    var p = ascPos(i);
    var sx = p[0] * TV.scale + TV.ox, sy = p[1] * TV.scale + TV.oy;
    var d = Math.hypot(sx - x, sy - y);
    if (d < bd) { bd = d; best = i; }
  }
  var info = document.getElementById("rpgTreeInfo");
  if (best < 0) return;
  var n = A.nodes[best];
  var taken = S.asc.indexOf(best) >= 0;
  if (best === 0 && !S.asc.length) { S.asc = [0]; save(); taken = true; }
  var linked = A.links.some(function (l) { return (l[0] === best && S.asc.indexOf(l[1]) >= 0) || (l[1] === best && S.asc.indexOf(l[0]) >= 0); });
  var html = "<b>" + n[0] + "</b> · Ascendancy<br>" + n[1];
  if (taken) html += "<br><small>Tagen</small>";
  else if (linked && ascLeft() > 0) html += "<br><button type='button' class='rpg-btn' id='rpgAscAlloc'>Ta noden</button>";
  else if (!linked) html += "<br><small>Kräver en väg från en tagen ascendancy-nod.</small>";
  else if (ascLeft() <= 0) html += "<br><small>" + (ascTotal() <= 0 ? "Inga ascendancy-poäng än. Besegra bossen Stormfursten i RPG-flygningen för 2 poäng." : "Inga ascendancy-poäng kvar.") + "</small>";
  info.innerHTML = html;
  var b = document.getElementById("rpgAscAlloc");
  if (b) b.addEventListener("click", function () { S.asc.push(best); save(); updatePts(); info.innerHTML = "<b>" + n[0] + "</b><br>Tagen."; });
  updatePts();
}

/* Målad stjärnkarta, kopierad från Vingträdets design (src/game/59-vingtrad-ui.js). Originalet är oförändrat. */
var RPG_BG = null;
function buildPaintedBackground() {
  if (RPG_BG) return RPG_BG;
  var SIZE = 1400;
  var c = document.createElement("canvas");
  c.width = SIZE; c.height = SIZE;
  var g = c.getContext("2d");
  var cx = SIZE / 2, cy = SIZE / 2;
  var sky = g.createRadialGradient(cx, cy, 40, cx, cy, SIZE * 0.72);
  sky.addColorStop(0, "#1c325e"); sky.addColorStop(0.32, "#122349"); sky.addColorStop(0.68, "#0b1633"); sky.addColorStop(1, "#060d20");
  g.fillStyle = sky; g.fillRect(0, 0, SIZE, SIZE);
  var sectors = [
    { deg: -90, col: "rgba(56,232,255,0.13)" },
    { deg: 150, col: "rgba(250,204,21,0.13)" },
    { deg: 30, col: "rgba(167,139,250,0.14)" }
  ];
  sectors.forEach(function (s) {
    var rad = s.deg * Math.PI / 180;
    var sx = cx + Math.cos(rad) * 390, sy = cy + Math.sin(rad) * 390;
    var rg = g.createRadialGradient(sx, sy, 20, sx, sy, 340);
    rg.addColorStop(0, s.col); rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(sx, sy, 340, 0, Math.PI * 2); g.fill();
  });
  g.save(); g.globalAlpha = 0.24;
  g.fillStyle = "#1d3560"; g.beginPath(); g.moveTo(0, 460);
  for (var x = 0; x <= SIZE; x += 70) g.lineTo(x, 340 + Math.sin(x * 0.008) * 65 + Math.cos(x * 0.021) * 35);
  g.lineTo(SIZE, 0); g.lineTo(0, 0); g.closePath(); g.fill();
  g.fillStyle = "#162d4f"; g.beginPath(); g.moveTo(0, SIZE);
  for (var x2 = 0; x2 <= SIZE; x2 += 60) g.lineTo(x2, SIZE - 170 + Math.sin(x2 * 0.011 + 1.2) * 55 + Math.cos(x2 * 0.027) * 28);
  g.lineTo(SIZE, SIZE); g.closePath(); g.fill(); g.restore();
  var seed = 133742;
  var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  var stars = [];
  for (var i = 0; i < 260; i++) {
    var sx2 = rnd() * SIZE, sy2 = rnd() * SIZE, r = 0.8 + rnd() * 2.1, warm = rnd() > 0.45;
    g.fillStyle = warm ? "rgba(255,236,179," + (0.3 + rnd() * 0.65).toFixed(2) + ")" : "rgba(186,230,253," + (0.25 + rnd() * 0.6).toFixed(2) + ")";
    g.beginPath(); g.arc(sx2, sy2, r, 0, Math.PI * 2); g.fill();
    if (r > 2.2) stars.push([sx2, sy2]);
  }
  g.strokeStyle = "rgba(186,220,255,0.12)"; g.lineWidth = 1;
  for (var a1 = 0; a1 < stars.length; a1++) for (var b1 = a1 + 1; b1 < stars.length; b1++) {
    var dx = stars[a1][0] - stars[b1][0], dy = stars[a1][1] - stars[b1][1];
    if (dx * dx + dy * dy < 190 * 190) { g.beginPath(); g.moveTo(stars[a1][0], stars[a1][1]); g.lineTo(stars[b1][0], stars[b1][1]); g.stroke(); }
  }
  g.save();
  for (var w = 0; w < 9; w++) {
    var a0 = (w / 9) * Math.PI * 2 + 0.25, r0 = 190 + (w % 3) * 145;
    g.strokeStyle = w % 2 === 0 ? "rgba(255,216,112,0.16)" : "rgba(103,232,249,0.13)";
    g.lineWidth = 2.2 + (w % 3); g.lineCap = "round";
    g.beginPath(); g.arc(cx, cy, r0, a0, a0 + 1.05 + (w % 2) * 0.35); g.stroke();
  }
  g.restore();
  var paintFoliageCluster = function (fx, fy, rad, pal) {
    for (var k = 0; k < 14; k++) {
      var ang = (k / 14) * Math.PI * 2 + rnd() * 0.4, dist = rad * (0.2 + rnd() * 0.72), lr = rad * (0.26 + rnd() * 0.28);
      var lx = fx + Math.cos(ang) * dist, ly = fy + Math.sin(ang) * dist;
      var cg = g.createRadialGradient(lx - lr * 0.25, ly - lr * 0.25, lr * 0.1, lx, ly, lr);
      cg.addColorStop(0, pal[0]); cg.addColorStop(0.65, pal[1]); cg.addColorStop(1, pal[2]);
      g.fillStyle = cg; g.beginPath(); g.arc(lx, ly, lr, 0, Math.PI * 2); g.fill();
    }
  };
  var branches = [[0, 0, 190, 165, 340, 120], [SIZE, 0, SIZE - 200, 175, SIZE - 340, 115], [0, SIZE, 210, SIZE - 170, 355, SIZE - 125], [SIZE, SIZE, SIZE - 195, SIZE - 165, SIZE - 340, SIZE - 115]];
  g.save();
  branches.forEach(function (b) {
    g.strokeStyle = "#3a291a"; g.lineWidth = 24; g.lineCap = "round";
    g.beginPath(); g.moveTo(b[0], b[1]); g.quadraticCurveTo(b[2], b[3], b[4], b[5]); g.stroke();
    g.strokeStyle = "#6e4e2a"; g.lineWidth = 10;
    g.beginPath(); g.moveTo(b[0], b[1]); g.quadraticCurveTo(b[2] - 4, b[3] - 4, b[4], b[5]); g.stroke();
  });
  g.restore();
  var palTeal = ["#2b7a6c", "#164844", "#0c282b"], palGold = ["#c99a3e", "#7d5b20", "#3d2c12"], palIndigo = ["#4b4c8c", "#272b59", "#131736"];
  paintFoliageCluster(90, 90, 175, palIndigo); paintFoliageCluster(250, 55, 115, palGold);
  paintFoliageCluster(SIZE - 90, 90, 175, palTeal); paintFoliageCluster(SIZE - 260, 55, 115, palGold);
  paintFoliageCluster(90, SIZE - 90, 175, palTeal); paintFoliageCluster(250, SIZE - 55, 115, palGold);
  paintFoliageCluster(SIZE - 90, SIZE - 90, 175, palGold); paintFoliageCluster(SIZE - 250, SIZE - 55, 115, palTeal);
  g.save(); g.translate(cx, cy);
  [150, 262, 432, 548, 628].forEach(function (rr) {
    g.strokeStyle = rr === 150 ? "rgba(255,216,112,0.34)" : "rgba(255,216,112,0.11)";
    g.lineWidth = rr === 150 ? 2.4 : 1.3;
    g.setLineDash(rr === 150 ? [] : [8, 10]);
    g.beginPath(); g.arc(0, 0, rr, 0, Math.PI * 2); g.stroke();
  });
  g.setLineDash([]);
  var glow = g.createRadialGradient(0, 0, 8, 0, 0, 95);
  glow.addColorStop(0, "rgba(255,224,130,0.32)"); glow.addColorStop(0.55, "rgba(255,196,70,0.10)"); glow.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 95, 0, Math.PI * 2); g.fill();
  for (var q = 0; q < 8; q++) {
    var len = q % 2 === 0 ? 58 : 34;
    g.save(); g.rotate(q * Math.PI / 4);
    g.fillStyle = q % 2 === 0 ? "rgba(255,222,128,0.68)" : "rgba(186,230,253,0.42)";
    g.beginPath(); g.moveTo(0, -len); g.lineTo(8, 0); g.lineTo(0, 10); g.lineTo(-8, 0); g.closePath(); g.fill();
    g.restore();
  }
  g.fillStyle = "#ffe596"; g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#5c3d0c"; g.lineWidth = 2.5; g.stroke();
  g.restore();
  g.save(); g.font = '800 26px "Baloo 2","Nunito",sans-serif'; g.textAlign = "center";
  [{ deg: -90, txt: "STORMSEGLARE", col: "rgba(125,238,255,0.75)" }, { deg: 150, txt: "SKATTJÄGAREN", col: "rgba(253,224,71,0.78)" }, { deg: 30, txt: "VÄKTAREN", col: "rgba(196,181,253,0.78)" }].forEach(function (lb) {
    var rad = lb.deg * Math.PI / 180; g.fillStyle = lb.col; g.fillText(lb.txt, cx + Math.cos(rad) * 672, cy + Math.sin(rad) * 672 + 8);
  });
  g.restore();
  var vig = g.createRadialGradient(cx, cy, SIZE * 0.36, cx, cy, SIZE * 0.52);
  vig.addColorStop(0, "rgba(6,13,32,0)"); vig.addColorStop(0.78, "rgba(6,13,32,0.22)"); vig.addColorStop(1, "rgba(6,13,32,0.92)");
  g.fillStyle = vig; g.fillRect(0, 0, SIZE, SIZE);
  RPG_BG = c;
  return c;
}
function nodeRadiusW(kind) { return kind === "keystone" ? 30 : kind === "notable" ? 22 : kind === "jewel" ? 20 : kind === "start" ? 26 : kind === "travel" ? 11 : 14; }
function drawTreeIcon(ctx, n, r, owned) {
  ctx.save();
  ctx.strokeStyle = owned ? "#241604" : "#dbeafe"; ctx.fillStyle = owned ? "#241604" : "#dbeafe";
  ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
  var s = r * 0.45;
  if (n.kind === "jewel") {
    ctx.beginPath(); ctx.moveTo(0, -s * 1.15); ctx.lineTo(s * 0.85, 0); ctx.lineTo(0, s * 1.15); ctx.lineTo(-s * 0.85, 0); ctx.closePath();
    ctx.fillStyle = owned ? "#7dffc8" : "#9be7ff"; ctx.fill();
    ctx.strokeStyle = "#e8c36a"; ctx.stroke();
  } else if (n.kind === "keystone") {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 - Math.PI / 2, rr = i % 2 === 0 ? s * 1.05 : s * 0.45; if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  } else if (n.region === "storm" || n.cls === "storm") {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-s * 0.5, 0); ctx.lineTo(s * 0.5, 0); ctx.stroke();
  } else if (n.region === "skatt") {
    ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, s * 0.35, 0, Math.PI * 2); ctx.fill();
  } else if (n.region === "vakt") {
    ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, -s * 0.45); ctx.lineTo(s * 0.65, s * 0.55); ctx.lineTo(0, s); ctx.lineTo(-s * 0.65, s * 0.55); ctx.lineTo(-s * 0.85, -s * 0.45); ctx.closePath(); ctx.stroke();
  } else { ctx.beginPath(); ctx.arc(0, 0, s * 0.48, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function pathToSelected() {
  // väg från start till vald nod, markeras i guld
  if (!TV || TV.sel == null) return {};
  var T = buildTree(), set = allocatedSet();
  if (set[TV.sel]) return {};
  var start = T.starts[S.cls].id;
  var prev = {}, seen = {}; seen[start] = true;
  var q = [start];
  while (q.length) {
    var cur = q.shift();
    if (cur === TV.sel) break;
    T.nodes[cur].links.forEach(function (nb) {
      if (seen[nb]) return;
      // gå genom tagna noder, och sista steget får vara den valda
      if (!set[nb] && nb !== TV.sel) return;
      seen[nb] = true; prev[nb] = cur; q.push(nb);
    });
  }
  var out = {};
  if (!seen[TV.sel]) return out;
  var c = TV.sel;
  while (c !== undefined) { out[c] = true; c = prev[c]; }
  return out;
}

function drawTree() {
  var cv = TV.cv, ctx = cv.getContext("2d");
  var dpr = TV.dpr || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  var W = cv.width / dpr, H = cv.height / dpr;
  var sky = ctx.createRadialGradient(W * 0.5, H * 0.5, 20, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
  sky.addColorStop(0, "#13264d"); sky.addColorStop(0.55, "#0a1530"); sky.addColorStop(1, "#050b1c");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  if (TV.asc) { drawAsc(ctx, W, H); return; }
  var T = buildTree();
  var set = allocatedSet();
  var path = pathToSelected();
  ctx.save();
  ctx.translate(TV.ox, TV.oy);
  ctx.scale(TV.scale, TV.scale);
  ctx.drawImage(buildPaintedBackground(), 0, 0);
  var regionCol = { storm: "#38e8ff", skatt: "#facc15", vakt: "#a78bfa", neutral: "#fcd34d" };
  T.edges.forEach(function (e) {
    var a = T.nodes[e[0]], b = T.nodes[e[1]];
    var both = set[a.id] && set[b.id];
    var onPath = path[a.id] && path[b.id];
    var reach = (set[a.id] && !set[b.id]) || (set[b.id] && !set[a.id]);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    if (both) { ctx.strokeStyle = "#ffd86b"; ctx.lineWidth = 6.5; ctx.shadowColor = "rgba(255,204,70,0.75)"; ctx.shadowBlur = 12; }
    else if (onPath) { ctx.strokeStyle = "rgba(255,216,107,0.85)"; ctx.lineWidth = 4.5; ctx.setLineDash([10, 7]); }
    else if (reach) { ctx.strokeStyle = "rgba(125,232,255,0.62)"; ctx.lineWidth = 4; }
    else { ctx.strokeStyle = "rgba(148,176,220,0.28)"; ctx.lineWidth = 2.6; }
    ctx.stroke();
    ctx.restore();
  });
  var pulse = 0.5 + 0.5 * Math.sin(performance.now() / 240);
  T.nodes.forEach(function (n) {
    var sx = n.x * TV.scale + TV.ox, sy = n.y * TV.scale + TV.oy;
    if (sx < -40 || sy < -40 || sx > W + 40 || sy > H + 40) return;
    var r = nodeRadiusW(n.kind);
    var owned = !!set[n.id];
    var avail = !owned && canAlloc(n);
    var col = regionCol[n.region] || "#fcd34d";
    ctx.save();
    ctx.translate(n.x, n.y);
    if (TV.sel === n.id) { ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r + 9 + pulse * 2.5, 0, Math.PI * 2); ctx.stroke(); }
    if (avail) { ctx.strokeStyle = col; ctx.globalAlpha = 0.35 + pulse * 0.45; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r + 6 + pulse * 3, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }
    if (n.kind === "keystone") { ctx.strokeStyle = owned ? "#ffe074" : col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, Math.PI * 2); ctx.stroke(); }
    var fill = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.15, 0, 0, r);
    if (owned) { fill.addColorStop(0, "#fff2b3"); fill.addColorStop(0.55, "#f5b832"); fill.addColorStop(1, "#b86b0b"); }
    else if (avail) { fill.addColorStop(0, "#24437a"); fill.addColorStop(1, "#122347"); }
    else { fill.addColorStop(0, "#152342"); fill.addColorStop(1, "#0b1429"); }
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (n.kind === "notable") {
      for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 + Math.PI / 8; if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath();
    } else ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = owned ? "#fff0b3" : (avail ? col : "rgba(180,200,235,0.45)");
    ctx.lineWidth = n.kind === "keystone" ? 3.5 : (n.kind === "notable" || n.kind === "start" ? 3 : 2);
    ctx.stroke();
    if (n.kind !== "travel") drawTreeIcon(ctx, n, r, owned);
    if ((n.kind === "start" || TV.sel === n.id) && TV.scale > 0.3) {
      var lbl = n.kind === "start" ? CLASSES[n.cls].name : n.name;
      ctx.font = n.kind === "keystone" ? '800 13px "Nunito",sans-serif' : '700 11.5px "Nunito",sans-serif';
      ctx.textAlign = "center";
      var tw = ctx.measureText(lbl).width + 12;
      var below = n.kind === "start";
      ctx.fillStyle = "rgba(6,13,32,0.82)"; ctx.fillRect(-tw / 2, below ? r + 10 : -r - 27, tw, 17);
      ctx.fillStyle = owned ? "#ffe699" : "#e2eeff"; ctx.fillText(lbl, 0, below ? r + 23 : -r - 14);
    }
    ctx.restore();
  });
  ctx.restore();
}
function drawAsc(ctx, W, H) {
  var A = ASC[S.cls];
  if (!S.asc.length) { S.asc = [0]; save(); }
  ctx.save();
  ctx.translate(TV.ox, TV.oy);
  ctx.scale(TV.scale, TV.scale);
  ctx.drawImage(buildPaintedBackground(), -TREE_C, -TREE_C);
  ctx.restore();
  ctx.strokeStyle = "rgba(180,190,220,.5)"; ctx.lineWidth = 3;
  A.links.forEach(function (l) {
    var a = ascPos(l[0]), b = ascPos(l[1]);
    var on = S.asc.indexOf(l[0]) >= 0 && S.asc.indexOf(l[1]) >= 0;
    ctx.strokeStyle = on ? "#ffd86b" : "rgba(180,190,220,.45)";
    ctx.lineWidth = on ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(a[0] * TV.scale + TV.ox, a[1] * TV.scale + TV.oy);
    ctx.lineTo(b[0] * TV.scale + TV.ox, b[1] * TV.scale + TV.oy);
    ctx.stroke();
  });
  A.nodes.forEach(function (n, i) {
    var p = ascPos(i);
    var sx = p[0] * TV.scale + TV.ox, sy = p[1] * TV.scale + TV.oy;
    var on = S.asc.indexOf(i) >= 0;
    var r = i === 0 ? 26 : 20;
    var fill = ctx.createRadialGradient(sx - r * 0.3, sy - r * 0.3, r * 0.15, sx, sy, r);
    if (on) { fill.addColorStop(0, "#fff2b3"); fill.addColorStop(0.55, "#f5b832"); fill.addColorStop(1, "#b86b0b"); }
    else { fill.addColorStop(0, "#24437a"); fill.addColorStop(1, "#122347"); }
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = on ? "#fff0b3" : CLASSES[S.cls].col; ctx.stroke();
    ctx.font = "700 12px system-ui"; ctx.textAlign = "center";
    var tw = ctx.measureText(n[0]).width + 12;
    var ly = sy + r + 6;
    ctx.fillStyle = "rgba(6,13,32,0.82)"; ctx.fillRect(sx - tw / 2, ly, tw, 17);
    ctx.fillStyle = on ? "#ffe699" : "#e2eeff"; ctx.fillText(n[0], sx, ly + 13);
  });
  ctx.fillStyle = "#FFE7A8"; ctx.font = "800 18px system-ui"; ctx.textAlign = "center";
  ctx.fillText(A.name, W / 2, 92);
  ctx.font = "700 13px system-ui";
  ctx.fillText("Ascendancy-poäng: " + ascLeft() + " kvar av " + ascTotal() + " (högst " + ASC_CAP + ", 2 per boss)", W / 2, 114);
  ctx.fillText("Tre grenar. Poängen räcker inte till alla.", W / 2, 132);
}

/* ---------- Skills-skärm ---------- */
var SKUI = { sel: null, slot: 0, preview: null, skill: null };
function tagChips(tags) { return tags.map(function (t) { return "<span class='rpg-tag'>" + TAGN[t] + "</span>"; }).join(""); }
function showSkills() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Skills och gems", showHub));
  var k = SK();
  if (!SKUI.skill || k.owned.indexOf(SKUI.skill) < 0) SKUI.skill = k.active;
  var a = SKUI.skill;
  var p = el("div", "rpg-panel");
  var n = supportSlots(), nx = nextSlotAt();
  p.appendChild(el("div", "rpg-card rpg-sktop", "<small>Supportplatser per skill: <b>" + n + " av 3</b>" + (nx ? " · nästa plats vid nivå " + nx + " (nu nivå " + (S.level || 1) + ")" : " · alla platser upplåsta") + "</small><br><small>Skills och gems hittas som dropp från fiender. De kan inte köpas.</small>"));
  appendUncutChoices(p, showSkills);

  // aktiva skills
  var ac = el("div", "rpg-card");
  ac.appendChild(el("div", "", "<b>Aktiva skills</b> <small>Gem-nivå " + gemLevel() + " · kvalitet " + gemQuality() + " %</small>"));
  var row = el("div", "rpg-skillrow");
  ACTIVE_ORDER.forEach(function (id) {
    var owned = k.owned.indexOf(id) >= 0;
    var b = el("button", "rpg-skill" + (id === a ? " sel" : "") + (owned ? "" : " locked")); b.type = "button";
    b.innerHTML = "<b>" + ACTIVE[id].name + "</b><small>" + (owned ? (k.active === id ? "Aktiv i strid" : "Hittad") : "Inte hittad") + "</small>";
    b.addEventListener("click", function () { SKUI.skill = id; SKUI.preview = null; showSkills(); });
    row.appendChild(b);
  });
  ac.appendChild(row);
  p.appendChild(ac);

  // vald skill + platser
  var A = ACTIVE[a];
  var card = el("div", "rpg-card");
  var owned = k.owned.indexOf(a) >= 0;
  card.innerHTML = "<b style='font-size:18px'>" + A.name + "</b> " + tagChips(A.tags) + "<br><small>" + A.desc + "</small>";
  var use = el("button", "rpg-btn" + (k.active === a ? "" : " primary"), k.active === a ? "Används i strid" : owned ? "Använd i strid" : "Hittas som dropp");
  use.type = "button"; use.disabled = !owned || k.active === a; use.style.marginTop = "8px";
  use.addEventListener("click", function () { k.active = a; save(); showSkills(); });
  card.appendChild(use);
  var slots = el("div", "rpg-slots3");
  var L = linksOf(a);
  for (var i = 0; i < 3; i++) (function (i) {
    var locked = i >= n;
    var b = el("button", "rpg-sslot" + (SKUI.slot === i ? " sel" : "") + (locked ? " locked" : "")); b.type = "button";
    var sid = L[i];
    b.innerHTML = "<small>Plats " + (i + 1) + "</small><b>" + (locked ? "Låst" : sid ? SUPPORTS[sid].name : "Tom") + "</b>";
    b.addEventListener("click", function () { SKUI.slot = i; SKUI.preview = null; showSkills(); });
    slots.appendChild(b);
  })(i);
  card.appendChild(slots);
  if (L[SKUI.slot] && SKUI.slot < n) {
    var rm = el("button", "rpg-btn", "Ta bort " + SUPPORTS[L[SKUI.slot]].name + " från plats " + (SKUI.slot + 1)); rm.type = "button";
    rm.addEventListener("click", function () { unlinkSupport(a, SKUI.slot); showSkills(); });
    card.appendChild(rm);
  }
  var cur = activeSupports(a);
  var P0 = skillProfile(a, cur);
  card.appendChild(el("div", "rpg-prof", "<b>Nuvarande attack</b><small>" + profileLines(P0).join(" · ") + "</small>"));
  p.appendChild(card);

  // förhandsvisning
  if (SKUI.preview) {
    var sup = SKUI.preview;
    var why = compatReason(a, sup);
    var dup = L.some(function (x, idx) { return x === sup && idx !== SKUI.slot; });
    var trial = L.slice(0, n); trial[SKUI.slot] = sup;
    var P1 = skillProfile(a, trial.filter(function (x) { return x && SUPPORTS[x]; }));
    var pv = el("div", "rpg-card rpg-preview");
    pv.innerHTML = "<b>Förhandsvisning: " + A.name + (why ? "" : trial.filter(Boolean).map(function (x) { return " + " + SUPPORTS[x].name; }).join("")) + "</b>" +
      "<small><b>" + SUPPORTS[sup].name + "</b>: " + SUPPORTS[sup].desc + "</small><small class='trade'>Avvägning: " + SUPPORTS[sup].trade + "</small>" +
      "<div class='rpg-cmp'><div><b>Före</b><small>" + profileLines(P0).join("<br>") + "</small></div><div><b>Efter</b><small>" + profileLines(P1).join("<br>") + "</small></div></div>";
    var cvp = document.createElement("canvas"); cvp.className = "rpg-pvcv"; cvp.width = 680; cvp.height = 200;
    pv.appendChild(cvp);
    if (why) pv.appendChild(el("small", "bad", why));
    else if (dup) pv.appendChild(el("small", "bad", SUPPORTS[sup].name + " sitter redan på den här skillen. Dubbla identiska supports är inte tillåtna."));
    else if (SKUI.slot >= n) pv.appendChild(el("small", "bad", "Plats " + (SKUI.slot + 1) + " är låst."));
    var set = el("button", "rpg-btn primary", "Sätt i plats " + (SKUI.slot + 1)); set.type = "button";
    set.disabled = !!why || dup || SKUI.slot >= n || !owned;
    set.style.marginRight = "8px";
    set.addEventListener("click", function () { var err = linkSupport(a, SKUI.slot, sup); if (err) toast(err); SKUI.preview = null; showSkills(); });
    var cancel = el("button", "rpg-btn", "Avbryt"); cancel.type = "button";
    cancel.addEventListener("click", function () { SKUI.preview = null; showSkills(); });
    var br = el("div", ""); br.style.marginTop = "8px"; br.appendChild(set); br.appendChild(cancel);
    pv.appendChild(br);
    p.appendChild(pv);
    drawPreview(cvp, P0, P1);
  }

  // gem-inventarium
  var inv = el("div", "rpg-card");
  inv.appendChild(el("div", "", "<b>Support gems</b> <small>(" + k.sup.length + " av " + SUPPORT_ORDER.length + " hittade)</small>"));
  var gl = el("div", "rpg-gems");
  SUPPORT_ORDER.forEach(function (sid) {
    var has = k.sup.indexOf(sid) >= 0;
    var why = compatReason(a, sid);
    var b = el("button", "rpg-gem" + (!has ? " locked" : why ? " incompat" : "")); b.type = "button";
    b.innerHTML = "<b>" + SUPPORTS[sid].name + "</b> " + tagChips(SUPPORTS[sid].tags) + "<small>" + SUPPORTS[sid].desc + "</small><small class='trade'>" + SUPPORTS[sid].trade + "</small>" +
      (!has ? "<small class='bad'>Inte hittad än</small>" : why ? "<small class='bad'>Passar inte: " + why + "</small>" : "<small>Tryck för förhandsvisning</small>");
    b.disabled = !has;
    b.addEventListener("click", function () { SKUI.preview = sid; showSkills(); setTimeout(function () { var pv = root.querySelector(".rpg-preview"); var pan = root.querySelector(".rpg-panel"); if (pv && pan) pan.scrollTop = pv.offsetTop - 64; }, 0); });
    gl.appendChild(b);
  });
  inv.appendChild(gl);
  p.appendChild(inv);
  root.appendChild(p);
}
/* 2D-schema av attacken före och efter, ritat i canvas (inga emoji). */
function drawPreview(cv, P0, P1) {
  var ctx = cv.getContext("2d");
  var W = cv.width, H = cv.height;
  ctx.fillStyle = "#0a0f26"; ctx.fillRect(0, 0, W, H);
  [P0, P1].forEach(function (P, idx) {
    var ox = idx * W / 2;
    ctx.save(); ctx.beginPath(); ctx.rect(ox, 0, W / 2, H); ctx.clip();
    ctx.fillStyle = "#cfd6ea"; ctx.font = "bold 18px system-ui"; ctx.fillText(idx ? "Efter" : "Före", ox + 12, 24);
    var bx = ox + 40, by = H / 2 + 10;
    ctx.fillStyle = "#ffd36a"; ctx.beginPath(); ctx.moveTo(bx + 16, by); ctx.lineTo(bx - 12, by - 9); ctx.lineTo(bx - 12, by + 9); ctx.closePath(); ctx.fill();
    var mobs = [[ox + 230, by - 40], [ox + 270, by + 5], [ox + 225, by + 48], [ox + 310, by - 20]];
    mobs.forEach(function (m) { ctx.fillStyle = "#c4543a"; ctx.beginPath(); ctx.arc(m[0], m[1], 11, 0, Math.PI * 2); ctx.fill(); });
    ctx.strokeStyle = P.frost ? "#bff4ff" : P.storm || P.a === "blixt" ? "#8fd8ff" : P.explosive ? "#ffb04a" : "#fff4d0";
    ctx.lineWidth = 3;
    if (P.proj) {
      var n = P.count;
      for (var i = 0; i < n; i++) {
        var off = n > 1 ? (i - (n - 1) / 2) * 0.22 : 0;
        var ex = bx + 250, ey = by + Math.tan(off) * 250;
        ctx.beginPath(); ctx.moveTo(bx + 16, by);
        if (P.homing) ctx.quadraticCurveTo(bx + 120, by + Math.tan(off) * 120, mobs[i % mobs.length][0], mobs[i % mobs.length][1]);
        else ctx.lineTo(P.pierce ? ox + 330 : ex, P.pierce ? by + Math.tan(off) * 300 : ey);
        ctx.stroke();
        if (P.ret) { ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(ex, ey + 8); ctx.lineTo(bx + 30, by + 12); ctx.stroke(); ctx.setLineDash([]); }
        if (P.split) { ctx.beginPath(); ctx.moveTo(ox + 250, by); ctx.lineTo(ox + 310, by - 30); ctx.moveTo(ox + 250, by); ctx.lineTo(ox + 310, by + 30); ctx.stroke(); }
      }
    } else if (P.a === "vind") {
      ctx.beginPath(); ctx.arc(bx + 10, by, 70, -0.9, 0.9); ctx.stroke();
    } else if (P.a === "blixt" || P.a === "stormkall") {
      ctx.beginPath(); ctx.moveTo(bx + 16, by); ctx.lineTo(mobs[1][0], mobs[1][1]);
      if (P.chain || P.a === "blixt") { ctx.lineTo(mobs[0][0], mobs[0][1]); ctx.lineTo(mobs[2][0], mobs[2][1]); }
      ctx.stroke();
    } else if (P.a === "bubbla") {
      ctx.beginPath(); ctx.arc(bx, by, 30, 0, Math.PI * 2); ctx.stroke();
    } else if (P.a === "rusch") {
      ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 120, by); ctx.stroke(); ctx.setLineDash([]);
    }
    if (P.explosive) { ctx.strokeStyle = "#ffb04a"; ctx.beginPath(); ctx.arc(mobs[1][0], mobs[1][1], 34, 0, Math.PI * 2); ctx.stroke(); }
    if (P.chain && P.proj) { ctx.strokeStyle = "#ffe08a"; ctx.beginPath(); ctx.moveTo(mobs[1][0], mobs[1][1]); ctx.lineTo(mobs[3][0], mobs[3][1]); ctx.stroke(); }
    if (P.knock) { ctx.fillStyle = "#fff"; ctx.font = "16px system-ui"; ctx.fillText("knuff", ox + 250, H - 12); }
    if (P.charge) { ctx.fillStyle = "#fff"; ctx.fillRect(bx - 14, by + 20, 40 * 0.8, 5); }
    ctx.restore();
    if (idx) { ctx.strokeStyle = "rgba(232,195,106,.5)"; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); }
  });
}

/* ---------- hantverk: bara intjänat material ---------- */
var CRAFT = {
  rarity: { mat: "runstoft", cost: 4, name: "Höj raritet", desc: "Vanlig blir magisk. Magisk blir sällsynt. Lägger till affixer." },
  add: { mat: "stormkarnor", cost: 2, name: "Lägg till affix", desc: "Lägger till en prefix eller suffix om det finns plats." },
  remove: { mat: "glodkol", cost: 2, name: "Ta bort affix", desc: "Tar bort en slumpad prefix eller suffix." },
  reroll: { mat: "runstoft", cost: 3, name: "Slå om värden", desc: "Slår om värdena inom samma tier." }
};
function matsLine() { return "Runstoft " + S.mats.runstoft + " · Stormkärnor " + S.mats.stormkarnor + " · Glödkol " + S.mats.glodkol + " · Bossfragment " + S.mats.bossfragment; }
function craftableItems() {
  var out = [];
  S.inv.forEach(function (it, i) { out.push({ it: it, where: "inv", i: i }); });
  SLOTS.forEach(function (sl) { if (S.eq[sl.id]) out.push({ it: S.eq[sl.id], where: "eq", i: sl.id }); });
  return out;
}
function applyAffixValue(a) {
  var def = affixById(a.id);
  if (!def) return;
  a.text = def.t.replace("{v}", String(a.v));
  a.s = def.s(a.v);
}
function addRandomAffix(it) {
  var used = {};
  (it.prefixes || []).concat(it.suffixes || []).forEach(function (a) { used[a.id] = true; });
  var canP = (it.prefixes || []).length < 3;
  var canS = (it.suffixes || []).length < 3;
  if (!canP && !canS) return null;
  var kind = canP && canS ? (Math.random() < 0.5 ? "p" : "s") : canP ? "p" : "s";
  var pool = AFFIXES.filter(function (a) { return a.k === kind && !used[a.id] && (!a.slots || a.slots.indexOf(it.slot) >= 0) && tierFor(a, it.ilvl) >= 0; });
  if (!pool.length) return null;
  var na = rollAffix(pool[Math.floor(Math.random() * pool.length)], it.ilvl);
  if (!na) return null;
  if (kind === "p") it.prefixes.push(na); else it.suffixes.push(na);
  return na;
}
function doCraft(kind, ref) {
  var c = CRAFT[kind];
  if (!c) return;
  if ((S.mats[c.mat] || 0) < c.cost) { toast("Inte tillräckligt med " + MATS[c.mat] + ". Material tjänas i spelet."); return; }
  if (!ref) { toast("Välj ett föremål först."); return; }
  var it = ref.it;
  migrateItem(it);
  if (isUnid(it)) { toast("Identifiera föremålet först."); return; }
  if (it.uniq) { toast("Unika föremål har fasta effekter och kan inte ändras så."); return; }
  if (kind === "rarity") {
    if (it.rarity === 0) {
      it.rarity = 1; it.prefixes = []; it.suffixes = [];
      addRandomAffix(it); if (Math.random() < 0.5) addRandomAffix(it);
    } else if (it.rarity === 1) {
      it.rarity = 2;
      while ((it.prefixes.length + it.suffixes.length) < 3) { if (!addRandomAffix(it)) break; }
    } else { toast("Bara vanlig och magisk kan höjas. Unika kan inte smidas."); return; }
    S.mats[c.mat] -= c.cost; syncItemStats(it); save(); toast("Raritet: " + rarityName(it)); showCraft(); return;
  }
  if (kind === "add") {
    if (it.rarity === 0) { toast("Vanliga föremål har inga affixer. Höj rariteten först."); return; }
    var na = addRandomAffix(it);
    if (!na) { toast("Ingen plats för fler affixer."); return; }
    S.mats[c.mat] -= c.cost; syncItemStats(it); save(); toast("Lade till: " + na.text); showCraft(); return;
  }
  if (kind === "remove") {
    var all = (it.prefixes || []).map(function (a) { return { a: a, k: "p" }; }).concat((it.suffixes || []).map(function (a) { return { a: a, k: "s" }; }));
    if (!all.length) { toast("Föremålet har inga affixer att ta bort."); return; }
    var pick = all[Math.floor(Math.random() * all.length)];
    var arr = pick.k === "p" ? it.prefixes : it.suffixes;
    arr.splice(arr.indexOf(pick.a), 1);
    S.mats[c.mat] -= c.cost; syncItemStats(it); save(); toast("Tog bort: " + pick.a.text); showCraft(); return;
  }
  if (kind === "reroll") {
    var list = (it.prefixes || []).concat(it.suffixes || []);
    if (!list.length) { toast("Föremålet har inga affixer att slå om."); return; }
    list.forEach(function (a) {
      if (a.min == null || a.max == null) return;
      a.v = a.min + Math.floor(Math.random() * (a.max - a.min + 1));
      applyAffixValue(a);
    });
    S.mats[c.mat] -= c.cost; syncItemStats(it); save(); toast("Värdena slogs om inom sina tier."); showCraft(); return;
  }
}
function showCraft() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Hantverk", showHub));
  var p = el("div", "rpg-panel");
  p.appendChild(el("div", "rpg-card", "<b>Intjänat material</b><br><small>" + matsLine() + "</small><br><small>Hantverk använder bara material du har tjänat i spelet. Coins och Guldfjädrar kan inte användas.</small>"));
  var items = craftableItems();
  var sel = null;
  if (S.craftSel != null) sel = items.filter(function (r) { return r.it.uid === S.craftSel; })[0] || null;
  var card = el("div", "rpg-card");
  card.appendChild(el("div", "", "<b>Välj föremål</b>"));
  var list = el("div", "rpg-inv");
  if (!items.length) list.appendChild(el("small", "", "Inget gear än."));
  items.forEach(function (r) {
    var b = el("button", "rpg-item" + (sel && sel.it === r.it ? " sel" : "")); b.type = "button";
    b.style.borderColor = RARITY[r.it.rarity].col;
    if (sel && sel.it === r.it) b.style.boxShadow = "0 0 0 2px #E8C36A inset";
    b.innerHTML = "<b style='color:" + RARITY[r.it.rarity].col + "'>" + r.it.name + "</b> · " + RARITY[r.it.rarity].name + (r.where === "eq" ? " · utrustat" : "");
    b.addEventListener("click", function () { S.craftSel = r.it.uid; showCraft(); });
    list.appendChild(b);
  });
  card.appendChild(list);
  if (sel) { var d = el("div", "rpg-eq"); d.innerHTML = itemHtml(sel.it); card.appendChild(d); }
  p.appendChild(card);
  var acts = el("div", "rpg-card");
  ["rarity", "add", "remove", "reroll"].forEach(function (k) {
    var c = CRAFT[k];
    var row = el("div", "rpg-eq");
    row.innerHTML = "<b>" + c.name + "</b> <small>" + c.cost + " " + MATS[c.mat] + "</small><br><small>" + c.desc + "</small>";
    var b = el("button", "rpg-btn", c.name); b.type = "button"; b.style.marginTop = "6px";
    b.disabled = (S.mats[c.mat] || 0) < c.cost;
    if (b.disabled) b.style.opacity = ".5";
    b.addEventListener("click", function () { doCraft(k, sel); });
    row.appendChild(b);
    acts.appendChild(row);
  });
  p.appendChild(acts);
  root.appendChild(p);
}


/* ---------- stash, juveler, charms, shop (lokalt testläge) ---------- */

function ensureExtras() {
  if (!Array.isArray(S.jewels)) S.jewels = [];
  if (!S.jewelSockets) S.jewelSockets = {};
  if (!Array.isArray(S.charms)) S.charms = [];
  if (!Array.isArray(S.stash)) S.stash = [];
}
function jewelStats() {
  ensureExtras();
  var st = {};
  Object.keys(S.jewelSockets).forEach(function (id) {
    if (S.alloc.indexOf(id) < 0 && S.alloc.indexOf(Number(id)) < 0) return;
    var node = buildTree().nodes[Number(id)];
    if (!node || node.kind !== "jewel") return;
    var j = S.jewelSockets[id];
    if (!j) return;
    st.dmg = (st.dmg || 0) + (j.dmg || 0);
    st.fireRes = (st.fireRes || 0) + (j.res || 0);
    st.elecRes = (st.elecRes || 0) + (j.res || 0);
  });
  return st;
}
function showStash() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Stash", showHub));
  var p = el("div", "rpg-panel");
  if (!Array.isArray(S.stash)) S.stash = [];
  p.appendChild(el("div", "rpg-card", "<b>Stash</b><br><small>Förvaring utanför inventoryt. " + S.stash.length + " föremål. Tryck för att flytta till inventory om det finns plats.</small>"));
  var list = el("div", "rpg-inv");
  S.stash.forEach(function (it, i) {
    var b = el("button", "rpg-item"); b.type = "button";
    b.style.borderColor = isUnid(it) ? "#d8c48a" : RARITY[it.rarity].col;
    b.innerHTML = "<img alt='' src='" + gearIcon(it.slot, isUnid(it) ? "#b7aa8a" : RARITY[it.rarity].col) + "'>" + (isUnid(it) ? "<span class='unid'>?</span>" : "");
    b.addEventListener("click", function () {
      if (firstFreeCell() >= invCapacity()) { toast("Inventoryt är fullt."); return; }
      S.stash.splice(i, 1);
      it.cell = firstFreeCell();
      S.inv.push(it);
      save(); showStash();
    });
    list.appendChild(b);
  });
  p.appendChild(list);
  root.appendChild(p);
}
var SHOP = [
  { id: "row", name: "Extra inventoryrad", desc: "Sex nya rutor. Bara förvaring.", cost: 40 },
  { id: "stash", name: "Stash-flik", desc: "En extra stash-flik för förvaring.", cost: 60 },
  { id: "skin", name: "Stormskinn", desc: "Utseende på fågeln. Ingen kraft.", cost: 80 },
  { id: "trail", name: "Guldspår", desc: "Spår bakom fågeln. Ingen kraft.", cost: 50 },
  { id: "fx", name: "Gnisteffekt", desc: "Kosmetisk träffeffekt.", cost: 50 },
  { id: "skillfx", name: "Skill-effekt: norrsken", desc: "Kosmetisk färg på skillen.", cost: 70 },
  { id: "pet", name: "Följeslagarutseende", desc: "Annat utseende på följeslagaren.", cost: 60 },
  { id: "nest", name: "Boet: lyktor", desc: "Utseende i Boet.", cost: 45 },
  { id: "pack", name: "Supporterpaket", desc: "Kosmetika. Ingen kraft, inget gear.", cost: 120 },
  { id: "pass", name: "Säsongspass", desc: "Kosmetiska belöningar. Ingen nedräkning.", cost: 150 },
  { id: "gf", name: "Guldfjädrar", desc: "Premiumvaluta. Lokalt testläge, ingen riktig betalning.", cost: 0 }
];
function shopPreview(id) {
  var cv = document.createElement("canvas");
  cv.width = 220; cv.height = 150;
  var c = cv.getContext("2d");
  var bg = c.createLinearGradient(0, 0, 0, 150);
  bg.addColorStop(0, "#1b2748"); bg.addColorStop(1, "#0b1020");
  c.fillStyle = bg; c.fillRect(0, 0, 220, 150);
  c.strokeStyle = "rgba(232,195,106,.45)"; c.strokeRect(6, 6, 208, 138);
  function bird(col, wing) {
    c.fillStyle = "rgba(0,0,0,.28)";
    c.beginPath(); c.ellipse(112, 112, 48, 8, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = wing;
    c.beginPath(); c.moveTo(96, 78); c.quadraticCurveTo(70, 22, 118, 46); c.quadraticCurveTo(132, 28, 146, 58); c.quadraticCurveTo(118, 70, 96, 78); c.fill();
    c.fillStyle = col;
    c.beginPath(); c.moveTo(62, 86); c.quadraticCurveTo(78, 58, 118, 62); c.quadraticCurveTo(150, 66, 158, 78); c.lineTo(184, 72); c.lineTo(160, 86); c.quadraticCurveTo(140, 104, 96, 100); c.quadraticCurveTo(70, 96, 62, 86); c.fill();
    c.fillStyle = "#f4e2b0";
    c.beginPath(); c.moveTo(70, 88); c.lineTo(48, 78); c.lineTo(54, 96); c.lineTo(74, 94); c.fill();
    c.fillStyle = "#1a1208"; c.beginPath(); c.arc(146, 76, 3.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(147, 75, 1.2, 0, Math.PI * 2); c.fill();
  }
  if (id === "skin") bird("#e0b24a", "#ffe7a0");
  else if (id === "trail") { bird("#6fb6ff", "#cfe8ff"); c.fillStyle = "#ffd36a"; for (var i = 0; i < 6; i++) { c.beginPath(); c.arc(62 - i * 9, 92 + (i % 2) * 4, 4 - i * 0.3, 0, Math.PI * 2); c.fill(); } }
  else if (id === "fx") { c.strokeStyle = "#ffe27a"; c.lineWidth = 3; for (var k = 0; k < 8; k++) { var a = k * Math.PI / 4; c.beginPath(); c.moveTo(110 + Math.cos(a) * 16, 75 + Math.sin(a) * 16); c.lineTo(110 + Math.cos(a) * 42, 75 + Math.sin(a) * 42); c.stroke(); } }
  else if (id === "skillfx") { c.fillStyle = "#7dffc8"; c.beginPath(); c.moveTo(48, 78); c.lineTo(168, 62); c.lineTo(150, 78); c.lineTo(168, 94); c.closePath(); c.fill(); }
  else if (id === "pet") { c.fillStyle = "#f0c36a"; c.beginPath(); c.ellipse(110, 84, 28, 18, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#fff1c2"; c.beginPath(); c.moveTo(100, 76); c.quadraticCurveTo(86, 42, 126, 62); c.fill(); }
  else if (id === "nest") { c.fillStyle = "#8a5a28"; c.beginPath(); c.ellipse(110, 100, 62, 18, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#ffd36a"; c.fillRect(78, 58, 8, 36); c.fillRect(134, 52, 8, 42); c.beginPath(); c.arc(82, 54, 8, 0, Math.PI * 2); c.arc(138, 48, 8, 0, Math.PI * 2); c.fill(); }
  else if (id === "row" || id === "stash") { c.strokeStyle = "#e8c36a"; for (var r = 0; r < 3; r++) for (var q = 0; q < 6; q++) c.strokeRect(28 + q * 28, 36 + r * 32, 24, 26); }
  else { bird("#c9a24a", "#f3e2b3"); c.fillStyle = "#e8c36a"; c.font = "700 16px system-ui"; c.fillText(id === "gf" ? "Guldfjädrar" : "Paket", 78, 132); }
  cv.style.cssText = "width:100%;height:auto;border-radius:12px;display:block";
  return cv;
}
function showShop() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Shop", showHub));
  var p = el("div", "rpg-panel");
  if (S.goldfeathers == null) S.goldfeathers = 0;
  if (!S.owned) S.owned = {};
  if (!S.shopCat) S.shopCat = "utseende";
  if (!S.shopSel) S.shopSel = "skin";
  var head = el("div", "rpg-card");
  head.style.cssText = "background:linear-gradient(180deg,#24345c,#121a30);border:1px solid #e8c36a;box-shadow:0 8px 24px rgba(0,0,0,.35)";
  head.innerHTML = "<b style='color:#f3e2b3;letter-spacing:.04em'>DIPWING SHOP</b><br><small>Lokalt testläge. Inga riktiga betalningar. Bara utseende och förvaring.</small><br><small style='color:#ffe7a8'>Guldfjädrar: " + S.goldfeathers + " · Inventoryrutor: " + invCapacity() + "</small>";
  p.appendChild(head);
  var cats = [["utseende", "Utseende"], ["effekter", "Effekter"], ["forvaring", "Förvaring"], ["paket", "Paket"]];
  var tabs = el("div", "rpg-skillrow");
  cats.forEach(function (c) {
    var b = el("button", "rpg-btn" + (S.shopCat === c[0] ? " primary" : ""), c[1]); b.type = "button";
    b.addEventListener("click", function () { S.shopCat = c[0]; showShop(); });
    tabs.appendChild(b);
  });
  p.appendChild(tabs);
  var groups = {
    utseende: ["skin", "pet", "nest"],
    effekter: ["trail", "fx", "skillfx"],
    forvaring: ["row", "stash"],
    paket: ["pack", "pass", "gf"]
  };
  var ids = groups[S.shopCat] || groups.utseende;
  if (ids.indexOf(S.shopSel) < 0) S.shopSel = ids[0];
  var sel = SHOP.filter(function (x) { return x.id === S.shopSel; })[0];
  var prev = el("div", "rpg-card");
  prev.appendChild(shopPreview(sel.id));
  var owned = sel.id !== "row" && sel.id !== "stash" && sel.id !== "gf" && S.owned[sel.id];
  prev.appendChild(el("div", "", "<b style='color:#f3e2b3'>" + sel.name + "</b>" + (owned ? " <small style='color:#8dffb0'>Ägd</small>" : "") + "<br><small>" + sel.desc + "</small>"));
  if (sel.id === "gf") {
    prev.appendChild(el("small", "", "Guldfjädrar är premiumvaluta. I testläget finns ingen riktig betalning."));
  } else {
    var buy = el("button", "rpg-btn primary", owned ? "Ägd" : (sel.cost + " Guldfjädrar"));
    buy.type = "button"; buy.style.marginTop = "8px"; buy.disabled = !!owned;
    buy.addEventListener("click", function () {
      if ((S.goldfeathers || 0) < sel.cost) { toast("Inte tillräckligt med Guldfjädrar."); return; }
      S.goldfeathers -= sel.cost;
      if (sel.id === "row") S.extraRows = (S.extraRows || 0) + 1;
      else if (sel.id === "stash") S.stashTabs = (S.stashTabs || 1) + 1;
      else S.owned[sel.id] = true;
      save(); toast("Köpt: " + sel.name); showShop();
    });
    prev.appendChild(buy);
  }
  p.appendChild(prev);
  var grid = el("div", "rpg-hubgrid");
  ids.forEach(function (id) {
    var item = SHOP.filter(function (x) { return x.id === id; })[0];
    var card = el("button", "rpg-btn", ""); card.type = "button";
    card.style.cssText = "display:flex;flex-direction:column;align-items:stretch;gap:4px;padding:6px;min-height:92px;border-color:" + (S.shopSel === id ? "#ffe7a8" : "#3a4a70");
    card.appendChild(shopPreview(id));
    var own = id !== "row" && id !== "stash" && id !== "gf" && S.owned[id];
    card.appendChild(el("span", "", item.name + (own ? " · Ägd" : "")));
    card.addEventListener("click", function () { S.shopSel = id; showShop(); });
    grid.appendChild(card);
  });
  p.appendChild(grid);
  var test = el("button", "rpg-btn", "Testläge: lägg till 200 Guldfjädrar");
  test.type = "button";
  test.style.cssText = "margin-top:10px;background:transparent;border:1px dashed #8aa0c8;color:#c9d6f2;font-weight:600";
  test.addEventListener("click", function () { S.goldfeathers = (S.goldfeathers || 0) + 200; save(); showShop(); });
  p.appendChild(test);
  root.appendChild(p);
}

/* ---------- marknad: lokal prototyp av handel som i Path of Exile ----------
   Ingen server och inga riktiga andra spelare. Exempellistningar är lokala och märkta så.
   Pris betalas i intjänat material. Coins, Guldfjädrar och riktiga pengar används inte. */
var MK = { tab: "browse", q: "", slot: "", rarity: "", prefix: "", suffix: "", sell: null, cur: "runstoft", price: 5 };
function marketExamples() {
  if (S.market && S.market.v === 1) return S.market.list;
  var rnd = mulberry(424242);
  var oldRandom = Math.random;
  Math.random = rnd;
  var sellers = ["Lokal exempelhandlare A", "Lokal exempelhandlare B", "Lokal exempelhandlare C"];
  var list = [];
  var curs = ["runstoft", "stormkarnor", "glodkol", "bossfragment"];
  for (var i = 0; i < 14; i++) {
    var slot = SLOTS[i % 8].id;
    var it = i % 5 === 4 ? makeUnique(slot, 10) : rollItem(slot, i % 3 === 0 ? 0.7 : 0.2, i % 2 ? "fire" : "elec", 6 + (i % 10));
    list.push({ id: "ex" + i, it: it, cur: curs[i % 4], price: 2 + Math.floor(rnd() * 9) + it.rarity * 2, seller: sellers[i % 3], local: true, sold: false });
  }
  Math.random = oldRandom;
  S.market = { v: 1, list: list };
  save();
  return list;
}
function itemAffixIds(it, kind) { return ((kind === "p" ? it.prefixes : it.suffixes) || []).map(function (a) { return a.id; }); }
function affixName(id) { var a = affixById(id); return a ? a.t.replace("+{v} ", "").replace("{v} ", "").replace("+{v}", "").replace("{v}", "") : id; }
function marketMatch(L) {
  var it = L.it;
  if (MK.slot && it.slot !== MK.slot) return false;
  if (MK.rarity !== "" && String(it.rarity) !== String(MK.rarity)) return false;
  if (MK.prefix && itemAffixIds(it, "p").indexOf(MK.prefix) < 0) return false;
  if (MK.suffix && itemAffixIds(it, "s").indexOf(MK.suffix) < 0) return false;
  if (MK.q) {
    var q = MK.q.toLowerCase();
    var txt = (it.name + " " + it.base + " " + (it.prefixes || []).map(function (a) { return a.text; }).join(" ") + " " + (it.suffixes || []).map(function (a) { return a.text; }).join(" ") + " " + (it.unique ? it.unique.text : "")).toLowerCase();
    if (txt.indexOf(q) < 0) return false;
  }
  return true;
}
function slotName(id) { var s = SLOTS.filter(function (x) { return x.id === id; })[0]; return s ? s.name : id; }

function itemPriceScore(it) {
  if (!it) return 1;
  var score = 2 + (it.rarity || 0) * 2 + Math.floor((it.ilvl || 1) / 12);
  if (it.uniq) score += 8;
  (it.prefixes || []).concat(it.suffixes || []).forEach(function (a) {
    var tier = a.tier || 4;
    score += Math.max(1, 6 - tier);
    if (a.max != null && a.min != null && a.max > a.min) score += (a.v - a.min) / (a.max - a.min);
  });
  return Math.max(1, Math.round(score));
}
function similarListings(it) {
  var all = marketExamples().concat(S.listed || []);
  return all.filter(function (L) {
    if (!L || !L.it || L.sold) return false;
    return L.it.slot === it.slot && Math.abs((L.it.rarity || 0) - (it.rarity || 0)) <= 1;
  });
}
function suggestPrice(it) {
  var base = itemPriceScore(it);
  var sim = similarListings(it);
  if (!sim.length) return base;
  var avg = sim.reduce(function (n, L) { return n + (L.price || 0); }, 0) / sim.length;
  return Math.max(1, Math.round(base * 0.55 + avg * 0.45));
}
function priceVerdict(it, price) {
  var sug = suggestPrice(it);
  if (price < sug * 0.8) return "billig";
  if (price > sug * 1.25) return "dyr";
  return "rimlig";
}
function listingHtml(L) {
  var it = L.it;
  return "<b style='color:" + RARITY[it.rarity].col + "'>" + it.name + "</b> · " + RARITY[it.rarity].name + " · " + slotName(it.slot) + itemHtml(it) +
    "<small>Pris: " + L.price + " " + MATS[L.cur] + " · " + priceVerdict(it, L.price) + " jämfört med liknande gear</small><br><small>" + (L.mine ? "Din listning" : L.seller + " · lokal exempellistning, ingen riktig spelare") + "</small>";
}
function buyListing(L) {
  if (L.sold) return;
  if ((S.mats[L.cur] || 0) < L.price) { toast("Du har inte " + L.price + " " + MATS[L.cur] + ". Material tjänas i spelet."); return; }
  S.mats[L.cur] -= L.price;
  L.sold = true;
  addToInv(L.it);
  save(); toast("Köpte " + L.it.name); showMarket();
}
function showMarket() {
  stopFlight();
  root.innerHTML = "";
  root.appendChild(topbar("Marknad", showHub));
  var p = el("div", "rpg-panel");
  p.appendChild(el("div", "rpg-card", "<b>Handel som i Path of Exile · lokal prototyp</b><br><small>Priser betalas i intjänat material. Inga riktiga pengar, inga Coins och inga Guldfjädrar. Exempellistningarna är lokala, det finns ingen server och inga riktiga andra spelare.</small><br><small>" + matsLine() + "</small>"));
  var tabs = el("div", "rpg-skillrow");
  [["browse", "Sök och köp"], ["sell", "Lägg ut gear"]].forEach(function (t) {
    var b = el("button", "rpg-btn" + (MK.tab === t[0] ? " primary" : ""), t[1]); b.type = "button";
    b.addEventListener("click", function () { MK.tab = t[0]; showMarket(); });
    tabs.appendChild(b);
  });
  p.appendChild(tabs);
  if (MK.tab === "browse") {
    var f = el("div", "rpg-card");
    var inp = el("input", "rpg-input"); inp.type = "search"; inp.placeholder = "Sök namn eller affix"; inp.value = MK.q; inp.id = "mkQ";
    inp.addEventListener("input", function () { MK.q = inp.value; renderResults(); });
    f.appendChild(inp);
    var grid = el("div", "rpg-filters");
    function sel(id, label, opts, val) {
      var w = el("label", "rpg-fl", "<small>" + label + "</small>");
      var s = el("select", "rpg-input"); s.id = id;
      opts.forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; if (String(o[0]) === String(val)) op.selected = true; s.appendChild(op); });
      w.appendChild(s); grid.appendChild(w); return s;
    }
    var sSlot = sel("mkSlot", "Plats", [["", "Alla platser"]].concat(SLOTS.map(function (s) { return [s.id, s.name]; })), MK.slot);
    var sRar = sel("mkRar", "Raritet", [["", "Alla rariteter"]].concat(RARITY.map(function (r, i) { return [i, r.name]; }).filter(function (x) { return x[0] !== 3 && x[0] !== 4; })), MK.rarity);
    var sPre = sel("mkPre", "Prefix", [["", "Alla prefix"]].concat(AFFIXES.filter(function (a) { return a.k === "p"; }).map(function (a) { return [a.id, affixName(a.id)]; })), MK.prefix);
    var sSuf = sel("mkSuf", "Suffix", [["", "Alla suffix"]].concat(AFFIXES.filter(function (a) { return a.k === "s"; }).map(function (a) { return [a.id, affixName(a.id)]; })), MK.suffix);
    sSlot.addEventListener("change", function () { MK.slot = sSlot.value; renderResults(); });
    sRar.addEventListener("change", function () { MK.rarity = sRar.value; renderResults(); });
    sPre.addEventListener("change", function () { MK.prefix = sPre.value; renderResults(); });
    sSuf.addEventListener("change", function () { MK.suffix = sSuf.value; renderResults(); });
    f.appendChild(grid);
    p.appendChild(f);
    var res = el("div", ""); res.id = "mkResults";
    p.appendChild(res);
  } else {
    var sc = el("div", "rpg-card");
    sc.appendChild(el("div", "", "<b>Lägg ut eget gear</b><br><small>Välj ett föremål i väskan, sätt pris i ett material och lägg ut det. Utrustat gear måste tas av först.</small>"));
    if (!S.inv.length) sc.appendChild(el("small", "", "Väskan är tom."));
    S.inv.forEach(function (it) {
      var b = el("button", "rpg-item"); b.type = "button";
      b.style.borderColor = RARITY[it.rarity].col;
      if (MK.sell === it.uid) b.style.boxShadow = "0 0 0 2px #E8C36A inset";
      b.innerHTML = "<b style='color:" + RARITY[it.rarity].col + "'>" + it.name + "</b> · " + RARITY[it.rarity].name + " · " + slotName(it.slot);
      b.addEventListener("click", function () { MK.sell = it.uid; showMarket(); });
      sc.appendChild(b);
    });
    var chosen = S.inv.filter(function (it) { return it.uid === MK.sell; })[0];
    if (chosen) {
      var row = el("div", "rpg-filters");
      var cs = el("select", "rpg-input"); cs.id = "mkCur";
      Object.keys(MATS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = MATS[k]; if (k === MK.cur) o.selected = true; cs.appendChild(o); });
      cs.addEventListener("change", function () { MK.cur = cs.value; });
      var pr = el("input", "rpg-input"); pr.type = "number"; pr.min = "1"; pr.max = "999"; pr.value = String(MK.price); pr.id = "mkPrice";
      pr.addEventListener("input", function () { MK.price = Math.max(1, Math.min(999, Math.floor(+pr.value || 1))); });
      row.appendChild(cs); row.appendChild(pr);
      sc.appendChild(row);
      var sug = suggestPrice(chosen);
      var hint = el("small", "", "Prisförslag: " + sug + " " + MATS[MK.cur] + ". Ditt pris är " + priceVerdict(chosen, MK.price) + " jämfört med liknande lokala listningar.");
      sc.appendChild(hint);
      var use = el("button", "rpg-btn", "Använd prisförslag"); use.type = "button"; use.style.marginTop = "6px";
      use.addEventListener("click", function () { MK.price = sug; showMarket(); });
      sc.appendChild(use);
      var lb = el("button", "rpg-btn primary", "Lägg ut"); lb.type = "button"; lb.style.marginTop = "8px"; lb.id = "mkList";
      lb.addEventListener("click", function () {
        var idx = S.inv.indexOf(chosen); if (idx < 0) return;
        S.inv.splice(idx, 1);
        S.listed.push({ id: "mine" + Date.now(), it: chosen, cur: MK.cur, price: MK.price, mine: true, sold: false });
        MK.sell = null; save(); toast("Utlagt: " + chosen.name); showMarket();
      });
      sc.appendChild(lb);
    }
    p.appendChild(sc);
    var mine = el("div", "rpg-card");
    mine.appendChild(el("div", "", "<b>Dina listningar</b> <small>(" + S.listed.length + ")</small>"));
    if (!S.listed.length) mine.appendChild(el("small", "", "Du har inget utlagt."));
    S.listed.forEach(function (L, i) {
      var d = el("div", "rpg-eq"); d.innerHTML = listingHtml(L);
      if (L.sold) d.innerHTML += "<br><small>Såld. Hämta betalningen.</small>";
      var b = el("button", "rpg-btn", L.sold ? "Hämta " + L.price + " " + MATS[L.cur] : "Ta tillbaka"); b.type = "button"; b.style.marginTop = "6px";
      b.addEventListener("click", function () {
        if (L.sold) S.mats[L.cur] += L.price; else addToInv(L.it);
        S.listed.splice(i, 1); save(); showMarket();
      });
      d.appendChild(b);
      // lokal simulering: en lokal exempelköpare kan köpa din listning
      if (!L.sold) {
        var sb = el("button", "rpg-btn", "Simulera lokal köpare"); sb.type = "button"; sb.style.margin = "6px 0 0 6px";
        sb.addEventListener("click", function () { L.sold = true; save(); toast("Lokal exempelköpare köpte " + L.it.name); showMarket(); });
        d.appendChild(sb);
      }
      mine.appendChild(d);
    });
    p.appendChild(mine);
  }
  root.appendChild(p);
  if (MK.tab === "browse") renderResults();
}
function renderResults() {
  var res = document.getElementById("mkResults"); if (!res) return;
  res.innerHTML = "";
  var all = marketExamples().filter(function (L) { return !L.sold; }).concat(S.listed.filter(function (L) { return !L.sold; }));
  var hits = all.filter(marketMatch);
  res.appendChild(el("div", "", "<small>" + hits.length + " listningar</small>"));
  if (!hits.length) res.appendChild(el("div", "rpg-card", "<small>Inga listningar matchar filtret.</small>"));
  hits.forEach(function (L) {
    var d = el("div", "rpg-card rpg-listing");
    d.style.borderColor = RARITY[L.it.rarity].col;
    d.innerHTML = listingHtml(L);
    if (L.mine) d.appendChild(el("small", "", "Det här är din egen listning."));
    else {
      var b = el("button", "rpg-btn primary", "Köp för " + L.price + " " + MATS[L.cur]); b.type = "button"; b.style.marginTop = "6px";
      b.addEventListener("click", function () { buyListing(L); });
      d.appendChild(b);
    }
    res.appendChild(d);
  });
}

function api() {
  return {
    state: function () { return S; },
    tree: function () { var T = buildTree(); return { nodes: T.nodes.length, edges: T.edges.length, starts: Object.keys(T.starts).map(function (k) { return T.starts[k].name; }), data: T }; },
    view: function () { return F ? "flight" : "ui"; },
    open: openProto,
    choose: chooseClass,
    flight: startFlight,
    char: showChar,
    treeView: function () { showTree(false); },
    asc: function () { showTree(true); },
    giveLoot: function () { for (var i = 0; i < 6; i++) addToInv(rollItem(SLOTS[i % 8].id, 0.6, i % 2 ? "fire" : "elec")); save(); },
    skills: function () { showSkills(); },
    gems: SK,
    profile: function (a, sups) { return skillProfile(a, sups || activeSupports(a)); },
    link: linkSupport,
    compat: compatReason,
    slots: supportSlots,
    roll: rollItem,
    flightState: function () { return F ? { shots: F.shots.length, mobs: F.mobs.map(function (m) { return { hp: m.hp, x: m.x, y: m.y, slow: m.slow, mark: m.mark, role: m.role.id }; }), energy: F.energy, bubble: F.bubble, dash: F.dash, birdY: F.birdY, active: SK().active, sups: activeSupports(SK().active), hits: F.hitsLanded || 0, fx: F.fx.length, dmg: Math.round(F.dmgDealt || 0), kills: F.killsRun, casts: F.casts || 0, maxShots: F.maxShots || 0, knockSeen: F.knockSeen || 0, returns: F.returns || 0, hp: F.hp, dead: F.dead, boss: !!(F.boss && !F.boss.dead), bossDead: !!(F.boss && F.boss.dead), bossHp: F.boss ? F.boss.hp : null, haz: (F.haz || []).map(function (h) { return { y: h.y, h: h.h, state: h.state, vy: h.vy || 0 }; }), poison: F.poison || 0, frost: F.frost || 0, eshots: (F.eshots || []).map(function (s) { return { x: s.x, y: s.y }; }), booms: (F.booms || []).map(function (b) { return { x: b.x, y: b.y, t: b.t }; }), simT: Math.round(F.t * 10) / 10, autoBubble: F.autoBubble || 0, autoDash: F.autoDash || 0, roles: F.mobs.map(function (m) { return m.role.id; }) } : null; },
    joy: function (v) { if (F) { F.joy = v; F.joyOn = v !== 0; } },
    fire: function (down) { if (!F) return; if (down) { F.fireHeld = true; F.fireTap = true; } else { if (F.fireHeld) F.fireRelease = true; F.fireHeld = false; } },
    debugSpawn: function (id, opt) { if (F) return spawnMob(id, opt || {}); },
    clearMobs: function () { if (F) { F.mobs.slice().forEach(function (m) { if (!m.boss) removeMob(m); }); F.spawnT = 999; } },
    testBoss: function () { if (F && !F.bossSpawned) { F.killsRun = BOSS_AT; spawnBoss(); } },
    setLevel: function (lv) { S.level = Math.max(1, Math.min(LEVEL_CAP, lv)); S.xp = 0; save(); },
    xpNeed: xpNeed,
    points: function () { return { total: pointsTotal(), left: pointsLeft(), line: levelLine() }; }
  };
}

function boot() {
  css();
  ensureEntry();
  setInterval(ensureEntry, 700);
  if (/[?&]rpg=1/.test(location.search)) setTimeout(openProto, 400);
  window.__rpg = api();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
