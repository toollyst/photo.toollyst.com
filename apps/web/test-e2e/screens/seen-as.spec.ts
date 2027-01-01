import type { Page } from '@playwright/test';
import { addLayer, call, newCanvas, start } from '../engine/agent';
import { expect, expectNoCutText, settle, test, ui } from '../fixtures';
import { steps } from './add-sheet';

/*
 * Other ways to see the photo while it is worked on, and views kept to come
 * back to (docs/build/items/N-22.md): none is an edit, and a file saved
 * meanwhile is the one it always was.
 */

const bar = (page: Page) => page.locator('[data-seen-bar]');
const box = (x: number, y: number, size: number) => ({
  placement: { x, y, width: size, height: size * 1.5, rotation: 0 },
});

/** A white canvas with a red square on the left and a blue one on the right; their ids. */
async function two(page: Page, path = '/') {
  await start(page, path);
  const photoId = await newCanvas(page, 900, 600, '#ffffff', 'Two');
  const { stepId: red } = await addLayer(page, 'layer:shape', {
    fill: '#ff0000',
    ...box(0.1, 0.3, 0.2),
  });
  const { stepId: blue } = await addLayer(page, 'layer:shape', {
    fill: '#0000ff',
    ...box(0.6, 0.3, 0.2),
  });
  await settle(page);
  return { photoId, red: red as string, blue: blue as string };
}

const press = async (page: Page, x: number, y: number) => {
  const photo = await ui(page).stage.boundingBox();
  if (!photo) throw new Error('no photo');
  await ui(page).stage.click({
    position: { x: x * photo.width, y: y * photo.height },
  });
};

/** The colors drawn in place of the photo at places (0–1) of it. */
const groundAt = (page: Page, ground: string, places: [number, number][]) =>
  page
    .locator(`[${ground}] canvas`)
    .evaluate(
      (canvas: HTMLCanvasElement, places) =>
        places.map(([x, y]) => [
          ...(canvas
            .getContext('2d')
            ?.getImageData(
              Math.floor(x * canvas.width),
              Math.floor(y * canvas.height),
              1,
              1,
            ).data ?? []),
        ]),
      places,
    );

/** The document's own settings, as an agent sets them. */
const settings = (page: Page, photoId: string, settings: object) =>
  call(page, 'guides', {
    photoId,
    action: 'settings',
    guides: null,
    layout: null,
    ids: null,
    grid: null,
    settings,
    perspective: null,
  });

test('only what is selected: by itself, over the photo, worked on as it is, and the rest again', async ({
  page,
}) => {
  await two(page);
  // Nothing is selected: it says so, and nothing changes.
  await press(page, 0.5, 0.1);
  await page.keyboard.press('Alt+i');
  await expect(page.getByText('Select a layer first.')).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await press(page, 0.2, 0.45);
  const before = await steps(page);
  await page.keyboard.press('Alt+i');
  await expect(bar(page)).toContainText('Only Shape');
  const at = () =>
    groundAt(page, 'data-only-ground', [
      [0.2, 0.45],
      [0.7, 0.45],
      [0.5, 0.1],
    ]);
  await expect.poll(at).toEqual([
    [255, 0, 0, 255],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  // What isn't seen isn't there to be pressed.
  await press(page, 0.7, 0.45);
  await expect(ui(page).column.getByRole('heading', { level: 2 })).toHaveText(
    'Photo',
  );
  await press(page, 0.2, 0.45);
  // Over the photo.
  await bar(page).getByRole('button', { name: 'Over the photo' }).click();
  await expect.poll(at).toEqual([
    [255, 0, 0, 255],
    [255, 255, 255, 255],
    [255, 255, 255, 255],
  ]);
  expect(await steps(page)).toEqual(before);
  // Moved, it is seen where it goes.
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(async () => (await at())[0]).toEqual([255, 0, 0, 255]);
  await page.keyboard.press('Escape');
  await expect(bar(page)).toHaveCount(0);
});

test('lines only: each layer’s own, its letters too, and what is dragged goes', async ({
  page,
}) => {
  const { red } = await two(page);
  const { stepId: text } = await addLayer(page, 'layer:text', {
    text: 'Hi',
    font: 'g:Inter',
    position: 'free',
    ...box(0.3, 0.05, 0.1),
  });
  await settle(page);
  await page.keyboard.press('Alt+o');
  const lines = page.locator('[data-lines-ground] path');
  await expect(lines).toHaveCount(3);
  const lineOf = (id: string) =>
    page.locator(`[data-lines-ground] path[data-line-of="${id}"]`);
  // Letters have more to them than a box crossed.
  await expect
    .poll(
      async () =>
        (await lineOf(text as string).getAttribute('d'))?.split('M').length,
    )
    .toBeGreaterThan(2);
  const was = await lineOf(red).getAttribute('d');
  await press(page, 0.2, 0.45);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => lineOf(red).getAttribute('d')).not.toBe(was);
  await page.keyboard.press('Alt+o');
  await expect(lines).toHaveCount(0);
});

test('as the pixels of a smaller file, at the size typed; fitted to whole pixels from the menu', async ({
  page,
}) => {
  const { photoId, red } = await two(page);
  await page.keyboard.press('Alt+p');
  const ground = page.locator('[data-pixels-ground]');
  await bar(page).getByRole('textbox').fill('90');
  await page.keyboard.press('Enter');
  await expect(ground).toHaveAttribute('data-pixels-ground', '90');
  expect(
    await ground
      .locator('canvas')
      .evaluate((canvas) => getComputedStyle(canvas).imageRendering),
  ).toBe('pixelated');
  await call(page, 'transform', {
    photoId,
    ids: [red],
    to: null,
    by: [0.0004, 0],
    scale: null,
    rotate: null,
  });
  await press(page, 0.2, 0.45);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('fit to pixels');
  await page.keyboard.press('Enter');
  const [square] = (await steps(page)) as {
    values: { placement: { x: number } };
  }[];
  expect(Math.round(square.values.placement.x * 900 * 1e6) / 1e6).toBe(90);
});

test('only what is inside the cut: the bleed of a page is gone from the stage, and its guides', async ({
  page,
}) => {
  const { photoId } = await two(page);
  const run = async (words: string) => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type(words);
  };
  await run('inside the cut');
  await expect(page.getByRole('option').first()).toContainText(
    'nothing is cut',
  );
  await page.keyboard.press('Escape');
  await settings(page, photoId, { bleed: 30 });
  await run('inside the cut');
  await page.keyboard.press('Enter');
  const cover = page.locator('[data-inside-cover]');
  await expect(cover).toHaveAttribute('viewBox', '0 0 900 600');
  await expect(cover.locator('path')).toHaveAttribute('d', /M30 30h840v540/);
  await bar(page).getByRole('button').last().click();
  await expect(cover).toHaveCount(0);
});

