import { describe, expect, it } from 'vitest';
import type { Iris } from '../../src/filters/aperture';
import { depthBlurMask, mixByMask } from '../../src/filters/blur-gallery';
import { lensBlur } from '../../src/filters/blurs';
import { depthAmount, sharpKeptLevels } from '../../src/filters/depth-blur';
import { fromPlanes, toPlanes } from '../../src/filters/planes';
import { type DepthMap, depthOn } from '../../src/selection/depth';
import {
  depthByColor,
  guidedDepth,
} from '../../src/selection/edging/guided-all';
import { finish } from '../../src/selection/edging/plane';
import * as scenes from './depth-scenes';
import { boxesOf } from './depth-scenes';

/*
 * A lens blur by depth: what is in focus never colors what is not, on
 * pictures whose answer is known. The numbers are the plan's
 * (docs/build/items/S-16.md, criteria 6 and 8).
 */

const IRIS: Iris = { blades: 6, curvature: 0, rotation: 0, bokeh: 'plain' };
const LEVELS = 4;

type Zone = { focus: number; range: number; fade: number };

/** The amount as the layer finds it: the finer depth and the map, the sharper of the two. */
function amountOf(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  map: DepthMap,
  zone: Zone,
  finer = depthByColor,
) {
  const fine = finish(finer(map, { width, height }, boxesOf(data, width)));
  return depthAmount({ fine, map }, null, width, height, zone);
}

/** What the layer makes of a picture. */
function blurred(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount: Float32Array,
  radius: number,
  lights = { highlights: 0, level: 230 },
) {
  const levels = finish(
    sharpKeptLevels(data, width, height, amount, radius, {
      ...lights,
      iris: IRIS,
    }),
  );
  return mixByMask(levels, amount);
}

/** What it made before: the whole picture, what is in focus too, blurred and mixed. */
function before(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount: Float32Array,
  radius: number,
  lights = { highlights: 0, level: 230 },
) {
  const levels = [data];
  for (let k = 1; k <= LEVELS; k++) {
    const level = Uint8ClampedArray.from(data);
    fromPlanes(
      lensBlur(
        toPlanes(data, width, height, true),
        (radius * k) / LEVELS,
        lights.highlights,
        lights.level,
        IRIS,
      ),
      level,
      true,
    );
    levels.push(level);
  }
  return mixByMask(levels, amount);
}

describe('a disc in focus on a wall that is not', () => {
  it.each([
    [30, 220, 3],
    [220, 40, 1.5],
    [220, 40, 3],
  ])(
    '%i on %i, strength %d: no color of the disc on the wall, none of the wall on it',
    (disc, wall, share) => {
      const { data, width, height, map, off } = scenes.disc(disc, wall);
      const radius = (height * share) / 100;
      const zone = { focus: 0, range: 15, fade: 30 };
      const out = blurred(
        data,
        width,
        height,
        amountOf(data, width, height, map, zone),
        radius,
      );
      const now = off(out);
      expect(now.outside).toBeLessThanOrEqual(1);
      expect(now.inside).toBeLessThanOrEqual(1);
      if (share !== 3 || disc !== 30) return;
      // What it was: a band tens of pixels wide.
      const was = off(
        before(
          data,
          width,
          height,
          depthBlurMask(map, width, height, zone),
          radius,
        ),
      );
      expect(was.outside).toBeGreaterThan(20);
    },
  );
});

describe('a floor going away under a disc', () => {
  it.each([30, 15])(
    'is blurred as slowly as its depth, transition %i',
    (fade) => {
      const { data, width, height, map, along } = scenes.floor();
      const zone = { focus: 40, range: 15, fade };
      const was = along(depthBlurMask(map, width, height, zone));
      const now = along(amountOf(data, width, height, map, zone));
      expect(now.tenToNinety).toBeGreaterThanOrEqual(was.tenToNinety * 0.95);
      expect(now.uneven).toBeLessThanOrEqual(0.03);
    },
  );
});

describe('hairs a pixel wide over the skin before a bright wall', () => {
  it('neither tear the edge of what is in focus nor leave specks of it', () => {
    const { data, width, height, map, torn } = scenes.skin();
    const zone = { focus: 10, range: 15, fade: 30 };
    const by = (finer: typeof depthByColor) =>
      torn(amountOf(data, width, height, map, zone, finer));
    // By the map alone nothing is torn; by the colors alone hundreds of pixels are.
    expect(torn(depthBlurMask(map, width, height, zone))).toBe(0);
    const grainy = by(guidedDepth);
    expect(grainy).toBeGreaterThan(500);
    expect(by(depthByColor)).toBeLessThan(grainy / 50);
  });
});

describe('where all of it is as blurred', () => {
  const lights = scenes.lights();

  it.each([50, 100])(
    'lights bloom as they did, brightness %i',
    (highlights) => {
      const { data, width, height } = lights;
      const amount = new Float32Array(width * height).fill(1);
      const how = { highlights, level: 230 };
      const now = blurred(data, width, height, amount, 9, how);
      const was = before(data, width, height, amount, 9, how);
      expect(scenes.most(now, was)).toBeLessThanOrEqual(3);
      // They do bloom: a light a few pixels wide is brighter round it than unlit.
      const dull = before(data, width, height, amount, 9);
      const beside = (lights.at.y * width + lights.at.x + 5) * 4;
      expect(was[beside]).toBeGreaterThan(dull[beside] + 20);
    },
  );

  it('what is see-through keeps its alpha', () => {
    const { data, width, height } = scenes.seeThrough();
    const amount = new Float32Array(width * height).fill(1);
    const now = blurred(data, width, height, amount, 7);
    const was = before(data, width, height, amount, 7);
    const alpha = (of: Uint8ClampedArray) => of.filter((_, i) => i % 4 === 3);
    expect(scenes.most(alpha(now), alpha(was))).toBeLessThanOrEqual(1);
  });
});

describe('what is in focus', () => {
  it('is left to the pixel', () => {
    const { data, width, height, map } = scenes.disc(30, 220, 1);
    const amount = amountOf(data, width, height, map, {
      focus: 0,
      range: 15,
      fade: 30,
    });
    const out = blurred(data, width, height, amount, 12);
    for (let p = 0; p < amount.length; p++) {
      if (amount[p] === 0) expect(out[p * 4]).toBe(data[p * 4]);
    }
  });
});

describe('a depth read on another canvas', () => {
  const map: DepthMap = {
    width: 4,
    height: 2,
    data: Float32Array.from([0, 10, 20, 30, 40, 50, 60, 70]),
  };

  it('is the same map where nothing moved it', () => {
    expect(depthOn(map, null, { width: 4, height: 2 })).toBe(map);
  });

  it('is turned with it, and nowhere past the photo', () => {
    // The canvas's right half is past the photo; its left half is the photo's right half.
    const seen = depthOn(map, [1, 0, 0.5, 0, 1, 0, 0, 0, 1], {
      width: 4,
      height: 2,
    });
    expect([...seen.data]).toEqual([20, 30, -1, -1, 60, 70, -1, -1]);
  });
});
