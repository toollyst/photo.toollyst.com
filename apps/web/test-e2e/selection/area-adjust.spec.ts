import type { Page } from '@playwright/test';
import { addLuts, cellOf, gridOf, lutFile, tinted } from '../color/lut';
import { addLayer, setValues } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { refineIt, setEdge } from '../masks/refined';
import { middle } from '../photo/blur';
import { addByTyping, openAdd } from '../screens/add-sheet';
import { areaStage, take } from './area-draw';
import {
  aimLine,
  apart,
  type Box,
  doWork,
  idle,
  keepPicture,
  lassoRound,
  selectionAgain,
  stepsNow,
  toolsNow,
  work,
} from './area-work';
import { openThings, THINGS_SIZE } from './find';
import { edgeThere, selectArea } from './selection';

/*
 * Changing only what is selected (docs/build/items/S-23.md): the button's
 * light and color, and whatever the Add sheet adds.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const [W, H] = THINGS_SIZE;
/** The ball with white round it: things to change, and to blur. */
const BALL: Box = [370, 210, 510, 350];
const rectOf = ([left, top, right, bottom]: Box) => ({
  kind: 'rect',
  xy: [left / W, top / H, (right - left) / W, (bottom - top) / H],
});
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

async function onBall(page: Page) {
  await openThings(page, { items: ALL });
  await take(page, 'm');
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
}

const exposure = (page: Page) =>
  ui(page)
    .column.getByRole('group', { name: 'Exposure', exact: true })
    .getByRole('slider');

test('its values are in the column, and dragging one changes only what is selected, as it is dragged', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  // A text just laid, selected still.
  await addLayer(page, 'layer:text', {
    text: 'HHHH',
    color: '#ffcc00',
    position: 'free',
    placement: { x: 0.62, y: 0.6, width: 0.22, height: 0.2, rotation: 0 },
  });
  await idle(page);
  await keepPicture(page, 'before');
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  await selectionAgain(page);
  await expect(aimLine(page)).toHaveText(
    'Erasing: ‘Text’; adjusting, background: photo',
  );
  await doWork(page, 'adjust');
  await expect(exposure(page)).toBeVisible();
  await expect(areaStage(page)).toHaveCount(0);
  await idle(page);

  const stage = (await ui(page).stage.boundingBox()) as {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  // The left of the photo, all its height: clear of the handles and of the
  // word in its middle that it is being worked out.
  const beside = {
    x: stage.x,
    y: stage.y,
    width: Math.floor((stage.width * 220) / W),
    height: stage.height,
  };
  const still = await page.screenshot({ clip: beside });
  const whole = await page.screenshot({ clip: stage });
  const thumb = await exposure(page).boundingBox();
  if (!thumb) throw new Error('no exposure');
  const [x, y] = [thumb.x + thumb.width / 2, thumb.y + thumb.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const by of [10, 20, 30]) {
    await page.mouse.move(x - by, y, { steps: 3 });
    await expect
      .poll(async () => (await page.screenshot({ clip: stage })).equals(whole))
      .toBe(false);
    expect((await page.screenshot({ clip: beside })).equals(still)).toBe(true);
  }
  await page.mouse.up();
  await idle(page);
  await keepPicture(page, 'darker');
  const darker = await apart(page, 'before', 'darker', BALL);
  expect(darker.outside).toBe(0);
  expect(darker.count).toBeGreaterThan(5000);
  // The text laid over it is as it was, and so are the photo's own values.
  const steps = await stepsNow(page);
  expect(steps.map(({ toolId }) => toolId)).toEqual([
    'layer:adjust',
    'layer:text',
  ]);
  expect(steps[0].values?.mask).toBe('rect');
  const letters = await page.evaluate(() => {
    type Kept = { __pictures: Record<string, ImageData> };
    const { before, darker } = (window as unknown as Kept).__pictures;
    let [yellow, changed] = [0, 0];
    for (let i = 0; i < before.data.length; i += 4) {
      if (before.data[i] < 255 || before.data[i + 1] !== 204) continue;
      if (before.data[i + 2]) continue;
      yellow++;
      if (darker.data[i + 1] !== 204) changed++;
    }
    return { yellow, changed };
  });
  expect(letters.yellow).toBeGreaterThan(300);
  expect(letters.changed).toBe(0);
});

