import SmartInvestment from "./components/SmartInvestment";
import React, { useEffect, useMemo, useRef, useState } from "react";

window.addEventListener("error", event => {
  document.body.innerHTML = `
    <pre style="padding:20px;white-space:pre-wrap;font-family:monospace;color:#b00020">
Nexave Runtime Error:

${event.error?.stack || event.message}
    </pre>
  `;
});

window.addEventListener("unhandledrejection", event => {
  document.body.innerHTML = `
    <pre style="padding:20px;white-space:pre-wrap;font-family:monospace;color:#b00020">
Nexave Promise Error:

${event.reason?.stack || event.reason}
    </pre>
  `;
});
import { createRoot } from "react-dom/client";
import "./styles.css";
import { supabase } from "./lib/supabase";
import {
  getRecurringPlan,
  createRecurringPlan,
  toggleRecurringPlan as toggleRecurringPlanApi,
  deleteRecurringPlan
} from "./api/savewise";
import { getGoals, createGoal, updateGoal, removeGoal } from "./api/goals";
import {
  getTransactions as getApiTransactions,
  createTransaction,
  deleteTransaction
} from "./api/transactions";
import {
  totalSaved,
  totalWithdrawn,
  totalBalance,
  getTransactions,
  getWithdrawals,
  isComplete,
  daysUntil,
  getWeeklyVelocity,
  getRecentWeeklyVelocity,
  getRequiredWeeklySavings,
  getWeeklyShortfall,
  getConsistencyScore,
  getProjectedDate,
  getDeadlineProbability,
  getGoalHealth,
  getGoalIntelligence,
  getMinimumDeadlinePace,
  getRecommendedWeeklySavings,
  getSavingRecommendation,
  getGoalScenarios,
  simulateGoal
} from "./utils/intelligence";

const money = (value, currency = "₦") =>
  `${currency}${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Math.round(value || 0))}`;

const todayISO = () => new Date().toISOString().slice(0, 10);

const SEED_GOALS = [
  { id:"emergency-fund", name:"Emergency Fund", target:1000000, deadline:"2026-12-31", deposits:[
    {id:"d1",amount:150000,note:"Starting fund",date:"2026-01-10"},
    {id:"d2",amount:100000,note:"January savings",date:"2026-01-28"},
    {id:"d3",amount:120000,note:"February savings",date:"2026-02-18"},
    {id:"d4",amount:100000,note:"March savings",date:"2026-03-12"}]},
  { id:"new-laptop", name:"New Laptop", target:850000, deadline:"2026-09-30", deposits:[
    {id:"d5",amount:250000,note:"First deposit",date:"2026-02-05"},
    {id:"d6",amount:180000,note:"Side project payment",date:"2026-03-21"},
    {id:"d7",amount:120000,note:"April savings",date:"2026-04-15"}]},
  { id:"vacation", name:"Holiday Trip", target:450000, deadline:"2026-11-15", deposits:[
    {id:"d8",amount:200000,note:"Trip fund",date:"2026-04-02"},
    {id:"d9",amount:150000,note:"Extra savings",date:"2026-05-07"}]},
  { id:"phone", name:"New Phone", target:300000, deadline:"2026-08-01", deposits:[
    {id:"d10",amount:300000,note:"Goal completed",date:"2026-05-22"}]}
];

function loadInitial() {
  try {
    const saved = localStorage.getItem("savewise-goals");

    if (saved) {
      const goals = JSON.parse(saved);

      return goals.map(goal => ({
        ...goal,
        transactions: Array.isArray(goal.transactions)
          ? goal.transactions
          : (goal.deposits || []).map(deposit => ({
              ...deposit,
              type: "deposit"
            }))
      }));
    }
  } catch (error) {
    console.error("Failed to load Nexave data:", error);
  }

  return SEED_GOALS.map(goal => ({
    ...goal,
    transactions: (goal.deposits || []).map(deposit => ({
      ...deposit,
      type: "deposit"
    }))
  }));
}

function getSavingsStreak(goals) {
  const dates = [
    ...new Set(
      goals.flatMap(goal =>
        (goal.deposits || []).map(deposit => deposit.date)
      )
    )
  ]
    .map(date => new Date(`${date}T00:00:00`))
    .sort((a, b) => b - a);

  if (!dates.length) return 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const latest = dates[0];

  const daysSinceLatest = Math.floor(
    (today - latest) / (1000 * 60 * 60 * 24)
  );

  // A streak can remain active if the user has saved
  // within the last 7 days.
  if (daysSinceLatest > 7) return 0;

  let streak = 1;

  for (let i = 0; i < dates.length - 1; i++) {
    const difference = Math.round(
      (dates[i] - dates[i + 1]) /
      (1000 * 60 * 60 * 24)
    );

    if (difference <= 7) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
}


function getNextMilestone(goal) {
  const saved = totalSaved(goal);
  const target = Number(goal.target);

  const milestones = [25, 50, 75, 100];

  for (const percentage of milestones) {
    const amount = target * (percentage / 100);

    if (saved < amount) {
      return {
        percentage,
        amount,
        remaining: amount - saved
      };
    }
  }

  return {
    percentage: 100,
    amount: target,
    remaining: 0
  };
}

function progress(goal) {
  const target = Number(goal.target) || 0;
  if (target <= 0) return 0;

  const saved = totalSaved(goal);

  return Math.min(
    100,
    Math.max(
      0,
      Math.round((saved / target) * 100)
    )
  );
}

function formatDate(date) {
  if (!date) return "No deadline";
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric", month: "short", year: "numeric"
  }).format(new Date(`${date}T00:00:00`));
}

function NexaveLoader() {
  const pctEl = useRef(null);
  const statusEl = useRef(null);

  useEffect(() => {
    const messages = [
      "Securing your session",
      "Syncing your accounts",
      "Almost there"
    ];

    let p = 0;
    let msgIndex = 0;

    const progressTimer = setInterval(() => {
      p = (p + Math.random() * 9) % 100;

      if (pctEl.current) {
        pctEl.current.textContent = `${Math.floor(p)}%`;
      }
    }, 220);

    const messageTimer = setInterval(() => {
      msgIndex = (msgIndex + 1) % messages.length;

      if (statusEl.current) {
        statusEl.current.textContent = messages[msgIndex];
      }
    }, 2200);

    return () => {
      clearInterval(progressTimer);
      clearInterval(messageTimer);
    };
  }, []);

  return (
    <div id="savewise-loader">
      <div className="nexave-loader-stage">

        <img
          className="nexave-loader-logo"
          src="/nexave-logo.jpg"
          alt="Nexave"
        />

        <div
          className="nexave-loader-steps"
          aria-hidden="true"
        >
          <div className="nexave-loader-step"></div>
          <div className="nexave-loader-step"></div>
          <div className="nexave-loader-step"></div>
          <div className="nexave-loader-step"></div>
          <div className="nexave-loader-step"></div>
        </div>

        <div className="nexave-loader-status">
          <span
            className="nexave-loader-status-text"
            ref={statusEl}
          >
            Securing your session
          </span>

          <span className="nexave-loader-dot"></span>

          <span
            className="nexave-loader-pct"
            ref={pctEl}
          >
            0%
          </span>
        </div>

      </div>
    </div>
  );
}

