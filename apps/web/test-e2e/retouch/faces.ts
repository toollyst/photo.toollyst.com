import type { Page } from '@playwright/test';

/** ONNX Runtime Web with the face recognition model: a face's mean color as its vector, after `pause` ms. */
export async function standInRecognition(page: Page, pause = 0) {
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
const recognize = ({ data }) => {
  const [, , h, w] = data.dims;
  if (h !== 112 || w !== 112) throw new Error('not 112');
  const plane = h * w;
  const vector = new Float32Array(128);
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let i = 0; i < plane; i++) sum += data.data[c * plane + i];
    vector[c] = sum / plane;
  }
  return { fc1: { data: vector, dims: [1, 128] } };
};
const MODELS = {
  'sface-2021dec-f32-1': { inputNames: ['data'], outputNames: ['fc1'], run: recognize },
};
export const InferenceSession = {
  async create(model) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    return { ...found, run: async (feeds) => {
      await new Promise((done) => setTimeout(done, ${pause}));
      return found.run(feeds);
    } };
  },
};`,
      }),
    );
}
