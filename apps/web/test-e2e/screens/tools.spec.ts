import type { Page } from '@playwright/test';
import {
  addText,
  callTool,
  expect,
  openWithPicker,
  settle,
  stubEraseModel,
  test,
  ui,
} from '../fixtures';
import { documentNow, parts, takeMask } from '../masks/mask';
import { type Row, scene, steps, toolIds } from './add-sheet';
import { pickStep } from './column';

/*
 * The tools in hand on the photo (docs/build/items/S-01.md): one at a time,
 * their state the photo's own, every drag one undo and one Escape, and an
 * agent's edits kept whatever the hand is doing.
 */

const auto = async (
  page: Page,
  name: string,
  args: Record<string, unknown>,
) => {
  const result = await callTool(page, name, args, 'auto');
  if (result.isError) throw new Error(result.text);
  return result;
};

const add = (page: Page, toolId: string, values: unknown = null) =>
  auto(page, 'add_layer', { photoId: null, toolId, values, layerId: null });

const box = (x: number, y: number, side = 0.2) => ({
  placement: { x, y, width: side, height: side, rotation: 0 },
});

/** A place on the photo as shown, 0–1 across and down, on the screen. */
async function onScreen(page: Page, x: number, y: number) {
  const photo = await ui(page).stage.boundingBox();
  if (!photo) throw new Error('no photo');
  return { x: photo.x + photo.width * x, y: photo.y + photo.height * y };
}

/** Presses at the first place and moves to the others, the pointer still down. */
async function pull(page: Page, ...places: [x: number, y: number][]) {
  const [first, ...rest] = places;
  const from = await onScreen(page, ...first);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const each of rest) {
    const to = await onScreen(page, ...each);
    await page.mouse.move(to.x, to.y, { steps: 5 });
  }
}

async function stroke(page: Page, ...places: [x: number, y: number][]) {
  await pull(page, ...places);
  await page.mouse.up();
}

const valuesOf = async (page: Page, toolId: string) =>
  (await steps(page)).filter((row) => row.toolId === toolId);
const placeOf = (row: Row | undefined) =>
  (row?.values as { placement?: { x: number; y: number } } | undefined)
    ?.placement ?? { x: Number.NaN, y: Number.NaN };

const eraser = (page: Page) => page.locator('[data-retouch-stage]');
const brushStage = eraser;

/** Erase, from the photo's own bar: what is painted waits for Done. */
async function erase(page: Page) {
  const { editor, column } = ui(page);
  const corner = await onScreen(page, 0.03, 0.97);
  await page.mouse.click(corner.x, corner.y);
  await editor.getByRole('button', { name: 'Erase', exact: true }).click();
  await expect(eraser(page)).toBeVisible();
  const gathers = column.locator('[data-erase-gathers]');
  if ((await gathers.getAttribute('aria-checked')) !== 'true') {
    await gathers.click();
  }
}

const painted = (page: Page, count: number) =>
  expect
    .poll(async () => {
      const [paint] = await valuesOf(page, 'layer:paint');
      const { data } = await callTool(
        page,
        'get_photo',
        { photoId: null, detail: paint?.stepId ?? null },
        'ask',
      );
      return (data as { values?: { strokes?: unknown[] } }).values?.strokes
        ?.length;
    })
    .toBe(count);

/** Strokes painted to erase that wait. */
const toErase = async (page: Page, count: number) => {
  const waits = page.locator('canvas[data-strokes-over]');
  if (!count) await expect(waits).toHaveCount(0);
  else await expect(waits).toHaveAttribute('data-strokes-over', String(count));
};

const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z');
const redo = (page: Page) => page.keyboard.press('Shift+ControlOrMeta+z');

