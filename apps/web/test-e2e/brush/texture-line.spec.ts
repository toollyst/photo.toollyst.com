import type { Page } from '@playwright/test';
import { expect, pixelPng, test, ui } from '../fixtures';
import { drawn, type Rgb, retouched } from '../retouch/retouch';
import { pickStep } from '../screens/column';
import { onScreen, type XY } from '../selection/area-draw';
import { apart, doWork, keepPicture } from '../selection/area-work';
import { openThings } from '../selection/find';
import { edgeThere, selectArea } from '../selection/selection';

/*
 * How much of the photo's own texture goes over what the model draws, by
 * hand (docs/build/items/S-47.md): all of it at first, and a line where the
 * rest of a move's and a fill's values are.
 */

const SIZE: XY = [600, 400];
const SCALE = 4;
/** A dark thing on a wall with grain, large enough that what is drawn there is made larger. */
const THING = { x: 0.6, y: 0.4, width: 0.2, height: 0.4 };

let seed = 7;
const file = {
  name: 'wall.png',
  mimeType: 'image/png',
  buffer: pixelPng(SIZE[0] * SCALE, SIZE[1] * SCALE, (x, y): Rgb => {
    const [u, v] = [x / SIZE[0] / SCALE, y / SIZE[1] / SCALE];
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const grain = (seed >> 16) % 50;
    const inside =
      u > THING.x &&
      u < THING.x + THING.width &&
      v > THING.y &&
      v < THING.y + THING.height;
    return inside ? [40, 30, 60] : [120 + grain, 125 + grain, 130 + grain];
  }),
};

const NAME = 'Texture from around';
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const detail = async (page: Page, kind: string) =>
  (await retouched(page)).find((layer) => layer.kind === kind)?.values.detail;
const line = (page: Page) =>
  ui(page).column.getByRole('spinbutton', { name: NAME });
async function setTo(page: Page, value: number) {
  await line(page).fill(String(value));
  await line(page).press('Enter');
  await line(page).blur();
}

async function selected(page: Page) {
  const { runs } = await openThings(page, { items: ['erase'], file });
  const { x, y, width, height } = THING;
  await selectArea(page, {
    kind: 'rect',
    xy: [x - 0.01, y - 0.01, width + 0.02, height + 0.02],
  });
  await edgeThere(page);
  return runs;
}

/** From all of it to none and back: another picture, the same as before, and the model asked once. */
async function changes(
  page: Page,
  kind: string,
  runs: Awaited<ReturnType<typeof selected>>,
) {
  await drawn(page);
  expect(await detail(page, kind)).toBe(100);
  expect(runs.erase).toBe(1);
  await keepPicture(page, 'all');
  await setTo(page, 0);
  await expect.poll(() => detail(page, kind)).toBe(0);
  await drawn(page);
  await keepPicture(page, 'none');
  expect((await apart(page, 'all', 'none')).count).toBeGreaterThan(10_000);
  await undo(page);
  await expect.poll(() => detail(page, kind)).toBe(100);
  await drawn(page);
  await keepPicture(page, 'again');
  expect(await apart(page, 'all', 'again')).toMatchObject({ count: 0 });
  expect(runs.erase).toBe(1);
}

test('where a thing was moved from: a line of what the model fills, not of what is filled from around', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const runs = await selected(page);
  await doWork(page, 'move');
  await expect(line(page)).toBeVisible();
  await expect(page.locator('[data-lift]').getByRole('button')).toBeVisible();
  await page.mouse.move(...(await onScreen(page, SIZE, [420, 240])));
  await page.mouse.down();
  await page.mouse.move(...(await onScreen(page, SIZE, [180, 200])), {
    steps: 6,
  });
  await page.mouse.up();
  await expect.poll(() => detail(page, 'patch'), { timeout: 20_000 }).toBe(100);
  await changes(page, 'patch', runs);

  await ui(page).column.locator('[data-lift-fill="texture"]').click();
  await expect(line(page)).toHaveCount(0);
  await ui(page).column.locator('[data-lift-fill="model"]').click();
  await expect(line(page)).toBeVisible();
  await expect.poll(() => detail(page, 'patch')).toBe(100);
  await drawn(page);
  expect(runs.erase).toBe(1);
});

test('what is erased: a value of its layer', async ({ page }) => {
  test.setTimeout(60_000);
  const runs = await selected(page);
  await doWork(page, 'erase');
  await expect.poll(() => detail(page, 'inpaint')).toBe(100);
  await drawn(page);
  await pickStep(page, (await retouched(page))[0].id);
  await changes(page, 'inpaint', runs);
});
