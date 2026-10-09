import { describe, expect, test } from 'vitest';

import { smallOrbDots } from '../src/draw/orb';
import { advance, holdBusy, motion, ripple, speak } from '../src/motion';
import {
  hueAt,
  mix,
  type Rgb,
  rimColor,
  type ScenePalette,
} from '../src/palette';

// A palette as the tokens give it (the dark set: the Dots prototype's).
const LAVENDER: Rgb = [204, 190, 255];
const SKY: Rgb = [174, 218, 255];
const MINT: Rgb = [174, 242, 222];
const PEACH: Rgb = [255, 207, 178];
// The AI's mark, the small orb's rim.
const MARK_LAVENDER: Rgb = [156, 140, 255];
const MARK_SKY: Rgb = [124, 200, 242];
const MARK_MINT: Rgb = [111, 214, 178];
const MARK_PEACH: Rgb = [242, 162, 126];
const palette: ScenePalette = {
  hues: [LAVENDER, SKY, MINT, PEACH],
  marks: [MARK_LAVENDER, MARK_SKY, MARK_MINT, MARK_PEACH],
  asleep: [119, 117, 138],
  face: [185, 183, 200],
  quiet: [196, 194, 212],
  glow: true,
  water: 1,
};

describe('the palette', () => {
  test('walks lavender, sky, mint and peach, and wraps', () => {
    expect(hueAt(palette, 0)).toEqual(LAVENDER);
    expect(hueAt(palette, 0.25)).toEqual(SKY);
    expect(hueAt(palette, 0.5)).toEqual(MINT);
    expect(hueAt(palette, 0.75)).toEqual(PEACH);
    expect(hueAt(palette, 1)).toEqual(hueAt(palette, 0));
    expect(hueAt(palette, -0.25)).toEqual(hueAt(palette, 0.75));
  });

  test('mixes toward another colour', () => {
    expect(mix(LAVENDER, [255, 255, 255], 1)).toEqual([255, 255, 255]);
    expect(mix(LAVENDER, [255, 255, 255], 0)).toEqual(LAVENDER);
    expect(mix([0, 0, 0], [100, 50, 200], 0.5)).toEqual([50, 25, 100]);
  });

  test('the small orb rim runs the mark: mint, sky, lavender, peach and back', () => {
    expect(rimColor(palette, 0)).toEqual(MARK_MINT);
    expect(rimColor(palette, 60)).toEqual(MARK_SKY);
    expect(rimColor(palette, 150)).toEqual(MARK_LAVENDER);
    expect(rimColor(palette, 225)).toEqual(MARK_PEACH);
    expect(rimColor(palette, 360)).toEqual(MARK_MINT);
  });
});

describe('the small orb', () => {
  test('has 72 dots, 140 above 48 px, back to front, inside its box', () => {
    const dots = smallOrbDots(palette, 32, 0, true);
    expect(dots).toHaveLength(72);
    expect(smallOrbDots(palette, 64, 0, true)).toHaveLength(140);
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
    const asleep = smallOrbDots(palette, 32, 0, false);
    const awake = smallOrbDots(palette, 32, 0, true);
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
