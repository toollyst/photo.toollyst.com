import { describe, expect, test } from 'vitest';
import { seededRandom } from '../../src/render/random';
import type { Pixels } from '../../src/retouch/pixels';
import {
  BLOCKS,
  CELLS,
  halfSteps,
  joined,
  type Quilt,
  quiltSteps,
} from '../../src/retouch/quilt';
import { laidSteps } from '../../src/retouch/quilt-lay';
import { finish, type Steps } from '../../src/selection/edging/plane';

type Look = (x: number, y: number) => number;

/** A box of cells the model drew in, on the 512-cell square. */
const HOLE = { left: 200, top: 210, right: 300, bottom: 290 };
const isHole = (x: number, y: number) =>
  x >= HOLE.left && x < HOLE.right && y >= HOLE.top && y < HOLE.bottom;

/** The photo and what the model drew in its hole, both by a gray at a cell. */
function drawnOf(
  photo: Look,
  model: Look,
  thin: Look = () => 0,
  inside = isHole,
) {
  const given = new Uint8ClampedArray(CELLS * CELLS * 4);
  const drawn = new Uint8ClampedArray(CELLS * CELLS * 3);
  const missing = new Uint8Array(CELLS * CELLS);
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) {
      const at = y * CELLS + x;
      if (!inside(x, y)) {
        given.fill(photo(x, y), at * 4, at * 4 + 3);
        given[at * 4 + 3] = 255;
      }
      drawn.fill(model(x, y), at * 3, at * 3 + 3);
      missing[at] = thin(x, y);
    }
  }
  return { given, drawn, thin: missing };
}

/** A cell's value faded from its middle into the next's, as a drawing is stretched. */
function stretched(model: Look, x: number, y: number): number {
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  const [tx, ty] = [x - cx, y - cy];
  const top = model(cx, cy) * (1 - tx) + model(cx + 1, cy) * tx;
  const low = model(cx, cy + 1) * (1 - tx) + model(cx + 1, cy + 1) * tx;
  return top * (1 - ty) + low * ty;
}

/** The same at `scale` pixels a cell: the photo, its hole, and the drawing stretched. */
function atSize(scale: number, photo: Look, model: Look, inside = isHole) {
  const side = CELLS * scale;
  const picture: Pixels = {
    width: side,
    height: side,
    data: new Uint8ClampedArray(side * side * 4).fill(255),
  };
  const filled = { ...picture, data: new Uint8ClampedArray(picture.data) };
  const hole = new Uint8Array(side * side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const at = y * side + x;
      const [cx, cy] = [x / scale, y / scale];
      hole[at] = inside(Math.floor(cx), Math.floor(cy)) ? 1 : 0;
      // What was in the hole is nowhere to be seen after: bright red.
      if (hole[at]) picture.data.set([255, 0, 0], at * 4);
      else picture.data.fill(photo(cx, cy), at * 4, at * 4 + 3);
      const value = hole[at]
        ? stretched(model, cx + 0.5 / scale - 0.5, cy + 0.5 / scale - 0.5)
        : photo(cx, cy);
      filled.data.fill(value, at * 4, at * 4 + 3);
    }
  }
  return { picture, hole, filled };
}

/** Noise that is the same wherever it is asked for, `size` pixels a grain of a cell's. */
function grainOf(amount: number, size = 0.25): Look {
  const random = seededRandom(3);
  const table = Float32Array.from({ length: 1 << 16 }, () => random() - 0.5);
  return (x, y) =>
    table[
      (Math.floor(x / size) * 7919 + Math.floor(y / size) * 104729) & 65535
    ] * amount;
}

const inHole = (
  { width, data }: Pixels,
  hole: Uint8Array,
  of: (value: number, at: number) => number,
) => {
  let sum = 0;
  let count = 0;
  for (let y = 1; y < width - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const at = y * width + x;
      if (!hole[at] || !hole[at - 1] || !hole[at - width]) continue;
      sum += of(data[at * 4], at);
      count++;
    }
  }
  return sum / count;
};

/** How much neighbors differ there: the grain. */
const roughness = (pixels: Pixels, hole: Uint8Array) =>
  inHole(pixels, hole, (value, at) =>
    Math.abs(value - pixels.data[(at - 1) * 4]),
  );

function fill(
  photo: Look,
  model: Look,
  scale = 2,
  amount = 1,
  inside = isHole,
) {
  const quilt = finish(quiltSteps(drawnOf(photo, model, () => 0, inside)));
  const { picture, hole, filled } = atSize(scale, photo, model, inside);
  const before = { ...filled, data: new Uint8ClampedArray(filled.data) };
  const after = finish(laidSteps(quilt, picture, hole, filled, amount));
  return { quilt, picture, hole, before, after };
}

