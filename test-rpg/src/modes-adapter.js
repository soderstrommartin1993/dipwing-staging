/* ============================================================
   DIPWING — src/modes-adapter.js · topplisteadapter (Martin t330u, t358u). Laddas bara med ?modes=1.
   ETT gränssnitt, tre sätt att bygga det – spelet pratar bara med adaptern, aldrig direkt med en server:
     local     lokal tavla på enheten (egen sparfil, ingen nätverkstrafik). Alltid på.
     mockHttp  lokal testserver (bara 127.0.0.1/localhost, tools/modes/mock-server.mjs). Används för tester och förhandsvisning.
     server    RIKTIG server – AV i denna fas. Kräver Martins kostnadsgodkännande; skapas bara av createServerAdapter() när
               en https-adress uttryckligen är godkänd. Samma kontrakt (REST nedan) så spelet inte byggs om.
   Kontrakt "dipwing-leaderboard-v1" (alla metoder async, kastar aldrig – svarar { ok:false, why }):
     submit(log, verdict)            → { ok, key, better, entry, why? }      inputlogg; servern spelar upp loggen själv och räknar om poängen
     submitJourney(chain, verdict)   → { ok, passed, why? }                  Hardcore-resans bankedja (en verifierad logg per bana)
     top(key, scope, {me,friends,n}) → { ok, rows, source }                  scope: friends | se | world
     config()                        → vitlistad fjärrkonfig eller null     (eventrotation, tavlor på/av, nyheter – aldrig fysik)
   REST (server/mock): POST /v1/submit · POST /v1/journey · GET /v1/board?key&scope&friends&me · GET /v1/config · GET /v1/health
   ============================================================ */
