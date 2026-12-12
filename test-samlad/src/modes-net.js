/* ============================================================
   DIPWING — src/modes-net.js · multiplayer-transport (Martin t332u/t333u). Laddas bara med ?modes=1.
   Transport-abstraktion: { send(obj, reliable), onmessage, onstate, close() }.
   - LoopbackTransport: två ändar i samma sida (tester).
   - LatencyTransport: lägger fördröjning/jitter/förlust ovanpå en annan transport (tester av spöke/desynk).
   - QrP2PTransport: WebRTC datakanal, parning via QR-koder (värden visar erbjudande, gästen skannar och visar svar).
     Inga servrar: ICE-kandidater från lokala nätet (host) + valfri GRATIS publik STUN. Ingen TURN, ingen signalserver.
   - ServerTransport: plats för riktig matchmaking/signalering senare (kräver Martins kostnadsgodkännande) – ej implementerad.
   ============================================================ */
(function () {
"use strict";
const C = window.DWModesCore;
const PREFIX_OFFER = "DWO1.", PREFIX_ANSWER = "DWA1.";

function b64u(bytes) { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function ub64u(str) { const b = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
async function pipe(bytes, stream) { const s = new Blob([bytes]).stream().pipeThrough(stream); return new Uint8Array(await new Response(s).arrayBuffer()); }
/* SDP komprimeras (deflate-raw) så att QR-koden blir liten nog att skanna med mobilkameran. */
async function packSdp(prefix, desc, long) {
  if (!long) { const c = compactSdp(desc); if (c) return SHORT[prefix] + b32enc(c); }
  const raw = new TextEncoder().encode(JSON.stringify({ t: desc.type, s: desc.sdp.split("\r\n").filter(l => l && !/^a=(extmap|rtcp-fb|ssrc|msid)/.test(l)).join("\n") }));
  let body = raw, z = "0";
  try { if (typeof CompressionStream === "function") { body = await pipe(raw, new CompressionStream("deflate-raw")); z = "1"; } } catch (e) {}
  return prefix + z + b64u(body);
}
async function unpackSdp(prefix, str) {
  str = String(str || "").trim();
  const sp = SHORT[prefix], other = prefix === PREFIX_OFFER ? "DWA2." : "DWO2.";
  const flat = str.replace(/\s+/g, "");
  if (/^DW[OA]2\./i.test(flat)) { if (flat.slice(0, 5).toUpperCase() !== sp) throw new Error("fel kod (" + (flat.slice(0, 5).toUpperCase() === other && prefix === PREFIX_OFFER ? "det är ett svar" : "det är ett erbjudande") + ")"); return expandSdp(b32dec(flat.slice(5))); }
  if (!/^DW[OA]1\./.test(flat) && /^[0-9A-Za-z\s-]{40,}$/.test(str)) return expandSdp(b32dec(str)); // inskriven kod utan prefix
  str = flat;
  if (!str.startsWith(prefix)) throw new Error("fel kod (" + (str.startsWith(PREFIX_OFFER) ? "erbjudande" : str.startsWith(PREFIX_ANSWER) ? "svar" : "okänd") + ")");
  const z = str[prefix.length]; let bytes = ub64u(str.slice(prefix.length + 1));
  if (z === "1") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  const o = JSON.parse(new TextDecoder().decode(bytes));
  return { type: o.t, sdp: o.s.split("\n").join("\r\n") + "\r\n" };
}

/* ---------- Kompakt kod (DWO2./DWA2.) ----------
   Bara det som WebRTC verkligen behöver skickas: ICE-ufrag/lösenord, DTLS-fingeravtryck (sha-256), roll och upp till
   4 UDP-kandidater (IPv4, IPv6 eller mobilernas mDNS-namn "uuid.local"). Resten av SDP:n byggs upp igen hos mottagaren.
   Kodas med Crockford base32 (bara siffror + versaler, tål små bokstäver, mellanslag, bindestreck, O/0 och I/L/1) så att den
   går att SKRIVA IN för hand om kameran inte kan läsa QR-koden (~130–170 tecken), och ger en liten, lättskannad QR. */
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function b32enc(bytes) { let out = "", bits = 0, val = 0; for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } val &= 0xff; }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; }
function b32dec(str) { const s = String(str).toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V"); const out = []; let bits = 0, val = 0;
  for (const ch of s) { const v = B32.indexOf(ch); if (v < 0) throw new Error("ogiltigt tecken"); val = (val << 5) | v; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 0xff); bits -= 8; } val &= 0xff; } return new Uint8Array(out); }
