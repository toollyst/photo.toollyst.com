import type { Page } from '@playwright/test';

import { openAdd, scene, steps } from './add-sheet';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from './fixtures';

/*
 * The Filters tab on a phone (360 px wide, the narrowest), every heading of
 * it, and a point held by a finger, with every bar under the photo.
 */

test.use({ viewport: { width: 360, height: 740 } });

const pointsOn = (page: Page) =>
  page.getByRole('button', {
    name: /(Arrow keys move it|방향키로 이동합니다)\.$/,
  });

for (const [path, theme, tab, kinds, name] of [
  ['/', 'light', 'Filters', 'Kinds of filters', 'Pinch'],
  ['/ko', 'dark', '필터', '필터 종류', '핀치'],
] as const) {
  test(`every heading fits a phone, for a finger: ${path}, ${theme}`, async ({
    page,
  }) => {
    const { stage } = ui(page);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(path);
    await openWithPicker(page, [scene()]);
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: tab }).click();
    await settle(page);
    const chips = sheet
      .getByRole('navigation', { name: kinds })
      .getByRole('button');
    await expect(chips).toHaveCount(10);
    for (const chip of await chips.all()) {
      await chip.click();
      await expect(chip).toHaveAttribute('aria-current', 'true');
      await expect(chip).toBeInViewport({ ratio: 1 });
      const box = await chip.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      const heading = sheet.getByRole('heading', {
        name: await chip.innerText(),
        exact: true,
      });
      await expect(heading).toBeInViewport({ ratio: 1 });
      await settle(page);
      const where = `${path} › ${await chip.innerText()} on a phone`;
      await expectNoCutText(page, where);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page), where).toEqual([]);
    }
    const tiles = await page
      .locator('[data-tiles] button')
      .evaluateAll((all) =>
        all.map((one) => one.getBoundingClientRect().height),
      );
    expect(Math.min(...tiles)).toBeGreaterThanOrEqual(44);

    await sheet.getByRole('button', { name, exact: true }).click();
    await expect(sheet).toBeHidden();
    const point = pointsOn(page);
    await expect(point).toHaveCount(1);
    const box = await point.boundingBox();
    const photo = await stage.boundingBox();
    if (!box || !photo) throw new Error('not laid out');
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    // Nothing is over it.
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    expect(
      await page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-point]'),
        [x, y],
      ),
    ).toBe(true);

    // A finger, from its edge.
    const finger = await page.context().newCDPSession(page);
    const touch = (type: string, points: { x: number; y: number }[]) =>
      finger.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: points,
      });
    const from = { x: x + 19, y };
    await touch('touchStart', [from]);
    for (let i = 1; i <= 6; i++) {
      await touch('touchMove', [
        { x: from.x - (photo.width * 0.2 * i) / 6, y: from.y },
      ]);
    }
    await touch('touchEnd', []);
    await expect
      .poll(async () => Number((await steps(page))[0].values?.centerX))
      .toBeCloseTo(30, 0);
  });
}

test('the settings stay under the lowest point, and are out of sight while one is dragged', async ({
  page,
}) => {
  const { selectionBar } = ui(page);
  await page.goto('/ko');
  await openWithPicker(page, [scene()]);
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: '필터' }).click();
  await sheet.getByRole('button', { name: '스포트라이트' }).click();
  await expect(sheet).toBeHidden();
  await settle(page);
  await expect(pointsOn(page)).toHaveCount(2);
  const lowest = async () =>
    Math.max(
      ...(await pointsOn(page).evaluateAll((all) =>
        all.map((each) => each.getBoundingClientRect().bottom),
      )),
    );
  const bar = await selectionBar.boundingBox();
  expect(await lowest()).toBeLessThanOrEqual(bar?.y ?? 0);
  // Its settings scroll in what is left; its name stays.
  await expect(selectionBar.getByRole('heading')).toBeInViewport({ ratio: 1 });
  await expect(selectionBar.getByRole('spinbutton').first()).toBeInViewport();

  const box = await pointsOn(page).last().boundingBox();
  if (!box) throw new Error('no point');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 40, { steps: 4 });
  await expect(selectionBar).toHaveCSS('opacity', '0');
  await page.mouse.up();
  await expect(selectionBar).toHaveCSS('opacity', '1');
  await expect
    .poll(async () => (await selectionBar.boundingBox())?.y ?? 0)
    .toBeGreaterThanOrEqual((await lowest()) - 1);
});
