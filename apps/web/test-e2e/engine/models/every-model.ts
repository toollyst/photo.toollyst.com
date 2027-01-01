import {
  bodyAt,
  FACE_RUNTIME_URLS,
  type KeptFile,
  keptItem,
  type StandInFace,
  standInRuntime,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import type { TestFile } from '../../fixtures';
import { start } from '../agent';
import { rgbPng } from './noise';

/*
 * Every model a layer may ask, stood in for at once, each answering from
 * what it was shown (an answer put where it isn't its own shows), and each
 * time one is run counted: what a photo opened again must not do.
 */

/** Where each run says it starts: `<model>`. */
const RUNS = 'https://every-run.test';

/** The items whose models these stand for. */
export const EVERY_ITEM = [
  'faces',
  'bodies',
  'cutout',
  'erase',
  'upscale',
  'denoise',
  'deblur',
  'colorize',
  'people',
  'sky',
  'objects',
  'depth',
];

const RUNTIME = `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const S = 256;
const sure = (x) => 1 / (1 + Math.exp(-x));
/** Each cell of a square input by its three planes. */
const each = (tensor, of) => {
  const [, , h, w] = tensor.dims;
  const count = w * h;
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    data[i] = of(tensor.data[i], tensor.data[count + i], tensor.data[2 * count + i], i % w, Math.floor(i / w), w, h);
  }
  return data;
};
// The subject is what is red, soft at its edge; the sky what is bluer than it is red.
const subject = ({ input }) => {
  const [, , h, w] = input.dims;
  return { mask: { data: each(input, (r, g, b) => Math.max(-20, Math.min(20, (r - Math.max(g, b)) * 60 - 30))), dims: [1, 1, h, w] } };
};
const sky = (feeds) => {
  const input = feeds['input.1'];
  const [, , h, w] = input.dims;
  return { 1959: { data: each(input, (r, g, b) => sure((b - r) * 6)), dims: [1, 1, h, w] } };
};
const depth = ({ pixel_values }) => {
  const [, , h, w] = pixel_values.dims;
  return { predicted_depth: { data: each(pixel_values, (r, g, b, x, y) => NEARNESS), dims: [1, h, w] } };
};
const one = () => ({ data: new Float32Array(1), dims: [1, 1, 1, 1] });
// How red each cell is.
const encoder = ({ pixel_values }) => {
  const [, , side] = pixel_values.dims;
  const { data } = pixel_values;
  const grid = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const at = (y * 4 + 2) * side + x * 4 + 2;
      grid[y * S + x] = data[at] - data[side * side + at];
    }
  }
  return { 'image_embeddings.0': { data: grid, dims: [1, 1, S, S] }, 'image_embeddings.1': one(), 'image_embeddings.2': one() };
};
const decoder = (feeds) => {
  const grid = feeds['image_embeddings.0'].data;
  const data = new Float32Array(3 * S * S);
  for (let k = 0; k < 3; k++) {
    for (let at = 0; at < S * S; at++) data[k * S * S + at] = (grid[at] - 0.3 + k * 0.1) * 8;
  }
  return {
    iou_scores: { data: Float32Array.from([0.4, 0.9, 0.6]), dims: [1, 1, 3] },
    pred_masks: { data, dims: [1, 1, 3, S, S] },
  };
};
// The hole: the mean of what is round it, a little lighter along it.
const remove = ({ image, mask }) => {
  const count = mask.data.length;
  const sum = [0, 0, 0];
  let seen = 0;
  for (let i = 0; i < count; i++) {
    if (mask.data[i]) continue;
    seen++;
    for (let c = 0; c < 3; c++) sum[c] += image.data[c * count + i];
  }
  const data = new Float32Array(3 * count);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.min(255, (sum[Math.floor(i / count)] / (seen || 1)) * 255 + (i % 512) / 32);
  }
  return { output: { data, dims: image.dims } };
};
const larger = (scale) => ({ input }) => {
  const [, , h, w] = input.dims;
  const plane = h * scale * w * scale;
  const data = new Float32Array(3 * plane);
  for (let c = 0; c < 3; c++)
    for (let y = 0; y < h * scale; y++)
      for (let x = 0; x < w * scale; x++)
        data[c * plane + y * w * scale + x] = input.data[c * h * w + Math.floor(y / scale) * w + Math.floor(x / scale)];
  return { output: { data, dims: [1, 3, h * scale, w * scale] } };
};
const denoise = ({ input }) => {
  const [, , h, w] = input.dims;
  const data = new Float32Array(input.data.length);
  for (let i = 0; i < data.length; i++) {
    const x = i % w;
    data[i] = (input.data[i] + input.data[x + 1 < w ? i + 1 : i - 1]) / 2;
  }
  return { output: { data, dims: input.dims } };
};
const deblur = ({ lq }) => {
  const { data } = denoise({ input: lq }).output;
  for (let i = 0; i < data.length; i++) data[i] = 2 * lq.data[i] - data[i];
  return { output: { data, dims: lq.dims } };
};
const colorize = ({ input }) => {
  const [, , h, w] = input.dims;
  const plane = w * h;
  const data = new Float32Array(2 * plane);
  for (let i = 0; i < plane; i++) {
    data[i] = input.data[i] * 60 - 10;
    data[plane + i] = ((i % w) / w) * 50 - 20;
  }
  return { output: { data, dims: [1, 2, h, w] } };
};
const plain = (name, run) => ({ name, inputNames: ['input'], outputNames: ['output'], run });
const cutout = { name: 'subject', inputNames: ['input'], outputNames: ['mask'], run: subject };
const MODELS = {
  'birefnet-lite-1024-f16-1': cutout,
  'u2netp-320-1': cutout,
  'skyseg-u2net-320-1': { name: 'sky', inputNames: ['input.1'], outputNames: ['1959'], run: sky },
  'depth-anything-v2-small-f32-1': { name: 'depth', inputNames: ['pixel_values'], outputNames: ['predicted_depth'], run: depth },
  'sam2.1-hiera-tiny-f32-1#0': { name: 'encoder', inputNames: ['pixel_values'], outputNames: ['image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'], run: encoder },
  'sam2.1-hiera-tiny-f32-1#2': { name: 'decoder', inputNames: ['input_points', 'input_labels', 'input_boxes', 'image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'], outputNames: ['iou_scores', 'pred_masks', 'object_score_logits'], run: decoder },
  'lama-512-f32-1': { name: 'erase', inputNames: ['image', 'mask'], outputNames: ['output'], run: remove },
  'realesrgan-plus-x2-x4-f16-1#0': plain('upscale', larger(2)),
  'realesrgan-plus-x2-x4-f16-1#1': plain('upscale', larger(4)),
  'realesr-general-x4v3-1': plain('upscale', larger(4)),
  'scunet-real-gan-1': plain('denoise', denoise),
  'nafnet-gopro-w64-i8-1': { name: 'deblur', inputNames: ['lq'], outputNames: ['output'], run: deblur },
  'ddcolor-tiny-512-f16-1': plain('colorize', colorize),
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    return {
      ...found,
      run: async (feeds) => {
        // Heard of before it answers.
        await fetch('${RUNS}/' + found.name, { mode: 'no-cors' });
        return found.run(feeds);
      },
    };
  },
};`;

/** The faces', the people's and the bodies' runtime, each look told too. */
const facesRuntime = (faces: StandInFace[]) =>
  standInRuntime(faces, 0, [bodyAt(0.5, 0.05, 0.9)])
    .replace(
      'segment: (image) => {',
      `segment: (image) => { fetch('${RUNS}/people', { mode: 'no-cors' });`,
    )
    .replace(
      'detect: (image) => {',
      `detect: (image) => { fetch('${RUNS}/faces', { mode: 'no-cors' });`,
    )
    .replace(
      'detect: () => ({ landmarks: bodies })',
      `detect: () => { fetch('${RUNS}/bodies', { mode: 'no-cors' }); return { landmarks: bodies }; }`,
    );

const FACES: StandInFace[] = [{ x: 0.5, y: 0.45, size: 0.3 }];

const FOLDER = 'models';

/** In the page: the models' files as past downloads left them, zeros the right size, each beginning with its id. */
async function writeModels(files: KeptFile[]) {
  for (const { path, bytes, model } of files) {
    let folder = await navigator.storage.getDirectory();
    for (const name of path.slice(0, -1)) {
      folder = await folder.getDirectoryHandle(name, { create: true });
    }
    const last = path[path.length - 1];
    const file = await folder.getFileHandle(last, { create: true });
    const writable = await file.createWritable();
    await writable.truncate(bytes);
    const data = new TextEncoder().encode(model);
    await writable.write({ type: 'write', position: 0, data });
    await writable.close();
  }
}

export type EveryModel = Awaited<ReturnType<typeof startWithEveryModel>>;

/**
 * The app on a device that has every model (or those of `items` alone).
 * `runs`: how often each was run; `asked`: what was asked of a model's
 * host, or of a runtime's.
 */
export async function startWithEveryModel(
  page: Page,
  {
    items = EVERY_ITEM,
    // Nearer down the picture, and where it is lighter.
    nearness = 'y / h + (r + g + b) / 40',
  }: {
    items?: readonly string[];
    /** How near the depth model says a cell is: of its place `x`, `y` of `w`, `h`, and its colors as models take them. */
    nearness?: string;
  } = {},
) {
  const runs: Record<string, number> = {};
  const asked: string[] = [];
  const headers = { 'Access-Control-Allow-Origin': '*' };
  const context = page.context();
  await context.route(`${RUNS}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    runs[name] = (runs[name] ?? 0) + 1;
    return route.fulfill({ status: 204, headers });
  });
  const serve = (url: string, body: string) =>
    context.route(url, (route) => {
      asked.push(route.request().url());
      return route.fulfill({ contentType: 'text/javascript', headers, body });
    });
  await serve(
    'https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**',
    RUNTIME.replace('NEARNESS', nearness),
  );
  await serve(FACE_RUNTIME_URLS, facesRuntime(FACES));
  for (const host of ['huggingface.co', 'storage.googleapis.com']) {
    await context.route(`https://${host}/**`, (route) => {
      asked.push(route.request().url());
      return route.abort();
    });
  }
  await start(page);
  await page.evaluate(writeModels, items.flatMap(keptItem));
  await start(page);
  return {
    runs,
    asked,
    /** How many runs there were in all. */
    all: () => Object.values(runs).reduce((sum, count) => sum + count, 0),
    /** The app started again on a device that never had a model. */
    async without() {
      await page.evaluate(async (folder) => {
        const root = await navigator.storage.getDirectory();
        await root.removeEntry(folder, { recursive: true });
      }, FOLDER);
      await start(page);
      asked.length = 0;
    },
  };
}

