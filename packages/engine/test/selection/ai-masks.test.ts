import { describe, expect, it } from 'vitest';

import {
  areaUsesModel,
  normalizeArea,
  normalizeAreaShape,
} from '../../src/core/area/area';
import type { Rect, Size } from '../../src/core/types';
import { liveAreaDraw } from '../../src/render/mask/area';
import { depthSize } from '../../src/render/models/depth';
import { depthRange, normalizeDepth } from '../../src/selection/depth';
import {
  bestMask,
  inView,
  maskInBox,
  objectAnswers,
  objectView,
  pointInView,
  strokePoints,
} from '../../src/selection/objects';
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
    // Any person: there is no most.
    expect(normalizeAreaShape({ kind: 'people', person: 40 })).toMatchObject({
      person: 40,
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

  it('in a layer’s live mask, look at what the layer draws where sampled from it (RT-35)', () => {
    const rect = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };
    const area = normalizeArea({
      parts: [
        { op: 'add', shape: { kind: 'object', rect, from: 'me' } },
        { op: 'add', shape: { kind: 'subject', from: 'other', upTo: 's9' } },
        {
          op: 'subtract',
          shape: {
            kind: 'area',
            area: {
              parts: [{ op: 'add', shape: { kind: 'sky', from: 'me' } }],
            },
          },
        },
      ],
      modify: [{ kind: 'grow', tolerance: 20, from: 'me' }],
    });
    if (!area) throw new Error('No area.');
    const drawn = liveAreaDraw(area, 'me');
    // The layer's own drawing (`own`); another layer drawn alone, as a
    // clipping mask draws it (`clip`, RT-44); never the photo's first
    // steps, but what shows under the layer.
    expect(drawn?.parts.map((part) => part.shape)).toEqual([
      { kind: 'object', rect, own: true },
      { kind: 'subject', clip: 'other' },
      {
        kind: 'area',
        area: {
          parts: [{ op: 'add', shape: { kind: 'sky', own: true } }],
          feather: 0,
          invert: false,
        },
      },
    ]);
    expect(drawn?.modify).toEqual([{ kind: 'grow', tolerance: 20, own: true }]);
    // A mask that doesn't say whose it is reads the layer each was
    // sampled from, drawn alone.
    expect(liveAreaDraw(area)?.parts[0].shape).toEqual({
      kind: 'object',
      rect,
      clip: 'me',
    });
  });

  it('in a layer’s live mask, keeps a layer’s shape, drawn alone (RT-44)', () => {
    const area = normalizeArea({
      parts: [
        { op: 'add', shape: { kind: 'layer', id: 'logo' } },
        { op: 'subtract', shape: { kind: 'layer', id: 'type' } },
      ],
    });
    if (!area) throw new Error('No area.');
    // Not left out, which left nothing and showed the layer everywhere.
    expect(liveAreaDraw(area, 'me')?.parts).toEqual([
      { op: 'add', shape: { kind: 'layer', jobs: [], clip: 'logo' } },
      { op: 'subtract', shape: { kind: 'layer', jobs: [], clip: 'type' } },
    ]);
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

  it('counts the picture’s top, not its grid’s, when the model saw it with room above (RT-36)', () => {
    // A wide picture seen in a taller view: it covers rows 3–16 of the grid.
    const W = 20;
    const H = 20;
    const sky = new Float32Array(W * H);
    // A little sky along the picture's top edge (4 cells, about 1.4% of it) …
    for (let x = 0; x < 4; x++) sky[3 * W + x] = 1;
    // … and a bright patch as small well below it.
    for (let x = 10; x < 14; x++) sky[10 * W + x] = 1;
    const clean = cleanSky(sky, W, H, { top: 3, cells: W * 14 });
    expect(clean[3 * W + 1]).toBe(1);
    expect(clean[10 * W + 11]).toBe(0);
  });
});

describe('Depth Range on a long picture (RT-36)', () => {
  it('looks at a copy in the picture’s own shape, its cells square', () => {
    for (const [width, height] of [
      [1080, 8100],
      [8100, 1080],
      [6000, 1000],
    ]) {
      const copy = depthSize(width, height);
      const across = width / copy.width;
      const down = height / copy.height;
      expect(Math.max(across, down) / Math.min(across, down)).toBeLessThan(1.1);
      expect(Math.max(copy.width, copy.height)).toBeLessThanOrEqual(518 * 3);
      expect(copy.width % 14).toBe(0);
      expect(copy.height % 14).toBe(0);
    }
    // A photo is copied as before: 518 on its shorter side.
    expect(depthSize(3000, 2000)).toEqual({ width: 784, height: 518 });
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

  it('has all of what the model is sure of, and nothing of what it is sure it isn’t', () => {
    // How it answers inside a thing (3 to 8) and past it, and at its edge.
    const logits = Float32Array.from([6, 3, 1.5, 0, -1.5, -3, -6, 0.4, -0.4]);
    const all = { x: 0, y: 0, width: 1, height: 1 };
    const mask = maskInBox(logits, 9, 1, all);
    expect([...mask].slice(0, 7)).toEqual([1, 1, 1, 0.5, 0, 0, 0]);
    expect(mask[7]).toBeCloseTo(0.697, 2);
    expect(mask[8]).toBeCloseTo(0.303, 2);
    const three = Float32Array.from([...logits, ...logits, ...logits]);
    const { masks } = objectAnswers(three, [0.9, 0.9, 0.9], 9, 1, all);
    expect([...masks[0]]).toEqual([255, 255, 255, 128, 0, 0, 0, 178, 77]);
  });

  /** A view's size in the picture's pixels. */
  const pixels = (view: Rect, { width, height }: Size) => ({
    width: view.width * width,
    height: view.height * height,
  });

  it('looks at a square of the picture round the box, never a squeezed one (RT-22)', () => {
    // As reported: a tall box (about 395 × 820 px) on a 1080 × 8100 canvas.
    const long = { width: 1080, height: 8100 };
    const box = { x: 0.3176, y: 0.1926, width: 0.3657, height: 0.1012 };
    const view = objectView(box, long);
    const seen = pixels(view, long);
    // Square in pixels: the model's cells are as tall as they are wide.
    expect(seen.width).toBeCloseTo(seen.height, 6);
    // The box with room round its longer side, not the whole canvas.
    expect(seen.height).toBeCloseTo(box.height * long.height * 1.5, 6);
    // Wider than the canvas: centered across it; down it, round the box.
    expect(view.x + view.width / 2).toBeCloseTo(0.5, 6);
    expect(view.y + view.height / 2).toBeCloseTo(box.y + box.height / 2, 6);
    // The box in the view's units, inside it.
    const inside = inView(box, view);
    expect(inside.x).toBeGreaterThan(0);
    expect(inside.y).toBeCloseTo(1 / 6, 6);
    expect(inside.x + inside.width).toBeLessThan(1);
    expect(inside.height).toBeCloseTo(2 / 3, 6);
    const foot = pointInView({ x: box.x, y: box.y + box.height }, view);
    expect(foot.x).toBeCloseTo(inside.x, 9);
    expect(foot.y).toBeCloseTo(inside.y + inside.height, 9);
  });

  it('keeps the square inside the picture where it fits, the whole picture for a large box', () => {
    const photo = { width: 3000, height: 2000 };
    const corner = objectView(
      { x: 0.01, y: 0.9, width: 0.1, height: 0.08 },
      photo,
    );
    const seen = pixels(corner, photo);
    expect(seen.width).toBeCloseTo(450, 6);
    expect(seen.height).toBeCloseTo(450, 6);
    expect(corner.x).toBe(0);
    expect(corner.y + corner.height).toBeCloseTo(1, 6);
    // Most of the picture: all of it, centered in a square (letterboxed).
    const whole = objectView(
      { x: 0.1, y: 0.1, width: 0.6, height: 0.5 },
      photo,
    );
    expect(whole).toEqual({ x: 0, y: -0.25, width: 1, height: 1.5 });
    // A preview sees the same part of the picture.
    const small = objectView(
      { x: 0.01, y: 0.9, width: 0.1, height: 0.08 },
      { width: 300, height: 200 },
    );
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(small[key]).toBeCloseTo(corner[key], 9);
    }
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

  it('tells apart every person, however many', () => {
    // Forty people side by side, each a column.
    const columns = Array.from(
      { length: 40 },
      (_, k) => [(k + 0.1) / 40, (k + 0.9) / 40] as [number, number],
    );
    const { persons, labels } = splitPeople(segmentation(400, 20, columns));
    expect(persons).toHaveLength(40);
    expect(labels[10 * 400 + 395]).toBe(39);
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

  it('draws each pixel between the four cells round it, whatever the size, as read one by one', () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const [gw, gh] = [9, 7];
    const count = gw * gh;
    const classes = Float32Array.from({ length: count * 6 }, () => {
      const value = random();
      return value < 0.3 ? 0 : value > 0.7 ? 1 : value;
    });
    const found = { width: gw, height: gh, classes, faces: [] };
    const labels = Int32Array.from(
      { length: count },
      () => Math.floor(random() * 3) - 1,
    );
    const nobody = {
      box: { x: 0, y: 0, width: 1, height: 1 },
      face: null,
    };
    const people = { labels, persons: [nobody, nobody] };
    /** What the model is sure of as all of it, what it is sure isn't as none. */
    const spread = (value: number) =>
      Math.min(1, Math.max(0, (value - 0.025) / (0.91 - 0.025)));
    /** The mask of planes, read a pixel at a time. */
    const read = (
      planes: number[],
      person: number | null,
      width: number,
      height: number,
    ) =>
      Uint8ClampedArray.from({ length: width * height }, (_, i) => {
        const [x, y] = [i % width, Math.floor(i / width)];
        const cell =
          Math.floor(((y + 0.5) * gh) / height) * gw +
          Math.floor(((x + 0.5) * gw) / width);
        if (person !== null && labels[cell] !== person) return 0;
        const place = (at: number, size: number, cells: number) => {
          const to = ((at + 0.5) * cells) / size - 0.5;
          const kept = Math.min(cells - 1, Math.max(0, to));
          const low = Math.floor(kept);
          return [low, Math.min(cells - 1, low + 1), kept - low] as const;
        };
        const [x0, x1, fx] = place(x, width, gw);
        const [y0, y1, fy] = place(y, height, gh);
        const values = planes.map((k) => {
          const at = (cx: number, cy: number) =>
            spread(classes[k * count + cy * gw + cx]);
          const value =
            (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) +
            (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
          return k === 0 ? 1 - value : value;
        });
        const all = values.reduce((sum, value) => sum + value, 0);
        return Math.round(Math.min(1, all) * 255);
      });
    const none = new Uint8ClampedArray(0);
    for (const [width, height] of [
      [40, 31],
      [9, 7],
      [5, 3],
      [101, 2],
    ]) {
      for (const person of [null, 0, 1]) {
        const drawn = (parts: Parameters<typeof peopleMask>[3]) =>
          peopleMask(found, people, person, parts, none, width, height);
        const at = `${width}×${height} ${person}`;
        expect(drawn(['person']), at).toEqual(read([0], person, width, height));
        expect(drawn(['hair', 'clothes']), at).toEqual(
          read([1, 4], person, width, height),
        );
      }
    }
  });

  /*
   * What the model answers, wherever it is sure: 91.7% of what is there and
   * 1.7% of each of the others, never 1 and 0. Between two it goes from one
   * to the other over many cells.
   */
  const SURE = 11 / 12;
  const UNSURE = 1 / 60;

  /** An answer made of how much of each class a cell is of (adding up to 1), as sure as the model gets. */
  const soft = (
    width: number,
    height: number,
    shares: (x: number, y: number) => Partial<Record<number, number>>,
    faces: number[][] = [],
  ): PeopleFound => {
    const count = width * height;
    const classes = new Float32Array(6 * count);
    for (let at = 0; at < count; at++) {
      const share = shares((at % width) + 0.5, Math.floor(at / width) + 0.5);
      for (let k = 0; k < 6; k++) {
        classes[k * count + at] = UNSURE + (SURE - UNSURE) * (share[k] ?? 0);
      }
    }
    return { width, height, classes, faces };
  };
  /** From 0 to 1 round `middle`, slowly at both ends: nearly there `wide` cells away. */
  const across = (at: number, middle: number, wide: number) =>
    1 / (1 + Math.exp((-6 * (at - middle)) / wide));

  it('one person’s edge fades out as far as the model’s answer does, as everyone’s does', () => {
    const [gw, gh] = [128, 96];
    const [W, H] = [512, 384];
    const none = new Uint8ClampedArray(0);
    // Round, so its edge runs every way across the cells; far softer to
    // the right, as loose hair is.
    const found = soft(gw, gh, (x, y) => {
      const far = Math.hypot(x - 50, y - 48);
      const wide = 6 + 24 * Math.max(0, (x - 50) / Math.max(1, far)) ** 2;
      const there = 1 - across(far, 24, wide);
      return { 0: 1 - there, 4: there };
    });
    const people = splitPeople(found);
    expect(people.persons).toHaveLength(1);
    const everyone = peopleMask(found, people, null, ['person'], none, W, H);
    const one = peopleMask(found, people, 0, ['person'], none, W, H);
    // All of them inside, none of the background far from them.
    expect(everyone[48 * 4 * W + 50 * 4]).toBe(255);
    for (const [x, y] of [
      [2, 2],
      [W - 3, 2],
      [2, H - 3],
      [W - 3, H - 3],
    ]) {
      expect(everyone[y * W + x], `${x}, ${y}`).toBe(0);
    }
    let apart = 0;
    for (let i = 0; i < one.length; i++) {
      apart = Math.max(apart, Math.abs(one[i] - everyone[i]));
    }
    expect(apart).toBeLessThanOrEqual(2);
    // The box is round who is there, not round how far the edge fades.
    const { box } = people.persons[0];
    expect(box.x * gw).toBeCloseTo(26, -0.4);
    expect((box.x + box.width) * gw).toBeCloseTo(74, -0.4);
    expect(box.y * gh).toBeCloseTo(24, -0.4);
    expect((box.y + box.height) * gh).toBeCloseTo(72, -0.4);
  });

  it('two people whose edges meet are told apart where they were, none of either left out', () => {
    const [gw, gh] = [80, 40];
    const [W, H] = [320, 160];
    const none = new Uint8ClampedArray(0);
    const found = soft(gw, gh, (x, y) => {
      const disc = (middle: number) =>
        1 - across(Math.hypot(x - middle, y - 20), 11, 14);
      const there = Math.min(1, disc(24) + disc(56));
      return { 0: 1 - there, 4: there };
    });
    const people = splitPeople(found);
    expect(people.persons).toHaveLength(2);
    const of = (who: number | null) =>
      peopleMask(found, people, who, ['person'], none, W, H);
    const [everyone, left, right] = [of(null), of(0), of(1)];
    for (let i = 0; i < everyone.length; i++) {
      // Each pixel is one's or the other's.
      expect(Math.min(left[i], right[i])).toBe(0);
      expect(Math.abs(left[i] + right[i] - everyone[i])).toBeLessThanOrEqual(2);
    }
    const middle = 20 * 4 * W;
    expect(left[middle + 24 * 4]).toBe(right[middle + 56 * 4]);
    expect(right[middle + 24 * 4]).toBe(0);
  });

  it('parts that touch have no seam between them when picked together, and all of what is inside each', () => {
    const [gw, gh] = [40, 60];
    const [W, H] = [160, 240];
    const none = new Uint8ClampedArray(0);
    // Hair over the face, the face over a neck: each turns into the next
    // over some ten cells.
    const found = soft(gw, gh, (_, y) => {
      const face = across(y, 20, 10);
      const body = across(y, 40, 10);
      return { 1: 1 - face, 3: face * (1 - body), 2: face * body };
    });
    const people = splitPeople(found);
    const drawn = (parts: Parameters<typeof peopleMask>[3]) =>
      peopleMask(found, people, 0, parts, none, W, H);
    const least = (mask: Uint8ClampedArray, from: number, to: number) =>
      Math.min(...mask.subarray(from * W, to * W));
    // One alone is all of it inside, and halfway gone where the next begins.
    const hair = drawn(['hair']);
    expect(least(hair, 0, 30)).toBe(255);
    expect(least(hair, 200, H)).toBe(0);
    const skin = drawn(['face-skin']);
    expect(skin[160 * W]).toBeGreaterThan(110);
    expect(skin[160 * W]).toBeLessThan(145);
    // Together: nothing shows through between them.
    expect(least(drawn(['face-skin', 'body-skin']), 120, H)).toBeGreaterThan(
      250,
    );
    expect(least(drawn(['hair', 'face-skin']), 0, 120)).toBeGreaterThan(250);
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
