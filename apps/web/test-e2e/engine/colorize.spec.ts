import { type KeptFile, keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  colorsAt,
  newCanvas,
  type Point,
  photoOf,
  setValues,
  start,
} from './agent';

/*
 * Photoshop's Colorize (docs/local-models.md): the colorize model on the
 * device gives a gray copy's colors, the photo keeping its own lightness;
 * focal points color by hand. The model is a stand-in whose colors are
 * known, kept on the device as a past download left it, so nothing
 * downloads; the exported pixels are checked.
 */

/**
 * Puts model files where the editor keeps models (OPFS), as a past
 * download left them: zeros the right size, the model's id at the start
 * for the stand-in runtime. (As the fixtures' own, for this item.)
 */
async function keepModels(page: Page, files: KeptFile[]) {
  await page.addInitScript((files) => {
    void (async () => {
      for (const { path, bytes, model } of files) {
        let folder = await navigator.storage.getDirectory();
        for (const name of path.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name, { create: true });
        }
        const file = await folder.getFileHandle(path[path.length - 1], {
          create: true,
        });
        const writable = await file.createWritable();
        await writable.truncate(bytes);
        await writable.write({
          type: 'write',
          position: 0,
          data: new TextEncoder().encode(model),
        });
        await writable.close();
      }
    })();
  }, files);
}

/**
 * A stand-in for ONNX Runtime Web with the colorize model: it refuses a
 * copy that isn't gray, and colors the left half red (a 40, b 30) and the
 * right half blue (a 20, b −60). The model's host answers nothing,
 * counted in `downloads`.
 */
async function stubColorizeModel(page: Page) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const colorize = ({ input }) => {
  const [, , h, w] = input.dims;
  if (h !== 512 || w !== 512) throw new Error('not 512');
  const plane = w * h;
  for (let i = 0; i < plane; i++) {
    if (input.data[i] !== input.data[plane + i] || input.data[i] !== input.data[2 * plane + i]) {
      throw new Error('not gray');
    }
  }
  const data = new Float32Array(2 * plane);
  for (let i = 0; i < plane; i++) {
    const left = i % w < w / 2;
    data[i] = left ? 40 : 20;
    data[plane + i] = left ? 30 : -60;
  }
  return { output: { data, dims: [1, 2, h, w] } };
};
const MODELS = {
  'ddcolor-tiny-512-f16-1': { inputNames: ['input'], outputNames: ['output'], run: colorize },
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    return { ...found, run: async (feeds) => found.run(feeds) };
  },
};`,
      }),
    );
  const downloads = { count: 0 };
  await page.context().route('https://huggingface.co/edgetools/**', (route) => {
    downloads.count++;
    return route.fulfill({ status: 404, body: '' });
  });
  await keepModels(page, keptItem('colorize'));
  return { downloads };
}

/** Luminance of an sRGB color (0–255 channels), 0–1. */
const luminance = ([r, g, b]: number[]) => {
  const linear = (v: number) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
};

const LEFT: Point = [0.2, 0.5];
const RIGHT: Point = [0.8, 0.5];

test('colors a gray photo with the model’s colors, keeping its light', async ({
  page,
}) => {
  const { downloads } = await stubColorizeModel(page);
  await start(page);
  await newCanvas(page, 300, 200, '#808080', 'old print');
  const { stepId } = await addLayer(page, 'layer:colorize');
  const [left, right] = await colorsAt(page, [LEFT, RIGHT]);
  expect(left[0]).toBeGreaterThan(left[2] + 40);
  expect(right[2]).toBeGreaterThan(right[0] + 40);
  // The photo's light, as it was.
  const gray = luminance([128, 128, 128]);
  expect(luminance(left)).toBeCloseTo(gray, 1);
  expect(luminance(right)).toBeCloseTo(gray, 1);
  expect((await photoOf(page)).layers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ stepId, toolId: 'layer:colorize' }),
    ]),
  );

  // Saturation −50: gray again.
  await setValues(page, stepId as string, { saturation: -50 });
  const [grayed] = await colorsAt(page, [LEFT]);
  expect(Math.max(...grayed) - Math.min(...grayed)).toBeLessThanOrEqual(2);
  expect(downloads.count).toBe(0);
});

test('colors by hand with a focal point when the model is off', async ({
  page,
}) => {
  const { downloads } = await stubColorizeModel(page);
  await start(page);
  await newCanvas(page, 300, 200, '#808080', 'by hand');
  await addLayer(page, 'layer:colorize', {
    auto: false,
    points: [{ x: 0.2, y: 0.5, color: '#00a000', spread: 30 }],
  });
  const [near, far] = await colorsAt(page, [LEFT, [0.95, 0.5]]);
  expect(near[1]).toBeGreaterThan(near[0] + 30);
  expect(Math.max(...far) - Math.min(...far)).toBeLessThanOrEqual(3);
  expect(downloads.count).toBe(0);
});
