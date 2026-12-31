import type { Page } from '@playwright/test';
import {
  callTool,
  expect,
  LONG_NAME,
  openWithPicker,
  pixelPng,
  settle,
  type TestFile,
  test,
  ui,
} from '../fixtures';
import { steps, toolIds } from '../screens/add-sheet';

/*
 * The open photos along the bottom of the editor (docs/build/items/S-01.md):
 * going between them with nothing lost and no frame that mixes two, and
 * closing them.
 */

const plain = (
  name: string,
  width: number,
  height: number,
  color: [number, number, number],
): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(width, height, () => color),
});
/** Told apart by shape and color. */
const three = () => [
  plain('red.png', 1500, 1000, [230, 20, 20]),
  plain('green.png', 1000, 1500, [20, 230, 20]),
  plain('blue.png', 1600, 900, [20, 20, 230]),
];

const auto = async (
  page: Page,
  name: string,
  args: Record<string, unknown>,
) => {
  const result = await callTool(page, name, args, 'auto');
  if (result.isError) throw new Error(result.text);
  return result;
};
const addShape = (page: Page, x: number) =>
  auto(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: { placement: { x, y: 0.1, width: 0.2, height: 0.2, rotation: 0 } },
    layerId: null,
  });

const strip = (page: Page) => page.locator('[data-strip]');
const thumb = (page: Page, name: string) =>
  strip(page).getByRole('button', { name, exact: true });
const title = (page: Page) =>
  page.locator('[data-column]').getByRole('heading', { level: 2 });
const named = (page: Page, name: string) =>
  expect(ui(page).stage.getByText(name, { exact: true })).toBeVisible();

async function go(page: Page, name: string) {
  await thumb(page, name).click();
  await expect(thumb(page, name)).toHaveAttribute('aria-current', 'true');
  await named(page, name);
}

test('going between open photos keeps what was selected and the zoom, and Back is Home', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, three());
  await named(page, 'blue.png');
  await expect(strip(page).getByRole('listitem')).toHaveCount(3);

  await go(page, 'red.png');
  await addShape(page, 0.1);
  await addShape(page, 0.6);
  const { stage } = ui(page);
  const photo = await stage.boundingBox();
  if (!photo) throw new Error('no photo');
  const at = (x: number) => ({ x: photo.width * x, y: photo.height * 0.2 });
  await stage.click({ position: at(0.2) });
  await stage.click({ position: at(0.7), modifiers: ['Shift'] });
  await expect(title(page)).toHaveText('2 selected');
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await settle(page);
  const zoomed = await stage.boundingBox();

  await go(page, 'green.png');
  await expect(title(page)).toHaveText('Photo');
  await addShape(page, 0.3);
  await go(page, 'blue.png');
  await go(page, 'red.png');
  await expect(title(page)).toHaveText('2 selected');
  await settle(page);
  expect(await stage.boundingBox()).toEqual(zoomed);
  // Both of them, as they were picked.
  await page.keyboard.press('Delete');
  await expect.poll(() => toolIds(page)).toEqual([]);

  await go(page, 'green.png');
  expect(await toolIds(page)).toEqual(['layer:shape']);
  await page.goBack();
  await expect(ui(page).home).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('no frame shows one photo’s picture in another’s box or under its name', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, three());
  // Each with something on: its picture comes from the worker.
  for (const name of ['red.png', 'green.png', 'blue.png']) {
    await go(page, name);
    await auto(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:adjust',
      values: { brightness: 2 },
      layerId: null,
    });
    await expect(page.locator('[data-stage][aria-busy="false"]')).toBeVisible();
  }
  await settle(page);
  const seen = await page.evaluate(async () => {
    const order = ['red.png', 'green.png', 'blue.png'];
    const shape = [1.5, 1 / 1.5, 16 / 9];
    const reading = new OffscreenCanvas(1, 1).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    const button = (name: string) =>
      document.querySelector<HTMLElement>(
        `[data-strip] [data-open-photo][aria-label="${name}"]`,
      );
    const frames: string[] = [];
    const wrong: string[] = [];
    const look = () => {
      const stage = [...document.querySelectorAll('[data-stage]')].find(
        (each) => each.checkVisibility({ visibilityProperty: true }),
      );
      const pictures = [
        ...(stage?.querySelectorAll<HTMLCanvasElement | HTMLImageElement>(
          'canvas, img',
        ) ?? []),
      ].filter((each) => each.width > 8);
      const box = pictures[0]?.getBoundingClientRect();
      const ratio = box ? box.width / box.height : 0;
      const inBox = shape.findIndex((each) => Math.abs(each - ratio) < 0.02);
      // What the person sees in the middle: the topmost that has drawn.
      let color = -1;
      for (const each of pictures) {
        reading.clearRect(0, 0, 1, 1);
        reading.drawImage(each, 0, 0, 1, 1);
        const [r, g, b, a] = reading.getImageData(0, 0, 1, 1).data;
        if (a > 200) color = [r, g, b].indexOf(Math.max(r, g, b));
      }
      const label = stage?.querySelector('section p span')?.textContent ?? '';
      const now = `${order[color]} in ${order[inBox]} as ${label}`;
      if (frames.at(-1) !== now) frames.push(now);
      if (order[color] !== label || order[inBox] !== label) wrong.push(now);
    };
    const frame = () =>
      new Promise<void>((next) =>
        requestAnimationFrame(() => {
          look();
          next();
        }),
      );
    // Slowly, then before the last has come.
    for (const wait of [30, 30, 30, 1, 2, 1, 1, 3, 40]) {
      const from = order.indexOf(
        document
          .querySelector('[data-open-photo][aria-current]')
          ?.getAttribute('aria-label') ?? '',
      );
      button(order[(from + 1) % 3])?.click();
      for (let i = 0; i < wait; i++) await frame();
    }
    return { frames, wrong };
  });
  expect(seen.wrong).toEqual([]);
  expect(new Set(seen.frames).size).toBe(3);
});

