import { afterEach, describe, expect, it } from 'vitest';

import type { Brush, Stroke } from '../../../src/core/types';
import {
  NOTHING_PAINTED,
  type PaintedSoFar,
  paintingFrom,
} from '../../../src/layers/paint/gpu';
import { paint } from '../../../src/layers/paint/spec';
import { setMemoryBudget, trim } from '../../../src/render/cache';
import { CoverCanvas } from '../../../src/render/drawing';
import { ExactDrawing } from '../../../src/render/drawing-exact';
import { liquifyField } from '../../../src/render/strokes/liquify';
import {
  drawnSoFar,
  forgetStrokeDrawings,
  keepDrawn,
  letGoStrokeDrawings,
  strokeDrawingBytes,
  strokeKeys,
  strokesPainted,
} from '../../../src/render/strokes/stroke-cache';
import { normalizeProps } from '../../../src/schema';

/*
 * Strokes are values with no count (RT-139, the user, 2026-10-25), and a
 * layer draws only a new stroke over what the earlier ones drew, kept by
 * a key of every stroke so far: the cost of the n-th stroke does not grow
 * with n, and what is drawn is exactly what drawing them all again draws.
 */

afterEach(() => {
  forgetStrokeDrawings();
  setMemoryBudget(1024 * 1024 * 1024);
});

type CpuUsage = { user: number; system: number };
const host = globalThis as { process?: { cpuUsage?: () => CpuUsage } };

/** This process's CPU time so far, in ms; the wall clock where there is none. */
function cpuNow(): number {
  const usage = host.process?.cpuUsage?.();
  return usage ? (usage.user + usage.system) / 1000 : performance.now();
}

/** Whether two float pictures hold the same bits. */
const sameBits = (a: Float32Array, b: Float32Array) =>
  a.length === b.length &&
  new Uint32Array(a.buffer, a.byteOffset, a.length).every(
    (bits, i) => bits === new Uint32Array(b.buffer, b.byteOffset, b.length)[i],
  );

describe('the kept drawings', () => {
  const strokes = ['a', 'b', 'c', 'd'];

  it('has a key for each run of strokes, a changed stroke changing the runs past it', () => {
    const keys = strokeKeys('base', strokes);
    expect(keys).toHaveLength(5);
    expect(new Set(keys).size).toBe(5);
    expect(strokeKeys('base', strokes)).toEqual(keys);
    const changed = strokeKeys('base', ['a', 'B', 'c', 'd']);
    expect(changed.slice(0, 2)).toEqual(keys.slice(0, 2));
    expect(changed.slice(2).some((key) => keys.includes(key))).toBe(false);
    expect(strokeKeys('other', strokes)[1]).not.toBe(keys[1]);
    // What a stroke reads counts: another picture, another drawing.
    const reading = strokeKeys('base', strokes, (i) => (i === 2 ? 'p1' : ''));
    expect(reading.slice(0, 3)).toEqual(keys.slice(0, 3));
    expect(reading[3]).not.toBe(keys[3]);
  });

  it('finds the longest run drawn, and keeps it and the one it went on from', () => {
    const keys = strokeKeys('base', strokes);
    const closed: string[] = [];
    const close = (value: string) => closed.push(value);
    const before = strokesPainted();
    expect(drawnSoFar(keys)).toBeNull();
    keepDrawn(keys.slice(0, 2), null, 'one', 10, close);
    expect(drawnSoFar(keys)).toEqual({ done: 1, value: 'one' });
    keepDrawn(keys.slice(0, 3), 1, 'two', 10, close);
    keepDrawn(keys.slice(0, 4), 2, 'three', 10, close);
    // The one before the run it went on from goes.
    expect(closed).toEqual(['one']);
    expect(drawnSoFar(keys)).toEqual({ done: 3, value: 'three' });
    // An undo of the last stroke finds its drawing.
    expect(drawnSoFar(keys.slice(0, 3))).toEqual({ done: 2, value: 'two' });
    expect(strokeDrawingBytes()).toBe(20);
    // Nothing is kept for a run already kept, or for no strokes.
    keepDrawn(keys.slice(0, 4), 3, 'again', 10, close);
    keepDrawn(keys.slice(0, 1), null, 'none', 10, close);
    expect(closed).toEqual(['one', 'again', 'none']);
    // Each stroke counted as it was painted, once.
    expect(strokesPainted() - before).toBe(3);
  });

  it('lets the least recently used go, the newest last, in the one budget', () => {
    const closed: string[] = [];
    const close = (value: string) => closed.push(value);
    for (const name of ['p', 'q', 'r']) {
      keepDrawn(strokeKeys(name, ['x']), null, name, 100, close);
    }
    expect(letGoStrokeDrawings(150, 2)).toBe(100);
    expect(closed).toEqual(['p']);
    expect(letGoStrokeDrawings(1000, 2)).toBe(0);
    // The worker's trim counts them with every other pixel it keeps.
    setMemoryBudget(150);
    trim();
    expect(closed).toEqual(['p', 'q']);
    expect(strokeDrawingBytes()).toBe(100);
  });
});

