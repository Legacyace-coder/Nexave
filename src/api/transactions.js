import { supabase } from "../lib/supabase";

function checkError(error) {
  if (error) {
    throw new Error(error.message || "Supabase request failed.");
  }
}

export async function getTransactions(goalId) {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .eq("goal_id", goalId)
    .order("transaction_date", { ascending: false });

  checkError(error);

  return {
    success: true,
    transactions: data || []
  };
}

export async function createTransaction({
  goalId,
  type,
  amount,
  note,
  date
}) {
  const { data, error } = await supabase
    .from("transactions")
    .insert({
      goal_id: goalId,
      type,
      amount: Number(amount),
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
    transaction: data
  };
}

export async function deleteTransaction(id) {
  const { error } = await supabase
    .from("transactions")
    .delete()
    .eq("id", id);

  checkError(error);

  return {
    success: true
  };
}
