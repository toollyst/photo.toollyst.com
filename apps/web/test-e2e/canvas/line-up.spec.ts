import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { expect, expectNoCutText, settle, test, ui } from '../fixtures';
import { alignPart, CANVAS, placePart, shapes, shownOf } from './line-up';

/*
 * Things lined up, spaced, laid out and set in numbers by hand
 * (docs/build/items/S-73.md): by what shows of them, turned or not.
 */

const THREE = [
  { x: 0.05, y: 0.1, width: 0.2, height: 0.1, rotation: 30 },
  { x: 0.4, y: 0.45, width: 0.12, height: 0.2, skewX: 20 },
  { x: 0.75, y: 0.7, width: 0.1, height: 0.2 },
];

/** Where a point of the canvas (0–1) is on the screen. */
async function onStage(page: Page, x: number, y: number) {
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

/** Clicks the middles of boxes, the first alone, the others along with it. */
async function pick(page: Page, list: readonly (typeof THREE)[number][]) {
  for (const [index, at] of list.entries()) {
    const point = await onStage(
      page,
      at.x + at.width / 2,
      at.y + at.height / 2,
    );
    if (index) await page.keyboard.down('Shift');
    await page.mouse.click(point.x, point.y);
    if (index) await page.keyboard.up('Shift');
  }
  if (list.length > 1) {
    await expect(ui(page).column.getByRole('heading', { level: 2 })).toHaveText(
      new RegExp(`^${list.length}\\D`),
    );
  }
}

const allOf = (page: Page, ids: string[]) =>
  Promise.all(ids.map((id) => shownOf(page, id)));

test('three lined up by what shows, to each other, the photo, or one that stays', async ({
  page,
}) => {
  const ids = await shapes(page, THREE);
  await pick(page, THREE);
  const part = alignPart(page);
  await expect(part).toBeVisible();
  const before = await allOf(page, ids);
  await part.getByRole('button', { name: 'Align left' }).click();
  await settle(page);
  const left = await allOf(page, ids);
  for (const each of left) expect(each.left).toBeCloseTo(before[0].left, 2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await shownOf(page, ids[2])).left)
    .toBeCloseTo(before[2].left, 2);

  await part.getByRole('button', { name: 'Photo', exact: true }).click();
  await part.getByRole('button', { name: 'Align bottom' }).click();
  for (const each of await allOf(page, ids)) {
    expect(each.bottom).toBeCloseTo(CANVAS.height, 2);
  }
  await page.keyboard.press('ControlOrMeta+z');

  // The last picked stays; pressed on the photo, another does.
  await part.getByRole('button', { name: 'One of them' }).click();
  await expect(page.locator('[data-still]')).toHaveCount(1);
  await part.getByRole('button', { name: 'Align top' }).click();
  for (const each of await allOf(page, ids)) {
    expect(each.top).toBeCloseTo(before[2].top, 2);
  }
  expect((await shownOf(page, ids[2])).left).toBeCloseTo(before[2].left, 6);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  const first = await onStage(page, 0.15, 0.15);
  await page.mouse.click(first.x, first.y);
  await expect(ui(page).column.getByRole('heading', { level: 2 })).toHaveText(
    '3 selected',
  );
  await part.getByRole('button', { name: 'Align right' }).click();
  for (const each of await allOf(page, ids)) {
    expect(each.right).toBeCloseTo(before[0].right, 2);
  }
  // Other things picked line up to each other again.

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-still]')).toHaveCount(0);
});

test('the space between is said, evened out, and set to the pixel', async ({
  page,
}) => {
  const ids = await shapes(page, THREE);
  await pick(page, THREE);
  const part = alignPart(page);
  const across = part.getByRole('textbox', { name: 'Space across' });
  await page.screenshot({ path: 'test-results/many.png' });
  await expect(across).toHaveValue('');
  await part.getByRole('button', { name: 'Even out across' }).click();
  await expect(across).not.toHaveValue('');
  const gaps = async () => {
    const [a, b, c] = await allOf(page, ids);
    return [b.left - a.right, c.left - b.right];
  };
  const [one, two] = await gaps();
  expect(one).toBeCloseTo(two, 2);
  expect(Number(await across.inputValue())).toBeCloseTo(one, 0);
  await across.fill('20');
  await across.press('Enter');
  await expect(across).toHaveValue('20');
  for (const gap of await gaps()) expect(gap).toBeCloseTo(20, 2);
  // Up by one, ten with ⇧; all of it one undo.
  await across.press('ArrowUp');
  await across.press('Shift+ArrowUp');
  await expect(across).toHaveValue('31');
  await across.fill('*2');
  await across.press('Enter');
  await expect(across).toHaveValue('62');
  await across.blur();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(across).toHaveValue(String(Math.round(one * 10) / 10));
  await part.getByRole('button', { name: 'More ways to even out' }).click();
  await page.getByRole('menuitem', { name: 'Top edges evenly' }).click();
  const [a, b, c] = await allOf(page, ids);
  expect(b.top - a.top).toBeCloseTo(c.top - b.top, 2);
});

