import type { Page } from '@playwright/test';

import { expect, solidPhoto, test } from '../fixtures';
import {
  call,
  colorsAt,
  openImage,
  type Point,
  photoOf,
  setValues,
} from './agent';

/*
 * A recipe's settings once it is on: the strength of a look, and the
 * settings it pins (what Quick shows), changed as an agent changes them.
 * Ported from quick.spec.ts without its screens.
 */

type Row = {
  groupId?: string;
  stepId?: string;
  toolId?: string;
  contains?: Row[];
};

const apply = async (page: Page, recipeId: string, photoId: string) =>
  (await call(page, 'apply_recipe', { photoId, recipeId })).groupId as string;

const strength = (page: Page, photoId: string, id: string, value: number) =>
  call(page, 'layer', {
    photoId,
    id,
    action: 'strength',
    name: null,
    strength: value,
    with: null,
  });

/** The step of `toolId` in the photo's layers, groups opened. */
async function stepOf(page: Page, toolId: string, photoId: string) {
  const all = (rows: Row[]): Row[] =>
    rows.flatMap((row) => [row, ...all(row.contains ?? [])]);
  const rows = all((await photoOf(page, photoId)).layers as Row[]);
  const step = rows.find((row) => row.toolId === toolId)?.stepId;
  if (!step) throw new Error(`no ${toolId} step`);
  return step;
}

const GRAY: [number, number, number] = [110, 110, 110];
const MIDDLE: Point[] = [[0.5, 0.5]];

test('Strength dials a look down, on each photo it is on', async ({ page }) => {
  await page.goto('/');
  const one = await openImage(page, solidPhoto('one.png', 120, 80, GRAY));
  const two = await openImage(page, solidPhoto('two.png', 120, 80, GRAY));
  const looks = {
    [one]: await apply(page, 'golden-hour', one),
    [two]: await apply(page, 'golden-hour', two),
  };
  const [full] = await colorsAt(page, MIDDLE, two);
  expect(full).not.toEqual(GRAY);

  await strength(page, two, looks[two], 0);
  expect(await colorsAt(page, MIDDLE, two)).toEqual([GRAY]);

  // Half way: every channel between the original and the full look.
  await strength(page, two, looks[two], 50);
  const [half] = await colorsAt(page, MIDDLE, two);
  for (const [i, value] of half.entries()) {
    expect(value).toBeGreaterThanOrEqual(Math.min(GRAY[i], full[i]));
    expect(value).toBeLessThanOrEqual(Math.max(GRAY[i], full[i]));
  }
  expect(half).not.toEqual(full);
  // The other photo keeps its own.
  expect(await colorsAt(page, MIDDLE, one)).toEqual([full]);
});

test('a pinned setting changes the photo: a caption band at 0 % is gone', async ({
  page,
}) => {
  await page.goto('/');
  const plain = await openImage(
    page,
    solidPhoto('plain.png', 400, 300, [30, 30, 30]),
  );
  await apply(page, 'caption-bar', plain);
  const band = await stepOf(page, 'layer:shape', plain);
  const corner: Point[] = [[0.02, 0.97]];
  expect(await colorsAt(page, corner, plain)).not.toEqual([[30, 30, 30]]);
  await setValues(page, band, { opacity: 0 }, null, plain);
  expect(await colorsAt(page, corner, plain)).toEqual([[30, 30, 30]]);
});

test('Dark corners at None leaves no dark corners', async ({ page }) => {
  await page.goto('/');
  const gray = await openImage(
    page,
    solidPhoto('gray.png', 400, 400, [150, 150, 150]),
  );
  await apply(page, 'vintage-memory', gray);
  const film = await stepOf(page, 'film-effect', gray);
  await setValues(page, film, { vignette: 0 }, null, gray);
  // Grain makes single pixels noisy: compare the mean of a patch.
  const patch = ([x, y]: Point): Point[] =>
    [-2, -1, 0, 1, 2].flatMap((dx) =>
      [-2, -1, 0, 1, 2].map((dy): Point => [x + dx / 400, y + dy / 400]),
    );
  const mean = (colors: number[][]) =>
    colors.reduce((sum, [, green]) => sum + green, 0) / colors.length;
  const colors = await colorsAt(
    page,
    [...patch([0.08, 0.06]), ...patch([0.48, 0.38])],
    gray,
  );
  const corner = mean(colors.slice(0, 25));
  const middle = mean(colors.slice(25));
  expect(Math.abs(corner - middle)).toBeLessThan(6);
});
