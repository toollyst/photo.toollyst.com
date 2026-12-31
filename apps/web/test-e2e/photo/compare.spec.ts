import type { Page } from '@playwright/test';
import { dragSlider, fill, numberOf } from '../color/develop';
import { call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
} from '../fixtures';
import { historyOf, openHistory, stepsOf } from '../layers/history';
import { openGroup, pickStep, put, takePhotoTool } from '../screens/column';
import {
  beforeOn,
  bytesOf,
  colorsIn,
  compareBar,
  compareButton,
  drawnNow,
  fields,
  framesSeen,
  lineOf,
  lookOn,
  nameIn,
  nowOn,
  saidOf,
  stageOf,
  watchFrames,
  whileHeld,
} from './compare';

/*
 * The photo compared with how it was (docs/build/items/S-18.md): a value,
 * a group or a color left out while its name is held, the photo as it was
 * while the button or its key is, and the two together.
 */

test.describe.configure({ timeout: 60_000 });

const open = async (
  page: Page,
  path = '/',
  size?: Parameters<typeof fields>[1],
) => {
  await page.goto(path);
  await openWithPicker(page, [await fields(page, size)]);
  await settle(page);
};

/** The photo itself selected. */
const selectPhoto = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

const undos = (page: Page) =>
  ui(page).dock.getByRole('button', { name: 'Undo' });

test('the photo as it was opened is there while its key is down, and is no press however short', async ({
  page,
}) => {
  await open(page);
  // As the stage draws it with nothing done to it but what moves it.
  await put(page, 'layer:crop', {
    area: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
  });
  await selectPhoto(page);
  await drawnNow(page);
  const bare = await bytesOf(nowOn(page));
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 40);
  await put(page, 'layer:shape', { fill: '#ff0000', strokeWidth: 0 });
  await put(page, 'layer:vignette', { amount: 80 });
  await selectPhoto(page);
  await drawnNow(page);
  const now = await bytesOf(nowOn(page));
  expect(now).not.toBe(bare);
  const steps = await stepsOf(page);

  await stageOf(page).hover();
  await watchFrames(page);
  await page.keyboard.down('Backslash');
  await expect(lookOn(page)).toHaveAttribute('data-look', 'before');
  await expect(saidOf(page)).toHaveText('Before: As opened');
  // Cropped as it is now, and nothing else: each pixel where it is.
  expect(await bytesOf(lookOn(page).locator('canvas').last())).toBe(bare);
  await page.keyboard.up('Backslash');
  await expect(lookOn(page)).toHaveCount(0);
  await expect(saidOf(page)).toHaveCount(0);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Backslash', { delay: 80 });
  }
  const seen = await framesSeen(page);
  expect(seen.blank).toBe(0);
  expect(seen.boxes).toHaveLength(1);
  expect(seen.columns).toHaveLength(1);
  expect(seen.looks).toBeGreaterThan(6);
  await expect(compareButton(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await bytesOf(nowOn(page))).toBe(now);
  expect(await stepsOf(page)).toBe(steps);
});

