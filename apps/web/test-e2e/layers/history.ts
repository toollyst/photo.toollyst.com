import type { Locator, Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, settle, ui } from '../fixtures';

/*
 * The history (docs/build/items/S-18.md) for its tests in any window: the
 * tab beside the layers, on the column or in a phone's sheet of layers.
 */

/** What the photo's layers and its history are in: the column, or a phone's sheet while it is up. */
const place = (page: Page) =>
  (page.viewportSize()?.width ?? 0) < 640
    ? page.getByRole('dialog')
    : ui(page).column;

export const tabOf = (page: Page, name: 'layers' | 'history') =>
  place(page).getByRole('tab', {
    name: name === 'layers' ? /^(Layers|레이어)$/ : /^(History|기록)$/,
  });

/** The history, in view: on a phone, from the button of its layers. */
export async function openHistory(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 640) {
    // Not what else has layers in its name: the one that opens the sheet.
    const button = ui(page)
      .editor.getByRole('button', { name: /^(Layers|레이어)/ })
      .and(page.locator('[aria-haspopup="dialog"]'));
    if (!(await page.getByRole('dialog').isVisible())) await button.click();
  }
  await tabOf(page, 'history').click();
  const { history } = historyOf(page);
  await expect(history).toBeVisible();
  await settle(page);
  return history;
}

export function historyOf(page: Page) {
  const history = place(page).getByRole('region', { name: /^(History|기록)$/ });
  const entries = history.getByRole('list', { name: /^(Edits|편집)$/ });
  const snapshots = history.getByRole('list', { name: /^(Snapshots|스냅숏)$/ });
  return {
    history,
    entries,
    /** The lines there are, the newest first, each the button that goes there. */
    lines: entries.getByRole('listitem').locator('button:first-child').first(),
    /** The line the photo is at. */
    now: entries.locator('[aria-current="step"]'),
    line: (text: string | RegExp) =>
      entries.getByRole('listitem').filter({ hasText: text }),
    snapshots,
    chip: (name: string | RegExp) =>
      snapshots.getByRole('listitem').filter({ hasText: name }),
    take: history.getByRole('button', { name: /^(Snapshot|스냅숏)$/ }),
  };
}

/** What the lines say, the newest first. */
export const said = async (page: Page) =>
  historyOf(page)
    .entries.locator('li > div > button > span:last-child')
    .allTextContents();

/** What the history brush in hand is set with. */
export const brushOptions = (page: Page) =>
  ui(page).column.getByRole('region', { name: 'History brush' });

/** Takes the history brush to paint a line or a snapshot of the history back. */
export async function paintBack(page: Page, entry: Locator, name: string) {
  await entry.hover();
  await entry.getByRole('button', { name: `More about ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Paint this back' }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(brushOptions(page)).toBeVisible();
}

/** Puts one of the brush's sliders at an end: until it is there, as a menu that goes hands the focus back to its line. */
export async function brushAt(
  page: Page,
  name: 'Soft edge' | 'Brush size',
  end: 'min' | 'max',
) {
  const slider = brushOptions(page).getByRole('slider', { name });
  const value = await slider.getAttribute(end);
  if (value === null) throw new Error(`${name} has no ${end}`);
  await expect(async () => {
    await slider.press(end === 'min' ? 'Home' : 'End');
    expect(await slider.inputValue()).toBe(value);
  }).toPass({ timeout: 10_000 });
}

/** The photo's steps, as an agent reads them. */
export async function stepsOf(page: Page) {
  const { canvas, layers } = await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  });
  if (!layers) throw new Error('no layers to read');
  return JSON.stringify({ canvas, layers });
}
