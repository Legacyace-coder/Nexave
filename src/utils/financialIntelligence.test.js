import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeGoalRecord,
  reconcileGoalTransactions,
  normalizeRecurringPlan,
  buildGoalForecast,
  buildPersonalPlan,
  buildInvestmentGuidance,
  getGoalProgress,
  getNextGoalMilestone
} from './financialIntelligence.js';

test('normalizeGoalRecord derives a balanced transaction history from deposits and withdrawals', () => {
  const goal = {
    id: 'goal-1',
    name: 'Emergency Fund',
    target: 1000,
    deadline: '2026-12-31',
    deposits: [
      { id: 'd1', amount: 200, note: 'first', date: '2026-01-01' },
      { id: 'd2', amount: 100, note: 'second', date: '2026-02-01' }
    ],
    transactions: [
      { id: 't1', amount: 300, note: 'deposit', type: 'deposit', transaction_date: '2026-03-01T00:00:00Z' },
      { id: 't2', amount: 50, note: 'withdrawal', type: 'withdrawal', transaction_date: '2026-03-15T00:00:00Z' }
    ]
  };

  const normalized = normalizeGoalRecord(goal);

  assert.equal(normalized.balance, 250);
  assert.equal(normalized.transactions.length, 2);
  assert.equal(normalized.deposits.length, 2);
  assert.equal(normalized.deposits[0].amount, 200);
  assert.equal(normalized.transactions[1].type, 'withdrawal');
});

test('reconcileGoalTransactions preserves net balance even when incoming data is partially stale', () => {
  const goal = {
    id: 'goal-2',
    name: 'Trip',
    target: 500,
    balance: 999,
    deposits: [
      { id: 'd1', amount: 100, note: 'first', date: '2026-01-01' }
    ],
    transactions: [
      { id: 't1', amount: 100, note: 'first', type: 'deposit', date: '2026-01-01' }
    ]
  };

  const fresh = reconcileGoalTransactions(goal, [
    { id: 't1', amount: 100, note: 'first', type: 'deposit', date: '2026-01-01' },
    { id: 't2', amount: 40, note: 'extra', type: 'deposit', date: '2026-02-01' }
  ]);

  assert.equal(fresh.balance, 140);
  assert.equal(fresh.transactions.length, 2);
  assert.equal(fresh.deposits.length, 2);
});

test('normalizeRecurringPlan maps API data into a stable local shape', () => {
  const plan = normalizeRecurringPlan({
    id: 'plan-1',
    goal_id: 'goal-1',
    amount: '1200',
    frequency: 'weekly',
    start_date: '2026-09-01T00:00:00Z',
    status: 'paused'
  });

  assert.deepEqual(plan, {
    id: 'plan-1',
    amount: 1200,
    frequency: 'weekly',
    startDate: '2026-09-01',
    status: 'paused'
  });
});

test('buildGoalForecast exposes a centralized progress snapshot and assessment', () => {
  const forecast = buildGoalForecast({
    id: 'goal-3',
    name: 'Laptop',
    target: 1000,
    deadline: '2026-12-31',
    deposits: [
      { id: 'd1', amount: 250, note: 'saved', date: '2026-02-01' }
    ]
  });

  assert.equal(forecast.saved, 250);
  assert.equal(forecast.remaining, 750);
  assert.equal(forecast.progress, 25);
  assert.equal(typeof forecast.assessment.status, 'string');
  assert.equal(forecast.assessment.remaining, 750);
});

test('shared goal metrics provide progress and the next milestone', () => {
  const goal = {
    target: 1000,
    deposits: [{ id: 'd1', amount: 250, date: '2026-02-01' }]
  };

  assert.equal(getGoalProgress(goal), 25);
  assert.deepEqual(getNextGoalMilestone(goal), {
    percentage: 50,
    amount: 500,
    remaining: 250
  });
});

test('buildPersonalPlan segments savings into safety, flexibility and growth buckets', () => {
  const plan = buildPersonalPlan([
    {
      id: 'emergency',
      name: 'Emergency Fund',
      target: 2000,
      deadline: '2026-09-20',
      deposits: [
        { id: 'd1', amount: 1200, note: 'saved', date: '2026-01-01' }
      ]
    },
    {
      id: 'house',
      name: 'House Deposit',
      target: 4000,
      deadline: '2028-12-31',
      deposits: [
        { id: 'd2', amount: 1000, note: 'saved', date: '2026-01-01' }
      ]
    }
  ], 6000);

  assert.ok(plan.buckets.safety >= 0);
  assert.ok(plan.buckets.flexibility >= 0);
  assert.ok(plan.buckets.growth >= 0);
  assert.equal(plan.total, 6000);
  assert.equal(plan.buckets.safety + plan.buckets.flexibility + plan.buckets.growth, 6000);
});

test('buildInvestmentGuidance converts plan buckets into an actionable strategy recommendation', () => {
  const guidance = buildInvestmentGuidance({
    total: 6000,
    buckets: { safety: 2500, flexibility: 1500, growth: 2000 }
  });

  assert.equal(guidance.primaryFocus, 'balanced growth');
  assert.ok(guidance.actions.length >= 2);
  assert.equal(guidance.buckets.growth, 2000);
  assert.ok(guidance.summary.includes('balanced'));
});