test('a view kept, named and looked at again, after the photo is opened again too', async ({
  page,
}) => {
  await two(page);
  const { stage } = ui(page);
  await page.keyboard.press('ControlOrMeta+1');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+=');
  const close = await stage.boundingBox();
  const open = () =>
    page.getByRole('button', { name: 'Ways to see the photo' }).click();
  await open();
  await page.getByRole('button', { name: 'Keep this view' }).click();
  await page.getByRole('button', { name: 'Rename View 1' }).click();
  await page.keyboard.type('The red square, close, to see its edge again');
  await page.keyboard.press('Enter');
  await expectNoCutText(page, 'the views');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+0');
  expect(await stage.boundingBox()).not.toEqual(close);
  await page.waitForTimeout(600);
  await page.reload();
  await settle(page);
  await open();
  await page.getByRole('button', { name: /^The red square/ }).click();
  await expect.poll(() => stage.boundingBox()).toEqual(close);
  // By its name too.
  await page.keyboard.press('ControlOrMeta+0');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('red square');
  await page.keyboard.press('Enter');
  await expect.poll(() => stage.boundingBox()).toEqual(close);
});

test('as large as it prints: the screen is measured with a card once, then known', async ({
  page,
}) => {
  const { photoId } = await two(page);
  await settings(page, photoId, { ppi: 300 });
  const ask = async () => {
    await page.getByRole('button', { name: 'Ways to see the photo' }).click();
    await page.getByRole('button', { name: 'As large as it prints' }).click();
  };
  await ask();
  const dialog = page.getByRole('dialog', {
    name: 'How large is this screen?',
  });
  await dialog.getByRole('slider').press('ArrowRight');
  // As large as it stays, once the dialog is open.
  const drawn = dialog.locator('[data-card]');
  await drawn.evaluate((card) =>
    Promise.all(
      (card.closest('[role=dialog]') ?? card)
        .getAnimations({ subtree: true })
        .map((each) => each.finished),
    ),
  );
  const card = await drawn.boundingBox();
  await dialog.getByRole('button', { name: /as large as the card/ }).click();
  await expect(dialog).toHaveCount(0);
  // 900 pixels at 300 an inch are three inches; a card is 85.6 mm.
  const wide = ((card?.width ?? 0) * 25.4 * 3) / 85.6;
  const { stage } = ui(page);
  await expect
    .poll(async () =>
      Math.abs(((await stage.boundingBox())?.width ?? 0) - wide),
    )
    .toBeLessThan(1.5);
  await page.keyboard.press('ControlOrMeta+0');
  await ask();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () =>
      Math.abs(((await stage.boundingBox())?.width ?? 0) - wide),
    )
    .toBeLessThan(1.5);
});
