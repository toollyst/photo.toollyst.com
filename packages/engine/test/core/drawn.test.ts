import { describe, expect, test } from 'vitest';

import {
  FLAMES,
  type FlameKind,
  flameField,
  flamePixels,
} from '../../src/core/drawn/flame';
import {
  FRAME_COLORS,
  FRAMES,
  type FrameKind,
  frameParts,
} from '../../src/core/drawn/frame';
import { growTree, TREES, type TreeKind } from '../../src/core/drawn/tree';
import { pathExtent } from '../../src/core/path/vector-path';

const HALF = {
  branches: 50,
  leaves: 50,
  leafSize: 50,
  spread: 50,
  thickness: 50,
  light: 120,
};
const tree = (kind: TreeKind, more = {}) =>
  growTree({ kind, seed: 1, ...HALF, ...more });
const frame = (kind: FrameKind, more = {}) =>
  frameParts({
    kind,
    width: 600,
    height: 400,
    size: 40,
    margin: 0,
    detail: 50,
    seed: 1,
    light: 120,
    color: FRAME_COLORS[kind][0],
    second: FRAME_COLORS[kind][1],
    ...more,
  });
const LINE = [
  {
    closed: false,
    points: [
      { x: 150, y: 300 },
      { x: 150, y: 60 },
    ],
  },
];
const fire = (kind: FlameKind, more = {}) =>
  flameField({
    kind,
    path: LINE,
    width: 60,
    length: 120,
    tongues: 8,
    direction: 90,
    turbulence: 50,
    detail: 50,
    glow: 50,
    seed: 1,
    ...more,
  });

describe.each(TREES)('a %s', (kind) => {
  test('is the same for a number, another for another, and inside its box', () => {
    const { parts, box } = tree(kind);
    expect(tree(kind)).toEqual({ parts, box });
    expect(tree(kind, { seed: 2 }).parts).not.toEqual(parts);
    expect(parts.length).toBeGreaterThan(0);
    for (const { path, color } of parts) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      const at = pathExtent(path);
      if (!at) continue;
      expect(at.x).toBeGreaterThanOrEqual(box.x - 0.01);
      expect(at.y).toBeGreaterThanOrEqual(box.y - 0.01);
      expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width + 0.01);
      expect(at.y + at.height).toBeLessThanOrEqual(box.y + box.height + 0.01);
    }
  });

  test('takes its values to both ends', () => {
    for (const value of [0, 100]) {
      const all = Object.fromEntries(
        Object.keys(HALF).map((key) => [key, value]),
      );
      const { parts, box } = tree(kind, all);
      expect(Number.isFinite(box.width * box.height)).toBe(true);
      for (const { path } of parts) {
        for (const { points } of path) {
          expect(points.every(({ x, y }) => Number.isFinite(x + y))).toBe(true);
        }
      }
    }
  });
});

describe.each(FRAMES)('a %s frame', (kind) => {
  test('is the same for a number, and stays within the picture', () => {
    const parts = frame(kind);
    expect(frame(kind)).toEqual(parts);
    expect(parts.length).toBeGreaterThan(0);
    for (const { path } of parts) {
      const at = pathExtent(path);
      if (!at) continue;
      expect(at.x).toBeGreaterThan(-41);
      expect(at.y).toBeGreaterThan(-41);
      expect(at.x + at.width).toBeLessThan(641);
      expect(at.y + at.height).toBeLessThan(441);
    }
  });
});

describe.each(FLAMES)('a flame, %s', (kind) => {
  test('is the same for a number, another for another', () => {
    const one = fire(kind);
    expect(fire(kind)).toEqual(one);
    expect(fire(kind, { seed: 2 })?.heat).not.toEqual(one?.heat);
  });

  test('burns nowhere with a hard edge', () => {
    const field = fire(kind, { turbulence: 80, width: 90 });
    if (!field) throw new Error('no flame');
    const { heat, width, height } = field;
    let most = 0;
    for (let i = width; i < width * height; i++) {
      most = Math.max(most, Math.abs(heat[i] - heat[i - width]));
      if (i % width) most = Math.max(most, Math.abs(heat[i] - heat[i - 1]));
    }
    expect(most).toBeLessThan(0.25);
    // Nothing of it is cut off by the edge of what is worked out.
    for (let x = 0; x < width; x++) {
      expect(heat[x] + heat[(height - 1) * width + x]).toBeLessThan(0.02);
    }
  });
});

test('fire is light in its middle and see-through round it; nothing burns with no line', () => {
  const field = fire('along');
  if (!field) throw new Error('no flame');
  const pixels = flamePixels(
    field,
    { edge: [150, 20, 0], flame: [255, 112, 10], hot: [255, 244, 190] },
    50,
  );
  const at = (x: number, y: number) => {
    const column = Math.floor((x - field.x) * field.scale);
    const row = Math.floor((y - field.y) * field.scale);
    return pixels.slice((row * field.width + column) * 4).slice(0, 4);
  };
  const [, green, , shows] = at(150, 280);
  expect(shows).toBe(255);
  expect(green).toBeGreaterThan(150);
  expect(at(field.x + 2, field.y + 2)[3]).toBeLessThan(10);
  expect(fire('along', { path: [] })).toBeNull();
});
