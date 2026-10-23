import { describe, expect, it } from 'vitest';

import { MEMORY_PERCENT, memoryBudgetOf } from '../../src/render/memory-budget';

/*
 * The engine's one memory budget is a share of the machine's RAM, 70 %
 * unless the person sets another (the user, 2026-10-24), never the 8-bit
 * era's 192 MB – 1 GB.
 */

const GIB = 1024 ** 3;

describe('the memory budget', () => {
  it('is 70 % of the RAM', () => {
    expect(MEMORY_PERCENT).toBe(70);
    expect(memoryBudgetOf(16 * GIB)).toBe(Math.floor(16 * GIB * 0.7));
    expect(memoryBudgetOf(64 * GIB)).toBe(Math.floor(64 * GIB * 0.7));
  });

  it('holds a 100 MP float picture on a 16 GB Mac', () => {
    expect(memoryBudgetOf(16 * GIB)).toBeGreaterThan(100e6 * 16);
  });

  it('takes the share the person set', () => {
    expect(memoryBudgetOf(10 * GIB, 50)).toBe(5 * GIB);
    expect(memoryBudgetOf(10 * GIB, 100)).toBe(10 * GIB);
  });

  it('keeps 70 % for a share that is not one', () => {
    for (const percent of [0, -5, 150, Number.NaN]) {
      expect(memoryBudgetOf(10 * GIB, percent)).toBe(7 * GIB);
    }
  });
});