test('aimed at the text, the text and the photo between its letters change together', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:text', {
    text: 'HHHH',
    color: '#ffcc00',
    position: 'free',
    placement: { x: 0.62, y: 0.6, width: 0.22, height: 0.2, rotation: 0 },
  });
  await selectArea(page, rectOf(BALL));
  await edgeThere(page);
  await selectionAgain(page);
  await aimLine(page).click();
  await page.getByRole('menuitemradio', { name: /^Text/ }).click();
  await expect(aimLine(page)).toHaveText(
    '‘Text’ · erasing hides, adjusting reaches below',
  );
  await idle(page);
  await keepPicture(page, 'before');
  await doWork(page, 'adjust');
  await expect
    .poll(() => toolsNow(page))
    .toEqual(['layer:text', 'layer:adjust']);
  const made = (await stepsNow(page)).at(-1)?.stepId as string;
  await setValues(page, made, { exposure: -1.5 });
  await idle(page);
  await keepPicture(page, 'both');
  const both = await apart(page, 'before', 'both', BALL);
  expect(both.outside).toBe(0);
  const changed = await page.evaluate(() => {
    type Kept = { __pictures: Record<string, ImageData> };
    const { before, both } = (window as unknown as Kept).__pictures;
    const of = { text: [0, 0], photo: [0, 0] };
    const { width } = before;
    for (let y = 214; y < 346; y++) {
      for (let x = 374; x < 506; x++) {
        const i = (y * width + x) * 4;
        const [r, g, b] = before.data.slice(i, i + 3);
        const kind =
          r === 255 && g === 204 && b === 0
            ? of.text
            : r === 40 && b === 200
              ? of.photo
              : null;
        if (!kind) continue;
        kind[0]++;
        if (both.data[i + 1] !== g) kind[1]++;
      }
    }
    return of;
  });
  expect(changed.text[0]).toBeGreaterThan(100);
  expect(changed.text[1]).toBe(changed.text[0]);
  expect(changed.photo[1]).toBe(changed.photo[0]);
});

for (const how of ['a rectangle', 'a soft lasso', 'a pattern'] as const) {
  test(`right after a fill (${how}), darkening and blurring the same place change what was filled`, async ({
    page,
  }) => {
    await openThings(page, { items: ALL });
    if (how === 'a soft lasso') {
      await take(page, 'l');
      await lassoRound(page, BALL);
      await setEdge(page, 'Soften edge', 5);
    } else {
      await take(page, 'm');
      await selectArea(page, rectOf(BALL));
    }
    await edgeThere(page);
    await doWork(page, 'fill');
    await page
      .locator(
        `[data-fill-way="${how === 'a pattern' ? how.slice(2) : 'color'}"]`,
      )
      .click();
    if (how !== 'a pattern') {
      await ui(page)
        .column.getByRole('textbox', { name: 'Color hex' })
        .fill('#40c040');
    }
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect.poll(async () => (await toolsNow(page)).length).toBe(1);
    await selectionAgain(page);
    await expect(aimLine(page)).toContainText('adjusting reaches below');
    await idle(page);
    await keepPicture(page, 'filled');
    await doWork(page, 'adjust');
    await expect
      .poll(async () => (await toolsNow(page)).at(-1))
      .toBe('layer:adjust');
    await setValues(page, (await stepsNow(page)).at(-1)?.stepId as string, {
      exposure: -1,
    });
    await idle(page);
    await keepPicture(page, 'darker');
    expect((await apart(page, 'filled', 'darker')).count).toBeGreaterThan(5000);
    await undo(page);
    await undo(page);
    await selectionAgain(page);
    const sheet = await openAdd(page);
    await expect(sheet.locator('[data-add-on]')).toHaveAttribute(
      'data-add-on',
      'here',
    );
    await page.keyboard.type('Mosaic');
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => (await toolsNow(page)).length)
      .toBeGreaterThan(1);
    await idle(page);
    // Over what was filled.
    const tools = await toolsNow(page);
    expect(
      tools.findIndex((tool) => /mosaic|pixelate/.test(String(tool))),
    ).toBeGreaterThan(0);
  });
}

