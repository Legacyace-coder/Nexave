const DAY = 1000 * 60 * 60 * 24;
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

/* =========================================================
   BASIC GOAL METRICS
========================================================= */

export function getTransactions(goal) {
  if (Array.isArray(goal.transactions)) {
    return goal.transactions;
  }

  return (goal.deposits || []).map(deposit => ({
    ...deposit,
    type: "deposit"
  }));
}

export function getDeposits(goal) {
  return getTransactions(goal).filter(
    transaction => transaction.type === "deposit"
  );
}

export function getWithdrawals(goal) {
  return getTransactions(goal).filter(
    transaction => transaction.type === "withdrawal"
  );
}

export function totalSaved(goal) {
  return getDeposits(goal).reduce(
    (sum, transaction) => sum + Number(transaction.amount || 0),
    0
  );
}

export function totalWithdrawn(goal) {
  return getWithdrawals(goal).reduce(
    (sum, transaction) => sum + Number(transaction.amount || 0),
    0
  );
}

export function totalBalance(goal) {
  return totalSaved(goal) - totalWithdrawn(goal);
}

export function isComplete(goal) {
  return totalSaved(goal) >= Number(goal.target || 0);
}

export function daysUntil(date) {
  if (!date) return Infinity;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const deadline = new Date(`${date}T00:00:00`);

  return Math.ceil((deadline - today) / DAY);
}

/* =========================================================
   DEPOSIT HISTORY
========================================================= */


/* =========================================================
   SAVING VELOCITY
========================================================= */

export function getWeeklyVelocity(goal) {
  const deposits = getDeposits(goal);

  if (!deposits.length) return 0;

  const firstDate =
    new Date(`${deposits[0].date}T00:00:00`);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const elapsedDays = Math.max(
    7,
    Math.ceil((today - firstDate) / DAY)
  );

  return totalSaved(goal) / (elapsedDays / 7);
}

export function getRecentWeeklyVelocity(
  goal,
  windowWeeks = 8
) {
  const deposits = getDeposits(goal);

  if (!deposits.length) return 0;

  const cutoff = new Date();

  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(
    cutoff.getDate() - windowWeeks * 7
  );

  const recent = deposits.filter(
    deposit =>
      new Date(`${deposit.date}T00:00:00`) >= cutoff
  );

  if (!recent.length) return 0;

  const amount = recent.reduce(
    (sum, deposit) =>
      sum + Number(deposit.amount || 0),
    0
  );

  return amount / windowWeeks;
}

/* =========================================================
   REQUIRED SAVING RATE
========================================================= */

export function getRequiredWeeklySavings(goal) {
  if (isComplete(goal)) return 0;

  if (!goal.deadline) return 0;

  const remaining = Math.max(
    0,
    Number(goal.target) - totalSaved(goal)
  );

  const days = daysUntil(goal.deadline);

  if (days <= 0) {
    return remaining;
  }

  return remaining / (days / 7);
}

/* =========================================================
   SHORTFALL
========================================================= */

export function getWeeklyShortfall(goal) {
  const required =
    getRequiredWeeklySavings(goal);

  const velocity =
    getWeeklyVelocity(goal);

  return Math.max(
    0,
    required - velocity
  );
}

/* =========================================================
   CONSISTENCY
========================================================= */

export function getConsistencyScore(goal) {
  const deposits = getDeposits(goal);

  if (deposits.length < 2) return null;

  const intervals = [];

  for (let i = 1; i < deposits.length; i++) {
    const previous =
      new Date(`${deposits[i - 1].date}T00:00:00`);

    const current =
      new Date(`${deposits[i].date}T00:00:00`);

    intervals.push(
      Math.max(
        1,
        Math.round((current - previous) / DAY)
      )
    );
  }

  const average =
    intervals.reduce((a, b) => a + b, 0) /
    intervals.length;

  const variance =
    intervals.reduce(
      (sum, value) =>
        sum + Math.pow(value - average, 2),
      0
    ) / intervals.length;

  const deviation = Math.sqrt(variance);

  /*
   * Lower variation = higher consistency.
   *
   * 0 deviation = 100
   * Large deviation = lower score.
   */
  const score =
    100 / (1 + deviation / 7);

  return Math.round(
    Math.max(0, Math.min(100, score))
  );
}

/* =========================================================
   PROJECTED COMPLETION
========================================================= */

