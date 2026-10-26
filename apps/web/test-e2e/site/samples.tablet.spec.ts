import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  layoutChanges,
  measureLayout,
  test,
} from '../fixtures';
import { bandOf, focusBackUnder, stepsOf, tagOf } from './sample-page';

test('on a tablet, the finished picture is beside what was asked, and the steps’ band names the step', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  const top = page.getByRole('region', {
    name: 'A serum launch ad, made by AI.',
  });
  const finished = await top
    .getByRole('img', { name: 'A serum launch ad, finished' })
    .boundingBox();
  const asked = await top.getByText('They asked').boundingBox();
  if (!finished || !asked) throw new Error('no top');
  expect(asked.x).toBeGreaterThan(finished.x + finished.width / 2);

  await stepsOf(page).getByRole('button', { name: /^09/ }).click();
  // Beside the picture, the step by name; it stays at the top.
  await expect(
    bandOf(page)
      .getByText('The product line', { exact: true })
      .filter({ visible: true }),
  ).toHaveCount(1);
  await stepsOf(page).getByRole('listitem').nth(11).scrollIntoViewIfNeeded();
  await expect(bandOf(page)).toBeInViewport();
  const band = await bandOf(page).boundingBox();
  expect(band?.y).toBeCloseTo(0, 0);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page);
});

test('on a tablet, the band keeps its height whichever step it names', async ({
  page,
}) => {
  const places = '#steps ol > li, #steps div.sticky';
  for (const width of [640, 820])
    for (const path of [
      '/samples/noodle-pattern',
      '/ko/samples/noodle-pattern',
    ]) {
      await page.setViewportSize({ width, height: 1180 });
      await page.goto(path);
      const cards = stepsOf(page).getByRole('listitem');
      const before = await measureLayout(page, places);
      for (let at = 0; at < (await cards.count()); at++) {
        // The card is scrolled to the line: the band and the cards keep their sizes.
        await cards.nth(at).getByRole('button').dispatchEvent('click');
        await expect(tagOf(page)).toHaveText(
          new RegExp(` ${String(at + 1).padStart(2, '0')} /`),
        );
        expect(
          layoutChanges(before, await measureLayout(page, places), true),
          `${path} at ${width}, step ${at + 1}`,
        ).toEqual([]);
      }
    }
});

test('on a tablet, a card reached by the keys is not under the band', async ({
  page,
}) => {
  await page.goto('/samples/product-ad');
  expect(await focusBackUnder(page, 4)).toBeGreaterThanOrEqual(0);
});

test('on a tablet, the Korean page fits', async ({ page }) => {
  for (const id of ['product-ad', 'noodle-pattern']) {
    await page.goto(`/ko/samples/${id}`);
    await expect(tagOf(page)).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, id);
  }
});
