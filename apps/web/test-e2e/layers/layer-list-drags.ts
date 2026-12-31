import type { Locator, Page } from '@playwright/test';

import { callTool, expect, openWithPicker, photo, ui } from '../fixtures';

/** What the layers' list is worked with, for the specs that do. */

export const BOX = (x: number, y: number) => ({
  x,
  y,
  width: 0.2,
  height: 0.2,
  rotation: 0,
});

export type Made = { stepId: string; layerId: string };

/** An agent's tool, doing right away. */
export async function made(page: Page, name: string, args: unknown) {
  const result = (await callTool(
    page,
    name,
    args as Record<string, unknown>,
    'auto',
  )) as { structuredContent?: unknown };
  return result.structuredContent as Made & Record<string, unknown>;
}

/** A photo open with these shapes on it, each on a layer of its own by its name, the last the highest. */
export async function openWith(
  page: Page,
  names: string[],
  phone = false,
  /** On a canvas the app made, which is there again without its file. */
  canvas = false,
  path = '/',
) {
  await page.goto(path);
  if (canvas) {
    await page.waitForFunction(() => '__photoE2E' in window);
    await made(page, 'new_canvas', {
      width: 320,
      height: 200,
      background: '#dd7744',
    });
    await expect(ui(page).editor).toBeVisible();
  } else await openWithPicker(page, [await photo('photo.png')]);
  const layers: Record<string, Made> = {};
  for (const [index, name] of names.entries()) {
    const layer = await made(page, 'add_layer', {
      toolId: 'layer:shape',
      values: {
        fill: '#3366ff',
        placement: BOX(0.05 + index * 0.12, 0.1 + index * 0.1),
      },
    });
    await made(page, 'layer', {
      photoId: null,
      id: layer.layerId,
      action: 'rename',
      name,
      with: null,
    });
    layers[name] = layer;
  }
  // A phone lists them in a sheet.
  if (!phone) await expect(rows(page)).toHaveCount(names.length + 1);
  return layers;
}

const list = (page: Page) => page.locator('[data-layer-list]');
export const rows = (page: Page) => list(page).getByRole('listitem');

/** The list in words: each row's name behind a dash for each layer it is in. */
export const listed = (page: Page) =>
  list(page)
    .locator('[data-row]')
    .evaluateAll((all) =>
      all
        .map((row) => ({
          top: row.getBoundingClientRect().top,
          said: `${'-'.repeat(Number(row.getAttribute('data-depth') ?? 0))}${
            row.querySelector('[data-row-name]')?.textContent
          }`,
        }))
        .sort((a, b) => a.top - b.top)
        .map(({ said }) => said),
    );

/** A row by its whole name. */
export const rowOf = (page: Page, name: string): Locator =>
  list(page)
    .locator('[data-row]')
    .filter({
      has: page.locator('[data-row-name]').getByText(name, { exact: true }),
    });

export const pressRow = (
  page: Page,
  name: string,
  modifiers?: ('Shift' | 'ControlOrMeta' | 'Alt')[],
) => rowOf(page, name).getByRole('button').first().click({ modifiers });

type At = 'over' | 'under' | 'middle';

/**
 * Drags a row by the mouse to another: its upper edge, its lower or its
 * middle, `aside` px to the side of where it was taken; `rest` waits there
 * for what dropping on it does. It isn't let go of.
 */
export async function dragTo(
  page: Page,
  name: string,
  to: string,
  at: At,
  { aside = 0, rest = false }: { aside?: number; rest?: boolean } = {},
) {
  const from = await rowOf(page, name).boundingBox();
  const target = await rowOf(page, to).boundingBox();
  if (!from || !target) throw new Error('a row is not there');
  const x = from.x + 60;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, from.y + from.height / 2 + 6, { steps: 2 });
  const y =
    at === 'middle'
      ? target.y + target.height / 2
      : at === 'over'
        ? target.y + 4
        : target.y + target.height - 4;
  await page.mouse.move(x + aside, y, { steps: 6 });
  if (rest) await page.waitForTimeout(700);
  // A frame, for the line to be where the pointer is.
  await page.waitForTimeout(60);
}

/** The names of the layers picked in the list. */
export const pickedRows = (page: Page) =>
  list(page)
    .locator('[aria-current] [data-row-name]')
    .evaluateAll((all) => all.map((name) => name.textContent));

export { ui };
