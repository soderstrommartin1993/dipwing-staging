/* ============================================================
   DIPWING — src/gaps-mirror.js
   Redundant local backup: every pfb_* key is mirrored into
   IndexedDB. No network, no account. Restore is NEVER automatic
   (tests clear localStorage; auto-restore would leak state).
   The player can restore from Settings if the live save is gone.
   ============================================================ */
(function () {
"use strict";
const DB = "dipwing-gaps-mirror-v1", STORE = "keys", SNAP = "snapshot";
const PREFIX = "pfb_";
let dbp = null, timer = 0;

function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { resolve(null); return; }
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
  return dbp;
}

function collect() {
  const keys = {};
  try {
    const all = (window.SafeStorage && SafeStorage.keys && SafeStorage.keys()) || [];
    for (const k of all) {
      if (!k || k.indexOf(PREFIX) !== 0) continue;
      if (/import_undo|premigration|save_v2_corrupt_/.test(k)) continue;
      const v = SafeStorage.get(k);
      if (v != null) keys[k] = v;
    }
  } catch (e) {}
  return { v: 1, at: Date.now(), keys };
}

function progressScore(raw) {
  try {
    const d = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!d || typeof d !== "object") return 0;
    let n = (d.feathers | 0) + (d.coins | 0);
    n += (d.unlocked | 0);
    n += (d.endlessBest | 0);
    if (d.cleared && typeof d.cleared === "object") n += Object.keys(d.cleared).length * 20;
    if (d.best && typeof d.best === "object") n += Object.keys(d.best).length * 5;
    if (d.medals && typeof d.medals === "object") n += Object.keys(d.medals).length * 5;
    return n;
  } catch (e) { return 0; }
}
function snapHasProgress(snap) {
  if (!snap || !snap.keys || !snap.keys.pfb_save_v2) return false;
  return progressScore(snap.keys.pfb_save_v2) > 1; /* unlocked=1, feathers=0 is a fresh default */
}
function liveIsFresh() {
  try {
    const v = window.SafeStorage && SafeStorage.get("pfb_save_v2");
    if (!v) return true;
    const d = typeof v === "string" ? JSON.parse(v) : v;
    if (!d || typeof d !== "object") return true;
    if ((d.feathers | 0) > 0) return false;
    if ((d.coins | 0) > 0) return false;
    if ((d.unlocked | 0) > 1) return false;
    if ((d.endlessBest | 0) > 0) return false;
    if (d.cleared && typeof d.cleared === "object" && Object.keys(d.cleared).length) return false;
    return true;
  } catch (e) { return true; }
}

function tx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    if (!db) { resolve(null); return; }
    try {
      const t = db.transaction(STORE, mode);
      const s = t.objectStore(STORE);
      const req = fn(s);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
}

const api = {
  supported() { try { return typeof indexedDB !== "undefined"; } catch (e) { return false; } },
  async snapshot() {
    const db = await openDb();
    if (!db) return { ok: false, reason: "idb" };
    const snap = collect();
    const existing = await api.read();
    if (existing && existing.keys && existing.keys.pfb_save_v2) {
      const prev = progressScore(existing.keys.pfb_save_v2);
      const next = progressScore(snap.keys && snap.keys.pfb_save_v2);
      if (prev > next) {
        return { ok: true, skipped: "keep-backup", count: Object.keys(existing.keys).length, at: existing.at };
      }
    }
    const ok = await tx(db, "readwrite", s => s.put(snap, SNAP));
    return { ok: true, count: Object.keys(snap.keys).length, at: snap.at, wrote: ok !== undefined };
  },
  schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; api.snapshot(); }, 400);
  },
  async read() {
    const db = await openDb();
    if (!db) return null;
    const snap = await tx(db, "readonly", s => s.get(SNAP));
    if (!snap || snap.v !== 1 || !snap.keys) return null;
    return snap;
  },
  liveEmpty() {
    try {
      const v = window.SafeStorage && SafeStorage.get("pfb_save_v2");
      return !v;
    } catch (e) { return true; }
  },
  liveIsFresh, snapHasProgress, progressScore,
  async pending() {
    const snap = await api.read();
    if (!snap || !snap.keys || !snap.keys.pfb_save_v2) return null;
    if (!snapHasProgress(snap)) return null;
    if (api.liveEmpty()) return snap;
    let liveRaw = null;
    try { liveRaw = window.SafeStorage && SafeStorage.get("pfb_save_v2"); } catch (e) {}
    const liveScore = progressScore(liveRaw);
    const snapScore = progressScore(snap.keys.pfb_save_v2);
    if (snapScore > liveScore && (liveIsFresh() || liveScore <= 2)) return snap;
    return null;
  },
  async restore() {
    const snap = await api.read();
    if (!snap || !snap.keys) return { ok: false, reason: "empty" };
    let n = 0;
    try {
      for (const k of Object.keys(snap.keys)) {
        if (k.indexOf(PREFIX) !== 0) continue;
        SafeStorage.set(k, snap.keys[k]);
        n++;
      }
    } catch (e) { return { ok: false, reason: "write" }; }
    return { ok: true, count: n, at: snap.at };
  },
  async clear() {
    const db = await openDb();
    if (!db) return { ok: false };
    await tx(db, "readwrite", s => s.delete(SNAP));
    return { ok: true };
  }
};

function hookStorage() {
  const S = window.SafeStorage;
  if (!S || S.__gapsMirrorHooked) return;
  const orig = S.set.bind(S);
  S.set = function (k, v) {
    const r = orig(k, v);
    try { if (String(k).indexOf(PREFIX) === 0) api.schedule(); } catch (e) {}
    return r;
  };
  S.__gapsMirrorHooked = true;
}

try { hookStorage(); } catch (e) {}
window.GapsMirror = api;
})();
