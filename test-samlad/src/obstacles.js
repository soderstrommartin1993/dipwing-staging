/* ============================================================
   DIPWING — src/obstacles.js (Phase 0)
   8 fristående hinderfamiljer + Director (spawn-sekvens) + validering.

   Kontrakt per familj:
     spawn(R, S, x, gapY) -> ob          (R = RNG helper {range,int,pick,chance,next})
     update(ob, dt, env)                 (env = {speed}; skrollning sköts av spelet)
     collide(ob, bx, by, br, env) -> bool
     draw(c, ob, S)                      (c = ctx)
     .timing  (true = tajminghinder: aldrig intill annat tajminghinder)
     .intro   (nivå där familjen introduceras)

   All gameplay-slump kommer från R (seedad). Math.random används ALDRIG här.
   ============================================================ */
(function () {
"use strict";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---------- introduktionsnivåer (gradvis, aldrig allt i nivå 1) ---------- */
const INTRO = {
  classic: 1, drift: 4, pulse: 6, wind: 8, gust: 9, narrow: 10,
  pendulum: 11, swinglog: 12, rock: 13, laser: 15, blade: 18,
  coconut: 14, icicle: 14, crystal: 16, bumble: 14, lantern: 16,
  jaws: 99, slider: 99, tunnel: 99, choice: 99, orbit: 99, rotor: 99,
  wasp: 99, fish: 99, crow: 99, cone: 99, storm: 99, // stor polish: per-world, campaign only (introAt)
};
const NAMES = {
  classic: "Klassiska rör", drift: "Drivande rör", pulse: "Pulsgate",
  wind: "Vindtunnel", gust: "Vindby", narrow: "Dubbelglugg",
  pendulum: "Pendel", swinglog: "Svängstock", rock: "Fallande sten",
  laser: "Laserbarriär", blade: "Rotorsåg", weave: "Vävaren",
  coconut: "Kokosnöt", icicle: "Istappar", crystal: "Kristallpuls",
  bumble: "Humlesvärm", lantern: "Lyktrad",
  jaws: "Käftar", slider: "Glidport", tunnel: "Trång tunnel", choice: "Vägval", orbit: "Kretsare", rotor: "Snurrarm",
  wasp: "Getingdyk", fish: "Språngfisk", crow: "Kråkstöt", cone: "Kottfall", storm: "Åskmoln"
};
/* World-themed families unlock earlier in their home world (local 6), later elsewhere. */
const HOME_WORLD = { coconut: "tropic", icicle: "winter", crystal: "magic", bumble: "meadow", lantern: "sunset" };
const HOME_INTRO = 6, AWAY_INTRO = 22;
const HOME_ONLY = { bumble: 1, lantern: 1 }; // BANOR P1-5: never away from their home world (Endless elsewhere unchanged)
function worldKeyOf(S) {
  return (S && (S.worldKey || (S.world && (S.world.key || S.world.id)) || (S.cfg && S.cfg.worldKey))) || null;
}
/* stor polish (Martin t299u): six new families, each world gets its own pool and order (local level = Director dlv).
   Only where a fixed family plan exists (campaign, Daily, Hardcore, events); never Endless/legacy ⇒ their RNG is unchanged. */
const NEW6 = { jaws: 1, slider: 1, tunnel: 1, choice: 1, orbit: 1, rotor: 1 };
const NEW6_INTRO = {
  meadow: { jaws: 8, slider: 13, orbit: 19, tunnel: 25 },
  tropic: { orbit: 7, choice: 11, rotor: 16, slider: 23 },
  sunset: { rotor: 7, jaws: 11, tunnel: 17, choice: 23 },
  winter: { slider: 7, tunnel: 11, jaws: 17, orbit: 23 },
  magic: { choice: 7, orbit: 11, rotor: 15, jaws: 20, slider: 25, tunnel: 30 }
};
/* stor hazards: five world hazards, home world only, introduced from the local mid level (plan-only like NEW6, never Daily). */
/* storm (Åskmoln) is disabled: after one tuning round the reactive 0.3 s bot still did not clear it 3/3 (see HAZARDS.md); Magi gets the crow instead. */
const HZ = { wasp: ["meadow"], fish: ["tropic"], crow: ["sunset", "magic"], cone: ["winter"] };
const HZ_INTRO = { wasp: 16, fish: 12, crow: 12, cone: 12 };
function planOn(S) { return !!(S && S.cfg && S.cfg.familyPlan && S.runMode !== "endless"); }
function introAt(id, S) {
  if (HZ[id]) return planOn(S) && S.runMode !== "daily" && !(S.cfg && S.cfg.daily) && HZ[id].indexOf(worldKeyOf(S)) >= 0 ? HZ_INTRO[id] : 99;
  if (NEW6[id]) {
    if (!planOn(S)) return 99;
    const t = NEW6_INTRO[worldKeyOf(S)];
    return t && t[id] ? t[id] : 99;
  }
  if (HOME_WORLD[id]) {
    const wk = worldKeyOf(S);
    if (wk === HOME_WORLD[id]) return HOME_INTRO;
    if (!wk) return INTRO[id];
    return HOME_ONLY[id] ? 99 : AWAY_INTRO;
  }
  return INTRO[id] != null ? INTRO[id] : 99;
}
/* stor polish (Martin t299u "stödlinjerna behöver väl ej finnas längre fram"): flight-path / gap-frame guides (drift's
   dashed glow frame, the Weaver's S-line) only while onboarding (Sommaräng local 1–3, campaign) or when the player turns
   on the assist setting "Hjälplinjer" (GapsPrefs.guides). Presentation only. */
function guidesOn(S) {
  try { if (window.GapsPrefs && GapsPrefs.get("guides")) return true; } catch (e) {}
  if (!S || S.simMode) return false;
  const wk = worldKeyOf(S), loc = S.levelLocal || (S.cfg && S.cfg.localLevel) || S.level || 99;
  return S.runMode === "adventure" && (wk === "meadow" || !wk) && loc <= 3;
}
window.DW_guidesOn = guidesOn;
function worldOk(id, S) { return introAt(id, S) < 90; }
/* Idé 4 – Vävaren (feature flag, default PÅ): ?weave=0 eller localStorage pfb_weave="0" ⇒ exakt
   v0.4-sekvensen (familjen finns inte i INTRO/vikter ⇒ samma RNG-anrop ⇒ samma fysikfingeravtryck). */
const WEAVE_ON = (function () {
  try { const q = new URLSearchParams(location.search).get("weave"); if (q === "0") return false; if (q === "1") return true;
    return !((window.SafeStorage ? SafeStorage.get("pfb_weave") : (window.localStorage && localStorage.getItem("pfb_weave"))) === "0"); } catch (e) { return true; }
})();
if (WEAVE_ON) INTRO.weave = 7;
/* Round 3 idea 1 – SKY THERMALS (feature flag, default ON): ?thermals=0 or localStorage pfb_thermals="0" ⇒ Sky is
   Classic again, exactly (no band is generated ⇒ no extra RNG call ⇒ same sequence and fingerprint).
   Only in Sky, never in Classic and never on the daily course (runMode "daily"). See docs/SKY_THERMALS.md. */
const THERMALS_ON = (function () {
  try { const q = new URLSearchParams(location.search).get("thermals"); if (q === "0") return false; if (q === "1") return true;
    return !((window.SafeStorage ? SafeStorage.get("pfb_thermals") : (window.localStorage && localStorage.getItem("pfb_thermals"))) === "0"); } catch (e) { return true; }
})();
function thermalsActive(S) { return THERMALS_ON && S.mode === "sky" && S.runMode !== "daily"; }
/* v0.9 phase 1 – WIND RULES (feature flag `windRules`; default ON only on the staging channel, OFF in prod/dev/test/
   Perchance until Martin approves): at difficulty 8–10 (adventure L8–10 and Endless diff 8–10, never on the daily
   course) at most ONE air mechanism at a time —
     · no twin pair, Weaver or timing gate directly before or after a wind tunnel;
     · no thermal band on the 2 gates after a wind tunnel (a band before the tunnel is always behind the bird by the
       time the tunnel is reached ⇒ never two air forces ahead of the bird at once);
     · back-to-back tunnels always blow the SAME way.
   Plus one visual language for air (tunnels use the thermal colours: mint ▲ lift / amber ▼ push) and a legend card
   (ready screen + pause, L8–10). Flag off ⇒ none of this code runs ⇒ identical RNG sequence and fingerprint. */
const WIND_RULES_ON = (function () {
  try { const q = new URLSearchParams(location.search).get("windRules"); if (q === "0") return false; if (q === "1") return true;
    const ls = window.SafeStorage ? SafeStorage.get("pfb_windRules") : (window.localStorage && localStorage.getItem("pfb_windRules"));
    if (ls === "0") return false; if (ls === "1") return true;
    return !!(window.GAME_BUILD && window.GAME_BUILD.channel === "staging"); } catch (e) { return false; }
})();
function windRulesActive(S) { const d = difflv(S); return WIND_RULES_ON && S.runMode !== "daily" && d >= 8 && d <= 10; }

/* ---------- familjevikter per nivå (Director) ---------- */
function weightsFor(level, S) {
  const w = [{ id: "classic", w: 10 }];
  const add = (id, weight) => { if (level >= introAt(id, S)) w.push({ id, w: weight }); };
  add("drift", level >= 11 ? 3.2 : 2.2);
  add("pulse", level >= 15 ? 2.6 : 2.0);
  add("wind", 2.0);
  add("gust", 1.6);
  add("narrow", 1.5);
  add("pendulum", 1.8);
  add("swinglog", 1.5);
  add("rock", 1.8);
  add("coconut", 1.6);
  add("icicle", 1.6);
  add("laser", 1.6);
  add("crystal", 1.5);
  add("blade", 1.8);
  // sena nivåer: mer tajming, mindre klassiskt
  if (level >= 21) { w[0].w = 4; }
  // Gate D: bortom 21 växer tajmingtrycket mjukt vidare (ingen ny platå)
  if (level >= 25) { for (const e of w) if (e.id !== "classic") e.w += 0.5; }
  if (level >= 35) { for (const e of w) if (e.id !== "classic") e.w += 0.5; }
  // Vävaren: lärs ut L7–14 (2,4), måttlig L15–17 (1,8), lägre när tajmingfamiljerna tar över (1,2).
  // Läggs SIST så att listan (och därmed RNG-utfallet) för övriga familjer är oförändrad när flaggan är av.
  if (INTRO.weave != null) add("weave", level <= 14 ? 2.4 : level < 18 ? 1.8 : 1.2);
  add("bumble", 1.6); // BANOR P1-5 (home world only, see HOME_ONLY): last, so other worlds' lists are unchanged
  add("lantern", 1.6);
  // stor polish: appended last (plan-only, see NEW6) so Endless/legacy lists are byte-identical
  for (const id of ["jaws", "slider", "tunnel", "choice", "orbit", "rotor"]) add(id, 1.7);
  for (const id of ["wasp", "fish", "crow", "cone"]) add(id, 1.2); // stor hazards: plan-only, appended last
  return w;
}

function pickWeighted(R, list) {
  let total = 0;
  for (const e of list) total += e.w;
  let r = R.next() * total;
  for (const e of list) { r -= e.w; if (r <= 0) return e.id; }
  return list[0].id;
}

/* Delad kollisionshjälp för grindfamiljerna (Gate A):
   varje hinder kräver passage genom sitt gap — takflygning
   (eller golvflygning) genom grindområdet är alltid dödligt.
   Farans egen träffyta läggs TILL (union), aldrig istället. */
function corridorHit(ob, bx, by, br) {
  if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
  const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
  return (by - br < top + 3 || by + br > bot - 3);
}
/* ---------- gapY-promenad (rättvis: begränsad ändring per hinder) ----------
   Gate A: null = oinitierad (mittenstart). Live-init MÅSTE vara null —
   0 tolkas som "förra gapet vid y=0" och kläms mot topMargin (taktak). */
/* Gate D: svårighetsnivå — adventure använder S.level, endless har S.diff
   (pseudo-nivå från poäng). Samma Director, samma rättvisa. */
function difflv(S) { return S.diff != null ? S.diff : S.level; }
/* ---------- gapY-promenad (rättvis: begränsad ändring per hinder) ----------
   Gate A: null = oinitierad (mittenstart). Live-init MÅSTE vara null —
   0 tolkas som "förra gapet vid y=0" och kläms mot topMargin (taktak). */
function walkGapY(R, S, prevY, minGap, jumpCap) {
  const c = S.cfg;
  const mj = jumpCap != null ? Math.min(c.maxJump, jumpCap) : c.maxJump; // A5: tidsbaserat tak
  const topMargin = 110, botMargin = S.groundH + 95;
  const lo = topMargin + minGap / 2, hi = S.H - botMargin - minGap / 2;
  let y;
  if (prevY == null) {
    y = (lo + hi) / 2 + R.range(-40, 40);
  } else {
    y = clamp(prevY + R.range(-mj, mj), lo, hi);
    if (difflv(S) <= 3) y = (lo + hi) / 2 + (y - (lo + hi) / 2) * 0.75;
  }
  return { y: clamp(y, lo, hi), lo, hi };
}

/* ---------- BANOR P1-1: phrases (see tools/level-gen-lib.mjs buildArc) ----------
   cfg.phrases = [[kind, start, length, dir, section], ...]. phraseGapY replaces walkGapY for a gate inside a phrase:
   SAME RNG consumption (one draw), same band (lo/hi) and the same reach cap |Δy| ≤ min(maxJump, jumpCap), so every
   fairness rule of the walk still holds; only the direction of travel is composed instead of random:
     up / down  stairs (constant step, reflects at the band edge)      zig     alternating steps
     tunnel     glide to a low/high corridor and hold it                hop     two gates at one height, then a step
     rest       ease toward the middle (breathers, intro on L1–3) */
function phraseAt(cfg, idx) {
  const P = cfg && cfg.phrases; if (!P || !P.length) return null;
  for (let i = 0; i < P.length; i++) { const p = P[i]; if (idx >= p[1] && idx < p[1] + p[2]) return p; }
  return null;
}
function phraseGapY(R, S, prevY, minGap, jumpCap, p, idx) {
  const c = S.cfg;
  const mj = jumpCap != null ? Math.min(c.maxJump, jumpCap) : c.maxJump;
  const topMargin = 110, botMargin = S.groundH + 95;
  const lo = topMargin + minGap / 2, hi = S.H - botMargin - minGap / 2;
  const u = R.next(); // one draw, like walkGapY's R.range
  if (prevY == null) return { y: clamp((lo + hi) / 2 - 40 + u * 80, lo, hi), lo, hi };
  const r = (u * 2 - 1) * mj, span = Math.max(0, hi - lo), j = idx - p[1], dir = p[3] < 0 ? -1 : 1;
  const easy = difflv(S) <= 3;
  const step = clamp(mj * 0.5, 26, 80) * (easy ? 0.6 : 1);
  let d, jit = r * 0.12;
  const reflect = dd => (prevY + dd < lo || prevY + dd > hi) ? -dd : dd;
  switch (p[0]) {
    case "up": d = reflect(-step); break;
    case "down": d = reflect(step); break;
    case "zig": d = reflect((j % 2 === 0 ? dir : -dir) * Math.min(mj * 0.85, step * 1.6)); break;
    case "tunnel": { const ty = dir > 0 ? hi - 0.18 * span : lo + 0.18 * span; d = clamp(ty - prevY, -mj * 0.8, mj * 0.8); jit = r * 0.05; break; }
    case "hop": d = j % 2 === 0 ? reflect(dir * (j % 4 === 0 ? 1 : -1) * step * 1.3) : 0; jit = r * 0.04; break;
    default: { const ty = (lo + hi) / 2; d = clamp((ty - prevY) * 0.5, -mj * 0.5, mj * 0.5); jit = r * 0.15; }
  }
  let y = prevY + clamp(d + jit, -mj, mj);
  if (easy) y = (lo + hi) / 2 + (y - (lo + hi) / 2) * 0.75;
  return { y: clamp(y, lo, hi), lo, hi };
}

/* ============================================================
   FAMILJER
   ============================================================ */
const OBSTACLES = {

  /* ---- 1. Klassiska rör (m. tvillingformation) ---- */
  classic: {
    name: NAMES.classic, intro: INTRO.classic, timing: false, w: 78,
    spawn(R, S, x, gapY) {
      return { fam: "classic", x, w: 78, gapY, gap: S.cfg.gap,
        passed: false, ph: R.range(0, TAU), t: 0, twin: false };
    },
    update(ob, dt) { ob.t += dt; },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
      const g = this.gapNow(ob);
      return (by - br < g.top + 3 || by + br > g.bot - 3);
    },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); }
  },

  /* ---- 9. Vävaren (idé 4): två förskjutna kolumner = ett spawn, dyk ned genom kolumn 1, glid upp
     genom kolumn 2. Två vanliga hinderobjekt (role 1/2) så poäng, passed-flanken, städning och
     fysikhash förblir exakt samma maskineri som för tvillingar (2 poäng). Rättvisan sätts i Director. */
  weave: {
    name: NAMES.weave, intro: 7, timing: false, w: 78, weave: true,
    spawn(R, S, x, gapY, role) {
      return { fam: "weave", x, w: 78, gapY, gap: S.cfg.gap + 24, passed: false, t: 0, role: role || 1, twin: role === 2 };
    },
    update(ob, dt) { ob.t += dt; },
    collide(ob, bx, by, br) { return corridorHit(ob, bx, by, br); },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      if (window.IDENTITY && IDENTITY.drawWeaveMark) IDENTITY.drawWeaveMark(c, ob, S);
    }
  },

  /* ---- 2. Drivande rör (sinus i höjd) ---- */
  drift: {
    name: NAMES.drift, intro: INTRO.drift, timing: false, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      let amp = lv >= 11 ? Math.min(110, 30 + (lv - 11) * 9)
                           : 12 + Math.max(0, lv - 4) * 5;
      if (S.cfg.driftMul) amp = Math.round(amp * S.cfg.driftMul); // round 3 late curve: breath levels
      return { fam: "drift", x, w: 78, baseY: gapY, gapY, gap: S.cfg.gap,
        passed: false, ph: R.range(0, TAU), t: 0,
        amp, spd: Math.min(1.6, 0.9 + lv * 0.03) };
    },
    update(ob, dt, env) {
      ob.t += dt;
      ob.gapY = ob.baseY + Math.sin(ob.t * ob.spd + ob.ph) * ob.amp;
      const topM = 100 + ob.gap / 2, botM = env.H - env.groundH - 80 - ob.gap / 2;
      ob.gapY = clamp(ob.gapY, topM, botM);
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
      const g = this.gapNow(ob);
      return (by - br < g.top + 3 || by + br > g.bot - 3);
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      // mjuk glödram + riktningspilar som visar vart gapet glider
      const vy = ob.amp * ob.spd * Math.cos(ob.t * ob.spd + ob.ph);
      const dir = vy > 4 ? 1 : vy < -4 ? -1 : 0;
      c.save();
      if (guidesOn(S)) { // onboarding / assist only (stor polish)
        c.globalAlpha = 0.30 + 0.18 * Math.sin(S.time * 5 + ob.ph);
        c.strokeStyle = "#ffe27a"; c.lineWidth = 7; c.lineCap = "round";
        c.beginPath();
        if (c.roundRect) c.roundRect(ob.x - 6, ob.gapY - ob.gap / 2 - 44, ob.w + 12, ob.gap + 88, 12);
        else c.rect(ob.x - 6, ob.gapY - ob.gap / 2 - 44, ob.w + 12, ob.gap + 88);
        c.stroke();
        c.globalAlpha = 0.85;
        c.strokeStyle = "#fff3c4"; c.lineWidth = 2.5;
        c.setLineDash([10, 8]);
        c.stroke();
        c.setLineDash([]);
      }
      if (dir !== 0) {
        const cx = ob.x + ob.w / 2;
        const ay = dir > 0 ? ob.gapY + ob.gap / 2 + 24 : ob.gapY - ob.gap / 2 - 24;
        c.globalAlpha = 0.9;
        c.fillStyle = "#ffe27a";
        c.strokeStyle = "#2b2118"; c.lineWidth = 2;
        c.beginPath();
        if (dir > 0) { c.moveTo(cx - 9, ay - 8); c.lineTo(cx + 9, ay - 8); c.lineTo(cx, ay + 2); }
        else { c.moveTo(cx - 9, ay + 8); c.lineTo(cx + 9, ay + 8); c.lineTo(cx, ay - 2); }
        c.closePath(); c.fill(); c.stroke();
      }
      c.restore();
    }
  },

  /* ---- 3. Pulsgate (gapet öppnas/stängs periodiskt) ---- */
  pulse: {
    name: NAMES.pulse, intro: INTRO.pulse, timing: false, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const base = S.cfg.gap + 34;
      const amp = Math.min(46, 20 + lv * 2);
      return { fam: "pulse", x, w: 78, gapY, baseGap: base,
        gap: base, passed: false, ph: R.range(0, TAU), t: 0,
        amp, period: Math.max(1.9, 2.7 - lv * 0.04) };
    },
    update(ob, dt) {
      ob.t += dt;
      ob.gap = ob.baseGap + Math.sin((ob.t / ob.period) * TAU + ob.ph) * ob.amp;
      if (ob.gap < 130) ob.gap = 130; // validerad minsta öppning
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
      const g = this.gapNow(ob);
      return (by - br < g.top + 3 || by + br > g.bot - 3);
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      // pilar som visar pulsriktning (kontur + glöd = tydligare)
      const openness = (ob.gap - 130) / Math.max(1, ob.baseGap + ob.amp - 130);
      const cx = ob.x + ob.w / 2;
      const dir = Math.cos((ob.t / ob.period) * TAU + ob.ph) > 0 ? 1 : -1;
      c.save();
      c.globalAlpha = 0.35 + 0.3 * openness;
      c.fillStyle = openness > 0.45 ? "#b8f0c0" : "#ffb3b3";
      c.beginPath(); c.arc(cx, ob.gapY, 20, 0, TAU); c.fill();
      c.globalAlpha = 0.6 + 0.35 * openness;
      c.fillStyle = openness > 0.45 ? "#e8fff0" : "#ffe0e0";
      c.strokeStyle = "#2b2118"; c.lineWidth = 2.5;
      for (const s of [-1, 1]) {
        const yy = ob.gapY + s * 13 * dir;
        c.beginPath();
        c.moveTo(cx - 10, yy - s * 7 * dir); c.lineTo(cx + 10, yy - s * 7 * dir); c.lineTo(cx, yy + s * 4 * dir);
        c.closePath(); c.fill(); c.stroke();
      }
      c.restore();
    }
  },

  /* ---- 4. Vindtunnel (vertikal zon som påverkar fysik) ---- */
  wind: {
    name: NAMES.wind, intro: INTRO.wind, timing: false, w: 120,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const dir = R.chance(0.5) ? -1 : 1; // -1 = uppvind, +1 = nedvind
      const frac = Math.min(0.45, 0.26 + lv * 0.012);
      return { fam: "wind", x, w: 120, gapY, gap: S.cfg.gap + 20,
        passed: false, ph: R.range(0, TAU), t: 0,
        accel: dir * frac * 1500, dir };
    },
    update(ob, dt) { ob.t += dt; },
    collide(ob, bx, by, br) { return corridorHit(ob, bx, by, br); }, // grind + vindknuff (dödar aldrig direkt UTANFÖR grind — men grinden kräver passage)
    draw(c, ob, S) {
      window.FX.drawGate(c, ob, S);
      const gy = S.H - S.groundH;
      const F = window.FX;
      // metallstolpar med bultar
      for (const px of [ob.x - 6, ob.x + ob.w - 4]) {
        const g = c.createLinearGradient(px, 0, px + 10, 0);
        g.addColorStop(0, "#5d7186"); g.addColorStop(0.5, "#aebfd0"); g.addColorStop(1, "#3d4c5c");
        c.fillStyle = g;
        c.fillRect(px, 40, 10, gy - 40);
        c.fillStyle = "#2b2118";
        c.fillRect(px, 40, 10, 3); c.fillRect(px, gy - 3, 10, 3);
        c.fillStyle = "rgba(255,255,255,0.5)";
        c.fillRect(px + 2, 44, 2, gy - 48);
      }
      // vimplar som vajar i vindriktningen
      for (const [fx, fy] of [[ob.x - 1, 52], [ob.x + ob.w - 9, 52]]) {
        const wave = Math.sin(S.time * 9 + ob.ph + fx) * 4;
        c.save();
        c.fillStyle = S.world.pipe[1];
        c.strokeStyle = "#2b2118"; c.lineWidth = 1.5;
        c.beginPath();
        if (ob.dir < 0) { // uppvind: vimpeln pekar upp
          c.moveTo(fx, fy + 12); c.quadraticCurveTo(fx + 10, fy + 8 + wave, fx + 19, fy + 2 + wave);
          c.lineTo(fx + 10, fy + 1); c.quadraticCurveTo(fx + 5, fy + 6, fx, fy + 8);
        } else { // nedvind: vimpeln pekar ner
          c.moveTo(fx, fy); c.quadraticCurveTo(fx + 10, fy + 4 + wave, fx + 19, fy + 10 + wave);
          c.lineTo(fx + 10, fy + 11); c.quadraticCurveTo(fx + 5, fy + 6, fx, fy + 4);
        }
        c.closePath(); c.fill(); c.stroke();
        c.restore();
      }
      // strömmar (mörk underlag + mättad färg = läsbart mot alla himlar)
      const streamCol = WIND_RULES_ON ? (ob.dir < 0 ? "#3fd9a8" : "#f2a33a") : (ob.dir < 0 ? "#3fa9e0" : "#ef7d23"); // windRules: thermal colours (mint lift / amber push)
      c.save();
      c.lineCap = "round";
      const n = 5;
      for (let i = 0; i < n; i++) {
        const lx = ob.x + 12 + (i / (n - 1)) * (ob.w - 24);
        const flow = (S.time * (140 + i * 22) + ob.ph * 60) % (gy - 80);
        const y = ob.dir < 0 ? gy - 40 - flow : 60 + flow;
        const a = 0.45 + 0.4 * (1 - Math.abs(y - gy / 2) / (gy / 2));
        const drawArrow = () => {
          c.beginPath();
          if (ob.dir < 0) { c.moveTo(lx, y + 22); c.lineTo(lx, y - 6); c.moveTo(lx - 5, y + 2); c.lineTo(lx, y - 6); c.lineTo(lx + 5, y + 2); }
          else { c.moveTo(lx, y - 22); c.lineTo(lx, y + 6); c.moveTo(lx - 5, y - 2); c.lineTo(lx, y + 6); c.lineTo(lx + 5, y - 2); }
          c.stroke();
        };
        c.globalAlpha = a * 0.55; c.strokeStyle = "#2b2118"; c.lineWidth = 6;
        drawArrow();
        c.globalAlpha = a; c.strokeStyle = streamCol; c.lineWidth = 3;
        drawArrow();
        c.globalAlpha = a; c.strokeStyle = "rgba(255,255,255,0.85)"; c.lineWidth = 1.2;
        drawArrow();
      }
      c.restore();
    }
  },

  /* ---- 5. Pendel (svängande klot i öppningen) ---- */
  pendulum: {
    name: NAMES.pendulum, intro: INTRO.pendulum, timing: true, w: 90,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 70, 235);
      const L = gap * 0.44;
      return { fam: "pendulum", x, w: 90, gapY, gap,
        passed: false, ph: R.range(0, TAU), t: 0,
        L, bobR: 16, amp: Math.min(L * 0.95, 80 + lv * 2.2),
        period: Math.max(2.1, 3.3 - lv * 0.05), hubX: x + 45, hubY: 0 };
    },
    update(ob, dt) { ob.t += dt; },
    bob(ob) {
      const a = Math.sin((ob.t / ob.period) * TAU + ob.ph) * ob.amp;
      return { x: ob.x + ob.w / 2 + a, y: ob.gapY };
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true; // grinden kräver passage (takflygning stoppas här)
      const b = this.bob(ob);
      const dx = bx - b.x, dy = by - b.y;
      return dx * dx + dy * dy < (br + ob.bobR - 3) * (br + ob.bobR - 3);
    },
    draw(c, ob, S) {
      window.FX.drawGate(c, ob, S);
      const cx = ob.x + ob.w / 2;
      const topY = 0;
      const b = this.bob(ob);
      // takfäste (platta + bultar)
      c.fillStyle = "#3d4c5c";
      c.strokeStyle = "#2b2118"; c.lineWidth = 2.5;
      c.beginPath(); c.rect(cx - 16, topY, 32, 12); c.fill(); c.stroke();
      c.fillStyle = "rgba(255,255,255,0.5)";
      c.beginPath(); c.arc(cx - 9, topY + 6, 2, 0, TAU); c.arc(cx + 9, topY + 6, 2, 0, TAU); c.fill();
      // kedja (länkar längs armen)
      c.strokeStyle = "#2b2118"; c.lineWidth = 6; c.lineCap = "round";
      c.beginPath(); c.moveTo(cx, topY + 12); c.lineTo(b.x, b.y); c.stroke();
      c.strokeStyle = "#8a99aa"; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(cx, topY + 12); c.lineTo(b.x, b.y); c.stroke();
      c.fillStyle = "#2b2118";
      const segs = 5;
      for (let i = 1; i < segs; i++) {
        const lx = cx + (b.x - cx) * (i / segs), ly = topY + 12 + (b.y - topY - 12) * (i / segs);
        c.beginPath(); c.arc(lx, ly, 2.5, 0, TAU); c.fill();
      }
      // klot med piggar + metallglans
      const g = c.createRadialGradient(b.x - 6, b.y - 6, 2, b.x, b.y, ob.bobR + 6);
      g.addColorStop(0, "#ffd9a0"); g.addColorStop(0.55, "#e8763a"); g.addColorStop(1, "#7a2f14");
      c.fillStyle = g;
      c.beginPath(); c.arc(b.x, b.y, ob.bobR, 0, TAU); c.fill();
      c.strokeStyle = "#2b2118"; c.lineWidth = 2.5; c.stroke();
      // roterande glint (visar att klotet snurrar)
      c.save();
      c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 3; c.lineCap = "round";
      c.beginPath(); c.arc(b.x, b.y, ob.bobR - 5, ob.t * 0.8, ob.t * 0.8 + 0.9); c.stroke();
      c.restore();
      c.fillStyle = "#2b2118";
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + ob.t * 0.8;
        const sx = b.x + Math.cos(a) * ob.bobR, sy = b.y + Math.sin(a) * ob.bobR;
        c.beginPath(); c.arc(sx, sy, 3.4, 0, TAU); c.fill();
        c.fillStyle = "rgba(255,255,255,0.35)";
        c.beginPath(); c.arc(sx - 1, sy - 1, 1.2, 0, TAU); c.fill();
        c.fillStyle = "#2b2118";
      }
      c.fillStyle = "rgba(255,255,255,0.6)";
      c.beginPath(); c.arc(b.x - 5, b.y - 6, 3.5, 0, TAU); c.fill();
    }
  },

  /* ---- 6. Fallande sten (varning → fall → ofarlig) ---- */
  rock: {
    name: NAMES.rock, intro: INTRO.rock, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      return { fam: "rock", x, w: 78, gapY, gap: Math.max(S.cfg.gap + 40, 190),
        passed: false, ph: R.range(0, TAU), t: 0,
        warn: Math.max(0.85, 1.35 - lv * 0.02), // varningstid (min 0.85 s)
        rockW: 44, rockH: 38, vy: 0, ry: 0, state: "warn", warnOn: false, tw: 0 };
    },
    /* A6 (P1-3): avståndsstyrd tajming. Tidigare startade varningstimern vid spawn (utanför bild), så
       fallet sammanföll med att fågeln passerade (L13–17) eller skedde osynligt utanför bild (L18+).
       Nu: stenen landar senast när kolumnen är LAND_LEAD s före fågeln; fallet startar så att det hinns
       med; varningen börjar `warn` s före fallet (kantmarkör medan kolumnen ännu är utanför bild). */
    LAND_LEAD: 0.10,
    fallTime(ob, env) {
      const gy = env.H - env.groundH;
      const d = Math.max(0, Math.min(ob.gapY + ob.gap / 2, gy) - 4 - (ob.gapY - ob.gap / 2 - ob.rockH - 6));
      const a = 1500 * 1.7, v0 = 60;
      return (-v0 + Math.sqrt(v0 * v0 + 2 * a * d)) / a;
    },
    fallX(ob, env) { // kolumnens x när fallet ska starta
      const sp = env.curSpeed || (env.cfg && env.cfg.speed) || 200;
      return env.bird.x + 11 + sp * (this.LAND_LEAD + this.fallTime(ob, env));
    },
    warningVisible(ob, env) { return ob.state === "warn" && !!ob.warnOn; },
    update(ob, dt, env) {
      ob.t += dt;
      const gy = env.H - env.groundH;
      const topY = ob.gapY - ob.gap / 2 - ob.rockH - 6;
      if (ob.state === "warn") {
        ob.ry = topY;
        const sp = env.curSpeed || (env.cfg && env.cfg.speed) || 200;
        const xf = this.fallX(ob, env);
        if (!ob.warnOn && ob.x <= xf + sp * ob.warn) ob.warnOn = true;
        if (ob.warnOn) ob.tw = (ob.tw || 0) + dt;
        if (ob.x <= xf) { ob.state = "fall"; ob.vy = 60; }
      } else if (ob.state === "fall") {
        ob.vy += 1500 * 1.7 * dt;
        ob.ry += ob.vy * dt;
        const floor = Math.min(ob.gapY + ob.gap / 2, gy) - 4;
        if (ob.ry >= floor) { ob.ry = floor; ob.state = "rest"; ob.tRest = 0; }
      } else if (ob.state === "rest") {
        ob.tRest += dt;
        if (ob.tRest > 0.45) ob.state = "gone";
      }
    },
    rockRect(ob) {
      return { x: ob.x + (ob.w - ob.rockW) / 2, y: ob.ry, w: ob.rockW, h: ob.rockH };
    },
    collide(ob, bx, by, br) {
      // grinden kräver ALLTID passage (även under varning/före fallet);
      // stenen träffar bara när den faller/vilar.
      if (corridorHit(ob, bx, by, br)) return true;
      if (ob.state === "warn" || ob.state === "gone") return false;
      const r = this.rockRect(ob);
      const cx = clamp(bx, r.x + 3, r.x + r.w - 3), cy = clamp(by, r.y + 3, r.y + r.h - 3);
      const dx = bx - cx, dy = by - cy;
      return dx * dx + dy * dy < (br - 2) * (br - 2);
    },
    draw(c, ob, S) {
      window.FX.drawGate(c, ob, S);
      const r = this.rockRect(ob);
      if (ob.state === "warn" && ob.warnOn !== false && ob.x + ob.w * 0.5 > S.W - 4) {
        // A6: kantmarkör medan kolumnen fortfarande är utanför bild (pulserande ⚠ vid högerkanten)
        const my = ob.gapY - ob.gap / 2 - 26;
        c.save();
        c.globalAlpha = 0.65 + 0.3 * Math.sin(S.time * 14);
        c.fillStyle = "#ffcf3f"; c.strokeStyle = "#2b2118"; c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(S.W - 30, my + 12); c.lineTo(S.W - 8, my + 12); c.lineTo(S.W - 19, my - 8); c.closePath();
        c.fill(); c.stroke();
        c.fillStyle = "#2b2118"; c.fillRect(S.W - 20, my - 2, 2.4, 7); c.fillRect(S.W - 20, my + 7, 2.4, 2.4);
        c.restore();
      }
      if (ob.state === "warn" && ob.warnOn !== false) {
        // spöksten i taket + streckad fallkolumn så spelaren ser VAR den faller
        const jx = Math.sin(S.time * 40) * 2;
        c.save();
        c.globalAlpha = 0.55;
        drawRockShape(c, r.x + jx, r.y, r.w, r.h, S);
        c.restore();
        c.save();
        c.globalAlpha = 0.4 + 0.15 * Math.sin(S.time * 14);
        c.strokeStyle = "#ffcf3f"; c.lineWidth = 2.5;
        c.setLineDash([8, 8]);
        c.strokeRect(r.x - 5, 0, r.w + 10, ob.gapY + ob.gap / 2);
        c.setLineDash([]);
        // fallande pilar i kolumnen (visar riktning — pulserar nedåt)
        c.fillStyle = "#ffcf3f";
        const drop = (S.time * 90) % 44;
        for (let ay = 40 + drop; ay < ob.gapY + ob.gap / 2 - 10; ay += 44) {
          c.globalAlpha = 0.75;
          c.beginPath();
          c.moveTo(r.x + r.w / 2 - 8, ay); c.lineTo(r.x + r.w / 2 + 8, ay); c.lineTo(r.x + r.w / 2, ay + 9);
          c.closePath(); c.fill();
        }
        c.restore();
        // blinkande varningsskylt överst (alltid synlig)
        const blink = Math.sin(S.time * 14) > 0;
        c.save();
        c.globalAlpha = blink ? 1 : 0.35;
        c.fillStyle = "#ffcf3f";
        c.strokeStyle = "#2b2118"; c.lineWidth = 3;
        c.beginPath();
        const cx = ob.x + ob.w / 2, cy = Math.max(30, ob.gapY - ob.gap / 2 - 46);
        c.moveTo(cx, cy - 18); c.lineTo(cx + 18, cy + 12); c.lineTo(cx - 18, cy + 12);
        c.closePath(); c.fill(); c.stroke();
        c.fillStyle = "#2b2118";
        c.font = "900 20px sans-serif"; c.textAlign = "center";
        c.fillText("!", cx, cy + 8);
        c.restore();
      } else if (ob.state === "fall" || ob.state === "rest") {
        const fade = ob.state === "rest" ? clamp(1 - ob.tRest / 0.45, 0, 1) : 1;
        c.save(); c.globalAlpha = fade;
        drawRockShape(c, r.x, r.y, r.w, r.h, S);
        c.restore();
        if (ob.state === "fall") {
          c.save(); c.globalAlpha = 0.35; c.fillStyle = "#fff";
          c.fillRect(r.x + 6, r.y - 26, r.w - 12, 22);
          c.restore();
        }
      }
      // damm vid landning
      if (ob.state === "rest" && ob.tRest < 0.25) {
        c.save(); c.globalAlpha = 0.6 * (1 - ob.tRest / 0.25);
        c.fillStyle = "#cbb59a";
        c.beginPath(); c.ellipse(r.x + r.w / 2, r.y + r.h, 26, 8, 0, 0, TAU); c.fill();
        c.restore();
      }
    }
  },

  /* ---- 7. Laserbarriär (av → varning → på, periodiskt) ---- */
  laser: {
    name: NAMES.laser, intro: INTRO.laser, timing: true, w: 100,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const toff = Math.max(1.0, 1.9 - lv * 0.03);
      return { fam: "laser", x, w: 100, gapY, gap: Math.max(S.cfg.gap + 50, 210),
        passed: false, ph: R.range(0, TAU), t: R.range(0, 0.6),
        beamOff: gapY + R.range(-20, 20),
        toff, twin_warn: 0.5, ton: 1.25 }; // Restored O2 baseline; 0.8 s B1 timing requires Martin’s separate approval
    },
    update(ob, dt) { ob.t += dt; },
    phase(ob) {
      const cyc = ob.toff + ob.twin_warn + ob.ton;
      const tt = ((ob.t % cyc) + cyc) % cyc;
      if (tt < ob.toff) return "off";
      if (tt < ob.toff + ob.twin_warn) return "warn";
      return "on";
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true; // grinden kräver passage
      if (this.phase(ob) !== "on") return false;
      if (bx + br <= ob.x - 2 || bx - br >= ob.x + ob.w + 2) return false;
      return Math.abs(by - ob.beamOff) < br + 5;
    },
    draw(c, ob, S) {
      window.FX.drawGate(c, ob, S);
      const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
      const ph = this.phase(ob);
      const lensCol = ph === "on" ? "#ff5b5b" : ph === "warn" ? "#ffb830" : "#7a8a9a";
      // sändarhus (metall + lins som visar tillstånd)
      for (const [hx, hy] of [[ob.x - 8, top - 30], [ob.x + ob.w - 6, top - 30], [ob.x - 8, bot], [ob.x + ob.w - 6, bot]]) {
        const g = c.createLinearGradient(hx, 0, hx + 14, 0);
        g.addColorStop(0, "#3d4c5c"); g.addColorStop(0.5, "#8a99aa"); g.addColorStop(1, "#2b3540");
        c.fillStyle = g;
        c.fillRect(hx, hy, 14, 30);
        c.fillStyle = "#2b2118";
        c.fillRect(hx, hy, 14, 3); c.fillRect(hx, hy + 27, 14, 3);
        c.fillStyle = lensCol;
        c.beginPath(); c.arc(hx + 7, hy + 15, 4, 0, TAU); c.fill();
        c.fillStyle = "rgba(255,255,255,0.7)";
        c.beginPath(); c.arc(hx + 6, hy + 14, 1.4, 0, TAU); c.fill();
      }
      // svaga ledskenor genom hela öppningen (läsbarhet)
      c.save();
      c.globalAlpha = 0.22;
      c.fillStyle = "#2b2118";
      c.fillRect(ob.x - 5, top, 8, bot - top);
      c.fillRect(ob.x + ob.w - 3, top, 8, bot - top);
      c.restore();
      const blink = ph === "warn" ? (Math.sin(S.time * 18) > 0) : true;
      // stråle
      c.save();
      if (ph === "off") {
        c.globalAlpha = 0.25; c.fillStyle = "#ff6b6b";
        for (let dx = ob.x; dx < ob.x + ob.w; dx += 14) {
          c.beginPath(); c.arc(dx, ob.beamOff, 2, 0, TAU); c.fill();
        }
      } else if (ph === "warn") {
        c.globalAlpha = blink ? 0.8 : 0.2;
        c.fillStyle = "#ffb830";
        c.fillRect(ob.x, ob.beamOff - 4, ob.w, 8);
        // ⚡-glyf: formkodad varning (inte bara färg/blink)
        c.globalAlpha = blink ? 1 : 0.3;
        c.fillStyle = "#2b2118";
        c.font = "bold 17px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("⚡", ob.x + ob.w / 2, ob.beamOff - 16);
        // varningspilar längs strålen (pulserar inåt mot mitten)
        c.fillStyle = "#fff";
        const slide = (S.time * 60) % 24;
        for (let dx = ob.x + 8 + slide; dx < ob.x + ob.w - 8; dx += 24) {
          c.beginPath();
          c.moveTo(dx - 5, ob.beamOff - 5); c.lineTo(dx + 3, ob.beamOff); c.lineTo(dx - 5, ob.beamOff + 5);
          c.lineTo(dx - 2, ob.beamOff);
          c.closePath(); c.fill();
        }
      } else {
        // A9: skiktad glöd i stället för shadowBlur (blur är dyrt vid mjukvaru-rastrering/svaga GPU:er)
        c.fillStyle = "rgba(255,59,59,0.18)"; c.fillRect(ob.x, ob.beamOff - 16, ob.w, 32);
        c.fillStyle = "rgba(255,59,59,0.32)"; c.fillRect(ob.x, ob.beamOff - 10, ob.w, 20);
        c.fillStyle = "#ff5b5b";
        c.fillRect(ob.x, ob.beamOff - 6, ob.w, 12);
        c.fillStyle = "#fff";
        c.fillRect(ob.x, ob.beamOff - 2, ob.w, 4);
        // diagonala ränder: mönsterkodad fara (läsbar även utan färgseende)
        c.save();
        c.beginPath(); c.rect(ob.x, ob.beamOff - 6, ob.w, 12); c.clip();
        c.strokeStyle = "rgba(43,33,24,0.55)"; c.lineWidth = 4;
        for (let dx = -12; dx < ob.w + 12; dx += 12) {
          c.beginPath();
          c.moveTo(ob.x + dx, ob.beamOff + 8); c.lineTo(ob.x + dx + 9, ob.beamOff - 8);
          c.stroke();
        }
        c.restore();
      }
      c.restore();
    }
  },

  /* ---- 8. Rotorsåg (roterande klinga som åker vertikalt) ---- */
  blade: {
    name: NAMES.blade, intro: INTRO.blade, timing: true, w: 90,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 80, 245);
      return { fam: "blade", x, w: 90, gapY, gap,
        passed: false, ph: R.range(0, TAU), t: 0,
        bladeR: 18, amp: Math.min(gap / 2 - 36, 55 + lv * 2),
        period: Math.max(1.9, 2.9 - lv * 0.03), spin: 0 };
    },
    update(ob, dt) {
      ob.t += dt;
      ob.spin += dt * 11;
      ob.by = ob.gapY + Math.sin((ob.t / ob.period) * TAU + ob.ph) * ob.amp;
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true; // grinden kräver passage
      const cx = ob.x + ob.w / 2, cy = ob.by == null ? ob.gapY : ob.by;
      const dx = bx - cx, dy = by - cy;
      return dx * dx + dy * dy < (br + ob.bladeR - 3) * (br + ob.bladeR - 3);
    },
    draw(c, ob, S) {
      window.FX.drawGate(c, ob, S);
      const cx = ob.x + ob.w / 2, cy = ob.by == null ? ob.gapY : ob.by;
      // skena (metall + ändstopp)
      c.save();
      const rg = c.createLinearGradient(cx - 4, 0, cx + 4, 0);
      rg.addColorStop(0, "#3d4c5c"); rg.addColorStop(0.5, "#aebfd0"); rg.addColorStop(1, "#3d4c5c");
      c.fillStyle = rg;
      c.fillRect(cx - 4, ob.gapY - ob.gap / 2, 8, ob.gap);
      c.fillStyle = "#2b2118";
      c.fillRect(cx - 7, ob.gapY - ob.gap / 2 - 4, 14, 6);
      c.fillRect(cx - 7, ob.gapY + ob.gap / 2 - 2, 14, 6);
      c.restore();
      // klinga (rörelseoskärpa + metall + nav)
      c.save();
      c.translate(cx, cy);
      c.globalAlpha = 0.25;
      c.fillStyle = "#cfd9e2";
      c.beginPath(); c.arc(0, 0, ob.bladeR + 4, ob.spin - 1.1, ob.spin - 0.2); c.lineTo(0, 0); c.closePath(); c.fill();
      c.globalAlpha = 1;
      c.rotate(ob.spin);
      const g = c.createRadialGradient(-4, -4, 2, 0, 0, ob.bladeR + 4);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "#9fb2c4"); g.addColorStop(0.85, "#6b7d90"); g.addColorStop(1, "#4a5a6a");
      c.fillStyle = g;
      c.beginPath();
      const teeth = 9;
      for (let i = 0; i <= teeth * 2; i++) {
        const a = (i / (teeth * 2)) * TAU;
        const r = i % 2 === 0 ? ob.bladeR + 4 : ob.bladeR - 3;
        i === 0 ? c.moveTo(Math.cos(a) * r, Math.sin(a) * r) : c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath(); c.fill();
      c.strokeStyle = "#2b2118"; c.lineWidth = 2.5; c.stroke();
      c.fillStyle = "#e23b3b";
      c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill();
      c.strokeStyle = "#7a1d1d"; c.lineWidth = 2; c.stroke();
      c.restore();
      // varningsram med glöd (rundad, mjuk)
      c.save();
      c.globalAlpha = 0.3 + 0.2 * Math.sin(S.time * 6 + ob.ph);
      c.strokeStyle = "#ff6b6b"; c.lineWidth = 6; c.lineCap = "round";
      c.beginPath();
      if (c.roundRect) c.roundRect(ob.x - 3, ob.gapY - ob.gap / 2, ob.w + 6, ob.gap, 10);
      else c.rect(ob.x - 3, ob.gapY - ob.gap / 2, ob.w + 6, ob.gap);
      c.stroke();
      c.globalAlpha = 0.8;
      c.strokeStyle = "#ffd0d0"; c.lineWidth = 2;
      c.stroke();
      c.restore();
    }
  },

  /* ---- Vindby (kort, varnad knuff; ingen fast tunnel). Physics via sim-core.windAccel when active. ---- */
  gust: {
    name: NAMES.gust, intro: INTRO.gust, timing: false, w: 140,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const dir = R.chance(0.5) ? -1 : 1;
      const frac = Math.min(0.42, 0.20 + lv * 0.008);
      return { fam: "gust", x, w: 140, gapY, gap: S.cfg.gap + 28,
        passed: false, ph: R.range(0, TAU), t: 0,
        accel: dir * frac * 1500, dir,
        period: Math.max(1.8, 2.6 - lv * 0.03),
        burst: Math.max(0.45, 0.85 - lv * 0.008),
        warnT: 0.45, active: false, warnOn: false };
    },
    phase(ob) {
      const u = ((ob.t / ob.period) + (ob.ph / TAU)) % 1;
      // 0..warnT/period = warn, then burst, then rest
      const w = ob.warnT / ob.period, b = ob.burst / ob.period;
      if (u < w) return "warn";
      if (u < w + b) return "on";
      return "off";
    },
    update(ob, dt) {
      ob.t += dt;
      const p = this.phase(ob);
      ob.warnOn = p === "warn";
      ob.active = p === "on";
    },
    collide(ob, bx, by, br) { return false; }, // zone only pushes; never a solid hit
    draw(c, ob, S) {
      window.FX.drawGate(c, ob, S); // framing posts only (no solid hit in the sim)
      const gy = S.H - S.groundH;
      const col = ob.dir < 0 ? "#3fd9a8" : "#f2a33a";
      const a = ob.active ? 0.28 : ob.warnOn ? 0.16 + 0.14 * Math.abs(Math.sin((S.time || 0) * 10)) : 0.07;
      c.save();
      c.fillStyle = col; c.globalAlpha = a;
      c.fillRect(ob.x, 40, ob.w, gy - 40);
      // warning glint
      if (ob.warnOn || ob.active) {
        c.globalAlpha = ob.active ? 0.85 : 0.55 + 0.4 * Math.abs(Math.sin((S.time || 0) * 12));
        c.strokeStyle = "#fff4c0"; c.lineWidth = 4; c.strokeRect(ob.x + 2, 44, ob.w - 4, gy - 48);
      }
      // stream arrows
      c.lineCap = "round";
      const n = 5;
      for (let i = 0; i < n; i++) {
        const lx = ob.x + 16 + (i / (n - 1)) * (ob.w - 32);
        const flow = ((S.time || 0) * (150 + i * 20) + ob.ph * 40) % (gy - 80);
        const y = ob.dir < 0 ? gy - 40 - flow : 60 + flow;
        c.globalAlpha = (ob.active ? 0.9 : 0.4);
        c.strokeStyle = "#2b2118"; c.lineWidth = 6;
        c.beginPath();
        if (ob.dir < 0) { c.moveTo(lx, y + 18); c.lineTo(lx, y - 6); c.moveTo(lx - 5, y + 2); c.lineTo(lx, y - 6); c.lineTo(lx + 5, y + 2); }
        else { c.moveTo(lx, y - 18); c.lineTo(lx, y + 6); c.moveTo(lx - 5, y - 2); c.lineTo(lx, y + 6); c.lineTo(lx + 5, y - 2); }
        c.stroke();
        c.strokeStyle = col; c.lineWidth = 3; c.stroke();
      }
      c.restore();
    }
  },

  /* ---- Dubbelglugg: en pelare, två trånga öppningar. gapY = den närmare/övre; gapY2 den andra. ---- */
  narrow: {
    name: NAMES.narrow, intro: INTRO.narrow, timing: false, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const each = Math.max(118, (S.cfg.gap || 200) - 16 - Math.min(36, lv * 0.7));
      const mid = 36 + Math.min(28, lv);
      const topM = 110 + each / 2, botM = S.H - S.groundH - 95 - each / 2;
      let y1 = clamp(gapY - (each + mid) / 2, topM, botM);
      let y2 = y1 + each / 2 + mid + each / 2;
      if (y2 > botM) { y2 = botM; y1 = y2 - each - mid; }
      if (y1 < topM) { y1 = topM; y2 = y1 + each + mid; }
      return { fam: "narrow", x, w: 78, gapY: y1, gap: each, gapY2: y2, gap2: each,
        mid, passed: false, ph: R.range(0, TAU), t: 0 };
    },
    update(ob, dt) { ob.t += dt; },
    inGap(ob, by, br, y, g) { return by - br >= y - g / 2 + 3 && by + br <= y + g / 2 - 3; },
    collide(ob, bx, by, br) {
      if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
      if (this.inGap(ob, by, br, ob.gapY, ob.gap)) return false;
      if (this.inGap(ob, by, br, ob.gapY2, ob.gap2)) return false;
      return true;
    },
    draw(c, ob, S) {
      // draw as two stacked pipe-pairs by temporarily swapping gap fields
      const y = ob.gapY, g = ob.gap;
      window.FX.drawPipePair(c, ob, S);
      ob.gapY = ob.gapY2; ob.gap = ob.gap2;
      window.FX.drawPipePair(c, ob, S);
      ob.gapY = y; ob.gap = g;
      // chevrons pointing at both openings
      c.save();
      c.fillStyle = "#fff4c0"; c.strokeStyle = "#2b2118"; c.lineWidth = 2;
      const cx = ob.x + ob.w / 2;
      for (const yy of [ob.gapY, ob.gapY2]) {
        c.beginPath(); c.arc(cx, yy, 5, 0, TAU); c.fill(); c.stroke();
      }
      c.restore();
    }
  },

  /* ---- Svängstock: en stock svänger som en vindrutetorkare genom gapet. Öppning vid extrema. ---- */
  swinglog: {
    name: NAMES.swinglog, intro: INTRO.swinglog, timing: true, w: 90,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 50, 220);
      const L = gap * 0.46;
      const ob = { fam: "swinglog", x, w: 90, gapY, gap,
        passed: false, ph: R.range(0, TAU), t: 0,
        L, logR: 11, ang: 0,
        amp: Math.min(1.15, 0.85 + lv * 0.008),
        period: Math.max(2.2, 3.1 - lv * 0.035) };
      // Balansfix (merge): rättvis fas. Med slumpad fas kunde armen korsa lodlinjen precis när fågeln når pelaren, och det
      // säkra bandet under navet (≈ 0,43·gap − 33 px) är smalare än en flaxbåge (≈ 64 px) ⇒ ingen väg alls (≈ 90 dödsfall per
      // 1000 passerade mot < 6 för övriga familjer). Som laser (toff ≥ need) och istappen (fallX från fågeln) bestämmer
      // Director fönstret: armen står i ytterläget på utgångssidan när fågeln når pelarens mitt (vid spawnfarten). Samma
      // RNG-förbrukning (ph dras ovan) ⇒ resten av banan oförändrad; utseende och hitbox oförändrade.
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      const tArr = Math.max(0, (x + ob.w / 2 - bx) / v);
      ob.ph = (((Math.PI / 2 - TAU * tArr / ob.period) % TAU) + TAU) % TAU;
      return ob;
    },
    update(ob, dt) {
      ob.t += dt;
      ob.ang = Math.sin((ob.t / ob.period) * TAU + ob.ph) * ob.amp;
    },
    logEnds(ob) {
      const cx = ob.x + ob.w / 2, cy = ob.gapY;
      const a = ob.ang - Math.PI / 2; // 0 = hanging down
      return { cx, cy, x1: cx + Math.cos(a) * ob.L, y1: cy + Math.sin(a) * ob.L,
        x0: cx - Math.cos(a) * ob.L * 0.15, y0: cy - Math.sin(a) * ob.L * 0.15, a };
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const e = this.logEnds(ob);
      // capsule (segment + radius), fair: 3 px smaller than visual
      const dx = e.x1 - e.x0, dy = e.y1 - e.y0, L2 = dx * dx + dy * dy || 1;
      let t = ((bx - e.x0) * dx + (by - e.y0) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = e.x0 + t * dx, py = e.y0 + t * dy;
      const rr = br + ob.logR - 3;
      return (bx - px) * (bx - px) + (by - py) * (by - py) < rr * rr;
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S); // solid skinned column: the sim hit is the whole column (corridorHit)
      const e = this.logEnds(ob);
      c.save();
      // warning glint at the ends when the log crosses the centre
      const crossing = Math.abs(ob.ang) < 0.35;
      if (crossing) {
        c.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin((S.time || 0) * 14));
        c.strokeStyle = "#ffe27a"; c.lineWidth = 8; c.lineCap = "round";
        c.beginPath(); c.moveTo(e.x0, e.y0); c.lineTo(e.x1, e.y1); c.stroke();
      }
      c.globalAlpha = 1;
      c.strokeStyle = "#2b2118"; c.lineWidth = ob.logR * 2 + 4; c.lineCap = "round";
      c.beginPath(); c.moveTo(e.x0, e.y0); c.lineTo(e.x1, e.y1); c.stroke();
      const g = c.createLinearGradient(e.x0, e.y0, e.x1, e.y1);
      g.addColorStop(0, "#6B3B18"); g.addColorStop(0.5, "#C98A4B"); g.addColorStop(1, "#5A2E10");
      c.strokeStyle = g; c.lineWidth = ob.logR * 2; c.beginPath(); c.moveTo(e.x0, e.y0); c.lineTo(e.x1, e.y1); c.stroke();
      // bark rings
      c.strokeStyle = "rgba(40,24,10,0.45)"; c.lineWidth = 2;
      for (let i = 1; i <= 4; i++) {
        const u = i / 5, lx = e.x0 + (e.x1 - e.x0) * u, ly = e.y0 + (e.y1 - e.y0) * u;
        c.beginPath(); c.arc(lx, ly, ob.logR - 1, e.a, e.a + 1.2); c.stroke();
      }
      c.fillStyle = "#3D2A14";
      c.beginPath(); c.arc(e.cx, e.cy, 5, 0, TAU); c.fill();
      c.restore();
    }
  },

  /* ---- Istappar (Vinter): varning → fall genom gapets kanter, vila, borta. Som rock men 3 spetsar. ---- */
  icicle: {
    name: NAMES.icicle, intro: INTRO.icicle, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      return { fam: "icicle", x, w: 78, gapY, gap: Math.max(S.cfg.gap + 36, 188),
        passed: false, ph: R.range(0, TAU), t: 0,
        warn: Math.max(0.85, 1.3 - lv * 0.018),
        n: 3, h: 28, vy: 0, iy: 0, state: "warn", warnOn: false, tw: 0, side: R.chance(0.5) ? -1 : 1 };
    },
    LAND_LEAD: 0.10,
    fallTime(ob, env) {
      const d = Math.max(40, ob.gap * 0.85);
      const a = 1500 * 1.55, v0 = 50;
      return (-v0 + Math.sqrt(v0 * v0 + 2 * a * d)) / a;
    },
    fallX(ob, env) {
      const sp = env.curSpeed || (env.cfg && env.cfg.speed) || 200;
      return env.bird.x + 11 + sp * (this.LAND_LEAD + this.fallTime(ob, env));
    },
    update(ob, dt, env) {
      ob.t += dt;
      const topY = ob.gapY - ob.gap / 2 + 2;
      if (ob.state === "warn") {
        ob.iy = topY;
        const sp = env.curSpeed || (env.cfg && env.cfg.speed) || 200;
        const xf = this.fallX(ob, env);
        if (!ob.warnOn && ob.x <= xf + sp * ob.warn) ob.warnOn = true;
        if (ob.warnOn) ob.tw = (ob.tw || 0) + dt;
        if (ob.x <= xf) { ob.state = "fall"; ob.vy = 50; }
      } else if (ob.state === "fall") {
        ob.vy += 1500 * 1.55 * dt;
        ob.iy += ob.vy * dt;
        const floor = ob.gapY + ob.gap / 2 - 6;
        if (ob.iy + ob.h >= floor) { ob.iy = floor - ob.h; ob.state = "rest"; ob.tRest = 0; }
      } else if (ob.state === "rest") {
        ob.tRest += dt;
        if (ob.tRest > 0.4) ob.state = "gone";
      }
    },
    tips(ob) {
      const cx = ob.x + ob.w / 2 + ob.side * 16;
      const out = [];
      for (let i = 0; i < ob.n; i++) out.push({ x: cx + (i - 1) * 16, y: ob.iy, w: 12, h: ob.h });
      return out;
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      if (ob.state === "warn" || ob.state === "gone") return false;
      for (const r of this.tips(ob)) {
        const cx = clamp(bx, r.x, r.x + r.w), cy = clamp(by, r.y, r.y + r.h);
        if ((bx - cx) * (bx - cx) + (by - cy) * (by - cy) < (br - 2) * (br - 2)) return true;
      }
      return false;
    },
    drawTele(c, ob, S) {
      if (ob.state !== "warn" || !ob.warnOn) return;
      c.save();
      c.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin((S.time || 0) * 14));
      c.strokeStyle = "#fff4c0"; c.lineWidth = 3;
      c.setLineDash([6, 5]);
      c.strokeRect(ob.x + 8, ob.gapY - ob.gap / 2, ob.w - 16, ob.gap);
      c.setLineDash([]);
      c.restore();
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S); // solid skinned column: the sim hit is the whole column (corridorHit)
      if (ob.state === "gone") return;
      const tips = this.tips(ob);
      c.save();
      if (ob.state === "warn" && ob.warnOn) {
        c.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin((S.time || 0) * 14));
        c.strokeStyle = "#fff4c0"; c.lineWidth = 3;
        c.setLineDash([6, 5]);
        c.strokeRect(ob.x + 8, ob.gapY - ob.gap / 2, ob.w - 16, ob.gap);
        c.setLineDash([]);
      }
      c.globalAlpha = ob.state === "warn" ? 0.55 : 1;
      for (const r of tips) {
        const g = c.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
        g.addColorStop(0, "#FFFFFF"); g.addColorStop(0.5, "#C8E8FF"); g.addColorStop(1, "#7FA6C8");
        c.fillStyle = g; c.strokeStyle = "#3A5A70"; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(r.x, r.y); c.lineTo(r.x + r.w, r.y); c.lineTo(r.x + r.w / 2, r.y + r.h); c.closePath();
        c.fill(); c.stroke();
        c.fillStyle = "rgba(255,255,255,0.6)";
        c.beginPath(); c.moveTo(r.x + r.w * 0.35, r.y + 3); c.lineTo(r.x + r.w * 0.5, r.y + r.h * 0.7); c.lineTo(r.x + r.w * 0.42, r.y + 3); c.fill();
      }
      c.restore();
    }
  },

  /* ---- Kokosnöt (Tropik): studsar vertikalt vid en sida av gapet, centrum ofta fritt. ---- */
  coconut: {
    name: NAMES.coconut, intro: INTRO.coconut, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 30, 186);
      const side = R.chance(0.5) ? -1 : 1;
      return { fam: "coconut", x, w: 78, gapY, gap,
        passed: false, ph: R.range(0, TAU), t: 0,
        r: 13, side, cy: gapY, cv: 0,
        amp: Math.min(gap * 0.38, 70 + lv * 1.2),
        period: Math.max(1.5, 2.2 - lv * 0.025) };
    },
    update(ob, dt) {
      ob.t += dt;
      // harmonic bounce (deterministic, no extra RNG)
      ob.cy = ob.gapY + Math.sin(ob.t * (TAU / ob.period) + ob.ph) * ob.amp;
      ob.cv = Math.cos(ob.t * (TAU / ob.period) + ob.ph) * ob.amp * (TAU / ob.period);
    },
    pos(ob) { return { x: ob.x + ob.w / 2 + ob.side * (ob.w * 0.18), y: ob.cy }; },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const p = this.pos(ob);
      const rr = br + ob.r - 3;
      return (bx - p.x) * (bx - p.x) + (by - p.y) * (by - p.y) < rr * rr;
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S); // solid skinned column: the sim hit is the whole column (corridorHit)
      const p = this.pos(ob);
      c.save();
      // motion shadow
      c.globalAlpha = 0.2; c.fillStyle = "#2b2118";
      c.beginPath(); c.ellipse(p.x, ob.gapY + ob.amp + 8, 10, 4, 0, 0, TAU); c.fill();
      c.globalAlpha = 1;
      const g = c.createRadialGradient(p.x - 4, p.y - 5, 2, p.x, p.y, ob.r + 2);
      g.addColorStop(0, "#E8C090"); g.addColorStop(0.45, "#8A4A18"); g.addColorStop(1, "#3A1E0A");
      c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, ob.r, 0, TAU); c.fill();
      c.strokeStyle = "#2b2118"; c.lineWidth = 2.4; c.stroke();
      c.strokeStyle = "rgba(40,20,8,0.5)"; c.lineWidth = 1.4;
      for (const a of [-0.6, 0.15, 0.8]) { c.beginPath(); c.arc(p.x, p.y, ob.r - 3, a, a + 0.7); c.stroke(); }
      c.fillStyle = "rgba(255,255,255,0.35)"; c.beginPath(); c.arc(p.x - 4, p.y - 5, 3, 0, TAU); c.fill();
      c.restore();
    }
  },

  /* ---- Kristallpuls (Magi): kärna vid en gapkant, aura pulserar efter en glint-varning. ---- */
  crystal: {
    name: NAMES.crystal, intro: INTRO.crystal, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 28, 184);
      return { fam: "crystal", x, w: 78, gapY, gap,
        passed: false, ph: R.range(0, TAU), t: 0,
        side: R.chance(0.5) ? -1 : 1, // -1 top edge, +1 bottom
        coreR: 9,
        maxR: Math.min(36, 22 + lv * 0.4),
        period: Math.max(1.8, 2.6 - lv * 0.03),
        warnT: 0.5, rad: 9, state: "idle" };
    },
    phase(ob) {
      const u = ((ob.t / ob.period) + (ob.ph / TAU)) % 1;
      const w = ob.warnT / ob.period, p = 0.28;
      if (u < w) return "warn";
      if (u < w + p) return "pulse";
      return "idle";
    },
    update(ob, dt) {
      ob.t += dt;
      const p = this.phase(ob);
      ob.state = p;
      if (p === "pulse") {
        const u = ((ob.t / ob.period) + (ob.ph / TAU)) % 1;
        const w = ob.warnT / ob.period, k = (u - w) / 0.28;
        ob.rad = ob.coreR + (ob.maxR - ob.coreR) * Math.sin(Math.min(1, k) * Math.PI);
      } else ob.rad = ob.coreR;
    },
    pos(ob) {
      return { x: ob.x + ob.w / 2, y: ob.gapY + ob.side * (ob.gap / 2 - 8) };
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const p = this.pos(ob);
      const rr = br + ob.rad - 2;
      return (bx - p.x) * (bx - p.x) + (by - p.y) * (by - p.y) < rr * rr;
    },
    drawTele(c, ob, S) {
      if (ob.state !== "warn" && ob.state !== "pulse") return;
      const p = this.pos(ob);
      c.save();
      c.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin((S.time || 0) * 12));
      c.strokeStyle = "#FF3D5A"; c.lineWidth = 3;
      c.beginPath(); c.arc(p.x, p.y, ob.maxR + 4, 0, TAU); c.stroke();
      c.restore();
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S); // solid skinned column: the sim hit is the whole column (corridorHit)
      const p = this.pos(ob);
      c.save();
      if (ob.state === "warn" || ob.state === "pulse") {
        c.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin((S.time || 0) * 12));
        c.strokeStyle = "#FF3D5A"; c.lineWidth = 3;
        c.beginPath(); c.arc(p.x, p.y, ob.maxR + 4, 0, TAU); c.stroke();
      }
      if (ob.state === "pulse") {
        const g = c.createRadialGradient(p.x, p.y, 2, p.x, p.y, ob.rad);
        g.addColorStop(0, "rgba(255,227,138,0.7)"); g.addColorStop(0.6, "rgba(180,127,232,0.45)"); g.addColorStop(1, "rgba(180,127,232,0)");
        c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, ob.rad, 0, TAU); c.fill();
      }
      c.globalAlpha = 1;
      c.translate(p.x, p.y);
      c.rotate((S.time || 0) * 0.4);
      c.fillStyle = "#E0245E"; c.strokeStyle = "#1A1433"; c.lineWidth = 2;
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6, r = i % 2 ? ob.coreR : ob.coreR * 0.62;
        i ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "rgba(255,255,255,0.6)";
      c.beginPath(); c.arc(-2, -3, 2.4, 0, TAU); c.fill();
      c.restore();
    }
  },

  /* ---- Humlesvärm (Sommaräng, BANOR P1-5): en liten svärm svävar vid ena gapkanten, surrar (varning) och korsar
     sedan öppningen till andra kanten, svävar där, och tillbaka. Rättvis fas (som swinglog-fixen): Director bestämmer
     fasen så att svärmen står mitt i ett svävfönster vid den kant den startar på när fågeln når pelarens mitt; svävet
     räcker minst 2 × passagetiden + 0,6 s (vid spawnfarten), så korsningen sker aldrig medan fågeln är i pelaren.
     Fritt band på andra sidan ≥ gap − 2·R − 6 (≥ 164 px vid gap 200). Träffyta = cirkel R − 3 (visuellt R + 4). ---- */
  bumble: {
    name: NAMES.bumble, intro: INTRO.bumble, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 34, 200);
      const side = R.chance(0.5) ? -1 : 1; // -1 = starts at the top edge, +1 = bottom edge
      const ph = R.range(0, TAU);          // drawn for a stable RNG stream; the fair phase below decides the timing
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      const hover = Math.max(1.2, 2 * (78 + 60) / v + 0.6);
      const cross = clamp(0.78 - lv * 0.006, 0.55, 0.78);
      const tArr = Math.max(0, (x + 39 - bx) / v);
      const ob = { fam: "bumble", x, w: 78, gapY, gap, passed: false, ph, t: 0, side, R: 15, hover, cross,
        tArr, t0: hover / 2 - tArr, k: 1, by: gapY, warnOn: false, n: 4 + (lv >= 20 ? 1 : 0) };
      this.update(ob, 0);
      return ob;
    },
    track(ob, t) { // k ∈ [-1, 1]: +1 at the start edge, −1 at the other
      const P = 2 * (ob.hover + ob.cross), h = ob.hover, c = ob.cross;
      const u = (((t + ob.t0) % P) + P) % P, sm = q => q * q * (3 - 2 * q);
      if (u < h) return { k: 1, warn: u > h - 0.45 };
      if (u < h + c) return { k: 1 - 2 * sm((u - h) / c), warn: false };
      if (u < 2 * h + c) return { k: -1, warn: u > 2 * h + c - 0.45 };
      return { k: -1 + 2 * sm((u - 2 * h - c) / c), warn: false };
    },
    update(ob, dt) {
      ob.t += dt;
      const s = this.track(ob, ob.t);
      ob.k = s.k; ob.warnOn = s.warn;
      ob.by = ob.gapY + ob.side * s.k * (ob.gap / 2 - ob.R - 6);
    },
    pos(ob) { return { x: ob.x + ob.w / 2, y: ob.by }; },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const rr = br + ob.R - 3, dx = bx - (ob.x + ob.w / 2), dy = by - ob.by;
      return dx * dx + dy * dy < rr * rr;
    },
    bees(ob, tm) { // decoration only: bee offsets around the swarm centre (deterministic from t, no RNG)
      const out = [];
      const F = [[-9, -6], [9, -8], [-7, 7], [10, 6], [0, -1]], k = ob.R / 15; // loose formation + a buzzing wobble
      for (let i = 0; i < ob.n; i++) {
        const a = tm * (2.2 + (i % 3) * 0.6) + ob.ph + i * 1.9;
        out.push({ x: (F[i][0] + Math.cos(a) * 3) * k, y: (F[i][1] + Math.sin(a * 1.3) * 3) * k, a });
      }
      return out;
    },
    tele2d(c, ob, S) { // 2D only (3D draws its own ring + chevron in render3d.js)
      if (!ob.warnOn) return;
      const p = this.pos(ob), to = -Math.sign(ob.side * ob.k || 1); // direction it is about to cross (screen y)
      c.save();
      c.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin((S.time || 0) * 14));
      c.strokeStyle = "#FFE27A"; c.lineWidth = 3; c.setLineDash([6, 5]);
      c.beginPath(); c.arc(p.x, p.y, ob.R + 7, 0, TAU); c.stroke(); c.setLineDash([]);
      c.fillStyle = "#FFE27A"; // chevron toward the far edge
      const yA = p.y + to * (ob.R + 14);
      c.beginPath(); c.moveTo(p.x - 9, yA - to * 6); c.lineTo(p.x, yA + to * 4); c.lineTo(p.x + 9, yA - to * 6); c.closePath(); c.fill();
      c.restore();
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S); // solid skinned column: the sim hit is the whole column (corridorHit)
      this.tele2d(c, ob, S);
      const p = this.pos(ob), tm = S.time || 0;
      c.save();
      c.globalAlpha = 0.18; c.fillStyle = "#3A2A08"; c.beginPath(); c.arc(p.x, p.y, ob.R + 4, 0, TAU); c.fill(); c.globalAlpha = 1;
      for (const b of this.bees(ob, tm)) {
        const x = p.x + b.x, y = p.y + b.y;
        c.fillStyle = "rgba(255,255,255,0.75)"; // wings
        const fl = Math.abs(Math.sin(tm * 40 + b.a * 3));
        c.beginPath(); c.ellipse(x - 2, y - 5, 4.5, 2.2 + 2 * fl, -0.5, 0, TAU); c.fill();
        c.beginPath(); c.ellipse(x + 3, y - 5, 4.5, 2.2 + 2 * fl, 0.5, 0, TAU); c.fill();
        c.fillStyle = "#F2B51C"; c.strokeStyle = "#1E1406"; c.lineWidth = 1.6;
        c.beginPath(); c.ellipse(x, y, 7, 5, 0, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = "#1E1406"; c.fillRect(x - 2.2, y - 4.6, 2, 9.2); c.fillRect(x + 1.8, y - 4.4, 2, 8.8);
        c.beginPath(); c.arc(x - 7, y, 2.8, 0, TAU); c.fill();
      }
      c.restore();
    }
  },

  /* ---- Lyktrad (Solnedgång/hamn, BANOR P1-5): tre hamnlyktor hänger i en lina från gapets överkant (side −1) eller
     står på pålar från underkanten (side +1) och gungar som en dyning längs raden. Rättvisa: räckvidden in i gapet är
     klämd så lykta + radie ≤ 0,46·gap (fritt band ≥ 0,54·gap ≥ 110 px vid gap 205), och fasen sätts som swinglog-fixen:
     mittlyktan är indragen (minsta räckvidd) när fågeln når pelarens mitt. Träffyta = cirkel r − 3 per lykta. ---- */
  lantern: {
    name: NAMES.lantern, intro: INTRO.lantern, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 30, 205);
      const side = R.chance(0.5) ? -1 : 1;
      R.range(0, TAU); // phase draw kept for a stable RNG stream; the fair phase is set below
      const period = Math.max(2.2, 3.0 - lv * 0.02);
      const ob = { fam: "lantern", x, w: 78, gapY, gap, passed: false, t: 0, side, r: 11,
        base: gap * 0.28, amp: Math.min(gap * 0.12, 14 + lv * 0.5), period, ph: 0, reach: [0, 0, 0] };
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      const tArr = Math.max(0, (x + 39 - bx) / v);
      ob.ph = (((-Math.PI / 2 - 0.9 - TAU * tArr / period) % TAU) + TAU) % TAU; // middle lantern (i = 1) retracted on arrival
      this.update(ob, 0);
      return ob;
    },
    update(ob, dt) {
      ob.t += dt;
      for (let i = 0; i < 3; i++) ob.reach[i] = ob.base + ob.amp * Math.sin(TAU * ob.t / ob.period + ob.ph + i * 0.9);
    },
    lamps(ob) {
      const edge = ob.side < 0 ? ob.gapY - ob.gap / 2 : ob.gapY + ob.gap / 2, out = [];
      for (let i = 0; i < 3; i++) out.push({ x: ob.x + ob.w / 2 + (i - 1) * 26, y: edge - ob.side * ob.reach[i], edge });
      return out;
    },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const rr = br + ob.r - 3;
      for (const l of this.lamps(ob)) { const dx = bx - l.x, dy = by - l.y; if (dx * dx + dy * dy < rr * rr) return true; }
      return false;
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S); // solid skinned column: the sim hit is the whole column (corridorHit)
      const L = this.lamps(ob), tm = S.time || 0;
      c.save();
      c.strokeStyle = "#2A1A10"; c.lineWidth = 3; // cable along the edge, cords / poles to each lamp
      c.beginPath(); c.moveTo(ob.x + 2, L[0].edge); c.lineTo(ob.x + ob.w - 2, L[0].edge); c.stroke();
      c.lineWidth = ob.side < 0 ? 1.6 : 3.4;
      for (const l of L) { c.beginPath(); c.moveTo(l.x, l.edge); c.lineTo(l.x, l.y); c.stroke(); }
      for (let i = 0; i < 3; i++) {
        const l = L[i], fl = 0.75 + 0.25 * Math.sin(tm * 6 + i * 2);
        const g = c.createRadialGradient(l.x, l.y, 2, l.x, l.y, ob.r * 2.4);
        g.addColorStop(0, "rgba(255,200,110," + (0.55 * fl) + ")"); g.addColorStop(1, "rgba(255,140,60,0)");
        c.fillStyle = g; c.beginPath(); c.arc(l.x, l.y, ob.r * 2.4, 0, TAU); c.fill();
        c.fillStyle = "#2A1A10"; c.fillRect(l.x - 8, l.y - ob.r - 3, 16, 4); c.fillRect(l.x - 6, l.y + ob.r - 1, 12, 3);
        c.fillStyle = "#FFB85A"; c.strokeStyle = "#2A1A10"; c.lineWidth = 2;
        c.beginPath(); c.roundRect ? c.roundRect(l.x - 7, l.y - ob.r, 14, ob.r * 2, 4) : c.rect(l.x - 7, l.y - ob.r, 14, ob.r * 2); c.fill(); c.stroke();
        c.fillStyle = "rgba(255,245,210," + (0.7 * fl) + ")"; c.fillRect(l.x - 2.5, l.y - ob.r + 4, 5, ob.r * 2 - 8);
      }
      c.restore();
    }
  },

  /* ==== stor polish (Martin t299u "fler unika hinder i hela spelet, tydligt svårare"): six new families. ====
     Campaign plans only (cfg.familyPlan: campaign, Daily, Hardcore, events). Endless / legacy have no plan ⇒ these never
     enter their pools ⇒ identical RNG streams and fingerprints. Each family: corridorHit (the column is solid, only the
     opening is free) ∪ its own hazard, a FAIR phase set from the spawn speed (the opening at ob.gapY is open/safe when the
     bird reaches the column centre, like swinglog/lantern), no Math.random, 2D drawing + 3D model (render3d.js). */

  /* ---- Käftar: both edges snap shut and reopen. Open window always covers the pass (fair phase). ---- */
  jaws: {
    name: "Käftar", intro: 99, timing: true, w: 84,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      R.range(0, TAU); // one draw (stable stream); the fair phase is set below
      const open = Math.max(S.cfg.gap + 30, 205);
      const ob = { fam: "jaws", x, w: 84, gapY, gap: open, openGap: open, shut: 30, passed: false, t: 0,
        period: Math.max(1.6, 2.5 - lv * 0.022), closeT: 0.2, holdT: 0.24, reopenT: 0.32, ph: 0, k: 0, state: "open", warnOn: false, tArr: 0 };
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      ob.tArr = Math.max(0, (x + ob.w / 2 - bx) / v);
      this.fair(ob); this.update(ob, 0);
      return ob;
    },
    win(ob) { return ob.period - ob.closeT - ob.holdT - ob.reopenT; },
    fair(ob) { const P = ob.period; ob.ph = (((this.win(ob) / 2 - ob.tArr) % P) + P) % P; },
    update(ob, dt) {
      ob.t += dt;
      const P = ob.period, u = (((ob.t + ob.ph) % P) + P) % P, w = this.win(ob);
      let k = 0, st = "open";
      if (u < w) { k = 0; st = "open"; }
      else if (u < w + ob.closeT) { const q = (u - w) / ob.closeT; k = q * q; st = "close"; }
      else if (u < w + ob.closeT + ob.holdT) { k = 1; st = "shut"; }
      else { k = 1 - (u - w - ob.closeT - ob.holdT) / ob.reopenT; st = "reopen"; }
      ob.k = k; ob.state = st; ob.warnOn = st === "open" && u > w - 0.4;
      ob.gap = ob.openGap - (ob.openGap - ob.shut) * k;
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) { return corridorHit(ob, bx, by, br); },
    drawTele(c, ob, S) {
      if (!ob.warnOn && ob.state !== "close") return;
      const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2;
      c.save(); c.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin((S.time || 0) * 14));
      c.strokeStyle = "#FF5A4A"; c.lineWidth = 4;
      c.beginPath(); c.moveTo(ob.x + 4, top + 2); c.lineTo(ob.x + ob.w - 4, top + 2); c.moveTo(ob.x + 4, bot - 2); c.lineTo(ob.x + ob.w - 4, bot - 2); c.stroke();
      c.restore();
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      const top = ob.gapY - ob.gap / 2, bot = ob.gapY + ob.gap / 2, n = 5, tw = (ob.w - 8) / n;
      c.save(); c.fillStyle = "#F4F0E6"; c.strokeStyle = "#2b2118"; c.lineWidth = 2;
      for (let i = 0; i < n; i++) {
        const x0 = ob.x + 4 + i * tw;
        c.beginPath(); c.moveTo(x0, top); c.lineTo(x0 + tw / 2, top + 14); c.lineTo(x0 + tw, top); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(x0, bot); c.lineTo(x0 + tw / 2, bot - 14); c.lineTo(x0 + tw, bot); c.closePath(); c.fill(); c.stroke();
      }
      c.restore();
      this.drawTele(c, ob, S);
    }
  },

  /* ---- Glidport: the whole opening dwells, then SLIDES fast to a second stop and back (square wave, not drift's sine).
     Fair: the bird arrives mid-dwell at the walk height (ob.baseY). A ghost frame + arrow shows the other stop. ---- */
  slider: {
    name: "Glidport", intro: 99, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const sgn = R.chance(0.5) ? 1 : -1;
      const ob = { fam: "slider", x, w: 78, gapY, baseY: gapY, gap: Math.max(S.cfg.gap + 16, 185), passed: false, t: 0,
        amp: sgn * Math.min(120, 56 + lv * 1.6), dwell: Math.max(0.5, 1.05 - lv * 0.012), move: Math.max(0.26, 0.44 - lv * 0.004), ph: 0, f: 0, warnOn: false, tArr: 0 };
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      ob.tArr = Math.max(0, (x + ob.w / 2 - bx) / v);
      this.fair(ob); this.update(ob, 0);
      return ob;
    },
    period(ob) { return 2 * (ob.dwell + ob.move); },
    fair(ob) { const P = this.period(ob); ob.ph = (((ob.dwell / 2 - ob.tArr) % P) + P) % P; },
    phase(ob) {
      const P = this.period(ob), u = (((ob.t + ob.ph) % P) + P) % P, d = ob.dwell, m = ob.move;
      const ease = q => q * q * (3 - 2 * q);
      if (u < d) return { f: 0, warn: u > d - 0.3 };
      if (u < d + m) return { f: ease((u - d) / m), warn: false };
      if (u < 2 * d + m) return { f: 1, warn: u > 2 * d + m - 0.3 };
      return { f: 1 - ease((u - 2 * d - m) / m), warn: false };
    },
    update(ob, dt) {
      ob.t += dt;
      const p = this.phase(ob);
      ob.f = p.f; ob.warnOn = p.warn;
      ob.gapY = ob.baseY + ob.amp * p.f;
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) { return corridorHit(ob, bx, by, br); },
    drawTele(c, ob, S) {
      const other = ob.f < 0.5 ? ob.baseY + ob.amp : ob.baseY, cx = ob.x + ob.w / 2;
      c.save();
      c.globalAlpha = ob.warnOn ? 0.55 + 0.35 * Math.abs(Math.sin((S.time || 0) * 14)) : 0.28;
      c.strokeStyle = "#7CE8FF"; c.lineWidth = 3;
      c.strokeRect(ob.x + 6, other - ob.gap / 2 + 4, ob.w - 12, ob.gap - 8);
      const dir = Math.sign(other - ob.gapY) || 1, ay = ob.gapY + dir * (ob.gap / 2 - 18);
      c.fillStyle = "#7CE8FF"; c.beginPath(); c.moveTo(cx - 9, ay - dir * 6); c.lineTo(cx + 9, ay - dir * 6); c.lineTo(cx, ay + dir * 6); c.closePath(); c.fill();
      c.restore();
    },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); this.drawTele(c, ob, S); }
  },

  /* ---- Trång tunnel: a long column (w 176) whose opening narrows in four steps toward the exit and may slope a little.
     What you see is the hitbox: each step is its own corridor. ---- */
  tunnel: {
    name: "Trång tunnel", intro: 99, timing: false, w: 176,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const g0 = Math.max(S.cfg.gap + 44, 200), g1 = Math.max(146, Math.min(g0 - 30, (S.cfg.gap || 200) - 4 - Math.min(26, lv * 0.6)));
      const slope = Math.round(R.range(-1, 1) * Math.min(40, 12 + lv));
      return { fam: "tunnel", x, w: 176, gapY, gap: g0, gapEnd: g1, slope, steps: 4, passed: false, t: 0 };
    },
    update(ob, dt) { ob.t += dt; },
    seg(ob, i) {
      const n = ob.steps, u = n > 1 ? i / (n - 1) : 0, g = ob.gap + (ob.gapEnd - ob.gap) * u, y = ob.gapY + ob.slope * u, sw = ob.w / n;
      return { x0: ob.x + i * sw, x1: ob.x + (i + 1) * sw, top: y - g / 2, bot: y + g / 2, y, g };
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
      for (let i = 0; i < ob.steps; i++) {
        const s = this.seg(ob, i);
        const x0 = i === 0 ? s.x0 + 4 : s.x0, x1 = i === ob.steps - 1 ? s.x1 - 4 : s.x1;
        if (bx + br <= x0 || bx - br >= x1) continue;
        if (by - br < s.top + 3 || by + br > s.bot - 3) return true;
      }
      return false;
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      if (window.__R3D && window.__R3D.active) return;
      const gy = S.H - S.groundH, T0 = ob.gapY - ob.gap / 2, B0 = ob.gapY + ob.gap / 2;
      c.save(); c.fillStyle = "#6A5A4A"; c.strokeStyle = "#2b2118"; c.lineWidth = 2;
      for (let i = 1; i < ob.steps; i++) {
        const s = this.seg(ob, i);
        if (s.top > T0) { c.fillRect(s.x0, T0, s.x1 - s.x0, s.top - T0); c.strokeRect(s.x0, T0, s.x1 - s.x0, s.top - T0); }
        else if (s.top < T0) { /* sloped up: the step is cut into the upper pillar (drawn by the pair) */ }
        if (s.bot < B0) { c.fillRect(s.x0, s.bot, s.x1 - s.x0, B0 - s.bot); c.strokeRect(s.x0, s.bot, s.x1 - s.x0, B0 - s.bot); }
      }
      c.restore();
      void gy;
    }
  },

  /* ---- Vägval: two openings in one column; a shutter slides over one of them and alternates. The opening at ob.gapY is
     open when the bird arrives; the other is shut (red lamp). Pick the right one. ---- */
  choice: {
    name: "Vägval", intro: 99, timing: true, w: 84,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const each = Math.max(132, (S.cfg.gap || 200) - 8 - Math.min(28, lv * 0.6));
      const mid = 44 + Math.min(26, lv * 0.6), sep = each + mid;
      const gy = S.H - S.groundH, topM = 110 + each / 2, botM = gy - 95 - each / 2;
      let other = R.chance(0.5) ? gapY - sep : gapY + sep;
      if (other < topM) other = gapY + sep;
      if (other > botM) other = gapY - sep;
      const ob = { fam: "choice", x, w: 84, gapY, gap: each, gapY2: other, gap2: each, mid, passed: false, t: 0,
        period: Math.max(1.9, 2.9 - lv * 0.025), slide: 0.3, ph: 0, s: 0, tArr: 0 };
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      ob.tArr = Math.max(0, (x + ob.w / 2 - bx) / v);
      this.fair(ob); this.update(ob, 0);
      return ob;
    },
    fair(ob) { const P = ob.period; ob.ph = ((((P / 2 - ob.slide) / 2 - ob.tArr) % P) + P) % P; },
    update(ob, dt) {
      ob.t += dt;
      const P = ob.period, h = P / 2, sl = ob.slide, u = (((ob.t + ob.ph) % P) + P) % P;
      ob.s = u < h - sl ? 0 : u < h ? (u - (h - sl)) / sl : u < P - sl ? 1 : 1 - (u - (P - sl)) / sl; // 0 = shutter on lane 2
      ob.warnOn = (u > h - sl - 0.35 && u < h - sl) || (u > P - sl - 0.35 && u < P - sl);
    },
    shutterY(ob) { return ob.gapY2 + (ob.gapY - ob.gapY2) * ob.s; },
    inGap(by, br, y, g) { return by - br >= y - g / 2 + 3 && by + br <= y + g / 2 - 3; },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (bx + br <= ob.x + 4 || bx - br >= ob.x + ob.w - 4) return false;
      if (!this.inGap(by, br, ob.gapY, ob.gap) && !this.inGap(by, br, ob.gapY2, ob.gap2)) return true;
      if (ob.single) return false;
      const sy = this.shutterY(ob);
      return Math.abs(by - sy) < ob.gap / 2 + 2 + br - 3;
    },
    drawTele(c, ob, S) {
      const cx = ob.x + ob.w / 2, open1 = ob.s < 0.5;
      c.save();
      for (const [y, open] of [[ob.gapY, open1], [ob.gapY2, !open1]]) {
        c.globalAlpha = 0.9; c.fillStyle = open ? "#5CF08A" : "#FF4D5A"; c.strokeStyle = "#1A1433"; c.lineWidth = 2;
        c.beginPath(); c.arc(cx, y - ob.gap / 2 - 11, 5, 0, TAU); c.fill(); c.stroke();
      }
      c.restore();
    },
    draw(c, ob, S) {
      const y = ob.gapY, g = ob.gap;
      window.FX.drawPipePair(c, ob, S);
      ob.gapY = ob.gapY2; ob.gap = ob.gap2; window.FX.drawPipePair(c, ob, S); ob.gapY = y; ob.gap = g;
      if (ob.single) return;
      const sy = this.shutterY(ob);
      c.save(); c.fillStyle = "#3E434D"; c.strokeStyle = "#1A1433"; c.lineWidth = 2.5;
      c.fillRect(ob.x + 2, sy - ob.gap / 2 - 2, ob.w - 4, ob.gap + 4); c.strokeRect(ob.x + 2, sy - ob.gap / 2 - 2, ob.w - 4, ob.gap + 4);
      c.strokeStyle = "#FFC23A"; c.lineWidth = 4;
      for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(ob.x + 8, sy + k * 30 - 10); c.lineTo(ob.x + ob.w - 8, sy + k * 30 + 10); c.stroke(); }
      c.restore();
      this.drawTele(c, ob, S);
    }
  },

  /* ---- Kretsare: two spiked balls orbit the centre of the opening. They stand above and below the centre line when the
     bird arrives, so the middle is the way through; the orbit ring shows their track. ---- */
  orbit: {
    name: "Kretsare", intro: 99, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 40, 225), dir = R.chance(0.5) ? 1 : -1;
      const ob = { fam: "orbit", x, w: 78, gapY, gap, passed: false, t: 0, rad: Math.round(gap * 0.36), ballR: 11,
        period: Math.max(2.1, 3.4 - lv * 0.03), dir, ph: 0, ang: 0, tArr: 0 };
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      ob.tArr = Math.max(0, (x + ob.w / 2 - bx) / v);
      ob.ph = Math.PI / 2 - dir * TAU * ob.tArr / ob.period; // vertical on arrival
      this.update(ob, 0);
      return ob;
    },
    update(ob, dt) { ob.t += dt; ob.ang = ob.ph + ob.dir * TAU * ob.t / ob.period; },
    balls(ob) {
      const cx = ob.x + ob.w / 2, ca = Math.cos(ob.ang), sa = Math.sin(ob.ang);
      return [{ x: cx + ca * ob.rad, y: ob.gapY + sa * ob.rad }, { x: cx - ca * ob.rad, y: ob.gapY - sa * ob.rad }];
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const rr = br + ob.ballR - 3;
      for (const b of this.balls(ob)) { const dx = bx - b.x, dy = by - b.y; if (dx * dx + dy * dy < rr * rr) return true; }
      return false;
    },
    drawTele(c, ob, S) {
      c.save(); c.globalAlpha = 0.22; c.strokeStyle = "#FFFFFF"; c.lineWidth = 2;
      c.beginPath(); c.arc(ob.x + ob.w / 2, ob.gapY, ob.rad, 0, TAU); c.stroke(); c.restore();
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      this.drawTele(c, ob, S);
      c.save(); c.fillStyle = "#4A4F5C"; c.strokeStyle = "#1A1433"; c.lineWidth = 2;
      for (const b of this.balls(ob)) {
        for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + (S.time || 0) * 2; c.beginPath(); c.moveTo(b.x + Math.cos(a) * 16, b.y + Math.sin(a) * 16); c.lineTo(b.x + Math.cos(a + 0.4) * 9, b.y + Math.sin(a + 0.4) * 9); c.lineTo(b.x + Math.cos(a - 0.4) * 9, b.y + Math.sin(a - 0.4) * 9); c.closePath(); c.fill(); }
        c.beginPath(); c.arc(b.x, b.y, ob.ballR, 0, TAU); c.fill(); c.stroke();
      }
      c.restore();
    }
  },

  /* ---- Snurrarm: one long arm spins a full turn around a hub on the upper or lower edge of the opening. On arrival it
     points back into the pillar; it sweeps through the opening the rest of the turn. ---- */
  rotor: {
    name: "Snurrarm", intro: 99, timing: true, w: 84,
    spawn(R, S, x, gapY) {
      const lv = difflv(S);
      const gap = Math.max(S.cfg.gap + 40, 220), side = R.chance(0.5) ? -1 : 1, dir = R.chance(0.5) ? 1 : -1;
      const ob = { fam: "rotor", x, w: 84, gapY, gap, side, dir, passed: false, t: 0, L: Math.round(gap * 0.62), armR: 8,
        period: Math.max(1.9, 3.0 - lv * 0.028), ph: 0, ang: 0, tArr: 0 };
      const v = S.curSpeed || (S.cfg && S.cfg.speed) || 200, bx = S.bird ? S.bird.x : S.W * 0.32;
      ob.tArr = Math.max(0, (x + ob.w / 2 - bx) / v);
      ob.ph = (side < 0 ? -Math.PI / 2 : Math.PI / 2) - dir * TAU * ob.tArr / ob.period; // into the pillar on arrival
      this.update(ob, 0);
      return ob;
    },
    update(ob, dt) { ob.t += dt; ob.ang = ob.ph + ob.dir * TAU * ob.t / ob.period; },
    arm(ob) {
      const cx = ob.x + ob.w / 2, cy = ob.side < 0 ? ob.gapY - ob.gap / 2 : ob.gapY + ob.gap / 2;
      return { cx, cy, x1: cx + Math.cos(ob.ang) * ob.L, y1: cy + Math.sin(ob.ang) * ob.L };
    },
    gapNow(ob) { return { top: ob.gapY - ob.gap / 2, bot: ob.gapY + ob.gap / 2 }; },
    collide(ob, bx, by, br) {
      if (corridorHit(ob, bx, by, br)) return true;
      const e = this.arm(ob), dx = e.x1 - e.cx, dy = e.y1 - e.cy, L2 = dx * dx + dy * dy || 1;
      let t = ((bx - e.cx) * dx + (by - e.cy) * dy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = e.cx + t * dx, py = e.cy + t * dy, rr = br + ob.armR - 3;
      return (bx - px) * (bx - px) + (by - py) * (by - py) < rr * rr;
    },
    drawTele(c, ob, S) {
      const e = this.arm(ob);
      c.save(); c.globalAlpha = 0.18; c.strokeStyle = "#FF8A5A"; c.lineWidth = 2; c.setLineDash([4, 6]);
      c.beginPath(); c.arc(e.cx, e.cy, ob.L, 0, TAU); c.stroke(); c.setLineDash([]); c.restore();
    },
    draw(c, ob, S) {
      window.FX.drawPipePair(c, ob, S);
      const e = this.arm(ob);
      c.save(); c.lineCap = "round";
      c.strokeStyle = "#1A1433"; c.lineWidth = ob.armR * 2 + 4; c.beginPath(); c.moveTo(e.cx, e.cy); c.lineTo(e.x1, e.y1); c.stroke();
      c.strokeStyle = "#E86A3A"; c.lineWidth = ob.armR * 2; c.beginPath(); c.moveTo(e.cx, e.cy); c.lineTo(e.x1, e.y1); c.stroke();
      c.fillStyle = "#3E434D"; c.beginPath(); c.arc(e.cx, e.cy, 9, 0, TAU); c.fill();
      c.restore();
    }
  },

  /* ==== stor hazards (Martin: "fler hinder i Mario-stil, saker som flyger mot en", original designs) ====
     Five world hazards. Each is a solid gate (corridorHit) PLUS one moving threat. Every pose is a pure function of the
     gate's distance to the bird (dist = ob.x - ob.hbx), so the threat is exactly synced to the moment the bird gets there,
     whatever the in-level ramp does, and Sim = live = 3D. Each spawn draws its side/height from R, so no fixed height
     inside the opening is always safe (gap-relative top / middle / bottom trackers die, see tests/suites/56-hazards.mjs).
     Telegraph (ob.warnOn) starts once the threat is on screen and lasts >= 0.6 s at the level's speed before the
     threat moves. Plan-only (campaign plans, Hardcore, events); Endless / legacy / Daily never get them. See HAZARDS.md. */
  wasp: { // Getingdyk (Sommaräng): perches on one lip of the opening, buzzes, then swoops out toward the bird and back
    name: NAMES.wasp, intro: INTRO.wasp, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const gap = Math.max(S.cfg.gap + 34, 205), v = hzV(S);
      const side = R.chance(0.5) ? -1 : 1, depth = R.range(0.42, 0.6);
      const ob = { fam: "wasp", x, w: 78, gapY, gap, passed: false, t: 0, side, depth, R: 12, v0: v, hbx: hzBx(S), vw: hzVw(S),
        Ld: Math.max(70, 0.42 * v), hx: x, hy: gapY, warnOn: false, state: "perch" };
      this.update(ob, 0); return ob;
    },
    u(ob) { const d = ob.x - ob.hbx - 70; return clamp((ob.Ld - d) / (2 * ob.Ld), 0, 1); }, // 0 → 1 across the swoop, 0.5 at the bird
    path(ob, s) { const edge = ob.gapY + ob.side * ob.gap / 2; return { x: ob.x - 70 * s - 6 * (1 - s), y: edge - ob.side * (ob.R + 4 + (ob.depth * ob.gap - ob.R) * s) }; },
    update(ob, dt) {
      ob.t += dt;
      const u = this.u(ob), p = this.path(ob, Math.sin(Math.PI * u));
      ob.hx = p.x; ob.hy = p.y;
      const d = ob.x - ob.hbx - 70;
      ob.warnOn = u < 0.5 && ob.x < ob.vw - 4; // from the moment the perched wasp is on screen until it reaches the bird
      ob.state = u === 0 ? (ob.warnOn ? "warn" : "perch") : u < 1 ? "dive" : "home";
    },
    pos(ob) { return { x: ob.hx, y: ob.hy }; },
    collide(ob, bx, by, br) { if (corridorHit(ob, bx, by, br)) return true; return hzCircle(ob.hx, ob.hy, ob.R - 3, bx, by, br); },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); this.drawTele(c, ob, S); hzBody2d(c, ob.hx, ob.hy, ob.R, "#F2B51C", "#1E1406", S, true); },
    drawTele(c, ob, S) { if (!ob.warnOn) return; // dashed swoop path
      c.save(); c.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin((S.time || 0) * 14));
      c.strokeStyle = "#FFE27A"; c.lineWidth = 3; c.setLineDash([6, 6]); c.beginPath();
      for (let i = 0; i <= 12; i++) { const p = this.path(ob, Math.sin(Math.PI * i / 12)); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); }
      c.stroke(); c.restore(); }
  },
  fish: { // Språngfisk (Tropik): ripples on the lower lip, then a fish leaps up out of the opening toward the bird
    name: NAMES.fish, intro: INTRO.fish, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const gap = Math.max(S.cfg.gap + 34, 205), v = hzV(S);
      const hf = R.range(0.4, 0.74);
      const ob = { fam: "fish", x, w: 78, gapY, gap, passed: false, t: 0, hf, R: 12, v0: v, hbx: hzBx(S), vw: hzVw(S), L: 96, hx: x, hy: gapY, warnOn: false, state: "wait", u: 0 };
      this.update(ob, 0); return ob;
    },
    path(ob, u) { const edge = ob.gapY + ob.gap / 2; return { x: ob.x - ob.L * u, y: edge - (ob.R + 2) - (ob.hf * ob.gap - ob.R) * 4 * u * (1 - u) }; },
    update(ob, dt) {
      ob.t += dt;
      const d = ob.x - ob.hbx, u = clamp((ob.L * 1.5 - d) / ob.L, 0, 1); // u = 0.5 (apex) when the fish is over the bird
      const p = this.path(ob, u); ob.u = u; ob.hx = p.x; ob.hy = p.y;
      ob.warnOn = u < 0.5 && ob.x < ob.vw - 4; // ripples + arc from screen entry until the apex over the bird
      ob.state = u === 0 ? (ob.warnOn ? "warn" : "wait") : u < 1 ? "leap" : "gone";
    },
    pos(ob) { return { x: ob.hx, y: ob.hy }; },
    collide(ob, bx, by, br) { if (corridorHit(ob, bx, by, br)) return true; return ob.state === "leap" && hzCircle(ob.hx, ob.hy, ob.R - 3, bx, by, br); },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); this.drawTele(c, ob, S); if (ob.state === "leap") hzBody2d(c, ob.hx, ob.hy, ob.R, "#FF8C69", "#4A1A10", S, false); },
    drawTele(c, ob, S) { if (!ob.warnOn) return; const edge = ob.gapY + ob.gap / 2, k = ((S.time || 0) * 2) % 1;
      c.save(); c.strokeStyle = "#7CFFE0"; c.lineWidth = 2.5;
      for (let i = 0; i < 2; i++) { const q = (k + i * 0.5) % 1; c.globalAlpha = 1 - q; c.beginPath(); c.ellipse(ob.x, edge - 4, 8 + q * 22, 3 + q * 6, 0, 0, TAU); c.stroke(); }
      c.globalAlpha = 0.55; c.setLineDash([5, 6]); c.beginPath(); // the leap arc
      for (let i = 0; i <= 12; i++) { const p = this.path(ob, i / 12); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); }
      c.stroke(); c.restore(); }
  },
  crow: { // Kråkstöt (Solnedgång): sits in the opening, eyes flash, then shoots straight out at that height toward the bird
    name: NAMES.crow, intro: INTRO.crow, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const gap = Math.max(S.cfg.gap + 34, 205), v = hzV(S);
      const off = R.range(-0.3, 0.3);
      const ob = { fam: "crow", x, w: 78, gapY, gap, passed: false, t: 0, cy: gapY + off * gap, cv: 0, R: 12, v0: v, hbx: hzBx(S), vw: hzVw(S),
        vc: Math.max(240, 1.1 * v), lead: Math.min(0.5 * v, Math.max(60, hzVw(S) - hzBx(S) - 0.62 * v)), // crossing >= 0.6 s after the gate is on screen
        hx: x, warnOn: false, state: "sit" };
      ob.dL = ob.lead * (1 + v / ob.vc); // gate distance at launch: the crow covers lead px relative to the bird while the gate closes in
      this.update(ob, 0); return ob;
    },
    update(ob, dt) {
      ob.t += dt;
      const d = ob.x - ob.hbx, flown = d < ob.dL ? (ob.dL - d) * ob.vc / ob.v0 : 0;
      ob.hx = ob.x - 4 - flown; ob.cv = flown;
      ob.warnOn = ob.hx > ob.hbx && ob.x < ob.vw - 4; // red eyes + dashed line from screen entry until it passes the bird
      ob.state = flown === 0 ? (ob.warnOn ? "warn" : "sit") : "fly";
    },
    pos(ob) { return { x: ob.hx, y: ob.cy }; },
    collide(ob, bx, by, br) { if (corridorHit(ob, bx, by, br)) return true; return hzCircle(ob.hx, ob.cy, ob.R - 3, bx, by, br); },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); this.drawTele(c, ob, S); hzBody2d(c, ob.hx, ob.cy, ob.R, "#2A2433", "#0E0A14", S, true); },
    drawTele(c, ob, S) { if (!ob.warnOn) return; c.save(); c.globalAlpha = 0.45 + 0.45 * Math.abs(Math.sin((S.time || 0) * 12));
      c.strokeStyle = "#FF5A3A"; c.lineWidth = 3; c.setLineDash([10, 8]); c.beginPath(); c.moveTo(ob.x - 20, ob.cy); c.lineTo(ob.x - 20 - ob.lead * 1.6, ob.cy); c.stroke();
      c.setLineDash([]); c.fillStyle = "#FF5A3A"; c.beginPath(); c.moveTo(ob.x - 34, ob.cy - 8); c.lineTo(ob.x - 48, ob.cy); c.lineTo(ob.x - 34, ob.cy + 8); c.closePath(); c.fill(); c.restore(); }
  },
  cone: { // Kottfall (Vinter): a cone shakes on a spruce branch at the top, a shadow marks its line, then it tumbles down
    name: NAMES.cone, intro: INTRO.cone, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const gap = Math.max(S.cfg.gap + 20, 200), v = hzV(S), last = S.pipes.length ? S.pipes[S.pipes.length - 1] : null;
      const air = last ? Math.max(60, x - (last.x + last.w)) : 160, prevY = S.prevGapY == null ? gapY : S.prevGapY;
      const lo = 70, hi = S.H - S.groundH - 70, mid = (prevY + gapY) / 2;
      const yc = clamp(mid + R.range(-0.32, 0.32) * gap, lo, hi);
      const ob = { fam: "cone", x, w: 78, gapY, gap, passed: false, t: 0, rel: -Math.round(air * 0.5), yc, vf: 230, R: 11, v0: v, hbx: hzBx(S), vw: hzVw(S), iy: -26, y0: -26, warnOn: false, state: "hang" };
      const dur = Math.max(0.3, (ob.vw - 8 - ob.hbx) / v - 0.6); // fall time: lets go >= 0.6 s after it is on screen
      ob.y0 = Math.max(-26, Math.round(yc - ob.vf * dur)); ob.iy = ob.y0;
      this.update(ob, 0); return ob;
    },
    update(ob, dt) {
      ob.t += dt;
      const y0 = ob.y0, tToCross = (ob.x + ob.rel - ob.hbx) / ob.v0; // the cone reaches yc exactly when its x meets the bird
      ob.iy = Math.max(y0, ob.yc - tToCross * ob.vf);
      ob.warnOn = tToCross > 0 && ob.x + ob.rel < ob.vw - 4; // shaking cone + shadow + guide from screen entry until it passes the bird
      ob.state = ob.iy === y0 ? (ob.warnOn ? "warn" : "hang") : "fall";
    },
    pos(ob) { return { x: ob.x + ob.rel, y: ob.iy }; },
    bough(ob) { return { x: ob.x + ob.rel, y0: -40, y1: ob.y0 - 8 }; }, // the spruce bough the cone hangs from
    collide(ob, bx, by, br) { if (corridorHit(ob, bx, by, br)) return true; return ob.state === "fall" && hzCircle(ob.x + ob.rel, ob.iy, ob.R - 3, bx, by, br); },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); this.drawTele(c, ob, S); const bg = this.bough(ob); c.save(); c.strokeStyle = "#3E5A3A"; c.lineWidth = 5; c.beginPath(); c.moveTo(bg.x + 14, bg.y0); c.lineTo(bg.x + 2, bg.y1); c.stroke(); c.restore();
      hzBody2d(c, ob.x + ob.rel, Math.max(ob.iy, 8), ob.R, "#7A4A22", "#2A160A", S, false); },
    drawTele(c, ob, S) { const x = ob.x + ob.rel, gy = S.H - S.groundH; if (ob.state !== "fall" && !ob.warnOn) return;
      const k = ob.state === "fall" ? clamp((ob.iy + 26) / (gy + 26), 0, 1) : 0.15; c.save(); c.globalAlpha = 0.25 + 0.35 * k; c.fillStyle = "#0A1420";
      c.beginPath(); c.ellipse(x, gy - 2, 8 + 10 * k, 3 + 2 * k, 0, 0, TAU); c.fill();
      if (ob.warnOn) { c.globalAlpha = 0.4 + 0.4 * Math.abs(Math.sin((S.time || 0) * 14)); c.strokeStyle = "#7CFFB2"; c.lineWidth = 2; c.setLineDash([4, 8]); c.beginPath(); c.moveTo(x, 20); c.lineTo(x, gy - 6); c.stroke(); }
      c.restore(); }
  },
  storm: { // Åskmoln (Magi): a small cloud in the open air charges up, then a bolt strikes down to the ground (or up to the sky)
    name: NAMES.storm, intro: INTRO.storm, timing: true, w: 78,
    spawn(R, S, x, gapY) {
      const gap = Math.max(S.cfg.gap + 20, 200), v = hzV(S), last = S.pipes.length ? S.pipes[S.pipes.length - 1] : null;
      const air = last ? Math.max(60, x - (last.x + last.w)) : 160, prevY = S.prevGapY == null ? gapY : S.prevGapY;
      const coin = R.chance(0.5) ? 1 : -1, mid = (prevY + gapY) / 2, gy = S.H - S.groundH;
      // The bolt points toward the NEXT opening and the cloud sits just beside the straight line between the two openings:
      // a reactive bird keeps to the line until the bolt has struck, then drops/climbs into the opening. A bird that rushes
      // to the next opening early (gap trackers) is inside the bolt. Equal heights: the coin decides.
      const dir = Math.abs(gapY - prevY) < 8 ? coin : (prevY < gapY ? 1 : -1);
      const cy = clamp(mid + dir * (12 + 14 + R.range(-10, 10)), 130, gy - 130);
      const ob = { fam: "storm", x, w: 78, gapY, gap, passed: false, t: 0, rel: -Math.round(air * 0.5), cy, dir, R: 12, bw: 6,
        v0: v, hbx: hzBx(S), vw: hzVw(S), active: false, warnOn: false, state: "idle", cv: 0 };
      this.update(ob, 0); return ob;
    },
    update(ob, dt) {
      ob.t += dt;
      const dc = (ob.x + ob.rel - ob.hbx) / ob.v0; // seconds until the cloud is over the bird
      ob.active = dc < 0.1 && dc > -0.1;
      ob.warnOn = !ob.active && dc >= 0.1 && ob.x + ob.rel < ob.vw - 4; // charges from screen entry (>= 0.75 s at 355 px/s)
      ob.cv = ob.warnOn ? clamp(1 - (dc - 0.1) / 0.8, 0, 1) : ob.active ? 1 : 0; // charge level for the glow
      ob.state = ob.active ? "strike" : ob.warnOn ? "charge" : "idle";
    },
    bolt(ob, S) { const gy = S.H - S.groundH, L = 190; return ob.dir > 0 ? { y0: ob.cy + ob.R * 0.6, y1: Math.min(gy, ob.cy + ob.R * 0.6 + L) } : { y0: Math.max(0, ob.cy - ob.R * 0.6 - L), y1: ob.cy - ob.R * 0.6 }; }, // short bolt (190 px): leaves room on both sides
    pos(ob) { return { x: ob.x + ob.rel, y: ob.cy }; },
    collide(ob, bx, by, br, S) {
      if (corridorHit(ob, bx, by, br)) return true;
      const cx = ob.x + ob.rel;
      if (hzCircle(cx, ob.cy, ob.R - 3, bx, by, br)) return true;
      if (!ob.active) return false;
      const b = this.bolt(ob, S && S.H ? S : { H: 800, groundH: 92 });
      return Math.abs(bx - cx) < ob.bw + br - 3 && by + br - 3 > b.y0 && by - br + 3 < b.y1;
    },
    draw(c, ob, S) { window.FX.drawPipePair(c, ob, S); this.drawTele(c, ob, S); const x = ob.x + ob.rel;
      c.save(); c.fillStyle = "#4A3A6A"; for (const [dx, dy, r] of [[-12, 2, 11], [0, -4, 14], [13, 2, 10]]) { c.beginPath(); c.arc(x + dx, ob.cy + dy, r, 0, TAU); c.fill(); } c.restore(); },
    drawTele(c, ob, S) { const x = ob.x + ob.rel; if (!ob.warnOn && !ob.active) return; const b = this.bolt(ob, S);
      c.save(); if (ob.active) { c.strokeStyle = "#FFF6A0"; c.lineWidth = 7; c.beginPath(); c.moveTo(x, b.y0);
        for (let y = b.y0, i = 0; y < b.y1; y += 22, i++) c.lineTo(x + (i % 2 ? 7 : -7), Math.min(b.y1, y + 22)); c.stroke(); }
      else { c.globalAlpha = 0.25 + 0.6 * ob.cv; c.strokeStyle = "#FF7CF0"; c.lineWidth = 2 + 3 * ob.cv; c.setLineDash([6, 8]); c.beginPath(); c.moveTo(x, b.y0); c.lineTo(x, b.y1); c.stroke(); }
      c.restore(); }
  }

};