test('where one is and how big, in pixels, about the point asked; several as one', async ({
  page,
}) => {
  const ids = await shapes(page, THREE);
  await pick(page, [THREE[0]]);
  const part = placePart(page);
  const field = (name: string) => part.getByRole('textbox', { name });
  const set = async (name: string, value: string) => {
    await field(name).fill(value);
    await field(name).press('Enter');
  };
  await expect(field('Width')).toHaveValue('200');
  await page.screenshot({ path: 'test-results/one.png' });
  await expect(field('Angle')).toHaveValue('30');
  await set('Across', '0');
  expect((await shownOf(page, ids[0])).left).toBeCloseTo(0, 2);
  // Both sides go together, until they are let go.
  await set('Width', '300');
  await expect(field('Height')).toHaveValue('90');
  await part.getByRole('button', { name: 'Keep proportions' }).click();
  await set('Height', '30');
  expect(await shownOf(page, ids[0])).toMatchObject({
    width: expect.closeTo(300, 3),
    height: expect.closeTo(30, 3),
    rotation: 30,
  });
  await set('Angle', '0');
  await part.getByRole('radio', { name: 'Bottom right' }).click();
  await set('Across', '1000');
  await set('Down', '600');
  expect(await shownOf(page, ids[0])).toMatchObject({
    right: expect.closeTo(1000, 2),
    bottom: expect.closeTo(600, 2),
  });
  // Put back where such a shape starts, by the one press.
  await expect(
    part.getByRole('button', { name: 'Reset Place and size' }),
  ).toBeVisible();

  await page.keyboard.press('Escape');
  const [, slanted, plain] = THREE;
  await pick(page, [slanted, plain]);
  const [a, b] = await allOf(page, ids.slice(1));
  await expect(field('Width')).toHaveValue(
    String(Math.round((b.right - a.left) * 10) / 10),
  );
  await part.getByRole('radio', { name: 'Top left' }).click();
  await set('Across', '+50');
  const [c, d] = await allOf(page, ids.slice(1));
  expect(c.left - a.left).toBeCloseTo(50, 1);
  expect(d.left - b.left).toBeCloseTo(50, 1);
});

test('dragged, a turned one and several land by what shows, unless ⌘ is held; so does a side pulled', async ({
  page,
}) => {
  const list = [
    { x: 0.1, y: 0.1, width: 0.2, height: 0.1, rotation: 30 },
    { x: 0.6, y: 0.5, width: 0.1, height: 0.2 },
    { x: 0.8, y: 0.6, width: 0.1, height: 0.2 },
  ];
  const ids = await shapes(page, list);
  const scale = async () => {
    const box = await ui(page).stage.boundingBox();
    return (box?.width ?? 1) / CANVAS.width;
  };
  /** Drags what is at a point by pixels of the canvas, held until let go. */
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    const from = await onStage(page, x, y);
    const by = await scale();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y + 5);
    await page.mouse.move(from.x + dx * by, from.y + dy * by, { steps: 4 });
  };
  const marks = page.locator('[data-snap="canvas"]');
  const first = await shownOf(page, ids[0]);
  // Three pixels short of the photo's left edge.
  await drag(0.2, 0.15, 3 - first.left, 0);
  await expect(marks.first()).toBeAttached();
  await page.mouse.up();
  await expect(marks).toHaveCount(0);
  expect((await shownOf(page, ids[0])).left).toBeCloseTo(0, 2);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  await drag(0.2, 0.15, 3 - first.left, 0);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.move(
    (await onStage(page, 0.2, 0.15)).x + (3 - first.left) * (await scale()),
    (await onStage(page, 0.2, 0.15)).y,
  );
  await expect(marks).toHaveCount(0);
  await page.mouse.up();
  await page.keyboard.up('ControlOrMeta');
  expect((await shownOf(page, ids[0])).left).toBeCloseTo(3, 0);

  // Two together, to the photo's right edge.
  await pick(page, list.slice(1));
  await drag(0.65, 0.6, 97, 0);
  await expect(marks.first()).toBeAttached();
  await page.mouse.up();
  const [b, c] = await allOf(page, ids.slice(1));
  expect(c.right).toBeCloseTo(1000, 2);
  expect(b.left).toBeCloseTo(700, 2);

  // Its bottom pulled onto the photo's.
  await page.keyboard.press('Escape');
  await pick(page, [{ x: 0.7, y: 0.5, width: 0.1, height: 0.2 }]);
  await drag(0.75, 0.7, 0, 177);
  await expect(marks.first()).toBeAttached();
  await page.mouse.up();
  expect(await shownOf(page, ids[1])).toMatchObject({
    bottom: expect.closeTo(600, 2),
    top: expect.closeTo(300, 2),
  });
});

