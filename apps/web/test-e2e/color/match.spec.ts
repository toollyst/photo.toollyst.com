import type { Page } from '@playwright/test';
import {
  call,
  colorsAt,
  exported,
  near,
  openImage,
  type Point,
  photos,
  setValues,
} from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  pixelPng,
  settle,
  type TestFile,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { openAdd, steps } from '../screens/add-sheet';
import { put } from '../screens/column';
import { open, press, undoOnce } from './develop';
import { shownAt } from './histogram';

/*
 * Match color (docs/build/items/S-13.md, "완료 기준"): whose colors, by the
 * open photos' pictures; from which part of it, measured where; alone, the
 * cast off; and a photo it was closed or brought back with stays matched.
 */

type Rgb = [number, number, number];
const [W, H] = [360, 240];
/** One color over another, a little uneven as a photo is. */
const twoTone = (name: string, top: Rgb, bottom: Rgb): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(W, H, (x, y) => {
    const shift = ((x + y) % 5) - 2;
    return (y < H / 2 ? top : bottom).map((v) => v + shift) as Rgb;
  }),
});
const MINE = twoTone('mine.png', [110, 140, 190], [190, 140, 100]);
const REFERENCE = twoTone('reference.png', [60, 90, 170], [220, 130, 50]);
const TOP: Point = [0.5, 0.2];
const BOTTOM: Point = [0.5, 0.8];

const part = (page: Page) => ui(page).column.locator('[data-match]');
const match = async (page: Page) =>
  (await steps(page)).find(({ toolId }) => toolId === 'layer:match');
const valueAt = async (page: Page, key: string) =>
  (await match(page))?.values?.[key];

/** Adds it from the sheet. */
async function add(page: Page) {
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Adjustments' }).click();
  await sheet.getByRole('button', { name: 'Match color', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(part(page)).toBeVisible();
}

/** Drags a side of a frame (its lower or upper edge) to a height of its picture, 0–1. */
async function dragEdge(
  page: Page,
  frame: ReturnType<Page['locator']>,
  edge: 'top' | 'bottom',
  to: number,
  { up = true } = {},
) {
  await frame.scrollIntoViewIfNeeded();
  const picture = await frame.locator('..').boundingBox();
  const box = await frame.boundingBox();
  if (!picture || !box) throw new Error('not laid out');
  const x = box.x + box.width / 2;
  await page.mouse.move(x, edge === 'top' ? box.y : box.y + box.height);
  await page.mouse.down();
  await page.mouse.move(x, picture.y + picture.height * to, { steps: 5 });
  if (up) await page.mouse.up();
}

const onReference = (page: Page) =>
  part(page).getByRole('button', { name: /^Reference area/ });
const onPhoto = (page: Page) =>
  ui(page).stage.getByRole('button', { name: /^Match color frame/ });

test('takes the colors of the part framed on the reference for the part framed here, the photo following as it is dragged', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  const [reference] = [await openImage(page, REFERENCE)];
  await openImage(page, MINE);
  await add(page);
  // The other open photo from the start, by its picture and its name.
  expect(await valueAt(page, 'photos')).toEqual([reference]);
  const choice = part(page).getByRole('button', { name: 'reference.png' });
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  const { stepId } = (await match(page)) ?? {};
  await setValues(page, stepId ?? '', { light: 100, keepWhites: false });

  const before = await shownAt(page, [TOP]);
  await dragEdge(page, onReference(page), 'bottom', 0.45);
  await dragEdge(page, onPhoto(page), 'bottom', 0.45, { up: false });
  // Still held: the stage is the matched photo, not the one that comes in.
  await expect
    .poll(async () => near((await shownAt(page, [TOP]))[0], [60, 90, 170], 14))
    .toBe(true);
  expect(near(before[0], [60, 90, 170], 8)).toBe(false);
  await page.mouse.up();
  await expect
    .poll(async () => near((await colorsAt(page, [TOP]))[0], [60, 90, 170], 8))
    .toBe(true);

  // One drag, one undo.
  await undoOnce(page);
  await expect.poll(() => valueAt(page, 'area')).toBeUndefined();
  expect(await valueAt(page, 'referenceArea')).toBeDefined();
  await press(page, 'ControlOrMeta+Shift+z');
  await expect.poll(() => valueAt(page, 'area')).toBeDefined();

  // The whole of both again, then the lower parts.
  await part(page)
    .getByRole('button', { name: 'Take them from the whole reference' })
    .click();
  await part(page)
    .getByRole('button', { name: 'Measure the whole of this photo' })
    .click();
  await expect.poll(() => valueAt(page, 'area')).toBeUndefined();
  expect(await valueAt(page, 'referenceArea')).toBeUndefined();
  await dragEdge(page, onReference(page), 'top', 0.55);
  await dragEdge(page, onPhoto(page), 'top', 0.55);
  await expect
    .poll(async () =>
      near((await colorsAt(page, [BOTTOM]))[0], [220, 130, 50], 8),
    )
    .toBe(true);
  // By the keys too.
  const area = JSON.stringify(await valueAt(page, 'referenceArea'));
  await onReference(page).press('ArrowUp');
  await expect
    .poll(async () => JSON.stringify(await valueAt(page, 'referenceArea')))
    .not.toBe(area);
});

test('alone it takes the cast off; a photo opened there is its reference, this one still in front', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  // One there was, closed in the strip.
  await openImage(page, twoTone('closed.png', [200, 20, 20], [180, 30, 30]));
  await openImage(page, twoTone('gray.png', [118, 128, 146], [98, 108, 126]));
  await page
    .getByRole('navigation', { name: 'Open photos' })
    .getByRole('button', { name: 'Close closed.png' })
    .click();
  await add(page);
  expect((await match(page))?.values).toEqual({ neutralize: true });
  await expect(part(page).getByRole('button', { name: /\.png$/ })).toHaveCount(
    0,
  );
  await expect
    .poll(async () => {
      const [gray] = await colorsAt(page, [TOP]);
      return Math.max(...gray) - Math.min(...gray);
    })
    .toBeLessThanOrEqual(4);

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    part(page).getByRole('button', { name: 'Open a photo' }).click(),
  ]);
  await chooser.setFiles([
    twoTone('reference.png', [60, 90, 170], [50, 80, 160]),
  ]);
  await expect(
    part(page).getByRole('button', { name: 'reference.png' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(ui(page).topBar.getByRole('heading')).toHaveText('gray.png');
  await expect(
    page
      .getByRole('navigation', { name: 'Open photos' })
      .getByRole('button', { name: 'reference.png', exact: true }),
  ).toBeVisible();
  // It stood in for one: off with the first, in the same undo.
  expect(await valueAt(page, 'neutralize')).toBeUndefined();
  const [top] = await colorsAt(page, [TOP]);
  expect(top[2] - top[0]).toBeGreaterThan(30);
  await undoOnce(page);
  await expect
    .poll(async () => (await match(page))?.values)
    .toEqual({ neutralize: true });
});

test.describe('on a disk', () => {
  // A private window's room follows the machine's memory: on a small one it
  // is less than the system keeps free, and no project file opens.
  test.use({ diskProfile: true });

  test('a reference closed, or read by the reference, or opened from a project, leaves the colors as they were', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/');
    // Three to two, two to one.
    const first = await openImage(page, REFERENCE);
    const second = await openImage(
      page,
      twoTone('second.png', [120, 120, 120], [90, 90, 90]),
    );
    await put(page, 'layer:match', { photos: [first], light: 100 });
    const third = await openImage(page, MINE);
    await put(page, 'layer:match', { photos: [second], light: 100 });
    const places = [TOP, BOTTOM];
    const matched = await colorsAt(page, places, third);
    await call(page, 'close_photo', { photoId: second });
    await call(page, 'close_photo', { photoId: first });
    const tabs = page.getByRole('navigation', { name: 'Open photos' });
    await expect(tabs).toHaveCount(0);
    expect(await colorsAt(page, places, third)).toEqual(matched);
    // Still said to be the one, though its place in the strip is closed.
    await expect(
      part(page).getByRole('button', { name: 'second.png' }),
    ).toHaveAttribute('aria-pressed', 'true');

    // One more photo is the one "Another open photo" puts on, not these.
    await openImage(page, twoTone('seen.png', [10, 200, 10], [10, 200, 10]));
    await call(page, 'show', { what: 'photo', photoId: third });
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Images' }).click();
    await sheet.getByRole('button', { name: 'Another open photo' }).click();
    const seen = (await photos(page)).find(({ name }) => name === 'seen.png');
    await expect
      .poll(
        async () =>
          (await steps(page)).find(({ toolId }) => toolId === 'layer:image')
            ?.values?.photos,
      )
      .toEqual([seen?.photoId]);
    await undoOnce(page);

    const project = await exported(page, { photoId: third, format: 'project' });
    await page.goto('/');
    await open(page, {
      name: 'mine.toollyst',
      mimeType: 'application/zip',
      buffer: project.bytes,
    });
    await expect(ui(page).topBar.getByRole('heading')).toHaveText('mine.png');
    await expect
      .poll(async () => {
        const [top, bottom] = await colorsAt(page, places);
        return near(top, matched[0], 1) && near(bottom, matched[1], 1);
      })
      .toBe(true);
  });
});

