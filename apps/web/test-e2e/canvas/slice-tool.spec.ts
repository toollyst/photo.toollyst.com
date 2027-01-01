import type { Page } from '@playwright/test';
import { drag, penOn, press, SIZE, undo } from '../design/pen';
import { call, start } from '../engine/agent';
import { expect, stubPaper, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { drawn } from '../retouch/retouch';
import { put } from '../screens/column';

/*
 * Slices drawn, moved, copied, sized, divided and named by hand, a layer
 * made an asset, and the files they are told to be before they are made
 * (docs/build/items/S-82.md).
 */

/** The folder the person picks: one of the page's own. */
const FOLDER = 'My slices';
// The folder's files are written for real: a browser that keeps none of its
// own on the disk ends as one is.
test.use({ diskProfile: true });

test.beforeEach(({ page }) =>
  page.addInitScript((name) => {
    Object.assign(window, {
      showDirectoryPicker: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(name, {
          create: true,
        }),
    });
  }, FOLDER),
);

/** The files of the folder, with how large each picture is. */
const written = (page: Page): Promise<[string, number, number][]> =>
  page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(name, { create: true });
    const files: [string, number, number][] = [];
    for await (const each of folder.values()) {
      const file = await (each as FileSystemFileHandle)
        .getFile()
        .catch(() => null);
      if (!file) continue;
      // Its bytes: a file written over as it is read has no address any more.
      const bytes = await file.arrayBuffer().catch(() => null);
      if (!bytes) continue;
      const type = file.name.endsWith('.svg') ? 'image/svg+xml' : file.type;
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([bytes], { type }));
      // One still being written isn't a picture yet.
      const isWhole = await image.decode().then(
        () => true,
        () => false,
      );
      if (!isWhole) continue;
      files.push([file.name, image.naturalWidth, image.naturalHeight]);
    }
    return files.sort(([a], [b]) => a.localeCompare(b));
  }, FOLDER);

type Slice = {
  id: string;
  name: string;
  of?: string;
  box?: { x: number; y: number; width: number; height: number };
};
const slicesOf = async (page: Page): Promise<Slice[]> => {
  const { layout } = (await call(page, 'get_photo', {
    photoId: null,
    detail: 'layers',
  })) as { layout?: { slices?: Slice[] } };
  return layout?.slices ?? [];
};
const boxes = async (page: Page) =>
  (await slicesOf(page)).map(({ box }) =>
    box ? [box.x, box.y, box.width, box.height] : null,
  );
const near = (a: readonly number[] | null, b: readonly number[], by = 3) => {
  for (const [i, n] of b.entries()) {
    expect(Math.abs((a?.[i] ?? Number.NaN) - n)).toBeLessThan(by);
  }
};

async function open(page: Page) {
  await stubPaper(page);
  await start(page);
  await penOn(page, null);
}
const take = async (page: Page) => {
  await page.keyboard.press('Shift+X');
  await expect(
    page.getByRole('button', { name: 'Slices on the photo' }),
  ).toBeVisible();
};
const row = (page: Page, at: number) =>
  ui(page).column.locator(`[data-slice-row="${at}"]`);

test('slices are drawn, moved, copied, sized and taken away, an undo each', async ({
  page,
}) => {
  await open(page);
  await take(page);
  const before = await undos(page);
  await drag(page, [
    [100, 100],
    [500, 400],
  ]);
  await expect.poll(async () => (await boxes(page)).length).toBe(1);
  near((await boxes(page))[0], [100, 100, 400, 300]);
  expect(await undos(page)).toBe(before + 1);

  await page.keyboard.down('Control');
  await drag(page, [
    [300, 250],
    [340, 270],
    [400, 300],
  ]);
  await page.keyboard.up('Control');
  near((await boxes(page))[0], [200, 150, 400, 300]);
  expect(await undos(page)).toBe(before + 2);

  // ⌥: a copy goes with the hand, one undo with the copying; it lands beside.
  await page.keyboard.down('Alt');
  await drag(page, [
    [400, 300],
    [500, 300],
    [803, 302],
  ]);
  await page.keyboard.up('Alt');
  await expect.poll(async () => (await boxes(page)).length).toBe(2);
  expect((await boxes(page))[1]).toEqual([
    ((await boxes(page))[0] as number[])[0] + 400,
    ((await boxes(page))[0] as number[])[1],
    400,
    300,
  ]);
  expect(await undos(page)).toBe(before + 3);

  // By its corner, and by its number.
  const corner = page.locator('[data-box-handle="slice 1 1"]');
  const at = await corner.boundingBox();
  if (!at) throw new Error('no corner');
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x - 60, at.y - 40, { steps: 4 });
  await page.mouse.up();
  const [, sized] = await boxes(page);
  expect(sized?.[2]).toBeLessThan(400);
  expect(await undos(page)).toBe(before + 4);
  const { column } = ui(page);
  const width = column.getByRole('textbox', { name: 'Width', exact: true });
  await width.fill('250');
  await width.press('Enter');
  expect((await boxes(page))[1]?.[2]).toBe(250);

  await page.getByRole('button', { name: 'Slices on the photo' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await boxes(page)).length).toBe(1);
  await undo(page);
  await expect.poll(async () => (await boxes(page)).length).toBe(2);
});

