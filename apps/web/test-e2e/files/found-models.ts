import { itemModels, keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

/*
 * The models that find things in a photo, stood in for: ONNX Runtime Web
 * (jsDelivr) with answers known from what it was shown, the same whoever
 * asks (a tool on the stage, an agent), and every run of them counted.
 *
 * - the subject is what is red;
 * - the sky is the top half, or (`skies`) all that isn't green;
 * - depth is nearer down the picture (its bottom the nearest), or
 *   (`horizon`) from there down as a level ground is, endless over it;
 *   null: a wall, all of it as far;
 * - a thing, asked for in a box, is what isn't white in it (in a box over
 *   nothing, the ellipse in the box). Asked for at a point, a white or
 *   empty place is nothing; else its part is the pixels of that color
 *   joined to it, its whole all that isn't white joined to it, and the
 *   middle what of the whole is near the part;
 * - what is erased is filled with the mean of what is round it.
 *
 * The graphs must be given what the real ones take: their weights
 * (external data), labels as int64, a box or an empty list of them.
 */

/** Where each run of a model says it starts and ends: `<model>/started`, `<model>/ended`. */
const RUNS = 'https://found-run.test';

export type FoundModel =
  | 'subject'
  | 'sky'
  | 'depth'
  | 'encoder'
  | 'decoder'
  | 'erase';

const runtime = (
  hold: Partial<Record<FoundModel, number>>,
  skies: boolean,
  horizon: number | null,
) => `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const HOLD = ${JSON.stringify(hold)};
const tell = (what) => fetch('${RUNS}/' + what, { mode: 'no-cors' }).catch(() => {});
const S = 256;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const subject = ({ input }) => {
  const [, , h, w] = input.dims;
  const count = w * h;
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    data[i] = input.data[i] > 0 && input.data[count + i] < 0 ? 20 : -20;
  }
  return { mask: { data, dims: [1, 1, h, w] } };
};
const sky = (feeds) => {
  const [, , h, w] = feeds['input.1'].dims;
  const data = new Float32Array(w * h);
  const { data: seen } = feeds['input.1'];
  const level = (i, c) => seen[c * w * h + i] * STD[c] + MEAN[c];
  const isGreen = (i) => level(i, 1) > level(i, 0) && level(i, 1) > level(i, 2);
  for (let i = 0; i < data.length; i++) {
    data[i] = (${skies} ? !isGreen(i) : Math.floor(i / w) < h / 2) ? 1 : 0;
  }
  return { 1959: { data, dims: [1, 1, h, w] } };
};
const depth = ({ pixel_values }) => {
  const [, , h, w] = pixel_values.dims;
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = ${horizon === null ? 1 : `Math.max(0, Math.floor(i / w) / h - ${horizon})`};
  return { predicted_depth: { data, dims: [1, h, w] } };
};
const erase = ({ image, mask }) => {
  const count = mask.data.length;
  const sum = [0, 0, 0];
  let seen = 0;
  for (let i = 0; i < count; i++) {
    if (mask.data[i]) continue;
    seen++;
    for (let c = 0; c < 3; c++) sum[c] += image.data[c * count + i];
  }
  const data = new Float32Array(3 * count);
  for (let c = 0; c < 3; c++) data.fill((sum[c] / (seen || 1)) * 255, c * count, (c + 1) * count);
  return { output: { data, dims: image.dims } };
};
const one = () => ({ data: new Float32Array(1), dims: [1, 1, 1, 1] });
// Each cell's color in 16 steps a channel; 0 where nothing is, or white.
const encoder = ({ pixel_values }) => {
  const [, , side] = pixel_values.dims;
  if (side !== 1024) throw new Error('not 1024');
  const { data } = pixel_values;
  const grid = new Float32Array(S * S);
  const at = (c, x, y) => {
    const value = data[c * side * side + (y * 4 + 2) * side + x * 4 + 2];
    return Math.round((value * STD[c] + MEAN[c]) * 15);
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const [r, g, b] = [at(0, x, y), at(1, x, y), at(2, x, y)];
      const none = r + g + b === 0 || r + g + b === 45;
      grid[y * S + x] = none ? 0 : 1 + r * 256 + g * 16 + b;
    }
  }
  return {
    'image_embeddings.0': { data: grid, dims: [1, 1, S, S] },
    'image_embeddings.1': one(),
    'image_embeddings.2': one(),
  };
};
const joined = (start, is) => {
  const seen = new Uint8Array(S * S);
  const todo = [start];
  while (todo.length) {
    const at = todo.pop();
    if (seen[at] || !is(at)) continue;
    seen[at] = 1;
    if (at % S) todo.push(at - 1);
    if (at % S < S - 1) todo.push(at + 1);
    if (at >= S) todo.push(at - S);
    if (at + S < S * S) todo.push(at + S);
  }
  return seen;
};
const decoder = (feeds) => {
  if (!(feeds.input_labels.data instanceof BigInt64Array)) throw new Error('labels not int64');
  const grid = feeds['image_embeddings.0'].data;
  const boxes = feeds.input_boxes;
  if (boxes.dims.length !== 3 || boxes.dims[2] !== 4) throw new Error('not a list of boxes');
  const data = new Float32Array(3 * S * S).fill(-10);
  const put = (k, is) => {
    for (let at = 0; at < S * S; at++) data[k * S * S + at] = is(at) ? 10 : -10;
  };
  let scores = [0.1, 0.9, 0.2];
  if (boxes.dims[1]) {
    const [x1, y1, x2, y2] = Array.from(boxes.data, (v) => (v / 1024) * S);
    const inBox = (at) => {
      const [x, y] = [(at % S) + 0.5, Math.floor(at / S) + 0.5];
      return x >= x1 && x <= x2 && y >= y1 && y <= y2;
    };
    let any = false;
    for (let at = 0; at < S * S; at++) any ||= inBox(at) && grid[at] > 0;
    put(0, () => true);
    put(2, () => true);
    put(1, (at) => {
      if (any) return inBox(at) && grid[at] > 0;
      const [x, y] = [(at % S) + 0.5, Math.floor(at / S) + 0.5];
      const across = (x - (x1 + x2) / 2) / ((x2 - x1) / 2);
      const down = (y - (y1 + y2) / 2) / ((y2 - y1) / 2);
      return across ** 2 + down ** 2 <= 1;
    });
  } else {
    const [x, y] = Array.from(feeds.input_points.data, (v) => Math.min(S - 1, Math.floor((v / 1024) * S)));
    const start = y * S + x;
    if (grid[start]) {
      const part = joined(start, (at) => grid[at] === grid[start]);
      const whole = joined(start, (at) => grid[at] > 0);
      let [left, top, right, bottom] = [S, S, 0, 0];
      part.forEach((is, at) => {
        if (!is) return;
        left = Math.min(left, at % S); right = Math.max(right, at % S);
        top = Math.min(top, Math.floor(at / S)); bottom = Math.max(bottom, Math.floor(at / S));
      });
      const near = 6;
      // Not in order: the smallest first is the engine's to find.
      put(0, (at) => whole[at]);
      put(1, (at) => part[at]);
      put(2, (at) => whole[at] && at % S >= left - near && at % S <= right + near &&
        Math.floor(at / S) >= top - near && Math.floor(at / S) <= bottom + near);
      scores = [0.4, 0.9, 0.6];
    }
  }
  return {
    iou_scores: { data: Float32Array.from(scores), dims: [1, 1, 3] },
    pred_masks: { data, dims: [1, 1, 3, S, S] },
  };
};
const MODELS = {
  'lama-512-f32-1': { name: 'erase', inputNames: ['image', 'mask'], outputNames: ['output'], answer: erase },
  'birefnet-lite-1024-f16-1': { name: 'subject', inputNames: ['input'], outputNames: ['mask'], answer: subject },
  'u2netp-320-1': { name: 'subject', inputNames: ['input'], outputNames: ['mask'], answer: subject },
  'skyseg-u2net-320-1': { name: 'sky', inputNames: ['input.1'], outputNames: ['1959'], answer: sky },
  'depth-anything-v2-small-f32-1': { name: 'depth', inputNames: ['pixel_values'], outputNames: ['predicted_depth'], answer: depth },
  'sam2.1-hiera-tiny-f32-1#0': {
    name: 'encoder',
    inputNames: ['pixel_values'],
    outputNames: ['image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'],
    answer: encoder,
    weights: 'vision_encoder.onnx_data',
  },
  'sam2.1-hiera-tiny-f32-1#2': {
    name: 'decoder',
    inputNames: ['input_points', 'input_labels', 'input_boxes', 'image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'],
    outputNames: ['iou_scores', 'pred_masks', 'object_score_logits'],
    answer: decoder,
    weights: 'prompt_encoder_mask_decoder.onnx_data',
  },
};
export const InferenceSession = {
  async create(model, options) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    const opens = await (await fetch('${RUNS}/' + found.name + '/opens')).text();
    if (opens !== 'yes') throw new Error('The model did not open.');
    if (found.weights) {
      const [data] = options.externalData ?? [];
      if (data?.path !== found.weights || !data.data.length) throw new Error('no weights');
    }
    const { name, answer } = found;
    return {
      ...found,
      run: async (feeds) => {
        const until = performance.now() + (HOLD[name] ?? 0);
        const told = tell(name + '/started');
        if (HOLD[name]) await told;
        // Holds its thread, as a model on the CPU does.
        while (performance.now() < until);
        const outputs = answer(feeds);
        tell(name + '/ended');
        return outputs;
      },
    };
  },
};`;

/**
 * Stands the models in, `hold` ms on the thread each run, those in `fail`
 * not opening; what each has run is counted in `runs`, and `ended` counts
 * those that are over. Call before the page opens; the models are on the
 * device only as `keepModels` puts them there.
 */
export async function standInFoundModels(
  page: Page,
  {
    hold = {},
    fail = [],
    skies = false,
    horizon = 0,
  }: {
    hold?: Partial<Record<FoundModel, number>>;
    fail?: readonly FoundModel[];
    /** The sky is what isn't green, wherever it is. */
    skies?: boolean;
    /** Where the ground ends, 0–1 down the picture. */
    horizon?: number | null;
  } = {},
) {
  const none = () => ({
    subject: 0,
    sky: 0,
    depth: 0,
    encoder: 0,
    decoder: 0,
    erase: 0,
  });
  const runs: Record<FoundModel, number> = none();
  const ended: Record<FoundModel, number> = none();
  const context = page.context();
  let failing = fail;
  await context.route(`${RUNS}/**`, (route) => {
    const [name, what] = new URL(route.request().url()).pathname
      .slice(1)
      .split('/') as [FoundModel, string];
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (what === 'opens') {
      const body = failing.includes(name) ? 'no' : 'yes';
      return route.fulfill({ headers, body });
    }
    (what === 'started' ? runs : ended)[name]++;
    return route.fulfill({ status: 204, headers });
  });
  await context.route(
    'https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**',
    (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: runtime(hold, skies, horizon),
      }),
  );
  return {
    runs,
    ended,
    /** Which models don't open from now on: one that failed is brought back. */
    failing: (next: readonly FoundModel[]) => {
      failing = next;
    },
  };
}

/** The files of the items that find things, kept as past downloads left them. */
export const keptFinders = (
  items: readonly string[] = ['cutout', 'sky', 'depth', 'objects', 'people'],
) => items.flatMap((item) => keptItem(item));

/** An item's models as the catalog has them: what a download has to give. */
export { itemModels };
