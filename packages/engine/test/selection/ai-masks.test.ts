import { describe, expect, it } from 'vitest';

import {
  areaUsesModel,
  normalizeArea,
  normalizeAreaShape,
} from '../../src/core/area';
import { depthRange, normalizeDepth } from '../../src/selection/depth';
import { bestMask, maskInBox, strokePoints } from '../../src/selection/objects';
import {
  PERSON_LANDMARKS,
  type PeopleFound,
  peopleMask,
  personPoints,
  splitPeople,
} from '../../src/selection/people';
import { cleanSky } from '../../src/selection/sky';

/*
 * Lightroom's AI masks, the arithmetic round the models: the sky's
 * clean-up, depth made the picture's own scale and a range of it, the
 * people told apart and their parts, an object's mask kept in its box.
 */

describe('the shapes', () => {
  it('make sky, people, object and depth valid, and count them as models', () => {
    expect(normalizeAreaShape({ kind: 'sky', upTo: 's1' })).toEqual({
      kind: 'sky',
      upTo: 's1',
    });
    expect(
      normalizeAreaShape({ kind: 'people', person: 2.4, parts: ['hair', 'x'] }),
    ).toEqual({ kind: 'people', person: 2, parts: ['hair'] });
    expect(normalizeAreaShape({ kind: 'people' })).toEqual({
      kind: 'people',
      person: null,
      parts: ['person'],
    });
    // Brushed over without a box: the box round the strokes.
    const brushed = normalizeAreaShape({
      kind: 'object',
      strokes: [{ points: [0.4, 0.4, 0.6, 0.5], size: 10 }],
    });
    if (brushed?.kind !== 'object') throw new Error('No object.');
    expect(brushed.rect.x).toBeCloseTo(0.35);
    expect(brushed.rect.y).toBeCloseTo(0.35);
    expect(brushed.rect.width).toBeCloseTo(0.3);
    expect(brushed.rect.height).toBeCloseTo(0.2);
    expect(brushed.strokes).toHaveLength(1);
    expect(normalizeAreaShape({ kind: 'object' })).toBeNull();
    // Near and far in order, within 0–100.
    expect(
      normalizeAreaShape({ kind: 'depth', near: 80, far: -5, feather: 500 }),
    ).toEqual({ kind: 'depth', near: 0, far: 80, feather: 100 });
    for (const kind of ['sky', 'people', 'depth']) {
      expect(
        areaUsesModel(normalizeArea({ parts: [{ shape: { kind } }] })),
      ).toBe(true);
    }
  });
});

describe('Select Sky', () => {
  it('keeps the sky that reaches the top, and drops a small bright patch below', () => {
    const W = 20;
    const H = 20;
    const sky = new Float32Array(W * H);
    for (let y = 0; y < 6; y++) for (let x = 0; x < W; x++) sky[y * W + x] = 1;
    // A patch of 4 cells (1% of the picture) well below.
    for (const at of [14 * W + 10, 14 * W + 11, 15 * W + 10, 15 * W + 11]) {
      sky[at] = 0.9;
    }
    // A large patch below: a lake mirroring the sky, kept.
    for (let y = 16; y < 20; y++)
      for (let x = 0; x < 10; x++) sky[y * W + x] = 1;
    const clean = cleanSky(sky, W, H);
    expect(clean[2 * W + 5]).toBe(1);
    expect(clean[14 * W + 10]).toBe(0);
    expect(clean[18 * W + 5]).toBe(1);
  });
});

describe('Depth Range', () => {
  it('makes the nearest 0 and the farthest 100, a few odd pixels aside', () => {
    const disparity = new Float32Array(200);
    for (let i = 0; i < 200; i++) disparity[i] = i < 100 ? 10 : 2;
    disparity[0] = 1000;
    const depth = normalizeDepth(disparity);
    expect(depth[1]).toBe(0);
    expect(depth[150]).toBe(100);
    expect(depth[0]).toBe(0);
    expect(normalizeDepth(new Float32Array(4).fill(3))).toEqual(
      new Float32Array(4),
    );
  });

  it('selects between near and far, fading over the feather', () => {
    const depth = Float32Array.from([0, 20, 25, 30, 40, 50, 60]);
    const range = depthRange(depth, 30, 50, 10);
    expect(Array.from(range)).toEqual([0, 0, 128, 255, 255, 255, 0]);
    expect(Array.from(depthRange(depth, 30, 50, 0))).toEqual([
      0, 0, 0, 255, 255, 255, 0,
    ]);
  });
});

describe('Select Objects', () => {
  it('asks with points along the strokes, at most 16', () => {
    expect(strokePoints()).toEqual([]);
    const points = Array.from({ length: 40 }, (_, i) => [i / 40, 0.5]).flat();
    const asked = strokePoints([{ points, size: 4, erase: false }]);
    expect(asked).toHaveLength(16);
    expect(asked[0]).toEqual({ x: 0, y: 0.5 });
    expect(asked[15]).toEqual({ x: 39 / 40, y: 0.5 });
  });

  it('keeps the best mask, only in its box', () => {
    expect(bestMask([0.2, 0.9, 0.5])).toBe(1);
    const logits = new Float32Array(100).fill(10);
    const mask = maskInBox(logits, 10, 10, {
      x: 0.2,
      y: 0.2,
      width: 0.3,
      height: 0.3,
    });
    expect(mask[3 * 10 + 3]).toBeCloseTo(1, 3);
    expect(mask[8 * 10 + 8]).toBe(0);
  });
});

