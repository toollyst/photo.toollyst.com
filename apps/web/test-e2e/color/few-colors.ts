import type { Page } from '@playwright/test';

import { addLayer, call } from '../engine/agent';
import { settle } from '../fixtures';
import { retouched } from '../retouch/retouch';

/** A photo with its colors made few, that layer selected; its id. */
export async function withFewColors(
  page: Page,
  values: Record<string, unknown> = {},
): Promise<string> {
  const { stepId } = await addLayer(page, 'layer:few-colors', values);
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

/** A layer's own values, as they are kept. */
export const valuesOf = async (page: Page, id: string) =>
  ((await retouched(page)).find((each) => each.id === id)?.values ??
    {}) as Record<string, unknown>;

/** The table shown: the whole of it, its colors, and what each is drawn as. */
export const tableOf = (page: Page) => {
  const part = page.locator('[data-few-colors]');
  const colors = part.locator('button[data-of]');
  return {
    part,
    colors,
    picked: part.locator('[data-color-of-table]'),
    all: () =>
      colors.evaluateAll((each) =>
        each.map((one) => one.getAttribute('data-of') ?? ''),
      ),
    drawn: () =>
      colors.evaluateAll((each) =>
        each.map((one) => one.getAttribute('data-as') ?? ''),
      ),
  };
};
