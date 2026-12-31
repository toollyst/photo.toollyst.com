import { makePng } from '@photo/test-assets';
import type { Page } from '@playwright/test';
import { rgb, share } from '../design/paint-bucket';
import { penOn, spot, undo } from '../design/pen';
import { addLayer, call, colorsAt, start } from '../engine/agent';
import { expect, settle, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { retouched } from '../retouch/retouch';

/*
 * What is between two things, things on a line, and another picture in a
 * layer's place: each made, then changed (docs/build/items/S-56.md).
 */

const [RED, BLUE, BARE] = ['#e02020', '#2040e0', '#8899aa'];

/** A layer at a box of the photo's pixels (1200 × 800). */
const put = async (
  page: Page,
  toolId: string,
  [x, y, w, h]: [number, number, number, number],
  values: Record<string, unknown>,
) =>
  String(
    (
      await addLayer(page, toolId, {
        strokeWidth: 0,
        placement: {
          x: x / 1200,
          y: y / 800,
          width: w / 1200,
          height: h / 800,
          rotation: 0,
        },
        ...values,
      })
    ).stepId,
  );
const box = (page: Page, at: [number, number], fill: string) =>
  put(page, 'layer:shape', [at[0] - 20, at[1] - 20, 40, 40], {
    shape: 'rect',
    fill,
  });
/** A straight line across at `y`, from 100 to 1100. */
const line = (page: Page, y: number) =>
  put(page, 'layer:path', [100, y - 10, 1000, 20], {
    path: [
      {
        closed: false,
        points: [
          { x: 0, y: 0.5 },
          { x: 1, y: 0.5 },
        ],
      },
    ],
    fill: 'transparent',
    stroke: BLUE,
    strokeWidth: 0.25,
  });

async function select(page: Page, id: string) {
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
}
/** Several picked on the photo, by a place of each. */
async function pick(page: Page, ...places: [number, number][]) {
  for (const [i, place] of places.entries()) {
    const [x, y] = await spot(page, place);
    if (i) await page.keyboard.down('Shift');
    await page.mouse.click(x, y);
    if (i) await page.keyboard.up('Shift');
  }
}

const at = (page: Page, places: readonly [number, number][]) =>
  colorsAt(page, share(places));
const feature = (page: Page, id: string) =>
  ui(page).column.locator(`[data-feature="${id}"]`);
const part = (page: Page, name: string) =>
  ui(page).column.getByRole('region', { name, exact: true });
/** How many shapes there are. */
const shapes = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'shape').length;

/** Types a value of the part. */
async function type(page: Page, name: string, value: string) {
  const field = ui(page).column.getByRole('spinbutton', { name });
  await field.fill(value);
  await field.press('Enter');
}

test('steps between two shapes: so many, one every so far, along a line and round, and only the two again', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  await box(page, [200, 200], RED);
  await box(page, [1000, 200], RED);
  await line(page, 600);
  await pick(page, [200, 200], [1000, 200]);
  await feature(page, 'live-blend').click();
  // The values of the two have a group called that too.
  const blend = ui(page).column.locator(
    'section[aria-label="Blend"]:not([data-setting-group])',
  );
  await expect(blend).toBeVisible();
  await blend.locator('[data-way="steps"]').click();
  await type(page, 'Between them', '3');
  await expect.poll(() => shapes(page)).toBe(5);
  await expect
    .poll(() =>
      at(page, [
        [400, 200],
        [500, 200],
        [600, 200],
        [800, 200],
      ]),
    )
    .toEqual([RED, BARE, RED, RED].map(rgb));
  // One every 200 px: three; every 100: seven.
  await blend.locator('[data-way="distance"]').click();
  await type(page, 'One every', '12.5');
  await expect.poll(() => shapes(page)).toBe(9);

  // Along the line, from its one end to its other.
  await blend.locator('[data-way="steps"]').click();
  await type(page, 'Between them', '3');
  await blend.getByRole('combobox').selectOption({ label: 'Path' });
  await expect
    .poll(() =>
      at(page, [
        [350, 610],
        [600, 610],
        [850, 610],
        [600, 200],
      ]),
    )
    .toEqual([RED, RED, RED, BARE].map(rgb));
  const before = await undos(page);
  await blend.locator('[data-blend="release"]').click();
  await expect(blend).toBeHidden();
  await expect.poll(() => shapes(page)).toBe(2);
  expect(await undos(page)).toBe(before + 1);
  await undo(page);
  await expect(blend).toBeVisible();
  await expect.poll(() => shapes(page)).toBe(5);
  await blend.locator('[data-blend="expand"]').click();
  await expect(blend).toBeHidden();
  expect(await shapes(page)).toBe(5);
});

test('things on a line, evenly: where the first is, how each sits on it, and let go of', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  const first = await box(page, [200, 100], RED);
  await box(page, [240, 200], RED);
  await box(page, [280, 300], RED);
  await line(page, 600);
  await pick(page, [600, 600], [200, 100], [240, 200], [280, 300]);
  await feature(page, 'objects-on-path').click();
  const on = part(page, 'On a line');
  await expect(on).toBeVisible();
  await expect
    .poll(() =>
      at(page, [
        [100, 610],
        [600, 610],
        [1090, 610],
        [350, 585],
      ]),
    )
    .toEqual([RED, RED, RED, BARE].map(rgb));
  // Any of them, or the line, says it, and it is changed from there.
  await select(page, first);
  await expect(on).toBeVisible();
  await type(page, 'Starts at', '50');
  await expect
    .poll(() =>
      at(page, [
        [100, 590],
        [600, 590],
        [850, 590],
      ] as const),
    )
    .toEqual([BARE, RED, RED].map(rgb));
  await on.locator('[data-way="bottom"]').click();
  await expect
    .poll(() =>
      at(page, [
        [600, 565],
        [600, 612],
      ] as const),
    )
    .toEqual([RED, BARE].map(rgb));
  await on.locator('[data-off-path]').click();
  await expect(on).toBeHidden();
});

test('another picture in a layer’s place, as large and where it was', async ({
  page,
}) => {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
  await box(page, [600, 400], RED);
  await pick(page, [600, 400]);
  await feature(page, 'rasterize').click();
  await expect
    .poll(async () => (await retouched(page)).at(-1)?.kind)
    .toBe('bitmap');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    feature(page, 'replace-contents').click(),
  ]);
  await chooser.setFiles({
    name: 'other.png',
    mimeType: 'image/png',
    buffer: makePng(80, 80, { color: rgb(BLUE), stripe: false }),
  });
  await expect
    .poll(() =>
      at(page, [
        [600, 400],
        [500, 400],
      ] as const),
    )
    .toEqual([BLUE, BARE].map(rgb));
});
