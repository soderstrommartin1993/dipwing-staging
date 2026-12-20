/* ============================================================
   DIPWING — src/fartringar.js · Skicklighetsbaserade fartringar (samlad.5 Fas 2)
   - Placeras längs djärvare, risk-belönande linjer mellan hinder (egen seedad RNG -> rör aldrig sim-core)
   - Att flyga rakt igenom ger en kort, skön fartboost + vindström + bonuspoäng + Vingträds-synergi
   - ALDRIG odödlighet, ALDRIG autoklarning; alla rör- och markkollisioner förblir 100 % dödliga!
   ============================================================ */
(function () {
"use strict";

function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let list = [];
let rng = makeRng(1);
let boostT = 0;
let boostDur = 0.85;
let boostSpeedMul = 1.14;
let ringsHit = 0;
let ringScore = 0;
let ringChain = 0;
let shieldCharges = 0;
let cleanPassedSinceShield = 0;
let ringsSinceShield = 0;
let shieldGraceT = 0;

function vtStats(S) {
  try {
    if (window.Vingtrad && Vingtrad.computeStats) {
      return Vingtrad.computeStats(S && S.runMode, S && S.hardcore);
    }
  } catch (e) {}
  return {
    active: false, ringScoreMul: 1, ringBoostDurMul: 1, ringBoostSpeedMul: 1,
    ringBoostDisabled: false, ringCoinBonus: 0, shieldChargeEvery: 0, shieldRingEvery: 0, speedChain: false
  };
}

function reset(seed) {
  list = [];
  rng = makeRng((seed >>> 0) ^ 0x52494E47);
  boostT = 0;
  boostDur = 0.85;
  boostSpeedMul = 1.14;
  ringsHit = 0;
  ringScore = 0;
  ringChain = 0;
  shieldCharges = 0;
  cleanPassedSinceShield = 0;
  ringsSinceShield = 0;
  shieldGraceT = 0;
}

function clearForContinue() {
  list = [];
  boostT = 0;
  ringChain = 0;
}

function onObstaclePassed(S) {
  const st = vtStats(S);
  if (st.shieldChargeEvery > 0 && shieldCharges < 1) {
    cleanPassedSinceShield++;
    if (cleanPassedSinceShield >= st.shieldChargeEvery) {
      cleanPassedSinceShield = 0;
      shieldCharges = 1;
      if (S && !S.simMode) {
        try {
          const isEn = document.documentElement.lang === "en";
          S.popups.push({ x: S.bird.x + 12, y: S.bird.y - 34, t: 0, txt: isEn ? "Wind Shield!" : "Vindsköld!", near: true });
          if (window.AudioFX) AudioFX.tone(880, 0.14, "sine", 0.12);
        } catch (e) {}
      }
    }
  }
}

/* Förbrukar en laddad vindsköld vid rörkollision (ALDRIG vid markkrasch, max 1 sköld i taget).
   En naiv bot dör på hinder 1–3 och hinner ALDRIG ladda en vindsköld (kräver >=12 felfria hinder eller 4 fartringar). */
function tryConsumeShield(S, isGround) {
  if (isGround) return false; // Markkrasch är ALLTID dödlig
  if (shieldGraceT > 0) return true;
  if (shieldCharges <= 0) return false;
  shieldCharges = 0;
  shieldGraceT = 0.38; // kort återhämtningsfönster för att komma loss ur hindret
  if (S && !S.simMode) {
    try {
      const isEn = document.documentElement.lang === "en";
      S.shake = Math.max(S.shake || 0, 5);
      S.shakeT = Math.max(S.shakeT || 0, 0.2);
      S.popups.push({ x: S.bird.x + 14, y: S.bird.y - 30, t: 0, txt: isEn ? "Shield broke!" : "Sköld brast!" });
      if (window.AudioFX) AudioFX.tone(320, 0.18, "triangle", 0.14, 180);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        S.particles.push({
          x: S.bird.x, y: S.bird.y,
          vx: Math.cos(a) * 140, vy: Math.sin(a) * 140,
          r: 3.2, t: 0, life: 0.35, col: "167,139,250"
        });
      }
    } catch (e) {}
  }
  return true;
}

function onSpawn(S, newObs, prevOb) {
  if (!S || S.runMode === "daily" || S.runMode === "hardcore" || S.hardcore) return;
  if (!S || !newObs || !newObs.length || !prevOb) return;
  const ob = newObs[0];
  if (!ob || !Number.isFinite(ob.x) || !Number.isFinite(prevOb.x)) return;
  const idx = S.spawnCount | 0;
  // Spawna första fartringen tidigt (hinder 2) så spelaren direkt känner mekaniken, därefter var 3:e lucka
  if (idx !== 2 && idx % 3 !== 2) return;
  const gapX = ob.x - (prevOb.x + (prevOb.w || 78));
  if (gapX < 120) return; // tillräckligt med luft mellan rören

  const gy = S.H - (S.groundH || 96);
  const midX = prevOb.x + (prevOb.w || 78) + gapX * 0.52;
  const baseMidY = ((prevOb.gapY || S.H * 0.45) + (ob.gapY || S.H * 0.45)) * 0.5;
  // Djärvare, skicklighetsbaserad linje: skjut upp eller ned 46..78 px från rak mittlinje
  const dir = rng() < 0.5 ? -1 : 1;
  const offset = 46 + rng() * 32;
  const y = Math.max(115, Math.min(gy - 115, baseMidY + dir * offset));

  list.push({
    id: idx,
    x: midX,
    y,
    r: 28,
    hit: false,
    hitT: 0,
    ph: rng() * Math.PI * 2
  });
}

function update(dt, S, speed) {
  if (shieldGraceT > 0) shieldGraceT = Math.max(0, shieldGraceT - dt);
  if (boostT > 0) boostT = Math.max(0, boostT - dt);
  if (!list.length) return;
  const bx = S.bird.x, by = S.bird.y;
  const br = (window.DipwingSim && DipwingSim.PHYS && DipwingSim.PHYS.BIRD_R) || 11;
  const st = vtStats(S);

  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    r.x -= speed * dt;
    if (r.hit) {
      r.hitT += dt;
      if (r.hitT > 0.45 || r.x < -80) list.splice(i, 1);
      continue;
    }
    if (r.x < -80) { list.splice(i, 1); continue; }
    if (!r.missed && r.x < bx - r.r - br - 16) {
      r.missed = true;
      ringChain = 0;
    }

    // Träffkontroll: fågeln flyger rakt igenom ringen
    const dx = bx - r.x, dy = by - r.y;
    const hitR = r.r + br + 3;
    if (dx * dx + dy * dy <= hitR * hitR) {
      r.hit = true;
      r.hitT = 0.001;
      ringsHit++;
      if (st.speedChain) ringChain++;
      else ringChain = 0;
      const chainMul = st.speedChain ? (ringChain <= 1 ? 1 : Math.min(2.5, 1 + (ringChain - 1) * 0.5)) : 1;
      const pts = Math.round(50 * st.ringScoreMul * chainMul);
      ringScore += pts;
      S.bonusScore = (S.bonusScore || 0) + pts;
      if (!st.ringBoostDisabled) {
        boostDur = 0.85 * st.ringBoostDurMul;
        boostT = boostDur;
        boostSpeedMul = 1.14 * (st.ringBoostSpeedMul || 1);
      }
      if (st.shieldRingEvery > 0 && shieldCharges < 1) {
        ringsSinceShield++;
        if (ringsSinceShield >= st.shieldRingEvery) {
          ringsSinceShield = 0;
          shieldCharges = 1;
        }
      }
      if (!S.simMode) {
        S.flowStreak = (S.flowStreak || 0) + (st.flowDouble ? 4 : 2);
        try {
          if (st.ringCoinBonus > 0 && window.SaveV2 && SaveV2.earnCoins) {
            SaveV2.earnCoins(st.ringCoinBonus, "ring:" + (S.runSeed || 0) + ":" + r.id, "ring");
          }
        } catch (e) {}
        try {
          if (window.AudioFX) {
            if (AudioFX.play) AudioFX.play("speedRing");
            else { AudioFX.tone(660, 0.09, "triangle", 0.13, 990); AudioFX.tone(990, 0.13, "sine", 0.10, 1320, 0.05); }
          }
        } catch (e) {}
        try { if (window.GapsHaptics) GapsHaptics.play("speedRing"); } catch (e) {}
        try { if (window.FeelJuice && FeelJuice.speedRing) FeelJuice.speedRing(r.x, r.y); } catch (e) {}
        const isEn = document.documentElement.lang === "en";
        const chainTag = chainMul > 1 ? (" ×" + (chainMul % 1 === 0 ? chainMul : chainMul.toFixed(1))) : "";
        const label = (isEn ? "+Boost!" : "+Fart!") + chainTag + " +" + pts;
        S.popups.push({ x: r.x + 10, y: r.y - 26, t: 0, txt: label, near: true });
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          S.particles.push({
            x: r.x + Math.cos(a) * r.r * 0.7,
            y: r.y + Math.sin(a) * r.r * 0.7,
            vx: Math.cos(a) * 130 - 95,
            vy: Math.sin(a) * 110,
            r: 2.8 + (k % 3),
            t: 0,
            life: 0.36 + (k % 3) * 0.05,
            col: k % 2 === 0 ? "56,232,255" : "255,216,74"
          });
        }
      }
    }
  }
}

