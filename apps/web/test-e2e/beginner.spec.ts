import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  pasteOnly,
  photo,
  solidPhoto,
  test,
  ui,
} from './fixtures';

/*
 * The Beginner editor (designs 11–15): the photo on its dot grid, the
 * layer stack, the dock and what rises over it (Adjust, Crop), the
 * bar beside the selection, the Add and Export sheets, and All settings
 * in place beside the item.
 */

type Row = {
  stepId?: string;
  groupId?: string;
  toolId?: string;
  kind?: string;
  hidden?: boolean;
  values?: Record<string, unknown>;
  contains?: Row[];
};

/** The photo as an agent reads it, with the values that differ. */
const read = async (page: Page) =>
  (
    await callTool(
      page,
      'get_photo',
      { photoId: null, detail: 'layers' },
      'ask',
    )
  ).data as { layers: Row[]; canvas?: Row[] };

/** Every step under the layers, groups opened. */
const stepsOf = (rows: Row[]): Row[] =>
  rows.flatMap((row) => [row, ...stepsOf(row.contains ?? [])]);

const textStep = async (page: Page) =>
  stepsOf((await read(page)).layers).find((row) => row.toolId === 'layer:text');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 400)]);
});

test('the top bar names the photo, says when it was edited, and leads Home', async ({
  page,
}) => {
  const { topBar, home, dock } = ui(page);
  await expect(topBar.getByRole('heading', { level: 1 })).toHaveText(
    'photo.png',
  );
  await expect(topBar.getByRole('button', { name: 'Export' })).toBeVisible();
  await expect(dock.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.keyboard.press('t');
  await expect(topBar).toContainText('Edited just now');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'editor');
  await topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(home).toBeVisible();
});

