import type { Page } from '@playwright/test';
import { call, exported } from '../engine/agent';
import {
  expect,
  openWithPicker,
  settle,
  solidPhoto,
  test,
  ui,
} from '../fixtures';
import { turnView } from './turned';

/*
 * Ways to see a photo are of the screen alone (docs/build/items/N-22.md):
 * with every one of them on, its document and the files it makes are to a
 * byte what they were.
 */

const see = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Ways to see the photo' }).click();
  await page.getByRole('button', { name, exact: true }).click();
};

test('every way to see it at once: the document and the files it makes are the same to a byte', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('red.png', 900, 600, [200, 40, 40]),
    solidPhoto('blue.png', 900, 600, [40, 60, 200]),
  ]);
  await settle(page);
  await page.locator('[data-open-photo]').first().click();
  await expect(ui(page).topBar.getByRole('heading')).toHaveText('red.png');
  const added = await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: { fill: '#00ff88' },
    layerId: null,
  });
  await settle(page);
  const made = async () => ({
    document: await call(page, 'get_photo', {
      photoId: null,
      detail: 'layers',
    }),
    png: (await exported(page, { format: null })).base64,
    svg: (await exported(page, { format: 'svg' })).base64,
    psd: (await exported(page, { format: 'psd' })).base64,
  });
  const before = await made();
  expect(await made()).toEqual(before);

  await page.keyboard.press('Shift+N');
  await turnView(page, 30, true);
  await page.keyboard.press('Alt+l');
  for (const name of [
    'As seen without green cones',
    'Repeated on every side',
    'The middle and the safe areas',
    'Another photo over it',
  ]) {
    await see(page, name);
  }
  for (const key of ['Alt+i', 'Alt+o', 'Alt+p']) {
    if (key === 'Alt+i') {
      await call(page, 'select', {
        photoId: null,
        id: added.stepId,
        same: null,
      });
    }
    await page.keyboard.press(key);
    await settle(page);
    await expect(page.locator('[data-seen-bar]')).toBeVisible();
    expect(await made(), key).toEqual(before);
  }
});
