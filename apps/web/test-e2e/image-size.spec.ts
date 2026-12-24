import { keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';
import { openAdd, toolIds } from './add-sheet';
import {
  addLayer,
  call,
  colorsAt,
  keepModels,
  newCanvas,
  openImage,
  photoOf,
} from './engine/agent';
import { standInSubjectModel } from './engine/subject-model';
import {
  bringUpscaleModel,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  pixelPng,
  settle,
  solidPhoto,
  stubColorizeModel,
  stubUpscaleModel,
  type TestFile,
  test,
  ui,
  wrappedLabels,
} from './fixtures';
import {
  checked,
  modelsAsked,
  openImageSize,
  sizeDialog,
  sizeSteps,
} from './image-size';

/*
 * Image size, Colorize and the product photo frame (S-34), from the Add
 * sheet: the size a person sets is the size that comes out, made by the
 * resize or the model, and set again or taken back any time.
 */

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

test.describe('over a photo', () => {
  test.beforeEach(async ({ page }) => {
    await stubUpscaleModel(page);
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 640, 400)]);
  });

  test('pixels and a percentage make that size without the model; AI makes 2× and 3×', async ({
    page,
  }) => {
    const asked = await modelsAsked(page);
    let form = await openImageSize(page);
    await expect(form.width).toHaveValue('640');
    await expect(form.height).toHaveValue('400');
    await expect(form.scale).toHaveValue('100');
    await expect(form.apply).toBeDisabled();
    await expect(form.ai).toBeDisabled();
    await form.width.fill('1000');
    await expect(form.height).toHaveValue('625');
    await expect(form.scale).toHaveValue('156.25');
    await expect(form.result).toHaveText('640×400 becomes 1000×625');
    await form.apply.click();
    await expect(form.dialog).toBeHidden();
    expect((await checked(page)).size).toEqual({ width: 1000, height: 625 });

    // Opened again: as it was set, and a percentage is of the original.
    form = await openImageSize(page);
    await expect(form.width).toHaveValue('1000');
    await form.scale.fill('50');
    await form.scale.press('Enter');
    await expect(form.dialog).toBeHidden();
    expect((await checked(page)).size).toEqual({ width: 320, height: 200 });
    expect(asked.count).toBe(0);

    for (const [scale, width, height] of [
      ['200', 1280, 800],
      ['300', 1920, 1200],
    ] as const) {
      form = await openImageSize(page);
      await form.scale.fill(scale);
      await form.ai.click();
      await expect(form.result).toHaveText(
        `640×400 becomes ${width}×${height}`,
      );
      await form.apply.click();
      await expect(form.dialog).toBeHidden();
      expect((await checked(page)).size).toEqual({ width, height });
      expect((await sizeSteps(page))[0].toolId).toBe('layer:upscale');
    }
    expect(asked.count).toBeGreaterThan(0);
    form = await openImageSize(page);
    await expect(form.scale).toHaveValue('300');
    await expect(form.ai).toHaveAttribute('aria-pressed', 'true');
    // Its original size: nothing left of it.
    await form.dialog.getByRole('button', { name: 'Original size' }).click();
    await form.apply.click();
    await expect(form.dialog).toBeHidden();
    expect(await sizeSteps(page)).toEqual([]);
  });

  test('a paper says the check’s dpi and how much larger is enough; alone it changes only the resolution', async ({
    page,
  }) => {
    let form = await openImageSize(page);
    await form.paper.selectOption('A6');
    // 400 px across 10.5 cm.
    const before = await checked(page, 'a6');
    await expect(form.print).toHaveText(`${before.print?.dpi} dpi · Low`);
    await form.apply.click();
    await expect(form.dialog).toBeHidden();
    expect((await checked(page)).size).toEqual({ width: 640, height: 400 });
    expect(await sizeSteps(page)).toEqual([]);
    const layout = async () =>
      ((await photoOf(page)).layout as { ppi?: number } | undefined)?.ppi;
    expect(await layout()).toBe(before.print?.dpi);

    form = await openImageSize(page);
    await form.paper.selectOption('A6');
    await form.enlarge.click();
    await expect(form.ai).toHaveAttribute('aria-pressed', 'true');
    await expect(form.scale).toHaveValue('400');
    const said = await form.print.innerText();
    await form.apply.click();
    await expect(form.dialog).toBeHidden();
    const after = await checked(page, 'a6');
    expect(after.size).toEqual({ width: 2560, height: 1600 });
    expect(said).toContain(`${after.print?.dpi} dpi`);
    expect(await layout()).toBe(after.print?.dpi);
    // One undo, size and resolution.
    await undo(page);
    await expect.poll(async () => (await checked(page)).size.width).toBe(640);
    expect(await layout()).toBe(before.print?.dpi);
  });

  test('goes with the pages and is one undo; Cancel and Escape change nothing', async ({
    page,
  }) => {
    await call(page, 'artboards', {
      photoId: null,
      action: 'add',
      which: null,
      name: 'Left',
      rect: [320, 400],
      gap: null,
      art: null,
    });
    const before = await photoOf(page);
    for (const leave of ['cancel', 'escape'] as const) {
      const form = await openImageSize(page);
      await form.width.fill('100');
      if (leave === 'cancel') await form.cancel.click();
      else await page.keyboard.press('Escape');
      await expect(form.dialog).toBeHidden();
      expect(await photoOf(page)).toEqual(before);
    }
    const form = await openImageSize(page);
    await form.scale.fill('200');
    await form.apply.click();
    await expect(form.dialog).toBeHidden();
    const pages = async () =>
      JSON.stringify(
        await call(page, 'artboards', {
          photoId: null,
          action: 'list',
          which: null,
          name: null,
          rect: null,
          gap: null,
          art: null,
        }),
      );
    expect(await pages()).toMatch(/"width":640,"height":800/);
    await undo(page);
    await expect.poll(pages).toMatch(/"width":320,"height":400/);
    expect(await photoOf(page)).toEqual(before);
  });

  test('what can’t be made says why and doesn’t apply', async ({ page }) => {
    const form = await openImageSize(page);
    await form.width.fill('');
    await expect(form.result).toHaveText('Type a size of at least 1 pixel.');
    await expect(form.apply).toBeDisabled();
    await form.width.press('Enter');
    await expect(form.dialog).toBeVisible();
    await form.width.fill('0');
    await expect(form.apply).toBeDisabled();
    await form.width.fill('20000');
    await expect(form.result).toContainText('larger than this device can edit');
    await expect(form.apply).toBeDisabled();
    // 25× is made: 4× by the model, the rest standard.
    await form.width.fill('16000');
    await form.ai.click();
    await expect(form.dialog.locator('[data-ai-note]')).toHaveText(
      'AI makes it 4×, and the rest is standard.',
    );
    await expect(form.apply).toBeEnabled();
  });

  test('works by the keyboard alone, and gives the focus back', async ({
    page,
  }) => {
    await openAdd(page);
    await page.keyboard.type('upscale');
    await page.keyboard.press('Enter');
    const form = await sizeDialog(page);
    const reach = async (what: typeof form.width) => {
      for (let i = 0; i < 25; i++) {
        if (await what.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      throw new Error('not reached by Tab');
    };
    await reach(form.scale);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('200');
    await reach(form.apply);
    await page.keyboard.press('Enter');
    await expect(form.dialog).toBeHidden();
    expect((await checked(page)).size).toEqual({ width: 1280, height: 800 });
  });
});