test('T puts text in the middle, and its bar changes the words, the font and the look', async ({
  page,
}) => {
  const { selectionBar, layerRows, dock } = ui(page);
  await dock.getByRole('button', { name: 'Text' }).click();
  await expect(layerRows).toHaveCount(2);
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  const bar = selectionBar.getByRole('toolbar', { name: 'Text' });
  await bar.getByRole('textbox', { name: 'Text' }).fill('Hello there');
  await expect
    .poll(async () => (await textStep(page))?.values?.text)
    .toBe('Hello there');

  await bar.getByTitle('Font').click();
  await page.getByRole('option', { name: /Serif/ }).click();
  await expect
    .poll(async () => (await textStep(page))?.values?.font)
    .toBe('g:DM Serif Display');

  const shadow = bar.getByRole('button', { name: 'Shadow' });
  await shadow.click();
  await expect(shadow).toHaveAttribute('aria-pressed', 'true');
  await expect(bar.getByRole('button', { name: 'Plain' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'text bar');
});

test('Adjust rises over the dock: each setting on the ruler, and Reset in one undo', async ({
  page,
}) => {
  const { dock } = ui(page);
  /** The photo's own layer of a kind, as an agent reads it. */
  const own = async (toolId: string) =>
    stepsOf((await read(page)).layers).find((row) => row.toolId === toolId);
  await dock.getByRole('button', { name: 'Adjust' }).click();
  const pop = page.getByRole('dialog', { name: 'Adjust' });
  await expect(pop).toBeVisible();
  const reset = pop.getByRole('button', { name: 'Reset' });
  await expect(reset).toBeHidden();

  const brightness = pop.getByRole('button', { name: 'Brightness' });
  await expect(brightness).toHaveAttribute('aria-pressed', 'true');
  const ruler = pop.getByRole('slider');
  await expect(ruler).toHaveAccessibleName('Brightness');
  await pop.getByRole('button', { name: 'Contrast' }).click();
  await expect(ruler).toHaveAttribute('aria-valuenow', '0');
  await brightness.click();
  await ruler.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(ruler).toHaveAttribute('aria-valuenow', '10');
  await expect
    .poll(async () => (await own('layer:adjust'))?.values?.brightness)
    .toBe(10);

  // Another setting: its own value on the same ruler.
  await pop.getByRole('button', { name: 'Vignette' }).click();
  await expect(ruler).toHaveAccessibleName('Vignette');
  await expect(ruler).toHaveAttribute('aria-valuenow', '0');
  await ruler.focus();
  await page.keyboard.press('Home');
  await expect(ruler).toHaveAttribute('aria-valuenow', '-100');
  await expect
    .poll(async () => (await own('layer:vignette'))?.values?.amount)
    .toBe(-100);
  await expect(reset).toBeVisible();
  await expectNoCutText(page, 'Adjust');
  await expectNoHorizontalOverflow(page);

  await reset.click();
  await expect(reset).toBeHidden();
  await expect(ruler).toHaveAttribute('aria-valuenow', '0');
  // Back to the photo alone.
  expect((await read(page)).layers).toEqual([]);
  // Reset was one edit: one undo brings it all back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(ruler).toHaveAttribute('aria-valuenow', '-100');
  expect((await own('layer:adjust'))?.values?.brightness).toBe(10);

  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
});

test('Add: a shape goes on a layer of its own, with its bar', async ({
  page,
}) => {
  const { dock, layerRows, selectionBar } = ui(page);
  await dock.getByRole('button', { name: 'Add' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await expect(sheet).toBeVisible();
  for (const tab of ['Shapes', 'Images', 'Text']) {
    await sheet.getByRole('tab', { name: tab }).click();
    await expectNoCutText(page, `Add › ${tab}`);
  }
  await sheet.getByRole('tab', { name: 'Shapes' }).click();
  await sheet.getByRole('button', { name: 'Rectangle', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(layerRows).toHaveCount(2);
  await expect(selectionBar).toHaveAttribute('data-bar', 'shape');
  const outline = selectionBar.getByRole('button', { name: 'Outline' });
  await outline.click();
  await expect(outline).toHaveAttribute('aria-pressed', 'true');
  const shape = stepsOf((await read(page)).layers).find(
    (row) => row.toolId === 'layer:shape',
  );
  expect(Number(shape?.values?.strokeWidth)).toBeGreaterThan(0);
});

test('a shape on a moved smart object is picked where it shows', async ({
  page,
}) => {
  const { stage, selectionBar } = ui(page);
  const square = { width: 0.2, height: 0.2, rotation: 0 };
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: { placement: { x: 0.4, y: 0.4, ...square } },
      layerId: null,
    },
    'auto',
  );
  const { layerId } = added.data as { layerId: string };
  // Its layer moves what is on it to the top left, as a smart object.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: layerId,
      values: {
        source: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
        placement: { x: 0.05, y: 0.1, ...square },
      },
      props: null,
    },
    'auto',
  );
  const box = await stage.boundingBox();
  if (!box) throw new Error('no photo');
  const at = (x: number, y: number) =>
    page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  // Where it was laid out shows the photo: that picks the photo.
  await at(0.5, 0.5);
  await expect(selectionBar).not.toHaveAttribute('data-bar', 'shape');
  // Where it shows picks it, and a drag there leaves it where it is.
  await at(0.15, 0.2);
  await expect(selectionBar).toHaveAttribute('data-bar', 'shape');
  const before = stepsOf((await read(page)).layers).find(
    (row) => row.toolId === 'layer:shape',
  );
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4, {
    steps: 4,
  });
  await page.mouse.up();
  const after = stepsOf((await read(page)).layers).find(
    (row) => row.toolId === 'layer:shape',
  );
  expect(after?.values).toEqual(before?.values);
});

test('the layer stack selects, names, hides and offers the layer keys on a right-click', async ({
  page,
}) => {
  const { layers, layerRows, selectionBar } = ui(page);
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);

  // Thumbnails only, then with names.
  await layers.getByRole('button', { name: 'Show layer names' }).click();
  await expect(layerRows.last()).toContainText('Photo');
  await expectNoCutText(page, 'layer stack');

  // The photo: its own bar.
  await layerRows.last().getByRole('button', { name: 'Photo' }).click();
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
  await expect(layerRows.last().locator('[aria-current="true"]')).toHaveCount(
    1,
  );

  // The text: hidden from its row.
  const text = layerRows.first();
  await text.getByRole('button').first().click();
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  await text.getByRole('button', { name: 'Hide' }).click();
  await expect(text.getByRole('button', { name: 'Show' })).toBeVisible();
  expect(JSON.stringify((await read(page)).layers)).toContain('"hidden":true');

  // A right-click: duplicate, then delete.
  await text.click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Duplicate/ }).click();
  await expect(layerRows).toHaveCount(3);
  await layerRows.first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Delete/ }).click();
  await expect(layerRows).toHaveCount(2);
});

