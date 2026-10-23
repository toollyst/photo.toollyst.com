import type { Page } from '@playwright/test';

/*
 * A stand-in for ONNX Runtime Web with only the subject models (the cutout
 * item's BiRefNet and U²-Netp), which answer from what they were shown, as
 * the real ones do: the subject is each cell of their square input that is
 * red (its red plane, standardised, above 0 and its green below), at the
 * model's own size. So a mask is only as sharp as the model's view of the
 * picture: a long picture squeezed into the square input loses the rows the
 * grid cannot hold. Kept on the device as the tests' `keepModels` puts it
 * (`keptItem('cutout')`).
 */
export async function standInSubjectModel(page: Page) {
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
const subject = ({ input }) => {
  const [, , h, w] = input.dims;
  if (w !== h) throw new Error('not square');
  const count = w * h;
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const red = input.data[i] > 0 && input.data[count + i] < 0;
    data[i] = red ? 20 : -20;
  }
  return { mask: { data, dims: [1, 1, h, w] } };
};
const MODELS = {
  'birefnet-lite-1024-f16-1': { inputNames: ['input'], outputNames: ['mask'], run: subject },
  'u2netp-320-1': { inputNames: ['input'], outputNames: ['mask'], run: subject },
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
}
