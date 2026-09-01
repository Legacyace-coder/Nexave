export const SUITABILITY_VERSION = "1.0";

const clamp = (value, min = 0, max = 100) =>
  Math.max(min, Math.min(max, Number(value) || 0));

export function calculateSuitabilityAssessment({
  age = null,
  employmentStatus = "unknown",
  monthlyIncome = 0,
  monthlyExpenses = 0,
  assets = 0,
  liabilities = 0,
  emergencySavings = 0,
  investmentExperience = "none",
  investmentKnowledge = "basic",
  objective = "wealth-growth",
  horizonYears = 3,
  riskTolerance = "moderate",
  liquidityNeed = "medium",
  canAffordLoss = "partially",
}) {
  const income = Math.max(0, Number(monthlyIncome) || 0);
  const expenses = Math.max(0, Number(monthlyExpenses) || 0);
  const netWorth =
    Math.max(0, Number(assets) || 0) -
    Math.max(0, Number(liabilities) || 0);

  const monthlySurplus = Math.max(0, income - expenses);

  const emergencyMonths =
    expenses > 0
      ? emergencySavings / expenses
      : emergencySavings > 0
        ? 12
        : 0;

  /*
   * Risk capacity:
   * This represents ability to absorb losses,
   * not willingness to take risk.
   */
  let capacity = 50;

  if (monthlySurplus > 0) capacity += 10;
  if (monthlySurplus >= expenses) capacity += 10;
  if (emergencyMonths >= 3) capacity += 10;
  if (emergencyMonths >= 6) capacity += 10;
  if (netWorth > 0) capacity += 5;

  if (liabilities > assets * 0.5 && assets > 0) {
    capacity -= 20;
  }

  if (employmentStatus === "unstable") {
    capacity -= 15;
  }

  if (employmentStatus === "unemployed") {
    capacity -= 25;
  }

  capacity = clamp(capacity);

  /*
   * Risk tolerance:
   * What the user says they are comfortable with.
   */
  const toleranceMap = {
    "very-low": 20,
    low: 35,
    moderate: 55,
    high: 75,
    "very-high": 90,
  };

  const tolerance =
    toleranceMap[riskTolerance] ?? 55;

  /*
   * Knowledge / experience:
   * Used as a separate suitability dimension.
   */
  const knowledgeMap = {
    none: 15,
    basic: 35,
    intermediate: 60,
    advanced: 80,
  };

  const experienceMap = {
    none: 15,
    limited: 35,
    some: 60,
    extensive: 80,
  };

  const knowledge =
    knowledgeMap[investmentKnowledge] ?? 35;

  const experience =
    experienceMap[investmentExperience] ?? 15;

  /*
   * Time horizon.
   */
  let horizonScore = 35;

  if (horizonYears >= 1) horizonScore = 45;
  if (horizonYears >= 3) horizonScore = 60;
  if (horizonYears >= 5) horizonScore = 75;
  if (horizonYears >= 10) horizonScore = 90;

  /*
   * Liquidity requirement works in the opposite
   * direction: high liquidity needs reduce
   * suitability for volatile investments.
   */
  const liquidityMap = {
    high: 25,
    medium: 55,
    low: 80,
  };

  const liquidity =
    liquidityMap[liquidityNeed] ?? 55;

  const lossMap = {
    no: 20,
    partially: 50,
    yes: 85,
  };

  const lossCapacity =
    lossMap[canAffordLoss] ?? 50;

  /*
   * Overall suitability score.
   */
  const score = Math.round(
    capacity * 0.25 +
    tolerance * 0.20 +
    horizonScore * 0.15 +
    liquidity * 0.10 +
    knowledge * 0.10 +
    experience * 0.10 +
    lossCapacity * 0.10
  );

  const reasons = [];
  const blockers = [];

  if (emergencyMonths < 3) {
    blockers.push(
      "Emergency savings are below three months of expenses."
    );
  } else {
    reasons.push(
      `Emergency savings cover approximately ${emergencyMonths.toFixed(1)} months of expenses.`
    );
  }

  if (monthlySurplus <= 0) {
    blockers.push(
      "Current income does not show a positive monthly surplus."
    );
  } else {
    reasons.push(
      "Your current income and expenses show a positive monthly surplus."
    );
  }

  if (capacity < 40) {
    blockers.push(
      "Your current financial position suggests limited ability to absorb investment losses."
    );
  }

  if (horizonYears < 3) {
    blockers.push(
      "The selected investment horizon is relatively short for higher-volatility assets."
    );
  }

  if (knowledge === 15 || experience === 15) {
    blockers.push(
      "Investment knowledge or experience is currently limited."
    );
  }

  if (tolerance >= 75 && capacity < 50) {
    blockers.push(
      "Your willingness to take risk appears higher than your current financial capacity for losses."
    );
  }

  if (capacity >= 70) {
    reasons.push(
      "Your current financial capacity provides some ability to absorb investment losses."
    );
  }

  if (horizonYears >= 5) {
    reasons.push(
      "Your investment horizon is long enough to consider long-term growth assets."
    );
  }

  let riskProfile = "moderate";

  const effectiveRisk =
    Math.min(capacity, tolerance);

  if (effectiveRisk < 35) {
    riskProfile = "very-conservative";
  } else if (effectiveRisk < 50) {
    riskProfile = "conservative";
  } else if (effectiveRisk >= 70) {
    riskProfile = "growth";
  }

  let status = "review";

  if (blockers.length >= 3 || score < 40) {
    status = "not-ready";
  } else if (score >= 70 && blockers.length === 0) {
    status = "suitable-to-explore";
  }

  return {
    version: SUITABILITY_VERSION,
    score,
    status,
    riskProfile,
    riskCapacity: capacity,
    riskTolerance: tolerance,
    horizonScore,
    liquidityScore: liquidity,
    knowledgeScore: knowledge,
    experienceScore: experience,
    lossCapacityScore: lossCapacity,
    monthlySurplus,
    emergencyMonths,
    netWorth,
    reasons,
    blockers,
    inputs: {
      age,
      employmentStatus,
      monthlyIncome: income,
      monthlyExpenses: expenses,
      assets,
      liabilities,
      emergencySavings,
      investmentExperience,
      investmentKnowledge,
      objective,
      horizonYears,
      riskTolerance,
      liquidityNeed,
      canAffordLoss,
    },
  };
}