const SETUPS = ["actpass", "active", "passive"];
function ip4Bytes(a) { const p = a.split(".").map(Number); return p.length === 4 && p.every(x => x >= 0 && x < 256) ? p : null; }
function ip6Bytes(a) { if (!/^[0-9a-f:]+$/i.test(a) || a.indexOf(":") < 0) return null; let [h, t] = a.split("::"); const H = h ? h.split(":") : [], T = t != null ? (t ? t.split(":") : []) : null;
  const parts = T ? H.concat(Array(8 - H.length - T.length).fill("0"), T) : H; if (parts.length !== 8) return null; const out = []; for (const x of parts) { const v = parseInt(x || "0", 16); out.push(v >> 8, v & 255); } return out; }
function uuidBytes(a) { const m = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i.exec(a); if (!m) return null; const h = m.slice(1).join(""); const out = []; for (let i = 0; i < 32; i += 2) out.push(parseInt(h.slice(i, i + 2), 16)); return out; }
function compactSdp(desc) { // => Uint8Array eller null (då används den långa koden)
  const L = desc.sdp.split(/\r?\n/); const get = k => { const l = L.find(x => x.startsWith("a=" + k + ":")); return l ? l.slice(k.length + 3).trim() : null; };
  const uf = get("ice-ufrag"), pw = get("ice-pwd"), fp = get("fingerprint"), setup = get("setup");
  if (!uf || !pw || !fp || !/^sha-256 /i.test(fp) || SETUPS.indexOf(setup) < 0 || uf.length > 63 || pw.length > 63 || !/^m=application .*webrtc-datachannel/m.test(desc.sdp)) return null;
  const fpb = fp.split(" ")[1].split(":").map(h => parseInt(h, 16)); if (fpb.length !== 32) return null;
  const cands = [];
  for (const l of L) { const m = /^a=candidate:\S+ 1 udp \d+ (\S+) (\d+) typ (host|srflx)/i.exec(l); if (!m) continue;
    const addr = m[1], port = +m[2], typ = m[3] === "host" ? 0 : 1; let kind, b;
    if ((b = ip4Bytes(addr))) kind = 0; else if ((b = uuidBytes(addr))) kind = 2; else if ((b = ip6Bytes(addr))) kind = 1; else continue;
    if (!cands.some(c => c.kind === kind && c.typ === typ && c.b.join() === b.join() && c.port === port)) cands.push({ kind, typ, b, port }); }
  cands.sort((x, y) => (x.kind === 1) - (y.kind === 1) || x.typ - y.typ); // IPv6 sist; host före srflx
  const keep = cands.slice(0, 4);
  const out = [2, (desc.type === "answer" ? 1 : 0) | (SETUPS.indexOf(setup) << 1), uf.length]; for (const c of uf) out.push(c.charCodeAt(0));
  out.push(pw.length); for (const c of pw) out.push(c.charCodeAt(0)); out.push(...fpb, keep.length);
  for (const c of keep) out.push((c.typ << 4) | c.kind, ...c.b, c.port >> 8, c.port & 255);
  return new Uint8Array(out);
}
function expandSdp(u) {
  let i = 0; const rd = () => { if (i >= u.length) throw new Error("koden är avklippt"); return u[i++]; };
  if (rd() !== 2) throw new Error("okänd kodversion"); const fl = rd(), type = fl & 1 ? "answer" : "offer", setup = SETUPS[(fl >> 1) & 3] || "actpass";
  const str = n => { let s = ""; for (let k = 0; k < n; k++) s += String.fromCharCode(rd()); return s; };
  const uf = str(rd()), pw = str(rd()); const fp = []; for (let k = 0; k < 32; k++) fp.push(rd().toString(16).toUpperCase().padStart(2, "0"));
  const n = rd(), cl = [];
  for (let k = 0; k < n; k++) { const t = rd(), typ = t >> 4, kind = t & 15; let addr;
    if (kind === 0) addr = [rd(), rd(), rd(), rd()].join(".");
    else { const b = []; for (let q = 0; q < 16; q++) b.push(rd()); const h = b.map(x => x.toString(16).padStart(2, "0")).join("");
      addr = kind === 2 ? h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20) + ".local" : h.match(/.{4}/g).map(x => x.replace(/^0+(?=.)/, "")).join(":"); }
    const port = (rd() << 8) | rd(), prio = (typ ? 1686052607 : 2122260223) - k * 256;
    cl.push("a=candidate:" + (k + 1) + " 1 udp " + prio + " " + addr + " " + port + " typ " + (typ ? "srflx raddr 0.0.0.0 rport 0" : "host") + " generation 0"); }
  if (i !== u.length) throw new Error("koden har extra tecken");
  const sdp = ["v=0", "o=- " + (Date.now() % 1e12) + " 2 IN IP4 127.0.0.1", "s=-", "t=0 0", "a=group:BUNDLE 0", "a=msid-semantic: WMS", "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", "c=IN IP4 0.0.0.0",
    "a=ice-ufrag:" + uf, "a=ice-pwd:" + pw, "a=ice-options:trickle", "a=fingerprint:sha-256 " + fp.join(":"), "a=setup:" + setup, "a=mid:0", "a=sctp-port:5000", "a=max-message-size:262144"].concat(cl, cl.length ? ["a=end-of-candidates"] : []);
  return { type, sdp: sdp.join("\r\n") + "\r\n" };
}
const SHORT = { [PREFIX_OFFER]: "DWO2.", [PREFIX_ANSWER]: "DWA2." };
function groupCode(code) { const m = /^(DW[OA]2\.)(.*)$/.exec(code); return m ? m[1] + " " + m[2].match(/.{1,4}/g).join(" ") : code; }

