import { describe, expect, it } from 'vitest';

import { EdgeWork, laidSize } from '../../../src/selection/edging/edged';
import {
  NO_NOISE,
  type NoiseTable,
  noiseOf,
  noiseTable,
  type PhotoNoise,
} from '../../../src/selection/edging/noise';
import { onlyIn, PixelBlocks } from '../../../src/selection/edging/pixels';
import { finish } from '../../../src/selection/edging/plane';
import { foundAgain, radiusReach } from '../../../src/selection/edging/radius';
import { distanceToShape, invert } from '../../../src/style/alpha';
import {
  errorOver,
  faint,
  filmGrain,
  HAIR,
  hair,
  inCells,
  numbers,
  partOf,
  readerOf,
  type Scene,
  unlike,
  whole,
} from './scenes';

/** Pixels a side of the cells a model would have said it in, and the radius that goes with them (Auto). */
const CELL = 12;
const RADIUS = 2 * CELL;
const PLAIN = {
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  move: 0,
  strokes: [],
};

const maskOf = ({ truth, width, height }: Scene) =>
  new Uint8Array(inCells(truth, width, height, CELL));

const noiseIn = (scene: Scene) =>
  noiseTable(finish(noiseOf(scene, readerOf(scene))));

function refined(scene: Scene, mask: Uint8Array) {
  const size = { width: scene.width, height: scene.height };
  const read = readerOf(scene);
  const work = new EdgeWork(size, mask, new PixelBlocks(size, read));
  work.looksAt('photo', read, noiseIn(scene));
  return finish(work.refined({ ...PLAIN, radius: RADIUS }));
}

/** How far each pixel is from a mask's half line. */
function fromEdge(data: Uint8Array, width: number, height: number) {
  const alpha = { data: new Uint8ClampedArray(data), width, height };
  const out = distanceToShape(alpha);
  const within = distanceToShape(invert(alpha));
  return out.map((far, p) => Math.max(far, within[p]));
}

/** What of a mask is finer than about 1.5 px, spread over some pixels, 0–1. */
function grainOver(
  data: ArrayLike<number>,
  width: number,
  height: number,
  over: (p: number) => boolean,
) {
  const sigma = 1.5;
  const reach = 6;
  const weights = Array.from({ length: 2 * reach + 1 }, (_, k) =>
    Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)),
  );
  const sum = weights.reduce((all, w) => all + w, 0);
  let from = Float32Array.from(data, (value) => value / 255);
  for (const [step, long] of [
    [1, width],
    [width, height],
  ]) {
    const to = new Float32Array(from.length);
    for (let p = 0; p < to.length; p++) {
      const at = step === 1 ? p % width : Math.floor(p / width);
      let value = 0;
      for (let k = -reach; k <= reach; k++) {
        const there = Math.min(long - 1, Math.max(0, at + k));
        value += weights[k + reach] * from[p + (there - at) * step];
      }
      to[p] = value / sum;
    }
    from = to;
  }
  let [many, all, squares] = [0, 0, 0];
  for (let p = 0; p < from.length; p++) {
    if (!over(p)) continue;
    const off = data[p] / 255 - from[p];
    many++;
    all += off;
    squares += off * off;
  }
  return Math.sqrt(squares / many - (all / many) ** 2);
}

describe('an edge found again in a photo taken in the dark', () => {
  const scene = faint(30, 6);
  const { width, height, truth } = scene;
  const mask = maskOf(scene);
  const far = fromEdge(mask, width, height);
  const near = (p: number) => far[p] <= RADIUS;
  const flat = (p: number) => near(p) && (truth[p] === 0 || truth[p] === 1);
  const now = refined(scene, mask);

  it('has none of its grain, and is nearer the truth than it was', () => {
    expect(grainOver(now, width, height, flat)).toBeLessThan(0.03);
    expect(errorOver(now, truth, near)).toBeLessThan(
      errorOver(mask, truth, near),
    );
  });

  it('is what it was once the photo is cropped, away from the sides cut', () => {
    const cut = { x: 211, y: 97, width: 733, height: 521 };
    const own = { width: cut.width, height: cut.height };
    const at = { x: cut.x, y: cut.y };
    const read = readerOf(scene);
    const part = partOf(whole(mask, width, height), cut);
    const work = new EdgeWork(
      own,
      part.data,
      new PixelBlocks(laidSize(own, at), read),
      at,
    );
    // As large a photo as is left of it, its noise read before it was cut.
    const left = onlyIn(
      (box) => read({ ...box, x: box.x + cut.x, y: box.y + cut.y }),
      { ...at, ...own },
    );
    work.looksAt('cut', left, noiseIn(scene));
    const cropped = finish(work.refined({ ...PLAIN, radius: RADIUS }));
    const was = partOf(whole(now, width, height), cut).data;
    let most = 0;
    for (let y = 90; y < cut.height - 90; y++) {
      for (let x = 90; x < cut.width - 90; x++) {
        const p = y * cut.width + x;
        most = Math.max(most, Math.abs(cropped[p] - was[p]));
      }
    }
    expect(most).toBeLessThanOrEqual(2);
  });

  it.each([3, 9, 24, 70])(
    'says the same of a part as of the whole, radius %i',
    (radius) => {
      const all = whole(mask, width, height);
      const pixels = () => new PixelBlocks(all.of, readerOf(scene));
      const noise = noiseIn(scene);
      const found = finish(foundAgain(all, pixels(), radius, noise));
      const box = { x: 301, y: 163, width: 330, height: 290 };
      const room = radiusReach(radius);
      const over = {
        x: Math.max(0, box.x - room),
        y: Math.max(0, box.y - room),
        width: box.width + 2 * room,
        height: box.height + 2 * room,
      };
      const part = partOf(all, over);
      // Nothing past the part is at hand.
      const seen = new PixelBlocks(
        all.of,
        onlyIn(
          (inner) =>
            readerOf(scene)({
              ...inner,
              x: inner.x + over.x,
              y: inner.y + over.y,
            }),
          over,
        ),
      );
      const some = finish(foundAgain(part, seen, radius, noise, box));
      expect(
        unlike(
          partOf({ ...part, data: some }, box).data,
          partOf(whole(found, width, height), box).data,
        ),
      ).toBe(0);
    },
  );
});

