import type { Page } from '@playwright/test';
import { keepModels, modelsKept, openImage, start } from '../engine/agent';
import {
  type FoundModel,
  keptFinders,
  standInFoundModels,
} from '../files/found-models';
import { expect, settle, type TestFile, ui } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { edgeThere, maskOf } from '../selection/selection';
import { DISC, HAIR, hairyPhoto, selectDisc } from './refined';

/*
 * The hair along the edge of what is selected, found by a model stood in
 * for (docs/build/items/A-06.md): brown hair on a green ground, all round a
 * disc selected a little past its body.
 */

/** Opens it with the disc selected, as an agent does; the model is there unless `here` is false. */
export async function openHairy(
  page: Page,
  {
    here = true,
    path,
    size = HAIR,
    ...stands
  }: {
    here?: boolean;
    path?: string;
    size?: XY;
    hold?: Partial<Record<FoundModel, number>>;
    fail?: readonly FoundModel[];
  } = {},
) {
  const models = await standInFoundModels(page, stands);
  if (here) await keepModels(page, keptFinders(['hair']));
  await start(page, path);
  if (here) await modelsKept(page);
  const file: TestFile = await hairyPhoto(page, size);
  await openImage(page, file);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
  await selectDisc(page);
  await edgeThere(page);
  return models;
}

export const hairButton = (page: Page) =>
  ui(page).column.locator('[data-find-hair]');

/** On a strand `out` pixels from the middle, the `k`th of 240, as `hairyPhoto` draws them; and half way to the next. */
export function strandAt(k: number, out: number): { on: XY; beside: XY } {
  const at = (n: number): XY => {
    // Each goes from its foot, inside the body, to its end, turned a little.
    const a = (n * Math.PI) / 120;
    const long = DISC.hair - 45 + ((k * 7) % 45);
    const foot = DISC.body - 10;
    const [ax, ay] = [foot * Math.cos(a), foot * Math.sin(a)];
    const [bx, by] = [long * Math.cos(a + 0.05), long * Math.sin(a + 0.05)];
    const share = (out - foot) / (long - foot);
    return [DISC.x + ax + (bx - ax) * share, DISC.y + ay + (by - ay) * share];
  };
  return { on: at(k), beside: at(k + 0.5) };
}

/** Strands long enough to be told from the ground 25 pixels past the body, on each side. */
export const STRANDS = [6, 51, 96, 141, 186, 231].map((k) =>
  strandAt(k, DISC.body + 25),
);

/** How much of the strands, and of the ground between them, is in, 0–255 each. */
export async function hairNow(page: Page, strands = STRANDS) {
  const said = await maskOf(
    page,
    strands.flatMap(({ on, beside }) => [on, beside]),
  );
  const values = said?.values ?? [];
  return {
    on: Math.min(...values.filter((_, i) => i % 2 === 0)),
    beside: Math.max(...values.filter((_, i) => i % 2 === 1)),
    digest: said?.digest,
  };
}

/** Waits until the strands are in and the ground between them is out. */
export const expectHair = (page: Page, strands = STRANDS) =>
  expect
    .poll(
      async () => {
        const { on, beside } = await hairNow(page, strands);
        return on > 130 && beside < 40;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
