import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  maskOf,
  selectArea,
  selectedNow,
  useSelection,
} from '../../selection/selection';
import { addLayer, call, exported, openImage, refused, start } from '../agent';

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

/**
 * A photo with a dark disc, a hair every few degrees round it, on a lighter
 * ground; or taken in the dark, all of it a quarter as bright, with noise.
 */
async function open(page: Page, dark = false) {
  await start(page);
  const data = await page.evaluate(async (dark) => {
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
    if (dark) {
      const picture = context.getImageData(0, 0, 1200, 800);
      let s = 7;
      const next = () => {
        s = (Math.imul(s, 1664525) + 1013904223) | 0;
        return ((s ^ (s >>> 15)) >>> 0) / 4294967296;
      };
      for (let i = 0; i < picture.data.length; i++) {
        if (i % 4 === 3) continue;
        // Three of them are about bell-shaped, a spread of 6.
        const noise = (next() + next() + next() - 1.5) * 12;
        picture.data[i] = picture.data[i] / 4 + noise;
      }
      context.putImageData(picture, 0, 0);
    }
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  }, dark);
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

test('its photo made brighter under it, it stays as it was found, and selected again it is found in what the photo is by then', async ({
  page,
}) => {
  await open(page, true);
  const { stepId } = await addLayer(page, 'layer:adjust', { exposure: 10 });
  const exposed = (exposure: number) =>
    call(page, 'set_values', {
      photoId: null,
      stepId,
      values: { exposure },
      props: null,
    });
  const values = { radius: px(24), strokes: [HEAD] };
  const again = async () => {
    await refine(page, { clear: true });
    await refine(page, values);
    return (await maskOf(page))?.digest;
  };
  await disc(page);
  await refine(page, values);
  const first = (await maskOf(page))?.digest;
  // Three times as bright, and so is its noise: what is selected is still that.
  await exposed(75);
  expect((await maskOf(page))?.digest).toBe(first);
  // Found anew, it is found in the brighter photo, the same each time.
  const bright = await again();
  expect(bright).not.toBe(first);
  expect(await again()).toBe(bright);
  await exposed(10);
  expect((await maskOf(page))?.digest).toBe(bright);
  expect(await again()).toBe(first);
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

/** Crops the photo to a box in its pixels. */
const crop = async (page: Page, [x, y, width, height]: number[]) => {
  const { stepId } = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: {
      aspect: 'free',
      area: { x: x / W, y: y / H, width: width / W, height: height / H },
    },
    layerId: null,
  })) as { stepId: string };
  return stepId;
};

/** What is drawn round the disc, whole in a frame of 61% of the width and cut by the next. */
const DRAWN = {
  rect: { kind: 'rect', xy: [400 / W, 230 / H, 410 / W, 400 / H] },
  ellipse: { kind: 'ellipse', xy: [375 / W, 195 / H, 450 / W, 450 / H] },
  lasso: {
    kind: 'lasso',
    xy: Array.from({ length: 23 }, (_, k) => {
      const a = (k * Math.PI * 2) / 23;
      const r = 222 + 26 * Math.sin(3 * a) + 9 * Math.sin(8 * a + 1);
      return [(601.3 + r * Math.cos(a)) / W, (418.7 + r * Math.sin(a)) / H];
    }).flat(),
  },
};
const FRAMES = [
  [231, 77, 732, 660],
  [431, 57, 732, 600],
  [500, 150, 180, 240],
];

for (const [name, shape] of Object.entries(DRAWN)) {
  test(`a crop leaves what was found round a ${name} on its pixels, whole in it or cut by it, and gone it is the very same`, async ({
    page,
  }) => {
    // In the dark, its noise is read from the photo before it was cropped.
    await open(page, true);
    await selectArea(page, shape);
    await refine(page, {
      radius: px(12),
      even: px(5),
      move: px(-3),
      strokes: [{ ...HEAD, brush: 'add', size: px(14) }],
    });
    // A slanted or a round side is drawn some levels off by the browser
    // itself on another canvas: softened, none of it is left.
    await useSelection(page, { action: 'feather', amount: px(6) });
    const first = await maskOf(page);
    await kept(page);
    for (const frame of FRAMES) {
      const stepId = await crop(page, frame);
      // As far as a radius of 12, evening by 5 and a feather of 6 px look.
      const off = await against(page, [frame[0], frame[1]], 70);
      expect(off, `${frame}`).toBeLessThanOrEqual(2);
      await call(page, 'remove', { photoId: null, id: stepId });
      expect((await maskOf(page))?.digest).toBe(first?.digest);
    }
  });
}

test('refined in a box, it is the very same once a crop is gone', async ({
  page,
}) => {
  await open(page);
  await selectArea(page, DRAWN.rect);
  await refine(page, { radius: px(12), move: px(-3) });
  const first = await maskOf(page);
  await useSelection(page, {
    action: 'refine',
    refine: { radius: px(20), move: px(2) },
    box: [400 / W, 150 / H, 300 / W, 200 / H],
  });
  const boxed = await maskOf(page);
  expect(boxed?.digest).not.toBe(first?.digest);
  const stepId = await crop(page, [231, 77, 732, 560]);
  await call(page, 'remove', { photoId: null, id: stepId });
  expect((await maskOf(page))?.digest).toBe(boxed?.digest);
});
