import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import {
  circleThere,
  kinds,
  lineThere,
  textValues,
  WORDS,
} from './text-layout';
import { drawn, textThere } from './typing';
import { canvas } from './typing-finger';

/*
 * Where a text's letters go with a finger, for the tablet's and the phone's
 * tests (docs/build/items/S-61.md).
 */

const fits = async (page: Page, what: string) => {
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, what);
  expect(await wrappedLabels(page)).toEqual([]);
};
const words = (page: Page, values: object = {}) =>
  textThere(page, {
    text: WORDS,
    fit: 'wrap',
    size: 7,
    placement: { x: 0.05, y: 0.05, width: 0.4, height: 0.3, rotation: 0 },
    ...values,
  });
/** By a chip of the values; the sheet away, the photo stands where it was. */
const by = async (page: Page, name: string, on: (at: Locator) => unknown) => {
  const column = await openValues(page);
  await on(column.getByRole('button', { name, exact: true }));
  await expect(column.getByRole('button', { name, exact: true })).toHaveCount(
    0,
  );
  await drawn(page);
};

export function layoutByFinger() {
  test('a text is put on a line, and its start dragged by a knob big enough', async ({
    page,
  }) => {
    await canvas(page);
    await lineThere(page);
    await words(page, { text: 'Along it goes' });
    const { on, tap, touch, lift } = await hand(page);
    await by(page, 'On a line', on);
    await expect(page.getByLabel('Lines the text can go on')).toBeAttached();
    await fits(page, 'the lines');
    await tap([90, 201]);
    await expect
      .poll(async () => (await textValues(page)).path)
      .toHaveLength(1);
    expect(await kinds(page)).toEqual(['path', 'text']);
    await drawn(page);
    const knob = page.locator('[data-text-start]');
    await expectFingerSized({ start: knob });
    const box = await knob.boundingBox();
    if (!box) throw new Error('no start');
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touch('touchStart', [from]);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', [{ x: from.x + 12 * i, y: from.y + 8 * i }]);
    }
    await lift([{ x: from.x + 60, y: from.y + 40 }]);
    await expect
      .poll(async () => Number((await textValues(page)).pathStart))
      .toBeGreaterThan(8);
    expect((await textValues(page)).pathFlip).toBe(false);
    await openValues(page);
    await fits(page, 'the values on a line');
  });

  test('the next box is drawn, and moved', async ({ page }) => {
    await canvas(page);
    await words(page);
    const { on, drag, tap } = await hand(page);
    await by(page, 'Next text box', on);
    await expect(page.getByLabel('Draw the next text box')).toBeAttached();
    await fits(page, 'the next box');
    await drag([
      [320, 40],
      [560, 200],
    ]);
    const frames = async () =>
      ((await textValues(page)).frames as { x: number }[] | undefined) ?? [];
    await expect.poll(frames).toHaveLength(1);
    await drawn(page);
    const { x } = (await frames())[0];
    await settle(page);
    await tap([440, 150]);
    await drag([
      [440, 150],
      [400, 250],
    ]);
    await expect
      .poll(async () => (await frames())[0].x)
      .toBeCloseTo(x - 40 / 600, 1);
    await openValues(page);
    await fits(page, 'the values of boxes');
  });

  test('in Korean, every word of it stands in one line', async ({ page }) => {
    await canvas(page, '/ko');
    await circleThere(page);
    await words(page, { areaColumns: 2, size: 14 });
    const column = await openValues(page);
    await expect(column.locator('[data-text-overset]')).toBeVisible();
    await fits(page, 'the values');
    const { on, tap } = await hand(page);
    await by(page, '선 위에 놓기', on);
    await tap([300, 81]);
    await expect
      .poll(async () => (await textValues(page)).path)
      .toHaveLength(1);
    await openValues(page);
    await fits(page, 'the values on a line');
  });

  test('a Korean text is set by chips big enough for a finger', async ({
    page,
  }) => {
    await canvas(page, '/ko');
    await words(page, { text: '「봄」의 색 10가지를 골랐습니다' });
    const column = await openValues(page);
    const letters = column.getByRole('button', { name: '글자', exact: true });
    await letters.scrollIntoViewIfNeeded();
    await expectFingerSized({ letters });
    await fits(page, 'a Korean text');
    const { on } = await hand(page);
    await on(letters);
    await expect
      .poll(async () => (await textValues(page)).breaks)
      .toBe('letters');
  });
}
