/* ============================================================
   DIPWING — src/modes-room.js · duo-lobby: rumskod + signalering utan egen server (Martin pt365u). Laddas bara med ?modes=1.
   Rum = en kort kod (4 tecken). Värden registrerar "dwr-KOD" hos en GRATIS publik signaleringstjänst (PeerJS Cloud, 0.peerjs.com);
   gästen skickar ett vanligt WebRTC-erbjudande (OFFER) till "dwr-KOD", värden svarar (ANSWER) och ICE-kandidater byts (CANDIDATE).
   Genom tjänsten passerar BARA den anslutningsdatan (SDP + ICE med IP-adresser, kort rumskod, slumpade id:n). Allt annat – namn, redo,
   klocksynk, spökets läge, start – går direkt telefon↔telefon över WebRTC-datakanaler. PeerJS Cloud validerar meddelandena (de måste vara
   riktiga OFFER/ANSWER/CANDIDATE-former) och ska inte användas som spelrelä, därför är RELÄ-läget AV som standard och finns bara för en egen
   server (DW_ROOM_CFG.relay=true, url=…). Allt ligger bakom adaptrar: PeerSignal (signalering) och RoomLink (transport, samma gränssnitt som
   modes-net Transport). Egen server: sätt DW_ROOM_CFG.url (peerjs-server-protokollet) eller skriv en ny signalerings-klass. Inga hemligheter i koden.
   ============================================================ */
(function () {
"use strict";
const N = window.DWModesNet;
const DEFAULTS = { url: "wss://0.peerjs.com/peerjs", key: "peerjs", stun: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"],
  rtc: true, relay: false, openMs: 8000, joinMs: 12000, rtcMs: 12000, idleMs: 15 * 60 * 1000, lat: null, codeLen: 4 };
function cfgNow(extra) {
  const c = Object.assign({}, DEFAULTS, window.DW_ROOM_CFG || {}, extra || {});
  try { const q = new URLSearchParams(location.search); if (q.get("rtc") === "0") c.rtc = false; if (q.get("relay") === "0") c.relay = false; if (q.get("stun") === "0") c.stun = []; } catch (e) {}
  return c;
}
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // utan I L O 0 1 (förväxlas)
const RE_CODE = /^[A-HJKMNP-Z2-9]{4,5}$/;
function rnd(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
function newCode(len) { const a = rnd(len || 4); let s = ""; for (let i = 0; i < a.length; i++) s += ALPHA[a[i] % ALPHA.length]; return s; }
function randId(prefix, len) { const a = rnd(len || 10); let s = prefix; for (let i = 0; i < a.length; i++) s += "abcdefghijklmnopqrstuvwxyz0123456789"[a[i] % 36]; return s; }
function normCode(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/0/g, "O").replace(/1/g, "I"); } // 0/1 finns inte i alfabetet ⇒ ger ogiltig kod med tydligt fel
function validCode(s) { return RE_CODE.test(s); }
function mkErr(code, msg) { const e = new Error(msg || code); e.code = code; return e; }
const ERR_SV = {
  signal: "Kunde inte nå anslutningstjänsten. Kolla att du har internet – eller koppla ihop med QR på samma wifi.",
  nohost: code => "Hittade inget rum med koden " + code + ". Kolla koden, eller be kompisen skapa ett nytt rum.",
  full: "Rummet är redan fullt.", timeout: "Ingen svarade i tid. Försök igen.",
  rtc: "Det gick inte att koppla ihop era enheter (nätverken släpper inte igenom direktkontakt). Prova samma wifi, eller koppla ihop med QR.",
  badcode: "Koden ska vara 4 tecken (bokstäver och siffror utan 0, 1, O, I, L).", idle: "Rummet stängdes eftersom ingen gick med. Skapa ett nytt.", lostsignal: "Anslutningen till tjänsten bröts. Skapa rummet igen."
};
function errText(e, code) { const k = e && e.code || "signal", v = ERR_SV[k] || ERR_SV.signal; return typeof v === "function" ? v(code || "") : v; }

/* ---------- Signalering: PeerJS-serverns protokoll (öppen källkod, MIT) rakt över WebSocket – inget bibliotek behövs ---------- */
class PeerSignal {
  constructor(cfg) { this.cfg = cfg; this.ws = null; this.id = null; this.token = null; this.onmessage = null; this.onclose = null; this.opened = false; this.closed = false; this.hb = null; }
  open(id, token) {
    this.id = id; this.token = token || randId("", 16); this.opened = false;
    return new Promise((res, rej) => {
      let done = false; const fin = (e, v) => { if (done) return; done = true; clearTimeout(to); e ? rej(e) : res(v); };
      const to = setTimeout(() => { try { ws && ws.close(); } catch (e) {} fin(mkErr("signal", "timeout")); }, this.cfg.openMs);
      let ws; const q = "?key=" + encodeURIComponent(this.cfg.key) + "&id=" + encodeURIComponent(id) + "&token=" + encodeURIComponent(this.token);
      try { ws = new WebSocket(this.cfg.url + q); } catch (e) { return fin(mkErr("signal", e.message)); }
      this.ws = ws;
      ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m.type !== "string") return;
        if (m.type === "OPEN") { this.opened = true; this._hb(); return fin(null, true); }
        if (m.type === "ID-TAKEN") return fin(mkErr("idtaken"));
        if (m.type === "INVALID-KEY" || m.type === "ERROR") return fin(mkErr("signal", m.type));
        if (this.onmessage) try { this.onmessage(m); } catch (e) { console.warn("[room] handler", e); } };
      ws.onerror = () => {};
      ws.onclose = () => { clearInterval(this.hb); if (!this.opened) fin(mkErr("signal", "closed")); else if (!this.closed && ws === this.ws && this.onclose) this.onclose(); };
    });
  }
  _hb() { clearInterval(this.hb); this.hb = setInterval(() => { try { if (this.ws && this.ws.readyState === 1) this.ws.send('{"type":"HEARTBEAT"}'); } catch (e) {} }, 4000); }
  send(type, dst, payload) { try { if (!this.ws || this.ws.readyState !== 1) return false; this.ws.send(JSON.stringify({ type, dst, payload })); return true; } catch (e) { return false; } }
  async reopen(tries) { for (let i = 0; i < (tries || 3) && !this.closed; i++) { try { await this.open(this.id, this.token); return true; } catch (e) { await new Promise(r => setTimeout(r, 1000 * (i + 1))); } } return false; }
  get live() { return !!this.ws && this.ws.readyState === 1; }
  close() { this.closed = true; clearInterval(this.hb); try { this.ws && this.ws.close(); } catch (e) {} }
}