test('a photo closed leaves the row and the counts, not the photo that uses it', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, three());
  const { data } = await callTool(page, 'list_photos', {}, 'ask');
  const red = (data.photos as { photoId: string; name: string }[]).find(
    ({ name }) => name === 'red.png',
  );
  await go(page, 'blue.png');
  await auto(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:image',
    values: {
      photos: [red?.photoId],
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    },
    layerId: null,
  });
  const middle = async () => {
    const result = await callTool(
      page,
      'sample',
      {
        photoId: null,
        points: [{ x: 0.5, y: 0.5 }],
        size: null,
        region: null,
        upTo: null,
      },
      'ask',
    );
    return result.text;
  };
  await expect(page.locator('[data-stage][aria-busy="false"]')).toBeVisible();
  const before = await middle();

  await thumb(page, 'red.png').hover();
  await strip(page).getByRole('button', { name: 'Close red.png' }).click();
  await expect(strip(page).getByRole('listitem')).toHaveCount(2);
  await named(page, 'blue.png');
  expect(await middle()).toBe(before);
  expect((await steps(page)).length).toBeGreaterThan(0);

  // The one that shows: the one before it, being the last.
  await thumb(page, 'blue.png').hover();
  await strip(page).getByRole('button', { name: 'Close blue.png' }).click();
  await named(page, 'green.png');
  // One alone has no row.
  await expect(strip(page)).toHaveCount(0);
  await page.goBack();
  await expect(ui(page).home).toBeVisible();
});

test('closing asks first when its edits would be found nowhere', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('toollyst:works', 'off'));
  await page.goto('/');
  await openWithPicker(page, three());
  await named(page, 'blue.png');
  await addShape(page, 0.1);
  const close = async () => {
    await thumb(page, 'blue.png').hover();
    await strip(page).getByRole('button', { name: 'Close blue.png' }).click();
  };
  await close();
  await page.getByRole('button', { name: 'Stay' }).click();
  await expect(strip(page).getByRole('listitem')).toHaveCount(3);
  await named(page, 'blue.png');
  await close();
  await page.getByRole('button', { name: 'Leave anyway' }).click();
  await expect(strip(page).getByRole('listitem')).toHaveCount(2);
});

test('the row folds and stays folded, and a low window shows it when asked', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    ...three().slice(0, 2),
    { ...three()[2], name: LONG_NAME },
  ]);
  const { stage } = ui(page);
  await settle(page);
  const open = await stage.boundingBox();
  // 72 px less for the photo, and nothing over it.
  await strip(page)
    .getByRole('button', { name: 'Hide the open photos' })
    .click();
  await expect(strip(page)).toHaveCount(0);
  await settle(page);
  expect((await stage.boundingBox())?.height).toBeGreaterThanOrEqual(
    open?.height ?? 0,
  );
  const count = page.getByRole('button', { name: 'Open photos, 3/3' });
  await count.click();
  await expect(strip(page)).toBeVisible();
  await settle(page);
  expect(await stage.boundingBox()).toEqual(open);

  await page.setViewportSize({ width: 1280, height: 600 });
  await expect(strip(page)).toHaveCount(0);
  await settle(page);
  const low = await stage.boundingBox();
  await count.click();
  const list = page.getByRole('list', { name: 'Open photos' });
  await list.getByRole('button', { name: 'red.png', exact: true }).click();
  await expect(list).toHaveCount(0);
  await named(page, 'red.png');
  await expect(
    page.getByRole('button', { name: 'Open photos, 1/3' }),
  ).toBeVisible();
  expect(low).not.toBeNull();
});