test('what is painted to erase stays with its photo when another comes up', async ({
  page,
}) => {
  await stubEraseModel(page);
  await page.goto('/');
  await openWithPicker(page, [
    scene(640, 400, 'one.png'),
    scene(640, 400, 'two.png'),
  ]);
  const { data } = await callTool(page, 'list_photos', {}, 'ask');
  const [one, two] = (data.photos as { photoId: string }[]).map(
    ({ photoId }) => photoId,
  );
  const show = (photoId: string) =>
    auto(page, 'show', { what: 'photo', photoId });
  await erase(page);
  await stroke(page, [0.2, 0.7], [0.4, 0.8]);
  await stroke(page, [0.6, 0.7], [0.7, 0.8]);
  await toErase(page, 2);
  await show(one);
  await expect(ui(page).editor.getByText('one.png').first()).toBeVisible();
  await expect(eraser(page)).toHaveCount(0);
  await expect(
    ui(page).editor.getByRole('button', { name: 'Done', exact: true }),
  ).toHaveCount(0);
  await show(two);
  await toErase(page, 2);
  // Its keys are heard a moment after it shows.
  await settle(page);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await toolIds(page)).some((id) => id !== undefined))
    .toBe(true);
  await show(one);
  expect(await toolIds(page)).toEqual([]);
});

test('an agent’s edit stays while several are dragged, and after Escape', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await add(page, 'layer:shape', box(0.1, 0.1));
  await add(page, 'layer:shape', box(0.6, 0.1));
  const { stage } = ui(page);
  const photo = await stage.boundingBox();
  if (!photo) throw new Error('no photo');
  const at = (x: number) => ({ x: photo.width * x, y: photo.height * 0.2 });
  await stage.click({ position: at(0.2) });
  await stage.click({ position: at(0.7), modifiers: ['Shift'] });
  await expect(page.getByTestId('group-box')).toBeVisible();

  await pull(page, [0.2, 0.2], [0.2, 0.3]);
  await add(page, 'layer:vignette');
  await stage.hover({ position: at(0.2), force: true, trial: true });
  const on = await onScreen(page, 0.2, 0.4);
  await page.mouse.move(on.x, on.y, { steps: 5 });
  await page.mouse.up();
  expect(await toolIds(page)).toContain('layer:vignette');
  for (const row of await valuesOf(page, 'layer:shape')) {
    expect(placeOf(row).y).toBeCloseTo(0.3, 1);
  }
});

test('an agent’s edit stays when the drag it came in is called off', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await add(page, 'layer:shape', box(0.1, 0.1));
  await pull(page, [0.2, 0.2], [0.4, 0.4]);
  await add(page, 'layer:vignette');
  const on = await onScreen(page, 0.5, 0.5);
  await page.mouse.move(on.x, on.y, { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await toolIds(page)).toContain('layer:vignette');
  const [shape] = await valuesOf(page, 'layer:shape');
  expect(placeOf(shape).x).toBeCloseTo(0.1, 2);
  // The agent's is the last edit, and takes back nothing of the hand's.
  await undo(page);
  expect(await toolIds(page)).not.toContain('layer:vignette');
  const [left] = await valuesOf(page, 'layer:shape');
  expect(placeOf(left).x).toBeCloseTo(0.1, 2);
});

test('an agent’s stroke stays while a hand paints another', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await add(page, 'layer:paint', { strokes: [] });
  // Its bar's button, or the brush's own key.
  const chip = ui(page).editor.getByRole('button', { name: /^(Brush|Paint)/ });
  await chip.first().click();
  await stroke(page, [0.2, 0.2], [0.4, 0.2]);
  await painted(page, 1);
  await pull(page, [0.2, 0.4], [0.3, 0.4]);
  const [paint] = await valuesOf(page, 'layer:paint');
  await auto(page, 'set_values', {
    photoId: null,
    stepId: paint.stepId,
    values: {
      strokes: [
        { size: 5, points: [0.2, 0.2, 0.4, 0.2] },
        { size: 5, points: [0.2, 0.8, 0.5, 0.8] },
      ],
    },
    props: null,
  });
  await painted(page, 2);
  const on = await onScreen(page, 0.5, 0.4);
  await page.mouse.move(on.x, on.y, { steps: 5 });
  await page.mouse.up();
  await painted(page, 3);
});