function drawRockShape(c, x, y, w, h, S) {
  c.fillStyle = "#8a7a68";
  c.strokeStyle = "#2b2118"; c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(x + 3, y + h); c.lineTo(x, y + 12); c.lineTo(x + 10, y + 2);
  c.lineTo(x + 26, y); c.lineTo(x + w, y + 8); c.lineTo(x + w - 3, y + h);
  c.closePath(); c.fill(); c.stroke();
  // ljusfasett upptill
  c.fillStyle = "rgba(255,255,255,0.25)";
  c.beginPath();
  c.moveTo(x + 10, y + 2); c.lineTo(x + 26, y); c.lineTo(x + 22, y + 14); c.lineTo(x + 12, y + 12);
  c.closePath(); c.fill();
  // sprickor (struktur)
  c.strokeStyle = "rgba(43,33,24,0.55)"; c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(x + 12, y + 16); c.lineTo(x + 20, y + 26); c.lineTo(x + 18, y + h - 4);
  c.moveTo(x + 28, y + 10); c.lineTo(x + 26, y + 24);
  c.stroke();
  // mossa på skuggsidan
  c.fillStyle = "rgba(90,140,60,0.5)";
  c.beginPath(); c.ellipse(x + 8, y + h - 6, 8, 3.5, 0.3, 0, TAU); c.fill();
}

