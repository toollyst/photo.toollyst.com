import type { Download, Page } from '@playwright/test';

import { call, decode, type Picture, unzip } from '../engine/agent';
import { expect, ui } from '../fixtures';

/* The features that keep versions of a photo: its layer comps, its saved selections, its sheet. */

export const column = (page: Page) => ui(page).column;

/** Opens one of the photo's features by its id, the photo selected. */
export async function openFeature(page: Page, id: string) {
  await page.keyboard.press('Escape');
  const all = column(page).getByRole('button', { name: 'All features' });
  const feature = column(page).locator(`[data-feature="${id}"]`);
  if (!(await feature.isVisible())) {
    if (!(await all.isVisible())) {
      await column(page).getByRole('button', { name: 'Back' }).click();
    }
    await all.click();
  }
  await feature.click();
}

/** Selects the photo itself, by its row at the foot of the list. */
export const selectPhoto = async (page: Page) =>
  column(page)
    .getByRole('navigation', { name: 'Layers' })
    .getByRole('button', { name: 'Photo', exact: true })
    .click();

/** Exports what the dialog was asked for, as PNG, to the downloads. */
export async function exportAll(page: Page, count: number) {
  const dialog = page
    .locator('[data-slot="dialog-content"]')
    .filter({ has: page.getByRole('heading', { name: 'Export' }) });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-export-preview]')).toHaveAttribute(
    'aria-busy',
    'false',
    { timeout: 20_000 },
  );
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60_000 }),
    dialog
      .getByRole('button', {
        name: count === 1 ? 'Export 1 photo' : `Export ${count} photos`,
      })
      .click(),
  ]);
  return download;
}

/** The pictures in a ZIP that was downloaded, by name, each read at some places (0–1). */
export async function picturesIn(
  page: Page,
  download: Download,
  places: [number, number][],
): Promise<Record<string, Picture>> {
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) {
    chunks.push(Buffer.from(chunk));
  }
  const files = unzip(Buffer.concat(chunks));
  const found: Record<string, Picture> = {};
  for (const { name, bytes } of files) {
    const mimeType = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const base64 = bytes.toString('base64');
    found[name] = await decode(page, { base64, mimeType }, places);
  }
  return found;
}

/** Pastes words into the element that is there for them. */
export const pasteText = (page: Page, text: string) =>
  page.locator('[data-sheet]').evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    element.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, text);

/** Names a layer, by an agent. */
export const rename = (page: Page, id: unknown, name: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action: 'rename',
    name,
    with: null,
  });

/** Keeps a comp of how the layers are, by an agent. */
export const saveComp = (
  page: Page,
  name: string,
  comment: string | null = null,
  uses: Record<string, boolean> | null = null,
) =>
  call(page, 'comps', {
    photoId: null,
    action: 'save',
    id: null,
    name,
    comment,
    uses,
  });

/** Selects a band of the photo from `x`, `width` wide (0–1), by an agent. */
export const selectBand = (page: Page, x: number, width: number) =>
  call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [x, 0, width, 1],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    people: null,
    mask: null,
  });
