import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate, gpuTimeout } from './gpu-gates';

/*
 * What the retouching layers work out on the GPU (E-21) gives what their
 * pure functions give worked out on the CPU, within 1/4096 (as much of a
 * value past 1): the membrane that bends a copy to meet the picture round
 * it (`healPatch`), in every kind of hole, and Red Eye, which finds the
 * very pupils `fixRedEyeIn` finds in the whole area. The render worker works
 * both out (`bench-membrane.ts`, `bench-red-eye.ts`). The layers that copy,
 * with real strokes and areas, are held in gpu-parity.spec.ts. And no more
 * of a large picture is read off the GPU than they need.
 */

type Membrane = {
  hole: string;
  width?: number;
  height?: number;
  light?: number;
  copied?: 'alike' | 'bright' | 'off';
  clear?: boolean;
  most?: number;
  bytes?: number;
};
type Checked = { worst: number; submits: number; readBytes: number };

/** A stroke's size: neither side a power of two, nor even at every level. */
const BOX = { width: 301, height: 187 };

const membrane = (page: Page, given: Membrane) =>
  gate<Checked>(page, 'membrane-check', { ...BOX, ...given });

/** Holds each case to the CPU's floats; how far each is, told. */
async function holdMembranes(page: Page, cases: Membrane[]) {
  const told: string[] = [];
  for (const each of cases) {
    const { worst, readBytes } = await membrane(page, each);
    const name = JSON.stringify(each);
    expect.soft(worst, name).toBeLessThanOrEqual(1);
    // Nothing comes back off the GPU for it.
    expect.soft(readBytes, name).toBe(0);
    told.push(`${worst.toFixed(4)} ${name}`);
  }
  console.log(`of the limit:\n${told.join('\n')}`);
}

test('a copy meets the picture round it as on the CPU: every hole', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  await holdMembranes(
    page,
    [
      'ellipse',
      'rect',
      'stroke',
      'corner',
      'side',
      'most',
      'all',
      'pixel',
      'line',
    ].map((hole) => ({ hole })),
  );
});

test('in light far past white, below black, see-through, past the picture', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  await holdMembranes(page, [
    { hole: 'ellipse', light: 60 },
    { hole: 'side', light: 60 },
    // Light sixty times white copied onto the dark, all but taken off again.
    { hole: 'ellipse', light: 60, copied: 'bright' },
    { hole: 'stroke', light: 60, copied: 'bright' },
    { hole: 'ellipse', light: -3 },
    { hole: 'ellipse', clear: true },
    { hole: 'rect', copied: 'off' },
    { hole: 'corner', copied: 'off', clear: true },
  ]);
});

test('in boxes a pixel wide, and one cut into many submits', async ({
  page,
}) => {
  gpuTimeout(180_000);
  await start(page);
  await holdMembranes(page, [
    { hole: 'all', width: 1, height: 1 },
    { hole: 'most', width: 1, height: 200 },
    { hole: 'most', width: 200, height: 1 },
    { hole: 'pixel', width: 5, height: 5 },
  ]);
  const large = { hole: 'ellipse', width: 1500, height: 1100 };
  const whole = await membrane(page, large);
  expect(whole.worst).toBeLessThanOrEqual(1);
  // As many pixels a submit as half a sweep of the finest level has: cut
  // between its levels, its sweeps and their halves.
  const cut = await membrane(page, { ...large, most: 750 * 1100 });
  expect(cut.worst).toBeLessThanOrEqual(1);
  expect(cut.submits).toBeGreaterThan(whole.submits + 16);
});

test('a large patch is bent on the GPU: neither it nor the picture is read', async ({
  page,
}) => {
  gpuTimeout(60_000);
  await start(page);
  // As gpu-parity.spec.ts holds it to its floats (`patch 4`): 487 × 334 px,
  // past the boxes left to the CPU where there is no GPU.
  const { readBytes } = await gate<{ readBytes: number }>(
    page,
    'performance-asks',
    {
      kind: 'patch',
      given: {
        mask: 'rect',
        maskArea: { x: 0.05, y: 0.2, width: 0.6, height: 0.6 },
        maskFeather: 2,
        byX: 45,
        byY: 0,
      },
      runs: 1,
      warmups: 0,
      width: 768,
      height: 512,
    },
  );
  expect(readBytes).toBeLessThan(487 * 334 * 2);
});

test('past what a buffer holds, the CPU’s own is given', async ({ page }) => {
  gpuTimeout(60_000);
  await start(page);
  const box = { hole: 'ellipse', width: 400, height: 300 };
  // Its levels take a third more than its pixels.
  const pixels = 400 * 300 * 16;
  const fits = await membrane(page, { ...box, bytes: pixels * 1.34 });
  expect(fits.readBytes).toBe(0);
  expect(fits.worst).toBeLessThanOrEqual(1);
  const past = await membrane(page, { ...box, bytes: pixels });
  // Read off the GPU, both pictures, and worked out there: the very floats.
  expect(past.readBytes).toBeGreaterThanOrEqual(2 * 400 * 300 * 16);
  expect(past.worst).toBe(0);
});

/* ---- Red Eye ---- */