/* ============================================================
   DIRECTOR — väljer familj, placerar, validerar (rättvisa).
   ============================================================ */

/* stor hazards: shared helpers (pure) */
function hzV(S) { return S.curSpeed || (S.cfg && S.cfg.speed * (1 + (S.cfg.ramp || 0) * 0.5)) || 200; }
function hzBx(S) { return S.bird ? S.bird.x : S.W * 0.32; }
function hzVw(S) { return S.W || 480; }
function hzCircle(hx, hy, r, bx, by, br) { const rr = br + r, dx = bx - hx, dy = by - hy; return dx * dx + dy * dy < rr * rr; }
function hzBody2d(c, x, y, r, col, ink, S, wings) {
  c.save(); c.fillStyle = col; c.strokeStyle = ink; c.lineWidth = 2;
  c.beginPath(); c.ellipse(x, y, r, r * 0.75, 0, 0, TAU); c.fill(); c.stroke();
  if (wings) { const f = Math.abs(Math.sin((S.time || 0) * 30)); c.fillStyle = "rgba(255,255,255,0.7)"; c.beginPath(); c.ellipse(x + 2, y - r * 0.8, r * 0.7, 2 + 4 * f, 0.3, 0, TAU); c.fill(); }
  c.fillStyle = "#fff"; c.beginPath(); c.arc(x - r * 0.5, y - 2, 2.6, 0, TAU); c.fill(); c.restore();
}
const Director = {
  MIN_REACT: 0.62,      // min sekunder mellan hinder (hastighet × tid)
  MIN_REACT_TIMING: 0.9,// extra andrum efter tajminghinder
  // A5: lodrät räckvidd. Med tätare hinder måste höjdskillnaden mellan två öppningar (inkl. glidande
  // öppningars utslag) gå att hinna med: CLIMB px/s ≈ stadig stigning vid ~5 tryck/s.
  CLIMB: 280,
  BREATH_GAP: 18, // round 3 late curve: extra gap on a breath gate
  driftAmpCap(dtMin) { return Math.max(12, Math.round(this.CLIMB * dtMin * 0.25)); },

  // Övre gräns för avstånd (ren funktion). A5: används INTE längre som spawn-tröskel
  // (det gjorde banan 40–110 % glesare än konfigurerat); kvar för bakåtkompatibla verktyg.
  maxSpacing(cfg, speed) {
    const eff = Math.max(speed, cfg.speed * (1 + (cfg.ramp || 0)));
    return cfg.spacing + (cfg.spacingVar || 0) + 40 + eff * 0.9;
  },

  unlocked(level, S) {
    return Object.keys(INTRO).filter(id => level >= introAt(id, S));
  },

  // Nästa spawn-händelse. Returnerar lista (tvilling = två hinder).
  spawnNext(R, S) {
    const cfg = S.cfg;
    const last = S.pipes.length ? S.pipes[S.pipes.length - 1] : null;
    const lastX = last ? last.x : S.W + 100;
    const lastFam = S.spawnLastFam || null;
    const idx = S.spawnCount || 0;
    const prevY0 = S.prevGapY; // thermals: where the bird is coming from

    // 1) välj familj (tajming aldrig intill tajming)
    const dlv = difflv(S);
    const wr = windRulesActive(S);
    let pool = this.weightsFor(dlv, S).filter(e => {
      if (!this.unlocked(dlv, S).includes(e.id)) return false;
      const mod = OBSTACLES[e.id];
      if (wr) { // windRules: one air mechanism at a time (see WIND_RULES_ON)
        const timed = (id) => !!id && (id === "pulse" || !!(OBSTACLES[id] && OBSTACLES[id].timing)); // pulse = timed gate too
        const air = (id) => id === "wind" || id === "gust";
        if (air(lastFam) && (timed(e.id) || e.id === "weave")) return false;
        if (air(e.id) && (timed(lastFam) || lastFam === "weave" || (last && last.twin))) return false;
      }
      if (mod.timing && lastFam && OBSTACLES[lastFam] && OBSTACLES[lastFam].timing) return false;
      // Vävaren: aldrig tajminghinder intill (före eller efter) — andra kolumnen kräver full uppmärksamhet
      if (mod.timing && lastFam === "weave") return false;
      if (e.id === "weave" && lastFam && OBSTACLES[lastFam] && OBSTACLES[lastFam].timing) return false;
      return true;
    });
    if (!pool.length) pool = [{ id: "classic", w: 1 }];
    if (cfg.timingW) pool = pool.map(e => OBSTACLES[e.id].timing ? { id: e.id, w: e.w * cfg.timingW } : e); // late curve: breath levels
    // Fixed campaign plans are authored in src/level-data.js (one family per gate). Daily/Endless
    // deliberately leave this null and continue to use their own seeded Director sequence.
    const planned = cfg.familyPlan && cfg.familyPlan[idx];
    let fam = planned && pool.some(e => e.id === planned) ? planned : pickWeighted(R, pool);
    if (dlv === 1 || idx === 0) fam = "classic"; // rättvis start, alltid
    // round 3 late curve: every Nth gate is a wider classic "breath gate" (RNG pick above is still consumed)
    let breath = !!cfg.breathEvery && idx >= cfg.breathEvery && idx % cfg.breathEvery === cfg.breathEvery - 1;
    if (breath) fam = "classic";
    // BANOR P1-1: the authored phrase/arc for this gate (campaign only; Daily/Endless/Hardcore/events have none).
    const ph = phraseAt(cfg, idx);
    if (ph && ph[4] === "r" && fam === "classic" && idx > 0) breath = true; // the breather section: wider still gates

    // 2) avstånd (reaktionstid i sekunder, aldrig under minimum)
    // Gate A: rampen ökar farten mitt i nivån — räkna med MAXIMAL
    // effektiv fart så reaktionstiden håller hela vägen till målet.
    const speed = cfg.speed * (1 + (cfg.ramp || 0));
    let spacing = cfg.spacing;
    if (cfg.spacingVar) spacing += R.range(-cfg.spacingVar, cfg.spacingVar);
    const minGap = (OBSTACLES[fam].timing || (lastFam && OBSTACLES[lastFam] && OBSTACLES[lastFam].timing))
      ? this.MIN_REACT_TIMING : this.MIN_REACT;
    spacing = Math.max(spacing, speed * minGap);
    if (fam === "wind" || fam === "gust" || fam === "laser") spacing += 40;
    if (last && last.fam === "tunnel") spacing += last.w - 78; // stor polish: measure from the tunnel exit
    if (fam === "tunnel") spacing += 30;
    if (ph && ph[4] === "r") spacing = Math.round(spacing * 1.08); // breather: a little more air between gates

    const x = idx === 0 && !S.pipes.length
      ? S.W + 120
      : Math.max(lastX + spacing, S.W + 60);

    // 3) gapY-promenad (familjens mingap styr bandet).
    // A5: höjdskillnaden begränsas av tiden till hindret vid maxfart (räckvidd), minus glidande
    // öppningars utslag (förra + detta), så tätare banor aldrig kräver omöjliga klättringar.
    const dtMin = last ? (x - lastX) / speed : 2;
    const ampCap = this.driftAmpCap(dtMin);
    const prevAmp = last && last.fam === "drift" ? Math.min(last.amp || 0, ampCap) : 0;
    const thisAmp = fam === "drift" ? ampCap : 0;
    const jumpCap = Math.max(40, this.CLIMB * dtMin - prevAmp - thisAmp);
    const famMinGap = fam === "blade" ? 245 : fam === "pendulum" || fam === "swinglog" ? 235 :
      fam === "laser" ? 210 : fam === "rock" || fam === "icicle" ? 190 :
      fam === "coconut" || fam === "crystal" ? 200 :
      fam === "bumble" || fam === "lantern" ? 215 :
      fam === "jaws" || fam === "rotor" ? 215 : fam === "orbit" ? 225 : fam === "tunnel" ? Math.max(200, cfg.gap + 44) :
      fam === "wasp" || fam === "fish" || fam === "crow" ? 215 : fam === "cone" || fam === "storm" ? Math.max(200, cfg.gap + 20) :
      fam === "slider" ? Math.max(185, cfg.gap + 16) : fam === "choice" ? Math.max(cfg.gap, 180) :
      fam === "narrow" ? Math.max(cfg.gap, 200) :
      cfg.gap + (breath ? this.BREATH_GAP : 0);
    const wres = ph ? phraseGapY(R, S, S.prevGapY, famMinGap, jumpCap, ph, idx) : walkGapY(R, S, S.prevGapY, famMinGap, jumpCap);

    // 4) bygg hindret + validera
    const mk = (fx, fy) => {
      const ob = OBSTACLES[fam].spawn(R, S, fx, fy);
      if (ob.fam === "drift" && ob.amp > ampCap) ob.amp = ampCap; // A5: utslag ≤ räckvidd/4
      return this.validate(ob, S);
    };
    if (fam === "weave") {
      const w = this.weavePair(R, S, x, wres, speed, jumpCap, dlv);
      if (w) {
        if (thermalsActive(S)) this.thermalFor(R, S, w[0], last, prevY0, jumpCap, dlv, fam);
        for (const ob of w) S.pipes.push(ob); S.prevGapY = w[1].gapY; S.spawnLastFam = fam; S.spawnCount = idx + 1; return w;
      }
      fam = "classic"; // banan för smal för en rättvis S ⇒ en vanlig port på samma plats
    }
    const out = [mk(x, wres.y)];
    if (wr && (fam === "wind" || fam === "gust") && last && (last.fam === "wind" || last.fam === "gust") && out[0].dir !== last.dir) {
      out[0].dir = last.dir; out[0].accel = Math.abs(out[0].accel) * last.dir;
    }
    if (breath) { out[0].gap += this.BREATH_GAP; out[0].breath = true; }
    S.prevGapY = wres.y;

    // 5) tvillingformation (klassisk L2+): två snabba rör = 2 poäng.
    // Gate A: tvillingen valideras självständigt och får ett eget
    // minimiavstånd (effektiv fart × 0.55 s) så paret aldrig blir omöjligt.
    // A7 (P1-4): villkoret `dlv <= 10` gjorde cfg.twinCh för L11+ till död kod — nu styr cfg.twinCh.
    if (fam === "classic" && !breath && dlv >= 2 && R.chance(cfg.twinCh != null ? cfg.twinCh : 0.22) && !(wr && lastFam === "wind")) {
      const twinDx = Math.max(150, Math.round(speed * 0.55));
      const y2 = clamp(wres.y + R.range(-70, 70), wres.lo, wres.hi);
      const ob2 = OBSTACLES.classic.spawn(R, S, x + twinDx, y2);
      ob2.twin = true;
      out.push(this.validate(ob2, S));
      S.prevGapY = ob2.gapY; // A7: nästa promenadsteg utgår från tvillingen (räckviddstaket gäller från den)
    }

    if (thermalsActive(S)) this.thermalFor(R, S, out[0], last, prevY0, jumpCap, dlv, fam);
    for (const ob of out) S.pipes.push(ob);
    S.spawnLastFam = fam;
    S.spawnCount = idx + 1;
    return out;
  },

  /* Round 3 idea 1 – one thermal band in the open air BEFORE gate `a` (between the previous gate's right edge and a.x),
     placed across the line the bird flies from the previous opening to this one, so it changes the flap rhythm:
     ▲ lift = you fall slower (flap less), ▼ sink = you fall faster (flap more). Flap velocity is absolute, so a
     band never stops a flap from working. Data lives on the obstacle (a.th = [{x0,x1,y0,y1,a}], x relative to a.x)
     ⇒ Sim snapshots, replays and the planner see exactly what live play sees; the force is summed into windA in
     stepPlaying (Sim = live).
     E's conditions: static bands (never move or switch ⇒ stricter than "freeze 0.7 s before a gate"); the band ends
     ≥ max(40 px, 0.25 s) before the next gate and starts 24 px after the previous one, so no force ever acts inside a
     gate or on its opening; |a| ≤ 0.22 g (< g ⇒ a lift only slows the fall, you can never rise without flapping);
     L1–3 weak lift only (0.10 g); no lift above y 120 (ceiling clamp); no sink within 90 px of the ground; sink only
     before a still gate (classic/Weaver) and only when the climb to it is ≤ 0.5 × the CLIMB×dt cap; half-strength
     lift before moving/timed gates (drift, pulse, pendulum, rock, laser, blade); none next to wind tunnels, inside twin pairs or between
     the Weaver's two columns. */
  THERMAL: { MAXG: 0.22, MIN_SEG: 150, AFTER: 24, BEFORE_S: 0.25, CEIL_TOP: 120, GROUND_PAD: 90 },
  // calibrated with tools/difficulty/sky-sweep.mjs so Sky D12 holds the Classic floor (L18+ is where D12 is already strained)
  thermalMag(dlv) { return dlv <= 3 ? 0.10 : dlv <= 7 ? 0.15 : dlv <= 17 ? 0.17 : 0.14; },
  thermalSinkP(dlv) { return dlv <= 3 ? 0 : dlv <= 7 ? 0.4 : dlv <= 17 ? 0.5 : 0.35; },
  thermalFor(R, S, a, last, prevY, jumpCap, dlv, fam) {
    if (!last || !a) return;
    const T = this.THERMAL, speed = S.cfg.speed * (1 + (S.cfg.ramp || 0));
    const xa = last.x + last.w + T.AFTER, xb = a.x - Math.max(40, speed * T.BEFORE_S);
    if (a.x - (last.x + last.w) < T.MIN_SEG || xb - xa < 80 || fam === "wind" || last.fam === "wind") return;
    if (windRulesActive(S) && S.pipes.slice(-2).some(o => o.fam === "wind")) return; // windRules: no band within 2 gates of a tunnel
    const groundY = S.H - S.groundH, yn = a.fam === "drift" && a.baseY != null ? a.baseY : a.gapY;
    const yp = prevY == null ? yn : prevY, climb = yp - yn; // > 0 ⇒ the bird has to climb to reach this gate
    const still = a.fam === "classic" || a.fam === "weave";
    const A = Math.round(1500 * this.thermalMag(dlv) * (still ? 1 : 0.5)); // calibration: half force before a moving/timed gate
    const mid = (yp + yn) / 2 + R.range(-30, 30), h = Math.min(240, R.range(110, 170) + Math.abs(yp - yn) * 0.5);
    let y0 = Math.round(mid - h / 2), y1 = Math.round(mid + h / 2);
    let sink = R.chance(this.thermalSinkP(dlv));
    // calibration (Sky D12 must hold the Classic floor): sink only before a still gate and only for an easy climb
    if (sink && (climb > jumpCap * 0.5 || !still)) sink = false;
    const x0 = Math.round(xa + R.range(0, 0.15) * (xb - xa) - a.x), x1 = Math.round(xb - a.x);
    a.th = this.validateThermals([{ x0, x1, y0, y1, a: sink ? A : -A }], groundY);
    if (!a.th.length) delete a.th;
  },
  validateThermals(bands, groundY) {
    const T = this.THERMAL, maxA = Math.round(1500 * T.MAXG);
    return bands.filter(b => {
      b.a = Math.max(-maxA, Math.min(maxA, b.a));
      if (b.a < 0) b.y0 = Math.max(T.CEIL_TOP, b.y0); else b.y0 = Math.max(20, b.y0);
      b.y1 = Math.min(b.a > 0 ? groundY - T.GROUND_PAD : groundY - 4, b.y1);
      return b.y1 - b.y0 >= 60 && b.x1 - b.x0 >= 60;
    });
  },
  // force on the bird from thermal bands (called from stepPlaying, Sim and live alike)
  thermalA(S) {
    let A = 0; const bx = S.bird.x, by = S.bird.y;
    for (const ob of S.pipes) {
      if (!ob.th) continue;
      for (const b of ob.th) if (bx >= ob.x + b.x0 && bx <= ob.x + b.x1 && by >= b.y0 && by <= b.y1) A += b.a;
    }
    return A;
  },

  /* Vävaren-paret (E:s villkor):
     - x2 = x + max(150, maxfart × 0,55) (samma golv som tvillingar), maxfart = speed × (1 + ramp)
     - höjdskillnaden mellan öppningarnas mitt ≤ CLIMB × dt × 0,9 där dt = dx / maxfart
     - kolumn 1 nås från förra öppningen inom samma räckviddstak (jumpCap) som alla andra hinder
     - från L18 kortas förskjutningen (×0,75), gapet (cfg.gap + 24) rörs inte
     - båda kolumnerna valideras; andra kolumnen styr lastX/prevGapY. Returnerar null om ingen rättvis S ryms. */
  WEAVE_MIN_OFF: 48,
  weightsFor, // exponerad så att testverktyg kan bygga en "bara Vävaren"-bana i sidan (ingen prod-krok)
  weavePair(R, S, x, wres, speed, jumpCap, dlv) {
    const G = S.cfg.gap + 24;
    const dx = Math.max(150, Math.round(speed * 0.55));
    const capClimb = this.CLIMB * (dx / speed) * 0.9;
    const lo = 110 + G / 2, hi = S.H - S.groundH - 95 - G / 2;
    let off = Math.min(capClimb, hi - lo) * R.range(0.8, 1.0);
    if (dlv >= 18) off *= 0.75;
    // kolumn 1 = den lägre öppningen (dyk), kolumn 2 = den högre (klättra)
    let y1 = clamp(wres.y, lo + off, hi);
    if (S.prevGapY != null && y1 - S.prevGapY > jumpCap) { y1 = Math.max(lo, S.prevGapY + jumpCap); off = Math.min(off, y1 - lo); }
    if (off < this.WEAVE_MIN_OFF) return null;
    const a = this.validate(OBSTACLES.weave.spawn(R, S, x, y1, 1), S);
    const b = this.validate(OBSTACLES.weave.spawn(R, S, x + dx, a.gapY - off, 2), S);
    // efter validering: förskjutningen får aldrig växa över klättertaket
    if (a.gapY - b.gapY > capClimb) b.gapY = a.gapY - capClimb;
    a.pairDx = dx; a.pairY = b.gapY; b.pairDx = dx; b.pairY1 = a.gapY; // länk åt båda håll (ritning/test)
    return [a, b];
  },

  // Rättvisekontroll: kläm parametrar så passage alltid finns.
  validate(ob, S) {
    const speed = S.cfg.speed;
    const gy = S.H - S.groundH;
    if (ob.fam === "classic" || ob.fam === "drift") {
      ob.gap = S.cfg.gap;
    } else if (ob.fam === "weave") {
      ob.gap = S.cfg.gap + 24;
    } else if (ob.fam === "pulse") {
      if (ob.baseGap - ob.amp < 130) ob.amp = Math.max(0, ob.baseGap - 130);
    } else if (ob.fam === "wind") {
      const maxA = 0.45 * 1500;
      if (Math.abs(ob.accel) > maxA) ob.accel = Math.sign(ob.accel) * maxA;
    } else if (ob.fam === "pendulum") {
      ob.amp = Math.min(ob.amp, ob.L * 0.95);
      if (ob.period < 2.0) ob.period = 2.0;
      if (ob.gap < 225) ob.gap = 225;
    } else if (ob.fam === "rock") {
      if (ob.warn < 0.85) ob.warn = 0.85;
      if (ob.gap < 185) ob.gap = 185;
    } else if (ob.fam === "laser") {
      const need = (ob.w + 60) / speed + 0.45;
      if (ob.toff < need) ob.toff = need;
      if (ob.gap < 200) ob.gap = 200;
      ob.beamOff = clamp(ob.beamOff, ob.gapY - ob.gap / 2 + 40, ob.gapY + ob.gap / 2 - 40);
    } else if (ob.fam === "blade") {
      ob.amp = Math.min(ob.amp, ob.gap / 2 - 36);
      if (ob.period < 1.8) ob.period = 1.8;
      if (ob.gap < 235) ob.gap = 235;
    } else if (ob.fam === "bumble") { // BANOR P1-5: hover covers the pass (fair phase in spawn), a free band ≥ 140 px
      if (ob.gap < 200) ob.gap = 200;
      const need = 2 * (ob.w + 60) / speed + 0.6;
      if (ob.hover < need) ob.hover = need;
      if (ob.cross < 0.5) ob.cross = 0.5;
      ob.t0 = ob.hover / 2 - (ob.tArr || 0);
      if (ob.gap - 2 * ob.R - 6 < 140) ob.R = Math.max(10, (ob.gap - 146) / 2);
    } else if (ob.fam === "jaws") { // stor polish: the open window covers the pass at the spawn speed (+0.3 s)
      if (ob.openGap < 205) ob.openGap = 205;
      ob.gap = ob.openGap; // band clamp below uses the open size; update() re-derives the live gap
      const need = (ob.w + 60) / speed + 0.3, w = OBSTACLES.jaws.win(ob);
      if (w < need) ob.period += need - w;
      OBSTACLES.jaws.fair(ob);
    } else if (ob.fam === "slider") { // dwell covers the pass; both stops inside the band
      const need = (ob.w + 60) / speed + 0.3;
      if (ob.dwell < need) ob.dwell = need;
      const lo = 110 + ob.gap / 2, hi = gy - 95 - ob.gap / 2;
      ob.baseY = clamp(ob.baseY, lo, Math.max(lo, hi));
      if (ob.baseY + ob.amp > hi || ob.baseY + ob.amp < lo) ob.amp = -ob.amp;
      if (ob.baseY + ob.amp > hi) ob.amp = hi - ob.baseY;
      if (ob.baseY + ob.amp < lo) ob.amp = lo - ob.baseY;
      ob.gapY = ob.baseY;
      OBSTACLES.slider.fair(ob);
    } else if (ob.fam === "tunnel") { // every step inside the band, exit ≥ 146
      if (ob.gapEnd < 146) ob.gapEnd = 146;
      const lo = 110 + ob.gap / 2, hi = gy - 95 - ob.gap / 2;
      ob.gapY = clamp(ob.gapY, lo, Math.max(lo, hi));
      const lo2 = 110 + ob.gapEnd / 2, hi2 = gy - 95 - ob.gapEnd / 2;
      ob.slope = clamp(ob.gapY + ob.slope, lo2, Math.max(lo2, hi2)) - ob.gapY;
      ob.slope = clamp(ob.slope, -Director.CLIMB * (ob.w / speed) * 0.5, Director.CLIMB * (ob.w / speed) * 0.5);
    } else if (ob.fam === "choice") { // open window covers the pass; both lanes inside the band, never overlapping
      const need = (ob.w + 60) / speed + 0.3, w = ob.period / 2 - ob.slide;
      if (w < need) ob.period += 2 * (need - w);
      const lo = 110 + ob.gap / 2, hi = gy - 95 - ob.gap / 2, sep = ob.gap + ob.mid;
      ob.gapY = clamp(ob.gapY, lo, Math.max(lo, hi));
      if (ob.gapY2 < lo || ob.gapY2 > hi || Math.abs(ob.gapY2 - ob.gapY) < sep) {
        ob.gapY2 = ob.gapY - sep >= lo ? ob.gapY - sep : ob.gapY + sep;
        if (ob.gapY2 > hi) { ob.gapY2 = null; } // no room for a second lane ⇒ plain gate with a shutter-free column
      }
      if (ob.gapY2 == null) { ob.gapY2 = ob.gapY; ob.single = true; }
      OBSTACLES.choice.fair(ob);
    } else if (ob.fam === "orbit") { // balls never reach the approach line before the bird does; centre band ≥ 2·(rad−ballR)
      if (ob.gap < 225) ob.gap = 225;
      ob.rad = Math.round(ob.gap * 0.36);
      ob.period = Math.max(ob.period, 4 * (ob.rad + ob.ballR + 14) / speed);
      ob.ph = Math.PI / 2 - ob.dir * TAU * ob.tArr / ob.period;
    } else if (ob.fam === "rotor") { // the arm cannot sweep the approach before the bird gets there
      if (ob.gap < 220) ob.gap = 220;
      ob.L = Math.round(ob.gap * 0.6);
      ob.period = Math.max(ob.period, 4.4 * ob.L / speed);
      ob.ph = (ob.side < 0 ? -Math.PI / 2 : Math.PI / 2) - ob.dir * TAU * ob.tArr / ob.period;
    } else if (ob.fam === "lantern") { // BANOR P1-5: lamp + radius never deeper than 0.46·gap, slow swell
      if (ob.gap < 205) ob.gap = 205;
      if (ob.period < 2.0) ob.period = 2.0;
      ob.base = ob.gap * 0.28;
      ob.amp = clamp(ob.amp, 0, Math.min(ob.base - ob.r - 6, ob.gap * 0.46 - ob.r - ob.base));
    }
    // håll gapY inom banan
    const lo = 110 + ob.gap / 2, hi = gy - 95 - ob.gap / 2;
    if (lo <= hi) ob.gapY = clamp(ob.gapY, lo, hi);
    else { ob.gapY = (110 + gy - 95) / 2; }
    if (ob.baseY != null) ob.baseY = clamp(ob.baseY, lo, Math.max(lo, hi));
    if (ob.fam === "slider" && ob.baseY != null) { const lo = 110 + ob.gap / 2, hi = gy - 95 - ob.gap / 2; if (ob.baseY + ob.amp > hi || ob.baseY + ob.amp < lo) ob.amp = clamp(ob.baseY + ob.amp, lo, Math.max(lo, hi)) - ob.baseY; }
    if (ob.fam === "bumble" || ob.fam === "lantern" || NEW6[ob.fam]) { const t0 = ob.t; if (NEW6[ob.fam]) ob.t = 0; OBSTACLES[ob.fam].update(ob, 0); if (NEW6[ob.fam]) ob.t = t0; } // derived pose after the clamps
    return ob;
  },

  // Fristående sekvensgenerering för tester (rör inte live-state).
  genSequence(cfg, S_like, seed, n) {
    const R = {
      _f: mulberry32(seed >>> 0),
      next() { return this._f(); },
      range(a, b) { return a + this._f() * (b - a); },
      int(a, b) { return a + Math.floor(this._f() * (b - a + 1)); },
      pick(arr) { return arr[Math.floor(this._f() * arr.length) % arr.length]; },
      chance(p) { return this._f() < p; }
    };
    const fake = {
      cfg, level: cfg.level, H: S_like.H, groundH: S_like.groundH, W: S_like.W,
      pipes: [], prevGapY: null, spawnLastFam: null, spawnCount: 0
    };
    const seq = [];
    for (let i = 0; i < n; i++) {
      // tillfällig S-kopia: spawnNext läser S.pipes/S.prevGapY m.m.
      const made = this.spawnNext(R, fake);
      for (const ob of made) seq.push(JSON.parse(JSON.stringify(ob)));
      // avancera x som spelet skulle (för realistiska lastX)
      for (const ob of fake.pipes) ob._sx = 1;
    }
    // OBS: spawnNext använder S.W för första x — deterministiskt per seed. OK.
    return seq;
  },

  describe(level, S) {
    const now = Object.keys(INTRO).filter(id => introAt(id, S) === level);
    if (!now.length) return null;
    const names = now.map(id => (window.I18N ? I18N.famName(id) : NAMES[id]));
    return window.I18N ? I18N.t("new_hazard", { names: names.join(", ") }) : ("Nytt hinder: " + names.join(", ") + "!");
  }
};

window.OBSTACLES = OBSTACLES;
window.Director = Director;
window.OBSTACLE_INTRO = INTRO;
window.OBSTACLE_NAMES = NAMES;
window.OBSTACLE_INTRO_AT = introAt;
window.OBSTACLE_HOME_WORLD = HOME_WORLD;
window.OBSTACLE_HAZARDS = { world: HZ, intro: HZ_INTRO };
window.WEAVE_ON = WEAVE_ON;
window.THERMALS_ON = THERMALS_ON;
window.WIND_RULES_ON = WIND_RULES_ON;
Director.windRulesActive = windRulesActive;
window.thermalsActive = thermalsActive;
})();