class Transport { constructor() { this.onmessage = null; this.onstate = null; this.state = "new"; this.stats = { sent: 0, recv: 0, dropped: 0 }; }
  _emit(m) { this.stats.recv++; if (this.onmessage) try { this.onmessage(m); } catch (e) { console.warn("[modes-net] handler", e); } }
  _set(s) { this.state = s; if (this.onstate) try { this.onstate(s); } catch (e) {} } }

class LoopbackEnd extends Transport { send(obj) { this.stats.sent++; const o = this.peer; const s = JSON.stringify(obj); setTimeout(() => o._emit(JSON.parse(s)), 0); } close() { this._set("closed"); } }
function loopbackPair() { const a = new LoopbackEnd(), b = new LoopbackEnd(); a.peer = b; b.peer = a; a._set("open"); b._set("open"); return [a, b]; }

/* Simulerad nätkvalitet. Opålitliga meddelanden (state) kan tappas; pålitliga (inputs, end) kommer alltid men i ordning. */
class LatencyTransport extends Transport {
  constructor(inner, o) { super(); this.inner = inner; this.o = Object.assign({ ms: 60, jitter: 20, loss: 0, seed: 1 }, o || {}); let a = this.o.seed >>> 0;
    this.rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    this.lastRel = 0; inner.onmessage = m => this._emit(m); inner.onstate = s => this._set(s); this.state = inner.state; }
  send(obj, reliable) {
    this.stats.sent++;
    if (!reliable && this.rnd() < this.o.loss) { this.stats.dropped++; return; }
    let d = this.o.ms + (this.rnd() * 2 - 1) * this.o.jitter; d = Math.max(0, d);
    const at = performance.now() + d;
    if (reliable) { this.lastRel = Math.max(this.lastRel, at); d = this.lastRel - performance.now(); }
    setTimeout(() => this.inner.send(obj, reliable), d);
  }
  close() { this.inner.close(); }
}

