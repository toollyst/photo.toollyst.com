import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
  ui,
} from '../fixtures';

/*
 * What the person sees of a layer that couldn't be drawn (E-12): a mark on
 * its row with why and Try again, and the same said in Export before a file
 * is made without it.
 */

const WHY = 'This pattern has no picture.';

async function patternWithoutPicture(page: Page) {
  const made = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:pattern',
      values: { pattern: 'image' },
      layerId: null,
    },
    'auto',
  );
  if (made.isError) throw new Error(made.text);
  return made.data.stepId as string;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
});

test('its row is marked, in both widths, with why and Try again, and nothing moves', async ({
  page,
}) => {
  const layers = page.getByRole('navigation', { name: 'Layers' });
  const before = await layers.boundingBox();
  await patternWithoutPicture(page);
  const mark = layers.getByRole('button', { name: /couldn’t be drawn/ });
  await expect(mark).toBeVisible();
  // The stack is as wide as it was: the mark is over the thumbnail.
  expect((await layers.boundingBox())?.width).toBe(before?.width);
  const row = layers
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: /couldn’t be drawn/ }) });
  const height = (await row.boundingBox())?.height;
  await layers.getByRole('button', { name: 'Show layer names' }).click();
  await expect(mark).toBeVisible();
  expect((await row.boundingBox())?.height).toBe(height);
  await mark.click();
  const why = page.getByRole('dialog', {
    name: 'This layer couldn’t be drawn',
  });
  await expect(why).toContainText(WHY);
  await expectNoCutText(page, 'why a layer isn’t drawn');
  await expectNoHorizontalOverflow(page);
  // Tried again, it fails again, and says so still.
  await why.getByRole('button', { name: 'Try again' }).click();
  await expect(why).toContainText(WHY);
  // Set right, the mark goes.
  await page.keyboard.press('Escape');
  const { layers: list } = (
    await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask')
  ).data as { layers: unknown[] };
  const stepId = JSON.stringify(list).match(/"stepId":"([^"]+)"/)?.[1];
  await callTool(
    page,
    'set_values',
    { photoId: null, stepId, values: { pattern: 'stripes' }, props: null },
    'auto',
  );
  await expect(mark).toHaveCount(0);
});

test('Export says it before the file is made, and the file’s toast after', async ({
  page,
}) => {
  await patternWithoutPicture(page);
  await expect(
    page.getByRole('button', { name: /couldn’t be drawn/ }),
  ).toBeVisible();
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog', { name: 'Export' });
  const notice = panel.getByRole('alert');
  await expect(notice).toContainText(
    'A layer couldn’t be drawn and won’t be in the file',
  );
  await expect(notice).toContainText(WHY);
  await expect(notice.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expectNoCutText(page, 'Export with a layer missing');
  // A project keeps the layer: nothing to say.
  await panel.getByRole('radio', { name: /^Project/ }).click();
  await expect(notice).toHaveCount(0);
  await panel.getByRole('radio', { name: /^PNG/ }).click();
  await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save…' }).click(),
  ]);
  await expect(page.getByText('Saved, not quite as asked')).toBeVisible();
  await expect(
    page.getByText(/“Pattern fill” couldn’t be drawn and isn’t in it/),
  ).toBeVisible();
});