/* ---------- Meddelandeformer: PeerJS Cloud släpper bara igenom giltiga OFFER/ANSWER/CANDIDATE-former, så våra tillägg (kort id, flaggor) ligger i "metadata" ---------- */
const DUMMY_SDP = "v=0\r\n";
const mkOffer = (cid, sdp, md) => ({ sdp: sdp || { type: "offer", sdp: DUMMY_SDP }, type: "data", connectionId: cid, label: "dwroom", reliable: true, serialization: "none", browser: "chrome", metadata: Object.assign({ dw: 1 }, md) });
const mkAnswer = (cid, sdp, md) => ({ sdp: sdp || { type: "answer", sdp: DUMMY_SDP }, type: "data", connectionId: cid, browser: "chrome", metadata: Object.assign({ dw: 1 }, md) });
const mkIce = (cid, c) => ({ candidate: c, type: "data", connectionId: cid });
const mkData = (cid, m) => ({ candidate: { candidate: "", sdpMid: "0", sdpMLineIndex: 0 }, type: "data", connectionId: cid, metadata: { dw: 1, k: "d", m } }); // bara RELÄ-läge (egen server)
const sdpOk = s => !!s && typeof s.sdp === "string" && s.sdp.length > 20;

/* ---------- Länk: en parning värd↔gäst. WebRTC-datakanaler (rel + fast); reläläge bara om det slås på för en egen server ---------- */
class RoomLink extends N.Transport {
  constructor(o) {
    super(); this.sig = o.sig; this.dst = o.dst; this.role = o.role; this.cfg = o.cfg; this.ownSig = !!o.ownSig; this.cid = o.cid || "dwroom_" + randId("", 10);
    this.path = "none"; this.onpath = null; this.pc = null; this.ch = {}; this.icq = []; this.relayOK = false; this.lastRx = performance.now(); this.err = null; this.rl = false; this.lastAt = 0; this.wd = null;
  }
  _rtcUsable() { return !!this.cfg.rtc && typeof RTCPeerConnection === "function"; }
  _mkpc() {
    const ice = this.cfg.stun && this.cfg.stun.length ? [{ urls: this.cfg.stun }] : [];
    const pc = this.pc = new RTCPeerConnection({ iceServers: ice });
    pc.onicecandidate = e => { if (e.candidate) this.sig.send("CANDIDATE", this.dst, mkIce(this.cid, e.candidate.toJSON ? e.candidate.toJSON() : e.candidate)); };
    pc.onconnectionstatechange = () => { const s = pc.connectionState;
      if (s === "failed") { if (!this.relayOK) this._fail("rtc"); else this._pathTo(this.path === "rtc" ? "relay" : this.path); }
      else if (s === "disconnected") { if (this.state === "open" && !this.relayOK) this._set("unstable"); }
      else if (s === "connected" && this.state === "unstable") this._set("open"); };
    pc.ondatachannel = e => this._wire(e.channel);
    return pc;
  }
  _wire(ch) {
    this.ch[ch.label] = ch;
    ch.onopen = () => { if (this.ch.rel && this.ch.rel.readyState === "open" && this.ch.fast && this.ch.fast.readyState === "open") { this._pathTo("rtc"); if (this.state !== "open" && this.state !== "closed" && this.state !== "failed") this._open("rtc"); } };
    ch.onmessage = e => { let m = null; try { m = JSON.parse(e.data); } catch (er) {} if (m) this._rx(m); };
    ch.onclose = () => { if (this.path === "rtc") { if (this.relayOK) this._pathTo("relay"); else if (this.state !== "closed") this._fail("lost"); } };
  }
  _pathTo(p) { if (this.path === p) return; this.path = p; if (this.onpath) try { this.onpath(p); } catch (e) {} }
  _open(p) {
    if (this.state === "closed" || this.state === "failed") return; clearTimeout(this.rtcT); this.lastRx = performance.now();
    this._pathTo(p); if (this.state !== "open") this._set("open");
    clearInterval(this.wd); this.wd = setInterval(() => { // inga meddelanden alls ⇒ svag länk, sedan bruten (pingar går 1/s)
      if (this.state !== "open" && this.state !== "unstable") return; const age = performance.now() - this.lastRx;
      if (age > 16000) this._fail("lost"); else if (age > 5000 && this.state === "open") this._set("unstable"); }, 1000);
  }
  _fail(code) { if (this.state === "closed" || this.state === "failed") return; this.err = mkErr(code); clearTimeout(this.rtcT); clearInterval(this.wd); this._set(code === "lost" ? "closed" : "failed"); if (this._joinRej) { this._joinRej(this.err); this._joinRej = null; } this._teardown(); }
  _teardown() { try { for (const k in this.ch) this.ch[k].onclose = null; } catch (e) {} try { this.pc && this.pc.close(); } catch (e) {} }
  _rx(m) {
    if (m && m.dwBye === 1) { clearInterval(this.wd); this._set("closed"); this._teardown(); return; } // motparten lämnade
    this.lastRx = performance.now(); if (this.state === "unstable") this._set("open");
    const L = this.cfg.lat; if (!L) return this._emit(m); // fördröjningssimulering (bara tester: DW_ROOM_CFG.lat = {ms, jitter})
    const at = Math.max(this.lastAt, performance.now() + Math.max(0, L.ms + (Math.random() * 2 - 1) * (L.jitter || 0))); this.lastAt = at;
    setTimeout(() => this._emit(m), Math.max(0, at - performance.now()));
  }
  /* signalmeddelande från motparten via signaleringstjänsten */
  async _sig(type, p) {
    if (!p || typeof p !== "object" || p.connectionId !== this.cid) return; // annan/gammal parning – ignorera
    const md = p.metadata && p.metadata.dw === 1 ? p.metadata : {};
    try {
      if (type === "OFFER" && this.role === "host") await this._onJoin(p, md);
      else if (type === "ANSWER" && this.role === "guest") { if (md.full) { if (this._joinRej) { this._joinRej(mkErr("full")); this._joinRej = null; } } else if (md.fail) this._fail(md.fail); else await this._onJoined(p, md); }
      else if (type === "CANDIDATE") { if (md.k === "d") { if (this.relayOK) this._rx(md.m); }
        else if (p.candidate && p.candidate.candidate) { if (this.pc && this.pc.remoteDescription) { try { await this.pc.addIceCandidate(p.candidate); } catch (e) {} } else this.icq.push(p.candidate); } }
    } catch (e) { console.warn("[room] sig", e); this._fail("rtc"); }
  }
  async _flushIce() { const q = this.icq.splice(0); for (const c of q) { try { await this.pc.addIceCandidate(c); } catch (e) {} } }
  _armRtc() { clearTimeout(this.rtcT); this.rtcT = setTimeout(() => { if (this.path !== "rtc" && this.state !== "closed" && this.state !== "failed" && !this.relayOK) this._fail("rtc"); }, this.cfg.rtcMs); }
  /* värd: gäst vill gå med (OFFER) */
  async _onJoin(p, md) {
    this.relayOK = !!this.cfg.relay && md.relay === true; const useRtc = this._rtcUsable() && md.rtc !== false && sdpOk(p.sdp);
    if (!useRtc && !this.relayOK) { this.sig.send("ANSWER", this.dst, mkAnswer(this.cid, null, { fail: "rtc" })); return this._fail("rtc"); }
    let answer = null;
    if (useRtc) { const pc = this._mkpc(); await pc.setRemoteDescription(p.sdp); await this._flushIce(); const a = await pc.createAnswer(); await pc.setLocalDescription(a); answer = { type: a.type, sdp: a.sdp }; this._armRtc(); }
    this.sig.send("ANSWER", this.dst, mkAnswer(this.cid, answer, { relay: this.relayOK }));
    if (this.relayOK) this._open("relay");
  }
  /* gäst: värden accepterade (ANSWER) */
  async _onJoined(p, md) {
    this.relayOK = !!this.cfg.relay && md.relay === true;
    if (this.pc && sdpOk(p.sdp)) { await this.pc.setRemoteDescription(p.sdp); await this._flushIce(); this._armRtc(); }
    else if (!this.relayOK) return this._fail("rtc");
    if (this.relayOK) this._open("relay");
    if (this._joinRes) { this._joinRes(this); this._joinRes = null; clearTimeout(this._joinT); }
  }
  async guestStart() {
    let sdp = null;
    if (this._rtcUsable()) { const pc = this._mkpc(); this._wire(pc.createDataChannel("rel", { ordered: true })); this._wire(pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }));
      const o = await pc.createOffer(); await pc.setLocalDescription(o); sdp = { type: o.type, sdp: o.sdp }; }
    const done = new Promise((res, rej) => { this._joinRes = res; this._joinRej = rej; this._joinT = setTimeout(() => { this._joinRej && this._joinRej(mkErr("timeout")); this._joinRej = null; }, this.cfg.joinMs); });
    this._set("connecting"); this.sig.send("OFFER", this.dst, mkOffer(this.cid, sdp, { v: 1, relay: !!this.cfg.relay, rtc: !!sdp }));
    try { await done; } catch (e) { clearTimeout(this._joinT); this._teardown(); this._set("failed"); this.err = e; throw e; }
    return this;
  }
  send(obj, reliable) {
    if (this.state === "closed" || this.state === "failed" || this.state === "new") { this.stats.dropped++; return; }
    const ch = reliable ? this.ch.rel : (this.ch.fast || this.ch.rel);
    if (this.path === "rtc" && ch && ch.readyState === "open") { this.stats.sent++; try { ch.send(JSON.stringify(obj)); } catch (e) { this.stats.dropped++; } return; }
    if (this.relayOK && this.sig.live && this.state !== "connecting") { if (!reliable && (this.rl = !this.rl)) { this.stats.dropped++; return; } this.stats.sent++; this.sig.send("CANDIDATE", this.dst, mkData(this.cid, obj)); return; } // reläläge (egen server): spökets läge halveras
    this.stats.dropped++;
  }
  /* tyst ersättning (värden får en ny gäst/återanslutning) – skickar inget "bye" */
  _drop() { clearTimeout(this.rtcT); clearInterval(this.wd); this.onstate = null; this.onmessage = null; this.onpath = null; this.state = "closed"; this._teardown(); }
  close() {
    if (this.state === "closed") return; const wasOpen = this.state === "open" || this.state === "unstable"; if (wasOpen) { try { this.send({ dwBye: 1 }, true); } catch (e) {} }
    clearTimeout(this.rtcT); clearInterval(this.wd); this._set("closed");
    setTimeout(() => { this._teardown(); if (this.ownSig) this.sig.close(); }, wasOpen ? 250 : 0); // låt "bye" hinna ut
  }
}

