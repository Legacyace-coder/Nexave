const RISK_LEVEL = {
  "very-conservative": 1,
  conservative: 2,
  moderate: 3,
  growth: 4,
};

const CATEGORY_RISK = {
  "Money-market funds": 1,
  "Treasury bills": 1,
  "Bond / fixed-income funds": 2,
  "Diversified equity funds": 4,
  REITs: 3,
};

export function getInvestmentRecommendations(profile) {
  if (!profile) {
    return {
      status: "assessment-required",
      title: "Complete your investor assessment first.",
      message:
        "Nexave needs your financial situation, investment experience, time horizon and risk profile before it can assess investment categories.",
      recommendations: [],
      explore: [],
      blockers: [],
    };
  }

  const riskProfile =
    profile.risk_profile ||
    profile.riskProfile ||
    "moderate";

  const status =
    profile.status || "review";

  const capacity = Number(
    profile.risk_capacity ??
    profile.riskCapacity ??
    0
  );

  const tolerance = Number(
    profile.risk_tolerance ??
    profile.riskTolerance ??
    0
  );

  const horizonScore = Number(
    profile.horizon_score ??
    profile.horizonScore ??
    0
  );

  const knowledge = Number(
    profile.knowledge_score ??
    profile.knowledgeScore ??
    0
  );

  const blockers = Array.isArray(profile.blockers)
    ? profile.blockers
    : [];

  if (
    status === "not-ready" ||
    capacity < 40 ||
    blockers.length >= 3
  ) {
    return {
      status: "not-ready",
      title: "Focus on financial foundations first.",
      message:
        "Your current assessment does not support taking significant investment risk yet. Nexave will prioritise liquidity, emergency savings and financial stability.",
      recommendations: [
        {
          name: "Money-market funds",
          risk: "Lower volatility",
          decision: "suitable-to-explore",
          reason:
            "May be more appropriate when preserving access to money is important.",
        },
        {
          name: "Treasury bills",
          risk: "Lower volatility",
          decision: "suitable-to-explore",
          reason:
            "Shorter-duration government securities may better fit a defensive approach.",
        },
      ],
      explore: [],
      blockers,
    };
  }

  const profileRisk = RISK_LEVEL[riskProfile] || 3;

  const categories = Object.entries(CATEGORY_RISK);

  const recommendations = [];
  const explore = [];

  for (const [name, categoryRisk] of categories) {
    const riskGap = categoryRisk - profileRisk;

    let decision = "not-recommended";
    let reason = "";

    if (categoryRisk <= 2) {
      decision = "recommended";

      reason =
        "The category is relatively defensive and fits a lower-volatility component of a diversified plan.";
    } else if (
      categoryRisk === 3 &&
      horizonScore >= 55 &&
      capacity >= 50
    ) {
      decision = "recommended";

      reason =
        "Your financial capacity and investment horizon provide some support for moderate investment risk.";
    } else if (
      categoryRisk === 4 &&
      horizonScore >= 75 &&
      capacity >= 65 &&
      tolerance >= 65 &&
      knowledge >= 35
    ) {
      decision = "recommended";

      reason =
        "Your longer horizon, ability to absorb losses and tolerance for volatility support considering higher-growth exposure.";
    } else if (
      riskGap <= 1 &&
      horizonScore >= 45
    ) {
      decision = "suitable-to-explore";

      reason =
        "This category may fit your profile, but your current assessment does not provide enough evidence to treat it as a stronger recommendation.";
    }

    if (decision === "recommended") {
      recommendations.push({
        name,
        risk:
          categoryRisk === 1
            ? "Lower volatility"
            : categoryRisk === 2
              ? "Moderate"
              : categoryRisk === 3
                ? "Moderate–high"
                : "Higher volatility",
        decision,
        reason,
      });
    } else if (decision === "suitable-to-explore") {
      explore.push({
        name,
        risk:
          categoryRisk === 1
            ? "Lower volatility"
            : categoryRisk === 2
              ? "Moderate"
              : categoryRisk === 3
                ? "Moderate–high"
                : "Higher volatility",
        decision,
        reason,
      });
    }
  }

  return {
    status:
      recommendations.length > 0
        ? "recommendations-available"
        : "explore-only",

    title:
      recommendations.length > 0
        ? "Investment categories that fit your assessed profile."
        : "Your profile supports exploration, not strong recommendations yet.",

    message:
      "Nexave compares investment risk with your assessed capacity, tolerance, knowledge and time horizon. It does not guarantee returns or remove investment risk.",

    recommendations,
    explore,

    blockers,
  };
}
