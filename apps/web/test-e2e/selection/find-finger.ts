import { standInDownloads } from '../files/found-downloads';
import {
  expect,
  expectNoCutText,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { THINGS } from '../things';
import { hand, pick } from './area-finger';
import {
  expectTitle,
  finder,
  modelsCard,
  openOptions,
  openThings,
  paintedOn,
  paintedThere,
} from './find';
import { edgeThere, maskOf, selectedNow } from './selection';

/*
 * The tools that find under a finger, for the tablet's and the phone's
 * tests (docs/build/items/S-21.md): a tap picks, a rest and a sweep show
 * what is under it first, a drag boxes; the buttons, the options and the
 * models' card are in reach.
 */

export function findByFinger() {
  const open = async (
    page: Parameters<typeof openThings>[0],
    options?: Parameters<typeof openThings>[1],
  ) => {
    const models = await openThings(page, options);
    // Said over the foot of the page, where the tools are.
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await settle(page);
    return models;
  };

  test('a tap picks a thing, a rest and a sweep paint what is under the finger, a drag boxes it', async ({
    page,
  }) => {
    await open(page);
    const finger = await hand(page);
    const { tap, touch, spot, lift, drag } = finger;
    await pick(page, finger, 'Object');
    await tap(THINGS.ball.at);
    await expect
      .poll(async () => (await maskOf(page, [THINGS.ball.at]))?.values)
      .toEqual([255]);

    const [from, over] = [await spot(300, 40), await spot(150, 200)];
    await touch('touchStart', [from]);
    await page.waitForTimeout(350);
    for (const share of [0.4, 0.8, 1]) {
      await touch('touchMove', [
        {
          x: from.x + (over.x - from.x) * share,
          y: from.y + (over.y - from.y) * share,
        },
      ]);
    }
    await paintedThere(page);
    // What is selected is what it was until the finger is up.
    expect((await maskOf(page, [THINGS.ball.at]))?.values).toEqual([255]);
    await lift([over]);
    await expect
      .poll(
        async () =>
          (await maskOf(page, [THINGS.shirt.at, THINGS.ball.at]))?.values,
      )
      .toEqual([255, 0]);
    await expect(paintedOn(page)).toHaveAttribute('data-painted', 'none');

    await drag([
      [425, 45],
      [560, 155],
    ]);
    await expect
      .poll(
        async () =>
          (await maskOf(page, [THINGS.box.at, THINGS.shirt.at]))?.values,
      )
      .toEqual([255, 0]);
  });

  test('a press alone, people by name and a color by a tap, everything 44 px', async ({
    page,
  }) => {
    await open(page);
    const finger = await hand(page);
    const { tap, on } = finger;
    await pick(page, finger, 'People');
    await on(finder(page, 'sky').first());
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toBe('sky');
    await tap([180, 330]);
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toBe('people (person 1)');
    await openOptions(page);
    const { column } = ui(page);
    await on(column.locator('[data-person="2"]'));
    await on(column.locator('[data-part="hair"]'));
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toBe('people (person 2: hair)');
    await expectTitle(page, 'Hair');
    await edgeThere(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    await expectFingerSized({
      person: column.locator('[data-person]'),
      part: column.locator('[data-part]'),
      find: column.locator('[data-find]'),
      tool: column.locator('[data-area-tool]'),
    });
  });

  test('a missing model is asked for where the finger is, and what was pressed goes on', async ({
    page,
  }) => {
    const downloads = await standInDownloads(page);
    await open(page, { items: [] });
    const finger = await hand(page);
    await pick(page, finger, 'Rectangle');
    await finger.on(finder(page, 'sky').first());
    const card = modelsCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText('167.8 MB');
    await expectNoCutText(page);
    await finger.on(card.getByRole('button', { name: 'Download' }));
    await downloads.come(1);
    await expect
      .poll(async () => (await selectedNow(page))?.shapes)
      .toBe('sky');
    await expect(card).toHaveCount(0);
  });
}