/* WebRTC + QR. reliable-kanal (ordnad) för inputs/start/slut, unreliable-kanal (oordnad, 0 omsändningar) för spökets tillstånd. */
class QrP2PTransport extends Transport {
  constructor(o) {
    super(); this.o = Object.assign({ stun: false }, o || {});
    const ice = this.o.stun ? [{ urls: "stun:stun.l.google.com:19302" }] : []; // gratis publik STUN, bara om spelaren väljer "även över internet"
    this.pc = new RTCPeerConnection({ iceServers: ice });
    /* "disconnected" är ofta tillfälligt på mobil (wifi-byte, skärmen blinkar) ⇒ "unstable"; kommer länken tillbaka blir den "open" igen. */
    this.pc.onconnectionstatechange = () => { const s = this.pc.connectionState;
      if (s === "failed" || s === "closed") this._set(s);
      else if (s === "disconnected") { if (this.state === "open") this._set("unstable"); }
      else if (s === "connected" && this.state === "unstable") this._set("open"); };
    this.ch = {};
  }
  _wire(ch) {
    this.ch[ch.label] = ch;
    ch.onopen = () => { if (this.ch.rel && this.ch.rel.readyState === "open" && this.ch.fast && this.ch.fast.readyState === "open") this._set("open"); };
    ch.onmessage = e => { let m = null; try { m = JSON.parse(e.data); } catch (er) {} if (m) this._emit(m); };
    ch.onclose = () => this._set("closed");
  }
  async _gather() {
    if (this.pc.iceGatheringState === "complete") return;
    await new Promise(res => { const t = setTimeout(res, 2500); this.pc.addEventListener("icegatheringstatechange", () => { if (this.pc.iceGatheringState === "complete") { clearTimeout(t); res(); } }); });
  }
  async host() { // => erbjudande-kod att visa som QR
    this._wire(this.pc.createDataChannel("rel", { ordered: true }));
    this._wire(this.pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 }));
    await this.pc.setLocalDescription(await this.pc.createOffer()); await this._gather(); this._set("offer");
    return packSdp(PREFIX_OFFER, this.pc.localDescription);
  }
  async join(offerCode) { // => svar-kod att visa som QR
    this.pc.ondatachannel = e => this._wire(e.channel);
    await this.pc.setRemoteDescription(await unpackSdp(PREFIX_OFFER, offerCode));
    await this.pc.setLocalDescription(await this.pc.createAnswer()); await this._gather(); this._set("answer");
    return packSdp(PREFIX_ANSWER, this.pc.localDescription);
  }
  async accept(answerCode) { await this.pc.setRemoteDescription(await unpackSdp(PREFIX_ANSWER, answerCode)); this._set("connecting"); }
  send(obj, reliable) { const ch = reliable ? this.ch.rel : (this.ch.fast || this.ch.rel); if (!ch || ch.readyState !== "open") { this.stats.dropped++; return; } this.stats.sent++; ch.send(JSON.stringify(obj)); }
  close() { try { this.pc.close(); } catch (e) {} this._set("closed"); }
}
class ServerTransport extends Transport { constructor() { super(); this._set("unavailable"); } send() { this.stats.dropped++; } close() {} } // serverfas (kostnadsbeslut)

/* Session: protokoll ovanpå valfri transport. Spelmotorn kör hos båda med samma frö; bara spöke/inputs skickas.
   Varje peer kan spela upp motståndarens inputlogg med sin egen sim-core och jämföra hash ⇒ desynk/fusk upptäcks. */
