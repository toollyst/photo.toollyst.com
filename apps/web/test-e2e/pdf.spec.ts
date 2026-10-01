import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputSettings,
  photo,
  test,
  ui,
  zipNames,
} from './fixtures';

/** Downloads the output from the canvas header and returns it as text. */
async function downloadPdf(page: Page, name: RegExp) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    ui(page).canvas.getByRole('button', { name }).click(),
  ]);
  const text = (await readFile(await download.path())).toString('latin1');
  return { name: download.suggestedFilename(), text };
}

const mediaBoxes = (pdf: string) =>
  [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(
    ([, width, height]) => [Number(width), Number(height)],
  );

test('photos opened on a PDF page become one PDF, in the order they came', async ({
  page,
}) => {
  await page.goto('/tools/jpg-to-pdf');
  const { stepsPanel, canvas, tabs } = ui(page);
  await openWithPicker(page, [
    photo('receipt-1.png', 320, 200),
    photo('receipt-2.png', 200, 320),
    photo('receipt-3.png', 200, 200),
  ]);
  // The PDF goes on the first photo, which opens.
  await expect(tabs.filter({ hasText: 'receipt-1.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(await outputSettings(page)).toContainText('JPG to PDF');
  await expect(await outputSettings(page)).toContainText('3 pages · A4');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('Saves as a PDF · 3 pages');
  const pdf = await downloadPdf(page, /^Download PDF/);
  expect(pdf.name).toBe('receipt-1.pdf');
  expect(pdf.text.startsWith('%PDF-1.4')).toBe(true);
  expect(pdf.text.trimEnd().endsWith('%%EOF')).toBe(true);
  // A4, turned to match each photo: landscape, portrait, portrait.
  expect(mediaBoxes(pdf.text)).toEqual([
    [841.89, 595.28],
    [595.28, 841.89],
    [595.28, 841.89],
  ]);
});

test('a PDF drops the page of a photo that is removed', async ({ page }) => {
  await page.goto('/tools/image-to-pdf');
  const { stepsPanel, photosPanel } = ui(page);
  await openWithPicker(page, [photo('one.png'), photo('two.png')]);
  await expect(await outputSettings(page)).toContainText('2 pages');

  const two = photosPanel.getByRole('listitem').filter({ hasText: 'two.png' });
  await two.hover();
  await two.getByRole('button', { name: 'Remove two.png' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(ui(page).canvas).toContainText('Saves as a PDF · 1 page');
});

test('photo-size pages and Download all both save the PDF', async ({
  page,
}) => {
  await page.goto('/tools/png-to-pdf');
  const { settingsPanel, stepsPanel, photosPanel } = ui(page);
  await openWithPicker(page, [photo('shot.png', 400, 300), photo('b.png')]);
  await settingsPanel
    .getByRole('combobox', { name: 'Page size' })
    .selectOption('Same as photo');
  await expect(await outputSettings(page)).toContainText('Photo size');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const pdf = await downloadPdf(page, /^Download PDF/);
  // 96 pixels to the inch: 400 × 300 px is 300 × 225 pt.
  expect(mediaBoxes(pdf.text)[0]).toEqual([300, 225]);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    photosPanel.getByRole('button', { name: /^Download all/ }).click(),
  ]);
  expect(zipNames(await readFile(await download.path()))).toEqual([
    'shot.pdf',
    'b.png',
  ]);
});