/* ---------- Värd: skapa rum ---------- */
async function host(opts) {
  const cfg = cfgNow(opts && opts.cfg); let sig = null, code = null, last = null;
  for (let i = 0; i < 6; i++) {
    code = newCode(cfg.codeLen); sig = new PeerSignal(cfg);
    try { await sig.open("dwr-" + code); last = null; break; } catch (e) { last = e; sig.close(); if (e.code !== "idtaken") throw e; }
  }
  if (last) throw mkErr("signal", "no free code");
  const room = { code, sig, link: null, onlink: null, onerror: null, closed: false, cfg, joins: 0 };
  const arm = () => { clearTimeout(room.idleT); room.idleT = setTimeout(() => { if (!room.link || room.link.state === "closed" || room.link.state === "failed") { room.close(); if (room.onerror) room.onerror(mkErr("idle")); } }, cfg.idleMs); };
  arm();
  sig.onmessage = m => {
    const p = m.payload; if (!p || room.closed) return;
    if (m.type === "OFFER") {
      const cur = room.link;
      if (cur && cur.dst !== m.src && cur.state === "open") { sig.send("ANSWER", m.src, mkAnswer(p.connectionId, null, { full: true })); return; }
      if (cur && cur.cid === p.connectionId) return; // dubblett
      if (cur) cur._drop();
      const link = new RoomLink({ sig, dst: m.src, role: "host", cfg, cid: p.connectionId }); room.link = link; room.joins++; clearTimeout(room.idleT);
      if (room.onlink) room.onlink(link); /* sessionen kopplas på innan svaret skickas, så inget meddelande hinner förloras */
      link._sig(m.type, p);
    } else if (room.link && m.src === room.link.dst) room.link._sig(m.type, p);
  };
  sig.onclose = async () => { if (room.closed) return; const ok = await sig.reopen(3); if (!ok && !room.closed) { if (room.onerror) room.onerror(mkErr("lostsignal")); } };
  room.close = () => { if (room.closed) return; room.closed = true; clearTimeout(room.idleT); try { room.link && room.link.close(); } catch (e) {} setTimeout(() => sig.close(), 300); };
  return room;
}

