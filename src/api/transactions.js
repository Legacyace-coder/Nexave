import { ensureSupabaseClient } from "../lib/supabase";
import { normalizeTransaction } from "../utils/financialIntelligence.js";

function checkError(error) {
  if (error) {
    throw new Error(error.message || "Supabase request failed.");
  }
}

export async function getTransactions(goalId) {
  const supabase = ensureSupabaseClient();

  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("goal_id", goalId)
    .order("transaction_date", { ascending: false });

  checkError(error);

  return {
    success: true,
    transactions: (data || []).map(transaction =>
      normalizeTransaction(transaction, transaction.type || "deposit")
    )
  };
}

export async function createTransaction({
  goalId,
  type,
  amount,
  note,
  date
}) {
  const supabase = ensureSupabaseClient();

  const value = Number(amount);

  if (!goalId) {
    throw new Error("Goal ID is required.");
  }

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("Transaction amount must be greater than zero.");
  }

  if (!['deposit', 'withdrawal'].includes(type)) {
    throw new Error("Transaction type must be deposit or withdrawal.");
  }

  const { data, error } = await supabase
    .from("transactions")
    .insert({
      goal_id: goalId,
      type,
      amount: value,
      note: note || "",
      transaction_date: date
        ? `${date}T00:00:00`
        : new Date().toISOString()
    })
    .select()
    .single();

  checkError(error);

  return {
    success: true,
    transaction: normalizeTransaction(data, type || "deposit")
  };
}

export async function deleteTransaction(id) {
  const supabase = ensureSupabaseClient();

  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", id);

  checkError(error);

  return {
    success: true
  };
}