test('4× that would not fit on the way is made 2×, and 2× that would not, standard', async ({
  page,
}) => {
  await stubUpscaleModel(page);
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('long.png', 5000, 40, [90, 120, 160]),
  ]);
  let form = await openImageSize(page);
  await form.scale.fill('300');
  await form.ai.click();
  const note = form.dialog.locator('[data-ai-note]');
  await expect(note).toContainText('AI makes it 2×');
  await form.apply.click();
  await expect(form.dialog).toBeHidden();
  expect((await checked(page)).size).toEqual({ width: 15000, height: 120 });
  expect((await sizeSteps(page)).map(({ toolId }) => toolId)).toEqual([
    'layer:upscale',
    'layer:resize',
  ]);
  await openImage(page, solidPhoto('longer.png', 10000, 40, [90, 120, 160]));
  form = await openImageSize(page);
  await form.scale.fill('150');
  await expect(note).toContainText('made the standard way');
  await expect(form.ai).toBeDisabled();
  await expect(form.apply).toBeEnabled();
});

test('a new canvas is enlarged the standard way, a paper’s enlargement too', async ({
  page,
}) => {
  await stubUpscaleModel(page);
  await page.goto('/');
  const asked = await modelsAsked(page);
  await newCanvas(page, 600, 800, '#ffffff', 'design');
  const form = await openImageSize(page);
  await expect(form.dialog.locator('[data-ai-note]')).toContainText(
    'blank canvas',
  );
  await form.paper.selectOption('A6');
  await form.enlarge.click();
  await expect(form.standard).toHaveAttribute('aria-pressed', 'true');
  await expect(form.ai).toBeDisabled();
  await form.apply.click();
  await expect(form.dialog).toBeHidden();
  expect((await checked(page)).size).toEqual({ width: 2400, height: 3200 });
  expect((await sizeSteps(page)).map(({ toolId }) => toolId)).toEqual([
    'layer:resize',
  ]);
  expect(asked.count).toBe(0);
});

test('without its model it says why and tries again, there and when opened again', async ({
  page,
}) => {
  await stubUpscaleModel(page, { fail: true });
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
  let form = await openImageSize(page);
  await form.scale.fill('200');
  await form.ai.click();
  await expect(form.dialog.locator('[data-ai-download]')).toContainText('MB');
  await form.apply.click();
  await expect(
    page.getByText('The photo couldn’t be made this size'),
  ).toBeVisible();
  await expect(
    page.getByText(/Couldn’t load the upscaler/).first(),
  ).toBeVisible();
  form = await openImageSize(page);
  const alert = form.dialog.getByRole('alert');
  await expect(alert).toContainText('Couldn’t load the upscaler');
  await bringUpscaleModel(page);
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(alert).toHaveCount(0);
  await form.cancel.click();
  expect((await checked(page)).size).toEqual({ width: 1280, height: 800 });
});

