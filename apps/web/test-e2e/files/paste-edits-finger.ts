import { expect, type Page } from '@playwright/test';

import {
  callTool,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { hold, toPhotos } from '../home/library-finger';

/** One photo's edits put on others by a finger: held to pick, from the menu. */
export async function pasteByFinger(page: Page) {
  // A long way for one finger on a slow machine.
  test.setTimeout(90_000);
  await page.goto('/');
  await importDrawn(
    page,
    [120, 90, 60].map((level, i) => ({
      name: `gray-${i}.png`,
      width: 640,
      height: 420,
      color: `rgb(${level} ${level} ${level})`,
    })),
  );
  const { press } = libraryOf(page);
  await toPhotos(page);
  const fits = async (where: string) => {
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, where);
  };
  await press('gray-0.png').tap();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  const made = await callTool(
    page,
    'add_layer',
    { toolId: 'layer:adjust', values: { exposure: 30, saturation: 20 } },
    'auto',
  );
  expect(made.isError).toBeFalsy();
  await page.goBack();
  await toPhotos(page);

  // What was edited last goes first: held once it is there.
  await expect(
    page.locator('[data-photo]').first().getByRole('button').first(),
  ).toHaveAccessibleName(/^gray-0/);
  await hold(page, press('gray-0.png'));
  await expect(page.getByText('1 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Copy edits' }).tap();
  await expect(page.getByText('Edits copied: gray-0.png')).toBeVisible();
  await press('gray-1.png').tap();
  await press('gray-2.png').tap();
  await expect(page.getByText('3 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Paste edits…' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Paste edits' });
  const looks = dialog.locator('[data-paste-look]');
  await expect(looks).toHaveCount(2);
  await expect(looks.first().locator('canvas')).toBeVisible();
  await fits('the dialog by finger');
  // A finger's size, all that is pressed in it.
  for (const button of await dialog.locator('button:visible').all()) {
    if (
      await button.evaluate((each) =>
        each.matches('[role=checkbox],[role=switch],[data-slot=dialog-close]'),
      )
    )
      continue;
    expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      43,
    );
  }
  await dialog.getByText('Texture, clarity, saturation').tap();
  await expect(
    dialog.getByRole('checkbox', { name: 'Texture, clarity, saturation' }),
  ).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Paste on 2 photos' }).tap();
  await expect(page.getByText('Edits pasted on 2 photos')).toBeVisible();

  // They are over what a hand presses next.
  const notices = page.locator('[data-slot="toast-close"]:visible');
  await expect(async () => {
    if (await notices.count()) await notices.first().tap({ timeout: 1000 });
    await expect(notices).toHaveCount(0, { timeout: 500 });
  }).toPass();
  await page.getByRole('button', { name: 'Open', exact: true }).tap();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
}
