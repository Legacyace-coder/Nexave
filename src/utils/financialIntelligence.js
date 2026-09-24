import {
  totalSaved as calcTotalSaved,
  isComplete,
  getGoalIntelligence,
  getRecommendedWeeklySavings,
  getWeeklyVelocity,
  getRequiredWeeklySavings
} from "./intelligence.js";

export function normalizeTransaction(entry = {}, fallbackType = "deposit") {
  const amount = Number(entry.amount || 0);
  const date = entry.date || entry.transaction_date || null;

  return {
    ...entry,
    amount,
    type: entry.type || fallbackType,
    note: entry.note || "",
    date: date ? String(date).slice(0, 10) : null
  };
}

export function reconcileGoalTransactions(goal = {}, rawTransactions = []) {
  const transactions = Array.isArray(rawTransactions) && rawTransactions.length
    ? rawTransactions.map(transaction => normalizeTransaction(
        transaction,
        transaction.type || "deposit"
      ))
    : Array.isArray(goal.transactions)
      ? goal.transactions.map(transaction => normalizeTransaction(
          transaction,
          transaction.type || "deposit"
        ))
      : [];

  const deposits = transactions.filter(transaction => transaction.type === "deposit");
  const balance = transactions.reduce((sum, transaction) => {
    if (transaction.type === "deposit") {
      return sum + Number(transaction.amount || 0);
    }

    return sum - Number(transaction.amount || 0);
  }, 0);

  return {
    ...goal,
    deposits,
    transactions,
    balance
  };
}

export function normalizeGoalRecord(goal = {}) {
  const rawDeposits = Array.isArray(goal.deposits) ? goal.deposits : [];
  const rawTransactions = Array.isArray(goal.transactions) ? goal.transactions : [];

  const deposits = rawDeposits.map(deposit => normalizeTransaction(deposit, "deposit"));
  const transactions = rawTransactions.length
    ? rawTransactions.map(transaction => normalizeTransaction(transaction, transaction.type || "deposit"))
    : deposits.map(deposit => ({ ...deposit, type: "deposit" }));

  const target = Math.max(0, Number(goal.target || 0));
  const balance = transactions.reduce((sum, transaction) => {
    if (transaction.type === "deposit") {
      return sum + Number(transaction.amount || 0);
    }

    return sum - Number(transaction.amount || 0);
  }, 0);

  return {
    ...goal,
    id: goal.id,
    name: goal.name || "Untitled goal",
    target,
    deadline: goal.deadline ? String(goal.deadline).slice(0, 10) : null,
    deposits,
    transactions,
    balance
  };
}

export function normalizeRecurringPlan(plan = null) {
  if (!plan) {
    return null;
  }

  const amount = Number(plan.amount ?? plan.value ?? 0);

  return {
    id: plan.id ?? null,
    amount: Number.isFinite(amount) ? amount : 0,
    frequency: plan.frequency || "monthly",
    startDate: plan.start_date
      ? String(plan.start_date).slice(0, 10)
      : plan.startDate
        ? String(plan.startDate).slice(0, 10)
        : null,
    status: plan.status || "active"
  };
}

export function normalizeGoalsCollection(goals = []) {
  if (!Array.isArray(goals)) {
    return [];
  }

  return goals.map(normalizeGoalRecord);
}

export function buildGoalInsight(goal) {
  return {
    goal,
    intelligence: getGoalIntelligence(goal)
  };
}