describe('liquify, stroke by stroke', () => {
  const W = 1024;
  const H = 768;
  const pushed = (i: number, length = 0.25): Stroke => {
    const x = ((i * 37) % 100) / 100;
    const y = ((i * 61) % 100) / 100;
    return {
      erase: false,
      size: 3,
      mode: (['push', 'bloat', 'pucker', 'twirl', 'push'] as const)[i % 5],
      strength: 40,
      points: [x, y, x + length / 2, y + length / 3, x + length, y],
    };
  };

  const fieldsEqual = (
    a: ReturnType<typeof liquifyField>,
    b: ReturnType<typeof liquifyField>,
  ) =>
    !!a &&
    !!b &&
    sameBits(a.dx, b.dx) &&
    sameBits(a.dy, b.dy) &&
    a.touched.every((n, i) => n === b.touched[i]);

  it('moves the field on stroke by stroke exactly as all the strokes at once', () => {
    const strokes = Array.from({ length: 40 }, (_, i) => pushed(i));
    for (let n = 1; n <= strokes.length; n++) {
      liquifyField(strokes.slice(0, n), W, H);
    }
    const kept = liquifyField(strokes, W, H);
    forgetStrokeDrawings();
    const fresh = liquifyField(strokes, W, H);
    expect(fieldsEqual(kept, fresh)).toBe(true);
    // An earlier stroke changed: drawn again from there, still exact.
    const changed = strokes.map((stroke, i) =>
      i === 10 ? { ...stroke, strength: 90 } : stroke,
    );
    const again = liquifyField(changed, W, H);
    forgetStrokeDrawings();
    expect(fieldsEqual(again, liquifyField(changed, W, H))).toBe(true);
    expect(fieldsEqual(again, fresh)).toBe(false);
  });

  it('moves the field by all of 2000 strokes, a hundred more at a time', () => {
    const strokes = Array.from({ length: 2_000 }, (_, i) => pushed(i, 0.1));
    let field = null;
    for (let n = 100; n <= strokes.length; n += 100) {
      field = liquifyField(strokes.slice(0, n), W, H);
    }
    forgetStrokeDrawings();
    const fresh = liquifyField(strokes, W, H);
    expect(fieldsEqual(field, fresh)).toBe(true);
    // The last stroke counts: without it, another field.
    forgetStrokeDrawings();
    expect(fieldsEqual(liquifyField(strokes.slice(0, -1), W, H), fresh)).toBe(
      false,
    );
  }, 120_000);

  it('adds the 1000th stroke about as fast as the 50th', () => {
    const strokes = Array.from({ length: 1_000 }, (_, i) => pushed(i, 0.4));
    /** The least CPU time of adding one more stroke to the first `n - 1`. */
    const adding = (n: number) => {
      liquifyField(strokes.slice(0, n - 1), W, H);
      let best = Number.POSITIVE_INFINITY;
      for (let rep = 0; rep < 5; rep++) {
        // A new last stroke each time: drawn over the n − 1 kept.
        const last = { ...strokes[n - 1], strength: 30 + rep };
        const start = cpuNow();
        liquifyField([...strokes.slice(0, n - 1), last], W, H);
        best = Math.min(best, cpuNow() - start);
      }
      return best;
    };
    const fiftieth = adding(50);
    const thousandth = adding(1_000);
    // Drawing all of them again would take some twenty times as long.
    expect(thousandth).toBeLessThan(Math.max(fiftieth, 5) * 4);
  }, 120_000);
});

describe('paint strokes on the GPU engine’s floats, stroke by stroke', () => {
  const S = 48;
  const stroke = (i: number, brush: Brush): Stroke => ({
    erase: i % 7 === 6,
    size: 18,
    color: ['#20a0ff', '#ff4020', '#30c040'][i % 3],
    points: [
      ((i * 13) % 10) / 10,
      ((i * 7) % 10) / 10,
      ((i * 3 + 5) % 10) / 10,
      ((i * 11 + 2) % 10) / 10,
    ],
    brush,
  });
  const brushes: Brush[] = [
    { hardness: 40, spacing: 20 },
    { mixer: true, dirty: true, wet: 60, load: 50, mix: 50 },
    { hardness: 80, spacing: 15, sizeJitter: 50, angleJitter: 30 },
    { texture: 'canvas', textureDepth: 60 },
    { mixer: true, dirty: true, wet: 80, load: 20, mix: 70, sampleAll: true },
  ];
  const strokes = Array.from({ length: 24 }, (_, i) =>
    stroke(i, brushes[i % brushes.length]),
  );
  const under = async () => {
    const floats = new Float32Array(S * S * 4);
    for (let p = 0; p < S * S; p++) floats.set([0.9, 0.5, 0.1, 1], p * 4);
    return floats;
  };
  const image = { width: S, height: S };

  /** The strokes laid on the CPU's exact floats, from `from` over `on`. */
  async function laid(
    count: number,
    symmetry: string,
    from: PaintedSoFar = NOTHING_PAINTED,
    on?: Float32Array,
  ) {
    const props = normalizeProps(paint.props, {
      strokes: strokes.slice(0, count),
      symmetry,
    });
    const sink = new ExactDrawing(S, S, on);
    const far = await paintingFrom(image, props, under)(
      sink,
      new CoverCanvas(S, S),
      from,
    );
    return { floats: sink.finish(), far };
  }

  for (const symmetry of ['none', 'vertical']) {
    it(`lays the rest over the strokes so far exactly as all at once (${symmetry})`, async () => {
      const all = await laid(strokes.length, symmetry);
      for (const done of [1, 5, 12, 23]) {
        const first = await laid(done, symmetry);
        expect(first.far.done).toBe(done);
        const rest = await laid(
          strokes.length,
          symmetry,
          first.far,
          first.floats,
        );
        expect(sameBits(rest.floats, all.floats)).toBe(true);
        expect(rest.far).toEqual(all.far);
      }
    });
  }
});
