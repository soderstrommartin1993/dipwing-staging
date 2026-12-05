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

function next() {
  return fromMonet() || fromChallenge() || fromMandate() || fromProgress();
}

window.GapsGoals = { next, fromMonet };
})();