(function (root) {
"use strict";
const CONTRACT = "dipwing-leaderboard-v1";
const LOCAL_HOST = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
const fail = why => ({ ok: false, why });

/* Lokal tavla. store = { load(): dump, save(dump) }. Loggen är redan omspelad på enheten (verdict.ok) men får ändå inte vara nonsens. */
function createLocalAdapter(C, store, o) {
  const op = o || {};
  const board = () => { const B = C.makeBoard(); B.load(store.load() || {}); return B; };
  return {
    id: "local", kind: "local", contract: CONTRACT,
    async submit(log, verdict, ctx) {
      try {
        if (!verdict || !verdict.ok) return fail(["replay"]);
        const now = (ctx && ctx.now) || Date.now(), s = C.sanityContext(log, now, { allowLocalOnly: true, maxAgeMs: 60 * 60e3 });
        if (!s.ok) return fail(s.why);
        const key = C.boardKey({ board: log.board, day: C.runDay(log), level: log.spec.level, tier: log.spec.tier, team: log.team === "team" ? "team" : "solo" });
        const B = board(), entry = { player: log.player, name: String(log.name || "Du").slice(0, 16), country: log.country === "SE" ? "SE" : "XX", passed: verdict.passed | 0, points: verdict.points | 0, cleared: !!log.cleared, at: now, verified: true, src: "local" };
        const better = B.add(key, entry); store.save(B.dump()); return { ok: true, key, better, entry };
      } catch (e) { return fail(["error"]); }
    },
    async submitJourney(chain, verdict, ctx) {
      try {
        const now = (ctx && ctx.now) || Date.now(), s = C.sanityChain(chain, now, { olderMaxAgeMs: Infinity, lastMaxAgeMs: 60 * 60e3 }); if (!s.ok) return fail(s.why);
        const last = chain[chain.length - 1], key = C.boardKey({ board: "hardcore", day: C.runDay(last), team: "solo" });
        const B = board(), entry = { player: last.player, name: String(last.name || "Du").slice(0, 16), country: "SE", passed: s.passed, points: s.passed * 10, cleared: false, at: now, verified: true, src: "local" };
        const better = B.add(key, entry); store.save(B.dump()); return { ok: true, key, better, entry, passed: s.passed };
      } catch (e) { return fail(["error"]); }
    },
    async top(key, scope, opts) { try { return { ok: true, rows: board().top(key, scope, opts), source: "local" }; } catch (e) { return fail(["error"]); } },
    async config() { return null; },
    dump: () => (store.load() || {}), addRows(key, rows) { const B = board(); for (const r of rows) B.add(key, r); store.save(B.dump()); }
  };
}

/* HTTP-adapter. base måste vara lokal testserver (127.0.0.1/localhost) om inte allowRemote uttryckligen anges av createServerAdapter. */
function createHttpAdapter(C, base, o) {
  const op = o || {}, f = op.fetch || (typeof fetch === "function" ? fetch.bind(root) : null);
  if (!op.allowRemote && !LOCAL_HOST.test(String(base))) throw new Error("adapter: bara lokal testserver tillåts i den här fasen");
  const call = async (path, init) => {
    if (!f) return fail(["no-fetch"]);
    try { const r = await f(base + path, init); if (!r.ok && r.status >= 500) return fail(["server-" + r.status]); return await r.json(); } catch (e) { return fail(["network"]); }
  };
  const post = (path, body) => call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return {
    id: op.id || "mock-http", kind: op.kind || "mock-http", contract: CONTRACT, base,
    submit: log => post("/v1/submit", log),
    submitJourney: chain => post("/v1/journey", { v: 1, fmt: "dipwing-journey", chain }),
    async top(key, scope, opts) {
      const o2 = opts || {}, q = new URLSearchParams({ key, scope, me: o2.me || "", friends: (o2.friends || []).join(",") });
      const r = await call("/v1/board?" + q.toString()); return r && r.ok ? { ok: true, rows: r.rows || [], source: op.id || "mock-http" } : fail((r && r.why) || ["network"]);
    },
    async config() { const r = await call("/v1/config"); return r && r.v === 1 ? r : null; }
  };
}

/* Riktig server: AV. Anropas först när Martin godkänt kostnaden; kräver https och explicit godkännande-token från byggkonfig, aldrig hårdkodad här. */
function createServerAdapter(C, cfg) {
  if (!cfg || cfg.approvedByOwner !== true || !/^https:\/\//.test(String(cfg.base || ""))) throw new Error("server-adapter: inte godkänd (kostnadsbeslut saknas)");
  return createHttpAdapter(C, cfg.base.replace(/\/$/, ""), { allowRemote: true, id: "server", kind: "server" });
}

/* Samlad tavla: lokal är alltid sanning för "mina" rundor, fjärr (mock/server) för vänner/land/värld. Faller tillbaka på lokal utan fel. */
function createBoards(C, local, remote) {
  return {
    local, remote: remote || null,
    async submit(log, verdict) {
      const l = await local.submit(log, verdict); let r = null;
      if (remote && l.ok && C.BOARDS.find(b => b.id === log.board && !b.localOnly)) r = await remote.submit(log, verdict);
      return { local: l, remote: r };
    },
    async submitJourney(chain, verdict) {
      const l = await local.submitJourney(chain, verdict); const r = remote && l.ok ? await remote.submitJourney(chain, verdict) : null; return { local: l, remote: r };
    },
    async top(key, scope, opts) {
      const lb = C.BOARDS.find(b => key.startsWith(b.id + ":")), localOnly = lb && lb.localOnly;
      if (remote && !localOnly) { const r = await remote.top(key, scope, opts); if (r.ok) return Object.assign({ remoteOk: true }, r); }
      const l = await local.top(key, scope, opts); return Object.assign({ remoteOk: false, localOnly: !!localOnly, reason: remote && !localOnly ? "remote-unreachable" : null }, l);
    },
    async config() { return remote ? remote.config() : null; }
  };
}

root.DWModesAdapter = { CONTRACT, createLocalAdapter, createHttpAdapter, createServerAdapter, createBoards, LOCAL_HOST };
if (typeof module === "object" && module.exports) module.exports = root.DWModesAdapter;
})(typeof window !== "undefined" ? window : globalThis);