/* 2D fallback + vindströms-overlay (visas när boost är aktiv, både i 2D och som lätt vindlinje i 3D) */
function draw2d(ctx, S, is3d) {
  if (!S || S.simMode || S.state !== "playing") return;
  const now = S.time || 0;

  // Subtila fartvind-linjer över skärmen under aktiv fartboost
  if (boostT > 0) {
    const a = Math.min(1, boostT / 0.28) * 0.42;
    ctx.save();
    ctx.strokeStyle = "rgba(103,232,249," + a.toFixed(3) + ")";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const ly = 110 + ((i * 113 + Math.floor(now * 280)) % (S.H - 220));
      const lx = ((S.W - ((now * 920 + i * 197) % (S.W + 180))) + 90);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx - 68 - (i % 3) * 22, ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Om 3D-renderaren ritar ringarna själv, rita bara vindlinjerna + ev. aktiv vindsköld-halo runt fågeln
  if (shieldCharges > 0 && S.bird) {
    ctx.save();
    ctx.strokeStyle = "rgba(167,139,250,0.78)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(S.bird.x, S.bird.y, 21 + Math.sin(now * 6) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (S.windCutterT > 0 && S.bird) {
    ctx.save();
    const wa = Math.min(1, S.windCutterT / 0.45);
    ctx.strokeStyle = "rgba(103,232,249," + (0.68 * wa).toFixed(2) + ")";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 3; i++) {
      const oy = (i - 1) * 9;
      const len = 34 + (i === 1 ? 16 : 0) + Math.sin(now * 14 + i) * 5;
      ctx.beginPath();
      ctx.moveTo(S.bird.x - 12, S.bird.y + oy);
      ctx.quadraticCurveTo(S.bird.x - 12 - len * 0.5, S.bird.y + oy + Math.sin(now * 10 + i) * 3, S.bird.x - 12 - len, S.bird.y + oy);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (S.phoenixGraceT > 0 && S.bird) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,152,48," + Math.min(0.95, S.phoenixGraceT * 1.4).toFixed(2) + ")";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(S.bird.x, S.bird.y, 23 + Math.sin(now * 18) * 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (S.petDart && S.petDart.t < S.petDart.dur) {
    const d = S.petDart, u = Math.min(1, d.t / d.dur);
    const px = d.x + (d.tx - d.x) * u, py = d.y + (d.ty - d.y) * u - Math.sin(u * Math.PI) * 22;
    ctx.save();
    ctx.strokeStyle = "rgba(255,224,112," + (1 - u * 0.7).toFixed(2) + ")";
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.quadraticCurveTo((d.x + d.tx) * 0.5, Math.min(d.y, d.ty) - 26, px, py); ctx.stroke();
    ctx.fillStyle = "#ffe57a";
    ctx.beginPath(); ctx.arc(px, py, 5 * (1 - u * 0.4), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (is3d) return;

  // 2D-fallback för fartringar (?render=2d)
  for (const r of list) {
    const sc = r.hit ? (1 + r.hitT * 2.2) : (1 + Math.sin(now * 5 + r.ph) * 0.05);
    const al = r.hit ? Math.max(0, 1 - r.hitT / 0.42) : 0.95;
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.scale(0.55 * sc, sc);
    ctx.globalAlpha = al;
    const g = ctx.createRadialGradient(0, 0, r.r * 0.4, 0, 0, r.r * 1.45);
    g.addColorStop(0, "rgba(56,232,255,0.22)");
    g.addColorStop(0.7, "rgba(255,216,74,0.35)");
    g.addColorStop(1, "rgba(56,232,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r.r * 1.45, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#38e8ff";
    ctx.beginPath(); ctx.arc(0, 0, r.r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffe580";
    ctx.beginPath(); ctx.arc(0, 0, r.r * 0.84, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

window.Fartringar = {
  get list() { return list; },
  get boostT() { return boostT; },
  get boostSpeedMul() { return boostT > 0 ? boostSpeedMul : 1; },
  get ringsHit() { return ringsHit; },
  get ringScore() { return ringScore; },
  get ringChain() { return ringChain; },
  get ringChainMul() { return ringChain <= 1 ? 1 : Math.min(2.5, 1 + (ringChain - 1) * 0.5); },
  get shieldCharges() { return shieldCharges; },
  reset,
  clearForContinue,
  onSpawn,
  onObstaclePassed,
  tryConsumeShield,
  update,
  draw2d
};
})();