test('the dock: Select and the hand, then the tools, then Undo and Redo, each group apart', async ({
  page,
}) => {
  const { dock } = ui(page);
  const row = await dock.evaluate((bar) =>
    [...bar.children].map((child) =>
      child.getAttribute('aria-hidden') === 'true'
        ? '|'
        : child.getAttribute('aria-label'),
    ),
  );
  expect(row).toEqual([
    'Select',
    'Hand tool',
    '|',
    'Add',
    'Text',
    'Adjust',
    'Crop',
    '|',
    'Undo',
    'Redo',
  ]);
  // The view's bar only zooms.
  await expect(viewBar(page).getByRole('button')).toHaveCount(3);
});

test('an effect’s settings rise over the dock and leave the photo clear', async ({
  page,
}) => {
  const { dock, stage, selectionBar } = ui(page);
  const { data } = await callTool(
    page,
    'add_layer',
    { photoId: null, toolId: 'layer:lut', values: null, layerId: null },
    'auto',
  );
  await callTool(page, 'select', { photoId: null, id: data.stepId }, 'auto');
  await expect(selectionBar).toHaveAttribute('data-bar', 'effect');
  await expect(selectionBar.getByRole('region', { name: 'LUT' })).toBeVisible();
  const under = await dock.boundingBox();
  const photo = await stage.boundingBox();
  if (!under || !photo) throw new Error('not laid out');
  // Right over the dock, once it has risen, as Adjust and Crop open…
  await expect
    .poll(async () => {
      const box = await selectionBar.boundingBox();
      return Math.round(under.y - (box?.y ?? 0) - (box?.height ?? 0));
    })
    .toBe(16);
  const bar = await selectionBar.boundingBox();
  if (!bar) throw new Error('no bar');
  expect(bar.x + bar.width / 2).toBeCloseTo(under.x + under.width / 2, 0);
  // …so the top of the photo is never under it.
  expect(bar.y).toBeGreaterThan(photo.y + photo.height / 2);
});

test('Undo and Redo, on the dock and with the keys', async ({ page }) => {
  const { dock, layerRows } = ui(page);
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  await dock.getByRole('button', { name: 'Undo' }).click();
  await expect(layerRows).toHaveCount(1);
  await dock.getByRole('button', { name: 'Redo' }).click();
  await expect(layerRows).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(layerRows).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(layerRows).toHaveCount(2);
});

