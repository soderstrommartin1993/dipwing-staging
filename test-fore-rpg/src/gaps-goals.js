/* ============================================================
   DIPWING — src/gaps-goals.js
   "Next goal" after a crash: one calm suggestion, no timer,
   no guilt, no countdown. Later the monet branch can plug in
   by defining window.MonetQuests.nextGoal() — that result
   wins when present, so season-pass / quest text can appear
   here without this file knowing about prices or IAP.
   ============================================================ */
(function () {
"use strict";

function t(key, vars) {
  try { return window.I18N ? I18N.t(key, vars) : key; } catch (e) { return key; }
}

function fromMonet() {
  try {
    if (window.MonetQuests && typeof MonetQuests.nextGoal === "function") {
      const g = MonetQuests.nextGoal();
      if (g && g.text) return { kind: "quest", text: g.text, meta: g.meta || "", plug: "monet-quests" };
    }
  } catch (e) {}
  return null;
}

function fromChallenge() {
  try {
    const ch = window.GapsUI && GapsUI.activeChallenge && GapsUI.activeChallenge();
    if (ch && ch.score) return { kind: "challenge", text: t("goal_challenge", { n: ch.score }), meta: "", plug: "challenge" };
  } catch (e) {}
  return null;
}

function fromMandate() {
  try {
    if (window.GapsMandates) return GapsMandates.openDaily();
  } catch (e) {}
  return null;
}

function fromProgress() {
  try {
    const S = window.S;
    if (!S || S.runMode === "daily" || S.runMode === "hardcore" || S.runMode === "endless") return null;
    const level = S.level | 0;
    const tier = S.currentTier || window.ACTIVE_LEVEL_TIER || 1;
    if (window.store && store.medal) {
      /* ★ unlocks the next level; ★★ / ★★★ unlock the next tier. */
    }
    if (tier === 1) return { kind: "tier", text: t("goal_unlock_hard"), meta: "", plug: "tier" };
    if (tier === 2) return { kind: "tier", text: t("goal_unlock_hardest"), meta: "", plug: "tier" };
  } catch (e) {}
  try {
    if (window.Daily && Daily.ON) {
      const info = Daily.info(Daily.today());
      const d = Daily.forDate(info.date);
      if (!d.best) return { kind: "daily", text: t("goal_daily_try"), meta: "", plug: "daily" };
      if (d.best && !d.best.cleared) return { kind: "daily", text: t("goal_daily_again"), meta: "", plug: "daily" };
    }
  } catch (e) {}
  return { kind: "retry", text: t("goal_retry"), meta: "", plug: "retry" };
}

function fromNearPB() {
  try {
    const S = window.S;
    if (!S || S.runMode === "scout") return null;
    const score = Math.max(0, S.score | 0);
    let best = 0;
    if (S.runMode === "daily" && window.Daily && typeof Daily.load === "function") {
      best = (Daily.load().best && Daily.load().best.score) | 0;
    } else if (window.store && typeof store.bestFor === "function") {
      best = store.bestFor(S.mode, S.level) | 0;
    }
    const left = best - score;
    if (best > 0 && left > 0 && left <= Math.max(5, Math.ceil(best * 0.25))) {
      const isEn = (window.I18N && I18N.lang === "en") || document.documentElement.lang === "en";
      return { kind: "pb", text: isEn ? (left + " m from your record") : (left + " m från ditt rekord"), meta: "", plug: "near-pb" };
    }
  } catch (e) {}
  return null;
}

function fromNextCosmetic() {
  try {
    if (typeof window.DW_nextCoinGoal !== "function") return null;
    const g = window.DW_nextCoinGoal();
    if (!g || !(g.left > 0)) return null;
    const isEn = (window.I18N && I18N.lang === "en") || document.documentElement.lang === "en";
    return { kind: "cosmetic", text: isEn ? (g.left + " C left to " + g.name) : (g.left + " C kvar till " + g.name), meta: "", plug: "next-cosmetic" };
  } catch (e) {}
  return null;
}

function next() {
  return fromNearPB() || fromNextCosmetic() || fromMonet() || fromChallenge() || fromMandate() || fromProgress();
}

window.GapsGoals = { next, fromMonet, fromNearPB, fromNextCosmetic };
})();