function App() {
  const [appLoading, setAppLoading] = useState(true);
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        console.error("Restore Supabase session:", error);
        setAuthUser(null);
      } else {
        setAuthUser(data.session?.user || null);
      }

      setAuthLoading(false);
    }

    restoreSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUser(session?.user || null);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppLoading(false);
    }, 1200);

    return () => clearTimeout(timer);
  }, []);


 

  const [goals, setGoals] = useState([]);
  const [goalsLoading, setGoalsLoading] = useState(false);
  const [recommendedPlan, setRecommendedPlan] = useState(null);
  const [view, setView] = useState({ page: "dashboard", goalId: null });
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("deadline");
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState("");
  const [theme, setTheme] = useState(() => {
  return localStorage.getItem("savewise-theme") || "light";
});

  function handleAuthenticated(user) {
    setAuthUser(user);
  }

  useEffect(() => {
    if (!authUser) {
      setGoals([]);
      return;
    }

    let cancelled = false;

    async function loadGoalsFromApi() {
      setGoalsLoading(true);

      try {
        const data = await getGoals();

        if (cancelled) return;

        const apiGoals = await Promise.all(
          (data.goals || []).map(async goal => {
            const transactionData = await getApiTransactions(goal.id);

            const transactions = (transactionData.transactions || []).map(
              transaction => ({
                id: transaction.id,
                amount: Number(transaction.amount),
                note: transaction.note || "",
                date: transaction.transaction_date
                  ? transaction.transaction_date.slice(0, 10)
                  : todayISO(),
                type: transaction.type
              })
            );

            const deposits = transactions
              .filter(transaction => transaction.type === "deposit")
              .map(transaction => ({
                id: transaction.id,
                amount: transaction.amount,
                note: transaction.note,
                date: transaction.date
              }));

            return {
              id: goal.id,
              name: goal.name,
              target: Number(goal.target),
              deadline: goal.deadline
                ? goal.deadline.slice(0, 10)
                : null,
              deposits,
              transactions,
              balance: Number(goal.balance || 0)
            };
          })
        );

        if (cancelled) return;

        setGoals(apiGoals);
      } catch (error) {
        if (!cancelled) {
          console.error("Load goals:", error);
          setToast(error.message || "Failed to load your goals.");
          setGoals([]);
        }
      } finally {
        if (!cancelled) {
          setGoalsLoading(false);
        }
      }
    }

    loadGoalsFromApi();

    return () => {
      cancelled = true;
    };
  }, [authUser]);

  async function handleSignOut() {
    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        throw error;
      }

      setAuthUser(null);
      setView({ page: "dashboard", goalId: null });
    } catch (error) {
      console.error("Sign out:", error);
      setToast(error.message || "Failed to sign out.");
    }
  }
  useEffect(() => {
    const activeTheme = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = activeTheme;
    localStorage.setItem("savewise-theme", activeTheme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;

    async function loadRecurringPlans() {
      if (!goals.length) return;

      try {
        const results = await Promise.all(
          goals.map(async goal => {
            try {
              const data = await getRecurringPlan(goal.id);

              return {
                goalId: goal.id,
                plan: data.plan || null
              };
            } catch (error) {
              console.error(
                `Load recurring plan for ${goal.id}:`,
                error
              );

              return {
                goalId: goal.id,
                plan: null
              };
            }
          })
        );

        if (cancelled) return;

        setGoals(prev =>
          prev.map(goal => {
            const result = results.find(
              item => item.goalId === goal.id
            );

            if (!result) {
              return goal;
            }

            if (!result.plan) {
              if (!goal.recurringPlan) {
                return goal;
              }

              return {
                ...goal,
                recurringPlan: undefined
              };
            }

            const plan = result.plan;

            return {
              ...goal,
              recurringPlan: {
                id: plan.id,
                amount: Number(plan.amount),
                frequency: plan.frequency,
                startDate: plan.start_date
                  ? plan.start_date.slice(0, 10)
                  : null,
                status: plan.status
              }
            };
          })
        );
      } catch (error) {
        console.error("Load recurring plans:", error);
      }
    }

    loadRecurringPlans();

    return () => {
      cancelled = true;
    };
  }, [goals.length]);
  useEffect(() => {
    if (goals.length) localStorage.setItem("savewise-goals", JSON.stringify(goals));
  }, [goals]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);


  // Recurring contributions are currently managed by the API.
  // The frontend only displays the active schedule here.


  const totalSavings = goals.reduce((sum, g) => sum + totalSaved(g), 0);
  const activeGoals = goals.filter(g => !isComplete(g)).length;
  const completedGoals = goals.filter(isComplete).length;
const allDeposits = goals
  .flatMap(goal => goal.deposits || [])
  .sort((a, b) => new Date(a.date) - new Date(b.date));

const totalDepositCount = allDeposits.length;

const averageDeposit =
  totalDepositCount > 0
    ? totalSavings / totalDepositCount
    : 0;

const activeGoalData = goals
  .filter(g => !isComplete(g))
  .map(getGoalIntelligence);

const weeklySavingsRate =
  activeGoalData.length > 0
    ? activeGoalData.reduce(
        (sum, goal) => sum + goal.velocity,
        0
      )
    : 0;

const weeklyRequiredRate =
  activeGoalData.length > 0
    ? activeGoalData.reduce(
        (sum, goal) => sum + goal.required,
        0
      )
    : 0;

const onTrackGoals =
  activeGoalData.filter(
    g => g.health.status === "on-track"
  ).length;

const atRiskGoals =
  activeGoalData.filter(
    g => g.health.status === "at-risk"
  ).length;

const behindGoals =
  activeGoalData.filter(
    g => g.health.status === "behind"
  ).length;

  const visibleGoals = useMemo(() => {
    let result = [...goals];

    if (filter === "active") result = result.filter(g => !isComplete(g));
    if (filter === "completed") result = result.filter(isComplete);

    result.sort((a, b) => {
      if (sort === "deadline") return (a.deadline || "9999") .localeCompare(b.deadline || "9999");
      if (sort === "progress") return progress(b) - progress(a);
      if (sort === "amount") return totalSaved(b) - totalSaved(a);
      if (sort === "alphabetical") return a.name.localeCompare(b.name);
      return 0;
    });

    return result;
  }, [goals, filter, sort]);

  const months = useMemo(() => {
    const now = new Date();
    const result = [];
    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      result.push({
        key,
        label: new Intl.DateTimeFormat("en", { month: "short" }).format(date),
        value: goals.flatMap(g => g.deposits).filter(d => d.date.startsWith(key))
          .reduce((sum, d) => sum + Number(d.amount), 0)
      });
    }
    return result;
  }, [goals]);

  async function addGoal(data) {
    try {
      const result = await createGoal({
        name: data.name.trim(),
        target: Number(data.target),
        deadline: data.deadline || null
      });

      const goal = result.goal;

      const newGoal = {
        id: goal.id,
        name: goal.name,
        target: Number(goal.target),
        deadline: goal.deadline
          ? goal.deadline.slice(0, 10)
          : null,
        deposits: [],
        transactions: [],
        balance: 0
      };

      setGoals(prev => [newGoal, ...prev]);
      setModal(null);
      setToast("Goal created successfully.");
    } catch (error) {
      console.error("Create goal:", error);
      setToast(error.message || "Failed to create goal.");
    }
  }

  async function editGoal(data) {
    try {
      const result = await updateGoal(data.id, {
        name: data.name.trim(),
        target: Number(data.target),
        deadline: data.deadline || null
      });

      const goal = result.goal;

      setGoals(prev =>
        prev.map(g =>
          g.id === data.id
            ? {
                ...g,
                name: goal.name,
                target: Number(goal.target),
                deadline: goal.deadline
                  ? goal.deadline.slice(0, 10)
                  : null
              }
            : g
        )
      );

      setModal(null);
      setToast("Goal updated.");
    } catch (error) {
      console.error("Update goal:", error);
      setToast(error.message || "Failed to update goal.");
    }
  }

  async function deleteGoal(id) {
    const goal = goals.find(g => g.id === id);
    if (!goal) return;

    if (!confirm(`Delete "${goal.name}"? This will remove its deposit history.`)) {
      return;
    }

    try {
      await removeGoal(id);

      setGoals(prev => prev.filter(g => g.id !== id));

      if (view.goalId === id) {
        setView({ page: "dashboard", goalId: null });
      }

      setToast("Goal deleted.");
    } catch (error) {
      console.error("Delete goal:", error);
      setToast(error.message || "Failed to delete goal.");
    }
  }

  async function addWithdrawal(data) {
    try {
      const result = await createTransaction({
        goalId: data.goalId,
        type: "withdrawal",
        amount: Number(data.amount),
        note: data.note.trim(),
        date: todayISO()
      });

      const transaction = result.transaction;

      const normalizedTransaction = {
        id: transaction.id,
        amount: Number(transaction.amount),
        note: transaction.note || "",
        date: transaction.transaction_date
          ? transaction.transaction_date.slice(0, 10)
          : todayISO(),
        type: transaction.type
      };

      setGoals(prev =>
        prev.map(g =>
          g.id === data.goalId
            ? {
                ...g,
                transactions: [
                  ...(g.transactions || []),
                  normalizedTransaction
                ],
                balance:
                  Number(g.balance || 0) -
                  normalizedTransaction.amount
              }
            : g
        )
      );

      setModal(null);
      setToast("Withdrawal recorded.");
    } catch (error) {
      console.error("Add withdrawal:", error);
      setToast(error.message || "Failed to record withdrawal.");
    }
  }

  async function addDeposit(data) {
    try {
      const result = await createTransaction({
        goalId: data.goalId,
        type: "deposit",
        amount: Number(data.amount),
        note: data.note.trim(),
        date: todayISO()
      });

      if (!result?.success || !result.transaction) {
        throw new Error("Deposit was not created.");
      }

      const transactionData = await getApiTransactions(data.goalId);

      const transactions = (transactionData.transactions || []).map(
        transaction => ({
          id: transaction.id,
          amount: Number(transaction.amount),
          note: transaction.note || "",
          date: transaction.transaction_date
            ? transaction.transaction_date.slice(0, 10)
            : todayISO(),
          type: transaction.type
        })
      );

      const deposits = transactions
        .filter(transaction => transaction.type === "deposit")
        .map(transaction => ({
          id: transaction.id,
          amount: transaction.amount,
          note: transaction.note,
          date: transaction.date
        }));

      setGoals(prev =>
        prev.map(g =>
          g.id === data.goalId
            ? {
                ...g,
                transactions,
                deposits,
                balance: transactions.reduce(
                  (balance, transaction) =>
                    balance +
                    (transaction.type === "deposit"
                      ? transaction.amount
                      : -transaction.amount),
                  0
                )
              }
            : g
        )
      );

      setModal(null);
      setToast("Deposit added.");
    } catch (error) {
      console.error("Add deposit:", error);
      setToast(error.message || "Failed to add deposit.");
    }
  }

  async function saveRecurringPlan(data) {
    try {
      const result = await createRecurringPlan({
        goalId: data.goalId,
        amount: Number(data.amount),
        frequency: data.frequency,
        startDate: data.startDate,
        status: "active"
      });

      const plan = result.plan;

      setGoals(prev =>
        prev.map(g =>
          g.id === data.goalId
            ? {
                ...g,
                recurringPlan: {
                  id: plan.id,
                  amount: Number(plan.amount),
                  frequency: plan.frequency,
                  startDate: plan.start_date
                    ? plan.start_date.slice(0, 10)
                    : null,
                  status: plan.status
                }
              }
            : g
        )
      );

      setModal(null);
      setToast("Recurring savings schedule updated.");
    } catch (error) {
      console.error("Save recurring plan:", error);
      setToast(error.message || "Failed to update recurring savings.");
    }
  }

  async function toggleRecurringPlan(goalId) {
    const goal = goals.find(g => g.id === goalId);

    if (!goal?.recurringPlan?.id) {
      return;
    }

    try {
      const result = await toggleRecurringPlanApi(
        goal.recurringPlan.id
      );

      const plan = result.plan;

      setGoals(prev =>
        prev.map(g =>
          g.id === goalId
            ? {
                ...g,
                recurringPlan: {
                  ...g.recurringPlan,
                  status: plan.status
                }
              }
            : g
        )
      );

      setToast(
        plan.status === "active"
          ? "Recurring savings resumed."
          : "Recurring savings paused."
      );
    } catch (error) {
      console.error("Toggle recurring plan:", error);
      setToast(
        error.message || "Failed to update recurring savings."
      );
    }
  }

  const selectedGoal = goals.find(g => g.id === view.goalId);

  if (appLoading || authLoading) {
    return <NexaveLoader />;
  }

  if (!authUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setView({ page: "dashboard", goalId: null })} aria-label="Nexave home">
          <span className="brand-mark">S</span>
          <span>Nexave</span>
        </button>
    
         

        <nav className="top-actions" aria-label="Primary">
          <button
            className="desktop-nav-link"
            onClick={() => setView({ page: "dashboard", goalId: null })}
          >
            Home
          </button>

          <button
            className="desktop-nav-link"
            onClick={() => setView({ page: "goals", goalId: null })}
          >
            Goals
          </button>

          <button
            className="desktop-nav-link"
            onClick={() => setView({ page: "activity", goalId: null })}
          >
            Activity
          </button>

          <button
            className="ghost-btn"
            onClick={() => setModal({ type: "goal" })}
          >
            + New goal
          </button>
        