test('Crop rises over the dock with the frame on the photo: a ratio, a turn, a flip and straightening', async ({
  page,
}) => {
  const { selectionBar } = ui(page);
  await page.keyboard.press('c');
  const pop = page.getByRole('dialog', { name: 'Crop' });
  await expect(pop).toBeVisible();
  await expect(selectionBar).toHaveCount(0);
  const canvas = async () => JSON.stringify((await read(page)).canvas);
  await expect.poll(canvas).toContain('layer:crop');
  await expect(pop.getByRole('button', { name: 'Free' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  const square = pop.getByRole('button', { name: 'Square' });
  await square.click();
  await expect(square).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(canvas).toContain('"aspect":"1:1"');

  await pop.getByRole('button', { name: 'Rotate' }).click();
  await expect.poll(canvas).toContain('"rotate":270');
  const flip = pop.getByRole('button', { name: 'Flip' });
  await flip.click();
  await expect(flip).toHaveAttribute('aria-pressed', 'true');
  const straighten = pop.getByRole('slider', { name: 'Straighten' });
  await straighten.focus();
  await page.keyboard.press('ArrowRight');
  await expect(straighten).toHaveAttribute('aria-valuetext', '+1°');
  await expect.poll(canvas).toContain('"angle":1');
  // Turning keeps the crop's frame on the photo: the popover stays.
  await expect(pop).toBeVisible();
  await expectNoCutText(page, 'Crop');
  await expectNoHorizontalOverflow(page);

  // A press beside it leaves it open; Escape closes it.
  await page.mouse.click(5, 5);
  await expect(pop).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pop).toBeHidden();
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
});

test('Export saves the format and size picked, and a project file', async ({
  page,
}) => {
  const { topBar } = ui(page);
  // Where there is no GPU a notice says so over the editor: it waits for
  // nothing, takes no focus, and everything below goes on under it.
  const software = await page.evaluate(async () => {
    const { gpu } = navigator as unknown as {
      gpu?: {
        requestAdapter(): Promise<{
          info: { isFallbackAdapter?: boolean };
        } | null>;
      };
    };
    return (await gpu?.requestAdapter())?.info.isFallbackAdapter ?? false;
  });
  if (software) {
    const notice = page.getByRole('dialog', {
      name: 'This browser has no GPU the editor can use',
    });
    await expect(notice).toBeVisible();
    await expect(notice).not.toHaveAttribute('aria-modal', 'true');
    expect(
      await notice.evaluate((node) => node.contains(document.activeElement)),
    ).toBe(false);
  }
  await topBar.getByRole('button', { name: 'Export' }).click();
  const panel = page.getByRole('dialog', { name: 'Export' });
  await panel.getByRole('radio', { name: /^PNG/ }).click();
  await panel.getByRole('button', { name: 'Small' }).click();
  // What the file weighs, from the file itself.
  await expect(panel.getByText(/^About /)).toBeVisible();
  await expectNoCutText(page, 'Export');
  const [png] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save…' }).click(),
  ]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  await expect(panel).toBeHidden();

  await topBar.getByRole('button', { name: 'Export' }).click();
  await panel.getByRole('radio', { name: /^Project/ }).click();
  // Sizes are for pictures only.
  await expect(panel.getByRole('button', { name: 'Small' })).toBeDisabled();
  const [project] = await Promise.all([
    page.waitForEvent('download'),
    panel.getByRole('button', { name: 'Save…' }).click(),
  ]);
  expect(project.suggestedFilename()).toMatch(/\.toollyst$/);
});

test('All settings opens in place, beside the item, the photo still in view', async ({
  page,
}) => {
  const { selectionBar, dock } = ui(page);
  await page.keyboard.press('t');
  await selectionBar.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'All settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Text' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('textbox').first()).toBeVisible();
  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) =>
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height;
  // Once it has settled (it opens with a short zoom).
  await expect.poll(async () => (await panel.boundingBox())?.width).toBe(360);
  const [box, bar, tools] = await Promise.all([
    panel.boundingBox(),
    selectionBar.boundingBox(),
    dock.boundingBox(),
  ]);
  const view = page.viewportSize();
  if (!box || !bar || !tools || !view) throw new Error('not laid out');
  // Beside the item: the bar and the dock stay clear, all of it on screen.
  expect(overlaps(box, bar)).toBe(false);
  expect(box.y + box.height).toBeLessThanOrEqual(tools.y);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(box.height).toBeGreaterThan(300);
  // Nothing dims the editor: no modal backdrop.
  await expect(page.locator('[data-slot="sheet-overlay"]')).toHaveCount(0);
  await expectNoCutText(page, 'All settings');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('a pasted picture goes on the photo as a layer of its own', async ({
  page,
}) => {
  const { layerRows } = ui(page);
  await pasteOnly(page, [solidPhoto('logo.png', 60, 60, [20, 120, 220])]);
  await expect(layerRows).toHaveCount(2);
  const { photos } = (await callTool(page, 'list_photos', {}, 'ask')).data as {
    photos: unknown[];
  };
  expect(photos).toHaveLength(1);
  expect(JSON.stringify((await read(page)).layers)).toContain('layer:bitmap');
});

test('the top bar ends with Export, then the feedback and settings icons', async ({
  page,
}) => {
  const { topBar } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('one.png', 640, 400)]);
  const exportButton = topBar.getByRole('button', { name: 'Export' });
  const feedback = topBar.getByRole('button', { name: 'Send feedback' });
  const settings = topBar.getByRole('button', { name: 'Settings' });
  const [exportBox, feedbackBox, settingsBox, barBox] = await Promise.all([
    exportButton.boundingBox(),
    feedback.boundingBox(),
    settings.boundingBox(),
    topBar.boundingBox(),
  ]);
  // Feedback past Export, the two never touching; Settings at the bar's end.
  expect(feedbackBox?.x ?? 0).toBeGreaterThan(
    (exportBox?.x ?? 0) + (exportBox?.width ?? 0) + 8,
  );
  expect(settingsBox?.x ?? 0).toBeGreaterThan(feedbackBox?.x ?? 0);
  expect(
    (barBox?.x ?? 0) + (barBox?.width ?? 0) - (settingsBox?.x ?? 0),
  ).toBeLessThan(56);
  await feedback.click();
  await expect(
    page.getByRole('dialog', { name: 'Send feedback' }),
  ).toBeVisible();
});

