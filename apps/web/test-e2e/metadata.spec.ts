import { readFile } from 'node:fs/promises';

import {
  expect,
  jpegWithExif,
  openWithPicker,
  outputSettings,
  photo,
  test,
  ui,
} from './fixtures';

test('the source shows what the file records, and one click removes it', async ({
  page,
}) => {
  await page.goto('/');
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [await jpegWithExif(page)]);
  await stepsPanel.getByRole('button', { name: /^Background/ }).click();

  await expect(settingsPanel).toContainText('Google Pixel Test');
  await expect(settingsPanel).toContainText('2026-09-29 18:35');
  await expect(settingsPanel).toContainText('Location');
  await expect(settingsPanel).toContainText(
    'This file records where the photo was taken.',
  );

  await settingsPanel.getByRole('button', { name: 'Remove metadata' }).click();
  await expect(await outputSettings(page)).toContainText('Remove Metadata');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('JPEG');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    canvas.getByRole('button', { name: 'Download output' }).click(),
  ]);
  const saved = await readFile(await download.path());
  expect(saved.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(false);
  expect(saved.includes(Buffer.from('Pixel Test', 'latin1'))).toBe(false);

  // Once the step is there, the source stops asking.
  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await expect(settingsPanel).toContainText('Google Pixel Test');
  await expect(
    settingsPanel.getByRole('button', { name: 'Remove metadata' }),
  ).toHaveCount(0);
});

test('photos without metadata show only the file facts', async ({ page }) => {
  await page.goto('/');
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo('plain.png')]);
  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await expect(settingsPanel).toContainText('plain.png');
  await expect(settingsPanel).not.toContainText('Camera');
  await expect(settingsPanel).not.toContainText('Location');
});