test('one layer picked in the stack after several is the one Delete takes', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  for (const x of [0.05, 0.4, 0.75]) {
    await add(page, 'layer:shape', box(x, 0.1));
  }
  const { stage, layerRows } = ui(page);
  const photo = await stage.boundingBox();
  if (!photo) throw new Error('no photo');
  const at = (x: number) => ({ x: photo.width * x, y: photo.height * 0.2 });
  await stage.click({ position: at(0.15) });
  await stage.click({ position: at(0.5), modifiers: ['Shift'] });
  // The last added is on top of the stack.
  await layerRows.first().getByRole('button').first().click();
  await page.keyboard.press('Delete');
  const left = (await valuesOf(page, 'layer:shape')).map((row) =>
    Math.round(placeOf(row).x * 100),
  );
  expect(left).toEqual([5, 40]);
});

/** Every step and its values, as text to compare. */
const written = documentNow;

type Kind = {
  name: string;
  /** Puts it on the photo, its handle in reach. */
  put: (page: Page) => Promise<unknown>;
  /** From the handle, to two places on the photo. */
  from: [number, number];
  to: [[number, number], [number, number]];
};

/** A correction with a mask of one part, that part in hand: a mask is changed with its tool alone. */
async function addMasked(page: Page, values: Record<string, unknown>) {
  await add(page, 'layer:hue', values);
  await takeMask(page);
  const part = parts(page).locator('[aria-pressed]').first();
  await part.click();
  await expect(part).toHaveAttribute('aria-pressed', 'true');
}

const KINDS: Kind[] = [
  {
    name: 'a box',
    put: (page) => add(page, 'layer:shape', box(0.1, 0.1)),
    from: [0.2, 0.2],
    to: [
      [0.4, 0.3],
      [0.5, 0.5],
    ],
  },
  {
    name: 'a box’s corner',
    put: (page) => add(page, 'layer:shape', box(0.1, 0.1)),
    from: [0.3, 0.3],
    to: [
      [0.4, 0.45],
      [0.6, 0.6],
    ],
  },
  {
    name: 'several in one box',
    put: async (page) => {
      await add(page, 'layer:shape', box(0.1, 0.1));
      await add(page, 'layer:shape', box(0.6, 0.1));
      const [one, two] = [
        await onScreen(page, 0.2, 0.2),
        await onScreen(page, 0.7, 0.2),
      ];
      await page.mouse.click(one.x, one.y);
      await page.keyboard.down('Shift');
      await page.mouse.click(two.x, two.y);
      await page.keyboard.up('Shift');
      await expect(page.getByTestId('group-box')).toBeVisible();
    },
    from: [0.2, 0.2],
    to: [
      [0.2, 0.35],
      [0.25, 0.5],
    ],
  },
  {
    name: 'the crop’s frame',
    put: async (page) => {
      await page.keyboard.press('c');
      await expect(
        ui(page).stage.getByRole('button', { name: /frame/ }),
      ).toBeVisible();
    },
    from: [1, 1],
    to: [
      [0.9, 0.85],
      [0.7, 0.7],
    ],
  },
  {
    name: 'a mask’s ellipse',
    put: (page) =>
      addMasked(page, {
        mask: 'ellipse',
        maskArea: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
      }),
    from: [0.35, 0.35],
    to: [
      [0.5, 0.4],
      [0.6, 0.6],
    ],
  },
  {
    name: 'a gradient’s end',
    put: (page) =>
      addMasked(page, {
        mask: 'linear',
        maskLine: { x1: 0.2, y1: 0.3, x2: 0.7, y2: 0.3 },
      }),
    from: [0.7, 0.3],
    to: [
      [0.6, 0.5],
      [0.8, 0.7],
    ],
  },
  {
    name: 'a point',
    put: (page) =>
      add(page, 'layer:distort', {
        method: 'pinch',
        centerX: 30,
        centerY: 30,
      }),
    from: [0.3, 0.3],
    to: [
      [0.4, 0.4],
      [0.6, 0.5],
    ],
  },
  {
    name: 'a mask’s brush',
    put: async (page) => {
      await add(page, 'layer:hue');
      await takeMask(page);
    },
    from: [0.3, 0.3],
    to: [
      [0.4, 0.4],
      [0.6, 0.5],
    ],
  },
  {
    name: 'the brush',
    put: async (page) => {
      await add(page, 'layer:paint', { strokes: [] });
      await page.keyboard.press('b');
      await expect(brushStage(page)).toBeVisible();
    },
    from: [0.3, 0.3],
    to: [
      [0.4, 0.4],
      [0.6, 0.5],
    ],
  },
];