test('the bar beside a selection near the photo’s side stays on the stage', async ({
  page,
}) => {
  // The photo as wide as the stage: its side is the stage's side.
  await page.setViewportSize({ width: 1024, height: 720 });
  const { selectionBar, dock } = ui(page);
  await dock.getByRole('button', { name: 'Text' }).click();
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  const text = await textStep(page);
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: text?.stepId,
      values: {
        placement: { x: 0, y: 0.45, width: 0.12, height: 0.08, rotation: 0 },
      },
    },
    'auto',
  );
  const stage = page.locator('[data-stage]').first();
  await expect
    .poll(async () => {
      const [bar, room] = await Promise.all([
        selectionBar.boundingBox(),
        stage.boundingBox(),
      ]);
      if (!bar || !room) return null;
      return {
        left: bar.x >= room.x,
        right: bar.x + bar.width <= room.x + room.width,
      };
    })
    .toEqual({ left: true, right: true });
});

/** Opens a photo larger than the stage, so it fits below 100%. */
async function openLarge(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [photo('large.png', 3000, 2000)]);
}

const viewBar = (page: Page) =>
  ui(page).editor.getByRole('toolbar', { name: 'Zoom' });

/** The level the view bar shows, as its name says it. */
const levelOf = async (page: Page) =>
  (await page.getByTestId('zoom-level').getAttribute('aria-label'))?.split(
    ',',
  )[0];

/** A press with the left button, moved by `dx`, `dy`. */
async function dragBy(
  page: Page,
  from: { x: number; y: number },
  dx: number,
  dy: number,
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 6 });
  await page.mouse.up();
}

test('the view bar zooms in and out, shows the level, and fits again', async ({
  page,
}) => {
  await openLarge(page);
  const bar = viewBar(page);
  const { stage } = ui(page);
  await expect(page.getByTestId('zoom-level')).toHaveAttribute(
    'aria-label',
    '30%, fit on screen',
  );
  const fitted = await stage.boundingBox();

  await bar.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => levelOf(page)).toBe('33%');
  await bar.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => levelOf(page)).toBe('50%');
  expect((await stage.boundingBox())?.width).toBeCloseTo(1500, 0);
  await bar.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => levelOf(page)).toBe('33%');

  // The level fits the photo again, where it was.
  await page.getByTestId('zoom-level').click();
  await expect.poll(() => levelOf(page)).toBe('30%');
  expect(await stage.boundingBox()).toEqual(fitted);
  await expectNoCutText(page, 'view bar');
  await expectNoHorizontalOverflow(page);
});

test('the view bar never meets the dock or the layer stack, at any width', async ({
  page,
}) => {
  const { dock, layers } = ui(page);
  const apart = (
    a: { x: number; y: number; width: number; height: number } | null,
    b: { x: number; y: number; width: number; height: number } | null,
  ) =>
    !!a &&
    !!b &&
    (a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y);
  for (const width of [1280, 1024, 860, 700, 420]) {
    await page.setViewportSize({ width, height: 700 });
    await expect
      .poll(async () => {
        const bar = await viewBar(page).boundingBox();
        return (
          apart(bar, await dock.boundingBox()) &&
          apart(bar, await layers.boundingBox())
        );
      }, `${width}px`)
      .toBe(true);
  }
});

