import {
  totalSaved,
  isComplete,
  daysUntil,
  getWeeklyVelocity,
  getConsistencyScore,
} from "./intelligence";

const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

const getGoalHorizon = goal => {
  if (!goal.deadline) return "unknown";

  const days = daysUntil(goal.deadline);

  if (days <= 180) return "short";
  if (days <= 730) return "medium";
  return "long";
};

const getRiskLabel = score => {
  if (score <= 30) return "conservative";
  if (score <= 65) return "balanced";
  return "growth";
};

export function getFinancialSuitability(goals = [], totalSavings = 0) {
  const savings = Math.max(0, Number(totalSavings || 0));

  const activeGoals = goals.filter(goal => !isComplete(goal));

  const goalCommitment = activeGoals.reduce((sum, goal) => {
    const target = Number(goal.target || 0);
    const saved = totalSaved(goal);

    return sum + Math.max(0, target - saved);
  }, 0);

  const emergencyCommitment = activeGoals
    .filter(goal =>
      goal.name?.toLowerCase().includes("emergency")
    )
    .reduce((sum, goal) => {
      const target = Number(goal.target || 0);
      const saved = totalSaved(goal);

      return sum + Math.max(0, target - saved);
    }, 0);

  const protectedAmount = Math.min(
    savings,
    Math.max(goalCommitment, emergencyCommitment)
  );

  const investableSurplus = Math.max(
    0,
    savings - protectedAmount
  );

  const horizons = activeGoals.map(goal => ({
    goal,
    horizon: getGoalHorizon(goal),
  }));

  const shortTermGoals =
    horizons.filter(item => item.horizon === "short");

  const mediumTermGoals =
    horizons.filter(item => item.horizon === "medium");

  const longTermGoals =
    horizons.filter(item => item.horizon === "long");

  const shortTermPressure =
    shortTermGoals.length > 0 ? 30 : 0;

  const mediumTermPressure =
    mediumTermGoals.length > 0 ? 15 : 0;

  const surplusRatio =
    savings > 0
      ? investableSurplus / savings
      : 0;

  const commitmentRatio =
    savings > 0
      ? protectedAmount / savings
      : 1;

  const velocityScores = activeGoals
    .map(goal => getWeeklyVelocity(goal))
    .filter(value => value > 0);

  const averageVelocity =
    velocityScores.length
      ? velocityScores.reduce((sum, value) => sum + value, 0) /
        velocityScores.length
      : 0;

  const consistencyScores = activeGoals
    .map(goal => getConsistencyScore(goal))
    .filter(value => value !== null);

  const averageConsistency =
    consistencyScores.length
      ? consistencyScores.reduce((sum, value) => sum + value, 0) /
        consistencyScores.length
      : null;

  let score = 50;

  score -= shortTermPressure;
  score -= mediumTermPressure;

  if (surplusRatio >= 0.5) score += 15;
  else if (surplusRatio >= 0.25) score += 8;
  else if (surplusRatio < 0.1) score -= 15;

  if (commitmentRatio >= 0.8) score -= 15;
  else if (commitmentRatio <= 0.4) score += 10;

  if (longTermGoals.length > 0) {
    score += 10;
  }

  if (averageConsistency !== null) {
    if (averageConsistency >= 75) score += 5;
    else if (averageConsistency < 40) score -= 5;
  }

  if (averageVelocity <= 0 && activeGoals.length > 0) {
    score -= 10;
  }

  score = clamp(score, 0, 100);

  let risk = getRiskLabel(score);

  const blockers = [];
  const reasons = [];

  if (shortTermGoals.length > 0) {
    blockers.push(
      "Some savings are committed to goals due within six months."
    );

    reasons.push(
      "Near-term goals increase your need for accessible, lower-volatility money."
    );
  }

  if (commitmentRatio >= 0.8) {
    blockers.push(
      "Most of your current savings are already committed to goals."
    );

    reasons.push(
      "Your existing goal commitments leave limited surplus for investment."
    );
  }

  if (investableSurplus <= 0) {
    blockers.push(
      "There is currently no meaningful surplus after goal commitments."
    );
  }

  if (longTermGoals.length > 0) {
    reasons.push(
      "You have at least one longer-term goal that can support a longer investment horizon."
    );
  }

  if (averageConsistency !== null && averageConsistency >= 75) {
    reasons.push(
      "Your saving behaviour shows relatively strong consistency."
    );
  }

  if (surplusRatio >= 0.25) {
    reasons.push(
      "A meaningful portion of your current savings is not tied to existing goal commitments."
    );
  }

  if (!reasons.length) {
    reasons.push(
      "Your profile is based primarily on current savings, goal commitments, liquidity needs, and available surplus."
    );
  }

  /*
   * Safety rule:
   * A user with substantial near-term commitments or no
   * investable surplus should not be classified as growth.
   */
  if (
    investableSurplus <= 0 ||
    shortTermGoals.length > 0 ||
    commitmentRatio >= 0.8
  ) {
    risk = "conservative";
  }

  const confidence = clamp(
    50 +
      (activeGoals.length >= 2 ? 15 : 0) +
      (consistencyScores.length > 0 ? 15 : 0) +
      (savings > 0 ? 10 : 0) +
      (goalCommitment > 0 ? 10 : 0),
    0,
    100
  );

  return {
    risk,
    score,
    confidence,

    totalSavings: savings,
    protectedAmount,
    investableSurplus,

    goalCommitment,
    emergencyCommitment,
    commitmentRatio,
    surplusRatio,

    horizons: {
      shortTerm: shortTermGoals.length,
      mediumTerm: mediumTermGoals.length,
      longTerm: longTermGoals.length,
    },

    averageVelocity,
    averageConsistency,

    reasons,
    blockers,

    canConsiderInvesting:
      investableSurplus > 0 && blockers.length === 0,

    disclaimer:
      "This assessment is educational decision support, not regulated investment advice or a recommendation to buy a specific security.",
  };
}
