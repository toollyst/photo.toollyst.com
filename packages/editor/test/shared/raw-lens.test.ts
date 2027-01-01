import { fitLens } from '@photo/engine';
import {
  arwWithLens,
  dngWithLens,
  rafWithLens,
} from '@photo/test-assets/raw-lens';
import { describe, expect, it } from 'vitest';

import { fileRawLens } from '../../src/shared/lib/raw-lens';

/*
 * What RAW files tell of the lens that took them: Sony's and Fujifilm's
 * tables as real files have them, and a DNG's warps by Adobe's
 * specification.
 */

const read = (bytes: Uint8Array<ArrayBuffer> | Uint8Array) =>
  fileRawLens(new Blob([Uint8Array.from(bytes)]));
const near = (
  table: readonly (readonly [number, number])[] | undefined,
  r: number,
) =>
  [...(table ?? [])].sort((a, b) => Math.abs(a[0] - r) - Math.abs(b[0] - r))[0];

// An ILCE-7M3 with a 24-70 at 70 mm.
const BEND = [
  4, 4, 7, 14, 27, 43, 63, 86, 115, 149, 187, 230, 280, 336, 401, 473,
];
const COLOR = [
  ...[-384, -384, -384, -384, -256, -256, -256, -256],
  ...[-384, -384, -384, -512, -384, -384, -128, -256],
  ...[0, 0, 0, 0, 128, 256, 384, 384, 384, 384, 256, 256, 128, 0, -128, -256],
];

describe('a Sony’s lens', () => {
  it('bends and colors by its tables', async () => {
    const { lens, half, done } = await read(
      arwWithLens({ bend: BEND, color: COLOR }),
    );
    expect(half).toBeCloseTo(Math.hypot(6000, 4000) / 2, 3);
    expect(done).toEqual([]);
    const [r, photo] = near(lens?.bend, 0.7);
    // The eleventh knot, at 10.5 of 15: 187 of 16,384.
    expect(photo / r).toBeCloseTo(1 + 187 / 16384, 3);
    expect(near(lens?.red, 0.7)[1]).toBeCloseTo(1 - 384 / 2 ** 21, 5);
    expect(near(lens?.blue, 0.5)[1]).toBeCloseTo(1 + 384 / 2 ** 21, 5);
    expect(lens?.light).toBeUndefined();
  });

  it('says the camera has evened the RAW’s own light', async () => {
    const { done, lens } = await read(arwWithLens({ evened: true }));
    expect(done).toEqual(['vignetting']);
    expect(lens).toBeNull();
  });
});

describe('a Fujifilm’s lens', () => {
  const radii = Array.from({ length: 11 }, (_, i) => i / 10);
  const bend = [
    0, -0.172, -0.483, -1.068, -2.061, -3.427, -4.994, -6.72, -8.512, -10.231,
    -11.679,
  ];
  const light = [
    100, 97.47, 94.65, 91.21, 86.88, 81.96, 77.1, 72.09, 67.35, 59.31, 47.84,
  ];

  it('bends and darkens by its tables, read at the photo’s own radii', async () => {
    const { lens, half } = await read(rafWithLens({ radii, bend, light }));
    expect(half).toBeCloseTo(Math.hypot(4896, 3264) / 2, 3);
    const at = lens?.bend?.find(([, photo]) => photo > 0.799);
    expect(at && at[1] / at[0]).toBeCloseTo(1 - 0.08512, 2);
    expect(near(lens?.light, 0.5)[1]).toBeCloseTo(0.8196, 2);
  });

  it('takes a table that begins away from the middle', async () => {
    const { lens } = await read(
      rafWithLens({
        radii: [0.35, 0.5, 0.61, 0.71, 0.79, 0.87, 0.94, 1],
        bend: [-0.3, -0.7, -1.1, -1.5, -1.9, -2.3, -2.7, -3],
        light: [99, 97, 95, 92, 88, 84, 80, 75],
      }),
    );
    const [r, photo] = lens?.bend?.[0] ?? [1, 0];
    expect(photo / r).toBeGreaterThan(0.999);
    expect(lens?.light?.[0][1]).toBeGreaterThan(0.995);
  });
});