class Session {
  constructor(tr, o) {
    this.tr = tr; this.o = o || {}; this.me = this.o.me || "p" + Math.floor(performance.now()); this.peer = null; this.buf = []; this.rtt = []; this.offs = []; this.offset = 0; this.startInfo = null;
    this.inputs = []; this.remoteInputs = []; this.remoteEnd = null; this.events = []; this.started = null; this.lastStateT = -1;
    tr.onmessage = m => this._on(m);
  }
  _ev(k, d) { this.events.push(Object.assign({ k, at: Math.round(performance.now()) }, d || {})); if (this.o.onEvent) try { this.o.onEvent(k, d); } catch (e) {} }
  hello(info, re) { this.tr.send({ p: C.MP.PROTO, k: "hello", id: this.me, info: info || {}, re: !!re }, true); }
  ping() { this.tr.send({ p: C.MP.PROTO, k: "ping", t0: performance.now() }, true); }
  /* Klocksynk (NTP-stil): varje pong bär motpartens performance.now() (t1). offset = motpartens klocka − min klocka, tagen från de
     prover som hade lägst RTT (minst asymmetri). Utan prover (äldre motpart) används gamla halva-RTT-metoden. */
  resetClock() { this.rtt.length = 0; this.offs.length = 0; }
  clockOffset() { if (this.offs.length < 3) return null; const s = this.offs.slice().sort((a, b) => a.rtt - b.rtt).slice(0, Math.min(5, this.offs.length)).map(x => x.off).sort((a, b) => a - b); return s[s.length >> 1]; }
  start(spec, leadMs) { // värden bestämmer läge/frö/bana och en gemensam starttid i VÄRDENS klocka (nu + lead); gästen räknar om med klockoffset
    const lead = leadMs || 1500, at = performance.now() + lead; this.started = Object.assign({ at }, spec);
    this.tr.send({ p: C.MP.PROTO, k: "start", spec, at, inMs: lead - this.medianRtt() / 2 }, true); this._ev("start", spec); return this.started;
  }
  medianRtt() { if (!this.rtt.length) return 0; const s = this.rtt.slice().sort((a, b) => a - b); return s[s.length >> 1]; }
  state(st) { if (st.t - this.lastStateT < C.MP.STATE_EVERY && st.alive) return; this.lastStateT = st.t; this.tr.send(Object.assign({ p: C.MP.PROTO, k: "st" }, st), false); }
  flap(t) { this.inputs.push(t); if (this.inputs.length % 8 === 0) this.tr.send({ p: C.MP.PROTO, k: "in", steps: this.inputs.slice(-8) }, true); }
  end(res) { this.tr.send({ p: C.MP.PROTO, k: "end", res: Object.assign({ steps: this.inputs.slice() }, res) }, true); this.myEnd = res; }
  /* Adaptiv jitterbuffert: spöket visas så långt bakåt att 90 % av tillstånden redan har kommit fram
     (minst INTERP_TICKS, högst 0,75 s). Klarar fördröjning, jitter och klockförskjutning utan extra meddelanden. */
  ghost(t) {
    const l = this.buf[this.buf.length - 1];
    if (l) { (this.lag = this.lag || []).push(t - l.t); if (this.lag.length > 240) this.lag.shift();
      if (!(this._lagN = ((this._lagN | 0) + 1) % 30)) { const s = this.lag.slice().sort((a, b) => a - b); this.delay = Math.min(90, Math.max(C.MP.INTERP_TICKS, Math.ceil(s[Math.floor(s.length * 0.9)] + 2))); } }
    return C.ghostAt(this.buf, t - (this.delay || C.MP.INTERP_TICKS));
  }
  _on(m) {
    if (!m || m.p !== C.MP.PROTO) return;
    if (m.k === "hello") { this.peer = { id: m.id, info: m.info }; this._ev("hello", m.info); if (!this._helloSent || !m.re) { this._helloSent = true; this.hello(this.o.info, true); } } // svara alltid på ett första hello (ena sidan kan ha öppnat först)
    else if (m.k === "ping") this.tr.send({ p: C.MP.PROTO, k: "pong", t0: m.t0, t1: performance.now() }, true);
    else if (m.k === "pong") { const now = performance.now(), r = now - m.t0; this.rtt.push(r); if (this.rtt.length > 20) this.rtt.shift();
      if (typeof m.t1 === "number") { this.offs.push({ rtt: r, off: m.t1 - (m.t0 + r / 2) }); if (this.offs.length > 24) this.offs.shift(); } }
    else if (m.k === "start") { const now = performance.now(), off = typeof m.at === "number" ? this.clockOffset() : null; let at = null, how = "rtt/2";
      if (off != null) { const a = m.at - off; if (a - now > -200 && a - now < 15000) { at = a; how = "clock"; } }
      if (at == null) at = now + Math.max(0, m.inMs);
      this.started = Object.assign({ at }, m.spec); this.startInfo = { how, off, rtt: this.medianRtt(), leftMs: at - now }; this._ev("start", m.spec); }
    else if (m.k === "st") { if (this.buf.length && m.t <= this.buf[this.buf.length - 1].t) { this.outOfOrder = (this.outOfOrder | 0) + 1; return; }
      this.buf.push({ t: m.t, y: m.y, vy: m.vy, camX: m.camX, speed: m.speed, score: m.score, alive: m.alive }); if (this.buf.length > 240) this.buf.shift(); }
    else if (m.k === "in") { for (const s of m.steps) if (!this.remoteInputs.length || s > this.remoteInputs[this.remoteInputs.length - 1]) this.remoteInputs.push(s); }
    else if (m.k === "end") { this.remoteEnd = m.res; this._ev("end", { score: m.res.score, ticks: m.res.ticks }); }
    else if (m.k === "chat") this._ev("chat", { id: m.id });
    else if (m.k === "lobby" || m.k === "kick" || m.k === "nudge") this._ev(m.k, m); // lobbyn (redo, läge, puff, sparka)
  }
}
window.DWModesNet = { Transport, compactSdp, expandSdp, b32enc, b32dec, groupCode, loopbackPair, LatencyTransport, QrP2PTransport, ServerTransport, Session, packSdp, unpackSdp, PREFIX_OFFER, PREFIX_ANSWER };
})();
