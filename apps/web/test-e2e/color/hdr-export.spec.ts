import { readFile } from 'node:fs/promises';
import { avifGainMap, jpegGainMap } from '@photo/engine/testing';

import { serveAvif } from '../engine/avif';
import { callTool, expect, openWithPicker, photo, test, ui } from '../fixtures';
import { expectHdrSwitchFits, openExport, openHdrExport } from './hdr-export';

/*
 * Export of an HDR photo (E-09): AVIF among the formats, and one switch,
 * on, that keeps the light past white in a JPEG or an AVIF. An AVIF takes
 * a while to make: it says so, and can be stopped.
 */

test('an HDR photo’s JPEG and AVIF keep its light while HDR is on; the switch is one key', async ({
  page,
}) => {
  const panel = await openHdrExport(page);
  const hdr = panel.getByRole('switch', { name: 'HDR' });
  await expect(hdr).toBeChecked();
  const saved = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name: 'Save…' }).click(),
    ]);
    await expect(panel).toHaveCount(0);
    return readFile(await download.path());
  };
  const lit = await saved();
  expect(await jpegGainMap(new Blob([lit]))).not.toBeNull();
  // Off by the keyboard, and said.
  await openExport(page);
  await expect(hdr).toBeChecked();
  await hdr.focus();
  await page.keyboard.press('Space');
  await expect(hdr).not.toBeChecked();
  expect(await jpegGainMap(new Blob([await saved()]))).toBeNull();

  await openExport(page);
  await panel.getByRole('radio', { name: /^AVIF/ }).click();
  const avif = await saved();
  expect(avif.subarray(4, 12).toString('latin1')).toBe('ftypavif');
  expect(avifGainMap(new Uint8Array(avif))).not.toBeNull();
});

test('an ordinary photo has no switch, made brighter than white or not, nor an HDR photo with no light left', async ({
  page,
}) => {
  await serveAvif(page);
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:exposure',
      values: { exposure: 3 },
      layerId: null,
    },
    'auto',
  );
  expect(added.isError).toBeFalsy();
  const panel = await openExport(page);
  await expect(panel.getByText(/^About /)).toBeVisible();
  await expect(panel.getByRole('switch')).toHaveCount(0);
  await panel.getByRole('radio', { name: /^AVIF/ }).click();
  await expect(panel.getByRole('switch')).toHaveCount(0);
});

test('an AVIF being made says so and is stopped at once, with no file; edits go on meanwhile', async ({
  page,
}) => {
  const served = await serveAvif(page, { hold: 20_000 });
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const panel = await openExport(page);
  await panel.getByRole('radio', { name: /^AVIF/ }).click();
  let downloads = 0;
  page.on('download', () => {
    downloads++;
  });
  await panel.getByRole('button', { name: 'Save…' }).click();
  await expect(panel.getByRole('status')).toHaveText('Making the AVIF…');
  await expect.poll(() => served.asked).toBeGreaterThan(1);
  // Another layer is calculated while the encoder holds its thread.
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:fill',
      values: { color: '#ff0000' },
      layerId: null,
    },
    'auto',
  );
  expect(added.isError).toBeFalsy();
  await expect(ui(page).layerRows).toHaveCount(2);
  await expect(ui(page).stage.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(panel.getByRole('status')).toHaveText('Making the AVIF…');
  const stop = panel.getByRole('button', { name: 'Cancel' });
  await stop.click();
  await expect(panel.getByRole('button', { name: 'Save…' })).toBeEnabled({
    timeout: 1000,
  });
  await expect(panel.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(page.getByText('Couldn’t export the photo')).toHaveCount(0);
  expect(downloads).toBe(0);
  // The next one is made, by an encoder started again.
  served.hold = 0;
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save…' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.avif$/);
});

test('without the encoder Export says why and saves nothing, and can be asked again', async ({
  page,
}) => {
  const served = await serveAvif(page, { encoder: false });
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  const panel = await openExport(page);
  await panel.getByRole('radio', { name: /^AVIF/ }).click();
  const save = panel.getByRole('button', { name: 'Save…' });
  await save.click();
  await expect(page.getByText(/Check the connection/)).toBeVisible();
  await expect(panel).toBeVisible();
  served.encoder = true;
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    save.click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.avif$/);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const path of ['/', '/ko']) {
    test(`the switch fits: ${scheme} ${path}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await expectHdrSwitchFits(page, path);
    });
  }
}
