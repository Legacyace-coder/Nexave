import { ensureSupabaseClient } from "../lib/supabase";

export async function getInvestmentSuitability() {
  const supabase = ensureSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error("Get authenticated user:", authError);
    throw new Error(authError.message || "Failed to identify user.");
  }

  if (!user) {
    return {
      success: true,
      profile: null,
    };
  }

  const { data, error } = await supabase
    .from("investment_suitability_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("Get investment suitability:", error);
    throw new Error(
      error.message || "Failed to load investment suitability."
    );
  }

  return {
    success: true,
    profile: data || null,
  };
}

export async function saveInvestmentSuitability(assessment) {
  const supabase = ensureSupabaseClient();

  if (!assessment) {
    throw new Error("Suitability assessment is required.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error("Get authenticated user:", authError);
    throw new Error(authError.message || "Failed to identify user.");
  }

  if (!user) {
    throw new Error("You must be signed in to save your investment profile.");
  }

  const payload = {
    user_id: user.id,

    assessment_version: assessment.version || "1.0",

    score: Number(assessment.score || 0),
    status: assessment.status,
    risk_profile: assessment.riskProfile,

    risk_capacity: Number(assessment.riskCapacity || 0),
    risk_tolerance: Number(assessment.riskTolerance || 0),

    horizon_score: Number(assessment.horizonScore || 0),
    liquidity_score: Number(assessment.liquidityScore || 0),
    knowledge_score: Number(assessment.knowledgeScore || 0),
    experience_score: Number(assessment.experienceScore || 0),
    loss_capacity_score: Number(
      assessment.lossCapacityScore || 0
    ),

    monthly_surplus: Number(
      assessment.monthlySurplus || 0
    ),
    emergency_months: Number(
      assessment.emergencyMonths || 0
    ),
    net_worth: Number(assessment.netWorth || 0),

    reasons: Array.isArray(assessment.reasons)
      ? assessment.reasons
      : [],

    blockers: Array.isArray(assessment.blockers)
      ? assessment.blockers
      : [],

    assessment_inputs:
      assessment.inputs &&
      typeof assessment.inputs === "object"
        ? assessment.inputs
        : {},
  };

  const { data, error } = await supabase
    .from("investment_suitability_profiles")
    .upsert(payload, {
      onConflict: "user_id",
    })
    .select("*")
    .single();

  if (error) {
    console.error("Save investment suitability:", error);
    throw new Error(
      error.message || "Failed to save investment suitability."
    );
  }

  /*
   * Keep the existing profile as the user's current assessment,
   * but also create an immutable version in the assessment history.
   */
  const { data: previousVersions, error: versionReadError } =
    await supabase
      .from("investment_suitability_assessments")
      .select("assessment_version")
      .eq("user_id", user.id)
      .order("assessment_version", {
        ascending: false,
      })
      .limit(1);

  if (versionReadError) {
    console.error(
      "Read suitability assessment history:",
      versionReadError
    );
    throw new Error(
      versionReadError.message ||
        "Failed to determine assessment version."
    );
  }

  const nextVersion =
    previousVersions?.length
      ? Number(previousVersions[0].assessment_version || 0) + 1
      : 1;

  // Only one assessment can be current at a time.
  const { error: deactivateError } = await supabase
    .from("investment_suitability_assessments")
    .update({
      is_current: false,
      status: "superseded",
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id)
    .eq("is_current", true);

  if (deactivateError) {
    console.error(
      "Deactivate previous suitability assessment:",
      deactivateError
    );
    throw new Error(
      deactivateError.message ||
        "Failed to update previous suitability assessment."
    );
  }

  const historyPayload = {
    user_id: user.id,

    assessment_version: nextVersion,

    risk_profile: assessment.riskProfile || "moderate",
    risk_capacity: Number(assessment.riskCapacity || 0),
    risk_tolerance: Number(assessment.riskTolerance || 0),
    horizon_score: Number(assessment.horizonScore || 0),
    knowledge_score: Number(assessment.knowledgeScore || 0),
    assessment_score: Number(assessment.score || 0),
    confidence: Number(assessment.confidence || 0),

    status: "active",

    blockers: Array.isArray(assessment.blockers)
      ? assessment.blockers
      : [],

    reasons: Array.isArray(assessment.reasons)
      ? assessment.reasons
      : [],

    answers:
      assessment.inputs &&
      typeof assessment.inputs === "object"
        ? assessment.inputs
        : {},

    completed_at: new Date().toISOString(),
    is_current: true,
    updated_at: new Date().toISOString(),
  };

  const {
    data: history,
    error: historyError,
  } = await supabase
    .from("investment_suitability_assessments")
    .insert(historyPayload)
    .select("*")
    .single();

  if (historyError) {
    console.error(
      "Save suitability assessment history:",
      historyError
    );

    throw new Error(
      historyError.message ||
        "Failed to save suitability assessment history."
    );
  }

  return {
    success: true,
    profile: data,
    history,
  };
}

export async function deleteInvestmentSuitability() {
  const supabase = ensureSupabaseClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    throw new Error(
      authError.message || "Failed to identify user."
    );
  }

  if (!user) {
    throw new Error("You must be signed in.");
  }

  const { error } = await supabase
    .from("investment_suitability_profiles")
    .delete()
    .eq("user_id", user.id);

  if (error) {
    console.error("Delete investment suitability:", error);
    throw new Error(
      error.message || "Failed to delete investment suitability."
    );
  }

  return {
    success: true,
  };
}