test('Colorize colors a gray photo, its saturation in reach, and one undo takes it back', async ({
  page,
}) => {
  await stubColorizeModel(page);
  const asked = await modelsAsked(page);
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('gray.png', 300, 200, [128, 128, 128]),
  ]);
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Adjustments' }).click();
  const tile = sheet.getByRole('button', { name: 'Colorize', exact: true });
  await tile.scrollIntoViewIfNeeded();
  await settle(page);
  expect(await tile.locator('img').count()).toBe(0);
  expect(asked.count).toBe(0);
  await tile.click();
  const spread = async () => {
    const [[r, g, b]] = await colorsAt(page, [[0.2, 0.5]]);
    return Math.max(r, g, b) - Math.min(r, g, b);
  };
  await expect.poll(spread).toBeGreaterThan(40);
  const bar = page.getByRole('region', { name: 'Colorize' });
  const saturation = bar
    .getByRole('group', { name: 'Saturation' })
    .getByRole('slider');
  await saturation.focus();
  await page.keyboard.press('Home');
  await expect.poll(spread).toBeLessThanOrEqual(2);
  await undo(page);
  await undo(page);
  await expect.poll(() => toolIds(page)).toEqual([]);
});

/** A red product on white, 340 px: 85% of a 400 px square. */
const product = (): TestFile => ({
  name: 'product.png',
  mimeType: 'image/png',
  buffer: pixelPng(640, 400, (x, y) =>
    x >= 40 && x < 380 && y >= 90 && y < 330 ? [220, 40, 40] : [255, 255, 255],
  ),
});

/** How much of the finished picture's width is red, along its middle (400 px: each pixel). */
async function redShare(page: Page) {
  const across = 400;
  const pixels = await colorsAt(
    page,
    Array.from({ length: across }, (_, i) => [(i + 0.5) / across, 0.5]),
  );
  return pixels.filter(([r, g]) => r > 150 && g < 120).length / across;
}

test('the product photo frame makes a square with the product 85% of it, once, and goes', async ({
  page,
}) => {
  await standInSubjectModel(page);
  await keepModels(page, keptItem('cutout'));
  await page.goto('/');
  await openWithPicker(page, [product()]);
  const frame = async () => {
    const sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Images' }).click();
    await sheet.getByRole('button', { name: 'Product photo frame' }).click();
  };
  await frame();
  const bar = page.getByRole('region', { name: 'Center subject' });
  await expect(bar).toBeVisible();
  const { size } = await checked(page);
  expect(size.width).toBe(size.height);
  const share = await redShare(page);
  expect(share).toBeGreaterThanOrEqual(0.85);
  expect(share).toBeLessThanOrEqual(0.86);
  // Nothing on the photo: nothing said of it.
  const warning = page.getByText('What is on the photo may have moved');
  await expect(warning).toHaveCount(0);
  // Again: the same one, its bar open.
  await page.keyboard.press('Escape');
  await frame();
  await expect(bar).toBeVisible();
  expect(await toolIds(page)).toEqual(['layer:framing']);
  await ui(page).column.getByRole('button', { name: /More/ }).click();
  await page.getByRole('menuitem', { name: /Delete|Remove/ }).click();
  await expect.poll(() => toolIds(page)).toEqual([]);
  expect((await checked(page)).size).toEqual({ width: 640, height: 400 });

  // Under a size and a layer: the width holds, the layer shows, and it says so.
  const form = await openImageSize(page);
  await form.width.fill('1000');
  await form.apply.click();
  await expect(form.dialog).toBeHidden();
  await addLayer(page, 'layer:shape', {
    placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
    fill: '#0040ff',
  });
  await frame();
  await expect(bar).toBeVisible();
  await expect(warning).toBeVisible();
  expect((await checked(page)).size).toEqual({ width: 1000, height: 1000 });
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const { stage } = ui(page);
  const shot = await stage.screenshot();
  const [r, , b] = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.drawImage(bitmap, 0, 0);
    return [
      ...context.getImageData(bitmap.width / 2, bitmap.height / 2, 1, 1).data,
    ];
  }, shot.toString('base64'));
  expect(b).toBeGreaterThan(r + 100);
});

for (const [language, path] of [
  ['English', '/'],
  ['Korean', '/ko'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`Image size reads whole: ${language}, ${theme}`, async ({ page }) => {
      await stubUpscaleModel(page);
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await openWithPicker(page, [photo('photo.png', 640, 400)]);
      const form = await openImageSize(page);
      await form.paper.selectOption('typed');
      await form.scale.fill('900');
      await form.ai.click();
      await settle(page);
      await expectNoCutText(page, `Image size, ${language}`);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);
      await page.screenshot({
        path: `test-results/image-size-desktop-${language}-${theme}.png`,
      });
    });
  }
}
