import type { Page } from '@playwright/test';
import { MOD, undo } from '../design/pen';
import { call } from '../engine/agent';
import {
  callTool,
  expect,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
} from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * Rulers, guides, the grid, and what the photo is measured in
 * (docs/build/items/S-81.md).
 */

const WIDTH = 1600;
const HEIGHT = 1000;
type Axis = 'x' | 'y';

async function open(page: Page, { rulers = true, kept = false } = {}) {
  await page.goto('/');
  await openWithPicker(page, [photo('a.png', WIDTH, HEIGHT)]);
  await settle(page);
  if (rulers) await page.keyboard.press('Shift+R');
  await expect(page.locator('[data-ruler="x"]')).toHaveCount(
    rulers || kept ? 1 : 0,
  );
}

const picture = async (page: Page) => {
  const box = await page.locator('[data-photo-shown]').boundingBox();
  if (!box) throw new Error('no photo');
  return box;
};
/** A pixel of the photo on the screen. */
const spot = async (page: Page, x: number, y: number) => {
  const box = await picture(page);
  return [
    box.x + (x / WIDTH) * box.width,
    box.y + (y / HEIGHT) * box.height,
  ] as const;
};
const guidesOf = async (page: Page) => {
  const { layout } = (await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  })) as { layout?: { guides?: { axis: Axis; at: number }[] } };
  return (layout?.guides ?? []).map(({ axis, at }) => [axis, at]);
};
const settings = (page: Page, change: Record<string, unknown>) =>
  call(page, 'guides', {
    photoId: null,
    action: 'settings',
    guides: null,
    layout: null,
    ids: null,
    grid: null,
    perspective: null,
    settings: change,
  });
/** Where the one shape there is stands, in shares of the photo. */
const boxOf = async (page: Page) => {
  const shape = (await retouched(page)).find(({ kind }) => kind === 'shape');
  return shape?.values.placement as { x: number; width: number };
};
const mark = (page: Page) => page.locator('[data-guide-mark]');

/** Pulls a guide out of a ruler to a pixel of the photo. */
async function pull(page: Page, from: Axis, x: number, y: number) {
  const ruler = await page.locator(`[data-ruler="${from}"]`).boundingBox();
  if (!ruler) throw new Error('no ruler');
  await page.mouse.move(
    from === 'x' ? ruler.x + 300 : ruler.x + 8,
    from === 'x' ? ruler.y + 8 : ruler.y + 300,
  );
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, x, y)), { steps: 6 });
}

test('every mark of the rulers is on the pixel it says, at any zoom, in any unit', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await open(page);
  const INCH = 300;
  const PIXELS: Record<string, number> = {
    px: 1,
    in: INCH,
    cm: INCH / 2.54,
    mm: INCH / 25.4,
    pt: INCH / 72,
    pc: INCH / 6,
  };
  const off = (unit: string) =>
    page.evaluate(
      ({ unit, one, sizes }) => {
        const shown = document
          .querySelector('[data-photo-shown]')
          ?.getBoundingClientRect();
        let worst = 0;
        let count = 0;
        for (const axis of ['x', 'y'] as const) {
          const ruler = document.querySelector(`[data-ruler="${axis}"]`);
          const at = ruler?.getBoundingClientRect();
          if (!shown || !ruler || !at) continue;
          const side = axis === 'x' ? shown.width : shown.height;
          const from = axis === 'x' ? shown.left - at.left : shown.top - at.top;
          for (const tick of ruler.querySelectorAll('[data-tick]')) {
            const { tick: value, at: place } = (tick as SVGElement).dataset;
            const px =
              unit === '%'
                ? (Number(value) / 100) * sizes[axis]
                : Number(value) * one;
            const said = from + (px / sizes[axis]) * side;
            worst = Math.max(worst, Math.abs(said - Number(place)));
            count++;
          }
        }
        return { worst, count };
      },
      { unit, one: PIXELS[unit] ?? 1, sizes: { x: WIDTH, y: HEIGHT } },
    );
  const zooms = async (key: string, times: number) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(`${MOD}+${key}`);
    await page.waitForTimeout(50);
  };
  for (const unit of ['px', 'mm', 'in', 'pt', '%', 'cm', 'pc']) {
    await settings(page, { units: unit, ppi: INCH });
    await expect(page.locator('[data-ruler-corner]')).toHaveText(unit);
    await page.keyboard.press(`${MOD}+0`);
    // Down to the least there is, then up to the most.
    await zooms('-', 8);
    for (let step = 0; step < 6; step++) {
      const { worst, count } = await off(unit);
      const zoom = await page.locator('[data-stage]').getAttribute('data-zoom');
      expect(count, `${unit} at ${zoom}`).toBeGreaterThan(0);
      expect(worst, `${unit} at ${zoom}`).toBeLessThan(0.5);
      await zooms('=', 3);
    }
  }
});