<button
  className="theme-toggle"
  onClick={() => setTheme(theme === "light" ? "dark" : "light")}
  aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
  title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
>
  {theme === "light" ? "☾" : "☀"}
</button> 
  
         <button
  className="avatar"
  type="button"
  onClick={() => setView({ page: "profile", goalId: null })}
  aria-label="Open your profile"
  title="Profile"
>
👤  
</button>
        </nav>
      </header>

      <main className="container">

        <section className="dashboard-hero" aria-label="Dashboard introduction">
  <div className="dashboard-hero-copy">
    <p className="kicker">YOUR SAVINGS JOURNEY</p>

    <h1>Make your money work toward something.</h1>

    <p className="subcopy">
      Set goals, build momentum, and keep every naira moving toward the future you want.
    </p>

    <div className="dashboard-hero-actions">
      <button
        className="primary-btn"
        onClick={() => setModal({ type: "goal" })}
      >
        <span>+</span> Create a goal
      </button>

      <button
        className="secondary-btn"
        onClick={() => {
          const goal = goals.find(g => !isComplete(g));

          if (goal) {
            setModal({
              type: "deposit",
              goalId: goal.id
            });
          } else {
            setModal({ type: "goal" });
          }
        }}
      >
        Add money
      </button>
    </div>
  </div>

  <div className="dashboard-hero-balance">
    <span>Total saved</span>
    <strong>{money(totalSavings)}</strong>
    <small>
      {activeGoals} active {activeGoals === 1 ? "goal" : "goals"}
    </small>
  </div>
