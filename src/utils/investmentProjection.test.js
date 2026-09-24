import test from 'node:test';
import assert from 'node:assert/strict';

import { projectInvestment } from './investmentProjection.js';

test('projectInvestment keeps invalid rates and horizons finite', () => {
  const projection = projectInvestment({
    initialAmount: 100,
    monthlyContribution: 10,
    annualReturn: -200,
    inflationRate: 'invalid',
    years: 'invalid'
  });

  assert.equal(Number.isFinite(projection.projectedValue), true);
  assert.equal(Number.isFinite(projection.inflationAdjustedValue), true);
  assert.equal(projection.years, 1);
  assert.equal(projection.annualReturn, -99.99);
  assert.equal(projection.inflationRate, 0);
});