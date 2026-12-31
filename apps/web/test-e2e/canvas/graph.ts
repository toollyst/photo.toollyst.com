import type { Page } from '@playwright/test';
import { boxAt, pick } from '../design/three-d';
import { addLayer } from '../engine/agent';
import { expect, ui } from '../fixtures';
import { retouched } from '../retouch/retouch';

/*
 * A graph by its sheet (docs/build/items/S-59.md), for the desktop's, the
 * tablet's and the phone's tests.
 */

export const sheet = (page: Page) => page.locator('[data-graph-sheet]:visible');
export const cell = (page: Page, row: number, column: number) =>
  sheet(page).locator(`[data-cell="${row}:${column}"]`);

export async function withGraph(page: Page, values: object = {}) {
  const { stepId } = await addLayer(page, 'layer:graph', {
    background: '#ffffff',
    placement: boxAt(240, 160, 720, 480),
    ...values,
  });
  await pick(page, stepId);
  return String(stepId);
}

export const graphNow = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => kind === 'graph')?.values ?? {};
/** Its numbers and names, a line for each row. */
export const dataNow = async (page: Page) =>
  String((await graphNow(page)).data)
    .split('\n')
    .map((line) => line.split('\t'));

/** Pastes text on the cell in focus, as a spreadsheet gives it. */
export const pasteText = (page: Page, text: string) =>
  page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, text);

export async function act(page: Page, what: string) {
  await page.locator('[data-sheet-menu]:visible').click();
  await page.locator(`[data-sheet-act="${what}"]`).click();
  await expect(page.locator(`[data-sheet-act="${what}"]`)).toHaveCount(0);
}
export const kindButton = (page: Page, type: string) =>
  ui(page).column.locator(`[data-graph-type="${type}"]`);
