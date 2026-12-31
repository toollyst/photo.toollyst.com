import type { Page } from '@playwright/test';
import {
  addLayer,
  call,
  exported,
  keepModels,
  modelsKept,
  setValues,
  standInLibRaw,
  start,
} from '../engine/agent';
import { keptFinders, standInFoundModels } from '../files/found-models';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  settle,
  stubFaceModel,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { areaStage, type XY } from '../selection/area-draw';
import {
  apart,
  type Box,
  keepPicture,
  openAgain,
  openKept,
} from '../selection/area-work';
import { openThings } from '../selection/find';
import {
  addPart,
  documentNow,
  keepHeldMask,
  maskInHand,
  masksApart,
  partNames,
  parts,
  rested,
  rowMask,
  rub,
  takeMask,
  undos,
  way,
} from './mask';

/*
 * A layer's mask where it ends (docs/build/items/S-24.md): masks of every
 * kind from before, a layer that holds none, a photo's own light under one,
 * no mouse, and the longest words in the narrowest column.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const SIZE: XY = [600, 400];
const BOX = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };

const area = (shape: Record<string, unknown>) => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** A mask of each kind, as they were written before there was a tool for them; but pixels, which only a hand has (`mask-ends.test.ts` of `@photo/doc`). */
const kindsOf = (layer: string) =>
  ({
    rect: { mask: 'rect', maskArea: BOX, maskFeather: 5 },
    ellipse: { mask: 'ellipse', maskArea: BOX, maskInvert: true },
    linear: {
      mask: 'linear',
      maskLine: { x1: 0.1, y1: 0.2, x2: 0.7, y2: 0.8 },
    },
    subject: { mask: 'subject', maskFeather: 1 },
    background: { mask: 'background', maskInvert: true },
    brush: {
      mask: 'brush',
      maskStrokes: [
        { erase: false, size: 40, points: [0.2, 0.2, 0.6, 0.5], soft: 50 },
        { erase: true, size: 10, points: [0.3, 0.3] },
      ],
      maskFeather: 2,
    },
    clipping: { mask: 'layer', maskLayer: layer, maskFeather: 1 },
    vector: {
      mask: 'path',
      maskPath: [
        {
          closed: true,
          points: [
            { x: 0.1, y: 0.1, out: { x: 0.4, y: 0 } },
            { x: 0.9, y: 0.2 },
            { x: 0.5, y: 0.9 },
          ],
        },
      ],
      maskFeather: 0,
      maskInvert: true,
    },
    area: {
      mask: 'area',
      maskSelection: { ...area({ kind: 'ellipse', rect: BOX }), feather: 3 },
      maskInvert: true,
    },
  }) as Record<string, Record<string, unknown>>;

test('a mask of any kind from before is as it was once what was painted on it is taken out, and once it is off and on', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await openThings(page, { items: ALL });
  const shape = (await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#ffcc00',
    placement: { x: 0.3, y: 0.2, width: 0.4, height: 0.5, rotation: 10 },
  })) as { stepId: string };
  const { stepId } = (await addLayer(page, 'layer:fill', {
    color: '#0044ff',
  })) as { stepId: string };
  const brush = parts(page).last().locator('[aria-pressed]').first();
  for (const [kind, values] of Object.entries(kindsOf(shape.stepId))) {
    await setValues(page, stepId, {
      mask: 'none',
      maskFeather: 0,
      maskInvert: false,
      ...values,
    });
    await rested(page);
    await keepPicture(page, 'before');
    const document = await documentNow(page);
    if (!(await maskInHand(page).isVisible())) await takeMask(page);
    expect(await documentNow(page), kind).toBe(document);
    const rows = await parts(page).count();
    expect(rows, kind).toBeGreaterThan(0);
    // Where none of it shows there is nothing to hide.
    await way(page, 'show').click();
    await rub(page, SIZE, [
      [80, 330],
      [420, 60],
    ]);
    await expect(parts(page), kind).toHaveCount(rows + 1);
    await rested(page);
    await keepPicture(page, 'painted');
    expect((await apart(page, 'before', 'painted')).count, kind).not.toBe(0);
    await brush.click();
    await page.keyboard.press('Delete');
    await expect(parts(page), kind).toHaveCount(rows);
    await rested(page);
    await keepPicture(page, 'after');
    expect(await apart(page, 'before', 'after'), kind).toMatchObject({
      count: 0,
    });
    const off = maskInHand(page).locator('[data-mask-off]');
    await off.click();
    await expect(off).toHaveAttribute('aria-pressed', 'true');
    await off.click();
    await expect(off).toHaveAttribute('aria-pressed', 'false');
    await rested(page);
    await keepPicture(page, 'on');
    expect(await apart(page, 'before', 'on'), kind).toMatchObject({ count: 0 });
  }
});