export function buildFinancialSummary(goals = []) {
  const activeGoals = goals.filter(goal => !isComplete(goal));
  const completedGoals = goals.filter(isComplete);

  const goalInsights = activeGoals.map(goal => ({
    goal,
    intelligence: getGoalIntelligence(goal)
  }));

  const totalSaved = goals.reduce(
    (sum, goal) => sum + calcTotalSaved(goal),
    0
  );

  const totalTarget = goals.reduce(
    (sum, goal) => sum + Number(goal.target || 0),
    0
  );

  const weeklySavingsRate = goalInsights.reduce(
    (sum, item) => sum + (item.intelligence.velocity || 0),
    0
  );

  const weeklyRequiredRate = goalInsights.reduce(
    (sum, item) => sum + (item.intelligence.required || 0),
    0
  );

  const onTrackGoals = goalInsights.filter(
    item => item.intelligence.health.status === "on-track"
  ).length;

  const atRiskGoals = goalInsights.filter(
    item => item.intelligence.health.status === "at-risk"
  ).length;

  const behindGoals = goalInsights.filter(
    item => item.intelligence.health.status === "behind"
  ).length;

  const highestPriorityGoal = [...goalInsights].sort((a, b) => {
    const aRemaining = a.intelligence.remaining || 0;
    const bRemaining = b.intelligence.remaining || 0;

    if (aRemaining !== bRemaining) {
      return aRemaining - bRemaining;
    }

    return (b.intelligence.velocity || 0) - (a.intelligence.velocity || 0);
  })[0];

  const recommendedPlanGoal = [...goalInsights].sort((a, b) => {
    const aRecommended = getRecommendedWeeklySavings(a.goal) || 0;
    const bRecommended = getRecommendedWeeklySavings(b.goal) || 0;
    return bRecommended - aRecommended;
  })[0];

  return {
    totalSaved,
    totalTarget,
    activeGoals: activeGoals.length,
    completedGoals: completedGoals.length,
    goalInsights,
    weeklySavingsRate,
    weeklyRequiredRate,
    onTrackGoals,
    atRiskGoals,
    behindGoals,
    highestPriorityGoal,
    recommendedPlanGoal,
    health: {
      onTrack: onTrackGoals,
      atRisk: atRiskGoals,
      behind: behindGoals,
      total: activeGoals.length
    },
    averageWeeklyVelocity:
      goalInsights.length > 0
        ? weeklySavingsRate / goalInsights.length
        : 0,
    averageRequiredWeeklySavings:
      goalInsights.length > 0
        ? weeklyRequiredRate / goalInsights.length
        : 0,
    strongestGoal: [...goalInsights].sort((a, b) => {
      const requiredA = a.intelligence.required || 0;
      const requiredB = b.intelligence.required || 0;
      const scoreA = requiredA > 0 ? (a.intelligence.velocity || 0) / requiredA : 0;
      const scoreB = requiredB > 0 ? (b.intelligence.velocity || 0) / requiredB : 0;
      return scoreB - scoreA;
    })[0]
  };
}

export function buildGoalForecast(goal) {
  const intelligence = getGoalIntelligence(goal);
  const recommendedWeekly = getRecommendedWeeklySavings(goal);
  const currentWeekly = getWeeklyVelocity(goal);
  const requiredWeekly = getRequiredWeeklySavings(goal);
  const saved = calcTotalSaved(goal);
  const target = Number(goal.target || 0);
  const remaining = Math.max(0, target - saved);
  const progress = target > 0 ? Math.min(100, Math.max(0, Math.round((saved / target) * 100))) : 0;
  const assessment = {
    status: intelligence.health?.status || "active",
    label: intelligence.health?.label || "Active",
    remaining,
    completed: saved >= target,
    progress
  };

  return {
    goal,
    saved,
    target,
    remaining,
    progress,
    currentWeekly,
    requiredWeekly,
    recommendedWeekly,
    assessment,
    ...intelligence
  };
}

export function getGoalProgress(goal = {}) {
  const target = Number(goal.target || 0);

  if (target <= 0) {
    return 0;
  }

  return Math.min(
    100,
    Math.max(0, Math.round((calcTotalSaved(goal) / target) * 100))
  );
}

export function getNextGoalMilestone(goal = {}) {
  const target = Math.max(0, Number(goal.target || 0));
  const saved = calcTotalSaved(goal);
  const milestones = [25, 50, 75, 100];

  for (const percentage of milestones) {
    const amount = target * (percentage / 100);

    if (saved < amount) {
      return {
        percentage,
        amount,
        remaining: amount - saved
      };
    }
  }

  return {
    percentage: 100,
    amount: target,
    remaining: 0
  };
}