export function getProjectedDate(goal) {
  if (isComplete(goal)) {
    const deposits = getDeposits(goal);

    return deposits.length
      ? deposits[deposits.length - 1].date
      : null;
  }

  const velocity =
    getWeeklyVelocity(goal);

  if (velocity <= 0) return null;

  const remaining = Math.max(
    0,
    Number(goal.target) - totalSaved(goal)
  );

  if (remaining <= 0) {
    return new Date()
      .toISOString()
      .slice(0, 10);
  }

  const weeksNeeded =
    remaining / velocity;

  const projected = new Date();

  projected.setDate(
    projected.getDate() +
      Math.ceil(weeksNeeded * 7)
  );

  return projected
    .toISOString()
    .slice(0, 10);
}

/* =========================================================
   DEADLINE PROBABILITY
========================================================= */

export function getDeadlineProbability(goal) {
  if (isComplete(goal)) return 100;

  if (!goal.deadline) return null;

  const days =
    daysUntil(goal.deadline);

  if (days <= 0) return 0;

  const required =
    getRequiredWeeklySavings(goal);

  if (required <= 0) return 100;

  const velocity =
    getWeeklyVelocity(goal);

  const recent =
    getRecentWeeklyVelocity(goal);

  if (velocity <= 0) return 1;

  const longTermRatio =
    velocity / required;

  const recentRatio =
    recent > 0
      ? recent / required
      : longTermRatio;

  /*
   * Give recent behavior slightly more weight.
   */
  const blendedRatio =
    longTermRatio * 0.45 +
    recentRatio * 0.55;

  const consistency =
    getConsistencyScore(goal);

  /*
   * Base probability is derived from pace.
   */
  let probability =
    Math.min(1, blendedRatio);

  /*
   * Consistency adjusts confidence,
   * rather than directly determining success.
   */
  if (consistency !== null) {
    const confidenceAdjustment =
      (consistency - 50) / 1000;

    probability += confidenceAdjustment;
  }

  return Math.round(
    Math.max(
      1,
      Math.min(
        99,
        probability * 100
      )
    )
  );
}

/* =========================================================
   RECOMMENDED WEEKLY SAVING
========================================================= */

export function getRecommendedWeeklySavings(goal) {
  if (isComplete(goal)) return 0;

  const required =
    getRequiredWeeklySavings(goal);

  if (required <= 0) return 0;

  /*
   * Add a modest safety buffer.
   *
   * This protects against:
   * - missed weeks
   * - irregular income
   * - small unexpected expenses
   *
   * We don't want the recommendation
   * to become unnecessarily aggressive.
   */
  const safetyBuffer = 1.08;

  const recommended =
    required * safetyBuffer;

  /*
   * Round upward to a practical amount.
   *
   * Example:
   * ₦26,312 → ₦27,500
   */
  const roundingUnit = 500;

  return (
    Math.ceil(
      recommended / roundingUnit
    ) * roundingUnit
  );
}

/* =========================================================
   RECOMMENDATION MESSAGE
========================================================= */

export function getSavingRecommendation(goal) {
  if (isComplete(goal)) {
    return {
      type: "completed",
      message:
        "You've already reached this goal."
    };
  }

  if (!goal.deadline) {
    return {
      type: "no-deadline",
      message:
        "Set a deadline to receive a precise saving recommendation."
    };
  }

  const required =
    getRequiredWeeklySavings(goal);

  const recommended =
    getRecommendedWeeklySavings(goal);

  const velocity =
    getWeeklyVelocity(goal);

  const shortfall =
    Math.max(
      0,
      recommended - velocity
    );

  if (velocity <= 0) {
    return {
      type: "start",
      recommended,
      shortfall,
      message:
        `Start saving around ₦${Math.round(recommended).toLocaleString("en-NG")} per week to stay on pace.`
    };
  }

  if (velocity >= recommended) {
    return {
      type: "on-track",
      recommended,
      shortfall: 0,
      message:
        "Your current saving pace is strong enough to meet the recommended target."
    };
  }

  return {
    type: "increase",
    recommended,
    shortfall,
    message:
      `You're ₦${Math.round(shortfall).toLocaleString("en-NG")} per week short of the recommended pace.`
  };
}

/* =========================================================
   GOAL HEALTH
========================================================= */

