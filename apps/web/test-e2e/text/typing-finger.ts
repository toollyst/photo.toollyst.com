import type { Page } from '@playwright/test';
import { start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { valuesButton } from '../screens/column';
import { blank, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { caretAt, field, picked, said, texts } from './typing';

/*
 * Typing on the photo with a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-60.md).
 */

const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

export async function canvas(page: Page, path = '/') {
  await start(page, path);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  await settle(page);
}

export function typingByFinger() {
  test('one press types: the words show, are picked by their knobs, and set', async ({
    page,
  }) => {
    await canvas(page);
    const { tap, on, touch, lift } = await hand(page);
    await on(ui(page).dock.getByRole('button', { name: 'Text', exact: true }));
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('Hello there');
    await expect.poll(() => said(page)).toEqual(['Hello there']);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'typing');
    expect(await wrappedLabels(page)).toEqual([]);
    // The middle of the photo is the middle of the words.
    await tap([300, 200]);
    await expect.poll(() => caretAt(page)).toBeGreaterThan(2);
    await expect.poll(() => caretAt(page)).toBeLessThan(9);
    await page.waitForTimeout(600);
    await tap([300, 200], [300, 200]);
    await expect.poll(() => picked(page)).toMatch(/^(0-5|6-11|5-6)$/);
    const end = page.locator('[data-picked-end="end"]');
    await expectFingerSized({ ends: page.locator('[data-picked-end]') });
    const box = await end.boundingBox();
    if (!box) throw new Error('no knob');
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const was = await picked(page);
    await touch('touchStart', [from]);
    const by = was === '6-11' ? -60 : 60;
    for (let i = 1; i <= 6; i++) {
      await touch('touchMove', [{ x: from.x + (by * i) / 6, y: from.y - 12 }]);
    }
    await lift([{ x: from.x + by, y: from.y - 12 }]);
    await expect.poll(() => picked(page)).not.toBe(was);
    // Beside it, typing is over.
    await tap([300, 385]);
    await expect(field(page)).toHaveCount(0);
    expect(await said(page)).toEqual(['Hello there']);
  });

  test('how the letters look is set by a finger', async ({ page }) => {
    await canvas(page);
    const { on } = await hand(page);
    await on(ui(page).dock.getByRole('button', { name: 'Text', exact: true }));
    await page.keyboard.type('Hello');
    await expect.poll(() => said(page)).toEqual(['Hello']);
    if (isPhone(page)) {
      await on(valuesButton(page));
      await settle(page);
    }
    const part = page.locator('[data-text-part]').last();
    await expect(part).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the values');
    expect(await wrappedLabels(page)).toEqual([]);
    await expectFingerSized({
      font: part.locator('[data-font-button]'),
      letters: part.getByRole('toolbar').getByRole('button'),
    });
    await on(part.locator('[data-font-button]'));
    await expect(
      page.getByRole('combobox', { name: 'Search fonts' }),
    ).toBeVisible();
    await settle(page);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the fonts');
    await page.getByRole('combobox', { name: 'Search fonts' }).fill('jua');
    await expect(page.getByRole('option').first()).toContainText('Jua');
    await on(page.getByRole('option').first());
    await expect
      .poll(async () => (await texts(page))[0].values.font)
      .toBe('g:Jua');
  });

  test('in Korean, every word stands in one line', async ({ page }) => {
    await canvas(page, '/ko');
    const { on } = await hand(page);
    await on(
      ui(page).dock.getByRole('button', { name: '텍스트', exact: true }),
    );
    await expect(field(page)).toBeFocused();
    await page.keyboard.type('가을');
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-tab-ruler]')).toBeVisible();
    if (isPhone(page)) {
      await on(valuesButton(page));
      await settle(page);
    }
    await expect(page.locator('[data-text-part]').last()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the values');
    expect(await wrappedLabels(page)).toEqual([]);
  });
}
