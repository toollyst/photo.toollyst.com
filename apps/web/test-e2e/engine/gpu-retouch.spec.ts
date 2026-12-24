import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate, gpuTimeout } from './gpu-gates';

/*
 * What the retouching layers work out on the GPU (E-21) gives what their
 * pure functions give worked out on the CPU, within 1/4096 (as much of a
 * value past 1): the membrane that bends a copy to meet the picture round
 * it (`healPatch`), in every kind of hole. The render worker works both out
 * (`bench-membrane.ts`). The layers themselves, with real strokes and
 * areas, are held in gpu-parity.spec.ts.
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

test('past what a buffer holds, the CPU’s own is given', async ({ page }) => {
  gpuTimeout(60_000);
  await start(page);
  const box = { hole: 'ellipse', width: 400, height: 300 };
  const levels = 400 * 300 * 16 * 1.34;
  const fits = await membrane(page, { ...box, bytes: levels });
  expect(fits.readBytes).toBe(0);
  expect(fits.worst).toBeLessThanOrEqual(1);
  const past = await membrane(page, { ...box, bytes: 400 * 300 * 16 });
  // Read off the GPU, both pictures, and worked out there: the very floats.
  expect(past.readBytes).toBeGreaterThanOrEqual(2 * 400 * 300 * 16);
  expect(past.worst).toBe(0);
});