test('a value, a group and a color are left out while their names are held, as their resets leave them', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 35);
  await fill(page, 'Highlights', -40);
  await openGroup(page, 'Color');
  await fill(page, 'Temperature', 30);
  await openGroup(page, 'Color mixer');
  await fill(page, 'Red saturation', -80);
  await openGroup(page, 'Color grading');
  await fill(page, 'Shadows hue', 220);
  await fill(page, 'Shadows saturation', 60);
  await fill(page, 'Shadows luminance', 20);
  await drawnNow(page);
  const column = ui(page).column;
  const light = column.getByRole('region', { name: 'Light', exact: true });
  const mixer = column.locator('[data-mixer]');
  const grading = column.locator('[data-grading]');
  const reset = (name: string) => column.getByRole('button', { name });
  const all = [
    {
      what: 'Exposure',
      name: await nameIn(page, 'Light', 'Exposure'),
      back: ['Reset exposure'],
    },
    {
      what: 'Light',
      name: light.locator('h3 button'),
      back: ['Reset light settings'],
    },
    {
      what: 'Red',
      name: mixer.getByRole('button', { name: 'Red, changed' }),
      back: ['Reset red saturation'],
    },
    {
      what: 'Shadows',
      name: grading.getByRole('button', { name: 'Shadows', exact: true }),
      back: ['Reset shadows color', 'Reset shadows luminance'],
    },
  ];
  const steps = await stepsOf(page);
  const now = await bytesOf(nowOn(page));
  for (const { what, name, back } of all) {
    const held = await whileHeld(page, name, async () => {
      await expect(lookOn(page)).toHaveCount(1);
      await expect(saidOf(page)).toHaveText(`Without ${what}`);
      // The photo is as it was, for the person's undo and for an agent.
      expect(await stepsOf(page)).toBe(steps);
      return bytesOf(lookOn(page).locator('canvas').last());
    });
    await expect(lookOn(page)).toHaveCount(0);
    expect(held, what).not.toBe(now);
    for (const each of back) await reset(each).click();
    await drawnNow(page);
    expect(await bytesOf(nowOn(page)), what).toBe(held);
    for (const _ of back) await undos(page).click();
    await drawnNow(page);
    expect(await bytesOf(nowOn(page)), what).toBe(now);
    expect(await stepsOf(page)).toBe(steps);
  }
  // Held to look, the group didn't fold; pressed, it does.
  const heading = light.locator('h3 button');
  await expect(heading).toHaveAttribute('aria-expanded', 'true');
  await heading.click({ position: { x: 8, y: 12 } });
  await expect(heading).toHaveAttribute('aria-expanded', 'false');
  // By the keys: the value the focus is on, its number not typed in.
  const number = numberOf(page, 'Shadows luminance');
  await number.focus();
  const typed = await number.inputValue();
  await page.keyboard.down('Alt');
  await page.keyboard.down('Backslash');
  await expect(saidOf(page)).toHaveText('Without Shadows luminance');
  await page.keyboard.up('Backslash');
  await page.keyboard.up('Alt');
  await expect(saidOf(page)).toHaveCount(0);
  await expect(number).toHaveValue(typed);
  // One that is where it starts has nothing to be left out.
  await whileHeld(page, await nameIn(page, 'Color', 'Tint'), async () => {
    await page.waitForTimeout(400);
    await expect(saidOf(page)).toHaveCount(0);
  });
});

test('a layer’s setting and a picked color are left out the same way', async ({
  page,
}) => {
  await open(page);
  const { stepId } = await put(page, 'layer:shape', {
    fill: '#ff0000',
    strokeWidth: 0,
  });
  await put(page, 'layer:point-color', {
    color: '#806040',
    hue: 60,
    saturation: 50,
    range: 100,
  });
  await pickStep(page, stepId);
  await drawnNow(page);
  const column = ui(page).column;
  const outline = column.locator('label', { hasText: /^Outline width$/ });
  const number = column.getByRole('spinbutton', { name: 'Outline width' });
  await column.getByRole('button', { name: 'Outline', exact: true }).click();
  await number.fill('40');
  await number.press('Enter');
  await drawnNow(page);
  const held = await whileHeld(page, outline, async () => {
    await expect(saidOf(page)).toHaveText('Without Outline width');
    await expect(lookOn(page)).toHaveCount(1);
    return bytesOf(lookOn(page).locator('canvas').last());
  });
  await column.getByRole('button', { name: 'Reset outline width' }).click();
  await drawnNow(page);
  expect(await bytesOf(nowOn(page))).toBe(held);
});

