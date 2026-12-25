import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { maskOf, selectArea, selectedNow, useSelection } from '../selection';
import { addLayer, call, exported, openImage, refused, start } from './agent';

/*
 * A selection's edge refined, as an agent does it (`selection`'s refine):
 * what comes of it at the photo's full size, cropped and put back, made a
 * mask, and worked out again after something was laid on the photo. What
 * each value does to an edge is the engine's own tests' (test/selection).
 */

const W = 1200;
const H = 800;
/** Pixels as a share of the shorter side. */
const px = (pixels: number) => (100 * pixels) / H;

const refine = (page: Page, refine: Record<string, unknown> | null = null) =>
  useSelection(page, { action: 'refine', refine });

/** A photo with a dark disc, a hair every few degrees round it, on a lighter ground. */
async function open(page: Page) {
  await start(page);
  const data = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(1200, 800);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    const ground = context.createLinearGradient(0, 0, 1200, 800);
    ground.addColorStop(0, '#d8d0b8');
    ground.addColorStop(1, '#9fb8c8');
    context.fillStyle = ground;
    context.fillRect(0, 0, 1200, 800);
    context.fillStyle = '#5a3320';
    context.strokeStyle = '#5a3320';
    context.beginPath();
    context.arc(600, 420, 220, 0, Math.PI * 2);
    context.fill();
    context.lineWidth = 2;
    for (let k = 0; k < 90; k++) {
      const a = (k * Math.PI) / 45;
      const long = 236 + ((k * 7) % 25);
      context.beginPath();
      context.moveTo(600 + 210 * Math.cos(a), 420 + 210 * Math.sin(a));
      context.lineTo(600 + long * Math.cos(a), 420 + long * Math.sin(a));
      context.stroke();
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  await openImage(page, {
    name: 'hair.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  });
}

const disc = (page: Page, more: Record<string, unknown> = {}) =>
  selectArea(page, {
    kind: 'ellipse',
    xy: [375 / W, 195 / H, 450 / W, 450 / H],
    ...more,
  });

const HEAD = {
  brush: 'find',
  size: px(60),
  points: [0.35, 0.25, 0.5, 0.2, 0.65, 0.25],
};

test('its values each do what they say, inverted or not, and are said again', async ({
  page,
}) => {
  await open(page);
  await selectArea(page, {
    kind: 'rect',
    xy: [300 / W, 200 / H, 400 / W, 300 / H],
  });
  await refine(page, { move: px(10) });
  expect((await maskOf(page))?.box).toEqual([290, 190, 420, 320]);
  await refine(page, { move: px(-4) });
  expect((await maskOf(page))?.box).toEqual([304, 204, 392, 292]);
  // Everything else grows by as much: what is left out gets smaller.
  await useSelection(page, { action: 'invert' });
  await refine(page, { move: px(6) });
  const values = await maskOf(page, [
    [305.5, 350],
    [306.5, 350],
    [500, 350],
    [20, 20],
  ]);
  expect(values?.values).toEqual([255, 0, 0, 255]);
  expect(await selectedNow(page)).toMatchObject({
    inverted: true,
    refined: { move: px(6) },
  });
  await useSelection(page, { action: 'invert' });
  await useSelection(page, { action: 'feather', amount: px(20) });
  const soft = await maskOf(page, [
    [306, 350],
    [500, 350],
  ]);
  expect(soft?.values[0]).toBeGreaterThan(100);
  expect(soft?.values[0]).toBeLessThan(155);
  expect(soft?.values[1]).toBe(255);
  await refine(page, { clear: true });
  expect((await maskOf(page))?.box).toEqual([300, 200, 400, 300]);
  expect(await selectedNow(page)).not.toHaveProperty('refined');
});

test('found again from the photo it was first found in, whatever is laid on it since', async ({
  page,
}) => {
  await open(page);
  await disc(page);
  await refine(page, { radius: px(24), strokes: [HEAD] });
  const first = await maskOf(page);
  // The hair is in now: a good deal is in between.
  expect(first?.between).toBeGreaterThan(8000);
  await addLayer(page, 'layer:adjust', { exposure: -3 });
  await refine(page, { contrast: 40 });
  await refine(page, { contrast: 0 });
  expect((await maskOf(page))?.digest).toBe(first?.digest);
  // The same said all at once is the same; a stroke undone is as before it.
  await call(page, 'undo', { photoId: null, redo: false });
  await refine(page, { clear: true });
  await refine(page, { radius: px(24) });
  const without = await maskOf(page);
  await refine(page, { strokes: [HEAD] });
  await call(page, 'undo', { photoId: null, redo: false });
  expect((await maskOf(page))?.digest).toBe(without?.digest);
});

test('nothing said, it is what suits how it was selected: the same as saying that', async ({
  page,
}) => {
  await open(page);
  await disc(page);
  const { auto } = (await refine(page)) as { auto: Record<string, number> };
  // Half a hundredth of the shorter side for what is drawn, no speck of it gone.
  expect(auto).toEqual({ radius: 0.5, specks: 0 });
  const made = await maskOf(page);
  await refine(page, { clear: true });
  await refine(page, auto);
  expect((await maskOf(page))?.digest).toBe(made?.digest);
  expect(
    await refused(page, 'selection', {
      photoId: null,
      action: 'refine',
      ids: null,
      amount: null,
      color: null,
      refine: { smooth: 20 },
    }),
  ).toContain('even');
});

test('as a mask it is the selection, to the byte', async ({ page }) => {
  await open(page);
  await disc(page);
  await refine(page, {
    radius: px(20),
    even: px(3),
    move: px(-2),
    strokes: [HEAD, { brush: 'take', size: px(30), points: [0.7, 0.5] }],
  });
  const selected = await maskOf(page);
  const { stepId } = await addLayer(page, 'layer:fill', { color: '#000000' });
  await addLayer(page, 'layer:fill', { color: '#ffffff' });
  await call(page, 'undo', { photoId: null, redo: false });
  await useSelection(page, { action: 'mask', ids: [stepId] });
  const { base64, mimeType } = await exported(page);
  const off = await page.evaluate(
    async ({ base64, mimeType }) => {
      const bitmapOf = async (data: BlobPart, type: string) =>
        createImageBitmap(new Blob([data], { type }));
      const file = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const drawn = await bitmapOf(file, mimeType);
      const canvas = new OffscreenCanvas(drawn.width, drawn.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(drawn, 0, 0);
      const { data } = context.getImageData(0, 0, drawn.width, drawn.height);
      const mask = await (
        window as unknown as {
          __photoE2E: { selectionMask(): Promise<{ data: Uint8Array }> };
        }
      ).__photoE2E.selectionMask();
      // All in is black; all out is the photo, never as dark as that.
      let [wrongIn, wrongOut] = [0, 0];
      for (let p = 0; p < mask.data.length; p++) {
        const dark = data[p * 4] + data[p * 4 + 1] + data[p * 4 + 2];
        if (mask.data[p] === 255 && dark) wrongIn++;
        if (!mask.data[p] && !dark) wrongOut++;
      }
      return { wrongIn, wrongOut };
    },
    { base64, mimeType },
  );
  expect(off).toEqual({ wrongIn: 0, wrongOut: 0 });
  expect((await maskOf(page))?.digest).toBe(selected?.digest);
});

/** The selection's mask over a box of it, and how far one kept before is from it. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const own = window as unknown as {
      __photoE2E: {
        selectionMask(): Promise<{
          width: number;
          height: number;
          data: Uint8Array;
        }>;
      };
      __kept?: { width: number; height: number; data: Uint8Array };
    };
    own.__kept = await own.__photoE2E.selectionMask();
  });
const against = (page: Page, at: [number, number], room: number) =>
  page.evaluate(
    async ({ at: [left, top], room }) => {
      const own = window as unknown as {
        __photoE2E: {
          selectionMask(): Promise<{
            width: number;
            height: number;
            data: Uint8Array;
          }>;
        };
        __kept: { width: number; height: number; data: Uint8Array };
      };
      const { width, height, data } = await own.__photoE2E.selectionMask();
      const before = own.__kept;
      let most = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          // Near a side the crop made, there was more to look at.
          const near =
            (left > 0 && x < room) ||
            (top > 0 && y < room) ||
            (left + width < before.width && x >= width - room) ||
            (top + height < before.height && y >= height - room);
          if (near) continue;
          const by = Math.abs(
            data[y * width + x] -
              before.data[(y + top) * before.width + x + left],
          );
          if (by > most) most = by;
        }
      }
      return most;
    },
    { at, room },
  );

test('a crop leaves it on its pixels, and gone it is the very same, refined in a box too', async ({
  page,
}) => {
  await open(page);
  // On whole pixels: a slanted side cut by the crop is drawn some levels off
  // by the browser itself.
  await selectArea(page, {
    kind: 'rect',
    xy: [400 / W, 230 / H, 410 / W, 400 / H],
  });
  await refine(page, {
    radius: px(12),
    even: px(5),
    move: px(-3),
    strokes: [{ ...HEAD, brush: 'add', size: px(14) }],
  });
  await useSelection(page, { action: 'feather', amount: px(6) });
  const first = await maskOf(page);
  await kept(page);
  for (const [x, y, width, height] of [
    [231, 77, 732, 560],
    [500, 150, 180, 240],
  ]) {
    const { stepId } = (await call(page, 'add_layer', {
      photoId: null,
      toolId: 'layer:crop',
      values: {
        aspect: 'free',
        area: { x: x / W, y: y / H, width: width / W, height: height / H },
      },
      layerId: null,
    })) as { stepId: string };
    // As far as a radius of 12, evening by 5 and a feather of 6 px look.
    expect(await against(page, [x, y], 70)).toBeLessThanOrEqual(2);
    await call(page, 'remove', { photoId: null, id: stepId });
    expect((await maskOf(page))?.digest).toBe(first?.digest);
  }
  await useSelection(page, {
    action: 'refine',
    refine: { radius: px(20), move: px(2) },
    box: [400 / W, 150 / H, 300 / W, 200 / H],
  });
  const boxed = await maskOf(page);
  expect(boxed?.digest).not.toBe(first?.digest);
  const { stepId } = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: {
      aspect: 'free',
      area: { x: 231 / W, y: 77 / H, width: 732 / W, height: 560 / H },
    },
    layerId: null,
  })) as { stepId: string };
  await call(page, 'remove', { photoId: null, id: stepId });
  expect((await maskOf(page))?.digest).toBe(boxed?.digest);
});
