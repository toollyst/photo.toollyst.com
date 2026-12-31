import type { Page } from '@playwright/test';
import { start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubPaper,
  test,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import { penOn } from './pen';
import {
  drawnNow,
  kindTile,
  ring,
  solidButton,
  turnOf,
  withRect,
} from './three-d';

/*
 * A 3D object made and turned by a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-58.md).
 */

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

async function openSolid(page: Page, path = '/') {
  await stubPaper(page);
  await start(page, path);
  await penOn(page, null);
  const id = await withRect(page);
  const { on, drag } = await hand(page);
  await openValues(page);
  await solidButton(page).scrollIntoViewIfNeeded();
  await on(solidButton(page));
  await expect(kindTile(page, 'extrude')).toBeVisible();
  return { id, on, drag };
}

/** On a phone the rest of its options is in a sheet. */
async function openOptions(
  page: Page,
  on: (what: ReturnType<typeof kindTile>) => Promise<void>,
  name: string,
) {
  if (!isPhone(page)) return;
  await on(page.getByRole('button', { name, exact: true }));
  await settle(page);
}

export function solidByFinger() {
  test('a finger makes a box, turns it and puts its light', async ({
    page,
  }) => {
    const { id, on, drag } = await openSolid(page);
    await expectFingerSized({
      kinds: page.locator('[data-solid-kind]:visible'),
    });
    await on(kindTile(page, 'extrude'));
    await expect(ring(page)).toBeVisible();
    await drawnNow(page);
    const before = await turnOf(page, id);
    await drag([
      [300, 200],
      [340, 200],
    ]);
    const after = await turnOf(page, id);
    expect(after).not.toEqual(before);
    await openOptions(page, on, 'Options');
    const ball = page.locator('[data-light-ball]:visible');
    await ball.scrollIntoViewIfNeeded();
    await expectFingerSized({
      ball,
      directions: page.locator('[data-direction]:visible'),
    });
  });

  test('in Korean every word of it stands in one line', async ({ page }) => {
    const { on } = await openSolid(page, '/ko');
    for (const kind of ['plane', 'extrude', 'revolve', 'inflate']) {
      await on(kindTile(page, kind).first());
      await openOptions(page, on, '옵션');
      await drawnNow(page);
      await expectNoHorizontalOverflow(page);
      await expectNoCutText(page, kind);
      expect(await wrappedLabels(page), kind).toEqual([]);
      if (isPhone(page)) {
        await page.keyboard.press('Escape');
        await settle(page);
      }
    }
  });
}
