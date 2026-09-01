import React, { useMemo, useState } from "react";
import { calculateSuitabilityAssessment } from "../utils/investmentSuitability";

const money = value =>
  `₦${new Intl.NumberFormat("en-NG", {
    maximumFractionDigits: 0,
  }).format(Math.round(Number(value) || 0))}`;

const INITIAL = {
  age: "",
  employmentStatus: "employed",
  monthlyIncome: "",
  monthlyExpenses: "",
  assets: "",
  liabilities: "",
  emergencySavings: "",
  investmentExperience: "none",
  investmentKnowledge: "basic",
  objective: "wealth-growth",
  horizonYears: "5",
  riskTolerance: "moderate",
  liquidityNeed: "medium",
  canAffordLoss: "partially",
};

const QUESTIONS = [
  {
    key: "employmentStatus",
    title: "What best describes your current employment?",
    options: [
      ["employed", "Employed / stable income"],
      ["self-employed", "Self-employed"],
      ["unstable", "Income varies significantly"],
      ["unemployed", "Currently unemployed"],
    ],
  },
  {
    key: "investmentExperience",
    title: "How much investment experience do you have?",
    options: [
      ["none", "None"],
      ["limited", "Limited"],
      ["some", "Some experience"],
      ["extensive", "Extensive experience"],
    ],
  },
  {
    key: "investmentKnowledge",
    title: "How would you describe your investment knowledge?",
    options: [
      ["none", "Very little"],
      ["basic", "Basic"],
      ["intermediate", "Intermediate"],
      ["advanced", "Advanced"],
    ],
  },
  {
    key: "objective",
    title: "What is your main reason for investing?",
    options: [
      ["capital-preservation", "Protect the value of my money"],
      ["income", "Generate income"],
      ["wealth-growth", "Grow my wealth over time"],
      ["major-purchase", "Build toward a major future purchase"],
    ],
  },
  {
    key: "horizonYears",
    title: "How long can you leave this money invested?",
    options: [
      ["1", "Less than 1 year"],
      ["3", "1–3 years"],
      ["5", "3–5 years"],
      ["10", "5–10 years"],
      ["15", "10+ years"],
    ],
  },
  {
    key: "riskTolerance",
    title: "How would you react if an investment temporarily lost 20%?",
    options: [
      ["very-low", "I would be very uncomfortable and likely sell."],
      ["low", "I would be uncomfortable but probably hold."],
      ["moderate", "I could tolerate the loss if the long-term plan remained sound."],
      ["high", "I would accept it as part of investing for higher returns."],
      ["very-high", "I would be comfortable with substantial volatility."],
    ],
  },
  {
    key: "liquidityNeed",
    title: "How quickly might you need to access this money?",
    options: [
      ["high", "I may need it at short notice."],
      ["medium", "I may need some of it within a few years."],
      ["low", "I can leave it invested for the long term."],
    ],
  },
  {
    key: "canAffordLoss",
    title: "Could your finances absorb a meaningful investment loss?",
    options: [
      ["no", "No — a significant loss would seriously affect me."],
      ["partially", "Partially — I could absorb some loss."],
      ["yes", "Yes — I have enough financial capacity to absorb losses."],
    ],
  },
];

