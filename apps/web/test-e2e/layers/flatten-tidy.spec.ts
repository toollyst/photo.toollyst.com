import type { Page } from '@playwright/test';
import {
  addLayer,
  box,
  call,
  type Exported,
  exported,
  newCanvas,
  photoOf,
  setValues,
  start,
} from '../engine/agent';
import { expect, test, ui } from '../fixtures';

/*
 * What effects and masks draw made pixels or layers of their own, the
 * picture staying as it was, and layers that do nothing taken away
 * (docs/build/items/N-23.md).
 */

/** How far two pictures are apart: the largest step of 255, and how much of them is over two. */
const apart = (page: Page, a: Exported, b: Exported) =>
  page.evaluate(
    async ([one, two]) => {
      const read = async (data: string) => {
        const blob = await (
          await fetch(`data:image/png;base64,${data}`)
        ).blob();
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        context?.drawImage(bitmap, 0, 0);
        return context?.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      const [x, y] = [await read(one), await read(two)];
      if (!x || !y || x.length !== y.length) throw new Error('not one size');
      let most = 0;
      let over = 0;
      let at = -1;
      for (let i = 0; i < x.length; i++) {
        const far = Math.abs(x[i] - y[i]);
        if (far > 2) over++;
        if (far > most) {
          most = far;
          at = i;
        }
      }
      return { most, over, at: Math.floor(at / 4) };
    },
    [a.base64, b.base64],
  );

const act = (page: Page, id: string, action: string, name?: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action,
    name: name ?? null,
  });
const undo = (page: Page) => call(page, 'undo', { photoId: null, redo: false });

type Listed = { groupId?: string; name: string; contains?: Listed[] };

/** Every layer in the list, those on others too. */
async function list(page: Page) {
  const { layers } = (await photoOf(page)) as unknown as { layers: Listed[] };
  const all = (rows: Listed[]): Listed[] =>
    rows.flatMap((row) => [row, ...all(row.contains ?? [])]);
  return all(layers).filter(({ groupId }) => groupId);
}

const EFFECTS = {
  'drop shadow': { styleShadow: true },
  'outer glow': { styleGlow: true, styleGlowColor: '#ffee00' },
  'inner shadow': { styleInnerShadow: true },
  'inner glow': { styleInnerGlow: true, styleInnerGlowColor: '#00ffff' },
  stroke: { styleStroke: true, styleStrokeColor: '#00ff00' },
  'color overlay': {
    styleOverlay: true,
    styleOverlayColor: '#8844ff',
    styleOverlayOpacity: 60,
  },
  'gradient overlay': { styleGradient: true, styleGradientOpacity: 70 },
  satin: { styleSatin: true },
  bevel: { styleBevel: true },
  'shadow under a stroke': {
    styleShadow: true,
    styleStroke: true,
    styleStrokeOpacity: 50,
  },
  'all at once, mixing': {
    styleShadow: true,
    styleGlow: true,
    styleInnerShadow: true,
    styleInnerGlow: true,
    styleStroke: true,
    styleOverlay: true,
    styleOverlayBlend: 'multiply',
    styleBevel: true,
    opacity: 60,
  },
  'seen through': { styleShadow: true, styleStroke: true, styleFill: 40 },
  'strokes, one on the other': {
    styleStroke: true,
    styleStrokePosition: 'center',
    styleStrokeColor: '#3344ff',
    styleStrokeOpacity: 70,
    styleStrokeBlend: 'multiply',
  },
  'blended overlay': {
    styleOverlay: true,
    styleOverlayBlend: 'screen',
    styleOverlayOpacity: 50,
  },
  masked: {
    styleShadow: true,
    styleInnerShadow: true,
    mask: 'linear',
  },
  'mixed in': { styleInnerGlow: true, blend: 'multiply' },
};

