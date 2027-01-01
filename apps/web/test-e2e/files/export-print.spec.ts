import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { addLayer, openImage, start } from '../engine/agent';
import { expect, expectNoCutText, pixelPng, settle, test } from '../fixtures';

/* A PDF for a print shop, out of the Export sheet (docs/build/items/N-15.md). */

/** Saves the PDF of a kind; its bytes as text. */
async function savedPdf(page: Page, kind: string) {
  await page
    .getByRole('group', { name: 'Kind of PDF' })
    .getByRole('button', { name: kind, exact: true })
    .click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save…' }).click(),
  ]);
  return (await readFile(await download.path())).toString('latin1');
}

const openExport = async (page: Page) => {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('radio', { name: /^PDF/ }).click();
};

test('a PDF is made for anyone, or as the PDF/X a print shop takes', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'card.png',
    mimeType: 'image/png',
    buffer: pixelPng(300, 200, () => [200, 120, 60]),
  });
  await addLayer(page, 'layer:shape', { shape: 'star' });
  await settle(page);

  await openExport(page);
  await expectNoCutText(page);
  expect(await savedPdf(page, 'PDF')).not.toContain('GTS_PDFXVersion');
  await openExport(page);
  const x4 = await savedPdf(page, 'PDF/X-4');
  expect(x4).toContain('/GTS_PDFXVersion (PDF/X-4)');
  await openExport(page);
  const x1a = await savedPdf(page, 'PDF/X-1a');
  expect(x1a).toContain('/GTS_PDFXVersion (PDF/X-1a:2003)');
  expect(x1a).toContain('/DeviceCMYK');
});

test('a PDF takes a password, and what those who open it may do', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'card.png',
    mimeType: 'image/png',
    buffer: pixelPng(300, 200, () => [200, 120, 60]),
  });
  await openExport(page);
  const password = page.getByLabel('Password to open it');
  await expect(
    page.getByRole('switch', { name: 'Allow printing' }),
  ).toHaveCount(0);
  await password.fill('열려라 참깨');
  await expect(
    page.getByRole('switch', { name: 'Allow printing' }),
  ).toBeChecked();
  await page.getByRole('switch', { name: 'Allow copying from it' }).click();
  await expectNoCutText(page);
  const locked = await savedPdf(page, 'PDF');
  expect(locked.startsWith('%PDF-2.0')).toBe(true);
  expect(locked).toContain('/Filter /Standard /V 5 /R 6');
  // Printing (3, 12), copying (5) and reading aloud (10).
  const allowed = Number(/\/P (-?\d+)/.exec(locked)?.[1]);
  expect(
    [3, 4, 5, 6, 9, 10, 11, 12].filter((n) => allowed & (1 << (n - 1))),
  ).toEqual([3, 5, 10, 12]);
  // A print shop's takes none: PDF/X can't be locked.
  await openExport(page);
  await page
    .getByRole('group', { name: 'Kind of PDF' })
    .getByRole('button', { name: 'PDF/X-4', exact: true })
    .click();
  await expect(password).toHaveCount(0);
});
