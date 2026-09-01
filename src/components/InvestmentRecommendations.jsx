import React, { useMemo } from "react";
import { getInvestmentRecommendations } from "../utils/investmentRecommendations";

const riskLabel = value => {
  if (value === "Lower volatility") return "LOWER VOLATILITY";
  if (value === "Moderate") return "MODERATE";
  if (value === "Moderate–high") return "MODERATE–HIGH";
  return "HIGHER VOLATILITY";
};

export default function InvestmentRecommendations({
  profile = null,
}) {
  const result = useMemo(
    () => getInvestmentRecommendations(profile),
    [profile]
  );

  if (result.status === "assessment-required") {
    return (
      <section className="investment-recommendations">
        <div className="investment-recommendations-header">
          <div>
            <p className="kicker">SMART RECOMMENDATIONS</p>
            <h3>Build your investor profile first.</h3>
            <p>
              Nexave uses your suitability assessment before showing
              stronger investment matches.
            </p>
          </div>
        </div>

        <div className="investment-recommendation-empty">
          <span>🧭</span>
          <strong>Assessment required</strong>
          <p>
            Complete your investor assessment so Nexave can consider
            your risk capacity, tolerance, experience and time horizon.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="investment-recommendations">
      <div className="investment-recommendations-header">
        <div>
          <p className="kicker">SMART RECOMMENDATIONS</p>
          <h3>{result.title}</h3>
          <p>{result.message}</p>
        </div>

        <span
          className={`investment-recommendation-status ${result.status}`}
        >
          {result.status === "not-ready"
            ? "Foundations first"
            : result.status === "recommendations-available"
              ? "Profile matched"
              : "Explore only"}
        </span>
      </div>

      {result.recommendations.length > 0 && (
        <div className="investment-recommendation-group">
          <div className="investment-recommendation-group-title">
            <span>✓</span>
            <div>
              <strong>Recommended to consider</strong>
              <small>
                Based on your current suitability assessment
              </small>
            </div>
          </div>

          <div className="investment-recommendation-grid">
            {result.recommendations.map(option => (
              <article
                className="investment-recommendation-card recommended"
                key={option.name}
              >
                <div className="investment-recommendation-card-top">
                  <span className="investment-recommendation-icon">
                    {option.name === "Treasury bills"
                      ? "🧾"
                      : option.name === "Money-market funds"
                        ? "🏦"
                        : option.name ===
                            "Bond / fixed-income funds"
                          ? "📜"
                          : option.name ===
                              "Diversified equity funds"
                            ? "📈"
                            : "🏢"}
                  </span>

                  <span className="investment-recommendation-fit">
                    MATCH
                  </span>
                </div>

                <h4>{option.name}</h4>

                <span className="investment-recommendation-risk">
                  {riskLabel(option.risk)}
                </span>

                <p>{option.reason}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      {result.explore.length > 0 && (
        <div className="investment-recommendation-group explore">
          <div className="investment-recommendation-group-title">
            <span>◌</span>
            <div>
              <strong>Suitable to explore</strong>
              <small>
                Potentially relevant, but not strong enough for a
                recommendation from the current assessment
              </small>
            </div>
          </div>

          <div className="investment-recommendation-grid">
            {result.explore.map(option => (
              <article
                className="investment-recommendation-card explore"
                key={option.name}
              >
                <div className="investment-recommendation-card-top">
                  <span className="investment-recommendation-icon">
                    {option.name === "REITs" ? "🏢" : "◈"}
                  </span>

                  <span className="investment-recommendation-fit">
                    EXPLORE
                  </span>
                </div>

                <h4>{option.name}</h4>

                <span className="investment-recommendation-risk">
                  {riskLabel(option.risk)}
                </span>

                <p>{option.reason}</p>
              </article>
            ))}
          </div>
        </div>
      )}

      {result.blockers.length > 0 && (
        <div className="investment-recommendation-blockers">
          <strong>⚠ Assessment guardrails</strong>

          <ul>
            {result.blockers.slice(0, 4).map(blocker => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="investment-recommendation-disclaimer">
        <span>ⓘ</span>
        <p>
          Nexave recommendations are generated from the information
          available in your suitability assessment. They are investment
          categories, not guarantees or instructions to purchase a
          particular security. Investment values can fall, and actual
          suitability may require additional information and regulated
          review.
        </p>
      </div>
    </section>
  );
}