test('a guide is pulled out of a ruler, taken by its mark, set by its number and put back, an undo each', async ({
  page,
}) => {
  await open(page);
  const before = await undos(page);
  await pull(page, 'y', 500, 300);
  await expect(page.locator('[data-guide-hand]')).toContainText('px');
  await page.mouse.up();
  const [[axis, at]] = await guidesOf(page);
  expect(axis).toBe('x');
  expect(Math.abs(Number(at) - 500)).toBeLessThanOrEqual(1);
  expect(await undos(page)).toBe(before + 1);

  // By its mark on the ruler.
  const held = await mark(page).boundingBox();
  if (!held) throw new Error('no mark');
  await page.mouse.move(held.x + held.width / 2, held.y + held.height / 2);
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 640, 500)), { steps: 5 });
  await page.mouse.up();
  expect(Math.abs(Number((await guidesOf(page))[0][1]) - 640)).toBeLessThan(2);
  expect(await undos(page)).toBe(before + 2);

  // Pressed, by its number, in any unit.
  await page.mouse.click(...(await spot(page, 640, 700)));
  const number = page.locator('[data-guide-number] input').first();
  await expect(number).toBeFocused();
  await number.fill('123');
  await page.keyboard.press('Enter');
  await expect(number).toHaveCount(0);
  expect(await guidesOf(page)).toEqual([['x', 123]]);
  expect(await undos(page)).toBe(before + 3);

  // Called off, it is where it was; let go of over the ruler, it is no more.
  await page.mouse.move(...(await spot(page, 123, 400)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 900, 400)), { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await guidesOf(page)).toEqual([['x', 123]]);
  const ruler = await page.locator('[data-ruler="y"]').boundingBox();
  await page.mouse.move(...(await spot(page, 123, 400)));
  await page.mouse.down();
  await page.mouse.move(ruler?.x ?? 0, 400, { steps: 4 });
  await page.mouse.up();
  expect(await guidesOf(page)).toEqual([]);
  expect(await undos(page)).toBe(before + 4);
  await undo(page);
  expect(await guidesOf(page)).toEqual([['x', 123]]);
});

test('a layer under a guide’s line is what is taken, and lands on the guide', async ({
  page,
}) => {
  await open(page);
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      layerId: null,
      values: {
        placement: { x: 0.2, y: 0.2, width: 0.2, height: 0.2, rotation: 0 },
      },
    },
    'auto',
  );
  await pull(page, 'y', 500, 800);
  await page.mouse.up();
  const [[, at]] = await guidesOf(page);
  // Pressed on the line, over the shape (320–640 across, 200–400 down).
  await page.mouse.move(...(await spot(page, Number(at), 300)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, Number(at) + 186, 300)), {
    steps: 6,
  });
  await page.mouse.up();
  expect(await guidesOf(page)).toEqual([['x', at]]);
  const placed = async () => (await boxOf(page)).x * WIDTH;
  // Its left edge was let go of 6 px from the guide: on it.
  await expect.poll(placed).toBeCloseTo(Number(at), 0);

  // Hidden, nothing lands on it.
  await page.keyboard.press(`${MOD}+;`);
  await expect(page.locator('[data-guide]')).toHaveCount(0);
});

test('columns show as they are set, one undo, in an artboard too; and held still they stay', async ({
  page,
}) => {
  await open(page);
  const { column } = ui(page);
  await column.locator('[data-feature="guides"]').click();
  const before = await undos(page);
  const set = async (name: RegExp, value: string) => {
    const field = column.getByRole('textbox', { name });
    await field.fill(value);
    await field.press('Enter');
  };
  await set(/^Columns/, '4');
  await set(/^Margin/, '100');
  await set(/^Space between/, '40');
  const across = [100, 420, 460, 780, 820, 1140, 1180, 1500];
  expect(await guidesOf(page)).toEqual([
    ...across.map((x) => ['x', x]),
    ['y', 100],
    ['y', 900],
  ]);
  await set(/^Columns/, '2');
  expect((await guidesOf(page)).filter(([axis]) => axis === 'x')).toHaveLength(
    4,
  );
  expect(await undos(page)).toBe(before + 1);

  await column
    .getByRole('switch', { name: 'Keep them where they are' })
    .click();
  await page.mouse.move(...(await spot(page, 100, 500)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 300, 500)), { steps: 4 });
  await page.mouse.up();
  expect((await guidesOf(page))[0]).toEqual(['x', 100]);

  // Nothing was taken: the photo was pressed.
  await column.locator('[data-feature="guides"]').click();
  await column.getByRole('button', { name: 'Remove all' }).click();
  expect(await guidesOf(page)).toEqual([]);
  // Kept for the next photo and the next visit.
  await open(page, { rulers: false, kept: true });
});