test('the photo and one of its slices are divided as the numbers are typed', async ({
  page,
}) => {
  await open(page);
  await take(page);
  const { column } = ui(page);
  await column
    .getByRole('button', { name: 'Divide in columns and rows' })
    .click();
  const set = async (name: string, value: string) => {
    const field = column.getByRole('textbox', { name, exact: true });
    await field.fill(value);
    await field.press('Enter');
  };
  const before = await undos(page);
  await set('Columns', '3');
  await set('Rows', '2');
  await expect.poll(async () => (await boxes(page)).length).toBe(6);
  expect(await undos(page)).toBe(before + 1);
  const [w, h] = SIZE;
  expect((await boxes(page))[5]).toEqual([(w / 3) * 2, h / 2, w / 3, h / 2]);
  // The second, in two: the others stay.
  await row(page, 2).click();
  await set('Columns', '2');
  await expect.poll(async () => (await boxes(page)).length).toBe(7);
  expect((await boxes(page))[1]).toEqual([w / 3, 0, w / 6, h / 2]);
  expect((await boxes(page))[2]).toEqual([w / 2, 0, w / 6, h / 2]);
});

test('a layer on its own: told, seen, sized and saved as told, only those picked', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:shape', {
    placement: {
      x: 100.4 / SIZE[0],
      y: 100.4 / SIZE[1],
      width: 120 / SIZE[0],
      height: 80 / SIZE[1],
      rotation: 0,
    },
    fill: '#ff0000',
  });
  await drawn(page);
  const { column } = ui(page);
  await take(page);
  await column.locator('[data-slice-asset]').click();
  await expect(row(page, 1)).toContainText('120 × 80');
  await expect(row(page, 1).locator('img')).toBeVisible();
  await drag(page, [
    [500, 500],
    [700, 600],
  ]);
  await expect(row(page, 2)).toBeVisible();

  // The iOS sizes for all; the asset as vectors too, once.
  await row(page, 1).click();
  await column.getByRole('combobox', { name: 'Sizes', exact: true }).click();
  await page.getByRole('option', { name: 'iOS 1× 2× 3×' }).click();
  await column.getByRole('switch', { name: 'Sizes of its own' }).click();
  await column.getByRole('combobox', { name: 'Format', exact: true }).click();
  await page.getByRole('option', { name: 'SVG' }).click();
  await column.getByRole('switch', { name: 'Just this large' }).click();
  await column
    .locator('[data-slice-room]')
    .getByRole('textbox', { name: 'Height' })
    .fill('120');
  await page.keyboard.press('Enter');
  await column.getByRole('button', { name: 'The files there will be' }).click();
  await expect(column.locator('[data-slice-files] li')).toHaveText([
    /\.svg120 × 120$/,
  ]);
  await column.getByRole('button', { name: 'Pick a folder…' }).click();
  await expect(column.locator('[data-export-folder]')).toHaveText(FOLDER);
  await column.getByRole('button', { name: 'Export 1 file' }).click();
  await expect.poll(() => written(page)).toHaveLength(1);
  const [[svg, ...size]] = await written(page);
  expect(svg).toMatch(/\.svg$/);
  expect(size).toEqual([120, 120]);

  // None in hand: all of them, each told by its name and size.
  await press(page, [950, 700]);
  const told = (
    await column.locator('[data-slice-files] li').allTextContents()
  ).map((text) => {
    const [, name, across, down] =
      /^(.+\.[a-z]+)(\d+) × (\d+)$/.exec(text) ?? [];
    return [name, Number(across), Number(down)] as const;
  });
  expect(told).toHaveLength(4);
  await expect(column.locator('[role="status"]')).toContainText(
    '1 file by these names',
  );
  await column.getByRole('button', { name: 'Export 4 files' }).click();
  await expect.poll(() => written(page)).toHaveLength(4);
  expect(await written(page)).toEqual(
    [...told].sort(([a], [b]) => a.localeCompare(b)),
  );
});

test('a layer’s menu makes it an asset, and the tool shows it', async ({
  page,
}) => {
  await open(page);
  await put(page, 'layer:text', { text: 'Hello' });
  await ui(page).layerRows.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Make a file of its own' }).click();
  await expect(row(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 1)).toContainText(/\d+ × \d+/);
  const [{ of, box }] = await slicesOf(page);
  expect(of).toBeTruthy();
  expect(box).toBeUndefined();
});