test('laid out in a grid and a circle, and each turned about itself, seen as it is set', async ({
  page,
}) => {
  const list = [0, 1, 2, 3].map((k) => ({
    x: 0.1 + k * 0.2,
    y: 0.2 + (k % 2) * 0.05,
    width: 0.1,
    height: 0.1,
  }));
  const ids = await shapes(page, list);
  await pick(page, list);
  const { column } = ui(page);
  const open = (id: string) => column.locator(`[data-feature="${id}"]`).click();
  await open('arrange');
  await column.getByRole('button', { name: 'Grid', exact: true }).click();
  const [a, b, c, d] = await allOf(page, ids);
  expect(b.top).toBeCloseTo(a.top, 2);
  expect(c.left).toBeCloseTo(a.left, 2);
  expect(d.left).toBeCloseTo(b.left, 2);
  expect(c.top).toBeGreaterThan(a.bottom);
  await column.getByRole('spinbutton', { name: 'Space between' }).fill('30');
  const spaced = await allOf(page, ids);
  expect(spaced[1].left - spaced[0].right).toBeCloseTo(30, 2);
  await page.screenshot({ path: 'test-results/arrange.png' });
  await column.getByRole('button', { name: 'Circle', exact: true }).click();
  const middle = ({ left, right, top, bottom }: typeof a) => [
    (left + right) / 2,
    (top + bottom) / 2,
  ];
  const ring = (await allOf(page, ids)).map(middle);
  const center = [
    ring.reduce((sum, [x]) => sum + x, 0) / 4,
    ring.reduce((sum, [, y]) => sum + y, 0) / 4,
  ];
  const far = ring.map(([x, y]) => Math.hypot(x - center[0], y - center[1]));
  for (const each of far) expect(each).toBeCloseTo(far[0], 2);
  await column.getByRole('button', { name: 'Back' }).click();
  // Once back, all of it is one undo.
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  expect((await shownOf(page, ids[3])).left).toBeCloseTo(700, 2);

  await open('transform-each');
  await column.getByRole('spinbutton', { name: 'Turn' }).fill('45');
  await column.getByRole('spinbutton', { name: 'Size' }).fill('50');
  for (const [k, each] of (await allOf(page, ids)).entries()) {
    expect(each).toMatchObject({ rotation: 45, width: expect.closeTo(50, 3) });
    expect(middle(each)[0]).toBeCloseTo((list[k].x + 0.05) * 1000, 2);
  }
  await column.getByRole('switch').click();
  const turned = new Set(
    (await allOf(page, ids)).map((each) => each.rotation.toFixed(3)),
  );
  expect(turned.size).toBe(4);
});

test('says it in Korean, in the dark, with nothing cut', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await shapes(page, THREE, '/ko');
  await pick(page, THREE);
  await call(page, 'artboards', {
    photoId: null,
    action: 'add',
    which: null,
    name: null,
    rect: null,
    gap: null,
    art: null,
  });
  await expect(
    ui(page).column.getByRole('region', { name: '정렬' }).locator('[data-to]'),
  ).toHaveCount(4);
  await expectNoCutText(page);
  await page.screenshot({ path: 'test-results/ko.png' });
});