for (const { name, put, from, to } of KINDS) {
  test(`dragging ${name}: one undo however long it rests, and none when called off`, async ({
    page,
  }) => {
    await page.goto('/');
    await openWithPicker(page, [scene()]);
    await put(page);
    const before = await written(page);
    const same = () => expect.poll(() => written(page)).toBe(before);

    // Called off: by Escape, then by a call that takes the pointer.
    await pull(page, from, ...to);
    await page.keyboard.press('Escape');
    await same();
    await page.mouse.up();
    await same();
    await pull(page, from, ...to);
    await page.evaluate(() =>
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })),
    );
    await same();
    await page.mouse.up();
    await same();

    // Longer on the way than edits of one value merge for.
    await pull(page, from, to[0]);
    await page.waitForTimeout(2000);
    const on = await onScreen(page, ...to[1]);
    await page.mouse.move(on.x, on.y, { steps: 5 });
    await page.mouse.up();
    const first = await written(page);
    expect(first).not.toBe(before);
    await undo(page);
    await same();

    // Two, one right after the other.
    await redo(page);
    await expect.poll(() => written(page)).toBe(first);
    await undo(page);
    await same();
    await stroke(page, from, to[0]);
    const one = await written(page);
    expect(one).not.toBe(before);
    await stroke(page, name.includes('brush') ? from : to[0], to[1]);
    expect(await written(page)).not.toBe(one);
    await undo(page);
    await expect.poll(() => written(page)).toBe(one);
    await undo(page);
    await same();
  });
}

