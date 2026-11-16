import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeUsage, summarizeTurnUsage, type RawUsage } from './usage.ts';

const price = { input: 2, cacheRead: 0.2, cacheWrite: 2.5, output: 10 };
const raw: RawUsage = {
  inputTokens: 1000,
  inputTokenDetails: { noCacheTokens: 100, cacheReadTokens: 600, cacheWriteTokens: 300 },
  outputTokens: 200,
  outputTokenDetails: { reasoningTokens: 50 },
};

test('charges each input category once and reasoning as part of output', () => {
  const usage = summarizeUsage(raw, price);
  // 100*2 + 600*0.2 + 300*2.5 + 200*10, divided by a million.
  assert.ok(Math.abs(usage.costUsd - 0.00307) < 1e-12);
  assert.equal(usage.costSource, 'estimated');
});

test('derives uncached input only when the SDK does not report it', () => {
  const usage = summarizeUsage({ ...raw, inputTokenDetails: { ...raw.inputTokenDetails, noCacheTokens: undefined } }, price);
  assert.equal(usage.noCacheTokens, 100);
  assert.equal(summarizeUsage({ ...raw, inputTokenDetails: { ...raw.inputTokenDetails, noCacheTokens: 0 } }, price).noCacheTokens, 0);
});

test('uses Gateway cost, including strings and free calls, instead of local pricing', () => {
  for (const cost of [0, '0', 0.123, '0.123']) {
    const usage = summarizeUsage(raw, price, { gateway: { cost } });
    assert.equal(usage.costUsd, Number(cost));
    assert.equal(usage.costSource, 'gateway');
  }
});

test('unavailable or invalid Gateway costs remain estimates', () => {
  for (const cost of [undefined, null, '', ' ', 'invalid', -1, Infinity, true]) {
    assert.equal(summarizeUsage(raw, price, { gateway: { cost } }).costSource, 'estimated');
  }
});

test('sums costs across calls and identifies partially estimated turns', () => {
  const first = summarizeUsage(raw, price, { gateway: { cost: '0.01' } });
  const second = summarizeUsage(raw, price, { gateway: { cost: '0.02' } });
  const reported = summarizeTurnUsage(raw, price, [first, second]);
  assert.equal(reported.costUsd, 0.03);
  assert.equal(reported.costSource, 'gateway');
  assert.equal(reported.steps, 2);
  const mixed = summarizeTurnUsage(raw, price, [first, summarizeUsage(raw, price)]);
  assert.ok(Math.abs(mixed.costUsd - 0.01307) < 1e-12);
  assert.equal(mixed.costSource, 'mixed');
  assert.equal(summarizeTurnUsage(raw, price, []).costSource, 'estimated');
});
