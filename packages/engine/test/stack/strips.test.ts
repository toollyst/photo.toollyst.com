import { describe, expect, it } from 'vitest';

import { mergeWork } from '../../src/merge-worker/work';
import {
  CoarseFusion,
  type Fusion,
  type FusionShot,
  fuse,
  stripsOf,
} from '../../src/stack/fusion';
import {
  gridRows,
  type PanoramaPlan,
  partSeams,
  stitch,
  stitchLayout,
  stitchSeams,
  wholeShot,
} from '../../src/stack/panorama';

/*
 * A merge shared out among threads (`merge-worker/work.ts`) is the very
 * merge made in one piece.
 */

const COUNT = 3;

/** A shot of waves, with a clear corner and places it may not show. */
function shotOf(k: number, width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  const covered = new Uint8Array(width * height).fill(1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      for (let c = 0; c < 3; c++) {
        data[p * 4 + c] =
          90 + 40 * k + 70 * Math.sin((x + 3 * k) / 5 + c) * Math.cos(y / 7);
      }
      data[p * 4 + 3] = 255;
      if (x < k * 4 && y < 9) covered[p] = 0;
    }
  }
  const share = {
    width: 5,
    height: 4,
    data: Float32Array.from({ length: 20 }, (_, i) => ((i * (k + 3)) % 7) / 6),
  };
  return { data, channels: 4, white: 255, covered, share };
}

/** Where two pictures first differ; -1: nowhere. */
const firstApart = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : b.length;
};

describe('a merge shared out among threads', () => {
  it.each([
    ['hdr', 200, 133],
    ['focus', 200, 133],
    ['hdr', 20, 18],
    ['focus', 41, 300],
  ] as const)(
    'of a %s %i × %i is the one made in one piece',
    (mode, width, height) => {
      const fusion: Fusion = { mode, width, height, count: COUNT };
      const shots = Array.from({ length: COUNT }, (_, k) =>
        shotOf(k, width, height),
      );
      const whole = fuse(fusion, (k) => shots[k]);
      for (const threads of [1, 3, 8]) {
        const plans = stripsOf(fusion, threads);
        expect(plans[0].rows[0]).toBe(0);
        expect(plans[plans.length - 1].rows[1]).toBe(height);
        const answer = mergeWork();
        plans.forEach((plan, job) => {
          answer({ type: 'strip', job, fusion, plan });
        });
        const partOf = (k: number, job: number): FusionShot => {
          const [from, to] = plans[job].read;
          const { data, covered, ...shot } = shots[k];
          return {
            ...shot,
            data: data.slice(from * width * 4, to * width * 4),
            covered: covered.slice(from * width, to * width),
          };
        };
        const coarse = new CoarseFusion(fusion);
        for (let k = 0; k < COUNT; k++) {
          plans.forEach((_, job) => {
            answer({ type: 'weigh', job, shot: partOf(k, job) });
          });
        }
        for (let k = 0; k < COUNT; k++) {
          coarse.add(
            plans.map(
              (_, job) =>
                answer({
                  type: 'add',
                  job,
                  shot: partOf(k, job),
                }) as ReturnType<
                  import('../../src/stack/fusion').FusionStrip['add']
                >,
            ),
          );
        }
        const broad = coarse.made();
        const out = new Uint8ClampedArray(width * height * 4);
        plans.forEach(({ rows }, job) => {
          out.set(
            answer({ type: 'made', job, broad }) as Uint8ClampedArray,
            rows[0] * width * 4,
          );
        });
        const bytes = new Uint8ClampedArray(out.length).fill(255);
        for (let p = 0; p < width * height; p++) {
          for (let c = 0; c < 3; c++) bytes[p * 4 + c] = whole[p * 3 + c] * 255;
        }
        expect(firstApart(out, bytes)).toBe(-1);
        answer({ type: 'done', job: 0 });
        expect(() => answer({ type: 'made', job: 0, broad })).toThrow('let go');
      }
    },
  );

  it('of a panorama is too, each part from its own cells of the seams', () => {
    const width = 160;
    const height = 120;
    const photos = [0, 1, 2].map((k) => ({
      ...shotOf(k, width, height),
      width,
      height,
    }));
    // Each laid 90 pixels on, a little turned.
    const plan: PanoramaPlan = {
      layout: 'perspective',
      focal: null,
      sizes: photos.map(() => ({ width, height })),
      dropped: [],
      placed: photos.map((_, index) => {
        const a = index * 0.03;
        return {
          index,
          h: [
            Math.cos(a),
            -Math.sin(a),
            index * 90,
            Math.sin(a),
            Math.cos(a),
            index * 4,
            0,
            0,
            1,
          ],
        };
      }),
    };
    for (const crop of [false, true]) {
      const whole = stitch(photos, plan, { crop });
      const layout = stitchLayout(plan, 1);
      const shots = plan.placed.map(({ index }) => wholeShot(photos[index]));
      const reach = shots.map(() => new Float32Array(layout.gw * layout.gh));
      const colors = shots.map(
        () => new Float32Array(layout.gw * layout.gh * 3),
      );
      gridRows(layout, shots, reach, colors, 0, layout.gh);
      const seams = stitchSeams(layout, plan, reach, colors, { crop });
      expect(seams.box.width).toBe(whole.width);
      const answer = mergeWork();
      const out = new Uint8ClampedArray(whole.width * whole.height * 4);
      const side = 50;
      for (let y = 0; y < whole.height; y += side) {
        for (let x = 0; x < whole.width; x += side) {
          const part = {
            x,
            y,
            width: Math.min(side, whole.width - x),
            height: Math.min(side, whole.height - y),
          };
          const { data, more } = answer({
            type: 'stitch',
            job: 1,
            ...(x || y ? {} : { plan }),
            scale: 1,
            shots,
            seams: partSeams(layout, seams, part),
            part,
          }) as { data: Uint8ClampedArray; more: unknown };
          expect(more).toBeNull();
          for (let row = 0; row < part.height; row++) {
            out.set(
              data.subarray(row * part.width * 4, (row + 1) * part.width * 4),
              ((y + row) * whole.width + x) * 4,
            );
          }
        }
      }
      expect(firstApart(out, whole.data)).toBe(-1);
    }
  });
});
