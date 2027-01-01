import type { Page } from '@playwright/test';
import { expect, test } from '../../fixtures';
import { addLayer, exported, newCanvas, setValues, start } from '../agent';

/*
 * Gradients with no bands and mixed even to the eye (docs/build/items/N-25.md):
 * a gradient layer, a shape's fill and a gradient map, told by the pixels of
 * the file.
 */

const [WIDTH, HEIGHT] = [1600, 200];
/** A night sky: eight levels of red from side to side. */
const NIGHT = { from: [10, 12, 20], to: [18, 22, 42] };
const hex = (color: number[]) =>
  `#${color.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** The row in the middle of what is exported, and the means of its 64 px squares. */
async function seen(page: Page) {
  const file = await exported(page);
  return page.evaluate(
    async ({ data, type }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const { width } = bitmap;
      const { data: pixels } = context.getImageData(0, 64, width, 64);
      const means: number[][] = [];
      for (let x0 = 0; x0 + 64 <= width; x0 += 64) {
        const sum = [0, 0, 0];
        for (let y = 0; y < 64; y++) {
          for (let x = x0; x < x0 + 64; x++) {
            for (let c = 0; c < 3; c++)
              sum[c] += pixels[(y * width + x) * 4 + c];
          }
        }
        means.push(sum.map((v) => v / 4096));
      }
      let [longest, run] = [1, 1];
      for (let x = 1; x < width; x++) {
        const same = [0, 1, 2].every(
          (c) => pixels[x * 4 + c] === pixels[(x - 1) * 4 + c],
        );
        run = same ? run + 1 : 1;
        longest = Math.max(longest, run);
      }
      return { means, longest };
    },
    { data: file.bytes.toString('base64'), type: file.mimeType },
  );
}

/** As far as a mean is off the line from one color to the other, at most. */
const offBy = (means: number[][]) =>
  Math.max(
    ...means.flatMap((mean, i) => {
      const t = (i * 64 + 32) / WIDTH;
      return mean.map((v, c) =>
        Math.abs(v - (NIGHT.from[c] + (NIGHT.to[c] - NIGHT.from[c]) * t)),
      );
    }),
  );

const ACROSS = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

test('a fill and a map from side to side are the true color on average, with no bands', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, WIDTH, HEIGHT, '#ffffff');
  await addLayer(page, 'layer:encode', { format: 'image/png' });
  const shape = {
    shape: 'rect',
    fillStyle: 'gradient',
    fillAngle: 0,
    placement: ACROSS,
  };
  const { stepId } = await addLayer(page, 'layer:shape', {
    ...shape,
    fill: hex(NIGHT.from),
    fillEnd: hex(NIGHT.to),
  });
  const filled = await seen(page);
  expect(offBy(filled.means)).toBeLessThan(0.12);
  expect(filled.longest).toBeLessThan(40);

  // The same night, from how light a picture is.
  await setValues(page, String(stepId), {
    fill: '#000000',
    fillEnd: '#ffffff',
  });
  await addLayer(page, 'layer:gradient-map', {
    from: hex(NIGHT.from),
    to: hex(NIGHT.to),
  });
  const mapped = await seen(page);
  expect(offBy(mapped.means)).toBeLessThan(0.12);
  expect(mapped.longest).toBeLessThan(40);
});

test('a gradient the canvas has no paint for has no bands either', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, WIDTH, HEIGHT, '#0c1018');
  await addLayer(page, 'layer:encode', { format: 'image/png' });
  const { stepId } = await addLayer(page, 'layer:gradient', {
    from: '#302040',
    to: '#0c1018',
    mix: 'source-over',
    angle: 90,
    reach: 200,
  });
  for (const shape of ['reflected', 'diamond', 'angle']) {
    await setValues(page, String(stepId), { shape, x: 0, y: 200, moveX: -400 });
    const { longest } = await seen(page);
    expect(longest, shape).toBeLessThan(60);
  }
});

test('blue to yellow goes through what the eye sees between, in a layer, a shape and a map', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, WIDTH, HEIGHT, '#808080');
  await addLayer(page, 'layer:encode', { format: 'image/png' });
  const { stepId } = await addLayer(page, 'layer:gradient', {
    from: '#0000ff',
    to: '#ffff00',
    mix: 'source-over',
    angle: 90,
    reach: 100,
    between: 'even',
  });
  const middle = async () => {
    const { means } = await seen(page);
    // The square in the middle is as far to either side.
    return means[(means.length - 1) / 2];
  };
  // Oklab's own middle of the two, as the browser mixes it.
  const truth = await page.evaluate(() => {
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = 'color-mix(in oklab, #0000ff, #ffff00)';
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  });
  const near = (color: number[], within: number) =>
    color.forEach((v, c) => {
      expect(Math.abs(v - truth[c]), `${color}`).toBeLessThanOrEqual(within);
    });
  near(await middle(), 2);
  await setValues(page, String(stepId), { between: 'plain' });
  expect(Math.abs((await middle())[2] - 127.5)).toBeLessThan(2);

  await setValues(page, String(stepId), { opacity: 0 });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fillStyle: 'gradient',
    fill: '#0000ff',
    fillEnd: '#ffff00',
    fillAngle: 0,
    fillBetween: 'even',
    placement: ACROSS,
  });
  near(await middle(), 2);

  await newCanvas(page, WIDTH, HEIGHT, '#808080');
  await addLayer(page, 'layer:encode', { format: 'image/png' });
  await addLayer(page, 'layer:gradient-map', {
    from: '#0000ff',
    to: '#ffff00',
    between: 'even',
  });
  near(await middle(), 2);
});
