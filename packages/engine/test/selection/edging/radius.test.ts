import { describe, expect, it } from 'vitest';

import { PixelBlocks } from '../../../src/selection/edging/pixels';
import { finish, type MaskPart } from '../../../src/selection/edging/plane';
import { foundAgain } from '../../../src/selection/edging/radius';
import { refineEdge } from '../../../src/selection/refine';
import { distanceToShape, invert } from '../../../src/style/alpha';
import {
  errorOver,
  GROUNDS,
  HAIR,
  hair,
  inCells,
  numbers,
  partOf,
  readerOf,
  type Scene,
  whole,
} from './scenes';

const CELL = HAIR.width / 256;

/** How far each pixel is from a mask's half line. */
function fromEdge(data: Uint8ClampedArray, width: number, height: number) {
  const alpha = { data, width, height };
  const out = distanceToShape(alpha);
  const within = distanceToShape(invert(alpha));
  return out.map((far, p) => Math.max(far, within[p]));
}

const found = (scene: Scene, mask: MaskPart, radius: number) =>
  finish(foundAgain(mask, new PixelBlocks(mask.of, readerOf(scene)), radius));

describe('an edge found again along its radius', () => {
  it.each(GROUNDS)(
    'is nearer the truth on a %s ground than the one before it was',
    (ground) => {
      const scene = hair(ground);
      const { width, height, truth, pixels } = scene;
      const cells = inCells(truth, width, height);
      const far = fromEdge(cells, width, height);
      const off = (data: ArrayLike<number>) =>
        errorOver(data, truth, (p) => far[p] <= 40);
      const before = off(cells);
      for (const times of [2, 3]) {
        const radius = times * CELL;
        const old = refineEdge({ data: cells, width, height }, pixels, {
          radius,
          smooth: 0,
          contrast: 0,
          shift: 0,
        });
        const now = off(found(scene, whole(cells, width, height), radius));
        expect(now).toBeLessThan(off(old.data));
        if (times === 3) expect(now).toBeLessThan(before / 2);
      }
    },
  );

  it('leaves what is past the radius to the byte, with no seam where it ends', () => {
    const scene = hair('pattern');
    const { width, height, truth } = scene;
    const cells = inCells(truth, width, height);
    const far = fromEdge(cells, width, height);
    const radius = 24;
    const out = found(scene, whole(cells, width, height), radius);
    let past = 0;
    const steps: number[] = [];
    for (let p = width; p < out.length - width; p++) {
      if (far[p] > radius + 3)
        past = Math.max(past, Math.abs(out[p] - cells[p]));
      // From the last pixel that is as it was to the next.
      if (far[p] < radius - 6 || out[p] !== cells[p]) continue;
      for (const q of [p - 1, p + 1, p - width, p + width]) {
        if (out[q] !== cells[q]) steps.push(Math.abs(out[q] - out[p]));
      }
    }
    expect(past).toBe(0);
    steps.sort((a, b) => a - b);
    expect(steps.length).toBeGreaterThan(1000);
    expect(steps[Math.floor(steps.length * 0.95)]).toBeLessThanOrEqual(8);
  });

  it.each([3, 9, 41])(
    'says the same of a part as of the whole, radius %i',
    (radius) => {
      const scene = hair('blurred');
      const { width, height, truth } = scene;
      const mask = whole(inCells(truth, width, height), width, height);
      const all = whole(found(scene, mask, radius), width, height);
      // Worked out over more than is looked at, as far as it reads.
      const box = { x: 401, y: 163, width: 230, height: 190 };
      const room = Math.ceil(radius * 4) + 8;
      const over = {
        x: Math.max(0, box.x - room),
        y: Math.max(0, box.y - room),
        width: 0,
        height: 0,
      };
      over.width = Math.min(width, box.x + box.width + room) - over.x;
      over.height = Math.min(height, box.y + box.height + room) - over.y;
      const part = partOf(mask, over);
      const some = { ...part, data: found(scene, part, radius) };
      expect(partOf(some, box).data).toEqual(partOf(all, box).data);
    },
  );

  it('takes the steps of a model’s cells off a sharp edge', () => {
    const [width, height] = [1500, 1100];
    const next = numbers(3);
    const edge = (x: number, y: number) => {
      const t = Math.atan2(y - 560, x - 740);
      const r = 330 * (1 + 0.16 * Math.sin(t * 5) + 0.05 * Math.sin(t * 17));
      return r - Math.hypot(x - 740, y - 560);
    };
    const truth = new Float32Array(width * height);
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, p++) {
        const a = Math.max(0, Math.min(1, edge(x + 0.5, y + 0.5) / 1.5 + 0.5));
        truth[p] = a;
        const grain = (next() - 0.5) * 14;
        pixels[p * 4] = 120 + 60 * (a - 0.5) + grain;
        pixels[p * 4 + 1] = 120 - 36 * (a - 0.5) + grain;
        pixels[p * 4 + 2] = 110 + 24 * (a - 0.5) + grain;
        pixels[p * 4 + 3] = 255;
      }
    }
    for (const cell of [6, 14, 23]) {
      const cells = inCells(truth, width, height, cell);
      const out = found(
        { width, height, truth, pixels },
        whole(cells, width, height),
        2 * cell,
      );
      let most = 0;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const p = y * width + x;
          const inside = out[p] >= 128;
          if (inside === out[p + 1] >= 128 && inside === out[p + width] >= 128)
            continue;
          most = Math.max(most, Math.abs(edge(x + 0.5, y + 0.5)));
        }
      }
      expect(most).toBeLessThanOrEqual(2);
    }
  });
});