test('Undo while erasing takes the last stroke, then the photo’s own edits', async ({
  page,
}) => {
  await stubEraseModel(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await add(page, 'layer:vignette');
  await erase(page);
  await stroke(page, [0.2, 0.7], [0.4, 0.8]);
  await stroke(page, [0.6, 0.7], [0.7, 0.8]);
  await undo(page);
  await toErase(page, 1);
  await redo(page);
  await toErase(page, 2);
  const { dock } = ui(page);
  await dock.getByRole('button', { name: 'Undo' }).click();
  await toErase(page, 1);
  expect(await toolIds(page)).toEqual(['layer:vignette']);
  await undo(page);
  await toErase(page, 0);
  await undo(page);
  await expect.poll(() => toolIds(page)).toEqual([]);

  // Escape puts the tool down, and what is painted goes: nothing is lost.
  await stroke(page, [0.2, 0.7], [0.4, 0.8]);
  await page.keyboard.press('Escape');
  await expect(eraser(page)).toHaveCount(0);
  await expect.poll(() => toolIds(page)).toEqual(['layer:inpaint']);
});

test('another tool finishes what is painted to erase, and T puts one text each time', async ({
  page,
}) => {
  await stubEraseModel(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await erase(page);
  await stroke(page, [0.2, 0.7], [0.4, 0.8]);
  await addText(page);
  await expect(eraser(page)).toHaveCount(0);
  await expect
    .poll(async () => (await toolIds(page)).length)
    .toBeGreaterThan(1);
  const texts = async () => (await valuesOf(page, 'layer:text')).length;
  expect(await texts()).toBe(1);
  await addText(page, { another: true });
  await expect.poll(texts).toBe(2);
  await undo(page);
  await expect.poll(texts).toBe(1);
});

test('B paints: the first stroke with its layer, one undo; none, nothing left', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const before = await written(page);
  await page.keyboard.press('b');
  await expect(brushStage(page)).toBeVisible();
  await page.keyboard.press('v');
  await expect(brushStage(page)).toHaveCount(0);
  expect(await written(page)).toBe(before);

  await page.keyboard.press('b');
  await stroke(page, [0.2, 0.2], [0.4, 0.2]);
  await expect.poll(() => toolIds(page)).toContain('layer:paint');
  await painted(page, 1);
  await undo(page);
  await expect.poll(() => written(page)).toBe(before);
  await redo(page);
  await stroke(page, [0.2, 0.4], [0.4, 0.4]);
  await painted(page, 2);

  // Locked or hidden, it says why and paints nothing.
  const [{ stepId }] = await valuesOf(page, 'layer:paint');
  await auto(page, 'select', { photoId: null, id: stepId, same: null });
  await page.keyboard.press('/');
  await stroke(page, [0.2, 0.6], [0.4, 0.6]);
  await expect(page.getByText('This layer is locked')).toBeVisible();
  await painted(page, 2);
  await page.keyboard.press('/');
  await auto(page, 'set_hidden', { photoId: null, id: stepId, hidden: true });
  await stroke(page, [0.2, 0.6], [0.4, 0.6]);
  await expect(page.getByText('This layer is hidden')).toBeVisible();
  await painted(page, 2);
});

test('Erase and the brush keep a size each', async ({ page }) => {
  await stubEraseModel(page);
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const sized = async () => {
    await stroke(page, [0.2, 0.7], [0.4, 0.8]);
    return page.evaluate(() => {
      const circle = document.querySelector<HTMLElement>('[data-brush-ring]');
      return Number.parseFloat(circle?.style.width ?? '');
    });
  };
  await page.keyboard.press('b');
  const small = await sized();
  await page.keyboard.press('j');
  for (let i = 0; i < 12; i++) await page.keyboard.press(']');
  const large = await sized();
  expect(large).toBeGreaterThan(small * 2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('b');
  expect(await sized()).toBeCloseTo(small, 1);
  await page.keyboard.press('j');
  expect(await sized()).toBeCloseTo(large, 1);
});

test('Crop ends when a layer is selected, what was cropped kept', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await add(page, 'layer:shape', box(0.2, 0.2));
  await page.keyboard.press('c');
  const { column, layerRows } = ui(page);
  // Its tile: over its options it is named again, beside its group's other.
  const crop = column
    .getByRole('toolbar', { name: 'Photo tools' })
    .getByRole('button', { name: 'Crop', exact: true });
  await expect(crop).toHaveAttribute('aria-pressed', 'true');
  await stroke(page, [1, 1], [0.8, 0.8]);
  await layerRows.first().getByRole('button').first().click();
  await expect(crop).toHaveAttribute('aria-pressed', 'false');
  expect(await toolIds(page)).toContain('layer:crop');
  await page.keyboard.press('c');
  await page.keyboard.press('Escape');
  await expect(crop).toHaveAttribute('aria-pressed', 'false');
  expect(await toolIds(page)).toContain('layer:crop');
});

test('Escape puts the tool down while a toast is saying something', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  const { column, selectionBar } = ui(page);
  // Nothing lies off the canvas to be shown.
  await add(page, 'layer:shape', box(0.2, 0.2));
  await pickStep(page, 'source');
  await column.locator('[data-feature="reveal-all"]').click();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(1);
  await page.locator('body').press('b');
  await expect(selectionBar).toHaveAttribute('data-bar', 'brush');
  await page.keyboard.press('Escape');
  await expect(selectionBar).toHaveAttribute('data-bar', 'photo');
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(1);
});
