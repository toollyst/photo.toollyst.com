import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { HAIR, hairy } from '../masks/refined';
import {
  onScreen,
  pull,
  take,
  title,
  undoOn,
  type XY,
} from '../selection/area-draw';
import { finder, openThings, picks, THINGS_SIZE } from '../selection/find';
import {
  useSelection as changeSelection,
  edgeOf,
  edgeThere,
  maskOf,
  selectArea,
} from '../selection/selection';

/*
 * The edge of what is selected moved, sized and turned by hand
 * (docs/build/items/S-22.md): by the box round it, and by its numbers. The
 * photo's pixels and the layer selected stay as they are.
 */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
/** Undone, and the box is round what is selected again: until then a hand does nothing to it. */
async function undone(page: Page) {
  await undo(page);
  await expect(page.locator('[data-transform-area]')).toHaveAttribute(
    'aria-busy',
    'false',
  );
}
const number = (page: Page, name: string) =>
  ui(page).column.getByRole('textbox', { name, exact: true });
const handle = (page: Page, name: string) =>
  page.locator('[data-transform-area]').getByRole('button', { name });

async function type(page: Page, name: string, value: number) {
  await number(page, name).fill(String(value));
  await number(page, name).press('Enter');
  await number(page, name).blur();
}

const near = (box: number[] | null | undefined, to: number[], by = 1) => {
  expect(box).toBeTruthy();
  for (const [i, at] of (box ?? []).entries()) {
    expect(Math.abs(at - to[i]), `${box} is ${to}`).toBeLessThanOrEqual(by);
  }
};

/** What is selected comes to be there: a number typed while the last is drawn is taken after it. */
const comesTo = (page: Page, to: number[], by = 1) =>
  expect(async () => near((await maskOf(page))?.box, to, by)).toPass({
    timeout: 10_000,
  });

const SHAPES: [name: string, select: (page: Page) => Promise<unknown>][] = [
  [
    'a rectangle',
    (page) => selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.25, 0.25] }),
  ],
  [
    'a lasso, softened',
    async (page) => {
      await selectArea(page, {
        kind: 'lasso',
        xy: [0.3, 0.25, 0.5, 0.3, 0.45, 0.5, 0.25, 0.45],
      });
      await changeSelection(page, { action: 'feather', amount: 0.5 });
    },
  ],
  [
    'a color',
    (page) =>
      selectArea(page, { kind: 'color', xy: [0.5, 0.52], tolerance: 12 }),
  ],
];

for (const [name, select] of SHAPES) {
  test(`${name} moved, sized and turned by its numbers is that to a pixel, one undo each`, async ({
    page,
  }) => {
    await hairy(page);
    await select(page);
    await edgeThere(page);
    const first = await maskOf(page);
    const [x, y, w, h] = first?.box ?? [];
    await page.keyboard.press('m');
    await expect(number(page, 'Width')).toHaveValue(String(w));
    await type(page, 'From the left', x + 40);
    await comesTo(page, [x + 40, y, w, h]);
    // Held to its shape, its top left where it is.
    await type(page, 'Width', Math.round(w * 0.8));
    await comesTo(page, [x + 40, y, w * 0.8, h * 0.8], 1.5);
    await ui(page)
      .column.getByRole('button', { name: 'Keep its shape' })
      .click();
    await type(page, 'Height', h);
    await comesTo(page, [x + 40, y, w * 0.8, h], 1.5);
    for (let i = 0; i < 3; i++) await undo(page);
    expect((await maskOf(page))?.digest).toBe(first?.digest);

    // A quarter turn lays it on its side, round its middle.
    await page.keyboard.press('Escape');
    await ui(page)
      .column.getByRole('button', { name: 'Transform selection' })
      .click();
    await expect(title(page)).toContainText('Transform selection');
    await type(page, 'Angle', 90);
    const [mx, my] = [x + w / 2, y + h / 2];
    await comesTo(page, [mx - h / 2, my - w / 2, h, w], 1.5);
    await expect(number(page, 'Angle')).toHaveValue('90');
    await undo(page);
    await expect(number(page, 'Angle')).toHaveValue('0');
    expect((await maskOf(page))?.digest).toBe(first?.digest);
  });
}

test('a number typed before the one before it is drawn goes on from where that put it', async ({
  page,
}) => {
  await hairy(page, [3000, 2000]);
  await selectArea(page, { kind: 'color', xy: [0.5, 0.52], tolerance: 12 });
  await edgeThere(page);
  const [x, y, w, h] = (await maskOf(page))?.box ?? [];
  await page.keyboard.press('m');
  await expect(number(page, 'Width')).toHaveValue(String(w));
  // Held to its shape, each takes the other side along.
  await type(page, 'Width', Math.round(w * 0.8));
  await type(page, 'Height', Math.round(h * 0.5));
  await expect(number(page, 'Height')).toHaveValue(String(Math.round(h * 0.5)));
  await comesTo(page, [x, y, w * 0.5, h * 0.5], 2);
  for (let i = 0; i < 2; i++) await undo(page);
  expect((await maskOf(page))?.box).toEqual([x, y, w, h]);
});

