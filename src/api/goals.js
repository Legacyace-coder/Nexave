import { ensureSupabaseClient } from "../lib/supabase";
import { normalizeGoalRecord } from "../utils/financialIntelligence.js";

function checkError(error) {
  if (error) {
    throw new Error(error.message || "Supabase request failed.");
  }
}

export async function getGoals() {
  const supabase = ensureSupabaseClient();

  const { data, error } = await supabase
    .from("goals")
    .select("*")
    .order("created_at", { ascending: false });

  checkError(error);

  return {
    success: true,
    goals: (data || []).map(normalizeGoalRecord)
  };
}

export async function createGoal({ name, target, deadline }) {
  const supabase = ensureSupabaseClient();

  const {
    data: { user },
    error: userError
  } = await supabase.auth.getUser();

  checkError(userError);

  if (!user) {
    throw new Error("You must be logged in to create a goal.");
  }

  const { data, error } = await supabase
    .from("goals")
    .insert({
      user_id: user.id,
      name,
      target,
      deadline: deadline || null
    })
    .select()
    .single();

  checkError(error);

  return {
    success: true,
    goal: normalizeGoalRecord(data)
  };
}

export async function updateGoal(id, { name, target, deadline }) {
  const supabase = ensureSupabaseClient();

  const { data, error } = await supabase
    .from("goals")
    .update({
      name,
      target,
      deadline: deadline || null,
      updated_at: new Date().toISOString()
    })
    .eq("id", id)
    .select()
    .single();

  checkError(error);

  return {
    success: true,
    goal: normalizeGoalRecord(data)
  };
}

export async function removeGoal(id) {
  const supabase = ensureSupabaseClient();

  const { count, error: historyError } = await supabase
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("goal_id", id);

  checkError(historyError);

  if (count > 0) {
    throw new Error(
      "This goal has transaction history and cannot be deleted. Your savings records are protected."
    );
  }

  const { error } = await supabase
    .from("goals")
    .delete()
    .eq("id", id);

  checkError(error);

  return {
    success: true
  };
}
