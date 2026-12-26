import { describe, expect, it } from 'vitest';

import { firmer } from '../../../src/selection/edging/contrast';
import { EdgeWork } from '../../../src/selection/edging/edged';
import { evened } from '../../../src/selection/edging/even';
import { feathered } from '../../../src/selection/edging/feather';
import { edgeMoved } from '../../../src/selection/edging/move';
import { PixelBlocks } from '../../../src/selection/edging/pixels';
import { finish } from '../../../src/selection/edging/plane';
import { Specks } from '../../../src/selection/edging/specks';
import { smooth } from '../../../src/selection/modify';
import { edgeAlong, inCells, partOf, unlike, whole } from './scenes';

const [W, H] = [1300, 900];

/** A mask whose edge rises over `soft` px where `edge` (px, in is more) is 0. */
function shape(edge: (x: number, y: number) => number, soft: number) {
  const data = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      data[y * W + x] = 255 * (edge(x, y) / soft + 0.5);
    }
  }
  return whole(data, W, H);
}

const SLANT = 0.35;
const line = (x: number, y: number) =>
  (650 - x) * Math.cos(SLANT) + (450 - y) * Math.sin(SLANT);
const round = (x: number, y: number) => 260 - Math.hypot(x - 650, y - 450);

/** The slanted line's edge across it, `reach` px each side; where it is half, from where it was. */
function across(data: Uint8Array | Uint8ClampedArray, reach: number) {
  const to = { dx: Math.cos(SLANT), dy: Math.sin(SLANT) };
  const from = { x: 650 - to.dx * reach, y: 450 - to.dy * reach };
  const { half, width } = edgeAlong({ data, width: W }, from, to, 2 * reach);
  return { half: half - reach, width };
}

/** The same of the round one, straight to the right. */
function outward(data: Uint8Array | Uint8ClampedArray, reach: number) {
  const from = { x: 910 - reach, y: 450 };
  const to = { dx: 1, dy: 0 };
  const { half, width } = edgeAlong({ data, width: W }, from, to, 2 * reach);
  return { half: half - reach, width };
}

/** An edge is as soft as it was: within 10 % or half a pixel. */
const asSoft = (now: number, was: number) =>
  expect(Math.abs(now - was)).toBeLessThanOrEqual(Math.max(0.5, was * 0.1));

