import type { Locator, Page } from '@playwright/test';
import { call } from '../engine/agent';
import {
  expect,
  openWithPicker,
  pasteOnly,
  photo,
  settle,
  stubCutoutModel,
  stubEraseModel,
  test,
  ui,
} from '../fixtures';
import { sizeDialog } from '../photo/image-size';
import { openAdd, scene, steps, toolIds } from '../screens/add-sheet';
import {
  boxAt,
  closeValues,
  dragOn,
  onPhoto,
  openGroup,
  openValues,
  pickStep,
  put,
  takePhotoTool,
} from '../screens/column';

/*
 * Everything the editor did before its frame, where it is now: a test for
 * every row of the table "지금 있는 것의 새 자리" of
 * docs/build/items/S-01.md, in a window with the column and on a phone.
 * `everyPlace` asks for all of the table's numbers, so a row left out
 * doesn't compile, and fails.
 */

/** The table's rows, by number. */
export const PLACES = {
  1: 'the photo’s own values and their reset',
  2: 'Crop’s six ratios, turn, flip, straightening and frame',
  3: 'the person cut out, and the background brought back',
  4: 'Erase: painting, its size, an undo and Done',
  5: 'a text’s words, fonts, colors and looks',
  6: 'a shape’s kind, fills and outline',
  7: 'the brush taken and put down, its color and size',
  8: 'a layer’s name, and what is on it, each to pick',
  9: 'an effect’s values',
  10: 'the photo’s own layers’ values, from the layers',
  11: '⋯: lined up, forward, backward, duplicated, deleted',
  12: 'the layers: picked, named, locked, hidden, marked',
  13: 'the view: out, the level, in',
  14: 'Add: a tap puts it on, the Filters among them',
  15: 'Text types on the photo, and is selected after',
  16: 'Select, the hand, Undo and Redo',
  17: 'Home, the name, Export, feedback, settings, the photo’s size',
  18: 'the end of the dock, the AI’s (here without one: no gap)',
  19: 'a picture pasted, dragged by its box, a point, and the keys',
  20: 'Image size and the product photo frame from Add',
} as const;
export type Place = keyof typeof PLACES;

type Check = (page: Page, phone: boolean) => Promise<void>;

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');

/** Every value of the first step of a kind, as an agent reads it. */
async function valuesOf(page: Page, toolId: string) {
  const step = (await steps(page)).find((row) => row.toolId === toolId);
  if (!step?.stepId) return {};
  const read = await call(
    page,
    'get_photo',
    { photoId: null, detail: step.stepId },
    'ask',
  );
  return (read.values ?? {}) as Record<string, unknown>;
}

/** What a value of a layer comes to be. */
const becomes = (page: Page, toolId: string, field: string) =>
  expect.poll(async () => (await valuesOf(page, toolId))[field], {
    message: `${toolId} ${field}`,
  });

/** Everything of `part` on the screen at once, nothing to scroll to. */
async function allInView(page: Page, part: Locator) {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  for (const each of await part.getByRole('button').all()) {
    await expect(each).toBeInViewport({ ratio: 1 });
    const box = await each.boundingBox();
    if (!box) throw new Error('not laid out');
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
  }
}

