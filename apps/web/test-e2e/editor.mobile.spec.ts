import type { Locator, Page } from '@playwright/test';

import { largeScene, openAdd, scene, steps, toolIds } from './add-sheet';
import {
  boxAt,
  closeValues,
  dragOn,
  onPhoto,
  openValues,
  put,
  takePhotoTool,
  valuesButton,
} from './column';
import { call } from './engine/agent';
import {
  addText,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  settle,
  test,
  ui,
  wrappedLabels,
} from './fixtures';
import { expectAllNamed } from './keyboard';
import { expectFingerHit, expectFingerSized } from './polish';

/*
 * The editor on a phone (docs/build/items/S-01.md): everything for the hand
 * under the photo. The dock across the screen, a row over it (the layers,
 * what is selected, its values, the photo's tools, or the options of the
 * one in hand), the values in a sheet that dims and blocks nothing, and
 * sheets from the bottom for Add, Export, ⋯ and the layers. What each thing
 * does there is places.mobile.spec.ts's.
 */

/** Where an element is, failing when it is not on the page. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on the page');
  return box;
}

/** Fails when an element pokes out past either side of the screen. */
async function expectAcross(page: Page, locator: Locator) {
  const box = await boxOf(locator);
  const width = page.viewportSize()?.width ?? 0;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
}

/** A sheet from the bottom, by its name. */
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

