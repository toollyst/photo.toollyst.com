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
  drawnNow,
  laidOn,
  mockupButton,
  net,
  ON,
  openToLay,
  option,
  stageOf,
} from './mockup';

/*
 * Art laid on something in the photo by a finger, for the tablet's and the
 * phone's tests (docs/build/items/N-05.md).
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

async function openLay(page: Page, path?: string) {
  const { art } = await openToLay(page, { path });
  // Said over the foot of the page, where the tools are.
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  const finger = await hand(page);
  await openValues(page);
  await finger.on(mockupButton(page));
  await expect(stageOf(page)).toHaveAttribute('data-mockup-stage', 'lay');
  await settle(page);
  return { art, ...finger };
}

/** On a phone the rest of its options is in a sheet. */
async function openOptions(
  page: Page,
  on: (what: Locator) => Promise<void>,
  name: string,
) {
  if (!isPhone(page)) return;
  await on(page.getByRole('button', { name, exact: true }));
  await settle(page);
}

export function mockupByFinger() {
  test('a tap on the thing lays it, a drag slides it, its handles and options are in reach', async ({
    page,
  }) => {
    const { art, tap, drag, on } = await openLay(page);
    await tap(ON.box);
    await drawnNow(page);
    const before = await laidOn(page, art);
    expect(before?.face).toHaveLength(8);
    await expectFingerSized({
      kinds: page.locator('[data-mockup-kind]:visible'),
      corners: page.locator('[data-mockup-corner]'),
      turn: page.locator('[data-mockup-turn]'),
    });
    await drag([ON.box, [ON.box[0] + 40, ON.box[1] + 10]]);
    await expect
      .poll(async () => (await laidOn(page, art))?.u)
      .toBeGreaterThan((before?.u ?? 1) + 0.1);
    await openOptions(page, on, 'Options');
    await on(option(page, 'hand="face"'));
    await expect(stageOf(page)).toHaveAttribute('data-mockup-stage', 'face');
    await expectFingerSized({
      hands: page.locator('[data-mockup-hand]:visible'),
      blends: page.locator('[data-mockup-blend]:visible'),
    });
    await expectNoHorizontalOverflow(page);
  });

  test('in Korean every word of it stands in one line', async ({ page }) => {
    const { tap, on } = await openLay(page, '/ko');
    await expectNoCutText(page, 'before');
    expect(await wrappedLabels(page), 'before').toEqual([]);
    await tap(ON.can);
    await expect(net(page)).toBeVisible();
    await drawnNow(page);
    await openOptions(page, on, '옵션');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'laid');
    expect(await wrappedLabels(page), 'laid').toEqual([]);
  });
}