/**
 * A photo with something for each model: a sky (blue, lighter down), a
 * ground with grain, a red ball, and a wire to erase. `apart`: another
 * decoder's, every byte one level off.
 */
export function scene(
  width: number,
  height: number,
  name = 'scene.png',
  apart = 0,
): TestFile {
  const pixels = Buffer.alloc((1 + width * 3) * height);
  const horizon = height * 0.55;
  let seed = 11;
  for (let y = 0; y < height; y++) {
    let at = y * (1 + width * 3) + 1;
    for (let x = 0; x < width; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const grain = (seed >> 16) % 16;
      let [r, g, b] =
        y < horizon
          ? [70 + (y / horizon) * 60, 120 + (y / horizon) * 50, 220]
          : [90 + grain, 110 + grain + (x % 50), 60 + grain];
      const dx = x - width * 0.62;
      const dy = y - height * 0.55;
      if (Math.hypot(dx, dy) < height * 0.2) {
        [r, g, b] = [210 - (dy / height) * 100, 40 + grain, 50];
      }
      if (Math.abs(y - height * 0.2) < Math.max(1, height / 300)) {
        [r, g, b] = [30, 30, 34];
      }
      for (const value of [r, g, b]) pixels[at++] = value + apart;
    }
  }
  return rgbPng(name, width, height, pixels);
}
