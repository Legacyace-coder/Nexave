const MONTHS_PER_YEAR = 12;

const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

export function projectInvestment({
  initialAmount = 0,
  monthlyContribution = 0,
  annualReturn = 0,
  years = 1,
  inflationRate = 0,
}) {
  const initial = Math.max(0, Number(initialAmount || 0));
  const contribution = Math.max(
    0,
    Number(monthlyContribution || 0)
  );

  const nominalRate = Number(annualReturn || 0) / 100;
  const inflation = Number(inflationRate || 0) / 100;

  const durationYears = clamp(
    Number(years || 1),
    1,
    50
  );

  const months = Math.round(
    durationYears * MONTHS_PER_YEAR
  );

  const monthlyRate =
    Math.pow(
      1 + nominalRate,
      1 / MONTHS_PER_YEAR
    ) - 1;

  let balance = initial;

  for (let month = 0; month < months; month += 1) {
    balance =
      balance * (1 + monthlyRate) +
      contribution;
  }

  const totalContributions =
    initial + contribution * months;

  const estimatedGrowth =
    Math.max(
      0,
      balance - totalContributions
    );

  const inflationAdjustedValue =
    balance /
    Math.pow(
      1 + inflation,
      durationYears
    );

  return {
    initialAmount: initial,
    monthlyContribution: contribution,

    annualReturn: Number(annualReturn || 0),
    inflationRate: Number(inflationRate || 0),

    years: durationYears,
    months,

    projectedValue: balance,
    totalContributions,
    estimatedGrowth,

    inflationAdjustedValue,
  };
}