type RedEye = {
  kind: 'red' | 'pet';
  width?: number;
  height?: number;
  area?: { x: number; y: number; width: number; height: number };
  eyes?: [number, number, number][];
  dots?: number;
  large?: number;
  flat?: { share: number; color: [number, number, number] };
  ground?: [number, number, number];
  light?: number;
  whole?: boolean;
};

const EYES: [number, number, number][] = [
  [300, 350, 14],
  [420, 352, 14],
];

/** Holds each case to the CPU's pupils and floats; how many each has, and how much of the picture was read, told. */
async function holdEyes(page: Page, cases: (RedEye & { found: number })[]) {
  const reads: number[] = [];
  for (const { found, ...each } of cases) {
    const got = await gate<{
      found: number;
      same: boolean;
      worst: number;
      changed: number;
      read: number;
    }>(page, 'red-eye-check', { width: 900, height: 600, ...each });
    const name = JSON.stringify(each);
    expect.soft(got.found, name).toBe(found);
    expect.soft(got.same, name).toBe(true);
    expect.soft(got.worst, name).toBeLessThanOrEqual(1);
    if (found) expect.soft(got.changed, name).toBeGreaterThan(0);
    else expect.soft(got.changed, name).toBe(0);
    console.log(
      `${got.found} found, ${got.worst.toFixed(4)} of the limit, ${(got.read * 100).toFixed(1)} % read: ${name}`,
    );
    reads.push(got.read);
  }
  return reads;
}

/** A case of each kind of eyes. */
const ofBoth = (given: Omit<RedEye, 'kind'>, found: number) =>
  (['red', 'pet'] as const).map((kind) => ({ kind, ...given, found }));

test('red eyes and a pet’s are found and painted as over the whole area', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  const reads = await holdEyes(page, [
    ...ofBoth({ eyes: EYES }, 2),
    // A photo of whole levels has pixels on a spot's very edge.
    ...ofBoth({ eyes: EYES, whole: true }, 2),
    ...ofBoth({ eyes: EYES, large: 0.35 }, 2),
    ...ofBoth({ eyes: EYES, large: 0.35, whole: true }, 2),
    // Light past white in them.
    ...ofBoth({ eyes: EYES, light: 60 }, 2),
    ...ofBoth({}, 0),
  ]);
  for (const read of reads) expect.soft(read).toBeLessThan(0.05);
});

test('and at a frame’s edges, among specks, on lights the floats can’t tell', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  const gray = (v: number): [number, number, number] => [v, v, v];
  const pet = { kind: 'pet' as const, eyes: EYES, found: 2 };
  const red = { kind: 'red' as const, eyes: EYES };
  await holdEyes(page, [
    ...ofBoth({ dots: 2000 }, 1491),
    ...ofBoth(
      {
        eyes: [
          [300, 350, 14],
          [402, 352, 14],
        ],
        area: { x: 0.33, y: 0.5, width: 0.12, height: 0.2 },
      },
      2,
    ),
    // Half of it bright, half dark: the middle light is one or the other.
    { ...pet, flat: { share: 0.5, color: gray(130) } },
    { ...pet, flat: { share: 0.4999, color: gray(130) } },
    // A flat color on the very light a patch grows at or starts at, a few
    // pixels of it, then more than are decided one by one.
    { ...pet, flat: { share: 0.3, color: gray(124) } },
    { ...pet, flat: { share: 0.3, color: gray(154) }, ground: gray(100) },
    { ...pet, flat: { share: 0.6, color: gray(124) }, ground: gray(84) },
    { ...pet, flat: { share: 0.2, color: gray(134.5) } },
    { ...red, flat: { share: 0.25, color: [160, 100, 100] }, found: 2 },
    // Joined to the red round them, they are eyes no more.
    { ...red, flat: { share: 0.6, color: [160, 100, 100] }, found: 0 },
    ...ofBoth(
      {
        width: 8,
        height: 8,
        eyes: [[4, 4, 2]],
        area: { x: 0.5, y: 0.5, width: 0.25, height: 0.25 },
      },
      0,
    ),
  ]);
});

/* ---- What is read of a photo ---- */

test('little of a 24 MP photo is read off the GPU', async ({ page }) => {
  // Of 384 MB: a patch or a move of a person's size, along a plane too, 5 %
  // of it; red eyes, with a sky or a dress as bright round them, 10 %.
  gpuTimeout(300_000);
  await start(page);
  type Row = { name: string; kind: string; given?: object; work?: string };
  const { heavy } = await gate<{ heavy: Row[] }>(page, 'performance-plan', {});
  const rows: [string, number][] = [
    ['patch person', 5],
    ['move person', 5],
    ['move person, plane', 5],
    ['red-eye', 10],
    ['red-eye pet', 10],
    ['red-eye pet, bright sky', 10],
    ['red-eye, red dress', 10],
  ];
  for (const [name, most] of rows) {
    const row = heavy.find((each) => each.name === name);
    const { kind, given, work } = row ?? { kind: name };
    const { readBytes } = await gate<{ readBytes: number }>(
      page,
      'performance-asks',
      { kind, given, work, runs: 1, warmups: 0, width: 6000, height: 4000 },
    );
    const share = (100 * readBytes) / (6000 * 4000 * 16);
    console.log(`${name}: ${share.toFixed(2)} % read`);
    expect.soft(share, name).toBeLessThan(most);
  }
});
