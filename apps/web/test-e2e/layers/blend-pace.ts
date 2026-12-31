import type { Page } from '@playwright/test';

import { addLayer, call, newCanvas, start } from '../engine/agent';
import { expect, settle, ui } from '../fixtures';
import { retouched } from '../retouch/retouch';

/*
 * Two things blended, on a 1200 × 800 canvas, for how the steps
 * between them gather (docs/build/items/N-06.md).
 */

/** An empty canvas of that size, open. */
export async function opened(page: Page, path = '/') {
  await start(page, path);
  await newCanvas(page, 1200, 800);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
}

export const [FIRST, SECOND]: [number, number][] = [
  [200, 400],
  [1000, 400],
];

/** A black and a red circle on a level, so many between them, selected; their ids. */
export async function blended(page: Page, count = 7, more: object = {}) {
  const ends: string[] = [];
  for (const [i, [x, y]] of [FIRST, SECOND].entries()) {
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      strokeWidth: 0,
      fill: i ? '#ff0000' : '#000000',
      placement: {
        x: (x - 20) / 1200,
        y: (y - 20) / 800,
        width: 40 / 1200,
        height: 40 / 800,
        rotation: 0,
      },
    });
    ends.push(String(stepId));
  }
  const [from, to] = ends;
  const { stepIds } = await call(page, 'blend', {
    photoId: null,
    from,
    to,
    count,
    live: { spacing: 'steps', ...more },
  });
  await call(page, 'select', { photoId: null, id: from, same: null });
  await settle(page);
  return { from, to, steps: stepIds as string[] };
}

type Seen = {
  id: string;
  kind: string;
  values: {
    fill: string;
    placement: { x: number; y: number; width: number; height: number };
  };
};

/** Each of these steps' middle (px), width (px) and red. */
export async function stepsAt(page: Page, ids: readonly string[]) {
  const all = (await retouched(page)) as unknown as Seen[];
  return ids.map((id) => {
    const { values } = all.find((step) => step.id === id) as Seen;
    const { x, y, width, height } = values.placement;
    return {
      x: Math.round((x + width / 2) * 1200),
      y: Math.round((y + height / 2) * 800),
      width: Math.round(width * 1200),
      red: Number.parseInt(values.fill.slice(1, 3), 16),
    };
  });
}

export const handle = (page: Page, end: 'start' | 'end') =>
  page.locator(`[data-pace="${end}"]`);

/** The middle of a handle, on the page. */
export async function handleAt(page: Page, end: 'start' | 'end') {
  const box = await handle(page, end).boundingBox();
  if (!box) throw new Error(`no ${end} handle`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export const gather = (page: Page, how: string) =>
  ui(page).column.locator(`[data-gather="${how}"]`);
export const expectShown = (page: Page) =>
  expect(handle(page, 'start')).toBeVisible();