test('by its box: a corner in its shape, ⇧ free, ⌥ from the middle, turned and then sized along its turn, the arrows; the line goes along', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await hairy(page);
  await selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.25, 0.25] });
  const layer = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      placement: { x: 0.7, y: 0.7, width: 0.1, height: 0.1, rotation: 0 },
    },
    layerId: null,
  })) as { stepId: string };
  await call(page, 'select', { photoId: null, id: layer.stepId, same: null });
  await edgeThere(page);
  const steps = async () =>
    JSON.stringify(
      (await call(page, 'get_photo', { photoId: null, detail: 'layers' }))
        .layers,
    );
  const before = await steps();
  const first = await maskOf(page);
  expect(first?.box).toEqual([300, 200, 300, 200]);
  await take(page, 'm');
  await ui(page)
    .column.getByRole('button', { name: 'Transform selection' })
    .click();
  await expect(page.locator('[data-transform-area]')).toBeVisible();
  const at = (x: number, y: number): Promise<XY> =>
    onScreen(page, HAIR, [x - 0.5, y - 0.5]);

  // The bottom right corner, out: in its shape, however the hand goes.
  await pull(page, [await at(600, 400), await at(660, 400)], { hold: true });
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'coming');
  await page.mouse.up();
  await edgeThere(page);
  await comesTo(page, [300, 200, 360, 240], 2);
  await undone(page);
  expect((await maskOf(page))?.box).toEqual([300, 200, 300, 200]);

  await page.keyboard.down('Shift');
  await pull(page, [await at(600, 400), await at(660, 410)]);
  await page.keyboard.up('Shift');
  await comesTo(page, [300, 200, 360, 210], 2);
  await undone(page);

  await page.keyboard.down('Alt');
  await pull(page, [await at(600, 400), await at(630, 420)]);
  await page.keyboard.up('Alt');
  await comesTo(page, [270, 180, 360, 240], 2);
  await undone(page);

  // Moved by its inside; ⇧ pressed on the way holds it level.
  const [from, to] = [await at(450, 300), await at(520, 312)];
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 5 });
  await page.keyboard.down('Shift');
  await page.mouse.move(to[0] + 1, to[1], { steps: 2 });
  await page.keyboard.up('Shift');
  await page.mouse.up();
  const moved = (await maskOf(page))?.box ?? [];
  near(moved, [371, 200, 300, 200], 3);
  await undone(page);

  // Turned a quarter by its number, a corner then goes along the turn.
  await type(page, 'Angle', 90);
  await comesTo(page, [350, 150, 200, 300], 1);
  await expect(number(page, 'Angle')).toHaveValue('90');
  await undone(page);
  await expect(number(page, 'Angle')).toHaveValue('0');
  expect((await maskOf(page))?.digest).toBe(first?.digest);

  // The arrows, a pixel each, with ⇧ ten: one undo.
  await handle(page, 'Selection').first().focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await comesTo(page, [303, 210, 300, 200], 0);
  await undone(page);
  expect((await maskOf(page))?.digest).toBe(first?.digest);
  await expect(undoOn(page)).toBeVisible();
  expect(await steps()).toBe(before);

  // Put down and taken again it is upright round what there is.
  await type(page, 'Angle', 30);
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await ui(page)
    .column.getByRole('button', { name: 'Transform selection' })
    .click();
  await expect(number(page, 'Angle')).toHaveValue('0');
});

test('an inverted selection by the box round what it leaves out', async ({
  page,
}) => {
  await hairy(page);
  await selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.25, 0.25] });
  await changeSelection(page, { action: 'invert' });
  await edgeThere(page);
  await page.keyboard.press('m');
  await expect(number(page, 'Width')).toHaveValue('300');
  await type(page, 'Width', 150);
  await changeSelection(page, { action: 'invert' });
  await comesTo(page, [300, 200, 150, 100], 1);
});

test('the sky found, moved and sized by its numbers', async ({ page }) => {
  await openThings(page, { items: ['sky'] });
  await page.keyboard.press('m');
  await picks(page, () => finder(page, 'sky').click());
  const [w, h] = THINGS_SIZE;
  await comesTo(page, [0, 0, w, h / 2]);
  await type(page, 'Width', w * 0.8);
  await comesTo(page, [0, 0, w * 0.8, h * 0.4]);
  await type(page, 'From the left', 60);
  await type(page, 'From the top', 40);
  await comesTo(page, [60, 40, w * 0.8, h * 0.4]);
});

test('pushed with ⇧ pressed anew, it goes at 45°, level or upright', async ({
  page,
}) => {
  await hairy(page);
  await selectArea(page, { kind: 'rect', xy: [0.25, 0.25, 0.25, 0.25] });
  await edgeThere(page);
  await page.keyboard.press('m');
  const [x, y] = await onScreen(page, HAIR, [450, 300]);
  const by = async (dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y, { steps: 3 });
    await page.keyboard.down('Shift');
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    const [left, top] = (await maskOf(page))?.box ?? [];
    await undo(page);
    return [left - 300, top - 200];
  };
  const [right, down] = await by(60, 50);
  expect(right).toBeGreaterThan(40);
  expect(down).toBe(right);
  expect((await by(60, 8))[1]).toBe(0);
  expect((await by(-6, -50))[0]).toBe(0);
});