export default function InvestmentSuitability({
  goals = [],
  totalSavings = 0,
  onComplete,
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState(INITIAL);
  const [assessment, setAssessment] = useState(null);

  const emergencySavings = useMemo(() => {
    const emergencyGoal = goals.find(goal =>
      goal.name?.toLowerCase().includes("emergency")
    );

    if (!emergencyGoal) return 0;

    return (
      Number(emergencyGoal.saved) ||
      (emergencyGoal.deposits || []).reduce(
        (sum, deposit) =>
          sum + Number(deposit.amount || 0),
        0
      )
    );
  }, [goals]);

  const update = (key, value) => {
    setAnswers(current => ({
      ...current,
      [key]: value,
    }));
  };

  const completeAssessment = () => {
    const result = calculateSuitabilityAssessment({
      ...answers,
      age: answers.age ? Number(answers.age) : null,
      monthlyIncome: Number(answers.monthlyIncome || 0),
      monthlyExpenses: Number(answers.monthlyExpenses || 0),
      assets: Number(answers.assets || totalSavings || 0),
      liabilities: Number(answers.liabilities || 0),
      emergencySavings,
      horizonYears: Number(answers.horizonYears || 5),
    });

    setAssessment(result);

    if (onComplete) {
      onComplete(result);
    }
  };

  if (assessment) {
    return (
      <section className="suitability-card">
        <div className="suitability-result-header">
          <div>
            <p className="kicker">INVESTOR ASSESSMENT</p>
            <h2>Your Nexave investment profile</h2>
            <p className="muted">
              This result is based on the information you provided.
            </p>
          </div>

          <span className={`suitability-result-status ${assessment.status}`}>
            {assessment.status === "suitable-to-explore"
              ? "Suitable to explore"
              : assessment.status === "not-ready"
                ? "Not ready"
                : "Review required"}
          </span>
        </div>

        <div className="suitability-score-panel">
          <strong>{assessment.score}</strong>
          <span>/100</span>
          <small>Suitability indicator</small>
        </div>

        <div className="suitability-profile-grid">
          <div>
            <small>RISK CAPACITY</small>
            <strong>{assessment.riskCapacity}/100</strong>
          </div>

          <div>
            <small>RISK TOLERANCE</small>
            <strong>{assessment.riskTolerance}/100</strong>
          </div>

          <div>
            <small>RISK PROFILE</small>
            <strong>{assessment.riskProfile}</strong>
          </div>

          <div>
            <small>HORIZON</small>
            <strong>{answers.horizonYears}+ years</strong>
          </div>

          <div>
            <small>LIQUIDITY</small>
            <strong>{answers.liquidityNeed}</strong>
          </div>

          <div>
            <small>EMERGENCY COVER</small>
            <strong>
              {assessment.emergencyMonths.toFixed(1)} months
            </strong>
          </div>
        </div>

        {assessment.blockers.length > 0 && (
          <div className="suitability-result-blockers">
            <h3>Things to address first</h3>

            <ul>
              {assessment.blockers.map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {assessment.reasons.length > 0 && (
          <div className="suitability-result-reasons">
            <h3>Positive signals</h3>

            <ul>
              {assessment.reasons.map(item => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="suitability-result-actions">
          <button
            type="button"
            onClick={() => {
              setAssessment(null);
              setStep(0);
            }}
          >
            Retake assessment
          </button>
        </div>

        <p className="suitability-disclaimer">
          This assessment is a Nexave product feature based on the
          information you supplied. It is not, by itself, evidence that
          Nexave is authorised or registered to provide regulated
          investment advice. Investment values can fall as well as rise.
        </p>
      </section>
    );
  }

  const current = QUESTIONS[step];
  const isLast = step === QUESTIONS.length - 1;
  const progress = Math.round(
    ((step + 1) / QUESTIONS.length) * 100
  );

  return (
    <section className="suitability-card">
      <div className="suitability-header">
        <div>
          <p className="kicker">INVESTOR PROFILE</p>
          <h2>Let's understand your investment situation.</h2>
          <p className="muted">
            Your answers help Nexave assess risk capacity,
            risk tolerance, investment horizon and liquidity needs.
          </p>
        </div>

        <span className="suitability-step">
          {step + 1}/{QUESTIONS.length}
        </span>
      </div>

      <div className="suitability-progress">
        <span style={{ width: `${progress}%` }} />
      </div>

      {step === 0 && (
        <div className="suitability-financial-grid">
          <label>
            <span>Age</span>
            <input
              type="number"
              min="18"
              value={answers.age}
              onChange={e =>
                update("age", e.target.value)
              }
              placeholder="Optional"
            />
          </label>

          <label>
            <span>Monthly income</span>
            <input
              type="number"
              min="0"
              value={answers.monthlyIncome}
              onChange={e =>
                update("monthlyIncome", e.target.value)
              }
              placeholder="₦"
            />
          </label>

          <label>
            <span>Monthly expenses</span>
            <input
              type="number"
              min="0"
              value={answers.monthlyExpenses}
              onChange={e =>
                update("monthlyExpenses", e.target.value)
              }
              placeholder="₦"
            />
          </label>

          <label>
            <span>Total assets</span>
            <input
              type="number"
              min="0"
              value={answers.assets}
              onChange={e =>
                update("assets", e.target.value)
              }
              placeholder={money(totalSavings)}
            />
          </label>

          <label>
            <span>Total liabilities</span>
            <input
              type="number"
              min="0"
              value={answers.liabilities}
              onChange={e =>
                update("liabilities", e.target.value)
              }
              placeholder="₦"
            />
          </label>
        </div>
      )}

      <div className="suitability-question">
        <p className="kicker">QUESTION {step + 1}</p>
        <h3>{current.title}</h3>

        <div className="suitability-options">
          {current.options.map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={
                String(answers[current.key]) === value
                  ? "selected"
                  : ""
              }
              onClick={() =>
                update(current.key, value)
              }
            >
              <span>
                {String(answers[current.key]) === value
                  ? "✓"
                  : ""}
              </span>

              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="suitability-navigation">
        <button
          type="button"
          disabled={step === 0}
          onClick={() =>
            setStep(currentStep => Math.max(0, currentStep - 1))
          }
        >
          Back
        </button>

        {!isLast ? (
          <button
            type="button"
            className="primary"
            onClick={() =>
              setStep(currentStep =>
                Math.min(
                  QUESTIONS.length - 1,
                  currentStep + 1
                )
              )
            }
          >
            Continue
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            onClick={completeAssessment}
          >
            Complete assessment
          </button>
        )}
      </div>

      <p className="suitability-disclaimer">
        Answer honestly. This assessment is designed to support
        Nexave planning and does not guarantee investment outcomes.
      </p>
    </section>
  );
}
