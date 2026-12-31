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
import { areaStage } from './area-draw';
import { hand, pick } from './area-finger';
import { openOptions } from './find';
import {
  ask,
  badge,
  chip,
  openNamed,
  thingChips,
  wordsField,
} from './find-named';
import { edgeThere, maskOf } from './selection';

/*
 * Finding things by their name under a finger, for the tablet's and the
 * phone's tests: words typed in the options, numbers on the photo to tap.
 */

export function findNamedByFinger() {
  test('words find things, and a tap on a number leaves one out or puts it back', async ({
    page,
  }) => {
    await openNamed(page);
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    const finger = await hand(page);
    await pick(page, finger, 'Object');
    await openOptions(page);
    await ask(page, 'red');
    // The keyboard goes down once they are asked for.
    await expect(wordsField(page)).not.toBeFocused();
    await expect(chip(page, 2)).toBeVisible();
    await edgeThere(page);
    const { column } = ui(page);
    await expectFingerSized({
      chips: thingChips(page).getByRole('button'),
      badges: page.locator('[data-named-over]').getByRole('button'),
      words: column.locator('[data-named] input'),
      find: column.getByRole('button', { name: 'Find it', exact: true }),
    });
    expect(await wrappedLabels(page)).toEqual([]);
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);

    const width = async () => (await maskOf(page))?.box?.[2];
    expect(await width()).toBeGreaterThan(460);
    await badge(page, 1).tap();
    await expect.poll(width).toBeLessThan(120);
    await chip(page, 1).tap();
    await expect.poll(width).toBeGreaterThan(460);
    await settle(page);
  });

  test('says it all in Korean, asked in Korean', async ({ page }) => {
    await openNamed(page, { path: '/ko' });
    const { column, editor } = ui(page);
    await editor
      .getByRole('toolbar', { name: '사진 도구' })
      .getByRole('button')
      .first()
      .tap();
    await expect(areaStage(page)).toBeVisible();
    if (!(await column.isVisible())) {
      await editor.getByRole('button', { name: '옵션', exact: true }).tap();
    }
    await column.getByRole('button', { name: '이름으로 찾기' }).tap();
    const field = column.getByRole('textbox', { name: '고를 것을 말로' });
    await field.fill('빨간 우산');
    await field.press('Enter');
    await expect(
      column.getByRole('group', { name: '찾은 것: 빨간 우산' }),
    ).toBeVisible();
    await edgeThere(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await expectNoCutText(page);
  });
}