test('numbers are in the photo’s unit, and one typed in another is the same place', async ({
  page,
}) => {
  await open(page, { rulers: false });
  const { column } = ui(page);
  await column.locator('[data-feature="document-settings"]').click();
  await column
    .getByRole('combobox', { name: 'Measured in' })
    .selectOption('mm');
  await column.locator('[data-ppi="300"]').click();
  await expect(column.locator('[data-printed]')).toHaveText(
    'Prints at 135.5 × 84.7 mm',
  );
  await expect(column.getByText('1600 × 1000 pixels stay')).toBeVisible();
  await column.getByRole('button', { name: 'Back' }).click();

  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      layerId: null,
      values: {
        placement: { x: 0, y: 0, width: 0.25, height: 0.25, rotation: 0 },
      },
    },
    'auto',
  );
  await page.mouse.click(...(await spot(page, 200, 100)));
  const x = column.getByRole('textbox', { name: 'Across (mm)' });
  await x.fill('20');
  await x.press('Enter');
  await expect(x).toHaveValue('20');
  await expect(page.getByTestId('rulers')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await spot(page, 400, 100)));
  const width = column.getByRole('textbox', { name: 'Width (mm)' });
  await width.fill('1in');
  await width.press('Enter');
  await expect(width).toHaveValue('25.4');
  const box = await boxOf(page);
  expect(box.x * WIDTH).toBeCloseTo((20 / 25.4) * 300, 0);
  expect(box.width * WIDTH).toBeCloseTo(300, 0);
});

test('places are counted from where the rulers’ corner was pulled to', async ({
  page,
}) => {
  await open(page);
  const corner = await page.locator('[data-ruler-corner]').boundingBox();
  await page.mouse.move((corner?.x ?? 0) + 8, (corner?.y ?? 0) + 8);
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 400, 250)), { steps: 5 });
  await page.mouse.up();
  const zero = await page
    .locator('[data-ruler="x"] [data-tick="0"]')
    .getAttribute('data-at');
  const [x] = await spot(page, 400, 0);
  const ruler = await page.locator('[data-ruler="x"]').boundingBox();
  expect(Math.abs(Number(zero) - (x - (ruler?.x ?? 0)))).toBeLessThan(2);
  await pull(page, 'y', 500, 800);
  await expect(page.locator('[data-guide-hand]')).toContainText(
    /^(99|100|101) px/,
  );
  await page.mouse.up();
  await page.locator('[data-ruler-corner]').dblclick();
  await mark(page).click();
  await expect(page.locator('[data-guide-number] input').first()).toHaveValue(
    /^(499|500|501)$/,
  );
});

test('the grid shows by its key, and things land on it', async ({ page }) => {
  await open(page, { rulers: false });
  await page.keyboard.press(`${MOD}+'`);
  await expect(page.locator('[data-grid]')).toHaveAttribute('data-grid', '100');
  const { column } = ui(page);
  await column.locator('[data-feature="grid"]').click();
  const every = column.getByRole('textbox', { name: 'A line every' });
  await every.fill('250');
  await every.press('Enter');
  await expect(page.locator('[data-grid]')).toHaveAttribute('data-grid', '250');
  await column.getByRole('switch', { name: 'Show the grid' }).click();
  await expect(page.locator('[data-grid]')).toHaveCount(0);
});

const slantsOf = async (page: Page) => {
  const { layout } = (await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  })) as { layout?: { slants?: { x: number; y: number; angle: number }[] } };
  return (layout?.slants ?? []).map(({ x, y, angle }) => ({ x, y, angle }));
};
/** How far a place is from the first guide on a slant, in pixels of the photo. */
const offSlant = async (page: Page, x: number, y: number) => {
  const [{ x: sx, y: sy, angle }] = await slantsOf(page);
  const turn = (angle * Math.PI) / 180;
  return Math.abs((x - sx) * Math.sin(turn) - (y - sy) * Math.cos(turn));
};