test('a blur, which holds no mask, takes one on a layer of its own with its first part, one undo', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await keepPicture(page, 'plain');
  await addLayer(page, 'layer:blur', { radius: 3 });
  await rested(page);
  await keepPicture(page, 'blurred');
  const edits = await undos(page);
  await takeMask(page);
  await expect(parts(page)).toHaveCount(0);
  expect(await undos(page)).toBe(edits);
  await addPart(page, 'sky');
  await expect(parts(page)).toHaveCount(1);
  expect(await undos(page)).toBe(edits + 1);
  await rested(page);
  await keepPicture(page, 'masked');
  // The sky is its upper half, softly ended: there it is blurred, and nowhere else.
  const sky: Box = [0, 0, 600, 202];
  expect(await apart(page, 'plain', 'masked', sky)).toMatchObject({
    outside: 0,
  });
  expect((await apart(page, 'plain', 'masked')).count).toBeGreaterThan(0);
  await expect(rowMask(page, /^Mask of/)).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await rested(page);
  await keepPicture(page, 'back');
  expect(await apart(page, 'blurred', 'back')).toMatchObject({ count: 0 });
  // Still in hand, for another first part.
  await expect(parts(page)).toHaveCount(0);
  await addPart(page, 'linear');
  await expect(parts(page)).toHaveCount(1);
});

/** Goes to a control with Tab alone, as one without a mouse does. */
async function tabTo(page: Page, control: string) {
  for (let i = 0; i < 90; i++) {
    const there = await page.evaluate(
      (control) => !!document.activeElement?.matches(control),
      control,
    );
    if (there) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`no way to ${control} by Tab`);
}

