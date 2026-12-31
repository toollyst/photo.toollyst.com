import { expect, type Page } from '@playwright/test';

import {
  callTool,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { hold, toPhotos } from '../home/library-finger';
import { dialogOf, grays, keptOf } from './put-on-photos';

/** The notices away: they are over what a hand presses next. */
async function clearNotices(page: Page) {
  const notices = page.locator('[data-slot="toast-close"]:visible');
  await expect(async () => {
    if (await notices.count()) await notices.first().tap({ timeout: 1000 });
    await expect(notices).toHaveCount(0, { timeout: 500 });
  }).toPass();
}

/**
 * An action recorded and played by a finger: `more` opens the photo's own
 * ⋯ in the editor, and its lines have the role `line`.
 */
export async function playByFinger(
  page: Page,
  more: () => Promise<void>,
  line: 'button' | 'menuitem',
) {
  test.setTimeout(90_000);
  await page.goto('/');
  await importDrawn(page, grays(120, 90, 60));
  const { press } = libraryOf(page);
  await toPhotos(page);
  await press('gray-0.png').tap();
  await expect(page.locator('[data-studio="editor"]')).toBeVisible();
  await more();
  await page.getByRole(line, { name: 'Record an action' }).tap();
  const pill = page.locator('[data-recording]');
  await expect(pill).toBeVisible();
  for (const values of [{ exposure: 30 }, { exposure: 30, saturation: 20 }]) {
    const read = await callTool(page, 'get_photo', {}, 'auto');
    const [own] = (read.data.layers ?? []) as { stepId: string }[];
    const made = own
      ? await callTool(
          page,
          'set_values',
          { stepId: own.stepId, values },
          'auto',
        )
      : await callTool(
          page,
          'add_layer',
          { toolId: 'layer:adjust', values },
          'auto',
        );
    expect(made.isError, made.text).toBeFalsy();
  }
  await expect(pill).toContainText('Recording · 2 steps');
  await expectNoCutText(page, 'the recording');
  await expectNoHorizontalOverflow(page);
  await pill.getByRole('button', { name: 'Finish' }).tap();
  const { dialog, looks, ready } = dialogOf(page, 'Actions');
  await dialog.getByRole('textbox', { name: 'Action name' }).fill('Warm');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Done' }).tap();
  await page.goBack();
  await toPhotos(page);

  await expect(
    page.locator('[data-photo]').first().getByRole('button').first(),
  ).toHaveAccessibleName(/^gray-0/);
  await hold(page, press('gray-1.png'));
  await press('gray-2.png').tap();
  await expect(page.getByText('2 selected')).toBeVisible();
  await page.getByRole('button', { name: 'More' }).tap();
  await page.getByRole('menuitem', { name: 'Play an action…' }).tap();
  await expect(looks).toHaveCount(2);
  await ready();
  const steps = dialog
    .getByRole('list', { name: 'Steps' })
    .getByRole('listitem');
  await expect(steps).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'the dialog by finger');
  // A finger's size, all that is pressed in it.
  for (const button of await dialog.locator('button:visible').all()) {
    if (
      await button.evaluate((each) =>
        each.matches('[role=checkbox],[data-slot=dialog-close]'),
      )
    )
      continue;
    const box = await button.boundingBox();
    expect(box?.height ?? 0, await button.innerText()).toBeGreaterThanOrEqual(
      43,
    );
  }
  // Its handle moves a step, and the list doesn't go along under it.
  await steps.nth(1).scrollIntoViewIfNeeded();
  const names = () => steps.allInnerTexts();
  const before = await names();
  const from = await steps.nth(1).locator('.cursor-grab').boundingBox();
  const to = await steps.nth(0).boundingBox();
  if (!from || !to) throw new Error('no steps');
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: y === undefined ? [] : [{ x: from.x + from.width / 2, y }],
    });
  await touch('touchStart', from.y + from.height / 2);
  for (let i = 1; i <= 5; i++) {
    await touch('touchMove', from.y + from.height / 2 - (from.height * i) / 5);
  }
  await touch('touchEnd');
  await expect.poll(names).not.toEqual(before);
  await expect(steps).toHaveCount(2);
  // A press right on the heels of a drag is still the drag's.
  const down = page.getByRole('menuitem', { name: 'Move down' });
  await expect(async () => {
    await steps
      .nth(0)
      .getByRole('button', { name: /^More for/ })
      .tap();
    await expect(down).toBeVisible({ timeout: 2000 });
  }).toPass();
  await down.tap();
  await expect.poll(names).toEqual(before);

  await dialog.getByRole('button', { name: 'Play on 2 photos' }).tap();
  await expect(page.getByText('Played on 2 photos')).toBeVisible();
  const [adjust] = await keptOf(page, 'gray-2.png');
  expect(adjust.values).toMatchObject({ exposure: 30, saturation: 20 });
  await clearNotices(page);
}
