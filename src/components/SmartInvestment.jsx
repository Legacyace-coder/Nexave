import React, { useEffect, useMemo, useState } from "react";
import { getFinancialSuitability } from "../utils/suitability";
import { projectInvestment } from "../utils/investmentProjection";
import InvestmentSuitability from "./InvestmentSuitability";
import InvestmentRecommendations from "./InvestmentRecommendations";
import { getInvestmentSuitability, saveInvestmentSuitability } from "../api/investmentSuitability";
import { Modal } from "./Modal";
import { buildInvestmentGuidance, buildPersonalPlan } from "../utils/financialIntelligence.js";
import { isSupabaseConfigured } from "../lib/supabase";

const money = value =>
  `₦${new Intl.NumberFormat("en-NG", {
    maximumFractionDigits: 0,
  }).format(Math.round(value || 0))}`;

const PROFILES = {
  conservative: {
    reserve: 0.85,
    growth: 0.10,
    flexible: 0.05,
    label: "Conservative",
  },
  balanced: {
    reserve: 0.65,
    growth: 0.25,
    flexible: 0.10,
    label: "Balanced",
  },
  growth: {
    reserve: 0.45,
    growth: 0.45,
    flexible: 0.10,
    label: "Growth",
  },
};

function daysUntil(date) {
  if (!date) return Infinity;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const deadline = new Date(`${date}T00:00:00`);

  return Math.ceil(
    (deadline - today) / (1000 * 60 * 60 * 24)
  );
}

function getInvestmentReason(option, suitability) {
  const risk = suitability?.risk || "balanced";
  const horizon = suitability?.horizons || {};
  const surplus = Number(suitability?.investableSurplus || 0);
  const commitmentRatio = Number(
    suitability?.commitmentRatio || 0
  );

  if (option.name === "Treasury bills") {
    if (horizon.shortTerm > 0) {
      return "Nexave detected near-term goal commitments, so preserving access to money and limiting exposure to market swings is currently important.";
    }

    return "Your current profile places greater emphasis on capital stability, making short-duration government securities an educational category worth considering for defensive money.";
  }

  if (option.name === "Money-market funds") {
    if (commitmentRatio >= 0.6) {
      return "A large portion of your savings is committed to goals, so liquidity and relative stability are important considerations for any surplus you choose to keep accessible.";
    }

    return "Your available surplus and liquidity needs make a relatively defensive cash-management category worth considering alongside longer-term investments.";
  }

  if (option.name === "Bond / fixed-income funds") {
    if (horizon.mediumTerm > 0) {
      return "You have medium-term commitments, so a more defensive allocation may provide a useful middle ground between liquidity and longer-term growth exposure.";
    }

    return "Your profile suggests a moderate approach, making fixed-income exposure an educational option for adding stability alongside growth assets.";
  }

  if (option.name === "Diversified equity funds") {
    if (horizon.longTerm > 0 && risk === "growth") {
      return "You have longer-horizon goals and a higher tolerance for volatility. That combination can make diversified equity exposure more relevant for money you can leave invested through market downturns.";
    }

    if (horizon.longTerm > 0) {
      return "You have some longer-horizon capacity, but Nexave would treat equity exposure as a longer-term category because values can fall significantly in the short term.";
    }

    return "Nexave would treat this as a higher-volatility category and would not prioritise it for money tied to near-term commitments.";
  }

  if (option.name === "REITs") {
    if (horizon.longTerm > 0) {
      return "Your longer-term horizon gives you more room to consider diversified property exposure, while recognising that REIT prices and income can fluctuate.";
    }

    return "Because your current commitments require more liquidity, Nexave would treat property exposure as secondary rather than a priority.";
  }

  return `This category is being considered against your ${risk} profile and approximately ${money(surplus)} of potentially investable surplus.`;
}