/** A canvas with a gradient under, and an ellipse of its own layer. */
async function scene(page: Page) {
  await start(page);
  await newCanvas(page, 480, 320, '#c8d2dc', 'Styled');
  await addLayer(page, 'layer:gradient', { opacity: 60 });
  return addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#dd5533',
    placement: box(0.25, 0.2, 0.5, 0.6),
  });
}

for (const [name, values] of Object.entries(EFFECTS)) {
  test(`${name}: the same as pixels, and as layers of its own`, async ({
    page,
  }) => {
    const { layerId } = (await scene(page)) as { layerId: string };
    await setValues(page, layerId, values);
    const before = await exported(page);

    await act(page, layerId, 'flatten_effects');
    const flat = await apart(page, before, await exported(page));
    await undo(page);
    await act(page, layerId, 'effects_to_layers');
    const laid = await apart(page, before, await exported(page));
    expect(flat.most).toBeLessThanOrEqual(2);
    expect(laid.most).toBeLessThanOrEqual(2);
  });
}

test('on a layer with others, and letters: the same, and its mask made pixels', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 480, 320, '#c8d2dc', 'Nested');
  const ids: { stepId: string; layerId: string }[] = [];
  for (const [fill, x] of [
    ['#dd5533', 0.1],
    ['#3377dd', 0.3],
  ] as const) {
    ids.push(
      (await addLayer(page, 'layer:shape', {
        fill,
        placement: box(x, 0.2, 0.4, 0.5),
      })) as (typeof ids)[number],
    );
  }
  const [under, over] = ids;
  await setValues(page, over.layerId, {
    styleGlow: true,
    styleGlowColor: '#ffee00',
    styleShadow: true,
    mask: 'linear',
  });
  await call(page, 'group_into_layer', {
    photoId: null,
    stepIds: [under.layerId, over.layerId],
    name: 'Both',
    layerId: null,
  });
  const before = await exported(page);
  for (const action of [
    'flatten_effects',
    'effects_to_layers',
    'flatten_masks',
  ]) {
    await act(page, over.layerId, action);
    const { most } = await apart(page, before, await exported(page));
    expect(most, action).toBeLessThanOrEqual(2);
    await undo(page);
  }
});

test('the finder takes the empty and the hidden layers away, and says what stays', async ({
  page,
}) => {
  await scene(page);
  await addLayer(page, 'layer:text', { text: ' ' });
  const { layerId } = (await addLayer(page, 'layer:shape', {})) as {
    layerId: string;
  };
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  const count = (await list(page)).length;
  const run = async (name: string) => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
  };
  await run('Remove empty layers');
  await expect(page.getByText('Removed 1 empty layer')).toBeVisible();
  await act(page, layerId, 'lock');
  await run('Remove hidden layers');
  await expect(
    page.getByText('There is no hidden layer to remove'),
  ).toBeVisible();
  await expect(page.getByText(/Left: .*locked/)).toBeVisible();
  await act(page, layerId, 'unlock');
  await run('Remove hidden layers');
  await expect(page.getByText('Removed 1 hidden layer')).toBeVisible();
  expect((await list(page)).length).toBe(count - 2);
});

test('the layer menu puts effects on layers, and flattens them', async ({
  page,
}) => {
  const { layerId } = (await scene(page)) as { layerId: string };
  await setValues(page, layerId, { styleShadow: true, styleStroke: true });
  await call(page, 'select', { photoId: null, id: layerId, same: null });
  const before = await exported(page);
  const count = (await list(page)).length;
  await ui(page)
    .column.getByRole('button', { name: 'More', exact: true })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Effects and mask' }).hover();
  await page.getByRole('menuitem', { name: 'Effects to layers' }).click();
  await expect.poll(async () => (await list(page)).length).toBe(count + 3);
  const names = (await list(page)).map(({ name }) => name);
  expect(names).toEqual(expect.arrayContaining(['Drop shadow', 'Stroke']));
  expect(
    (await apart(page, before, await exported(page))).most,
  ).toBeLessThanOrEqual(2);
});