</section>

        <section className="quick-actions" aria-label="Quick actions">

          <button
            className="quick-action"
            onClick={() => setModal({ type: "goal" })}
          >
            <span className="quick-action-icon blue">◎</span>
            <span>
              <strong>New goal</strong>
              <small>Create a target</small>
            </span>
          </button>

          <button
            className="quick-action"
            onClick={() => {
              const goal = goals.find(g => !isComplete(g));

              if (goal) {
                setModal({
                  type: "deposit",
                  goalId: goal.id
                });
              } else {
                setModal({ type: "goal" });
              }
            }}
          >
            <span className="quick-action-icon green">+</span>
            <span>
              <strong>Add money</strong>
              <small>Record savings</small>
            </span>
          </button>

          <button
            className="quick-action"
            onClick={() => {
              const goal = goals.find(g => !isComplete(g));

              if (goal) {
                setModal({
                  type: "recurring",
                  goalId: goal.id
                });
              } else {
                setToast("Create an active goal first.");
              }
            }}
          >
            <span className="quick-action-icon purple">↻</span>
            <span>
              <strong>Recurring</strong>
              <small>Automate savings</small>
            </span>
          </button>

          <button
            className="quick-action"
            onClick={() => setView({ page: "goals", goalId: null })}
          >
            <span className="quick-action-icon gold">▣</span>
            <span>
              <strong>My goals</strong>
              <small>View all targets</small>
            </span>
          </button>

        </section>

        {view.page === "dashboard" && (
          <>
            

            <section className="financial-overview" aria-label="Financial overview">
              <div className="financial-overview-main">
                <div className="financial-overview-heading">
                  <div>
                    <p className="kicker">YOUR SAVINGS</p>
                    <h2>Total savings</h2>
                  </div>

                  <span className="financial-overview-icon">↗</span>
                </div>

                <strong className="financial-overview-total">
                  {money(totalSavings)}
                </strong>

                <div className="financial-overview-meta">
                  <span>
                    {totalDepositCount} contribution
                    {totalDepositCount === 1 ? "" : "s"}
                  </span>

                  <span>
                    Avg. {money(averageDeposit)}
                  </span>
                </div>
              </div>

              <div className="financial-overview-stats">
                <div className="financial-mini-stat">
                  <span className="financial-mini-icon blue">◎</span>
                  <div>
                    <small>ACTIVE GOALS</small>
                    <strong>{activeGoals}</strong>
                  </div>
                </div>

                <div className="financial-mini-stat">
                  <span className="financial-mini-icon gold">✓</span>
                  <div>
                    <small>COMPLETED</small>
                    <strong>{completedGoals}</strong>
                  </div>
                </div>

                <div className="financial-mini-stat">
                  <span className="financial-mini-icon green">↗</span>
                  <div>
                    <small>WEEKLY SAVING</small>
                    <strong>{money(weeklySavingsRate)}</strong>
                  </div>
                </div>

                <div className="financial-mini-stat">
                  <span className="financial-mini-icon purple">◉</span>
                  <div>
                    <small>ON TRACK</small>
                    <strong>{onTrackGoals}</strong>
                  </div>
                </div>
              </div>
            </section>

            <section className="chart-card" aria-labelledby="chart-title">
              <div className="section-heading">
                <div>
                  <p className="kicker">SAVING ACTIVITY</p>
                  <h2 id="chart-title">Monthly deposits</h2>
                </div>
                <span className="muted">Last 6 months</span>
              </div>
              <BarChart months={months} />
            </section>
<SavingsIntelligence
  goals={goals}
  totalSavings={totalSavings}
  streak={getSavingsStreak(goals)}
  onUseRecommendedPlan={(goal, amount) => {
    setRecommendedPlan({
      goalId: goal.id,
      amount
    });

    setView({
      page: "goal",
      goalId: goal.id
    });
  }}
/>

<SmartInvestment
  goals={goals}
  totalSavings={totalSavings}
  activeGoals={activeGoals}
/>

          </>
        )}


        {view.page === "goals" && (
          <section className="goals-section goals-page" aria-labelledby="goals-title">
            <div className="section-heading goals-heading">
              <div>
                <p className="kicker">YOUR GOALS</p>
                <h1 id="goals-title">Savings goals</h1>
                <p className="subcopy">Track and manage everything you're saving for.</p>
              </div>

              <div className="filters">
                <label>
                  <span className="sr-only">Filter goals</span>
                  <select value={filter} onChange={e => setFilter(e.target.value)}>
                    <option value="all">All goals</option>
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                  </select>
                </label>

                <label>
                  <span className="sr-only">Sort goals</span>
                  <select value={sort} onChange={e => setSort(e.target.value)}>
                    <option value="deadline">Deadline</option>
                    <option value="progress">Progress</option>
                    <option value="amount">Amount saved</option>
                    <option value="alphabetical">Alphabetical</option>
                  </select>
                </label>
              </div>
            </div>

            {visibleGoals.length === 0 ? (
              <EmptyState
                onCreate={() => setModal({ type: "goal" })}
                completed={filter === "completed"}
              />
            ) : (
              <div className="goal-grid">
                {visibleGoals.map(goal => (
                  <GoalCard
                    key={goal.id}
                    goal={goal}
                    onOpen={() => setView({ page: "goal", goalId: goal.id })}
                    onDeposit={() => setModal({ type: "deposit", goalId: goal.id })}
                    onEdit={() => setModal({ type: "edit", goal })}
                    onDelete={() => deleteGoal(goal.id)}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {view.page === "activity" && (
          <section className="activity-page">
            <div className="section-heading">
              <div>
                <p className="kicker">YOUR ACTIVITY</p>
                <h1>Savings activity</h1>
                <p className="subcopy">
                  See your recent deposits and savings progress.
                </p>
              </div>
            </div>

            <section className="card activity-card">
              <div className="history">
                {allDeposits.length === 0 ? (
                  <div className="empty-history">
                    No savings activity yet.
                  </div>
                ) : (
                  [...allDeposits]
                    .reverse()
                    .map((deposit, index) => (
                      <div
                        className="history-row"
                        key={`${deposit.id || deposit.date}-${index}`}
                      >
                        <div className="history-icon">↗</div>

                        <div className="history-copy">
                          <strong>{deposit.goalName || "Savings deposit"}</strong>
                          <span>
                            {deposit.goalName
                              ? `Added to ${deposit.goalName}`
                              : "Savings contribution"}
                          </span>
                        </div>

                        <div>
                          <strong>{money(Number(deposit.amount || 0))}</strong>
                          <time>
                            {deposit.date
                              ? formatDate(deposit.date)
                              : ""}
                          </time>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </section>
          </section>
        )}

        {view.page === "profile" && (
          <section className="profile-page">

            <div className="profile-page-header">
              <div>
                <p className="kicker">ACCOUNT</p>
                <h1>My account</h1>
                <p className="subcopy">
                  Manage your Nexave preferences and investor profile.
                </p>
              </div>
            </div>

            <section className="investor-profile-entry card">
              <div className="investor-profile-entry-icon">
                ◈
              </div>

              <div className="investor-profile-entry-copy">
                <p className="kicker">INVESTOR PROFILE</p>

                <h2>Build your investment suitability profile</h2>

                <p>
                  Tell Nexave about your financial position, investment
                  experience, goals, time horizon, liquidity needs and
                  comfort with investment losses.
                </p>

                <small>
                  Your assessment helps Nexave determine what level of
                  investment risk may be suitable for you.
                </small>
              </div>

              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  setView({ page: "dashboard", goalId: null });

                  setTimeout(() => {
                    const button = document.querySelector(
                      ".smart-investment-profile-action button"
                    );

                    if (button) {
                      button.click();
                    }
                  }, 100);
                }}
              >
                Build investor profile
              </button>
            </section>

            <section className="profile-identity card">
              <div className="profile-avatar-wrap">
                <div className="profile-avatar-large">L</div>
                <span className="profile-online-dot" aria-label="Account active"></span>
              </div>

              <div className="profile-identity-copy">
                <span className="profile-account-label">PERSONAL ACCOUNT</span>
                <strong>Nexave User</strong>
                <span className="profile-account-status">
                  <i></i>
                  Saving journey active
                </span>
              </div>

              <button
                type="button"
                className="profile-edit-btn"
                onClick={() => setToast("Profile editing coming soon.")}
              >
                <span>✎</span>
                Edit
              </button>
            </section>

            <section className="profile-snapshot">
              <div className="profile-snapshot-card">
                <span className="profile-snapshot-icon green">↗</span>
                <div>
                  <small>TOTAL SAVED</small>
                  <strong>{money(totalSavings)}</strong>
                </div>
              </div>

              <div className="profile-snapshot-card">
                <span className="profile-snapshot-icon blue">◎</span>
                <div>
                  <small>ACTIVE GOALS</small>
                  <strong>{activeGoals}</strong>
                </div>
              </div>

              <div className="profile-snapshot-card">
                <span className="profile-snapshot-icon gold">✓</span>
                <div>
                  <small>COMPLETED</small>
                  <strong>{completedGoals}</strong>
                </div>
              </div>
            </section>

            <section className="profile-group">
              <h2>General</h2>

              <div className="profile-menu card">

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() =>
                    setTheme(theme === "light" ? "dark" : "light")
                  }
                >
                  <span className="profile-menu-icon green">◐</span>

                  <span className="profile-menu-copy">
                    <strong>Appearance</strong>
                    <small>
                      {theme === "light"
                        ? "Light mode"
                        : "Dark mode"}
                    </small>
                  </span>

                  <span className="profile-menu-value">
                    {theme === "light" ? "Light" : "Dark"}
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => setView({ page: "goals", goalId: null })}
                >
                  <span className="profile-menu-icon blue">◎</span>

                  <span className="profile-menu-copy">
                    <strong>My goals</strong>
                    <small>
                      {goals.length} {goals.length === 1 ? "goal" : "goals"} in Nexave
                    </small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => setToast("Notification settings coming soon.")}
                >
                  <span className="profile-menu-icon purple">♢</span>

                  <span className="profile-menu-copy">
                    <strong>Notifications</strong>
                    <small>Manage savings reminders</small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => setToast("Savings preferences coming soon.")}
                >
                  <span className="profile-menu-icon gold">✦</span>

                  <span className="profile-menu-copy">
                    <strong>Savings preferences</strong>
                    <small>Customize your saving experience</small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    const data = localStorage.getItem("savewise-goals") || "[]";
                    navigator.clipboard?.writeText(data);
                    setToast("Nexave data copied to clipboard.");
                  }}
                >
                  <span className="profile-menu-icon silver">⌁</span>

                  <span className="profile-menu-copy">
                    <strong>Privacy & data</strong>
                    <small>Manage your local Nexave data</small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

              </div>
            </section>

            <section className="profile-group">
              <h2>Support</h2>

              <div className="profile-menu card">

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => setToast("Help centre coming soon.")}
                >
                  <span className="profile-menu-icon blue">?</span>

                  <span className="profile-menu-copy">
                    <strong>Help & FAQs</strong>
                    <small>Get answers about Nexave</small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => {
                    window.location.href =
                      "mailto:feedback@nexave.app?subject=Nexave%20feedback";
                  }}
                >
                  <span className="profile-menu-icon green">♡</span>

                  <span className="profile-menu-copy">
                    <strong>Send feedback</strong>
                    <small>Tell us what we can improve</small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-item"
                  onClick={() => setToast("Privacy policy coming soon.")}
                >
                  <span className="profile-menu-icon silver">◌</span>

                  <span className="profile-menu-copy">
                    <strong>Privacy policy</strong>
                    <small>How Nexave handles your data</small>
                  </span>

                  <span className="profile-chevron">›</span>
                </button>

              </div>
            </section>

            <section className="profile-danger card">
              <div>
                <strong>Sign out</strong>
                <span>Sign out of this Nexave session.</span>
              </div>

              <button
                type="button"
                className="danger-btn"
                onClick={handleSignOut}
              >
                Sign out
              </button>
            </section>

            <p className="profile-version">
              Nexave · Your money. Your plan. Your future.
            </p>

          </section>
        )}

        {view.page === "goal" && selectedGoal && (
          <GoalDetails
            goal={selectedGoal}
            recommendedPlan={recommendedPlan}
            onRecommendationUsed={() => setRecommendedPlan(null)}
            onBack={() => setView({ page: "dashboard", goalId: null })}
            onDeposit={() => setModal({ type: "deposit", goalId: selectedGoal.id })}
            onWithdraw={() => setModal({ type: "withdrawal", goalId: selectedGoal.id })}
            onRecurring={() => setModal({ type: "recurring", goalId: selectedGoal.id })}
            onToggleRecurring={() => toggleRecurringPlan(selectedGoal.id)}
            onEdit={() => setModal({ type: "edit", goal: selectedGoal })}
            onDelete={() => deleteGoal(selectedGoal.id)}
          />
        )}
      </main>


      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">

        <button
          className={view.page === "dashboard" ? "active" : ""}
          onClick={() => setView({ page: "dashboard", goalId: null })}
        >
          <span>⌂</span>
          <small>Home</small>
        </button>

        <button
          className={view.page === "goals" ? "active" : ""}
          onClick={() => setView({ page: "goals", goalId: null })}
        >
          <span>◎</span>
          <small>Goals</small>
        </button>

        <button
          className="nav-add-button"
          onClick={() => {
            const goal = goals.find(g => !isComplete(g));

            if (goal) {
              setModal({
                type: "deposit",
                goalId: goal.id
              });
            } else {
              setModal({ type: "goal" });
            }
          }}
        >
          <span>＋</span>
        </button>

        <button
          className={view.page === "activity" ? "active" : ""}
          onClick={() => setView({ page: "activity", goalId: null })}
        >
          <span>↗</span>
          <small>Activity</small>
        </button>

        <button
          className={view.page === "profile" ? "active" : ""}
          onClick={() => setView({ page: "profile", goalId: null })}
        >
          <span>◯</span>
          <small>Profile</small>
        </button>

      </nav>

      <footer className="footer">Nexave · A simple savings tracker</footer>

      {modal?.type === "goal" && <GoalModal onClose={() => setModal(null)} onSubmit={addGoal} />}
      {modal?.type === "edit" && <GoalModal initial={modal.goal} onClose={() => setModal(null)} onSubmit={editGoal} />}
      {modal?.type === "deposit" && <DepositModal goal={goals.find(g => g.id === modal.goalId)} onClose={() => setModal(null)} onSubmit={addDeposit} />}
      {modal?.type === "withdrawal" && <WithdrawalModal goal={goals.find(g => g.id === modal.goalId)} onClose={() => setModal(null)} onSubmit={addWithdrawal} />}
      {modal?.type === "recurring" && (
        <RecurringDepositModal
          goal={goals.find(g => g.id === modal.goalId)}
          onClose={() => setModal(null)}
          onSubmit={saveRecurringPlan}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function RecurringDepositModal({ goal, onClose, onSubmit }) {
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState("weekly");
  const [startDate, setStartDate] = useState(todayISO());
  const [error, setError] = useState("");

  if (!goal) return null;

  function submit(e) {
    e.preventDefault();

    const value = Number(amount);

    if (!value || value <= 0) {
      setError("Enter a recurring amount greater than 0.");
      return;
    }

    if (!startDate) {
      setError("Choose a start date.");
      return;
    }

    if (startDate < todayISO()) {
      setError("Start date cannot be in the past.");
      return;
    }

    onSubmit({
      goalId: goal.id,
      amount: value,
      frequency,
      startDate
    });
  }

  return (
    <Modal title={`Schedule savings for ${goal.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>

        <div className="deposit-context">
          <span>Current savings</span>
          <strong>
            {money(totalSaved(goal))}
            <small> of {money(goal.target)}</small>
          </strong>
        </div>

        <Field label="Contribution amount" error={error}>
          <div className="money-input">
            <span>₦</span>
            <input
              autoFocus
              type="number"
              min="1"
              step="500"
              inputMode="decimal"
              value={amount}
              onChange={e => {
                setAmount(e.target.value);
                setError("");
              }}
              placeholder="25,000"
            />
          </div>
        </Field>

        <Field label="Frequency">
          <select
            value={frequency}
            onChange={e => setFrequency(e.target.value)}
          >
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
          </select>
        </Field>

        <Field label="Start date">
          <input
            type="date"
            min={todayISO()}
            value={startDate}
            onChange={e => {
              setStartDate(e.target.value);
              setError("");
            }}
          />
        </Field>

        <div className="modal-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={onClose}
          >
            Cancel
          </button>

          <button className="primary-btn">
            Schedule savings
          </button>
        </div>

      </form>
    </Modal>
  );
}

function Stat({ title, value, icon }) {
  return (
    <article className="stat-card">
      <div className="stat-icon">{icon}</div>
      <div>
        <p>{title}</p>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function BarChart({ months }) {
  const max = Math.max(...months.map(m => m.value), 1);
  return (
    <div className="chart" role="img" aria-label="Bar chart showing monthly deposit activity">
      <div className="chart-y">
        <span>{money(max)}</span>
        <span>{money(max / 2)}</span>
        <span>₦0</span>
      </div>
      <div className="bars">
        {months.map(month => (
          <div className="bar-column" key={month.key}>
            <div className="bar-wrap">
              <div
                className="bar"
                style={{ height: `${Math.max(5, (month.value / max) * 100)}%` }}
                title={`${month.label}: ${money(month.value)}`}
              />
            </div>
            <span>{month.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function GoalCard({ goal, onOpen, onDeposit, onEdit, onDelete }) {
  const saved = totalSaved(goal);
const pct = progress(goal);
const complete = isComplete(goal);

const intelligence = getGoalIntelligence(goal);
const milestone = getNextMilestone(goal);

  return (
    <article className={`goal-card ${complete ? "complete" : ""}`}>
      <div className="goal-top">
        <div className="goal-symbol">{complete ? "✓" : "◎"}</div>

         {!complete && (
         <span className={`health-badge ${intelligence.health.status}`}>
    <span>{intelligence.health.icon}</span>
    {intelligence.health.label}
  </span>
)}

        <div className="goal-menu">
          <button className="icon-btn" onClick={onEdit} aria-label={`Edit ${goal.name}`}>✎</button>
          <button className="icon-btn danger" onClick={onDelete} aria-label={`Delete ${goal.name}`}>×</button>
        </div>
      </div>

      <button className="goal-main" onClick={onOpen}>
        <span className="goal-name">{goal.name}</span>
        <span className="goal-percent">{pct}%</span>
        <span className="progress-track" aria-label={`${pct}% saved`}>
          <span className="progress-fill" style={{ width: `${pct}%` }} />
        </span>
        <span className="amount-row">
          <strong>{money(saved)}</strong>
          <span>of {money(goal.target)}</span>
        </span>
 <span className="deadline">
  {complete
    ? "Goal completed"
    : goal.deadline
      ? `Due ${formatDate(goal.deadline)}`
      : "No deadline"}
</span>

{!complete && (
  <span className="milestone-text">
    Next milestone: {milestone.percentage}% · {money(milestone.remaining)} to go
  </span>
)}       

</button>

      <div className="goal-footer">
        <span>{goal.deposits.length} deposit{goal.deposits.length === 1 ? "" : "s"}</span>
        {!complete && <button className="small-btn" onClick={onDeposit}>+ Add deposit</button>}
      </div>
    </article>
  );
}

function GoalDetails({
  goal,
  recommendedPlan,
  onRecommendationUsed,
  onBack,
  onDeposit,
  onWithdraw,
  onRecurring,
  onToggleRecurring,
  onEdit,
  onDelete
}) {
  const saved = totalSaved(goal);
  const pct = progress(goal);
  const remaining = Math.max(0, goal.target - saved);
  const complete = isComplete(goal);

  const transactions = getTransactions(goal);
  const withdrawals = getWithdrawals(goal);
  const balance = totalBalance(goal);
  const recurringPlan = goal.recurringPlan;

  console.log("SAVEWISE RECURRING PLAN:", {
    goalId: goal.id,
    goalName: goal.name,
    recurringPlan
  });

  const getNextRecurringDate = () => {
    if (!recurringPlan?.startDate) return null;

    const start = new Date(`${recurringPlan.startDate}T00:00:00`);
    const today = new Date(`${todayISO()}T00:00:00`);

    if (start >= today) return recurringPlan.startDate;

    const next = new Date(start);

    while (next < today) {
      if (recurringPlan.frequency === "monthly") {
        next.setMonth(next.getMonth() + 1);
      } else {
        next.setDate(next.getDate() + 7);
      }
    }

    return next.toISOString().slice(0, 10);
  };

  const nextRecurringDate = getNextRecurringDate();

  return (
    <section className={`details-page ${complete ? "details-complete" : ""}`}>
      <button className="back-btn" onClick={onBack}>← Back to goals</button>

      <div className="transaction-summary">
        <div className="transaction-stat">
          <span>Saved</span>
          <strong>{money(saved)}</strong>
        </div>

        <div className="transaction-stat">
          <span>Withdrawn</span>
          <strong>{money(
            withdrawals.reduce(
              (sum, transaction) => sum + Number(transaction.amount || 0),
              0
            )
          )}</strong>
        </div>

        <div className="transaction-stat">
          <span>Current balance</span>
          <strong>{money(balance)}</strong>
        </div>

        <div className="transaction-stat">
          <span>Transactions</span>
          <strong>{transactions.length}</strong>
        </div>
      </div>

      {recurringPlan && (
        <section className="recurring-plan-card">
          <div className="recurring-plan-header">
            <div>
              <p className="kicker">RECURRING SAVINGS</p>
              <h2>Your savings schedule</h2>
            </div>

            <span className="recurring-status">
              <span className="recurring-status-dot"></span>
              {recurringPlan.status === "active" ? "Active" : "Paused"}
            </span>
          </div>

          <div className="recurring-plan-content">
            <div className="recurring-plan-amount">
              <span>Contribution</span>
              <strong>
                {money(recurringPlan.amount)}
                <small>
                  /{recurringPlan.frequency === "monthly" ? "month" : "week"}
                </small>
              </strong>
            </div>

            <div className="recurring-plan-next">
              <span>Next contribution</span>
              <strong>
                {nextRecurringDate
                  ? formatDate(nextRecurringDate)
                  : "Not scheduled"}
              </strong>
            </div>

            <div className="recurring-plan-frequency">
              <span>Frequency</span>
              <strong>
                {recurringPlan.frequency === "monthly"
                  ? "Monthly"
                  : "Weekly"}
              </strong>
            </div>
          </div>

          <div className="recurring-plan-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={onToggleRecurring}
            >
              {recurringPlan.status === "active" ? "Pause" : "Resume"}
            </button>

            <button
              type="button"
              className="secondary-btn"
              onClick={onRecurring}
            >
              Edit schedule
            </button>
          </div>
        </section>
      )}

      <div className="details-hero">
        <div>
          <p className="kicker">{complete ? "GOAL COMPLETED" : "SAVINGS GOAL"}</p>
          <h1>{goal.name}</h1>
          <p className="subcopy">{goal.deadline ? `Deadline: ${formatDate(goal.deadline)}` : "No deadline set"}</p>
        </div>
        <div className="detail-actions goal-actions">

          {!complete && (
            <>
              <button
                type="button"
                className="goal-action deposit-action"
                onClick={onDeposit}
              >
                <span className="goal-action-icon">＋</span>
                <span className="goal-action-text">
                  <strong>Add money</strong>
                  <small>Record deposit</small>
                </span>
              </button>

              <button
                type="button"
                className="goal-action withdraw-action"
                onClick={onWithdraw}
              >
                <span className="goal-action-icon">↗</span>
                <span className="goal-action-text">
                  <strong>Withdraw</strong>
                  <small>Take money out</small>
                </span>
              </button>

              <button
                type="button"
                className="goal-action recurring-action"
                onClick={onRecurring}
              >
                <span className="goal-action-icon">↻</span>
                <span className="goal-action-text">
                  <strong>Recurring</strong>
                  <small>Schedule savings</small>
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            className="goal-action edit-action"
            onClick={onEdit}
          >
            <span className="goal-action-icon">✎</span>
            <span className="goal-action-text">
              <strong>Edit</strong>
              <small>Change goal</small>
            </span>
          </button>

          <button
            type="button"
            className="goal-action delete-action"
            onClick={onDelete}
          >
            <span className="goal-action-icon">×</span>
            <span className="goal-action-text">
              <strong>Delete</strong>
              <small>Remove goal</small>
            </span>
          </button>

        </div>
      </div>
    
          {!complete && (
  <>
    <PlanSimulator
      goal={goal}
      recommendedPlan={recommendedPlan}
      onRecommendationUsed={onRecommendationUsed}
    />
    <GoalScenarioPlanner goal={goal} />
  </>
)}

      {complete ? (
        <div className="completion-panel">
          <div className="completion-icon">✓</div>
          <p className="kicker">YOU DID IT</p>
          <h2>{money(saved)} saved</h2>
          <p>This goal reached 100%. Take a moment to celebrate the progress.</p>
        </div>
      ) : (
        <div className="detail-grid">
          <div className="detail-progress card">
            <div className="circle-progress" style={{ "--progress": `${pct * 3.6}deg` }}>
              <div>
                <strong>{pct}%</strong>
                <span>saved</span>
              </div>
            </div>
            <div>
              <p className="muted">Remaining</p>
              <h2>{money(remaining)}</h2>
              <p className="muted">Target: {money(goal.target)}</p>
            </div>
          </div>

          <div className="card">
            <div className="section-heading">
              <div>
                <p className="kicker">ACTIVITY</p>
                <h2>Deposit history</h2>
              </div>
            </div>
            <DepositHistory deposits={goal.deposits} transactions={transactions} />
          </div>
        </div>
      )}

      {complete && (
        <div className="card">
          <div className="section-heading">
            <div>
              <p className="kicker">ACTIVITY</p>
              <h2>Deposit history</h2>
            </div>
          </div>
          <DepositHistory deposits={goal.deposits} transactions={transactions} />
        </div>
      )}
    </section>
  );
}

function DepositHistory({ deposits = [], transactions = [] }) {
  const history = transactions.length
    ? transactions
    : deposits.map(deposit => ({
        ...deposit,
        type: "deposit"
      }));

  const ordered = [...history].sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  if (!ordered.length) {
    return (
      <div className="empty-history">
        No transactions yet. Add a deposit to get started.
      </div>
    );
  }

  return (
    <div className="history">
      {ordered.map(transaction => {
        const withdrawal = transaction.type === "withdrawal";

        return (
          <div
            className={`history-row ${withdrawal ? "withdrawal-row" : "deposit-row"}`}
            key={transaction.id}
          >
            <div className="history-icon">
              {withdrawal ? "−" : "+"}
            </div>

            <div className="history-copy">
              <strong>
                {withdrawal ? "−" : "+"}
                {money(transaction.amount)}
              </strong>

              <span>
                {transaction.note ||
                  (withdrawal
                    ? "Withdrawal"
                    : "Savings deposit")}
              </span>
            </div>

            <div className="history-meta">
              <span>
                {withdrawal ? "Withdrawal" : "Deposit"}
              </span>
              <time dateTime={transaction.date}>
                {formatDate(transaction.date)}
              </time>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EmptyState({ onCreate, completed }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{completed ? "✓" : "+"}</div>
      <h3>{completed ? "No completed goals yet" : "No goals here yet"}</h3>
      <p>{completed ? "Keep saving and your first completed goal will appear here." : "Create a goal and turn a plan into something measurable."}</p>
      {!completed && <button className="primary-btn" onClick={onCreate}>Create your first goal</button>}
    </div>
  );
}

function Field({ label, error, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

function GoalModal({ initial, onClose, onSubmit }) {
  const [name, setName] = useState(initial?.name || "");
  const [target, setTarget] = useState(initial?.target || "");
  const [deadline, setDeadline] = useState(initial?.deadline || "");
  const [errors, setErrors] = useState({});

  function submit(e) {
    e.preventDefault();
    const next = {};
    if (!name.trim()) next.name = "Goal name is required.";
    if (!target || Number(target) <= 0) next.target = "Enter a target amount greater than 0.";
    if (deadline && deadline < todayISO()) next.deadline = "Deadline cannot be in the past.";
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit({ id: initial?.id, name, target, deadline });
  }

  return (
    <Modal title={initial ? "Edit goal" : "Create a new goal"} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <Field label="Goal name" error={errors.name}>
          <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Emergency fund" aria-invalid={!!errors.name} />
        </Field>
        <Field label="Target amount" error={errors.target}>
          <div className="money-input"><span>₦</span><input inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} placeholder="1,000,000" aria-invalid={!!errors.target} /></div>
        </Field>
        <Field label="Deadline (optional)" error={errors.deadline}>
          <input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} aria-invalid={!!errors.deadline} />
        </Field>
        <div className="modal-actions">
          <button type="button" className="secondary-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn">{initial ? "Save changes" : "Create goal"}</button>
        </div>
      </form>
    </Modal>
  );
}

function WithdrawalModal({ goal, onClose, onSubmit }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  if (!goal) return null;

  const balance = totalBalance(goal);

  function submit(e) {
    e.preventDefault();

    const value = Number(amount);

    if (!amount || value <= 0) {
      setError("Enter a withdrawal amount greater than 0.");
      return;
    }

    if (value > balance) {
      setError(`Withdrawal cannot exceed your current balance of ${money(balance)}.`);
      return;
    }

    onSubmit({
      goalId: goal.id,
      amount: value,
      note
    });
  }

  return (
    <Modal title={`Withdraw from ${goal.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="deposit-context">
          <span>Available balance</span>
          <strong>{money(balance)}</strong>
        </div>

        <Field label="Withdrawal amount" error={error}>
          <div className="money-input">
            <span>₦</span>
            <input
              autoFocus
              inputMode="decimal"
              value={amount}
              onChange={e => {
                setAmount(e.target.value);
                setError("");
              }}
              placeholder="50,000"
            />
          </div>
        </Field>

        <Field label="Note (optional)">
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="e.g. Emergency expense"
          />
        </Field>

        <div className="modal-actions">
          <button
            type="button"
            className="secondary-btn"
            onClick={onClose}
          >
            Cancel
          </button>

          <button className="danger-btn">
            Withdraw
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DepositModal({ goal, onClose, onSubmit }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  console.log("DepositModal render:", goal);

  if (!goal) return null;

  function submit(e) {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) {
      setError("Enter a deposit amount greater than 0.");
      return;
    }
    if (Number(amount) > Math.max(0, goal.target - totalSaved(goal))) {
      setError(`Deposit cannot exceed the remaining ${money(goal.target - totalSaved(goal))}.`);
      return;
    }
    onSubmit({ goalId: goal.id, amount, note });
  }

  return (
    <Modal title={`Add to ${goal.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="deposit-context">
          <span>Current savings</span>
          <strong>{money(totalSaved(goal))} <small>of {money(goal.target)}</small></strong>
        </div>
        <Field label="Deposit amount" error={error}>
          <div className="money-input"><span>₦</span><input autoFocus inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setError(""); }} placeholder="50,000" /></div>
        </Field>
        <Field label="Note (optional)">
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Monthly savings" />
        </Field>
        <div className="modal-actions">
          <button type="button" className="secondary-btn" onClick={onClose}>Cancel</button>
          <button className="primary-btn">Add deposit</button>
        </div>
      </form>
    </Modal>
  );
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const close = e => e.key === "Escape" && onClose();
    document.addEventListener("keydown", close);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", close);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-btn close-btn" onClick={onClose} aria-label="Close dialog">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function SavingsIntelligence({ goals, totalSavings, streak, onUseRecommendedPlan }) {
  const activeGoals = goals.filter(goal => !isComplete(goal));

  const intelligence = activeGoals.map(goal => ({
    goal,
    data: getGoalIntelligence(goal)
  }));

  const onTrack = intelligence.filter(
    item => item.data.health.status === "on-track"
  ).length;

  const atRisk = intelligence.filter(
    item => item.data.health.status === "at-risk"
  ).length;

  const behind = intelligence.filter(
    item => item.data.health.status === "behind"
  ).length;

  const weeklyRate =
    intelligence.length > 0
      ? intelligence.reduce(
          (sum, item) => sum + item.data.velocity,
          0
        )
      : 0;

  const weeklyRequired =
    intelligence.length > 0
      ? intelligence.reduce(
          (sum, item) => sum + item.data.required,
          0
        )
      : 0;

  const recommendedItem = intelligence
    .map(item => ({
      ...item,
      recommended: Math.round(
        getRecommendedWeeklySavings(item.goal)
      )
    }))
    .sort(
      (a, b) => b.recommended - a.recommended
    )[0];


  const strongestGoal = [...intelligence]
    .sort((a, b) => b.data.health.status === "on-track" ? 1 : -1)[0];

  const nextMilestone = [...intelligence]
    .sort((a, b) => a.data.remaining - b.data.remaining)[0];

  return (
    <section
      className="intelligence"
      aria-labelledby="intelligence-title"
    >
      <div className="intelligence-header">
        <div>
          <p className="kicker">SMART SAVING</p>
          <h2 id="intelligence-title">
            Savings intelligence
          </h2>
          <p className="muted">
            A quick look at how your savings are progressing.
          </p>
        </div>

        <div className="intelligence-badge">
          ✦ Smart insights
        </div>
      </div>

      <div className="intelligence-grid">

<article className="intel-card streak-card">
  <div className="intel-icon streak-icon">
    🔥
  </div>

  <div>
    <p className="intel-label">
      SAVINGS STREAK
    </p>

    <strong>
      {streak}
      <span>
        {streak === 1 ? " saving period" : " saving periods"}
      </span>
    </strong>

    <p>
      {streak > 0
        ? "Keep the momentum going."
        : "Make a deposit to start your streak."}
    </p>
  </div>
</article>

        <article className="intel-card intel-main">
          <div className="intel-icon">↗</div>

          <div>
            <p className="intel-label">
              SAVING VELOCITY
            </p>

            <strong>
              {money(weeklyRate)}
              <span>/week</span>
            </strong>

            <p>
              Your current average saving pace.
            </p>
          </div>
        </article>


        <article className="intel-card">
          <div className="intel-icon purple">◎</div>

          <div>
            <p className="intel-label">
              GOAL HEALTH
            </p>

            <strong>
              {onTrack}
              <span> on track</span>
            </strong>

            <p>
              {atRisk > 0
                ? `${atRisk} goal${atRisk === 1 ? "" : "s"} at risk`
                : behind > 0
                  ? `${behind} goal${behind === 1 ? "" : "s"} behind`
                  : "Everything looks healthy."}
            </p>
          </div>
        </article>


        <article className="intel-card">
          <div className="intel-icon yellow">₦</div>

          <div>
            <p className="intel-label">
              WEEKLY TARGET
            </p>

            <strong>
              {money(weeklyRequired)}
              <span>/week</span>
            </strong>

            <p>
              Needed to stay on schedule.
            </p>
          </div>
        </article>

      </div>


      {recommendedItem && (
        <div className="smart-recommendation">
          <div className="smart-recommendation-content">
            <p className="intel-label">
              🧠 RECOMMENDED PLAN
            </p>

            <h3>
              Save {money(recommendedItem.recommended)}
              <span>/week</span>
            </h3>

            <p>
              You're currently saving{" "}
              <strong>
                {money(recommendedItem.data.velocity)}/week
              </strong>.
              {" "}
              Increasing your weekly savings could help{" "}
              <strong>{recommendedItem.goal.name}</strong>
              {" "}reach its target sooner.
            </p>
          </div>

          <div className="smart-recommendation-action">
            <button
              type="button"
              className="recommendation-btn"
              onClick={() => {
                onUseRecommendedPlan(
                  recommendedItem.goal,
                  recommendedItem.recommended
                );
              }}
            >
              <span className="recommendation-btn-icon">↗</span>
              <span>
                <strong>Use recommended plan</strong>
                <small>
                  Set {money(recommendedItem.recommended)}/week
                </small>
              </span>
            </button>
          </div>
        </div>
      )}

      {nextMilestone && (
        <div className="milestone">
          <div className="milestone-icon">
            ★
          </div>

          <div className="milestone-content">
            <p className="intel-label">
              NEXT MILESTONE
            </p>

            <strong>
              {nextMilestone.goal.name}
            </strong>

            <span>
              {money(nextMilestone.data.remaining)} remaining
            </span>
          </div>

          <div className="milestone-progress">
            <div className="progress-track">
              <span
                className="progress-fill"
                style={{
                  width: `${progress(nextMilestone.goal)}%`
                }}
              />
            </div>

            <small>
              {progress(nextMilestone.goal)}%
            </small>
          </div>
        </div>
      )}


      {strongestGoal && (
        <div className="smart-message">
          <span className="smart-message-icon">
            💡
          </span>

          <div>
            <strong>
              {strongestGoal.data.health.status === "on-track"
                ? "You're on a good pace."
                : "You can still get back on track."}
            </strong>

            <p>
              {strongestGoal.data.health.status === "on-track"
                ? `${strongestGoal.goal.name} is currently projected to reach its target around ${formatDate(strongestGoal.data.projectedDate)}.`
                : `Increasing your deposits toward ${money(strongestGoal.data.recommended)} per week would help you reach ${strongestGoal.goal.name} on time.`}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function PlanSimulator({ goal, recommendedPlan, onRecommendationUsed }) {
  const currentWeekly = Math.round(getWeeklyVelocity(goal));

  const recommendedWeekly = Math.round(
    getRecommendedWeeklySavings(goal)
  );

  const [weeklySaving, setWeeklySaving] = useState(
    recommendedWeekly || currentWeekly
  );

  useEffect(() => {
    if (
      recommendedPlan &&
      recommendedPlan.goalId === goal.id
    ) {
      setWeeklySaving(recommendedPlan.amount);

      if (onRecommendationUsed) {
        onRecommendationUsed();
      }
    }
  }, [
    recommendedPlan,
    goal.id,
    onRecommendationUsed
  ]);

  const simulation = simulateGoal(
    goal,
    Number(weeklySaving)
  );

  const currentSimulation = simulateGoal(
    goal,
    currentWeekly
  );

  const recommendedSimulation = simulateGoal(
    goal,
    recommendedWeekly
  );

  const difference =
    Number(weeklySaving) - currentWeekly;

  const improvement =
    currentSimulation.projectedDate &&
    recommendedSimulation.projectedDate
      ? Math.round(
          (
            new Date(currentSimulation.projectedDate) -
            new Date(recommendedSimulation.projectedDate)
          ) /
          (1000 * 60 * 60 * 24)
        )
      : 0;

  const reachesDeadline =
    simulation.reachesDeadline;

  return (
    <div className="plan-simulator card">

      <div className="section-heading">
        <div>
          <p className="kicker">ADJUST YOUR PLAN</p>
          <h2>What can you afford to save?</h2>
          <p className="muted">
            Try a weekly amount and see how it changes your goal.
          </p>
        </div>
      </div>

      <div className="recommended-plan">
        <div>
          <p className="intel-label">
            🧠 RECOMMENDED WEEKLY SAVINGS
          </p>

          <strong>
            {money(recommendedWeekly)}
            <span>/week</span>
          </strong>

          <p>
            Your current pace is{" "}
            <strong>{money(currentWeekly)}/week</strong>.
          </p>
        </div>

        {recommendedWeekly > currentWeekly && (
          <button
            type="button"
            className="secondary-btn"
            onClick={() =>
              setWeeklySaving(recommendedWeekly)
            }
          >
            Use recommended plan
          </button>
        )}
      </div>

      <div className="pace-comparison">
        <div>
          <span>Current pace</span>
          <strong>{money(currentWeekly)}/week</strong>
        </div>

        <div>
          <span>Recommended pace</span>
          <strong>{money(recommendedWeekly)}/week</strong>
        </div>

        <div>
          <span>Projected improvement</span>
          <strong>
            {improvement > 0
              ? `${improvement} days earlier`
              : improvement === 0
                ? "No change"
                : `${Math.abs(improvement)} days later`}
          </strong>
        </div>
      </div>

      <div className="simulator-input">
        <label htmlFor={`weekly-plan-${goal.id}`}>
          Weekly savings
        </label>

        <div className="money-input">
          <span>₦</span>

          <input
            id={`weekly-plan-${goal.id}`}
            type="number"
            min="0"
            step="500"
            value={weeklySaving}
            onChange={e =>
              setWeeklySaving(e.target.value)
            }
          />
        </div>
      </div>

      <div className="simulator-result">

        <div className="simulation-result-main">
          <span>Projected completion</span>

          <strong>
            {simulation.projectedDate
              ? formatDate(simulation.projectedDate)
              : "Unable to project"}
          </strong>
        </div>

        <div
          className={`simulation-status ${
            reachesDeadline
              ? "simulation-success"
              : "simulation-danger"
          }`}
        >
          {reachesDeadline
            ? "✓ On track"
            : "! Misses deadline"}

          <span>
            {reachesDeadline
              ? simulation.daysFromDeadline > 0
                ? `${simulation.daysFromDeadline} days early`
                : "Meets deadline"
              : `${Math.abs(
                  simulation.daysFromDeadline
                )} days late`}
          </span>
        </div>

      </div>

      <div className="simulation-comparison">

        <div>
          <span>Current pace</span>
          <strong>
            {money(currentWeekly)}/week
          </strong>
        </div>

        <div>
          <span>New plan</span>
          <strong>
            {money(Number(weeklySaving) || 0)}/week
          </strong>
        </div>

        <div>
          <span>Weekly change</span>
          <strong>
            {difference >= 0 ? "+" : ""}
            {money(difference)}/week
          </strong>
        </div>

      </div>

      <div className="simulation-message">

        {recommendedWeekly > currentWeekly && (
          <p>
            📈 Saving{" "}
            <strong>
              {money(recommendedWeekly)}
            </strong>{" "}
            per week could move your projected
            completion to{" "}
            <strong>
              {recommendedSimulation.projectedDate
                ? formatDate(
                    recommendedSimulation.projectedDate
                  )
                : "an earlier date"}
            </strong>.
          </p>
        )}

        {reachesDeadline ? (
          <p>
            🎯 Saving{" "}
            <strong>
              {money(Number(weeklySaving) || 0)}
            </strong>{" "}
            per week puts you on track to reach
            this goal before the deadline.
          </p>
        ) : (
          <p>
            💡 Increase your weekly savings to bring
            this goal back on schedule.
          </p>
        )}

      </div>

    </div>
  );
}

function GoalScenarioPlanner({ goal }) {
  const scenarios = getGoalScenarios(goal);
  const recommendation = getSavingRecommendation(goal);
  const minimumPace = getMinimumDeadlinePace(goal);

  if (!scenarios.length) return null;

  return (
    <section className="scenario-planner card">
      <div className="section-heading">
        <div>
          <p className="kicker">PLANNING</p>
          <h2>What if you save more?</h2>
          <p className="muted">
            Compare different weekly plans and see how quickly you could reach your goal.
          </p>
        </div>
      </div>

      <div className="scenario-summary">
        <div className="scenario-summary-card">
          <span>Current pace</span>
          <strong>{money(getWeeklyVelocity(goal))}<small>/week</small></strong>
        </div>

        <div className="scenario-summary-card">
          <span>Minimum to hit deadline</span>
          <strong>{money(minimumPace)}<small>/week</small></strong>
        </div>

        <div className="scenario-summary-card recommended">
          <span>Recommended plan</span>
          <strong>{money(recommendation.recommended)}<small>/week</small></strong>
        </div>
      </div>

      <div className="scenario-list">
        {scenarios.map((scenario) => {
          const simulation = scenario.simulation;
          const isRecommended =
            scenario.weekly === recommendation.recommended;

          const statusClass = simulation.reachesDeadline
            ? "scenario-success"
            : "scenario-danger";

          return (
            <div
              className={`scenario-row ${statusClass} ${
                isRecommended ? "scenario-recommended" : ""
              }`}
              key={scenario.weekly}
            >
              <div className="scenario-plan">
                <div className="scenario-amount">
                  <strong>{money(scenario.weekly)}</strong>
                  <span>per week</span>
                </div>

                {isRecommended && (
                  <span className="recommended-badge">
                    ★ Recommended
                  </span>
                )}
              </div>

              <div className="scenario-date">
                <span>Projected completion</span>
                <strong>
                  {simulation.projectedDate
                    ? formatDate(simulation.projectedDate)
                    : "Unable to project"}
                </strong>
              </div>

              <div className="scenario-status">
                {simulation.reachesDeadline ? (
                  <>
                    <strong>✓ On track</strong>
                    <span>
                      {simulation.daysFromDeadline > 0
                        ? `${simulation.daysFromDeadline} days early`
                        : "Meets deadline"}
                    </span>
                  </>
                ) : (
                  <>
                    <strong>! Behind schedule</strong>
                    <span>
                      {Math.abs(simulation.daysFromDeadline)} days late
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}


// Nexave theme bootstrap.
// Uses the existing savewise-theme storage key for compatibility.
(() => {
  try {
    const savedTheme = localStorage.getItem("savewise-theme") || "light";
    document.documentElement.dataset.theme =
      savedTheme === "dark" ? "dark" : "light";
  } catch {
    document.documentElement.dataset.theme = "light";
  }
})();

createRoot(document.getElementById("root")).render(<App />);

function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);

    try {
      if (mode === "signup" && password !== confirmPassword) {
        throw new Error("Passwords do not match.");
      }

      let data;
      let authError;

      if (mode === "signup") {
        const result = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              name: name.trim()
            }
          }
        });

        data = result.data;
        authError = result.error;
      } else {
        const result = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });

        data = result.data;
        authError = result.error;
      }

      if (authError) {
        throw new Error(authError.message);
      }

      if (!data.session) {
        throw new Error(
          "Account created. Check your email to confirm your account, then log in."
        );
      }

      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setError("");
    setGoogleBusy(true);

    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin
        }
      });

      if (oauthError) {
        throw new Error(oauthError.message);
      }
    } catch (err) {
      setError(err.message || "Google sign-in failed.");
      setGoogleBusy(false);
    }
  }

  const switchMode = nextMode => {
    setMode(nextMode);
    setError("");
    setPassword("");
    setConfirmPassword("");
  };

  return (
    <main className="auth-screen nexave-auth-theme">
      <section className="auth-card">

        <div className="auth-top">
          <div className="auth-logo">
            <img src="/nexave-icon.png" alt="Nexave" />
          </div>

          <div className="auth-steps" aria-hidden="true">
            <span></span>
            <span></span>
            <span></span>
          </div>
        </div>

        <div className="auth-heading">
          <p className="auth-eyebrow">YOUR SAVINGS JOURNEY</p>

          <h1>
            {mode === "login"
              ? "Welcome back"
              : "Create your account"}
          </h1>

          <p>
            {mode === "login"
              ? "Sign in to keep every naira moving toward your goals."
              : "Start your first goal in under a minute."}
          </p>
        </div>

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}

        <div className="auth-tabs">
          <button
            type="button"
            className={mode === "login" ? "active" : ""}
            onClick={() => switchMode("login")}
          >
            Sign in
          </button>

          <button
            type="button"
            className={mode === "signup" ? "active" : ""}
            onClick={() => switchMode("signup")}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="nexave-auth-form">

          {mode === "signup" && (
            <label className="nexave-field">
              <span>FULL NAME</span>

              <input
                type="text"
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Legacy Nnatu"
                autoComplete="name"
                required
              />
            </label>
          )}

          <label className="nexave-field">
            <span>EMAIL</span>

            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="you@email.com"
              autoComplete="email"
              required
            />
          </label>

          <label className="nexave-field">
            <span>PASSWORD</span>

            <div className="nexave-password">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="••••••••"
                autoComplete={
                  mode === "login"
                    ? "current-password"
                    : "new-password"
                }
                minLength={8}
                required
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? "HIDE" : "SHOW"}
              </button>
            </div>

            {mode === "signup" && (
              <div className="nexave-strength">
                <span className={password.length >= 1 ? "on" : ""}></span>
                <span className={password.length >= 6 ? "on" : ""}></span>
                <span className={password.length >= 8 ? "on" : ""}></span>
                <span className={password.length >= 12 ? "on" : ""}></span>
              </div>
            )}
          </label>

          {mode === "signup" && (
            <label className="nexave-field">
              <span>CONFIRM PASSWORD</span>

              <div className="nexave-password">
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={event =>
                    setConfirmPassword(event.target.value)
                  }
                  placeholder="••••••••"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword(!showConfirmPassword)
                  }
                >
                  {showConfirmPassword ? "HIDE" : "SHOW"}
                </button>
              </div>
            </label>
          )}

          {mode === "login" && (
            <div className="nexave-auth-row">
              <label className="nexave-remember">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={event => setRemember(event.target.checked)}
                />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                className="nexave-forgot"
                onClick={() =>
                  setError("Password recovery will be connected next.")
                }
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            className="nexave-primary"
            disabled={busy}
          >
            {busy
              ? "Please wait..."
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <div className="nexave-divider">
          <span></span>
          <p>OR CONTINUE WITH</p>
          <span></span>
        </div>

        <button
          type="button"
          className="nexave-google"
          onClick={handleGoogleSignIn}
          disabled={googleBusy}
        >
          <span className="google-icon">G</span>
          <span>
            {googleBusy
              ? "Connecting to Google..."
              : "Continue with Google"}
          </span>
        </button>

        <div className="nexave-auth-footer">
          {mode === "login" ? (
            <>
              Don't have an account?{" "}
              <button type="button" onClick={() => switchMode("signup")}>
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button type="button" onClick={() => switchMode("login")}>
                Sign in
              </button>
            </>
          )}
        </div>

        {mode === "signup" && (
          <p className="nexave-terms">
            By creating an account you agree to Nexave's{" "}
            <a href="#">Terms</a> and{" "}
            <a href="#">Privacy Policy</a>.
          </p>
        )}

      </section>
    </main>
  );
}