test('in a short window the photo moves off the dock, a little at fit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await openLarge(page);
  const { stage, dock } = ui(page);
  const dockTop = (await dock.boundingBox())?.y ?? 0;
  const fitted = await stage.boundingBox();
  if (!fitted) throw new Error('no photo');
  // Fitted, it is clear of the dock and of the view's bar.
  expect(fitted.y + fitted.height).toBeLessThan(dockTop);
  const barTop = (await viewBar(page).boundingBox())?.y ?? 0;
  expect(fitted.y + fitted.height).toBeLessThan(barTop);

  // The hand moves a fitted photo a little, and no further.
  await page.keyboard.press('h');
  const middle = { x: 512, y: 300 };
  await dragBy(page, middle, 0, -400);
  const moved = await stage.boundingBox();
  expect(moved?.width).toBe(fitted.width);
  expect(fitted.y - (moved?.y ?? 0)).toBeCloseTo(96, 0);
  expect(await levelOf(page)).toBe('20%');

  // Zoomed in, it runs under the dock; the hand brings its bottom out.
  await page.getByTestId('zoom-level').click();
  await viewBar(page).getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(async () => {
      const box = await stage.boundingBox();
      return (box?.y ?? 0) + (box?.height ?? 0);
    })
    .toBeGreaterThan(dockTop);
  await dragBy(page, middle, 0, -200);
  const out = await stage.boundingBox();
  expect((out?.y ?? 0) + (out?.height ?? 0)).toBeLessThan(dockTop);
});

test('the hand moves the view and never selects or edits', async ({ page }) => {
  const { dock, stage, selectionBar } = ui(page);
  await page.keyboard.press('t');
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  const before = await textStep(page);
  const hand = dock.getByRole('button', { name: 'Hand tool' });
  await hand.click();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await expect(dock.getByRole('button', { name: 'Select' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  const layer = page.getByTestId('stage-hand');
  await expect(layer).toHaveCSS('cursor', 'grab');

  // A drag on the text moves the view, not the text.
  const from = await stage.boundingBox();
  if (!from) throw new Error('no photo');
  const middle = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 30, middle.y + 20, { steps: 4 });
  await expect(layer).toHaveCSS('cursor', 'grabbing');
  await page.mouse.up();
  await expect(layer).toHaveCSS('cursor', 'grab');
  const to = await stage.boundingBox();
  expect((to?.x ?? 0) - from.x).toBeCloseTo(30, 0);
  expect((to?.y ?? 0) - from.y).toBeCloseTo(20, 0);
  expect((await textStep(page))?.values).toEqual(before?.values);

  // A click on the photo or off it picks nothing.
  await page.mouse.click(from.x + 10, from.y + 10);
  await page.mouse.click(from.x - 40, from.y + 40);
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');

  // Select puts the hand down.
  await dock.getByRole('button', { name: 'Select' }).click();
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  await expect(layer).toHaveCount(0);
});

test('the view keys: ⌘+, ⌘−, ⌘0, H and Space, never while typing', async ({
  page,
}) => {
  await openLarge(page);
  const { dock } = ui(page);
  const hand = dock.getByRole('button', { name: 'Hand tool' });
  const select = dock.getByRole('button', { name: 'Select' });
  await page.keyboard.press('ControlOrMeta+=');
  await expect.poll(() => levelOf(page)).toBe('33%');
  await page.keyboard.press('ControlOrMeta+=');
  await expect.poll(() => levelOf(page)).toBe('50%');
  await page.keyboard.press('ControlOrMeta+-');
  await expect.poll(() => levelOf(page)).toBe('33%');
  await page.keyboard.press('ControlOrMeta+0');
  await expect.poll(() => levelOf(page)).toBe('30%');

  await page.keyboard.press('h');
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('h');
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.down('Space');
  await expect(page.getByTestId('stage-hand')).toBeVisible();
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.up('Space');
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);

  // Typing: the keys are the words'.
  await page.keyboard.press('t');
  const words = ui(page)
    .selectionBar.getByRole('toolbar', { name: 'Text' })
    .getByRole('textbox', { name: 'Text' });
  await words.fill('');
  await words.press('h');
  await words.press('Space');
  await words.press('ControlOrMeta+=');
  await expect(words).toHaveValue('h ');
  await expect(hand).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('stage-hand')).toHaveCount(0);
  expect(await levelOf(page)).toBe('30%');
});
