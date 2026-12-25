import { describe, expect, it } from 'vitest';
import { depthAmount, layPainted } from '../../src/filters/depth-blur';
import { type DepthMap, NO_DEPTH } from '../../src/selection/depth';
import { depthView } from '../../src/selection/depth-view';
import { depthByColor } from '../../src/selection/edging/guided-all';
import { finish } from '../../src/selection/edging/plane';
import { boxesOf, disc } from '../filters/depth-scenes';

/* What is in focus and how far the rest is, to look at. */

const colors = {
  near: [250, 150, 0],
  far: [0, 50, 250],
  sharp: [255, 255, 255],
} as const;
const row = (...data: number[]): DepthMap => ({
  width: data.length,
  height: 1,
  data: Float32Array.from(data),
});
const cells = (rgba: Uint8ClampedArray) =>
  Array.from({ length: rgba.length / 4 }, (_, i) => [
    ...rgba.slice(i * 4, i * 4 + 4),
  ]);

const focus = { focus: 90, range: 2, fade: 0 };
const span = { near: 80, far: 100 };

describe('a depth looked at', () => {
  it('goes from the near color to the far one over what shows, white in focus', () => {
    const [near, sharp, far, nothing] = cells(
      depthView(row(80, 90, 100, NO_DEPTH), focus, span, colors),
    );
    expect(near.slice(0, 3)).toEqual([250, 150, 0]);
    expect(sharp.slice(0, 3)).toEqual([255, 255, 255]);
    expect(far.slice(0, 3)).toEqual([0, 50, 250]);
    expect(near[3]).toBe(far[3]);
    expect(nothing).toEqual([0, 0, 0, 0]);
  });

  it('nearer or farther than what shows is as its ends', () => {
    const [near, far] = cells(
      depthView(
        row(20, 100),
        { focus: 60, range: 0, fade: 0 },
        { near: 40, far: 80 },
        colors,
      ),
    );
    expect(near.slice(0, 3)).toEqual([250, 150, 0]);
    expect(far.slice(0, 3)).toEqual([0, 50, 250]);
  });

  it('what was painted sharp is white, and blurry is its depth’s color', () => {
    const paint = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
    const [painted, blurry] = cells(
      depthView(row(80, 90), focus, span, colors, paint),
    );
    expect(painted.slice(0, 3)).toEqual([255, 255, 255]);
    expect(blurry.slice(0, 3)).toEqual([125, 100, 125]);
  });
});

describe('what is looked at and what is made', () => {
  /** Painted round a middle (0–1): black, stays sharp; white, all blurred. */
  const dabs = (width: number, height: number) => {
    const out = new Uint8ClampedArray(width * height * 4);
    for (const { x, y, round, color } of [
      { x: 0.12, y: 0.2, round: 0.06, color: 0 },
      { x: 0.5, y: 0.45, round: 0.05, color: 255 },
    ]) {
      for (let j = 0, i = 0; j < height; j++) {
        for (let k = 0; k < width; k++, i += 4) {
          const across = (k + 0.5) / width - x;
          const down = (((j + 0.5) / height - y) * height) / width;
          if (Math.hypot(across, down) < round) {
            out.fill(color, i, i + 3);
            out[i + 3] = 255;
          }
        }
      }
    }
    return out;
  };

  for (const [color, wall] of [
    [30, 220],
    [220, 40],
  ]) {
    it(`a disc of ${color} on ${wall}, and what is painted, are in focus in both within a cell of the map`, () => {
      const { data, width, height, map } = disc(color, wall, 1);
      const zone = { focus: 0, range: 15, fade: 30 };
      const fine = finish(
        depthByColor(map, { width, height }, boxesOf(data, width)),
      );
      const amount = depthAmount({ fine, map }, null, width, height, zone);
      layPainted(amount, dabs(width, height));
      const view = depthView(
        map,
        zone,
        { near: 0, far: 100 },
        { near: [255, 0, 0], far: [255, 0, 0], sharp: [255, 255, 255] },
        dabs(map.width, map.height),
      );
      /** Whether a cell round this one is, or isn't, shown in focus. */
      const round = (cx: number, cy: number, sharp: boolean) => {
        for (let y = cy - 1; y <= cy + 1; y++) {
          for (let x = cx - 1; x <= cx + 1; x++) {
            if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
            const white = view[(y * map.width + x) * 4 + 1] >= 250;
            if (white === sharp) return true;
          }
        }
        return false;
      };
      let [apart, inFocus] = [0, 0];
      for (let y = 0, p = 0; y < height; y++) {
        for (let x = 0; x < width; x++, p++) {
          const sharp = amount[p] < 0.02;
          if (sharp) inFocus++;
          const [cx, cy] = [x, y].map((at) => Math.floor(at / 3));
          if (!round(cx, cy, sharp)) apart++;
        }
      }
      expect(inFocus).toBeGreaterThan(1000);
      expect(apart).toBe(0);
    });
  }
});
