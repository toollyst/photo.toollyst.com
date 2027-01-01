import { itemModels, keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { keepModels } from '../engine/agent';

/*
 * The model that knows what photos show, stood in for: ONNX Runtime Web
 * with a picture's numbers its mean color, and words' the colors they say
 * (red, green, blue), in English or Korean.
 */

const [LOOKS] = itemModels('looks');

/** A SentencePiece model that has each of these whole, and letters for the rest. */
function pieces(words: readonly string[]): number[] {
  const encoder = new TextEncoder();
  const letters = 'abcdefghijklmnopqrstuvwxyz▁빨강초록파랑 것';
  // Each start of a word too: pieces are merged of two that there are.
  const starts = words.flatMap((word) =>
    Array.from({ length: word.length - 2 }, (_, i) => word.slice(0, i + 2)),
  );
  const all = ['<pad>', '<eos>', ...words, ...new Set(starts), ...letters];
  return [...new Set(all)].flatMap((piece, n) => {
    const text = [...encoder.encode(piece)];
    const score = new Uint8Array(Float32Array.of(-n).buffer);
    const body = [10, text.length, ...text, 21, ...score, 24, n < 2 ? 3 : 1];
    return [10, body.length, ...body];
  });
}

const WORDS = ['red', 'green', 'blue', '빨강', '초록', '파랑'];

const RUNTIME = `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const N = 768;
const look = ({ pixel_values }) => {
  const [count, , h, w] = pixel_values.dims;
  if (h !== 256 || w !== 256) throw new Error('not 256');
  const data = new Float32Array(count * N);
  for (let n = 0; n < count; n++) {
    const mean = [0, 1, 2].map((c) => {
      let sum = 0;
      for (let i = 0; i < h * w; i++) sum += pixel_values.data[(n * 3 + c) * h * w + i];
      return sum / (h * w);
    });
    const grey = (mean[0] + mean[1] + mean[2]) / 3;
    // What has no color is what no color says.
    mean.forEach((v, c) => { data[n * N + c] = v - grey; });
    data[n * N + 3] = 0.05;
  }
  return { pooler_output: { data, dims: [count, N] } };
};
const words = ({ input_ids }) => {
  if (!(input_ids.data instanceof BigInt64Array) || input_ids.data.length !== 64) throw new Error('not 64 ids');
  const ids = Array.from(input_ids.data, Number);
  const data = new Float32Array(N);
  for (const id of ids) if (id >= 2 && id < 8) data[(id - 2) % 3] = 1;
  if (!data.some(Boolean)) data[9] = 1;
  return { pooler_output: { data, dims: [1, N] } };
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const answer = id.endsWith('#0') ? look : id.endsWith('#1') ? words : null;
    if (!id.startsWith('${LOOKS.id}') || !answer) throw new Error('no model');
    return {
      inputNames: [answer === look ? 'pixel_values' : 'input_ids'],
      outputNames: ['pooler_output'],
      run: async (feeds) => answer(feeds),
    };
  },
};`;

/** Stands it in; it is on the device once `keepLooksModel` puts it there. */
export const standInLooks = (page: Page) =>
  page
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: RUNTIME,
      }),
    );

/** Puts its files on the device as the page opens, as a download before would have; `modelsKept` once they are. */
export async function keepLooksModel(page: Page) {
  const files = keptItem('looks');
  await keepModels(page, files);
  await page.addInitScript(
    ({ path, bytes }) => {
      const host = window as unknown as { __kept?: Promise<unknown> };
      host.__kept = Promise.resolve(host.__kept).then(async () => {
        let folder = await navigator.storage.getDirectory();
        for (const name of path.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name);
        }
        const file = await folder.getFileHandle(path[path.length - 1]);
        const writable = await file.createWritable({ keepExistingData: true });
        const data = Uint8Array.from(bytes);
        await writable.write({ type: 'write', position: 0, data });
        await writable.close();
      });
    },
    { path: files[2].path, bytes: pieces(WORDS) },
  );
}