function InvestmentMatch({ investable, risk, goals, suitability }) {
  const matches = useMemo(() => {
    const activeGoals = goals.filter(goal => {
      const saved = Number(goal.saved || 0);
      const target = Number(goal.target || 0);
      return saved < target;
    });

    const goalsWithHorizon = activeGoals
      .map(goal => ({
        ...goal,
        daysRemaining: daysUntil(goal.deadline),
        remaining:
          Math.max(
            0,
            Number(goal.target || 0) -
              (
                Number(goal.saved) ||
                (goal.deposits || []).reduce(
                  (sum, deposit) =>
                    sum + Number(deposit.amount || 0),
                  0
                )
              )
          )
      }));

    const immediateGoals =
      goalsWithHorizon.filter(
        goal =>
          goal.daysRemaining <= 180
      );

    const mediumTermGoals =
      goalsWithHorizon.filter(
        goal =>
          goal.daysRemaining > 180 &&
          goal.daysRemaining <= 730
      );

    const longTermGoals =
      goalsWithHorizon.filter(
        goal =>
          goal.daysRemaining > 730 ||
          !Number.isFinite(goal.daysRemaining)
      );

    const immediateCommitment =
      immediateGoals.reduce(
        (sum, goal) =>
          sum + goal.remaining,
        0
      );

    const mediumTermCommitment =
      mediumTermGoals.reduce(
        (sum, goal) =>
          sum + goal.remaining,
        0
      );

    const nearestDeadline =
      goalsWithHorizon
        .filter(goal =>
          Number.isFinite(goal.daysRemaining)
        )
        .sort(
          (a, b) =>
            a.daysRemaining -
            b.daysRemaining
        )[0];

    const daysToDeadline =
      nearestDeadline
        ? nearestDeadline.daysRemaining
        : Infinity;

    if (investable <= 0) {
      return {
        status: "protected",
        title: "Keep your savings protected for now.",
        message:
          "Your current savings are still strongly committed to your goals. Build more surplus before investing.",
        options: [],
      };
    }

    if (daysToDeadline <= 180) {
      return {
        status: "short-term",
        immediateCommitment,
        mediumTermCommitment,
        longTermGoalCount: longTermGoals.length,
        title: "Protect money needed soon.",
        message:
          `${immediateGoals.length} goal${immediateGoals.length === 1 ? "" : "s"} ${
            immediateGoals.length === 1 ? "is" : "are"
          } within six months. Keep roughly ${money(immediateCommitment)} earmarked for those commitments accessible rather than exposing it to significant market swings.`,
        options: [
          {
            icon: "🏦",
            name: "Money-market funds",
            risk: "Lower volatility",
            fit: "Strong fit",
            description:
              "Can suit short-term money where liquidity and relative stability matter.",
          },
          {
            icon: "🧾",
            name: "Treasury bills",
            risk: "Lower volatility",
            fit: "Strong fit",
            description:
              "Short-duration government securities that can suit money with a defined near-term horizon.",
          },
        ],
      };
    }

    if (
      mediumTermCommitment > 0 &&
      risk === "growth"
    ) {
      return {
        status: "medium-term",
        immediateCommitment,
        mediumTermCommitment,
        longTermGoalCount: longTermGoals.length,
        title: "Separate medium-term goals from true long-term money.",
        message:
          `You have about ${money(mediumTermCommitment)} committed to goals in the next two years. Keep that portion more defensive and reserve higher-volatility investments for money beyond those commitments.`,
        options: [
          {
            icon: "📜",
            name: "Bond / fixed-income funds",
            risk: "Moderate",
            fit: "Strong fit",
            description:
              "Can provide a more defensive middle ground for medium-term money.",
          },
          {
            icon: "🏦",
            name: "Money-market funds",
            risk: "Lower volatility",
            fit: "Strong fit",
            description:
              "Useful where accessibility remains an important consideration.",
          },
          {
            icon: "📈",
            name: "Diversified equity funds",
            risk: "Higher volatility",
            fit: "Long-term only",
            description:
              "Better reserved for money that can remain invested through market downturns.",
          },
        ],
      };
    }

    if (risk === "conservative") {
      return {
        status: "conservative",
        immediateCommitment,
        mediumTermCommitment,
        longTermGoalCount: longTermGoals.length,
        title: "Focus on capital stability.",
        message:
          "Your selected profile favours lower volatility. Consider investments where protecting capital and maintaining access to your money matter more than maximising growth.",
        options: [
          {
            icon: "🧾",
            name: "Treasury bills",
            risk: "Lower volatility",
            fit: "Strong fit",
            description:
              "Useful for shorter and medium-term money where capital stability is important.",
          },
          {
            icon: "🏦",
            name: "Money-market funds",
            risk: "Lower volatility",
            fit: "Strong fit",
            description:
              "Can provide a liquid home for money that should remain relatively stable.",
          },
          {
            icon: "📜",
            name: "Bond / fixed-income funds",
            risk: "Moderate",
            fit: "Possible fit",
            description:
              "May provide more income potential while introducing additional interest-rate and market risk.",
          },
        ],
      };
    }

    if (risk === "growth") {
      return {
        status: "growth",
        immediateCommitment,
        mediumTermCommitment,
        longTermGoalCount: longTermGoals.length,
        title: "You have room for long-term growth.",
        message:
          "With a higher tolerance for volatility, money that you genuinely won't need for several years can potentially be diversified into growth-oriented assets.",
        options: [
          {
            icon: "📈",
            name: "Diversified equity funds",
            risk: "Higher volatility",
            fit: "Strong fit",
            description:
              "Broad market exposure can provide long-term growth potential while spreading company-specific risk.",
          },
          {
            icon: "🏢",
            name: "REITs",
            risk: "Moderate–high",
            fit: "Possible fit",
            description:
              "Can add property exposure and diversification, but values and income can fluctuate.",
          },
          {
            icon: "📜",
            name: "Bond / fixed-income funds",
            risk: "Moderate",
            fit: "Possible fit",
            description:
              "Can provide a stabilising component alongside growth-oriented investments.",
          },
        ],
      };
    }

    return {
      status: "balanced",
      immediateCommitment,
      mediumTermCommitment,
      longTermGoalCount: longTermGoals.length,
      title: "A diversified approach may fit.",
      message:
        "Your balanced profile allows some growth exposure while keeping part of the investable surplus in lower-volatility assets.",
      options: [
        {
          icon: "📜",
          name: "Bond / fixed-income funds",
          risk: "Moderate",
          fit: "Strong fit",
          description:
            "Can provide income and stability alongside growth-oriented holdings.",
        },
        {
          icon: "📈",
          name: "Diversified equity funds",
          risk: "Higher volatility",
          fit: "Good fit",
          description:
            "Suitable for money with a longer horizon and tolerance for temporary losses.",
        },
        {
          icon: "🏦",
          name: "Money-market funds",
          risk: "Lower volatility",
          fit: "Good fit",
          description:
            "Keeps part of the allocation relatively liquid and defensive.",
        },
      ],
    };
  }, [goals, investable, risk]);

  return (
    <div className="investment-match">
      <div className="smart-investment-section-heading">
        <div>
          <p className="kicker">INVESTMENT MATCH</p>
          <h3>Where could your surplus fit?</h3>
        </div>
        <strong>{money(investable)} potentially investable</strong>
      </div>

      <div className={`investment-match-message ${matches.status}`}>
        <span className="investment-match-icon">
          {matches.status === "protected" ? "🛡" : "✦"}
        </span>

        <div>
          <strong>{matches.title}</strong>
          <p>{matches.message}</p>
        </div>
      </div>

      {matches.options.length > 0 && (
        <div className="investment-horizon-summary">
          <div>
            <small>NEAR-TERM</small>
            <strong>{money(matches.immediateCommitment)}</strong>
            <span>≤ 6 months</span>
          </div>

          <div>
            <small>MEDIUM-TERM</small>
            <strong>{money(matches.mediumTermCommitment)}</strong>
            <span>6–24 months</span>
          </div>

          <div>
            <small>LONG-TERM</small>
            <strong>{matches.longTermGoalCount}</strong>
            <span>long-horizon goals</span>
          </div>
        </div>
      )}

      {matches.options.length > 0 && (
        <div className="investment-match-grid">
          {matches.options.map(option => (
            <article
              className="investment-match-option"
              key={option.name}
            >
              <div className="investment-match-option-top">
                <span>{option.icon}</span>
                <small>{option.fit}</small>
              </div>

              <h4>{option.name}</h4>

              <span className="investment-match-risk">
                {option.risk}
              </span>

              <p>{option.description}</p>

              <div className="investment-match-why">
                <strong>Why it may fit</strong>
                <p>
                  {getInvestmentReason(
                    option,
                    suitability
                  )}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="smart-investment-note">
        <span>⚠</span>
        <p>
          These are educational investment categories, not personalised
          instructions to buy a specific security. Returns are not guaranteed,
          and investments can lose value. Always review fees, liquidity,
          regulation, and your own circumstances before investing.
        </p>
      </div>
    </div>
  );
}


function InvestmentProjection({ investable = 0 }) {
  const [amount, setAmount] = useState(
    Math.max(10000, Math.round(Number(investable || 0) * 0.25))
  );

  const [years, setYears] = useState(5);
  const [scenario, setScenario] = useState("balanced");

  const scenarios = {
    conservative: {
      label: "Conservative",
      rate: 0.06,
      description: "Lower assumed growth with a stronger focus on stability.",
    },
    balanced: {
      label: "Balanced",
      rate: 0.10,
      description: "A middle-ground illustration between stability and growth.",
    },
    growth: {
      label: "Growth",
      rate: 0.14,
      description: "Higher assumed growth with substantially more volatility.",
    },
  };

  const selected = scenarios[scenario];

  const projection = useMemo(() => {
    const principal = Math.max(0, Number(amount) || 0);
    const horizon = Math.max(1, Number(years) || 1);

    const projected =
      principal * Math.pow(1 + selected.rate, horizon);

    return {
      principal,
      projected,
      gain: Math.max(0, projected - principal),
    };
  }, [amount, years, selected]);

  return (
    <section
      className="investment-projection"
      aria-labelledby="investment-projection-title"
    >
      <div className="smart-investment-section-heading">
        <div>
          <p className="kicker">GROWTH PROJECTION</p>

          <h3 id="investment-projection-title">
            What could your money become?
          </h3>

          <p className="muted">
            Explore an illustrative compounding scenario for money you may
            choose to invest long term.
          </p>
        </div>
      </div>

      <div className="investment-projection-controls">
        <label>
          <span>Starting amount</span>

          <input
            type="number"
            min="0"
            step="5000"
            value={amount}
            onChange={event => setAmount(event.target.value)}
          />
        </label>

        <label>
          <span>Time horizon</span>

          <select
            value={years}
            onChange={event => setYears(Number(event.target.value))}
          >
            <option value={1}>1 year</option>
            <option value={3}>3 years</option>
            <option value={5}>5 years</option>
            <option value={10}>10 years</option>
            <option value={15}>15 years</option>
            <option value={20}>20 years</option>
          </select>
        </label>

        <label>
          <span>Scenario</span>

          <select
            value={scenario}
            onChange={event => setScenario(event.target.value)}
          >
            <option value="conservative">Conservative · 6%</option>
            <option value="balanced">Balanced · 10%</option>
            <option value="growth">Growth · 14%</option>
          </select>
        </label>
      </div>

      <div className="investment-projection-results">
        <div className="investment-projection-result">
          <small>STARTING AMOUNT</small>
          <strong>{money(projection.principal)}</strong>
        </div>

        <div className="investment-projection-result featured">
          <small>ILLUSTRATIVE VALUE</small>
          <strong>{money(projection.projected)}</strong>
        </div>

        <div className="investment-projection-result">
          <small>ILLUSTRATIVE GROWTH</small>
          <strong>{money(projection.gain)}</strong>
        </div>
      </div>

      <div className="investment-projection-summary">
        <span>
          {selected.label} scenario · {Math.round(selected.rate * 100)}%
          assumed annual growth
        </span>

        <p>{selected.description}</p>
      </div>

      <div className="investment-projection-note">
        <span>⚠</span>

        <p>
          This is a mathematical illustration, not a prediction or guaranteed
          return. Actual investments can lose value, and real returns vary
          over time.
        </p>
      </div>
    </section>
  );
}


function getScenarioAssessment(selectedRisk, assessment) {
  if (!assessment) {
    return {
      type: "assessment-required",
      title: "Complete your suitability assessment first.",
      message:
        "This simulator can show allocation changes, but Nexave cannot compare the scenario with your assessed risk capacity until your investor profile is available.",
    };
  }

  const profile =
    assessment.risk_profile ||
    assessment.riskProfile ||
    "moderate";

  const order = {
    "very-conservative": 1,
    conservative: 2,
    moderate: 3,
    balanced: 3,
    growth: 4,
  };

  const selected = order[selectedRisk] || 3;
  const assessed = order[profile] || 3;

  if (selected > assessed) {
    return {
      type: "exceeds",
      title: "This scenario exceeds your assessed risk range.",
      message:
        `Your assessment currently indicates ${profile} risk positioning, while this simulator is set to ${selectedRisk}. Higher-volatility exposure should be treated as an exploration scenario rather than a recommendation.`,
    };
  }

  if (selected === assessed) {
    return {
      type: "aligned",
      title: "This scenario is broadly aligned with your assessment.",
      message:
        `The ${selectedRisk} scenario is consistent with your current assessed risk positioning. Your actual goals, liquidity needs and investment horizon still matter.`,
    };
  }

  return {
    type: "defensive",
    title: "This scenario is more defensive than your assessment.",
    message:
      `The ${selectedRisk} scenario takes less risk than your current ${profile} assessment. It may reduce growth potential while increasing the emphasis on stability.`,
  };
}

export default function SmartInvestment({
  goals = [],
  totalSavings = 0,
  activeGoals = 0,
}) {
  const [risk, setRisk] = useState("balanced");
  const [showSuitability, setShowSuitability] = useState(false);
  const [suitabilityAssessment, setSuitabilityAssessment] = useState(null);
  const [suitabilityLoading, setSuitabilityLoading] = useState(true);
  const [suitabilitySaving, setSuitabilitySaving] = useState(false);
  const [suitabilityError, setSuitabilityError] = useState("");

  useEffect(() => {
    let mounted = true;

    async function loadSuitability() {
      if (!isSupabaseConfigured) {
        if (mounted) {
          setSuitabilityLoading(false);
        }

        return;
      }

      try {
        setSuitabilityLoading(true);
        setSuitabilityError("");

        const result = await getInvestmentSuitability();

        if (mounted) {
          setSuitabilityAssessment(result.profile || null);
        }
      } catch (error) {
        console.error("Load investment suitability:", error);

        if (mounted) {
          setSuitabilityError(
            error.message || "Unable to load your investment profile."
          );
        }
      } finally {
        if (mounted) {
          setSuitabilityLoading(false);
        }
      }
    }

    loadSuitability();

    return () => {
      mounted = false;
    };
  }, []);
  const [showRecommendationReasoning, setShowRecommendationReasoning] =
    useState(false);

  const [showInvestmentPlan, setShowInvestmentPlan] =
    useState(false);

  const [investmentPlanner, setInvestmentPlanner] = useState({
    initial: 0,
    monthly: 0,
    horizon: 24,
  });

  const profile = PROFILES[risk];

  const suitability = useMemo(
    () => getFinancialSuitability(goals, totalSavings),
    [goals, totalSavings]
  );

  const personalPlan = useMemo(
    () => buildPersonalPlan(goals, totalSavings),
    [goals, totalSavings]
  );

  const investmentGuidance = useMemo(
    () => buildInvestmentGuidance(personalPlan),
    [personalPlan]
  );

  const goalCommitted = useMemo(() => {
    return goals.reduce((sum, goal) => {
      const target = Number(goal.target || 0);
      const saved =
        Number(goal.saved) ||
        (goal.deposits || []).reduce(
          (depositSum, deposit) =>
            depositSum + Number(deposit.amount || 0),
          0
        );

      return sum + Math.max(0, target - saved);
    }, 0);
  }, [goals]);

  const emergencyReserve = useMemo(() => {
    const active = goals.filter(
      goal => goal.name?.toLowerCase().includes("emergency")
    );

    return active.reduce((sum, goal) => {
      const target = Number(goal.target || 0);
      const saved =
        Number(goal.saved) ||
        (goal.deposits || []).reduce(
          (depositSum, deposit) =>
            depositSum + Number(deposit.amount || 0),
          0
        );

      return sum + Math.max(0, target - saved);
    }, 0);
  }, [goals]);

  const protectedAmount = Math.min(
    Number(totalSavings || 0),
    Math.max(goalCommitted, emergencyReserve)
  );

  const investable = Math.max(
    0,
    Number(totalSavings || 0) - protectedAmount
  );

  const suitabilityRisk =
    suitabilityAssessment?.risk_profile ||
    suitabilityAssessment?.riskProfile ||
    null;

  const savedSuitabilityRisk =
    suitabilityAssessment?.riskProfile ||
    suitabilityAssessment?.risk_profile ||
    "moderate";

  const suitabilityRiskRank = {
    "very-conservative": 1,
    conservative: 2,
    moderate: 3,
    balanced: 3,
    growth: 4,
  };

  const selectedRiskRank =
    suitabilityRiskRank[risk] || 3;

  const assessedRiskRank =
    suitabilityRisk
      ? suitabilityRiskRank[suitabilityRisk] || 3
      : null;

  const scenarioExceedsSuitability =
    assessedRiskRank !== null &&
    selectedRiskRank > assessedRiskRank;

  const allocation = useMemo(() => {
    /*
     * Goal-aware allocation:
     * money needed soon stays defensive.
     * Longer-horizon surplus gets more room for growth.
     */
    const activeGoals = goals
      .map(goal => {
        const target = Number(goal.target || 0);

        const saved =
          Number(goal.saved) ||
          (goal.deposits || []).reduce(
            (sum, deposit) =>
              sum + Number(deposit.amount || 0),
            0
          );

        return {
          ...goal,
          remaining: Math.max(0, target - saved),
          daysRemaining: daysUntil(goal.deadline),
        };
      })
      .filter(goal => goal.remaining > 0);

    const nearTerm = activeGoals.reduce(
      (sum, goal) =>
        goal.daysRemaining <= 180
          ? sum + goal.remaining
          : sum,
      0
    );

    const mediumTerm = activeGoals.reduce(
      (sum, goal) =>
        goal.daysRemaining > 180 &&
        goal.daysRemaining <= 730
          ? sum + goal.remaining
          : sum,
      0
    );

    const longTermGoals = activeGoals.reduce(
      (sum, goal) =>
        goal.daysRemaining > 730 ||
        !Number.isFinite(goal.daysRemaining)
          ? sum + goal.remaining
          : sum,
      0
    );

    /*
     * Reserve enough to cover near-term commitments.
     * Never allocate more than the actual investable surplus.
     */
    const nearTermReserve = Math.min(
      investable,
      nearTerm
    );

    const remainingAfterNearTerm =
      Math.max(
        0,
        investable - nearTermReserve
      );

    /*
     * Medium-term money remains more defensive.
     * Growth exposure is primarily reserved for genuine
     * long-term surplus.
     */
    const mediumTermReserve = Math.min(
      remainingAfterNearTerm,
      mediumTerm * 0.65
    );

    const growthCapacity =
      Math.max(
        0,
        remainingAfterNearTerm -
          mediumTermReserve
      );

    const requestedGrowthAllocation =
      growthCapacity *
      profile.growth;

    /*
     * Suitability guardrail:
     * A higher-risk scenario can still be explored, but Nexave
     * does not silently present the excess growth allocation as
     * suitable when it exceeds the user's assessed risk range.
     */
    const maximumGuardedGrowth =
      growthCapacity * 0.25;

    const growthAllocation =
      scenarioExceedsSuitability
        ? Math.min(
            requestedGrowthAllocation,
            maximumGuardedGrowth
          )
        : requestedGrowthAllocation;

    const growthReduction =
      Math.max(
        0,
        requestedGrowthAllocation -
          growthAllocation
      );

    const reserveAllocation =
      nearTermReserve +
      mediumTermReserve +
      growthCapacity * profile.reserve +
      growthReduction;

    const flexibleAllocation =
      Math.max(
        0,
        growthCapacity -
          growthAllocation -
          (
            growthCapacity * profile.reserve
          ) -
          growthReduction
      );

    return {
      reserve: reserveAllocation,
      growth: growthAllocation,
      flexible: flexibleAllocation,

      nearTerm,
      mediumTerm,
      longTerm: longTermGoals,
    };
  }, [
    goals,
    investable,
    profile,
    scenarioExceedsSuitability,
  ]);

  const investmentReadiness = useMemo(() => {
    const activeGoals = goals
      .map(goal => {
        const target = Number(goal.target || 0);

        const saved =
          Number(goal.saved) ||
          (goal.deposits || []).reduce(
            (sum, deposit) =>
              sum + Number(deposit.amount || 0),
            0
          );

        const remaining = Math.max(0, target - saved);

        return {
          ...goal,
          remaining,
          daysRemaining: daysUntil(goal.deadline),
        };
      })
      .filter(goal => goal.remaining > 0);

    const nearTermCommitment = activeGoals.reduce(
      (sum, goal) =>
        goal.daysRemaining <= 180
          ? sum + goal.remaining
          : sum,
      0
    );

    const mediumTermCommitment = activeGoals.reduce(
      (sum, goal) =>
        goal.daysRemaining > 180 &&
        goal.daysRemaining <= 730
          ? sum + goal.remaining
          : sum,
      0
    );

    const emergencyGap = emergencyReserve;

    let score = 100;
    const reasons = [];
    const blockers = [];

    if (emergencyGap > 0) {
      score -= 30;
      blockers.push(
        `${money(emergencyGap)} is still needed for your emergency goal.`
      );
    } else {
      reasons.push(
        "Your emergency goal does not currently show an outstanding gap."
      );
    }

    if (nearTermCommitment > 0) {
      score -= 30;
      blockers.push(
        `${money(nearTermCommitment)} is committed to goals due within six months.`
      );
    } else {
      reasons.push(
        "There are no major goal commitments due within six months."
      );
    }

    if (mediumTermCommitment > 0) {
      score -= 15;
      reasons.push(
        `${money(mediumTermCommitment)} is committed to goals within the next two years.`
      );
    }

    if (investable > 0) {
      reasons.push(
        `${money(investable)} remains after the current goal commitments considered by Nexave.`
      );
    } else {
      score -= 25;
      blockers.push(
        "Nexave currently sees little or no genuine surplus available for investment."
      );
    }

    if (risk === "growth" && nearTermCommitment > 0) {
      score -= 10;
      blockers.push(
        "A higher-volatility profile does not align well with money needed soon."
      );
    }

    score = Math.max(0, Math.min(100, score));

    let status = "ready";
    let title = "You may have room to explore investing.";

    if (score < 40) {
      status = "protect";
      title = "Protect your savings before investing.";
    } else if (score < 70) {
      status = "caution";
      title = "Proceed cautiously with investments.";
    }

    return {
      score,
      status,
      title,
      confidence: Math.min(
        95,
        60 +
          (activeGoals.length > 0 ? 15 : 0) +
          (investable > 0 ? 15 : 0)
      ),
      reasons,
      blockers,
      nearTermCommitment,
      mediumTermCommitment,
      emergencyGap,
    };
  }, [
    goals,
    emergencyReserve,
    investable,
    risk,
  ]);

  return (
    <section
      className="smart-investment-card"
      aria-labelledby="smart-investment-title"
    >
      <div className="smart-investment-header">
        <div>
          <p className="kicker">SMART INVESTMENT</p>

          <h2 id="smart-investment-title">
            Turn genuine surplus into long-term growth.
          </h2>

          <p className="muted">
            Nexave first considers your goals and near-term commitments,
            then helps you think about where surplus money could fit.
          </p>
        </div>

        <span className="smart-investment-badge">
          ✦ Smart plan
        </span>
      </div>

      <div className="smart-investment-overview">
        <div className="smart-investment-balance">
          <span>Total savings</span>
          <strong>{money(totalSavings)}</strong>
          <small>{activeGoals} active goals</small>
        </div>

        <div className="smart-investment-balance">
          <span>Potentially investable</span>
          <strong>{money(investable)}</strong>
          <small>After goal commitments</small>
        </div>
      </div>

      <div className="smart-investment-plan-context">
        <div className="smart-investment-plan-context-header">
          <div>
            <p className="kicker">PLAN ALIGNMENT</p>
            <h3>{investmentGuidance.primaryFocus}</h3>
          </div>
          <span>{money(personalPlan.total)} allocated</span>
        </div>

        <p>{investmentGuidance.summary}</p>

        <div className="smart-investment-plan-buckets">
          <div>
            <small>SAFETY</small>
            <strong>{money(personalPlan.buckets.safety)}</strong>
          </div>
          <div>
            <small>FLEXIBILITY</small>
            <strong>{money(personalPlan.buckets.flexibility)}</strong>
          </div>
          <div>
            <small>GROWTH</small>
            <strong>{money(personalPlan.buckets.growth)}</strong>
          </div>
        </div>
      </div>

      <div className="smart-investment-assessment">
        <div className="smart-investment-assessment-top">
          <div>
            <p className="kicker">NEXAVE ASSESSMENT</p>
            <h3>
              {suitability.risk === "conservative"
                ? "Protect first, invest selectively."
                : suitability.risk === "balanced"
                  ? "You may have room for a balanced approach."
                  : "You may have room for more long-term growth."}
            </h3>
          </div>

          <span className={`suitability-badge ${suitability.risk}`}>
            {suitability.risk}
          </span>
        </div>

        <div className="suitability-stats">
          <div>
            <small>ASSESSMENT SCORE</small>
            <strong>{suitability.score}/100</strong>
          </div>

          <div>
            <small>CONFIDENCE</small>
            <strong>{suitability.confidence}%</strong>
          </div>

          <div>
            <small>INVESTABLE SURPLUS</small>
            <strong>{money(suitability.investableSurplus)}</strong>
          </div>
        </div>

        <div className="suitability-reasons">
          <strong>Why Nexave reached this view</strong>

          <ul>
            {suitability.reasons.slice(0, 3).map(reason => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>

        {suitability.blockers.length > 0 && (
          <div className="suitability-blockers">
            <strong>Things to consider first</strong>

            <ul>
              {suitability.blockers.slice(0, 3).map(blocker => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className={`investment-readiness ${investmentReadiness.status}`}>
        <div className="investment-readiness-header">
          <div>
            <p className="kicker">INVESTMENT READINESS</p>
            <h3>{investmentReadiness.title}</h3>
          </div>

          <div className="investment-readiness-score">
            <strong>{investmentReadiness.score}</strong>
            <span>/100</span>
          </div>
        </div>

        <div className="investment-readiness-bar">
          <span
            style={{
              width: `${investmentReadiness.score}%`,
            }}
          />
        </div>

        <div className="investment-readiness-status">
          <span>
            {investmentReadiness.status === "ready"
              ? "🟢"
              : investmentReadiness.status === "caution"
                ? "🟡"
                : "🔴"}
          </span>

          <strong>
            {investmentReadiness.status === "ready"
              ? "Suitable to explore"
              : investmentReadiness.status === "caution"
                ? "Proceed cautiously"
                : "Protect this money first"}
          </strong>
        </div>

        {investmentReadiness.blockers.length > 0 && (
          <div className="investment-readiness-blockers">
            <strong>Before investing</strong>

            <ul>
              {investmentReadiness.blockers.slice(0, 3).map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {investmentReadiness.reasons.length > 0 && (
          <div className="investment-readiness-reasons">
            <strong>Positive signals</strong>

            <ul>
              {investmentReadiness.reasons.slice(0, 3).map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="investment-readiness-note">
          This score is a Nexave planning indicator based on your current
          goals, deadlines, savings position, and selected risk profile. It
          is not a regulated suitability assessment or personalised financial
          advice.
        </p>
      </div>

      {suitabilityLoading && (
        <div className="smart-investment-profile-status">
          Loading your investor profile…
        </div>
      )}

      {suitabilityError && (
        <div className="smart-investment-profile-error" role="alert">
          {suitabilityError}
        </div>
      )}

      {suitabilitySaving && (
        <div className="smart-investment-profile-status">
          Saving your suitability assessment…
        </div>
      )}

      <div className="smart-investment-profile-action">
        <div>
          <p className="kicker">SUITABILITY ASSESSMENT</p>

          <h3>
            {suitabilityAssessment
              ? "Your suitability assessment is ready."
              : "Build your Nexave investor profile."}
          </h3>

          <p>
            {suitabilityAssessment
              ? `Current profile: ${savedSuitabilityRisk}. Score ${suitabilityAssessment.score || 0}/100.`
              : "Answer a few questions about your finances, experience, goals and tolerance for investment losses."}
          </p>
        </div>

        <button
          type="button"
          className="primary"
          onClick={() => setShowSuitability(true)}
        >
          {suitabilityAssessment
            ? "Review assessment"
            : "Start assessment"}
        </button>
      </div>

      {showSuitability && (
        <Modal
          title="Investment suitability assessment"
          onClose={() => setShowSuitability(false)}
        >
          <InvestmentSuitability
            goals={goals}
            totalSavings={totalSavings}
            onComplete={async result => {
            if (!isSupabaseConfigured) {
              setSuitabilityAssessment(result);
              setShowSuitability(false);
              return;
            }

            try {
              setSuitabilitySaving(true);
              setSuitabilityError("");

              const saved = await saveInvestmentSuitability(result);

              setSuitabilityAssessment(saved.profile || result);
              setShowSuitability(false);
            } catch (error) {
              console.error("Save investment suitability:", error);

              setSuitabilityError(
                error.message ||
                "Unable to save your investment profile."
              );
            } finally {
              setSuitabilitySaving(false);
            }
          }}
          />
        </Modal>
      )}

      {!showSuitability && (
        <div className="smart-investment-section-heading">
          <div>
            <p className="kicker">RISK PROFILE</p>
            <h3>How much volatility are you comfortable with?</h3>
          </div>
        </div>
      )}

      <div className="smart-investment-risk">
        {Object.entries(PROFILES).map(([value, item]) => (
          <button
            key={value}
            type="button"
            className={risk === value ? "active" : ""}
            aria-pressed={risk === value}
            onClick={() => setRisk(value)}
          >
            <span className="risk-choice-top">
              <strong>{item.label}</strong>

              {risk === value && (
                <span className="risk-selected">
                  ✓ Selected
                </span>
              )}
            </span>

            <small>
              {value === "conservative"
                ? "Prioritise stability"
                : value === "balanced"
                  ? "Mix stability and growth"
                  : "Accept more volatility"}
            </small>
          </button>
        ))}
      </div>

      {scenarioExceedsSuitability && (
        <div className="smart-investment-allocation-guardrail">
          <span>🛡</span>

          <div>
            <strong>Suitability guardrail active</strong>

            <p>
              The {risk} scenario is above your assessed risk range.
              Nexave has limited higher-volatility exposure in this
              simulation. The scenario remains available for
              exploration, but it is not being presented as a
              recommendation.
            </p>
          </div>

          <span className="smart-investment-scenario-badge">
            EXPLORE ONLY
          </span>
        </div>
      )}

      <div className="allocation-intelligence">
        <div>
          <span>NEAR-TERM COMMITMENTS</span>
          <strong>{money(allocation.nearTerm)}</strong>
          <small>Protected first</small>
        </div>

        <div>
          <span>MEDIUM-TERM COMMITMENTS</span>
          <strong>{money(allocation.mediumTerm)}</strong>
          <small>More defensive</small>
        </div>

        <div>
          <span>LONG-TERM COMMITMENTS</span>
          <strong>{money(allocation.longTerm)}</strong>
          <small>More room for growth</small>
        </div>
      </div>

      <div className="allocation-intelligence-message">
        <span>🧠</span>
        <p>
          Nexave adjusts this allocation around your goal deadlines.
          Money needed soon is prioritised for stability, while genuine
          long-term surplus can receive more growth exposure.
        </p>
      </div>

      {(() => {
        const scenario = getScenarioAssessment(
          risk,
          suitabilityAssessment
        );

        return (
          <div
            className={`smart-investment-scenario ${scenario.type}`}
          >
            <div className="smart-investment-scenario-icon">
              {scenario.type === "exceeds"
                ? "⚠"
                : scenario.type === "aligned"
                  ? "✓"
                  : scenario.type === "defensive"
                    ? "🛡"
                    : "ⓘ"}
            </div>

            <div>
              <strong>{scenario.title}</strong>
              <p>{scenario.message}</p>
            </div>

            {scenario.type === "exceeds" && (
              <span className="smart-investment-scenario-badge">
                EXPLORE ONLY
              </span>
            )}

            {scenario.type === "aligned" && (
              <span className="smart-investment-scenario-badge">
                ALIGNED
              </span>
            )}
          </div>
        );
      })()}

      <div className="smart-investment-options">
        <article className="investment-option">
          <div className="investment-option-top">
            <span className="investment-icon blue">◈</span>
            <span className="investment-label">
              RESERVE · {Math.round(profile.reserve * 100)}%
            </span>
          </div>

          <h3>Stability</h3>
          <strong>{money(allocation.reserve)}</strong>

          <p>
            Lower-volatility allocation for money that should remain
            relatively defensive.
          </p>
        </article>

        <article className="investment-option">
          <div className="investment-option-top">
            <span className="investment-icon green">↗</span>
            <span className="investment-label">
              GROWTH · {Math.round(profile.growth * 100)}%
            </span>
          </div>

          <h3>Growth</h3>
          <strong>{money(allocation.growth)}</strong>

          <p>
            Longer-term allocation with greater potential volatility.
          </p>
        </article>

        <article className="investment-option">
          <div className="investment-option-top">
            <span className="investment-icon gold">◆</span>
            <span className="investment-label">
              FLEXIBLE · {Math.round(profile.flexible * 100)}%
            </span>
          </div>

          <h3>Opportunity</h3>
          <strong>{money(allocation.flexible)}</strong>

          <p>
            Keep a smaller portion flexible for future opportunities.
          </p>
        </article>
      </div>

      <div className="investment-action-plan">
        <div className="investment-action-plan-header">
          <div>
            <p className="kicker">ACTION PLAN</p>
            <h3>Turn the recommendation into a plan.</h3>
            <p>
              A simple planning view for what to protect, what could be
              invested, and when to review the decision.
            </p>
          </div>

          <button
            type="button"
            className="investment-action-plan-button"
            aria-expanded={showInvestmentPlan}
            onClick={() =>
              setShowInvestmentPlan(value => !value)
            }
          >
            {showInvestmentPlan ? "Hide plan" : "View plan"}
          </button>
        </div>

        {showInvestmentPlan && (
          <div className="investment-action-plan-body">
            <div className="investment-plan-grid">
              <div>
                <small>KEEP PROTECTED</small>
                <strong>{money(protectedAmount)}</strong>
                <span>Goal commitments and reserves</span>
              </div>

              <div>
                <small>POTENTIALLY INVESTABLE</small>
                <strong>{money(investable)}</strong>
                <span>Current surplus after commitments</span>
              </div>

              <div>
                <small>STABILITY</small>
                <strong>{money(allocation.reserve)}</strong>
                <span>Defensive allocation</span>
              </div>

              <div>
                <small>GROWTH</small>
                <strong>{money(allocation.growth)}</strong>
                <span>Long-term growth allocation</span>
              </div>
            </div>

            <div className="investment-contribution-planner">
            <div>
              <p className="kicker">CONTRIBUTION PLANNER</p>
              <h4>What could your investment plan look like?</h4>
              <p>
                Explore how an initial amount and regular contributions
                could grow over time using an illustrative return assumption.
              </p>
            </div>

            <div className="investment-planner-controls">
              <label>
                <span>Initial amount</span>
                <div className="investment-input">
                  <span>₦</span>
                  <input
                    type="number"
                    min="0"
                    step="5000"
                    value={investmentPlanner.initial}
                    onChange={event =>
                      setInvestmentPlanner(current => ({
                        ...current,
                        initial: Math.max(
                          0,
                          Number(event.target.value || 0)
                        ),
                      }))
                    }
                  />
                </div>
              </label>

              <label>
                <span>Monthly contribution</span>
                <div className="investment-input">
                  <span>₦</span>
                  <input
                    type="number"
                    min="0"
                    step="5000"
                    value={investmentPlanner.monthly}
                    onChange={event =>
                      setInvestmentPlanner(current => ({
                        ...current,
                        monthly: Math.max(
                          0,
                          Number(event.target.value || 0)
                        ),
                      }))
                    }
                  />
                </div>
              </label>

              <label>
                <span>Time horizon</span>
                <select
                  value={investmentPlanner.horizon}
                  onChange={event =>
                    setInvestmentPlanner(current => ({
                      ...current,
                      horizon: Number(event.target.value),
                    }))
                  }
                >
                  <option value="12">12 months</option>
                  <option value="24">24 months</option>
                  <option value="36">36 months</option>
                  <option value="60">60 months</option>
                </select>
              </label>
            </div>

            <div className="investment-planner-results">
              <div>
                <small>TOTAL CONTRIBUTIONS</small>
                <strong>
                  {money(
                    Number(investmentPlanner.initial || 0) +
                    Number(investmentPlanner.monthly || 0) *
                      Number(investmentPlanner.horizon || 0)
                  )}
                </strong>
              </div>

              <div>
                <small>ILLUSTRATIVE VALUE</small>
                <strong>
                  {money(
                    (() => {
                      const principal =
                        Number(investmentPlanner.initial || 0);

                      const monthly =
                        Number(investmentPlanner.monthly || 0);

                      const months =
                        Number(investmentPlanner.horizon || 0);

                      const annualRate =
                        risk === "conservative"
                          ? 0.05
                          : risk === "growth"
                            ? 0.10
                            : 0.07;

                      const monthlyRate =
                        annualRate / 12;

                      const initialGrowth =
                        principal *
                        Math.pow(
                          1 + monthlyRate,
                          months
                        );

                      const contributionGrowth =
                        monthlyRate > 0
                          ? monthly *
                            (
                              (
                                Math.pow(
                                  1 + monthlyRate,
                                  months
                                ) - 1
                              ) /
                              monthlyRate
                            )
                          : monthly * months;

                      return (
                        initialGrowth +
                        contributionGrowth
                      );
                    })()
                  )}
                </strong>
              </div>
            </div>

            <div className="investment-planner-note">
              <span>↗</span>
              <p>
                The projection uses an illustrative annual return assumption
                based on your selected risk profile. It is not a forecast,
                guaranteed return, or personalised investment recommendation.
              </p>
            </div>
          </div>

          <div className="investment-plan-steps">
              <div>
                <span>1</span>
                <p>
                  Keep <strong>{money(protectedAmount)}</strong> available
                  for existing goal commitments before considering new
                  investments.
                </p>
              </div>

              <div>
                <span>2</span>
                <p>
                  If the <strong>{money(investable)}</strong> surplus is
                  genuinely not needed for your goals, consider allocating
                  it according to your {profile.label.toLowerCase()} profile.
                </p>
              </div>

              <div>
                <span>3</span>
                <p>
                  Review the plan whenever your savings, goals, deadlines,
                  income, or risk tolerance changes.
                </p>
              </div>
            </div>

            <div className="investment-plan-review">
              <span>↻</span>
              <div>
                <strong>Review before committing money</strong>
                <p>
                  Check liquidity, fees, regulation, investment horizon,
                  downside risk, and whether the money is still genuinely
                  surplus.
                </p>
              </div>
            </div>

            <div className="investment-plan-disclaimer">
              <span>⚠</span>
              <p>
                This is an educational planning output, not an instruction
                to purchase a specific investment or a promise of returns.
                Nexave does not execute trades through this plan.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="investment-reasoning">
        <button
          type="button"
          className="investment-reasoning-toggle"
          aria-expanded={showRecommendationReasoning}
          onClick={() =>
            setShowRecommendationReasoning(
              value => !value
            )
          }
        >
          <span>
            <strong>Why Nexave recommends this</strong>
            <small>
              See the factors behind your investment allocation
            </small>
          </span>

          <span
            className="investment-reasoning-chevron"
            aria-hidden="true"
          >
            {showRecommendationReasoning ? "⌃" : "⌄"}
          </span>
        </button>

        {showRecommendationReasoning && (
          <div className="investment-reasoning-body">
            <div className="reasoning-item">
              <span>1</span>
              <div>
                <strong>Goal commitments come first</strong>
                <p>
                  Nexave considers money still needed for your active
                  savings goals before treating anything as investable
                  surplus.
                </p>
              </div>
            </div>

            <div className="reasoning-item">
              <span>2</span>
              <div>
                <strong>Time horizon matters</strong>
                <p>
                  {allocation.nearTerm > 0
                    ? `${money(allocation.nearTerm)} is associated with near-term commitments, so Nexave prioritises keeping that money defensive.`
                    : "No significant near-term goal commitment is currently driving the allocation."}
                </p>
              </div>
            </div>

            <div className="reasoning-item">
              <span>3</span>
              <div>
                <strong>Your risk profile matters</strong>
                <p>
                  Your selected profile is{" "}
                  <strong>{profile.label}</strong>. This changes how
                  genuine long-term surplus is divided between stability,
                  growth, and flexible allocations.
                </p>
              </div>
            </div>

            <div className="reasoning-item">
              <span>4</span>
              <div>
                <strong>Only genuine surplus gets growth exposure</strong>
                <p>
                  Nexave currently identifies{" "}
                  <strong>{money(investable)}</strong> as potentially
                  investable after considering your goal commitments.
                </p>
              </div>
            </div>

            <div className="investment-reasoning-disclaimer">
              <span>⚠</span>
              <p>
                This explanation describes how Nexave's planning logic
                works. It is not a personalised instruction to buy or sell
                an investment, and actual investment outcomes can differ
                significantly from illustrations.
              </p>
            </div>
          </div>
        )}
      </div>

      <InvestmentProjection
        investable={investable}
      />

            <InvestmentRecommendations
        profile={suitabilityAssessment}
      />

<InvestmentMatch
        investable={investable}
        risk={risk}
        goals={goals}
        suitability={suitability}
      />

    </section>
  );
}
