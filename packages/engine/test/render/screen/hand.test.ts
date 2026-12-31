import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  handMoved,
  handStill,
  handTime,
} from '../../../src/render/screen/hand';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('waits for a hand that moves a value, and not at all without one', async () => {
  let still = false;
  await handStill();
  handMoved(true);
  void handStill().then(() => {
    still = true;
  });
  // It goes on moving: each move puts it off.
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(800);
    handMoved(true);
  }
  await vi.advanceTimersByTimeAsync(800);
  expect(still).toBe(false);
  await vi.advanceTimersByTimeAsync(300);
  expect(still).toBe(true);
});

it('counts a slow picture as the hand still moving: the next value waits for it', async () => {
  let still = false;
  handMoved();
  void handStill().then(() => {
    still = true;
  });
  // Drawing takes longer than a hand is still for.
  await vi.advanceTimersByTimeAsync(1400);
  expect(still).toBe(false);
  handMoved(true);
  await vi.advanceTimersByTimeAsync(900);
  expect(still).toBe(false);
  await vi.advanceTimersByTimeAsync(200);
  expect(still).toBe(true);
});

it('counts the time a hand moved up to its last picture, and none after', async () => {
  const before = handTime();
  handMoved();
  await vi.advanceTimersByTimeAsync(300);
  handMoved(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(handTime() - before).toBeCloseTo(1300);
});