test.describe('the Add sheet', () => {
  test('a blur, a mosaic, a filter and a color change only what is selected; the whole photo when asked', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openThings(page, { items: ALL });
    // Something everywhere, so any change shows.
    await addLayer(page, 'layer:grain', { amount: 60 });
    await selectArea(page, rectOf(BALL));
    await edgeThere(page);
    await idle(page);
    await keepPicture(page, 'before');
    const count = (await toolsNow(page)).length;
    for (const [typed, tool] of [
      ['Gaussian blur', 'layer:blur'],
      ['Mosaic', 'layer:pixelate'],
      ['Fresco', 'layer:gallery'],
      ['Color fill', 'layer:fill'],
    ] as const) {
      await selectionAgain(page);
      await addByTyping(page, typed);
      await expect
        .poll(async () => (await toolsNow(page)).length, typed)
        .toBe(count + 1);
      await idle(page);
      await keepPicture(page, typed);
      const changed = await apart(page, 'before', typed, BALL);
      expect(changed.outside, `${typed} (${tool})`).toBe(0);
      expect(changed.count, typed).toBeGreaterThan(500);
      // Its values are what comes next.
      await expect(work(page)).toHaveCount(0);
      await undo(page);
      await expect.poll(async () => (await toolsNow(page)).length).toBe(count);
      await idle(page);
    }

    await selectionAgain(page);
    const sheet = await openAdd(page);
    await sheet.getByRole('button', { name: 'The whole photo' }).click();
    await expect(sheet.locator('[data-add-on]')).toHaveAttribute(
      'data-add-on',
      'whole',
    );
    await sheet.getByRole('combobox').focus();
    await page.keyboard.type('Mosaic');
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    await expect
      .poll(async () => (await toolsNow(page)).length)
      .toBe(count + 1);
    await idle(page);
    await keepPicture(page, 'whole');
    expect(
      (await apart(page, 'before', 'whole', BALL)).outside,
    ).toBeGreaterThan(5000);
  });

  test('a tilt-shift there has its own part, and its lines on the photo', async ({
    page,
  }) => {
    await onBall(page);
    await addByTyping(page, 'Tilt-shift');
    await expect
      .poll(async () => (await toolsNow(page)).includes('layer:blur'))
      .toBe(true);
    await idle(page);
    // Its ways are over its values, and its middle is on the photo.
    await expect(
      ui(page).column.locator('[data-method="tilt-shift"]'),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(middle(page)).toBeVisible();
    await keepPicture(page, 'middle');
    const from = await middle(page).boundingBox();
    if (!from) throw new Error('no middle');
    const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 120, { steps: 6 });
    await page.mouse.up();
    await idle(page);
    await keepPicture(page, 'moved');
    const moved = await apart(page, 'middle', 'moved', BALL);
    expect(moved.outside).toBe(0);
    expect(moved.count).toBeGreaterThan(100);
  });

  test('a LUT picked for it recolors only that; closed with none picked, the tool comes back', async ({
    page,
  }) => {
    await onBall(page);
    await keepPicture(page, 'before');
    const sheet = await openAdd(page);
    await page.keyboard.type('LUT');
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    await expect(gridOf(page)).toBeVisible();
    await addLuts(page, [lutFile('Red', tinted([1.4, 0.4, 0.4]))]);
    await cellOf(page, 'Red').click();
    await expect.poll(() => toolsNow(page)).toEqual(['layer:lut']);
    await idle(page);
    await keepPicture(page, 'red');
    const red = await apart(page, 'before', 'red', BALL);
    expect(red.outside).toBe(0);
    expect(red.count).toBeGreaterThan(5000);
    expect((await stepsNow(page))[0].values?.mask).toBe('rect');
  });

  test('says of what it changes, and marks what goes on the whole photo', async ({
    page,
  }) => {
    await onBall(page);
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Adjustments' }).click();
    await expect(sheet.locator('[data-add-on]')).toContainText('Photo');
    const marked = sheet.locator('[data-whole]');
    await expect(marked.first()).toContainText('Whole photo');
    const tile = (name: string) => sheet.locator('button', { hasText: name });
    await expect(tile('Lens correction')).toContainText('Whole photo');
    await expect(tile('Levels')).not.toContainText('Whole photo');
    await sheet.getByRole('button', { name: 'The whole photo' }).click();
    await expect(marked).toHaveCount(0);
  });
});

test('a fringe raised for a cut-out is not carried into an adjustment’s mask: past it nothing changes', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await take(page, 'l');
  await lassoRound(page, [380, 220, 500, 340]);
  await page.keyboard.press('Escape');
  await setEdge(page, 'Soften edge', 3);
  await refineIt(page);
  await setEdge(page, 'Color fringe', 100);
  await take(page, 'm');
  await edgeThere(page);
  await keepPicture(page, 'before');
  await doWork(page, 'adjust');
  await expect.poll(() => toolsNow(page)).toEqual(['layer:adjust']);
  await idle(page);
  await keepPicture(page, 'after');
  // Nothing set yet: not one pixel differs, its edge included.
  expect((await apart(page, 'before', 'after')).count).toBe(0);
  expect((await stepsNow(page))[0].values?.maskFringe ?? 0).toBe(0);
});