/** A face's points (`personPoints` order) as rings round a middle, 0–1. */
function face(x: number, y: number, size: number): number[] {
  const a = size / 2;
  const ring = (cx: number, cy: number, rx: number, ry: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      return { x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry };
    });
  const iris = (cx: number, cy: number) => [
    { x: cx, y: cy },
    ...ring(cx, cy, a * 0.07, a * 0.07, 4),
  ];
  const points = [
    ...ring(x, y, a, a * 1.3, 36),
    ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16),
    ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16),
    ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10),
    ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10),
    ...ring(x, y + a * 0.65, a * 0.33, a * 0.12, 20),
    ...ring(x, y + a * 0.65, a * 0.25, a * 0.06, 20),
    ...iris(x - a * 0.4, y - a * 0.4),
    ...iris(x + a * 0.4, y - a * 0.4),
  ];
  expect(points).toHaveLength(PERSON_LANDMARKS.length);
  return points.flatMap((p) => [p.x, p.y]);
}

/**
 * A segmentation `w` × `h`: people as columns from x0 to x1 (0–1), face
 * skin in their top fifth, clothes below; background elsewhere.
 */
function segmentation(
  w: number,
  h: number,
  columns: [number, number][],
  faces: number[][] = [],
): PeopleFound {
  const classes = new Float32Array(6 * w * h);
  const count = w * h;
  for (let at = 0; at < count; at++) {
    const x = ((at % w) + 0.5) / w;
    const y = (Math.floor(at / w) + 0.5) / h;
    const inside = columns.some(([x0, x1]) => x >= x0 && x < x1);
    if (!inside) classes[at] = 1;
    else if (y < 0.2) classes[3 * count + at] = 1;
    else classes[4 * count + at] = 1;
  }
  return { width: w, height: h, classes, faces };
}

describe('Select People', () => {
  it('keeps the face points it needs', () => {
    const landmarks = Array.from({ length: 478 }, (_, i) => ({
      x: i / 1000,
      y: 0.5,
    }));
    const kept = personPoints(landmarks);
    expect(kept).toHaveLength(PERSON_LANDMARKS.length * 2);
    expect(kept[0]).toBe(PERSON_LANDMARKS[0] / 1000);
  });

  it('numbers people left to right, one per part, a part split between its faces', () => {
    // A person alone on the right; two touching on the left, a face each.
    const found = segmentation(
      40,
      20,
      [
        [0.05, 0.45],
        [0.7, 0.9],
      ],
      [face(0.35, 0.1, 0.08), face(0.15, 0.1, 0.08)],
    );
    const { persons, labels } = splitPeople(found);
    expect(persons).toHaveLength(3);
    expect(persons.map((each) => each.face)).toEqual([1, 0, null]);
    expect(persons[2].box.x).toBeCloseTo(0.7, 2);
    // Left of the two is person 0, right of them person 1.
    expect(labels[10 * 40 + 4]).toBe(0);
    expect(labels[10 * 40 + 15]).toBe(1);
    expect(labels[10 * 40 + 32]).toBe(2);
    expect(labels[10 * 40 + 25]).toBe(-1);
  });

  it('draws one person’s parts, or everyone’s', () => {
    const W = 80;
    const H = 40;
    const found = segmentation(
      40,
      20,
      [
        [0.1, 0.3],
        [0.6, 0.8],
      ],
      [face(0.2, 0.25, 0.16), face(0.7, 0.25, 0.16)],
    );
    const people = splitPeople(found);
    const none = new Uint8ClampedArray(0);
    const at = (x: number, y: number) =>
      Math.floor(y * H) * W + Math.floor(x * W);
    const clothes = peopleMask(found, people, 1, ['clothes'], none, W, H);
    expect(clothes[at(0.7, 0.6)]).toBe(255);
    expect(clothes[at(0.2, 0.6)]).toBe(0);
    expect(clothes[at(0.7, 0.1)]).toBe(0);
    const everyone = peopleMask(found, people, null, ['person'], none, W, H);
    expect(everyone[at(0.2, 0.6)]).toBe(255);
    expect(everyone[at(0.7, 0.6)]).toBe(255);
    expect(everyone[at(0.45, 0.6)]).toBe(0);
    // No third person: nothing.
    expect(
      peopleMask(found, people, 2, ['person'], none, W, H).some(Boolean),
    ).toBe(false);
  });

  it('takes brows, eyes and lips from the face points, and teeth by their color', () => {
    const W = 200;
    const H = 200;
    const found = segmentation(50, 50, [[0.2, 0.8]], [face(0.5, 0.5, 0.6)]);
    const people = splitPeople(found);
    // A dark mouth with a white band (teeth) in the upper half of it.
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const at = (y * W + x) * 4;
        const teeth = y < 0.695 * H;
        pixels.set(teeth ? [240, 238, 230, 255] : [60, 20, 20, 255], at);
      }
    }
    const mask = (part: string) =>
      peopleMask(found, people, 0, [part as 'lips'], pixels, W, H);
    const at = (x: number, y: number) =>
      Math.floor(y * H) * W + Math.floor(x * W);
    // The face is 0.3 across from its middle; the lips' middle at 0.695.
    const lips = mask('lips');
    expect(lips[at(0.5, 0.695 - 0.03)]).toBe(255);
    expect(lips[at(0.5, 0.695)]).toBe(0);
    const teeth = mask('teeth');
    expect(teeth[at(0.5, 0.685)]).toBe(255);
    expect(teeth[at(0.5, 0.705)]).toBe(0);
    expect(teeth[at(0.5, 0.5)]).toBe(0);
    const iris = mask('iris');
    const sclera = mask('sclera');
    expect(iris[at(0.38, 0.38)]).toBe(255);
    expect(sclera[at(0.38, 0.38)]).toBe(0);
    expect(sclera[at(0.38 + 0.045, 0.38)]).toBe(255);
    expect(mask('eyebrows')[at(0.38, 0.32)]).toBe(255);
  });
});
