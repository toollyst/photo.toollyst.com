import assert from 'node:assert/strict';
import test from 'node:test';

import { judge } from './judge-deep-export.mjs';

/** Pairs of 100 ms before and these after. */
const pairs = (...after) =>
  after.flatMap((ms, k) => [
    { build: 'before', pair: k + 1, format: 'PNG', ms: 100 },
    { build: 'after', pair: k + 1, format: 'PNG', ms },
  ]);
const verdict = (...after) => judge(pairs(...after))[0].verdict;

test('three pairs that agree decide, 1.10 itself fine', () => {
  assert.equal(verdict(90, 110, 100), 'fine');
  assert.equal(verdict(111, 130, 112), 'slower');
  assert.equal(verdict(90, 90), 'more');
});

test('three that part are measured to nine, whose median decides', () => {
  assert.equal(verdict(90, 130, 100), 'more');
  assert.equal(verdict(90, 130, 100, 100, 130, 130, 100, 100, 130), 'fine');
  assert.equal(verdict(90, 130, 100, 100, 130, 130, 130, 100, 130), 'slower');
});

test('half a pair is none', () => {
  const lines = pairs(90, 90, 90).slice(0, 5);
  assert.equal(judge(lines)[0].verdict, 'more');
});