test.describe('a photo open', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openWithPicker(page, [photo('photo.png', 640, 800)]);
  });

  test('the dock, the row over it and the top bar fit a phone', async ({
    page,
  }) => {
    const { dock, topBar, editor } = ui(page);
    await expectAcross(page, dock);
    // A finger has no hand tool and no zoom: two fingers move the view.
    await expect(dock.getByRole('button', { name: 'Hand tool' })).toBeHidden();
    await expect(topBar.getByRole('button', { name: /^Zoom/ })).toBeHidden();
    // The photo's name is over the photo, not on the bar.
    await expect(topBar.getByRole('heading', { level: 1 })).toBeHidden();
    await expect(topBar.getByRole('button', { name: 'Export' })).toBeVisible();
    // From the left: the layers, what is selected, its values, the tools.
    const row = [
      editor.getByRole('button', { name: 'Layers' }),
      valuesButton(page),
      editor.getByRole('button', { name: 'Erase' }),
      editor.getByRole('button', { name: 'Crop' }),
    ];
    let left = 0;
    for (const each of row) {
      const box = await boxOf(each);
      expect(box.x).toBeGreaterThanOrEqual(left);
      expect(box.y + box.height).toBeLessThanOrEqual((await boxOf(dock)).y);
      left = box.x + box.width;
    }
    await expect(valuesButton(page)).toHaveAccessibleName('Adjust');
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page, 'the editor on a phone');
  });

  test('its button says what the sheet has, and the sheet follows what is selected', async ({
    page,
  }) => {
    const { column, selectionBar } = ui(page);
    await openValues(page);
    await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
    // Another thing on the photo pressed: the sheet stays, with its values.
    await put(page, 'layer:shape', boxAt(0.4, 0.1));
    await expect(selectionBar).toHaveAttribute('data-bar', 'shape');
    const photoIs = await onPhoto(page, 0.1, 0.9);
    await page.mouse.click(photoIs.x, photoIs.y);
    await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
    const shape = await onPhoto(page, 0.5, 0.2);
    await page.mouse.click(shape.x, shape.y);
    await expect(selectionBar).toHaveAttribute('data-bar', 'shape');
    await expectAcross(page, column);
    await closeValues(page);
    await expect(valuesButton(page)).toHaveAccessibleName('Values');
    await put(page, 'layer:shape', boxAt(0.4, 0.6));
    await settle(page);
    // Where they are with the sheet away.
    const [one, other] = [
      await onPhoto(page, 0.5, 0.2),
      await onPhoto(page, 0.5, 0.7),
    ];
    await page.mouse.click(one.x, one.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(other.x, other.y);
    await page.keyboard.up('Shift');
    await expect(valuesButton(page)).toHaveAccessibleName('Features');
    await openValues(page);
    await expect(column.getByRole('heading', { level: 2 })).toHaveText(
      '2 selected',
    );
    await expect(
      column.locator('[data-feature="compound-path"]'),
    ).toBeVisible();
  });

  test('the photo stays clear and in reach while the sheet is up', async ({
    page,
  }) => {
    const { column, stage } = ui(page);
    await put(page, 'layer:shape', boxAt(0.1, 0.1));
    await openValues(page);
    // Nothing between the eye and the photo: what is on its middle is its own.
    const over = await stage.evaluate((each) => {
      const box = each.getBoundingClientRect();
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
      return document
        .elementsFromPoint(x, y)
        .filter((at) => !each.closest('[data-stage]')?.contains(at))
        .filter((at) => !at.contains(each))
        .map((at) => at.outerHTML.slice(0, 80));
    });
    expect(over).toEqual([]);
    await expect(page.locator('[data-slot="drawer-overlay"]')).toHaveCount(0);

    // A box, a point and a frame are dragged under it.
    const placed = async () =>
      (await steps(page)).find((row) => row.toolId === 'layer:shape')?.values
        ?.placement as { x: number };
    await dragOn(page, [0.2, 0.2], [0.6, 0.4]);
    await expect.poll(async () => (await placed()).x).toBeCloseTo(0.5, 1);
    await put(page, 'layer:distort', {
      method: 'pinch',
      centerX: 30,
      centerY: 30,
    });
    await dragOn(page, [0.3, 0.3], [0.6, 0.5]);
    const values = async (toolId: string) =>
      (await steps(page)).find((row) => row.toolId === toolId)?.values ?? {};
    await expect
      .poll(async () => Number((await values('layer:distort')).centerX))
      .toBeCloseTo(60, -1);
    await put(page, 'layer:pixelate', {
      scope: 'inside',
      area: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
    });
    await dragOn(page, [0.35, 0.35], [0.6, 0.6]);
    await expect
      .poll(
        async () => ((await values('layer:pixelate')).area as { x: number }).x,
      )
      .toBeCloseTo(0.45, 1);
    await expect(column).toBeVisible();
  });

  test('an effect added shows its values at once; a reset brings no keyboard up', async ({
    page,
  }) => {
    const { column } = ui(page);
    const add = await openAdd(page);
    await add.getByRole('combobox').fill('vignette');
    await add.getByRole('option', { name: 'Vignette' }).click();
    await expect(add).toBeHidden();
    await expect(column.locator('[data-bar="effect"]')).toBeVisible();
    const reset = column.getByRole('button', { name: /^Reset amount/i });
    const amount = column.getByRole('spinbutton', { name: 'Amount' }).first();
    await amount.fill('-70');
    await amount.blur();
    await reset.first().click();
    const typing = await page.evaluate(
      () => document.activeElement?.matches('input, textarea') ?? false,
    );
    expect(typing).toBe(false);
  });

  test('Done closes it, a pull down too, Escape after what is open in it', async ({
    page,
  }) => {
    const { column } = ui(page);
    await openValues(page);
    const title = column.getByRole('heading', { level: 2 });
    const top = await boxOf(title);
    const [x, y] = [top.x + top.width / 2, top.y + top.height / 2];
    // A little, and it is back where it was.
    const before = await boxOf(column);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 30, { steps: 30 });
    await page.waitForTimeout(100);
    await page.mouse.up();
    await settle(page);
    expect(await boxOf(column)).toEqual(before);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 200, { steps: 5 });
    await page.mouse.up();
    await expect(column).toHaveCount(0);

    await openValues(page);
    await column.getByRole('button', { name: 'All features' }).click();
    await expect(title).toHaveText(/^All features/);
    await page.keyboard.press('Escape');
    await expect(title).toHaveText('Photo');
    await page.keyboard.press('Escape');
    await expect(column).toHaveCount(0);
    // The keyboard is where it was, on the row's button.
    await valuesButton(page).focus();
    await page.keyboard.press('Enter');
    await expect(column).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(valuesButton(page)).toBeFocused();
    expect(await toolIds(page)).toEqual([]);
  });

  test('a tool in hand has the row, its options in one line; Done puts it down', async ({
    page,
  }) => {
    const { dock, selectionBar, column } = ui(page);
    await openValues(page);
    // By its key: the sheet is out of its way.
    await page.keyboard.press('b');
    await expect(column).toHaveCount(0);
    await expect(selectionBar).toHaveAttribute('data-bar', 'brush');
    await expectAcross(page, selectionBar);
    const row = await boxOf(selectionBar);
    expect(row.y + row.height).toBeLessThanOrEqual((await boxOf(dock)).y);
    expect(row.height).toBe(52);
    await selectionBar.getByRole('button', { name: 'Done' }).click();
    await expect(selectionBar).toHaveCount(0);
    await takePhotoTool(page, 'Erase');
    await expect(selectionBar).toHaveAttribute('data-bar', 'erase');
    for (const each of await selectionBar.getByRole('button').all()) {
      await expect(each).toBeInViewport({ ratio: 1 });
    }
    await expectNoCutText(page, 'Erase on a phone');
  });

  test('Add is a sheet from the bottom, a tap puts one on the photo', async ({
    page,
  }) => {
    const { column } = ui(page);
    const add = await openAdd(page);
    await expectAcross(page, add);
    await expectNoCutText(page, 'Add on a phone');
    await add.getByRole('button', { name: /Big title/ }).click();
    await expect(add).toBeHidden();
    await expect(column.locator('[data-bar="text"]')).toBeVisible();
  });

  test('Export is a sheet from the bottom', async ({ page }) => {
    const { topBar } = ui(page);
    await topBar.getByRole('button', { name: 'Export' }).click();
    const panel = sheet(page, 'Export');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('radio', { name: /JPEG/ })).toBeChecked();
    await expect(panel.getByRole('button', { name: 'Save…' })).toBeVisible();
    await expectAcross(page, panel);
    await expectNoCutText(page, 'Export on a phone');
    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(panel).toBeHidden();
  });

  test('⋯ and the layers are sheets, whole with a name as long as they like', async ({
    page,
  }) => {
    const { column, editor } = ui(page);
    const { layerId } = await put(page, 'layer:shape', boxAt(0.1, 0.1));
    await put(page, 'layer:text', { text: 'Hi', position: 'free' }, layerId);
    await call(page, 'layer', {
      photoId: null,
      id: layerId,
      action: 'rename',
      with: null,
      name: LONG_NAME,
    });
    await call(page, 'select', { photoId: null, id: layerId, same: null });
    await expectNoHorizontalOverflow(page);
    // The tools are still there, past the name.
    await expect(valuesButton(page)).toBeInViewport({ ratio: 1 });
    await openValues(page);
    await expectNoHorizontalOverflow(page);
    await column.getByRole('button', { name: 'More' }).click();
    const more = sheet(page, 'More');
    await expect(
      more.getByRole('region', { name: 'Align on the photo' }),
    ).toHaveCount(0);
    await expectNoCutText(page, '⋯ on a phone');
    await more.getByRole('button', { name: 'Done' }).click();
    await expect(more).toBeHidden();
    await closeValues(page);
    await editor.getByRole('button', { name: 'Layers' }).click();
    const list = sheet(page, 'Layers');
    // The layer, the two things on it, and the photo.
    await expect(list.getByRole('listitem')).toHaveCount(4);
    await expectNoCutText(page, 'the layers on a phone');
    await expectAcross(page, list);
    await list.getByRole('button', { name: 'Duplicate' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(7);
    await list.getByRole('button', { name: 'Delete' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(4);
    await list.getByRole('button', { name: 'Done' }).click();
    await expect(list).toBeHidden();
  });

  test('every control under a finger is 44 px', async ({ page }) => {
    const { column, editor, selectionBar } = ui(page);
    await expectFingerSized({
      layers: editor.getByRole('button', { name: 'Layers' }),
      values: valuesButton(page),
      tools: editor
        .getByRole('toolbar', { name: 'Photo tools' })
        .getByRole('button'),
    });
    await openValues(page);
    // But a ? and a color, whose room is round them, and a form's own rows.
    const buttons = (part: Locator) =>
      part.locator(
        'button:not([aria-label^="What"], .rounded-full[style*="background"], [data-step] *):visible',
      );
    await expectFingerSized({ 'the photo’s values': buttons(column) });
    await put(page, 'layer:shape', boxAt(0.1, 0.1));
    await expectFingerSized({ 'a shape’s part': buttons(column) });
    for (const color of ['Clay', 'Mint']) {
      await expectFingerHit(column.getByRole('button', { name: color }));
    }
    await page.keyboard.press('b');
    await expectFingerSized({ 'the brush’s row': buttons(selectionBar) });
    await expectFingerHit(selectionBar.getByRole('button', { name: 'Black' }));
    await page.keyboard.press('j');
    await expectFingerSized({ 'Erase’s row': buttons(selectionBar) });
  });

  test('everything pressed or set has a name', async ({ page }) => {
    await expectAllNamed(page, 'the row');
    await openValues(page);
    await expectAllNamed(page, 'the photo’s values');
    for (const key of ['b', 'j', 'c', 't']) {
      await page.keyboard.press(key);
      await expectAllNamed(page, `key ${key}`);
    }
  });

  test('a double tap fits a zoomed photo again', async ({ page }) => {
    const { editor, stage } = ui(page);
    const view = editor.locator('[data-zoom]');
    const fitted = await view.getAttribute('data-zoom');
    await page.keyboard.press('ControlOrMeta+=');
    await expect(view).not.toHaveAttribute('data-zoom', fitted ?? '');
    const box = await boxOf(stage);
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Two taps in quick succession; again if a busy machine spaced them out.
    await expect(async () => {
      await page.touchscreen.tap(at.x, at.y);
      await page.touchscreen.tap(at.x, at.y);
      await expect(view).toHaveAttribute('data-zoom', fitted ?? '', {
        timeout: 1000,
      });
    }).toPass();
  });
});

for (const [path, language, theme] of [
  ['/', 'English', 'light'],
  ['/ko', 'Korean', 'dark'],
] as const) {
  test(`everything on the smallest phone fits, in ${language}, ${theme}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 360, height: 560 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(path);
    await openWithPicker(page, [scene(640, 400, LONG_NAME), scene()]);
    const { selectionBar, column } = ui(page);
    const check = async (what: string) => {
      await settle(page);
      await expectNoCutText(page, `${what}, ${language}`);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page), what).toEqual([]);
    };
    await check('the photo');
    await openValues(page);
    await check('its values');
    await column
      .getByRole('button', { name: /^(All features|모든 기능)$/ })
      .click();
    await check('all it can do');
    await page.keyboard.press('Escape');
    for (const key of ['b', 'j', 'c']) {
      await page.keyboard.press(key);
      await expect(selectionBar).toBeVisible();
      await check(`tool ${key}`);
    }
    await addText(page);
    await check('a text selected');
    // The pointer rests where the sheet was: a tip of the dock's comes there.
    await page.mouse.move(0, 0);
    await openValues(page);
    await expect(selectionBar).toHaveAttribute('data-bar', 'text');
    await check('a text');
  });
}

test.describe('a phone’s photo of 24 MP, three pixels to one', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });

  /** Counts what is drawn of the photo, and how long the window is held. */
  const watch = (page: Page) =>
    page.evaluate(() => {
      const seen = { drawn: 0, long: [] as number[], moved: 0 };
      Object.assign(globalThis, { __seen: seen });
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (
        this: CanvasRenderingContext2D,
        ...args: unknown[]
      ) {
        if (this.canvas.isConnected && this.canvas.closest('[data-stage]')) {
          seen.drawn += 1;
        }
        return (draw as (...all: unknown[]) => void).apply(this, args);
      } as typeof draw;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) seen.long.push(entry.duration);
      }).observe({ type: 'longtask' });
    });
  const seen = (page: Page) =>
    page.evaluate(() => {
      const { __seen: now } = globalThis as unknown as {
        __seen: { drawn: number; long: number[] };
      };
      const said = { drawn: now.drawn, long: [...now.long] };
      Object.assign(now, { drawn: 0, long: [] });
      return said;
    });

  for (const shape of ['landscape', 'portrait'] as const) {
    test(`its sheet comes and goes with the ${shape} photo drawn once at the most, nothing held up`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.goto('/');
      await openWithPicker(page, [
        shape === 'landscape'
          ? await largeScene(page)
          : photo('upright.png', 4000, 6000),
      ]);
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
        timeout: 60_000,
      });
      const { column, stage } = ui(page);
      // Once for the code to be warm, as a second time in the hand is.
      await openValues(page);
      await closeValues(page);
      await settle(page);
      const first = await stage.boundingBox();
      await watch(page);
      await valuesButton(page).click();
      await expect(column).toBeVisible();
      await settle(page);
      const up = await seen(page);
      expect(up.drawn).toBeLessThanOrEqual(1);
      expect(up.long).toEqual([]);
      await column.getByRole('button', { name: 'Done' }).click();
      await expect(column).toHaveCount(0);
      await settle(page);
      const down = await seen(page);
      expect(down.drawn).toBeLessThanOrEqual(1);
      expect(down.long).toEqual([]);
      expect(await stage.boundingBox()).toEqual(first);
    });
  }
});

test('zoomed in, no frame shows the stage without the photo as the sheet comes and goes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 2000, 3000)]);
  for (let i = 0; i < 6; i++) await page.keyboard.press('ControlOrMeta+=');
  await settle(page);
  /** How much of the stage is seen with nothing of the photo in it, at the most, in px. */
  const bare = (press: () => Promise<void>) => {
    const watched = page.evaluate(async () => {
      let most = 0;
      let frames = 0;
      const until = performance.now() + 900;
      while (performance.now() < until) {
        await new Promise((next) => requestAnimationFrame(next));
        const stage = document.querySelector('[data-stage]');
        const drawn = document.querySelector(
          '[data-stage] :is(canvas[role="img"], img:not([aria-hidden], [alt=""]))',
        );
        if (!stage || !drawn) continue;
        frames += 1;
        const room = stage.getBoundingClientRect();
        const box = drawn.getBoundingClientRect();
        const sheet = document.querySelector('aside[data-column]');
        const end = Math.min(
          room.bottom,
          sheet?.getBoundingClientRect().top ?? room.bottom,
        );
        most = Math.max(most, box.top - room.top, end - box.bottom);
      }
      return { most: Math.round(most), frames };
    });
    return press().then(() => watched);
  };
  const up = await bare(() => valuesButton(page).click());
  expect(up.most).toBeLessThanOrEqual(1);
  const down = await bare(() =>
    ui(page).column.getByRole('button', { name: 'Done' }).click(),
  );
  expect(down.most).toBeLessThanOrEqual(1);
  expect(down.frames).toBeGreaterThan(5);
});

test('with less motion asked for, the photo and the sheet are there at once', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 2000, 3000)]);
  const { stage } = ui(page);
  await settle(page);
  const heights = async (press: () => Promise<void>) => {
    await press();
    return page.evaluate(async () => {
      const box = () =>
        [
          ...document.querySelectorAll('[data-stage] canvas, [data-stage] img'),
        ].map((each) => Math.round(each.getBoundingClientRect().height));
      await new Promise((next) => requestAnimationFrame(next));
      const at = box();
      await new Promise((next) => setTimeout(next, 400));
      return { at, end: box() };
    });
  };
  const up = await heights(() => valuesButton(page).click());
  expect(up.at).toEqual(up.end);
  expect((await stage.boundingBox())?.height).toBeCloseTo(398, -1);
  await undo(page);
});