export function buildPersonalPlan(goals = [], totalSavings = 0) {
  const normalizedGoals = normalizeGoalsCollection(goals);
  const activeGoals = normalizedGoals.filter(goal => !isComplete(goal));
  const total = Math.max(0, Number(totalSavings || 0));

  const nearTermNeeds = activeGoals.reduce((sum, goal) => {
    const forecast = buildGoalForecast(goal);
    const daysRemaining = goal.deadline ? Number(new Date(`${goal.deadline}T00:00:00`) - new Date()) / (1000 * 60 * 60 * 24) : Infinity;
    return sum + (daysRemaining <= 180 ? forecast.remaining : 0);
  }, 0);

  const mediumTermNeeds = activeGoals.reduce((sum, goal) => {
    const forecast = buildGoalForecast(goal);
    const daysRemaining = goal.deadline ? Number(new Date(`${goal.deadline}T00:00:00`) - new Date()) / (1000 * 60 * 60 * 24) : Infinity;
    return sum + (daysRemaining > 180 && daysRemaining <= 730 ? forecast.remaining : 0);
  }, 0);

  const longTermPotential = activeGoals.reduce((sum, goal) => {
    const forecast = buildGoalForecast(goal);
    const daysRemaining = goal.deadline ? Number(new Date(`${goal.deadline}T00:00:00`) - new Date()) / (1000 * 60 * 60 * 24) : Infinity;
    return sum + (daysRemaining > 730 || !Number.isFinite(daysRemaining) ? forecast.remaining : 0);
  }, 0);

  const safety = Math.min(total, Math.max(0, nearTermNeeds * 1.1));
  const flexibility = Math.min(
    Math.max(0, total - safety),
    Math.max(0, mediumTermNeeds * 0.75)
  );
  const growth = Math.max(0, total - safety - flexibility);

  const buckets = {
    safety: Number(safety.toFixed(2)),
    flexibility: Number(flexibility.toFixed(2)),
    growth: Number(growth.toFixed(2))
  };

  const combined = buckets.safety + buckets.flexibility + buckets.growth;

  if (combined > 0 && combined !== total) {
    const difference = Number((total - combined).toFixed(2));
    buckets.growth = Number((buckets.growth + difference).toFixed(2));
  }

  return {
    total,
    goals: normalizedGoals,
    buckets,
    nearTermNeeds,
    mediumTermNeeds,
    longTermPotential,
    summary: {
      safetyShare: total > 0 ? buckets.safety / total : 0,
      flexibilityShare: total > 0 ? buckets.flexibility / total : 0,
      growthShare: total > 0 ? buckets.growth / total : 0
    }
  };
}

export function buildInvestmentGuidance(plan = { buckets: {} }) {
  const buckets = plan?.buckets || {};
  const safety = Number(buckets.safety || 0);
  const flexibility = Number(buckets.flexibility || 0);
  const growth = Number(buckets.growth || 0);
  const total = Number(plan.total || safety + flexibility + growth || 0);

  let primaryFocus = "balanced growth";
  let summary = "Your plan stays balanced while preserving a healthy long-term growth runway.";
  const actions = [];

  if (safety >= total * 0.5) {
    primaryFocus = "capital protection";
    summary = "Your plan is weighted toward protecting near-term commitments and maintaining liquidity.";
    actions.push("Keep the safety bucket in cash or short-duration money-market instruments.");
    actions.push("Only move surplus into flexible or growth buckets after your near-term goals are fully covered.");
  } else if (
    growth >= total * 0.3 &&
    safety >= total * 0.2 &&
    flexibility >= total * 0.15
  ) {
    primaryFocus = "balanced growth";
    summary = "Your plan is balanced and has room for measured growth without exposing too much capital to volatility.";
    actions.push("Keep the safety bucket protected while directing the growth bucket toward longer-term diversified investments.");
    actions.push("Use the flexibility bucket to keep medium-term options open without overcommitting to high-risk assets.");
  } else if (flexibility >= total * 0.35 && growth < total * 0.3) {
    primaryFocus = "flexibility first";
    summary = "Your plan is leaning toward flexibility, which gives you optionality without exposing too much capital to volatility.";
    actions.push("Use the flexibility bucket to cover upcoming milestones without overcommitting to long-term risk.");
    actions.push("Build up the growth bucket gradually as your medium-term goals become more secure.");
  } else {
    primaryFocus = "growth readiness";
    summary = "Your plan has enough room to pursue measurable long-term growth while keeping risk contained.";
    actions.push("Consider diversified long-term investments for the growth bucket only after the safety reserve is complete.");
    actions.push("Keep a portion of the flexibility bucket in lower-volatility options to reduce timing risk.");
  }

  if (flexibility > 0) {
    actions.push(`Reserve ${moneyAmount(flexibility)} for medium-term goals and short-to-medium horizon opportunities.`);
  }

  if (growth > 0) {
    actions.push(`Direct ${moneyAmount(growth)} toward long-term growth only after your safety and flexibility reserves are protected.`);
  }

  return {
    primaryFocus,
    summary,
    actions,
    buckets: {
      safety,
      flexibility,
      growth,
      total
    },
    total,
    emphasis: {
      safety,
      flexibility,
      growth
    }
  };
}

function moneyAmount(value) {
  return `₦${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Math.round(Number(value || 0)))}`;
}