describe('the photo’s texture over what a model drew', () => {
  const grain = grainOf(60);
  const slope: Look = (x, y) => 90 + x * 0.1 + y * 0.05;
  const road: Look = (x, y) => slope(x, y) + grain(x, y);

  test('a smooth drawing gets the grain round it, in its own light', () => {
    const { picture, hole, before, after } = fill(road, slope);
    const outside = hole.map((inside) => 1 - inside);
    const round = roughness(picture, outside);
    expect(roughness(before, hole)).toBeLessThan(round * 0.1);
    const now = roughness(after, hole);
    expect(now).toBeGreaterThan(round * 0.8);
    expect(now).toBeLessThan(round * 1.2);
    // The light is the drawing's.
    const light = inHole(after, hole, (value) => value);
    expect(Math.abs(light - inHole(before, hole, (v) => v))).toBeLessThan(1);
  });

  test('a strip across it that was drawn smooth, a wire’s, is no line: it gets it too', () => {
    const wire = (x: number, y: number) => x > 4 && y >= 104 && y < 134;
    const { picture, hole, after } = fill(road, slope, 2, 1, wire);
    const round = roughness(
      picture,
      hole.map((inside) => 1 - inside),
    );
    expect(roughness(after, hole)).toBeGreaterThan(round * 0.8);
    expect(roughness(after, hole)).toBeLessThan(round * 1.2);
  });

  test('only the hole changes, and nothing of what was in it comes back', () => {
    const { picture, hole, before, after } = fill(road, slope);
    for (let at = 0; at < hole.length; at++) {
      const [red, green, blue] = after.data.subarray(at * 4, at * 4 + 3);
      if (!hole[at]) {
        if (red !== before.data[at * 4]) expect.fail(`changed at ${at}`);
        continue;
      }
      // The photo is gray: any red is what was taken away.
      if (red - green > 2 || red - blue > 2) expect.fail(`red at ${at}`);
    }
    expect(picture.data[(250 * 2 * picture.width + 250 * 2) * 4 + 1]).toBe(0);
  });

  test('no piece ends in a cut: neighbors differ no more in it than round it', () => {
    // Blades a few pixels wide: a cut across one is a step nowhere else.
    const blades = grainOf(110, 0.5);
    const meadow: Look = (x, y) => {
      const [cx, cy] = [Math.floor(x / 2) * 2, Math.floor(y / 2) * 2];
      const [tx, ty] = [(x - cx) / 2, (y - cy) / 2];
      const top = blades(cx, cy) * (1 - tx) + blades(cx + 2, cy) * tx;
      const low = blades(cx, cy + 2) * (1 - tx) + blades(cx + 2, cy + 2) * tx;
      return 110 + top * (1 - ty) + low * ty;
    };
    const { picture, hole, after } = fill(meadow, () => 110, 5);
    const outside = hole.map((inside) => 1 - inside);
    /** The step between neighbors only one in a thousand is over. */
    const steepest = ({ width, data }: Pixels, where: Uint8Array) => {
      const steps: number[] = [];
      for (let at = 1; at < where.length; at++) {
        if (at % width && where[at] && where[at - 1]) {
          steps.push(Math.abs(data[at * 4] - data[(at - 1) * 4]));
        }
      }
      return steps.sort((a, b) => a - b)[Math.floor(steps.length * 0.999)];
    };
    expect(steepest(after, hole)).toBeLessThan(
      steepest(picture, outside) * 1.35,
    );
  });

  test('as much of it as asked: none is the drawing itself, half is half way', () => {
    const none = fill(road, slope, 2, 0);
    // Counted: `toEqual` takes seconds for millions of them.
    expect(none.after.data.findIndex((v, i) => v !== none.before.data[i])).toBe(
      -1,
    );
    const half = fill(road, slope, 2, 0.5);
    const all = fill(road, slope, 2, 1);
    const [a, b] = [
      roughness(half.after, half.hole),
      roughness(all.after, all.hole),
    ];
    expect(a / b).toBeGreaterThan(0.4);
    expect(a / b).toBeLessThan(0.6);
  });

  test('lines the model drew stay where and as they are', () => {
    // A wall of even bands: the drawing goes on with them.
    const bands: Look = (_, y) => (Math.floor(y / 16) % 2 ? 170 : 70);
    const { before, after, hole, quilt } = fill(bands, bands);
    const middle = Math.floor(250 / 8) * BLOCKS + Math.floor(250 / 8);
    expect(quilt.crisp[middle]).toBe(255);
    // Nearer to the wall as it is, edges and all, than the drawing was.
    const off = (pixels: Pixels) =>
      inHole(pixels, hole, (value, at) =>
        Math.abs(
          value -
            bands(0, Math.floor(at / pixels.width) / (pixels.width / CELLS)),
        ),
      );
    expect(off(after)).toBeLessThan(off(before));
  });

  test('a glow like nothing round it stays where and as bright as it was drawn, the wall’s grain over it', () => {
    const wall: Look = (x, y) => 80 + grain(x, y);
    const glow: Look = (x, y) =>
      80 + 150 * Math.exp(-((x - 250) ** 2 + (y - 250) ** 2) / 800);
    const { before, after, hole, picture } = fill(wall, glow);
    const { width } = after;
    // Its light, over ten cells.
    const lightAt = ({ data }: Pixels, left: number, top: number) => {
      let sum = 0;
      for (let y = top; y < top + 20; y++) {
        for (let x = left; x < left + 20; x++) sum += data[(y * width + x) * 4];
      }
      return sum / 400;
    };
    for (let top = 220 * 2; top < 270 * 2; top += 10) {
      for (let left = 210 * 2; left < 280 * 2; left += 10) {
        expect(
          Math.abs(lightAt(after, left, top) - lightAt(before, left, top)),
        ).toBeLessThan(3);
      }
    }
    const round = roughness(
      picture,
      hole.map((inside) => 1 - inside),
    );
    const now = roughness(after, hole);
    expect(now / round).toBeGreaterThan(0.7);
    expect(now / round).toBeLessThan(1.3);
  });

  test('a smooth drawing among nothing but smooth stays smooth', () => {
    const { before, after, hole } = fill(slope, slope);
    let most = 0;
    for (let at = 0; at < hole.length; at++) {
      if (!hole[at]) continue;
      most = Math.max(most, Math.abs(after.data[at * 4] - before.data[at * 4]));
    }
    expect(most).toBeLessThanOrEqual(3);
  });

  test('the same places at every size', () => {
    const quilt = finish(quiltSteps(drawnOf(road, slope)));
    const again = finish(quiltSteps(drawnOf(road, slope)));
    expect(again).toEqual(quilt);
    // None is taken of the hole, nor of its rim.
    for (const [pieces, side] of [
      [quilt.coarse, 10],
      [quilt.fine, 8],
    ] as const) {
      expect(pieces.length % 4).toBe(0);
      for (let at = 0; at < pieces.length; at += 4) {
        const [x, y] = [pieces[at + 2], pieces[at + 3]];
        const meets =
          x < HOLE.right + 2 &&
          x + side > HOLE.left - 2 &&
          y < HOLE.bottom + 2 &&
          y + side > HOLE.top - 2;
        if (meets) expect.fail(`taken of the hole at ${x}, ${y}`);
      }
    }
  });

  test('nothing is taken where the picture isn’t there in full', () => {
    const of = drawnOf(road, slope, (x) => (x > 200 ? 1 : 0));
    const quilt = finish(quiltSteps(of));
    for (const pieces of [quilt.coarse, quilt.fine]) {
      for (let at = 0; at < pieces.length; at += 4) {
        expect(pieces[at + 2] + 8).toBeLessThanOrEqual(201);
      }
    }
    const all = finish(
      quiltSteps({ ...of, thin: new Uint8Array(CELLS * CELLS).fill(1) }),
    );
    expect(all.coarse.length + all.fine.length).toBe(0);
  });

  test('the photo is taken of far and wide, not of one place again and again', () => {
    const { quilt } = fill(road, slope);
    for (const pieces of [quilt.coarse, quilt.fine]) {
      const places = new Set<string>();
      for (let at = 0; at < pieces.length; at += 4) {
        places.add(`${pieces[at + 2]} ${pieces[at + 3]}`);
      }
      expect(places.size).toBeGreaterThanOrEqual((pieces.length / 4) * 0.8);
    }
  });

  test('each half alone is the same as in both', () => {
    const of = drawnOf(road, slope);
    const [coarse, fine] = (['coarse', 'fine'] as const).map((half) =>
      finish(halfSteps(half, of)),
    );
    expect(joined(coarse, fine)).toEqual(finish(quiltSteps(of)));
    expect(joined(coarse, null).coarse.length).toBe(0);
  });

  test('it goes a little at a time', () => {
    const steps = <T>(all: Steps<T>) => {
      let count = 0;
      for (;;) {
        const { done, value } = all.next();
        if (done) return { count, value };
        count++;
      }
    };
    const chosen = steps(quiltSteps(drawnOf(road, slope)));
    expect(chosen.count).toBeGreaterThan(20);
    const { picture, hole, filled } = atSize(2, road, slope);
    const laid = steps(
      laidSteps(chosen.value as Quilt, picture, hole, filled, 1),
    );
    expect(laid.count).toBeGreaterThan(3);
  });
});