test('a reference that is gone is said where the layer is, in the export and to an agent, and another picked mends it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openImage(page, REFERENCE);
  await openImage(page, MINE);
  await put(page, 'layer:match', { photos: ['gone'], light: 100 });
  await expect(part(page).getByRole('status')).toContainText(
    'The reference photo can’t be found.',
  );
  await expect(
    ui(page).layers.getByRole('button', {
      name: 'Match color couldn’t be drawn: see why',
    }),
  ).toBeVisible();
  const { failed } = await call(page, 'get_photo', {
    photoId: null,
    detail: null,
  });
  expect(failed).toMatchObject([
    { error: 'The reference photo can’t be found.' },
  ]);
  // Export says so before a file is made.
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByText(/Match color/)
      .first(),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await part(page).getByRole('button', { name: 'reference.png' }).click();
  await expect(part(page).getByRole('status')).toHaveCount(0);
  await expect
    .poll(async () => {
      const [top] = await colorsAt(page, [TOP]);
      return top[2] - top[0];
    })
    .toBeGreaterThan(90);
});

for (const width of [280, 480]) {
  test(`with long names nothing is cut or pokes out, the column ${width} px wide`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto('/ko');
    await page.evaluate((width) => {
      localStorage.setItem('toollyst:column', JSON.stringify({ width }));
    }, width);
    await page.goto('/ko');
    await openImage(page, { ...REFERENCE, name: LONG_NAME });
    await openImage(page, MINE);
    await put(page, 'layer:match');
    await expect(part(page).locator('[data-reference-frame]')).toBeVisible();
    await settle(page);
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, `${width}`);
    expect(await wrappedLabels(page)).toEqual([]);
  });
}
