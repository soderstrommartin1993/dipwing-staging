/* Dipwing — src/pet-equip.js
   Versioned reader/writer for pfb_pet_equipped_v1. Loaded only with the kryp/pets test flags
   (see 72-render3d.js). The Ateljé picker is the ONLY caller of write(); the in-flight pet
   (r3d-kryp.js) and this module's read() never write the key.
   Martin t363u: Kryp are eaten/collected, never pets. The pet roster is non-insect:
   Seglarunge (free, default), Ugglunge (Skymning world album), Molntuss (Sommaräng world album).
   Albums are unbuilt, so album pets stay locked unless the test-unlock overlay is on. No purchases, no prices.
   Migration: a save that still holds an old insect id (nyckelpiga/eldfluga/fjaril) reads as Seglarunge.
   read() never rewrites it; the picker stays the only writer. */
(function (root) {
  "use strict";
  const KEY = "pfb_pet_equipped_v1";
  const VER = 1;
  const IDS = ["seglarunge", "ugglunge", "molntuss"];
  const STARTER = "seglarunge";
  const EARN = {
    seglarunge: { free: true, how: "pet_seglarunge_earn" },
    ugglunge: { album: "sunset", how: "pet_ugglunge_earn" },
    molntuss: { album: "meadow", how: "pet_molntuss_earn" }
  };
  const LEGACY_INSECT = ["nyckelpiga", "eldfluga", "fjaril"]; // removed from the roster (t363u) -> Seglarunge

  function validId(id) { return id === null || IDS.indexOf(id) !== -1; }

  function parse(raw) {
    if (raw == null || raw === "") return { id: STARTER, source: "default" };
    if (raw === "none") return { id: null, source: "legacy" };
    if (IDS.indexOf(raw) !== -1) return { id: raw, source: "legacy" };
    if (LEGACY_INSECT.indexOf(raw) !== -1) return { id: STARTER, source: "migrated" };
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== "object" || o.v !== VER) return { id: STARTER, source: "default" };
      if (o.id === null) return { id: null, source: "v1", rec: o };
      if (IDS.indexOf(o.id) !== -1) return { id: o.id, source: "v1", rec: o };
      if (LEGACY_INSECT.indexOf(o.id) !== -1) return { id: STARTER, source: "migrated", rec: o };
    } catch (e) {}
    return { id: STARTER, source: "default" };
  }

  function store(ls) {
    if (ls) return ls;
    try { return root.localStorage; } catch (e) { return null; }
  }

  function read(ls) {
    let raw = null;
    try {
      const s = store(ls);
      raw = s ? s.getItem(KEY) : null;
    } catch (e) { return { id: STARTER, source: "blocked" }; }
    return parse(raw);
  }

  /* Picker only. id = one of IDS, or null for "Inget husdjur". Never writes invalid data. */
  function write(id, ls) {
    if (!validId(id)) return { ok: false, reason: "invalid" };
    const rec = { v: VER, id: id, at: Date.now() };
    try {
      const s = store(ls);
      if (!s) return { ok: false, reason: "storage" };
      s.setItem(KEY, JSON.stringify(rec));
      return { ok: true, rec: rec };
    } catch (e) { return { ok: false, reason: "storage" }; }
  }

  function testUnlockOn() {
    try {
      if (root.DW_TEST_UNLOCK) return true;
      const q = root.location && root.location.search || "";
      return /[?&](unlockall=1|testunlock=1)\b/.test(q);
    } catch (e) { return false; }
  }

  const ALBUM_GOALS = {
    meadow: { species: "gnat", count: 25, golden: 1, sv: "Knott", en: "Gnats", worldSv: "Sommaräng", worldEn: "Meadow" },
    sunset: { species: "neon-midge", count: 25, golden: 1, sv: "Neonmygg", en: "Neon midges", worldSv: "Solnedgång", worldEn: "Sunset" }
  };

  function readCreepCollection() {
    try {
      if (root.Creeps && typeof root.Creeps.collection === "function") return root.Creeps.collection();
    } catch (e) {}
    try {
      const raw = root.SafeStorage ? root.SafeStorage.get("pfb_creeps_collection_v1") : (root.localStorage && root.localStorage.getItem("pfb_creeps_collection_v1"));
      if (raw) {
        const p = JSON.parse(raw);
        if (p && p.v === 1 && typeof p === "object") return p;
      }
    } catch (e) {}
    return null;
  }

  function albumProgressForWorld(world) {
    const g = ALBUM_GOALS[world];
    if (!g) return null;
    const col = readCreepCollection();
    const count = Math.max(0, Math.floor(Number(col && col.bySpecies && col.bySpecies[g.species]) || 0));
    const golden = Math.max(0, Math.floor(Number(col && col.goldenBySpecies && col.goldenBySpecies[g.species]) || 0));
    const leftCount = Math.max(0, g.count - count);
    const leftGolden = Math.max(0, g.golden - golden);
    const complete = leftCount === 0 && leftGolden === 0;
    const partsSv = [], partsEn = [];
    if (leftCount > 0) { partsSv.push(leftCount + " " + g.sv); partsEn.push(leftCount + " " + g.en); }
    if (leftGolden > 0) { partsSv.push(leftGolden + " gyllene"); partsEn.push(leftGolden + " golden"); }
    const textSv = complete
      ? (g.worldSv + "s kryp-album klart!")
      : (g.worldSv + "s kryp-album: " + count + "/" + g.count + " " + g.sv + ", " + golden + "/" + g.golden + " gyllene (" + partsSv.join(" + ") + " kvar)");
    const textEn = complete
      ? (g.worldEn + " critter album complete!")
      : (g.worldEn + " critter album: " + count + "/" + g.count + " " + g.en + ", " + golden + "/" + g.golden + " golden (" + partsEn.join(" + ") + " left)");
    return { world, species: g.species, count, targetCount: g.count, golden, targetGolden: g.golden, leftCount, leftGolden, complete, textSv, textEn };
  }

  function albumProgress(id) {
    const how = EARN[id];
    return (how && how.album) ? albumProgressForWorld(how.album) : null;
  }

  function albumComplete(world) {
    const p = albumProgressForWorld(world);
    return !!(p && p.complete);
  }

  function isUnlocked(id) {
    if (id == null) return true;
    if (IDS.indexOf(id) === -1) return false;
    if (id === STARTER || (EARN[id] && EARN[id].free)) return true;
    if (testUnlockOn()) return true;
    const how = EARN[id];
    if (how && how.album && albumComplete(how.album)) return true;
    return false;
  }

  const api = { KEY: KEY, VER: VER, IDS: IDS, STARTER: STARTER, EARN: EARN, ALBUM_GOALS: ALBUM_GOALS, albumProgress: albumProgress, parse: parse, read: read, write: write, isUnlocked: isUnlocked, validId: validId, testUnlockOn: testUnlockOn };
  root.PetEquip = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
