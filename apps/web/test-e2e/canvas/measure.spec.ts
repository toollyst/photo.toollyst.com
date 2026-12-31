import { readFileSync } from 'node:fs';
import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';
import { undo } from '../design/pen';
import { call, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { expect, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';
import { openAgain } from '../selection/area-work';
import { edgeThere, selectArea } from '../selection/selection';

/*
 * A line measured, things counted one by one and all at once, and what is
 * measured kept as a table (docs/build/items/S-81.md).
 */

const WIDTH = 1600;
const HEIGHT = 1000;
/** Forty across, twenty-five down: a thousand dots, no two touching. */
const STEP = 40;
const dots = {
  name: 'dots.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDTH, HEIGHT, (x, y) => {
    const [dx, dy] = [(x % STEP) - 20, (y % STEP) - 20];
    return Math.hypot(dx, dy) < 9 ? [200, 30, 40] : [240, 240, 235];
  }),
};

// The photo is found again when its work opens.
test.use({ diskProfile: true });

async function open(page: Page) {
  await start(page);
  await openFromDisk(page, dots);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
}
const spot = async (page: Page, x: number, y: number) => {
  const box = await page.locator('[data-photo-shown]').boundingBox();
  if (!box) throw new Error('no photo');
  return [
    box.x + (x / WIDTH) * box.width,
    box.y + (y / HEIGHT) * box.height,
  ] as const;
};
type Layout = {
  counts?: { points: { x: number; y: number }[] }[];
  records?: { name: string; unit: string; values: Record<string, number> }[];
};
const layoutOf = async (page: Page) =>
  ((
    (await call(page, 'get_photo', { photoId: null, detail: 'layers' })) as {
      layout?: Layout;
    }
  ).layout ?? {}) as Layout;

test('a line says how long it is, in a length known for real, and is kept', async ({
  page,
}) => {
  await open(page);
  const { column } = ui(page);
  await page.keyboard.press('i');
  await page.mouse.move(...(await spot(page, 200, 300)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 1000, 300)), { steps: 6 });
  await page.mouse.up();
  const said = page.locator('[data-measured]');
  const long = Number(await said.getAttribute('data-measured'));
  expect(Math.abs(long - 800)).toBeLessThan(3);
  // Nothing of the photo changed.
  const before = await undos(page);
  const real = column.getByRole('textbox', { name: 'Real length' });
  await real.fill('20');
  await real.press('Enter');
  await expect(said).toContainText('20 cm');
  await column.locator('[data-record="line"]').click();
  expect(await undos(page)).toBe(before + 2);
  const [line] = (await layoutOf(page)).records ?? [];
  expect(line).toMatchObject({ name: 'Line 1', unit: 'cm' });
  expect(line.values.length).toBeCloseTo(20, 1);

  // Kept with the work, and saved as a table.
  await openAgain(page);
  expect((await layoutOf(page)).records).toHaveLength(1);
  await page.keyboard.press('i');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    ui(page)
      .column.getByRole('button', { name: 'Save as a table (CSV)' })
      .click(),
  ]);
  expect(file.suggestedFilename()).toBe('dots-measurements.csv');
  const rows = readFileSync(await file.path(), 'utf8').split('\r\n');
  expect(rows[0]).toBe('\uFEFFName,Length,Across,Down,Angle,Unit');
  expect(rows[1]).toMatch(/^Line 1,20/);
});

test('a line is made level by a press', async ({ page }) => {
  await open(page);
  await page.keyboard.press('i');
  await page.mouse.move(...(await spot(page, 200, 300)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 1200, 380)), { steps: 6 });
  await page.mouse.up();
  await ui(page).column.locator('[data-level]').click();
  await expect(page.locator('[data-measured]')).toHaveCount(0);
  const turn = (await retouched(page)).find(({ kind }) => kind === 'transform');
  expect(turn?.values.angle).toBeCloseTo(-4.57, 0);
});

test('things are counted by a press each, moved, and taken away with ⌥', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Shift+I');
  const before = await undos(page);
  for (const [x, y] of [
    [100, 100],
    [500, 200],
    [900, 700],
  ]) {
    await page.mouse.click(...(await spot(page, x, y)));
  }
  await expect(page.locator('[data-count-mark]')).toHaveCount(3);
  expect(await undos(page)).toBe(before + 3);
  await page.mouse.move(...(await spot(page, 500, 200)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, 700, 400)), { steps: 5 });
  await page.mouse.up();
  const [group] = (await layoutOf(page)).counts ?? [];
  expect(group.points).toHaveLength(3);
  expect(Math.abs(group.points[1].x - 700)).toBeLessThan(3);
  expect(await undos(page)).toBe(before + 4);
  await page.keyboard.down('Alt');
  await page.mouse.click(...(await spot(page, 100, 100)));
  await page.keyboard.up('Alt');
  await expect(page.locator('[data-count-mark]')).toHaveCount(2);
  await undo(page);
  await expect(page.locator('[data-count-mark]')).toHaveCount(3);
  // By the keyboard alone.
  await page.getByRole('button', { name: 'Count on the photo' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-count-mark]')).toHaveCount(4);
});

test('a thousand dots selected by color are counted at once, each measured', async ({
  page,
}) => {
  await open(page);
  await selectArea(page, {
    kind: 'color',
    xy: [20 / WIDTH, 20 / HEIGHT],
    tolerance: 20,
    contiguous: false,
  });
  await edgeThere(page);
  await page.keyboard.press('Shift+I');
  const { column } = ui(page);
  const started = Date.now();
  await column.locator('[data-count-places]').click();
  await expect(page.locator('[data-counts="1000"]')).toBeAttached();
  const took = Date.now() - started;
  test.info().annotations.push({ type: 'took', description: `${took} ms` });
  console.log(`S-81 a thousand places counted in ${took} ms`);
  const [group] = (await layoutOf(page)).counts ?? [];
  for (const { x, y } of group.points) {
    expect(Math.abs((x % STEP) - 20.5)).toBeLessThan(1);
    expect(Math.abs((y % STEP) - 20.5)).toBeLessThan(1);
  }

  // A line for each, in the selection's own part.
  await page.keyboard.press('Escape');
  await call(page, 'measurements', { photoId: null, action: 'parts' });
  const { records } = await layoutOf(page);
  expect(records).toHaveLength(1000);
  const areas = records?.map(({ values }) => values.area) ?? [];
  expect(Math.max(...areas) - Math.min(...areas)).toBeLessThan(2);
  expect(Math.abs(areas[0] - Math.PI * 81)).toBeLessThan(12);
});