test('the button held shows the photo as it was; pressed, the two are one by a line at once', async ({
  page,
}) => {
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 60);
  // Another value between: the drag of this one below is an undo of its own however soon it is.
  await fill(page, 'Contrast', 5);
  await drawnNow(page);
  const button = compareButton(page);
  const stage = ui(page).stage;
  const box = await stage.boundingBox();
  await whileHeld(page, button, async () => {
    await expect(lookOn(page)).toHaveAttribute('data-look', 'before');
  });
  await expect(button).toHaveAttribute('aria-pressed', 'false');

  await watchFrames(page);
  await button.click({ delay: 60 });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(beforeOn(page)).toBeVisible();
  const line = lineOf(page);
  await expect(line).toHaveAttribute('aria-valuenow', '50');
  const seen = await framesSeen(page);
  // Never the whole photo as it was, nor nothing.
  expect(seen.states).toEqual(['photo', 'two']);
  expect(seen.blank).toBe(0);
  expect(seen.boxes).toHaveLength(1);
  expect(await stage.boundingBox()).toEqual(box);

  // Left of the line as opened, right of it as it is.
  const at = (x: number) => [x, 0.5] as const;
  const [before] = await colorsIn(beforeOn(page), [at(0.25)]);
  const [now] = await colorsIn(nowOn(page), [at(0.25)]);
  expect(now[1]).toBeGreaterThan(before[1] + 20);

  // By the mouse, held where it is taken, and by the keys.
  const handle = await line.boundingBox();
  if (!handle || !box) throw new Error('no line');
  await page.mouse.move(handle.x + 6, handle.y + 6);
  await page.mouse.down();
  await page.mouse.move(handle.x + 6 + box.width / 4, handle.y + 40, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(line).toHaveAttribute('aria-valuenow', '75');
  await expect(line).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(line).toHaveAttribute('aria-valuenow', '63');

  // Set while the two are there: only the photo as it is follows.
  const was = await bytesOf(beforeOn(page));
  await dragSlider(page, 'Exposure', 0.3);
  await drawnNow(page);
  expect(await bytesOf(beforeOn(page))).toBe(was);
  expect((await colorsIn(nowOn(page), [at(0.25)]))[0][1]).toBeLessThan(now[1]);
  await undos(page).click();
  await drawnNow(page);
  expect(await colorsIn(nowOn(page), [at(0.25)])).toEqual([now]);

  // Zoomed in, a drag anywhere moves the view under the line; off, it is as it was.
  await page.keyboard.press('ControlOrMeta+Equal');
  await page.keyboard.press('ControlOrMeta+Equal');
  await page.keyboard.press('ControlOrMeta+Equal');
  await settle(page);
  const zoomed = await stage.boundingBox();
  const middle = await stageOf(page).boundingBox();
  if (!zoomed || !middle) throw new Error('no stage');
  const [x, y] = [middle.x + 200, middle.y + 300];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 30, { steps: 4 });
  await page.mouse.up();
  const moved = await stage.boundingBox();
  expect(Math.round((moved?.x ?? 0) - zoomed.x)).toBe(60);
  await expect(line).toHaveAttribute('aria-valuenow', '63');
  await button.click();
  await expect(line).toHaveCount(0);
  expect(await stage.boundingBox()).toEqual(box);
});

test('side by side the two are the same place of the photo, as large as they fit', async ({
  page,
}) => {
  await open(page, '/', { width: 1800, height: 1200 });
  const { stepId } = await put(page, 'layer:shape', {
    fill: '#ff0000',
    strokeWidth: 0,
  });
  await put(page, 'layer:vignette', { amount: 90 });
  await drawnNow(page);
  const whole = await bytesOf(nowOn(page));
  await pickStep(page, stepId);
  const stage = ui(page).stage;
  const box = await stage.boundingBox();
  await watchFrames(page);
  await stageOf(page).hover();
  await page.keyboard.press('y');
  await expect(beforeOn(page)).toBeVisible();
  await settle(page);
  const seen = await framesSeen(page);
  expect(seen.blank).toBe(0);
  // It moves once, there.
  expect(seen.boxes).toHaveLength(2);
  const boxes = async () => {
    const [before, now] = await Promise.all([
      stageOf(page).locator('[data-before]').boundingBox(),
      stage.boundingBox(),
    ]);
    if (!before || !now) throw new Error('not two');
    return { before, now };
  };
  const { before, now } = await boxes();
  expect(Math.round(now.width)).toBeGreaterThanOrEqual(448);
  expect(Math.round(before.width)).toBe(Math.round(now.width));
  expect(before.x + before.width).toBeLessThan(now.x);
  await expect(stageOf(page).locator('[data-compared="before"]')).toHaveText(
    'Before: As opened',
  );
  await expect(stageOf(page).locator('[data-compared="now"]')).toHaveText(
    'Now',
  );
  // No handles of the layer selected, and all of the photo, not up to it.
  await expect(stage.locator('[data-canvas-picker]')).toBeHidden();

  // Zoomed on one, the other shows the same place; moved on the other, the first too.
  await page.mouse.move(before.x + 100, before.y + 80);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('ControlOrMeta');
  await settle(page);
  const zoomed = await boxes();
  expect(zoomed.now.width).toBeGreaterThan(now.width * 1.5);
  const offset = (each: typeof zoomed) => [
    Math.round(each.now.x - each.before.x),
    Math.round(each.now.y - each.before.y),
  ];
  expect(offset(zoomed)).toEqual(offset({ before, now }));
  // The place under the mouse stays under it.
  expect(
    (100 / before.width) * zoomed.before.width + zoomed.before.x,
  ).toBeCloseTo(before.x + 100, -0.5);
  await page.mouse.down();
  await page.mouse.move(before.x + 60, before.y + 60, { steps: 4 });
  await page.mouse.up();
  const moved = await boxes();
  expect(Math.round(zoomed.now.x - moved.now.x)).toBe(40);
  expect(offset(moved)).toEqual(offset({ before, now }));
  await page.keyboard.press('Escape');
  await expect(compareBar(page)).toHaveCount(0);
  expect(await stage.boundingBox()).toEqual(box);
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await drawnNow(page);
  expect(await bytesOf(nowOn(page))).toBe(whole);
});

