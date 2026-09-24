import { ensureSupabaseClient } from "../lib/supabase";
import { normalizeRecurringPlan } from "../utils/financialIntelligence.js";

export async function getRecurringPlan(goalId) {
  const supabase = ensureSupabaseClient();

  const { data, error } = await supabase
    .from("recurring_plans")
    .select("*")
    .eq("goal_id", goalId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error("Get recurring plan:", error);
    throw new Error(error.message || "Failed to fetch recurring plan.");
  }

  return {
    success: true,
    plan: normalizeRecurringPlan(data)
  };
}

export async function createRecurringPlan({
  goalId,
  amount,
  frequency,
  startDate,
  status = "active"
}) {
  const supabase = ensureSupabaseClient();

  const value = Number(amount);

  if (!goalId) {
    throw new Error("Goal ID is required.");
  }

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Amount must be greater than zero.");
  }

  if (!["weekly", "monthly"].includes(frequency)) {
    throw new Error("Frequency must be weekly or monthly.");
  }

  if (!startDate) {
    throw new Error("Start date is required.");
  }

  const { error: deleteError } = await supabase
    .from("recurring_plans")
    .delete()
    .eq("goal_id", goalId);

  if (deleteError) {
    console.error("Delete existing recurring plan:", deleteError);
    throw new Error(
      deleteError.message || "Failed to replace recurring plan."
    );
  }

  const { data, error } = await supabase
    .from("recurring_plans")
    .insert({
      goal_id: goalId,
      amount: value,
      frequency,
      start_date: startDate,
      status
    })
    .select("*")
    .single();

  if (error) {
    console.error("Create recurring plan:", error);
    throw new Error(
      error.message || "Failed to create recurring plan."
    );
  }

  return {
    success: true,
    plan: normalizeRecurringPlan(data)
  };
}

export async function toggleRecurringPlan(planId) {
  const supabase = ensureSupabaseClient();

  if (!planId) {
    throw new Error("Recurring plan ID is required.");
  }

  const { data: currentPlan, error: readError } = await supabase
    .from("recurring_plans")
    .select("*")
    .eq("id", planId)
    .single();

  if (readError) {
    console.error("Read recurring plan:", readError);
    throw new Error(
      readError.message || "Failed to load recurring plan."
    );
  }

  const nextStatus =
    currentPlan.status === "active"
      ? "paused"
      : "active";

  const { data, error } = await supabase
    .from("recurring_plans")
    .update({
      status: nextStatus,
      updated_at: new Date().toISOString()
    })
    .eq("id", planId)
    .select("*")
    .single();

  if (error) {
    console.error("Toggle recurring plan:", error);
    throw new Error(
      error.message || "Failed to update recurring plan."
    );
  }

  return {
    success: true,
    plan: normalizeRecurringPlan(data)
  };
}

export async function deleteRecurringPlan(planId) {
  const supabase = ensureSupabaseClient();

  if (!planId) {
    throw new Error("Recurring plan ID is required.");
  }

  const { error } = await supabase
    .from("recurring_plans")
    .delete()
    .eq("id", planId);

  if (error) {
    console.error("Delete recurring plan:", error);
    throw new Error(
      error.message || "Failed to delete recurring plan."
    );
  }

  return {
    success: true
  };
}