describe('an edge moved', () => {
  it.each([0.5, 2.5, 10, 57, 100, 140])(
    '%d px goes so far, out and in, as soft as it was',
    (by) => {
      for (const soft of [2, 66]) {
        const straight = shape(line, soft);
        const curved = shape(round, soft);
        const [flat, bent] = [
          across(straight.data, 220),
          outward(curved.data, 220),
        ];
        for (const way of [by, -by]) {
          const now = across(finish(edgeMoved(straight, way)), 220);
          expect(Math.abs(now.half - flat.half - way)).toBeLessThanOrEqual(0.5);
          asSoft(now.width, flat.width);
          const out = outward(finish(edgeMoved(curved, way)), 220);
          expect(Math.abs(out.half - bent.half - way)).toBeLessThanOrEqual(0.5);
          asSoft(out.width, bent.width);
        }
      }
    },
  );

  it('roughly, under a hand that waits, goes as far, by parts of a pixel too', () => {
    for (const soft of [2, 66]) {
      const mask = shape(line, soft);
      const was = across(mask.data, 60).half;
      for (const by of [0.3, 3.5, -12.8]) {
        const now = across(finish(edgeMoved(mask, by, true)), 60).half;
        expect(Math.abs(now - was - by)).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it('by nothing, and all in or all out, is as it was', () => {
    const mask = shape(round, 40);
    expect(unlike(finish(edgeMoved(mask, 0)), mask.data)).toBe(0);
    const all = whole(new Uint8Array(W * H).fill(255), W, H);
    expect(unlike(finish(edgeMoved(all, -30)), all.data)).toBe(0);
  });

  it('says the same of a part as of the whole', () => {
    const mask = shape(round, 40);
    const all = whole(finish(edgeMoved(mask, -31.5)), W, H);
    const box = { x: 700, y: 300, width: 200, height: 200 };
    const over = { x: 660, y: 260, width: 280, height: 280 };
    const part = partOf(mask, over);
    const some = { ...part, data: finish(edgeMoved(part, -31.5)) };
    expect(partOf(some, box).data).toEqual(partOf(all, box).data);
  });
});

describe('an edge evened', () => {
  it.each([5, 10, 20, 90, 300])(
    'over %i px stays as soft, where it was',
    (amount) => {
      for (const soft of [2, 20, 66]) {
        const mask = shape(line, soft);
        const was = across(mask.data, 120);
        const now = across(finish(evened(mask, amount)), 120);
        expect(Math.abs(now.half - was.half)).toBeLessThanOrEqual(0.5);
        asSoft(now.width, was.width);
      }
    },
  );

  it.each([14, 23])(
    'takes the steps of cells of %i px off, hard or soft',
    (cell) => {
      const truth = Float32Array.from(shape(line, 1).data, (v) => v / 255);
      for (const soft of [false, true]) {
        const cells = whole(inCells(truth, W, H, cell), W, H);
        const mask = soft
          ? { ...cells, data: finish(feathered(cells, 24)) }
          : cells;
        const rough = (data: Uint8Array | Uint8ClampedArray) => {
          const at: number[] = [];
          const to = { dx: Math.cos(SLANT), dy: Math.sin(SLANT) };
          for (let k = -150; k <= 150; k++) {
            const from = {
              x: 650 - to.dy * k - to.dx * 80,
              y: 450 + to.dx * k - to.dy * 80,
            };
            at.push(edgeAlong({ data, width: W }, from, to, 160).half);
          }
          const mean = at.reduce((sum, each) => sum + each, 0) / at.length;
          return Math.sqrt(
            at.reduce((sum, each) => sum + (each - mean) ** 2, 0) / at.length,
          );
        };
        const even = rough(finish(evened(mask, 2 * cell)));
        expect(even).toBeLessThan(rough(mask.data) * (soft ? 0.8 : 0.5));
        // About as even as blurring it and cutting it again at its half.
        const cut = smooth(
          { data: new Uint8ClampedArray(mask.data), width: W, height: H },
          2 * cell,
        );
        expect(even).toBeLessThan(rough(cut.data) * 1.1 + 0.05);
      }
    },
  );

  it('says the same of a part as of the whole', () => {
    const cells = whole(
      inCells(
        Float32Array.from(shape(round, 1).data, (v) => v / 255),
        W,
        H,
        14,
      ),
      W,
      H,
    );
    const all = whole(finish(evened(cells, 12)), W, H);
    const box = { x: 760, y: 330, width: 190, height: 170 };
    const over = { x: 700, y: 270, width: 310, height: 290 };
    const part = partOf(cells, over);
    const some = { ...part, data: finish(evened(part, 12)) };
    expect(partOf(some, box).data).toEqual(partOf(all, box).data);
  });
});

describe('a smooth edge evened', () => {
  it.each([0.02, 0.1, 0.35, 0.7])(
    'a straight one is as it was, slanted by %d',
    (slant) => {
      const [width, height] = [400, 300];
      const data = new Uint8ClampedArray(width * height);
      for (let y = 0, p = 0; y < height; y++) {
        for (let x = 0; x < width; x++, p++) {
          // How much of the pixel is in, as a drawn edge has it.
          let sum = 0;
          for (let k = 0; k < 64; k++) {
            const px = x + ((k % 8) + 0.5) / 8;
            const py = y + (Math.floor(k / 8) + 0.5) / 8;
            if (
              (200 - px) * Math.cos(slant) + (150 - py) * Math.sin(slant) >
              0
            ) {
              sum++;
            }
          }
          data[p] = (255 * sum) / 64;
        }
      }
      for (const amount of [2, 5, 12]) {
        const even = finish(evened(whole(data, width, height), amount));
        let [most, sum, many] = [0, 0, 0];
        for (let y = 60; y < height - 60; y++) {
          for (let x = 40; x < width - 40; x++) {
            const p = y * width + x;
            const by = Math.abs(even[p] - data[p]);
            most = Math.max(most, by);
            if (data[p] && data[p] < 255) {
              sum += by;
              many++;
            }
          }
        }
        expect(most).toBeLessThanOrEqual(24);
        expect(sum / many).toBeLessThan(2);
      }
    },
  );
});

describe('an edge feathered', () => {
  it.each([3, 24, 120])('by %i px is where it was and that soft', (feather) => {
    const mask = shape(line, 1);
    const out = across(finish(feathered(mask, feather)), 200);
    expect(Math.abs(out.half - across(mask.data, 200).half)).toBeLessThan(0.7);
    // From 90 to 10 % of a Gaussian whose spread is half the feather.
    const wide = (2.56 * feather) / 2;
    expect(Math.abs(out.width - wide)).toBeLessThan(0.6 + wide * 0.06);
  });
});

describe('specks', () => {
  const cell = 14;
  /** Cells in, on their own; and cells out, in a large box. */
  function cells(pieces: [number, number, number, number][]) {
    const across = Math.ceil(W / cell);
    const truth = new Float32Array(W * H);
    const put = (
      [x, y, w, h]: [number, number, number, number],
      value: number,
    ) => {
      for (let j = y * cell; j < Math.min(H, (y + h) * cell); j++) {
        for (let i = x * cell; i < Math.min(W, (x + w) * cell); i++) {
          truth[j * W + i] = value;
        }
      }
    };
    put([across - 40, 20, 30, 30], 1);
    for (const piece of pieces) {
      put(piece, truth[(piece[1] * W + piece[0]) * cell] ? 0 : 1);
    }
    return whole(inCells(truth, W, H, cell), W, H);
  }
  const most = (data: Uint8Array, [x, y, w, h]: number[], pad = 1) => {
    let [low, high] = [255, 0];
    for (let j = (y - pad) * cell; j < (y + h + pad) * cell; j++) {
      for (let i = (x - pad) * cell; i < (x + w + pad) * cell; i++) {
        low = Math.min(low, data[j * W + i]);
        high = Math.max(high, data[j * W + i]);
      }
    }
    return [low, high];
  };

  it('smaller than a square go, and holes fill, skirts and all; larger stay', () => {
    const small: [number, number, number, number][] = [
      [5, 5, 1, 1],
      [12, 5, 2, 1],
      [20, 5, 1, 3],
    ];
    const holes: [number, number, number, number][] = [
      [60, 30, 1, 1],
      [66, 34, 2, 1],
    ];
    const mask = cells([...small, ...holes, [30, 10, 3, 3]]);
    const out = new Specks(mask).without(2 * cell);
    for (const each of small) expect(most(out, each)).toEqual([0, 0]);
    for (const each of holes) expect(most(out, each)).toEqual([255, 255]);
    // A thing of three by three cells is as it was.
    const box = { x: 28 * cell, y: 8 * cell, width: 98, height: 98 };
    expect(partOf(whole(out, W, H), box).data).toEqual(partOf(mask, box).data);
  });

  it('as Auto asks, less than two by two cells go; what is a corner off a larger one is of it', () => {
    const mask = cells([
      // An L of three.
      [5, 5, 2, 1],
      [5, 6, 1, 1],
      [12, 5, 2, 2],
      // A row of single ones, each a corner off the next, down to a body.
      [30, 10, 1, 1],
      [31, 11, 1, 1],
      [32, 12, 6, 6],
    ]);
    const out = new Specks(mask).without(1.9 * cell);
    expect(most(out, [5, 5, 2, 2])).toEqual([0, 0]);
    for (const [x, y, w, h] of [
      [12, 5, 2, 2],
      [30, 10, 8, 8],
    ]) {
      const box = {
        x: (x - 1) * cell,
        y: (y - 1) * cell,
        width: (w + 2) * cell,
        height: (h + 2) * cell,
      };
      expect(partOf(whole(out, W, H), box).data).toEqual(
        partOf(mask, box).data,
      );
    }
  });

  it('none asked for, the mask is as it was', () => {
    const mask = cells([[5, 5, 1, 1]]);
    expect(unlike(new Specks(mask).without(0), mask.data)).toBe(0);
  });
});

describe('contrast', () => {
  it('makes a soft edge firmer about its half', () => {
    const mask = shape(line, 66);
    const out = firmer(new Uint8Array(mask.data), 100);
    const was = across(mask.data, 120);
    const now = across(out, 120);
    expect(now.width).toBeLessThan(was.width / 5);
    expect(Math.abs(now.half - was.half)).toBeLessThan(0.3);
    const as = firmer(new Uint8Array(mask.data), 0);
    expect(unlike(as, mask.data)).toBe(0);
  });
});

describe('in whole', () => {
  const settings = {
    specks: 0,
    even: 0,
    radius: 0,
    contrast: 0,
    move: 6,
    strokes: [],
  };
  const moved = (data: Uint8ClampedArray, whole: boolean) =>
    finish(
      new EdgeWork(
        { width: W, height: H },
        data,
        new PixelBlocks({ width: W, height: H }, () => {
          throw new Error('It looked at the picture.');
        }),
      ).refined({ ...settings, whole }),
    );
  const at = (data: Uint8Array, x: number, y = 450) => data[y * W + x];

  it('what is half there is all there, what is only soft is not, and none of it is past the move', () => {
    const data = new Uint8ClampedArray(shape(round, 40).data);
    const box = (x: number, value: number, wide = 20) => {
      for (let y = 440; y < 460; y++) {
        for (let i = x; i < x + wide; i++) data[y * W + i] = value;
      }
    };
    // By half; by a quarter beside one by half; and by less than half alone.
    box(1000, 140);
    box(1050, 70, 40);
    box(1090, 140);
    box(1200, 120);
    const out = moved(data, true);
    for (const x of [650, 1010, 1060, 1100]) expect(at(out, x)).toBe(255);
    for (const x of [980, 1035, 1125, 1210]) expect(at(out, x)).toBe(0);
    // Its soft edge, 40 px of it, is in whole down to a quarter: 10 px past
    // its half, and then moved.
    const edge = outward(out, 60).half - outward(data, 60).half;
    expect(Math.abs(edge - 16)).toBeLessThanOrEqual(1);
    // Not in whole, each stays as much there as it was.
    const as = moved(data, false);
    expect(at(as, 1010)).toBe(140);
    expect(at(as, 1210)).toBe(120);
  });

  it('one in nowhere by half is as it was', () => {
    const data = new Uint8ClampedArray(W * H).fill(120);
    expect(at(moved(data, true), 650)).toBe(120);
  });
});