describe('a DNG’s lens', () => {
  // Red, green, blue: four of the radius, two of the lean; then the middle.
  const red = [1.0005, -0.05, 0.01, 0, 0, 0];
  const green = [1, -0.05, 0.01, 0, 0.001, 0.002];
  const blue = [0.9995, -0.05, 0.01, 0, 0, 0];
  const warp = {
    id: 1,
    planes: 3,
    values: [...red, ...green, ...blue, 0.5, 0.5],
  };
  const even = { id: 3, values: [0.4, 0.1, 0, 0, 0, 0.5, 0.5] };

  it('bends, leans and colors by its warp', async () => {
    const { lens, half } = await read(dngWithLens([warp]));
    expect(half).toBeCloseTo(Math.hypot(6000, 4000) / 2, 3);
    const [r, photo] = near(lens?.bend, 0.8);
    expect(photo).toBeCloseTo(r * (1 - 0.05 * r ** 2 + 0.01 * r ** 4), 9);
    expect(lens?.lean).toEqual([0.002, 0.001]);
    expect(lens?.middle).toEqual([0, 0]);
    const [rho, times] = near(lens?.red, 0.5);
    expect(rho).toBeLessThan(0.52);
    expect(times).toBeCloseTo(1.0005, 4);
    expect(near(lens?.blue, 0.5)[1]).toBeCloseTo(0.9995, 4);
  });

  it('counts its radii from its middle to the farthest corner', async () => {
    const values = [1, -0.05, 0, 0, 0, 0.001, 0.6, 0.5];
    const { lens } = await read(dngWithLens([{ id: 1, planes: 1, values }]));
    const half = Math.hypot(6000, 4000) / 2;
    const far = Math.hypot(3600, 2000) / half;
    expect(lens?.middle?.[0]).toBeCloseTo(600 / half, 9);
    const [r, photo] = near(lens?.bend, 1);
    expect(photo).toBeCloseTo(r * (1 - 0.05 * (r / far) ** 2), 9);
    expect(lens?.lean?.[0]).toBeCloseTo(0.001 / far, 9);
  });

  it('is evened where it asks for it: before the warp, or after', async () => {
    const before = await read(dngWithLens([even, warp]));
    const [r, light] = near(before.lens?.light, 0.9);
    expect(light).toBeCloseTo(1 / (1 + 0.4 * r ** 2 + 0.1 * r ** 4), 9);
    const after = await read(dngWithLens([warp, even]));
    // Its radii are the straight picture's: the same light is nearer in the photo.
    const last = after.lens?.light?.at(-1) ?? [0, 0];
    expect(last[0]).toBeCloseTo(
      1.06 * (1 - 0.05 * 1.06 ** 2 + 0.01 * 1.06 ** 4),
      6,
    );
    expect(last[1]).toBeCloseTo(1 / (1 + 0.4 * 1.06 ** 2 + 0.1 * 1.06 ** 4), 6);
  });

  it('is made straight where it was a fisheye', async () => {
    const { lens } = await read(
      dngWithLens([{ id: 2, planes: 1, values: [1, -0.02, 0, 0, 0.5, 0.5] }]),
    );
    const [r, photo] = near(lens?.bend, 1);
    const angle = Math.atan(r);
    expect(photo).toBeCloseTo(angle - 0.02 * angle ** 3, 9);
    expect(fitLens({ name: '', ...lens })?.missed.bend).toBeLessThan(0.0003);
  });

  it('is found where its directory is far into the file', async () => {
    const { lens } = await read(dngWithLens([warp], { at: 5 * 1024 * 1024 }));
    expect(lens?.bend).toBeTruthy();
  });
});

describe('a RAW that tells nothing of its lens', () => {
  it('tells nothing, whatever it holds', async () => {
    const none = { lens: null, half: null, done: [] };
    expect(await read(new Uint8Array(0))).toEqual(none);
    expect(
      await read(Uint8Array.from('not a raw', (c) => c.charCodeAt(0))),
    ).toEqual(none);
    expect(await read(dngWithLens([]))).toEqual(none);
    // Numbers no lens has.
    const wild = { id: 1, planes: 1, values: [1, 90, 0, 0, 0, 0, 0.5, 0.5] };
    expect(await read(dngWithLens([wild]))).toEqual(none);
    // Cut short in the middle of its list.
    const whole = dngWithLens([
      { id: 1, planes: 3, values: new Array(20).fill(1) },
    ]);
    expect((await read(whole.slice(0, -60))).lens).toBeNull();
  });
});