test('with the keyboard alone: the mask taken, a part put in, switched off, all of it inverted', async ({
  page,
}) => {
  await openThings(page, { items: ALL });
  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await page.keyboard.press('q');
  await expect(maskInHand(page)).toBeVisible();
  await tabTo(page, '[data-add-part]');
  await page.keyboard.press('Enter');
  const list = page.locator('[data-add]').first();
  await expect(list).toBeVisible();
  await tabTo(page, '[data-add="linear"]');
  await page.keyboard.press('Enter');
  await expect(parts(page)).toHaveCount(1);
  // Gone, the list has given the focus back.
  await expect(list).toHaveCount(0);
  await settle(page);
  await tabTo(page, '[aria-label="Turn Linear gradient off"]');
  await page.keyboard.press('Enter');
  const on = parts(page).getByRole('button', {
    name: 'Turn Linear gradient on',
  });
  // The same place has the way back, still in hand.
  await expect(on).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(on).toHaveCount(0);
  await tabTo(page, '[data-mask-invert]');
  await page.keyboard.press('Enter');
  // What was added is taken away: the list says what shows.
  await expect(parts(page).locator('[data-op="subtract"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Only its first part, off and on, and the turn: an undo each.
  expect(await undos(page)).toBe(5);
  await page.keyboard.press('Escape');
  await expect(areaStage(page)).toHaveCount(0);
});

test('a RAW’s exposure dragged under a mask: what was found is as it was, and no model runs', async ({
  page,
}) => {
  const models = await standInFoundModels(page, {});
  await stubFaceModel(page, []);
  await keepModels(page, keptFinders(ALL));
  await standInLibRaw(
    page,
    300,
    200,
    Array.from({ length: 300 * 200 }, (_, i) =>
      i < 150 * 200 ? [21000, 30000, 47000] : [30000, 21000, 9000],
    ).flat(),
  );
  await start(page);
  await modelsKept(page);
  await openWithPicker(page, [
    {
      name: 'scene.arw',
      mimeType: 'image/x-raw',
      buffer: Buffer.from('not really a raw'),
    },
  ]);
  await rested(page);
  const raw = (await addLayer(page, 'layer:raw', { exposure: 0.1 })) as {
    stepId: string;
  };
  await addLayer(page, 'layer:adjust', { exposure: -60 });
  await rested(page);
  await takeMask(page);
  await addPart(page, 'sky');
  await expect(parts(page)).toHaveCount(1);
  await rested(page);
  await keepHeldMask(page, 'first');
  const { sky } = models.runs;
  expect(sky).toBe(1);
  for (const exposure of [5, -5, 0.1]) {
    await setValues(page, raw.stepId, { exposure });
    await rested(page);
    await keepHeldMask(page, 'then');
    expect((await masksApart(page, 'first', 'then')).most).toBe(0);
  }
  expect(models.runs.sky).toBe(sky);
});

test.describe('from before', () => {
  test.use({ diskProfile: true });

  test('a work with a mask that finds as it goes, and a cutout of a model’s with one of its own, opens the same with no model run; so does a hand’s look at them', async ({
    page,
  }) => {
    const models = await openKept(page);
    await addLayer(page, 'layer:adjust', {
      exposure: -60,
      mask: 'area',
      maskSelection: area({ kind: 'sky' }),
    });
    await addLayer(page, 'layer:cutout', {
      mask: 'ellipse',
      maskArea: BOX,
      maskFeather: 6,
    });
    await rested(page);
    const first = (await exported(page)).bytes;
    const before = { ...models.runs };
    expect(before.sky).toBeGreaterThan(0);
    await openAgain(page);
    expect(Buffer.compare((await exported(page)).bytes, first)).toBe(0);
    const edits = await undos(page);
    const document = await documentNow(page);
    const masks = rowMask(page, /^Mask of/);
    for (let i = 0; i < (await masks.count()); i++) {
      await masks.nth(i).click();
      await expect(maskInHand(page)).toBeVisible();
      await rested(page);
      await page.keyboard.press('Escape');
    }
    expect(await undos(page)).toBe(edits);
    expect(await documentNow(page)).toBe(document);
    expect(Buffer.compare((await exported(page)).bytes, first)).toBe(0);
    expect(models.runs).toEqual(before);
  });
});

for (const path of ['/', '/ko']) {
  test(`every word of the tool on one line and whole, in the narrowest column: ${path}`, async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem('toollyst:column', JSON.stringify({ width: 280 })),
    );
    await openThings(page, { items: ALL, path });
    const shape = (await addLayer(page, 'layer:text', { text: 'HI' })) as {
      layerId: string;
    };
    await call(page, 'layer', {
      photoId: null,
      id: shape.layerId,
      action: 'rename',
      with: null,
      name: LONG_NAME.slice(0, 60),
    });
    await addLayer(page, 'layer:adjust', { exposure: -60 });
    await rested(page);
    const fits = async (what: string) => {
      await expectNoCutText(page, what);
      expect(await wrappedLabels(page), what).toEqual([]);
      await expectNoHorizontalOverflow(page);
    };
    await fits('a correction selected');
    await takeMask(page);
    await fits('a mask with nothing in it');
    await page.locator('[data-add-part]:not([inert] *)').click();
    await expect(page.locator('[data-add]').first()).toBeVisible();
    await fits('the list of parts');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-add]')).toHaveCount(0);
    for (const [what, op] of [
      ['background', 'add'],
      ['subject', 'subtract'],
      ['radial', 'intersect'],
    ] as const) {
      await addPart(page, what, op);
      await rested(page);
    }
    await way(page, 'show').click();
    await rub(page, SIZE, [
      [80, 330],
      [420, 60],
    ]);
    await expect(parts(page)).toHaveCount(4);
    await maskInHand(page).locator('[data-mask-refine]').click();
    await expect(maskInHand(page)).toHaveCount(0);
    await fits('its edge refined');
    await page.keyboard.press('Escape');
    await expect(maskInHand(page)).toBeVisible();
    for (const row of await parts(page).all()) {
      await row.locator('[aria-pressed]').first().click();
      await fits('a part picked');
    }
    expect(await partNames(page)).toHaveLength(4);
    await page
      .getByRole('button', {
        name: /^(Brush: softness, strength|브러시: 부드러움, 세기)$/,
      })
      .click();
    await expect(page.locator('[data-slot="popover-content"]')).toBeVisible();
    await fits('the brush’s softness and strength');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-slot="popover-content"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(maskInHand(page)).toHaveCount(0);
    await ui(page)
      .column.locator('[data-only-below]')
      .getByRole('switch')
      .click();
    await rested(page);
    await fits('for the layer under it only');
  });
}