/* ---------- Gäst: gå med i rum ---------- */
/* samma gäst-id under hela fliken, så en återanslutning ersätter den gamla (halvdöda) länken hos värden i stället för att nekas som "fullt" */
function guestIdentity() { let o = null; try { o = JSON.parse(sessionStorage.getItem("dw_room_gid") || "null"); } catch (e) {}
  if (!o || !o.id || !o.token) { o = { id: randId("dwg-", 12), token: randId("", 16) }; try { sessionStorage.setItem("dw_room_gid", JSON.stringify(o)); } catch (e) {} } return o; }
async function join(rawCode, opts) {
  const code = normCode(rawCode), cfg = cfgNow(opts && opts.cfg);
  if (!validCode(code)) throw mkErr("badcode");
  const gid = guestIdentity(), sig = new PeerSignal(cfg); await sig.open(gid.id, gid.token);
  const dst = "dwr-" + code, link = new RoomLink({ sig, dst, role: "guest", cfg, ownSig: true });
  sig.onmessage = m => { if (m.type === "EXPIRE") { if (link._joinRej) { link._joinRej(mkErr("nohost")); link._joinRej = null; } return; } if (m.src === dst) link._sig(m.type, m.payload); };
  sig.onclose = async () => { if (link.state === "connecting") { if (link._joinRej) { link._joinRej(mkErr("signal")); link._joinRej = null; } } else if (link.state === "open" || link.state === "unstable") { if (link.path !== "rtc" && !(await sig.reopen(3))) link._fail("lost"); } };
  try { await link.guestStart(); } catch (e) { sig.close(); throw e; }
  return link;
}

window.DWModesRoom = { host, join, normCode, validCode, newCode, errText, PeerSignal, RoomLink, cfgNow, ALPHA };
})();
