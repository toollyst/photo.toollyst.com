import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate, gpuTimeout } from './gpu-gates';

/*
 * Extrude's map on the GPU (`layers/stylize/extrude-map.ts`) is the
 * painter's (`filters/extrude.ts`'s `extrudeMap`) at every pixel: blocks
 * and pyramids, faces of the tile or of its color, heights at random or
 * by light (tiles of one height painted in their order), tiles the edge
 * cuts flat or not, tiles of 2 px to 255, depths of 1 to 255, on pictures
 * of odd and even sides. The render worker works out both
 * (`bench-extrude.ts`) and counts the pixels apart.
 */

type Settings = {
  type: 'blocks' | 'pyramids';
  size: number;
  depth: number;
  depthBy: 'random' | 'level';
  solid: boolean;
  maskIncomplete: boolean;
};
type Case = {
  width: number;
  height: number;
  settings: Settings;
  timeOnly?: boolean;
};
type Result = {
  apart: number | null;
  first?: [number, number, number, number];
  gpuMs: number;
};

const SIDES: [number, number][] = [
  [97, 61],
  [64, 64],
  [301, 199],
  [40, 300],
];

function cases(): Case[] {
  const all: Case[] = [];
  let k = 0;
  for (const type of ['blocks', 'pyramids'] as const) {
    for (const solid of [false, true]) {
      if (type === 'pyramids' && solid) continue;
      for (const depthBy of ['random', 'level'] as const) {
        for (const maskIncomplete of [false, true]) {
          for (const size of [2, 3, 7, 30, 255]) {
            for (const depth of [1, 30, 255]) {
              const [width, height] = SIDES[k++ % SIDES.length];
              all.push({
                width,
                height,
                settings: { type, size, depth, depthBy, solid, maskIncomplete },
              });
            }
          }
        }
      }
    }
  }
  return all;
}

test('extrude’s map on the GPU is the painter’s, pixel for pixel', async ({
  page,
}) => {
  gpuTimeout(180_000);
  await start(page);
  const all = cases();
  const results = await gate<Result[]>(page, 'extrude-map', all);
  for (const [i, result] of results.entries()) {
    expect.soft(result, JSON.stringify(all[i])).toMatchObject({ apart: 0 });
  }
});

test('extrude’s map of small blocks risen high on a large picture is the painter’s', async ({
  page,
}) => {
  gpuTimeout(300_000);
  await start(page);
  const big = (type: Settings['type']): Case => ({
    width: 1500,
    height: 1000,
    settings: {
      type,
      size: 2,
      depth: 255,
      depthBy: 'random',
      solid: false,
      maskIncomplete: false,
    },
  });
  const results = await gate<Result[]>(page, 'extrude-map', [
    big('blocks'),
    big('pyramids'),
  ]);
  console.log(JSON.stringify(results));
  for (const result of results) expect(result).toMatchObject({ apart: 0 });
});

/*
 * Extrude's tiles on the GPU (`layers/stylize/extrude-tiles.ts`) are the
 * CPU's (`extrudeTiles`): every tile's height to the bit and its mean as
 * a float, a thread a tile (16 px and under) or a workgroup a tile, by
 * level or at random, tiles the edge cuts flat or not, on 8-bit levels
 * and on any floats (above 1, below 0, a millionth of a level).
 */
test('extrude’s tiles on the GPU are the CPU’s, to the bit', async ({
  page,
}) => {
  gpuTimeout(180_000);
  await start(page);
  const all: {
    width: number;
    height: number;
    settings: Settings;
    values: 'levels' | 'floats';
  }[] = [];
  let k = 0;
  for (const values of ['levels', 'floats'] as const) {
    for (const depthBy of ['random', 'level'] as const) {
      for (const maskIncomplete of [false, true]) {
        for (const size of [2, 3, 16, 17, 30, 255]) {
          const [width, height] = SIDES[k++ % SIDES.length];
          all.push({
            width,
            height,
            values,
            settings: {
              type: 'blocks',
              size,
              depth: [30, 255, 37.5][k % 3],
              depthBy,
              solid: false,
              maskIncomplete,
            },
          });
        }
      }
    }
  }
  all.push({
    width: 600,
    height: 520,
    values: 'floats',
    settings: {
      type: 'blocks',
      size: 255,
      depth: 128,
      depthBy: 'level',
      solid: false,
      maskIncomplete: false,
    },
  });
  const results = await gate<unknown[]>(page, 'extrude-tiles', all);
  for (const [i, result] of results.entries()) {
    expect
      .soft(result, JSON.stringify(all[i]))
      .toEqual({ heights: 0, means: 0 });
  }
});
