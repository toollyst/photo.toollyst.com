import { describe, expect, test } from 'vitest';

import { smallOrbDots } from '../src/draw/orb';
import { advance, holdBusy, motion, ripple, speak } from '../src/motion';
import { pal, pearl, rimColor } from '../src/palette';

describe('the palette', () => {
  test('walks lavender, sky, mint and peach, and wraps', () => {
    expect(pal(0)).toBe('204,190,255');
    expect(pal(0.25)).toBe('174,218,255');
    expect(pal(0.5)).toBe('174,242,222');
    expect(pal(0.75)).toBe('255,207,178');
    expect(pal(1)).toBe(pal(0));
    expect(pal(-0.25)).toBe(pal(0.75));
  });

  test('pearl mixes toward white, or deeper with a negative mix', () => {
    expect(pearl(0, 1, 1)).toBe('rgba(255,255,255,1)');
    expect(pearl(0, 0.5, 0)).toBe('rgba(204,190,255,0.5)');
    const [r] = pearl(0, 1, -0.55).slice(5).split(',').map(Number);
    expect(r).toBeLessThan(204);
  });

  test('the small orb rim runs mint, sky, lavender, peach and back', () => {
    expect(rimColor(0)).toEqual([111, 214, 178]);
    expect(rimColor(150)).toEqual([156, 140, 255]);
    expect(rimColor(360)).toEqual([111, 214, 178]);
  });
});

describe('the small orb', () => {
  test('has 72 dots, 140 above 48 px, back to front, inside its box', () => {
    const dots = smallOrbDots(32, 0, true);
    expect(dots).toHaveLength(72);
    expect(smallOrbDots(64, 0, true)).toHaveLength(140);
    for (let i = 1; i < dots.length; i++) {
      expect((dots[i] as { z: number }).z).toBeGreaterThanOrEqual(
        (dots[i - 1] as { z: number }).z,
      );
    }
    for (const dot of dots) {
      expect(dot.x).toBeGreaterThan(0);
      expect(dot.x).toBeLessThan(32);
      expect(dot.y).toBeGreaterThan(0);
      expect(dot.y).toBeLessThan(32);
    }
  });

  test('asleep, it is one grey and fainter', () => {
    const asleep = smallOrbDots(32, 0, false);
    const awake = smallOrbDots(32, 0, true);
    expect(new Set(asleep.map((dot) => dot.color))).toEqual(
      new Set(['rgb(119,117,138)']),
    );
    expect(Math.max(...asleep.map((dot) => dot.opacity))).toBeLessThan(
      Math.max(...awake.map((dot) => dot.opacity)),
    );
  });
});

describe('the motion', () => {
  test('advances once a frame, and turns faster while busy', () => {
    advance(1000);
    const clock = motion.clock;
    advance(1000);
    expect(motion.clock).toBe(clock);
    for (let now = 1016; now < 4000; now += 16) advance(now);
    const calm = motion.spinRate;
    const release = holdBusy();
    for (let now = 4000; now < 8000; now += 16) advance(now);
    expect(motion.spinRate).toBeGreaterThan(calm);
    release();
    release();
    for (let now = 8000; now < 14000; now += 16) advance(now);
    expect(motion.spinRate).toBeCloseTo(0.16, 2);
  });

  test('speaking raises the voice; rings are kept to twelve', () => {
    // The clock may stand before the last test's made-up times.
    advance(0);
    speak(10_000);
    const start = performance.now();
    for (let i = 1; i < 200; i++) advance(start + i * 16);
    expect(motion.voice.level).toBeGreaterThan(0.15);
    for (let i = 0; i < 20; i++) ripple(0.5, 0.1, 0.4);
    expect(motion.drops).toHaveLength(12);
  });
});
