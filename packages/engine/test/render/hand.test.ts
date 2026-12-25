import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { handMoved, handStill } from '../../src/render/hand';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('waits for a hand that moves a value, and not at all without one', async () => {
  let still = false;
  await handStill();
  handMoved();
  void handStill().then(() => {
    still = true;
  });
  // It goes on moving: each move puts it off.
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(800);
    handMoved();
  }
  await vi.advanceTimersByTimeAsync(800);
  expect(still).toBe(false);
  await vi.advanceTimersByTimeAsync(300);
  expect(still).toBe(true);
});
