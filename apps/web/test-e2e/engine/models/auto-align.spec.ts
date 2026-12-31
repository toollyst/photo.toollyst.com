import { initializeCanvas, writePsdUint8Array } from 'ag-psd';

import { callTool, expect, stubAgPsd, test } from '../../fixtures';
import { colorsAt } from '../agent';

/*
 * Photoshop's Edit › Auto-Align Layers, as an agent does it: two shots of
 * one scene, the second a few pixels off, lined up by what they show
 * (align `how: "content"`), so the second moves back onto the first.
 */

// Node has no canvas: ag-psd writes pixels from plain image data.
initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const W = 200;
const H = 150;

/** Soft blobs at fixed random spots: a scene with no repeats. */
const BLOBS = Array.from({ length: 50 }, (_, i) => {
  const r = (n: number) =>
    (((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1;
  return {
    x: r(1) * W,
    y: r(2) * H,
    size: 4 + r(3) * 10,
    light: r(4) * 2 - 1,
  };
});

/** The scene, `dx`, `dy` pixels to the right and down. */
function scene(dx: number, dy: number) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let value = 128;
      for (const blob of BLOBS) {
        const d2 = (x - dx - blob.x) ** 2 + (y - dy - blob.y) ** 2;
        value += 90 * blob.light * Math.exp(-d2 / (2 * blob.size ** 2));
      }
      data.set([value, value, value, 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

const shot = (name: string, dx: number, dy: number) => ({
  name,
  left: 0,
  top: 0,
  right: W,
  bottom: H,
  imageData: scene(dx, dy),
});

test('Auto-Align Layers moves a shot back onto the other by what it shows', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  const buffer = Buffer.from(
    writePsdUint8Array({
      width: W,
      height: H,
      children: [shot('First', 0, 0), shot('Second', 8, -5)],
    } as never),
  );
  await callTool(page, 'open_image', {
    name: 'shots.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    data: buffer.toString('base64'),
    photoId: null,
  });
  const layers = (
    await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask')
  ).data.layers as { groupId?: string; name?: string }[];
  const id = (name: string) =>
    layers.find((layer) => layer.name === name)?.groupId ?? '';
  const aligned = await callTool(
    page,
    'align',
    { photoId: null, ids: [id('First'), id('Second')], how: 'content' },
    'auto',
  );
  expect(aligned.data.stepIds).toEqual([id('Second')]);
  const second = (
    await callTool(
      page,
      'get_photo',
      { photoId: null, detail: id('Second') },
      'ask',
    )
  ).data;
  const placement = JSON.stringify(second).match(
    /"placement":\{"x":(-?[\d.e-]+),"y":(-?[\d.e-]+)/,
  );
  expect(placement).not.toBeNull();
  expect(Number(placement?.[1]) * W).toBeCloseTo(-8, 0);
  expect(Number(placement?.[2]) * H).toBeCloseTo(5, 0);
});

/** Fine stripes on one half, flat gray on the other. */
function halfSharp(left: boolean) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const value = x < W / 2 === left ? ((x + y) % 2 ? 230 : 30) : 128;
      data.set([value, value, value, 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

test('Auto-Blend Layers shows each half of a focus stack from the shot sharp there', async ({
  page,
}) => {
  await stubAgPsd(page);
  await page.goto('/');
  const layer = (name: string, left: boolean) => ({
    name,
    left: 0,
    top: 0,
    right: W,
    bottom: H,
    imageData: halfSharp(left),
  });
  const buffer = Buffer.from(
    writePsdUint8Array({
      width: W,
      height: H,
      children: [layer('Near', true), layer('Far', false)],
    } as never),
  );
  await callTool(page, 'open_image', {
    name: 'focus.psd',
    mimeType: 'image/vnd.adobe.photoshop',
    data: buffer.toString('base64'),
    photoId: null,
  });
  const layers = (
    await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask')
  ).data.layers as { groupId?: string; name?: string }[];
  const id = (name: string) =>
    layers.find((each) => each.name === name)?.groupId ?? '';
  /** Whether a few pixels side by side differ: stripes, not flat gray. */
  const striped = async (x: number) => {
    const row = await colorsAt(
      page,
      [0, 1, 2, 3].map((i) => [(x + i + 0.5) / W, 40.5 / H]),
    );
    return Math.max(...row.map(([r]) => r)) - Math.min(...row.map(([r]) => r));
  };
  // The top shot is all that shows: flat on the left.
  expect(await striped(30)).toBeLessThan(10);
  const blended = await callTool(
    page,
    'align',
    { photoId: null, ids: [id('Near'), id('Far')], how: 'blend-stack' },
    'auto',
  );
  expect(blended.data.stepIds).toHaveLength(2);
  expect(await striped(30)).toBeGreaterThan(100);
  expect(await striped(W - 40)).toBeGreaterThan(100);
});