/** A step of the layers, whatever holds them, picked by its name. */
async function pickLayer(page: Page, phone: boolean, name: string) {
  const { layers, editor } = ui(page);
  if (!phone) {
    await layers.getByRole('button', { name, exact: true }).first().click();
    return;
  }
  await closeValues(page);
  await editor.getByRole('button', { name: /^Layers/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Layers' });
  await sheet.getByRole('button', { name, exact: true }).first().click();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
}

/** Presses one of ⋯'s actions. */
async function more(page: Page, phone: boolean, action: string) {
  const column = await openValues(page);
  await column.getByRole('button', { name: 'More' }).click();
  if (phone) {
    const sheet = page.getByRole('dialog', { name: 'More' });
    await sheet.getByRole('button', { name: action, exact: true }).click();
    if (await sheet.isVisible()) {
      const done = sheet.getByRole('button', { name: 'Done' });
      await done.click({ timeout: 1000 }).catch(() => {});
    }
    await expect(sheet).toBeHidden();
    return;
  }
  if (['Left', 'Center', 'Right', 'Top', 'Middle', 'Bottom'].includes(action)) {
    await page.getByRole('menuitem', { name: 'Align on the photo' }).click();
  }
  await page.getByRole('menuitem', { name: new RegExp(`^${action}`) }).click();
}

const CHECKS: Record<Place, Check> = {
  1: async (page) => {
    const column = await openValues(page);
    await openGroup(page, 'Effects');
    const light = column.getByRole('region', { name: 'Light and color' });
    const values = [
      ['Brightness', 'layer:adjust', 'brightness', 11],
      ['Contrast', 'layer:adjust', 'contrast', 12],
      ['Highlights', 'layer:tone', 'highlights', 13],
      ['Shadows', 'layer:tone', 'shadows', 14],
      ['Temperature', 'layer:adjust', 'temperature', 15],
      ['Tint', 'layer:adjust', 'tint', 16],
      ['Saturation', 'layer:adjust', 'saturation', 17],
      ['Vignette', 'layer:vignette', 'amount', -18],
    ] as const;
    for (const [name, toolId, field, value] of values) {
      await light
        .getByRole('spinbutton', { name, exact: true })
        .fill(String(value));
      await becomes(page, toolId, field).toBe(value);
    }
    await light.getByRole('button', { name: 'Reset values' }).click();
    await expect.poll(() => toolIds(page)).toEqual([]);
    await page.locator('body').press('ControlOrMeta+z');
    await expect.poll(async () => (await toolIds(page)).length).toBe(3);
  },
  2: async (page, phone) => {
    await takePhotoTool(page, 'Crop');
    const { column, stage } = ui(page);
    const options = column.getByRole('region', { name: 'Crop' });
    await expect(stage.getByRole('button', { name: /frame/ })).toBeVisible();
    await expect(
      options.getByRole('toolbar', { name: 'Shape' }).getByRole('button'),
    ).toHaveCount(6);
    if (phone) await allInView(page, options);
    for (const [name, aspect] of [
      ['Original', '8:5'],
      ['Square', '1:1'],
      ['4:5', '4:5'],
      ['9:16', '9:16'],
      ['16:9', '16:9'],
      ['Free', 'free'],
    ]) {
      await options.getByRole('button', { name, exact: true }).click();
      await becomes(page, 'layer:crop', 'aspect').toBe(aspect);
    }
    await options.getByRole('button', { name: 'Rotate' }).click();
    await becomes(page, 'layer:transform', 'rotate').toBe(270);
    // Left to right as it is seen: up and down of the photo on its side.
    await options.getByRole('button', { name: 'Flip' }).click();
    await becomes(page, 'layer:transform', 'flipV').toBe(true);
    const level = options.getByRole('slider', { name: 'Straighten' });
    await expect(level).toBeInViewport({ ratio: 1 });
    await level.focus();
    await page.keyboard.press('ArrowRight');
    await becomes(page, 'layer:transform', 'angle').toBe(1);
    await settle(page);
    await dragOn(page, [1, 1], [0.8, 0.8]);
    await expect
      .poll(async () => (await valuesOf(page, 'layer:crop')).area)
      .not.toEqual({ x: 0, y: 0, width: 1, height: 1 });
    // Put down, what was cropped is kept.
    if (phone) await column.getByRole('button', { name: 'Done' }).click();
    else await page.keyboard.press('Escape');
    await expect(options).toHaveCount(0);
    expect(await toolIds(page)).toContain('layer:crop');
  },
  3: async (page) => {
    const column = await openValues(page);
    await column.getByRole('button', { name: 'Cut out the subject' }).click();
    await expect.poll(() => toolIds(page)).toEqual(['layer:cutout']);
    await column
      .getByRole('button', { name: 'Bring the background back' })
      .click();
    await expect.poll(() => toolIds(page)).toEqual([]);
  },
  4: async (page, phone) => {
    await takePhotoTool(page, 'Erase');
    const { selectionBar } = ui(page);
    await expect(selectionBar).toHaveAttribute('data-bar', 'erase');
    // Its places are finer or wider than a pixel: the keys go by pixels.
    const size = selectionBar.getByRole('slider');
    const px = async () =>
      Number.parseInt((await size.getAttribute('aria-valuetext')) ?? '', 10);
    const before = await px();
    await size.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(px).toBe(before + 1);
    // Filled in once the hand rests; back with an undo.
    await dragOn(page, [0.3, 0.3], [0.5, 0.4]);
    await expect.poll(() => toolIds(page)).toEqual(['layer:inpaint']);
    await undo(page);
    await expect.poll(() => toolIds(page)).toEqual([]);
    if (phone) {
      await selectionBar.getByRole('button', { name: 'Done' }).click();
    } else await page.keyboard.press('Escape');
    await expect(page.locator('[data-bar="erase"]')).toHaveCount(0);
  },
  5: async (page) => {
    await put(page, 'layer:text', { text: 'Hello', position: 'free' });
    const column = await openValues(page);
    await column.getByRole('textbox', { name: 'Text' }).fill('Hello there');
    await becomes(page, 'layer:text', 'text').toBe('Hello there');
    await column.getByRole('button', { name: /^Font: / }).click();
    const search = page.getByRole('combobox', { name: 'Search fonts' });
    await search.fill('dm serif');
    await page.getByRole('option', { name: /DM Serif Display/ }).click();
    await becomes(page, 'layer:text', 'font').toBe('g:DM Serif Display');
    await page.keyboard.press('Escape');
    await expect(search).toBeHidden();
    const color = column.getByRole('button', { name: /^Color #/ }).first();
    await color.click();
    const name = await color.getAttribute('aria-label');
    await becomes(page, 'layer:text', 'color').toBe(name?.slice(6));
    for (const look of ['Shadow', 'Box', 'Glow', 'Plain']) {
      const tile = column.getByRole('button', { name: look, exact: true });
      await tile.first().click();
      await expect(tile.first()).toHaveAttribute('aria-pressed', 'true');
    }
  },
  6: async (page) => {
    await put(page, 'layer:shape', boxAt(0.1, 0.1));
    const column = await openValues(page);
    const shapes = column.getByRole('toolbar', { name: 'Shape' });
    for (const [name, shape] of [
      ['Ellipse', 'ellipse'],
      ['Polygon', 'polygon'],
      ['Star', 'star'],
      ['Speech bubble', 'bubble'],
      ['Arrow', 'arrow'],
      ['Line', 'line'],
      ['Rectangle', 'rect'],
    ]) {
      await shapes.getByRole('button', { name, exact: true }).click();
      await becomes(page, 'layer:shape', 'shape').toBe(shape);
    }
    for (const [name, field, value] of [
      ['Lavender', 'fill', '#cfc7ff'],
      ['Clay', 'fill', '#e8b49a'],
      ['Mint', 'fill', '#6fd6b2'],
      ['Cream', 'fill', '#fff7ee'],
      ['Sunset', 'fillStyle', 'gradient'],
    ]) {
      await column.getByRole('button', { name, exact: true }).click();
      await becomes(page, 'layer:shape', field).toBe(value);
    }
    const outline = column.getByRole('button', {
      name: 'Outline',
      exact: true,
    });
    const pressed = await outline.first().getAttribute('aria-pressed');
    await outline.first().click();
    await expect(outline.first()).toHaveAttribute(
      'aria-pressed',
      String(pressed !== 'true'),
    );
  },
  7: async (page, phone) => {
    const { dock, selectionBar } = ui(page);
    const brush = dock.getByRole('button', { name: 'Brush' });
    await brush.click();
    await expect(selectionBar).toHaveAttribute('data-bar', 'brush');
    await selectionBar.getByRole('button', { name: 'Black' }).click();
    const size = selectionBar
      .getByRole('group', { name: 'Brush size' })
      .getByRole('slider');
    const px = (await size.getAttribute('aria-valuetext')) ?? '';
    await size.focus();
    await page.keyboard.press('ArrowRight');
    await expect(size).toHaveAttribute(
      'aria-valuetext',
      `${Number.parseInt(px, 10) + 1} px`,
    );
    await dragOn(page, [0.2, 0.3], [0.5, 0.3]);
    await expect.poll(() => toolIds(page)).toEqual(['layer:paint']);
    const { samples } = await call(page, 'sample', {
      photoId: null,
      points: [{ x: 0.35, y: 0.3 }],
      size: 1,
      region: null,
      upTo: null,
    });
    expect(JSON.stringify(samples)).toContain('#000000');
    // Its tile again puts it down; the paint is selected, and takes it again.
    await brush.click();
    await expect(page.locator('[data-retouch-stage]')).toHaveCount(0);
    const column = await openValues(page);
    await expect(column.locator('[data-bar="paint"]')).toBeVisible();
    await column.getByRole('button', { name: 'Paint on it' }).click();
    await expect(page.locator('[data-retouch-stage]')).toBeVisible();
    // On a phone its options are the row, out from under the sheet.
    if (phone) await expect(column).toHaveCount(0);
    await expect(selectionBar).toHaveAttribute('data-bar', 'brush');
  },
  8: async (page) => {
    const { layerId } = await put(page, 'layer:shape', boxAt(0.1, 0.1));
    if (!layerId) throw new Error('no layer');
    await put(page, 'layer:text', { text: 'Hi', position: 'free' }, layerId);
    await call(page, 'layer', {
      photoId: null,
      id: layerId,
      action: 'rename',
      name: 'Badge',
      with: null,
    });
    await pickStep(page, layerId);
    const column = await openValues(page);
    await expect(column.getByRole('heading', { level: 2 })).toHaveText('Badge');
    await expect(column.locator('[data-bar="board"]')).toBeVisible();
    await expect(column.getByText('What is on it')).toBeVisible();
    await column.getByRole('button', { name: 'Text', exact: true }).click();
    await expect(column.locator('[data-bar="text"]')).toBeVisible();
  },
  9: async (page) => {
    await put(page, 'layer:hue');
    const column = await openValues(page);
    const panel = column.locator('[data-bar="effect"]');
    await expect(panel).toBeVisible();
    await panel
      .getByRole('spinbutton', { name: 'Hue', exact: true })
      .first()
      .fill('40');
    await expect
      .poll(async () => Object.values(await valuesOf(page, 'layer:hue')))
      .toContain(40);
  },
  10: async (page, phone) => {
    await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:adjust',
      values: { contrast: 20 },
      layerId: null,
    });
    await pickStep(page, 'source');
    await pickLayer(page, phone, 'Brightness & color');
    const column = await openValues(page);
    await expect(column.locator('[data-bar="effect"]')).toBeVisible();
    const value = column.getByRole('spinbutton', { name: 'Contrast' });
    await expect(value).toHaveValue('20');
    await value.fill('35');
    await becomes(page, 'layer:adjust', 'contrast').toBe(35);
  },
  11: async (page, phone) => {
    await put(page, 'layer:shape', boxAt(0.4, 0.4));
    const { layerId } = await put(page, 'layer:shape', {
      ...boxAt(0.1, 0.1),
      fill: '#112233',
    });
    const at = async () => {
      const own = (await steps(page)).find(
        (row) => row.values?.fill === '#112233',
      );
      return own?.values?.placement as { x: number; y: number };
    };
    for (const [how, axis, value] of [
      ['Right', 'x', 0.8],
      ['Center', 'x', 0.4],
      ['Left', 'x', 0],
      ['Bottom', 'y', 0.8],
      ['Middle', 'y', 0.4],
      ['Top', 'y', 0],
    ] as const) {
      await more(page, phone, how);
      await expect
        .poll(async () => (await at())[axis], { message: how })
        .toBeCloseTo(value, 1);
    }
    const order = async () =>
      (await steps(page))
        .filter((row) => row.toolId === 'layer:shape')
        .map((row) => row.values?.fill === '#112233');
    const before = await order();
    // The layer it is on, as the list picks it.
    await pickStep(page, layerId ?? '');
    await more(page, phone, 'Send backward');
    await expect.poll(order).toEqual([...before].reverse());
    await more(page, phone, 'Bring forward');
    await expect.poll(order).toEqual(before);
    await more(page, phone, 'Duplicate');
    await expect.poll(async () => (await order()).length).toBe(3);
    await more(page, phone, 'Delete');
    await expect.poll(async () => (await order()).length).toBe(2);
  },
  12: async (page, phone) => {
    await put(page, 'layer:shape', boxAt(0.4, 0.4));
    const { stepId, layerId } = await put(page, 'layer:pattern', {
      pattern: 'image',
    });
    const { layers, editor } = ui(page);
    if (phone) {
      // Marked where the layers are opened from, and why in the sheet.
      const button = editor.getByRole('button', { name: /^Layers/ });
      await expect(button).toHaveAccessibleName(/couldn’t be drawn/);
      await button.click();
      const sheet = page.getByRole('dialog', { name: 'Layers' });
      await expect(sheet).toContainText('This pattern has no picture.');
      await sheet.getByRole('button', { name: 'Shape' }).click();
      const mix = sheet.getByRole('toolbar', { name: 'Layers selected' });
      for (const [press, then] of [
        ['Lock', 'Unlock'],
        ['Unlock', 'Lock'],
        ['Hide', 'Show'],
        ['Show', 'Hide'],
      ]) {
        await mix.getByRole('button', { name: press }).click();
        await expect(mix.getByRole('button', { name: then })).toBeVisible();
      }
      await sheet.getByRole('button', { name: 'Duplicate' }).click();
      await expect(sheet.getByRole('listitem')).toHaveCount(4);
      return;
    }
    await layers.getByRole('button', { name: /couldn’t be drawn/ }).click();
    await expect(page.getByText('This pattern has no picture.')).toBeVisible();
    await page.keyboard.press('Escape');
    await call(page, 'remove', { photoId: null, id: layerId ?? stepId });
    const row = layers.getByRole('listitem').first();
    await expect(row).toContainText('Shape');
    await row.getByRole('button').first().click();
    const mix = layers.getByRole('toolbar', { name: 'Layers selected' });
    for (const [press, then] of [
      ['Lock', 'Unlock'],
      ['Unlock', 'Lock'],
      ['Hide', 'Show'],
      ['Show', 'Hide'],
    ]) {
      await mix.getByRole('button', { name: press }).click();
      await expect(mix.getByRole('button', { name: then })).toBeVisible();
    }
    await row.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Duplicate/ }).click();
    await expect(layers.getByRole('listitem')).toHaveCount(3);
  },
  13: async (page, phone) => {
    const { editor, topBar } = ui(page);
    const view = editor.locator('[data-zoom]');
    const fitted = Number(await view.getAttribute('data-zoom'));
    const zoom = async () => Number(await view.getAttribute('data-zoom'));
    let bar: Page | Locator = topBar;
    if (phone) {
      // A finger has two fingers for it; a mouse, the level and the rest behind it.
      const level = topBar.getByRole('button', { name: /^Zoom, \d/ });
      if (!(await page.evaluate(() => matchMedia('(pointer: fine)').matches))) {
        await expect(level).toBeHidden();
        await page.keyboard.press('ControlOrMeta+=');
        await expect.poll(zoom).toBeGreaterThan(fitted);
        return;
      }
      await level.click();
      bar = page;
    }
    const buttons = bar.getByRole('toolbar', { name: 'Zoom', exact: true });
    await buttons.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(zoom).toBeGreaterThan(fitted);
    await buttons.getByRole('button', { name: 'Zoom out' }).click();
    await buttons.getByRole('button', { name: 'Zoom out' }).click();
    await expect.poll(zoom).toBeLessThan(fitted);
    await buttons.getByRole('button', { name: /fit on screen/ }).click();
    await expect.poll(zoom).toBe(fitted);
  },
  14: async (page, phone) => {
    const { column } = ui(page);
    let sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Shapes' }).click();
    const tile = sheet.getByRole('button', { name: 'Rectangle', exact: true });
    if (phone) await tile.click();
    else {
      const at = await onPhoto(page, 0.1, 0.2);
      await tile.hover();
      await page.mouse.down();
      await page.mouse.move(at.x, at.y, { steps: 5 });
      await expect(sheet).toHaveCSS('opacity', '0');
      await page.mouse.up();
    }
    await expect.poll(() => toolIds(page)).toEqual(['layer:shape']);
    if (!phone) {
      // Where it was let go.
      const { placement } = (await valuesOf(page, 'layer:shape')) as {
        placement: { x: number; width: number };
      };
      expect(placement.x + placement.width / 2).toBeLessThan(0.2);
    }
    await expect(sheet).toBeHidden();
    await closeValues(page);
    sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Filters' }).click();
    await sheet.getByRole('button', { name: 'Pinch', exact: true }).click();
    await expect.poll(() => toolIds(page)).toContain('layer:distort');
    // What it can be set to is in view at once.
    await expect(column.locator('[data-bar="effect"]')).toBeVisible();
  },
  15: async (page, phone) => {
    const { dock, stage } = ui(page);
    await dock.getByRole('button', { name: 'Text' }).click();
    // A finger types at once; a pointer says where.
    if (!phone) await stage.click();
    await expect(page.locator('[data-typing-field]')).toBeFocused();
    await page.keyboard.type('Hello');
    await page.keyboard.press('Escape');
    await becomes(page, 'layer:text', 'text').toBe('Hello');
    const { placement } = (await valuesOf(page, 'layer:text')) as {
      placement: { x: number; y: number; width: number; height: number };
    };
    // Its letters begin where it was pressed, or are in the middle of it all.
    expect(placement.x + (phone ? placement.width / 2 : 0)).toBeCloseTo(0.5, 1);
    expect(placement.y + placement.height / 2).toBeCloseTo(0.5, 1);
    const column = await openValues(page);
    await expect(column.locator('[data-bar="text"]')).toBeVisible();
    await closeValues(page);
    await undo(page);
    await expect.poll(() => toolIds(page)).toEqual([]);
  },
  16: async (page, phone) => {
    const { dock } = ui(page);
    const select = dock.getByRole('button', { name: 'Select' });
    const hand = dock.getByRole('button', { name: 'Hand tool' });
    await expect(select).toHaveAttribute('aria-pressed', 'true');
    if (phone) await expect(hand).toBeHidden();
    else {
      await hand.click();
      await expect(hand).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('stage-hand')).toBeVisible();
      await select.click();
      await expect(page.getByTestId('stage-hand')).toHaveCount(0);
    }
    const back = dock.getByRole('button', { name: 'Undo' });
    const again = dock.getByRole('button', { name: 'Redo' });
    await expect(back).toBeDisabled();
    await expect(again).toBeDisabled();
    await put(page, 'layer:vignette');
    await back.click();
    await expect.poll(() => toolIds(page)).toEqual([]);
    await again.click();
    await expect.poll(() => toolIds(page)).toEqual(['layer:vignette']);
  },
  17: async (page, phone) => {
    const { topBar, stage, home } = ui(page);
    const name = topBar.getByRole('heading', { level: 1 });
    if (phone) await expect(name).toBeHidden();
    else await expect(name).toHaveText('scene.png');
    await expect(stage.getByText('scene.png')).toBeVisible();
    await expect(stage.getByText('640 × 400')).toBeVisible();
    await put(page, 'layer:vignette');
    if (!phone) await expect(topBar).toContainText('Edited just now');
    // The narrowest phone has it in Settings › About alone.
    const narrow = (page.viewportSize()?.width ?? 0) <= 400;
    await expect(
      topBar.getByRole('button', { name: 'Send feedback' }),
    ).toBeVisible({ visible: !narrow });
    for (const [button, dialog] of [
      ['Export', 'Export'],
      ...(narrow ? [] : [['Send feedback', /feedback/i] as const]),
      ['Settings', 'Settings'],
    ] as const) {
      await topBar.getByRole('button', { name: button }).click();
      const opened = page.getByRole('dialog', { name: dialog });
      await expect(opened).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(opened).toBeHidden();
    }
    await topBar
      .getByRole('button', { name: 'Toollyst Photo', exact: true })
      .click();
    await expect(home).toBeVisible();
  },
  18: async (page) => {
    const { dock, editor } = ui(page);
    const last = await dock.evaluate((bar) =>
      bar.lastElementChild?.getAttribute('aria-label'),
    );
    expect(last).toBe('Redo');
    // Nowhere to talk to one either.
    await expect(editor.getByRole('textbox')).toHaveCount(0);
  },
  19: async (page, phone) => {
    const { topBar } = ui(page);
    await pasteOnly(page, [photo('pasted.png', 200, 200)]);
    await expect.poll(() => toolIds(page)).toContain('layer:bitmap');
    const placed = async () =>
      (await valuesOf(page, 'layer:bitmap')).placement as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
    const before = await placed();
    const middle: [number, number] = [
      before.x + before.width / 2,
      before.y + before.height / 2,
    ];
    await settle(page);
    await dragOn(page, middle, [middle[0] + 0.1, middle[1] + 0.05]);
    await expect
      .poll(async () => (await placed()).x)
      .toBeCloseTo(before.x + 0.1, 1);
    await put(page, 'layer:distort', {
      method: 'pinch',
      centerX: 30,
      centerY: 30,
    });
    await dragOn(page, [0.3, 0.3], [0.6, 0.5]);
    await expect
      .poll(async () => Number((await valuesOf(page, 'layer:distort')).centerX))
      .toBeGreaterThan(50);
    if (phone) await closeValues(page);
    await topBar.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('tab', { name: /^Keys/ }).click();
    for (const key of [
      'Select',
      'Hand tool',
      'Brush',
      'Text',
      'Erase',
      'Crop',
      'Add',
      'Adjust',
      'Zoom in',
      'Zoom out',
      'Properties',
      'Duplicate',
      'Select the layer above',
      'Smaller brush',
    ]) {
      await expect(
        settings.getByText(key, { exact: true }).first(),
        key,
      ).toBeAttached();
    }
  },
  20: async (page, phone) => {
    let sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Images' }).click();
    await sheet.getByRole('button', { name: 'Image size' }).click();
    const form = await sizeDialog(page);
    await form.width.fill('320');
    await form.apply.click();
    await expect.poll(() => toolIds(page)).toEqual(['layer:resize']);
    // Its own screen, and nothing else opens for it.
    if (phone) await expect(ui(page).column).toHaveCount(0);
    await undo(page);
    sheet = await openAdd(page);
    await sheet.getByRole('tab', { name: 'Images' }).click();
    await sheet.getByRole('button', { name: 'Product photo frame' }).click();
    await expect.poll(() => toolIds(page)).toEqual(['layer:framing']);
    // No row of the layers stands for it: its values are in the column.
    const column = await openValues(page);
    await column.getByRole('spinbutton', { name: 'Margin' }).fill('20');
    await becomes(page, 'layer:framing', 'margin').toBe(20);
  },
};

/** The numbers of the table, all twenty. */
const NUMBERS = Array.from({ length: 20 }, (_, index) => index + 1);

/** A test for each row of the table, in this window. */
export function everyPlace(where: string, { phone }: { phone: boolean }) {
  test(`every row of the table has its test, ${where}`, () => {
    expect(Object.keys(CHECKS).map(Number)).toEqual(NUMBERS);
    expect(Object.keys(PLACES).map(Number)).toEqual(NUMBERS);
  });
  for (const place of NUMBERS as Place[]) {
    test(`${place}. ${PLACES[place]}, ${where}`, async ({ page }) => {
      if (place === 4) await stubEraseModel(page);
      if (place === 3 || place === 20) await stubCutoutModel(page);
      await page.goto('/');
      await openWithPicker(page, [scene()]);
      await CHECKS[place](page, phone);
    });
  }
}

/** The one row a phone-wide window with a mouse has of its own. */
export const viewCheck = CHECKS[13];