test('a guide is turned by its handle and by its number, moved and taken away, an undo each', async ({
  page,
}) => {
  await open(page);
  const before = await undos(page);
  await pull(page, 'y', 800, 300);
  await page.mouse.up();
  // Pressed, it has a handle on its line; turned about where it was pressed.
  await page.mouse.click(...(await spot(page, 800, 500)));
  const handle = page.locator('[data-guide-turn]');
  const from = await handle.boundingBox();
  if (!from) throw new Error('no handle');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 1000, 850)), { steps: 5 });
  await expect(page.locator('[data-guide-hand]')).toContainText('°');
  await page.mouse.up();
  const [turned] = await slantsOf(page);
  expect(turned.angle).toBeCloseTo(60.3, 0);
  expect(await offSlant(page, 800, 500)).toBeLessThan(1.5);
  expect(await guidesOf(page)).toEqual([]);
  expect(await undos(page)).toBe(before + 2);

  // Its angle typed: about the same place.
  const angle = page
    .locator('[data-guide-number]')
    .getByRole('textbox', { name: 'Angle' });
  await angle.fill('30');
  await angle.press('Enter');
  await expect.poll(async () => (await slantsOf(page))[0].angle).toBe(30);
  expect(await offSlant(page, 800, 500)).toBeLessThan(1.5);
  expect(await undos(page)).toBe(before + 3);

  // Dragged by its line, it runs the same way elsewhere.
  await page.mouse.move(...(await spot(page, 800, 500)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 800, 700)), { steps: 5 });
  await page.mouse.up();
  expect(await offSlant(page, 800, 700)).toBeLessThan(2);
  expect((await slantsOf(page))[0].angle).toBe(30);
  expect(await undos(page)).toBe(before + 4);

  // Upright again, it is a guide the rulers have.
  await page.mouse.click(...(await spot(page, 800, 700)));
  await angle.fill('90');
  await angle.press('Enter');
  await expect.poll(async () => (await guidesOf(page)).length).toBe(1);
  expect(await slantsOf(page)).toEqual([]);
  await undo(page);
  expect((await slantsOf(page))[0].angle).toBe(30);
  await page.mouse.move(...(await spot(page, 800, 700)));
  await page.mouse.down();
  await page.mouse.move(2, 400, { steps: 4 });
  await page.mouse.up();
  expect(await slantsOf(page)).toEqual([]);
});

test('a corner of a layer and a point of the pen land on a guide on a slant', async ({
  page,
}) => {
  await open(page);
  await call(page, 'guides', {
    photoId: null,
    action: 'add',
    guides: [{ axis: 'x', at: 1000, angle: 60 }],
    layout: null,
    ids: null,
    grid: null,
    settings: null,
    perspective: null,
  });
  expect(await slantsOf(page)).toEqual([{ x: 1000, y: 500, angle: 60 }]);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    layerId: null,
    values: {
      placement: { x: 0.1, y: 0.3, width: 0.1, height: 0.1, rotation: 0 },
    },
  });
  await settle(page);
  // Its corner at the top right is 320, 300; the line is at 884.5 there.
  await page.mouse.move(...(await spot(page, 240, 350)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 240 + 560, 350)), { steps: 8 });
  await expect(page.locator('svg[data-snap="guide"]')).toBeAttached();
  await page.mouse.up();
  const corner = async () => {
    const { x, width, y } = (await boxOf(page)) as {
      x: number;
      y: number;
      width: number;
    };
    return offSlant(page, (x + width) * WIDTH, y * HEIGHT);
  };
  await expect.poll(corner).toBeLessThan(0.05);

  // A point put by the pen, near the line lower down.
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await page.mouse.click(...(await spot(page, 1200, 852)));
  await page.mouse.click(...(await spot(page, 1500, 852)));
  await page.keyboard.press('Enter');
  const path = async () =>
    (await retouched(page)).find(({ kind }) => kind === 'path')?.values as
      | {
          path: { points: { x: number; y: number }[] }[];
          placement: { x: number; y: number; width: number; height: number };
        }
      | undefined;
  await expect.poll(async () => !!(await path())).toBe(true);
  const made = await path();
  if (!made) throw new Error('no path');
  const { placement: box } = made;
  const [first] = made.path[0].points;
  const at = [
    (box.x + first.x * box.width) * WIDTH,
    (box.y + first.y * box.height) * HEIGHT,
  ] as const;
  expect(await offSlant(page, ...at)).toBeLessThan(0.05);
});