describe('hair found under a brush in a photo taken in the dark', () => {
  it('comes back about as it does in the light', () => {
    const { width, height } = HAIR;
    const size = { width, height };
    const light = hair('bright');
    const next = numbers(5);
    const noises = [0, 1, 2].map(() => filmGrain(next, width, height));
    const dark = {
      ...light,
      pixels: light.pixels.map((value, i) =>
        i % 4 === 3 ? 255 : value / 4 + 14 * noises[i % 4][i >> 2],
      ),
    };
    const center = { x: width / 2, y: height * 0.62, r: height * 0.3 };
    const bald = Uint8Array.from({ length: width * height }, (_, p) => {
      const [x, y] = [(p % width) + 0.5, Math.floor(p / width) + 0.5];
      const off = center.r - Math.hypot(x - center.x, y - center.y);
      return Math.min(255, Math.max(0, 255 * (off / 5 + 0.5)));
    });
    const points = Array.from({ length: 60 }, (_, k) => {
      const a = -Math.PI * (0.05 + (0.9 * k) / 59);
      return [
        (center.x + Math.cos(a) * (center.r + 28)) / width,
        (center.y + Math.sin(a) * (center.r + 28)) / height,
      ];
    }).flat();
    const strokes = [
      { brush: 'find' as const, size: (200 * 38) / height, points },
    ];
    /** Of the hair the mask is short of, how much is there. */
    const back = (scene: Scene) => {
      const read = readerOf(scene);
      const work = new EdgeWork(size, bald, new PixelBlocks(size, read));
      work.looksAt('photo', read, noiseIn(scene));
      const found = finish(work.refined({ ...PLAIN, strokes }));
      let [some, all] = [0, 0];
      for (let p = 0; p < found.length; p++) {
        const was = bald[p] / 255;
        const short = scene.truth[p] - was;
        if (found[p] === bald[p] || short <= 0) continue;
        all += short;
        some += Math.max(0, Math.min(found[p] / 255, scene.truth[p]) - was);
      }
      return some / all;
    };
    const lit = back(light);
    expect(lit).toBeGreaterThan(0.3);
    expect(back(dark)).toBeGreaterThan(lit / 2);
  });
});

describe('a photo’s noise', () => {
  const read = (scene: Scene) => finish(noiseOf(scene, readerOf(scene)));
  /** How far a color is off, in levels, at each brightness told. */
  const offs = ({ spreads }: PhotoNoise) =>
    Array.from({ length: spreads.length / 6 }, (_, i) => {
      const at = spreads.slice(i * 6, i * 6 + 6);
      return 255 * Math.sqrt((at[0] + at[3] + at[5]) / 3);
    });

  it('is about what there is of it, and none where there is none', () => {
    for (const off of offs(read(faint(30, 6)))) {
      expect(off).toBeGreaterThan(4);
      expect(off).toBeLessThan(7);
    }
    expect(noiseTable(read(faint(30, 0)))).toBeNull();
    expect(noiseTable(NO_NOISE)).toBeNull();
  });

  it('is never read from what is only pattern: no more than twice that of what is darker', () => {
    const { width, height, pixels } = faint(30, 1);
    // All that is brighter is stripes.
    const striped = pixels.map((value, i) => {
      const x = (i >> 2) % width;
      return i % 4 === 3 ? 255 : x < width / 2 ? value : 120 + (x % 3) * 60;
    });
    const all = offs(
      read({ width, height, pixels: striped, truth: new Float32Array(0) }),
    );
    expect(all.length).toBeGreaterThan(1);
    for (const off of all) expect(off).toBeLessThanOrEqual(2 * all[0] + 1.001);
  });

  it('is less in the photo made smaller', () => {
    const noise = read(faint(30, 6));
    const whole = noiseTable(noise) as NoiseTable;
    const half = noiseTable(noise, 0.5) as NoiseTable;
    whole.spreads.forEach((spread, i) => {
      expect(half.spreads[i] * 4).toBeCloseTo(spread, 12);
    });
  });
});
