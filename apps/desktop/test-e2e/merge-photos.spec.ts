import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { pixelPng } from '@photo/test-assets';

import { expect, photoName, quit, tempFolder, test } from './fixtures';

/*
 * Several shots merged into a new photo in the app (docs/build/items/S-35.md):
 * read from where the person's files are, by the merge workers the app
 * serves itself, and there again after a restart with those files gone.
 */

test('a bracket is merged from the person’s files, and the photo opens with them gone', async ({
  launch,
}) => {
  const folder = join(tempFolder('photo-bracket-'), 'bracket');
  mkdirSync(folder);
  const names = ['dark.png', 'middle.png', 'light.png'];
  const before = names.map((name, k) => {
    const light = 2 ** ((k - 1) * 0.8);
    const bytes = pixelPng(480, 320, (x, y) => {
      const cell = ((x >> 4) * 73 + (y >> 4) * 151 + (x >> 4) * (y >> 4)) % 97;
      const v = Math.min(255, Math.round((40 + cell) * light));
      return [v, Math.round(v * 0.9), Math.round(v * 0.75)];
    });
    writeFileSync(join(folder, name), bytes);
    return bytes;
  });

  const first = await launch();
  const { page } = first;
  // The button may not be wired yet right after the window loads.
  await expect(async () => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 2_000 }),
      page.getByRole('button', { name: /^Open a photo/ }).click(),
    ]);
    await chooser.setFiles(names.map((name) => join(folder, name)));
  }).toPass({ timeout: 20_000 });
  await expect(photoName(page)).toHaveText('light.png');
  await page.keyboard.press('Shift+ControlOrMeta+m');
  const dialog = page.locator('[data-slot="dialog-content"][data-open]');
  await expect(dialog.locator('[data-pages-stage]')).toHaveAttribute(
    'aria-busy',
    'false',
    { timeout: 60_000 },
  );
  await expect(dialog.locator('[data-merge-view]')).toHaveAttribute(
    'data-merge-view',
    'hdr',
  );
  await dialog.getByRole('button', { name: 'Merge', exact: true }).click();
  const done = page
    .locator('[data-slot="toast"]')
    .filter({ hasText: 'Merged into middle-HDR.png' });
  await expect(done).toBeVisible({ timeout: 60_000 });
  await done.getByRole('button', { name: 'Open' }).click();
  await expect(photoName(page)).toHaveText('middle-HDR.png');
  // The person's files are as they were.
  names.forEach((name, k) => {
    expect(readFileSync(join(folder, name)).equals(before[k])).toBe(true);
  });
  await quit(first.app);
  rmSync(folder, { recursive: true });

  const again = await launch();
  await again.page
    .getByRole('button', { name: /^middle-HDR\.png/ })
    .dispatchEvent('click');
  await expect(photoName(again.page)).toHaveText('middle-HDR.png');
  await expect(
    again.page.locator('[data-slot="toast"]').filter({ hasText: /find|open/ }),
  ).toHaveCount(0);
});