export function getGoalHealth(goal) {
  if (isComplete(goal)) {
    return {
      status: "completed",
      label: "Completed",
      icon: "✓"
    };
  }

  if (!goal.deadline) {
    return {
      status: "active",
      label: "No deadline",
      icon: "○"
    };
  }

  const days =
    daysUntil(goal.deadline);

  if (days <= 0) {
    return {
      status: "behind",
      label: "Deadline passed",
      icon: "!"
    };
  }

  const velocity =
    getWeeklyVelocity(goal);

  const required =
    getRequiredWeeklySavings(goal);

  if (!velocity || !required) {
    return {
      status: "behind",
      label: "No saving pace",
      icon: "!"
    };
  }

  const ratio =
    velocity / required;

  if (ratio >= 1) {
    return {
      status: "on-track",
      label: "On track",
      icon: "✓"
    };
  }

  if (ratio >= 0.75) {
    return {
      status: "at-risk",
      label: "Needs adjustment",
      icon: "!"
    };
  }

  return {
    status: "behind",
    label: "Behind",
    icon: "!"
  };
}

/* =========================================================
   MASTER INTELLIGENCE OBJECT
========================================================= */

export function getGoalIntelligence(goal) {
  const saved =
    totalSaved(goal);

  const target =
    Number(goal.target || 0);

  const remaining =
    Math.max(
      0,
      target - saved
    );

  const velocity =
    getWeeklyVelocity(goal);

  const recentVelocity =
    getRecentWeeklyVelocity(goal);

  const required =
    getRequiredWeeklySavings(goal);

  const shortfall =
    getWeeklyShortfall(goal);

  const consistency =
    getConsistencyScore(goal);

  const probability =
    getDeadlineProbability(goal);

  const projectedDate =
    getProjectedDate(goal);

  const recommended =
    getRecommendedWeeklySavings(goal);

  const recommendation =
    getSavingRecommendation(goal);

  const health =
    getGoalHealth(goal);

  const minimumDeadlinePace =
  getMinimumDeadlinePace(goal);

  return {
    saved,
    target,
    remaining,

    velocity,
    recentVelocity,

    required,
    shortfall,

    recommended,

    consistency,
    probability,

    projectedDate,

    daysRemaining:
      daysUntil(goal.deadline),

    minimumDeadlinePace,

    recommendation,

    health
  };
}

export function simulateGoal(goal, weeklySaving) {
  const target = Number(goal.target);
  const saved = totalSaved(goal);
  const remaining = Math.max(0, target - saved);
  const weekly = Math.max(0, Number(weeklySaving) || 0);

  if (remaining <= 0) {
    return {
      weeklySaving: weekly,
      weeksNeeded: 0,
      projectedDate: todayISO(),
      reachesDeadline: true,
      daysFromDeadline: 0
    };
  }

  if (weekly <= 0) {
    return {
      weeklySaving: 0,
      weeksNeeded: Infinity,
      projectedDate: null,
      reachesDeadline: false,
      daysFromDeadline: null
    };
  }

  const weeksNeeded = remaining / weekly;

  const projected = new Date();
  projected.setDate(
    projected.getDate() + Math.ceil(weeksNeeded * 7)
  );

  const projectedDate = projected.toISOString().slice(0, 10);

  let reachesDeadline = true;
  let daysFromDeadline = null;

  if (goal.deadline) {
    const deadline = new Date(`${goal.deadline}T00:00:00`);

    daysFromDeadline = Math.ceil(
      (deadline - projected) / DAY
    );

    reachesDeadline = projected <= deadline;
  }

  return {
    weeklySaving: weekly,
    weeksNeeded: Math.ceil(weeksNeeded),
    weeksNeededExact: weeksNeeded,
    projectedDate,
    reachesDeadline,
    daysFromDeadline
  };
}

export function getGoalScenarios(goal) {
  const intelligence = getGoalIntelligence(goal);

  const current = Math.round(intelligence.velocity);
  const required = Math.round(intelligence.required);
  const recommended = Math.round(
    intelligence.recommended || required
  );

  const candidates = [
    current,
    current + 5000,
    current + 10000,
    required,
    recommended,
    recommended + 5000,
    recommended + 10000
  ];

  const unique = [...new Set(candidates)]
    .filter(amount => amount > 0)
    .sort((a, b) => a - b);

  return unique.map(weekly => ({
    weekly,
    simulation: simulateGoal(goal, weekly)
  }));
}

export function getMinimumDeadlinePace(goal) {
  if (isComplete(goal)) return 0;
  if (!goal.deadline) return null;

  const remaining = Math.max(
    0,
    Number(goal.target) - totalSaved(goal)
  );

  const days = daysUntil(goal.deadline);

  if (remaining <= 0) return 0;
  if (days <= 0) return remaining;

  return Math.ceil(
    remaining / (days / 7)
  );
}