test('a snapshot or an edit is what it is compared with, until it is gone', async ({
  page,
}) => {
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', -50);
  await drawnNow(page);
  const dark = await bytesOf(nowOn(page));
  await openHistory(page);
  const { take, chip, line } = historyOf(page);
  await take.click();
  await page.keyboard.type('Dark');
  await page.keyboard.press('Enter');
  await fill(page, 'Contrast', 50);
  await drawnNow(page);
  await chip('Dark').hover();
  await chip('Dark').getByRole('button', { name: 'More about Dark' }).click();
  await page.getByRole('menuitem', { name: 'Compare with this' }).click();
  await expect(compareBar(page)).toBeVisible();
  await expect(beforeOn(page)).toBeVisible();
  await drawnNow(page);
  await expect(stageOf(page).locator('[data-compared="before"]')).toHaveText(
    'Before: Dark',
  );
  await expect.poll(() => bytesOf(beforeOn(page))).toBe(dark);

  // Another from the bar: an edit, by what it did.
  await compareBar(page)
    .getByRole('button', { name: /^Compared with/ })
    .click();
  await page
    .getByRole('menuitemradio', { name: 'Exposure 0 → −50' })
    .first()
    .click();
  await expect(stageOf(page).locator('[data-compared="before"]')).toHaveText(
    'Before: Exposure 0 → −50',
  );
  await expect.poll(() => bytesOf(beforeOn(page))).toBe(dark);
  // Back on the snapshot; deleted, it is the photo as opened.
  await compareBar(page)
    .getByRole('button', { name: /^Compared with/ })
    .click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await chip('Dark').hover();
  await chip('Dark').getByRole('button', { name: 'More about Dark' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(stageOf(page).locator('[data-compared="before"]')).toHaveText(
    'Before: As opened',
  );
  await expect(line('As opened')).toBeVisible();
});

test('a tool that draws on the photo ends it, and so does what an agent proposes', async ({
  page,
}) => {
  await open(page);
  await openGroup(page, 'Light');
  await fill(page, 'Exposure', 30);
  await compareButton(page).click();
  await expect(compareBar(page)).toBeVisible();
  await takePhotoTool(page, 'Crop');
  await expect(compareBar(page)).toHaveCount(0);
  await expect(compareButton(page)).toBeDisabled();
  await page.keyboard.press('Escape');
  await compareButton(page).click();
  await expect(compareBar(page)).toBeVisible();
  await call(
    page,
    'add_layer',
    { photoId: null, toolId: 'layer:vignette', values: null, layerId: null },
    'propose',
  );
  await expect(compareBar(page)).toHaveCount(0);
});

test('is in Korean, whole, in the light and the dark', async ({ page }) => {
  await open(page, '/ko');
  await openGroup(page, '빛');
  await fill(page, '노출', 30);
  await compareButton(page).click();
  await expect(beforeOn(page)).toBeVisible();
  await expect(stageOf(page).locator('[data-compared="before"]')).toHaveText(
    '전: 연 때',
  );
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await settle(page);
    await expectNoCutText(page);
    await expectNoHorizontalOverflow(page);
  }
  await compareButton(page).click();
  await whileHeld(page, await nameIn(page, '빛', '노출'), async () => {
    await expect(saidOf(page)).toHaveText('노출 뺀 그림');
  });
});
