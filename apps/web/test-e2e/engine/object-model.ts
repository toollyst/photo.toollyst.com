import type { Page } from '@playwright/test';

/*
 * A stand-in for ONNX Runtime Web with only the object model (SAM 2.1),
 * which answers from what it was shown, as the real one does: its encoder
 * keeps, for each cell of its 256 × 256 grid over its square input, whether
 * the cell is red (the 4 × 4 pixels' red plane, standardised, above 0); its
 * decoder's best mask is the red cells inside the box asked about, at the
 * model's own size (square, low resolution, over what the encoder saw), the
 * other two masks everything. So the mask is only as sharp as the model's
 * view of the thing: a picture squeezed into the square input loses what
 * the grid cannot hold. Kept on the device as the tests' `keepModels` puts
 * it (`keptItem('objects')`).
 */
export async function standInObjectModel(page: Page) {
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
const S = 256;
const one = () => ({ data: new Float32Array(1), dims: [1, 1, 1, 1] });
const encoder = ({ pixel_values }) => {
  const side = pixel_values.dims[2];
  if (side !== 1024 || pixel_values.dims[3] !== 1024) throw new Error('not 1024');
  const cell = side / S;
  const red = pixel_values.data;
  const grid = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let sum = 0;
      for (let dy = 0; dy < cell; dy++) {
        for (let dx = 0; dx < cell; dx++) {
          sum += red[(y * cell + dy) * side + x * cell + dx];
        }
      }
      grid[y * S + x] = sum > 0 ? 1 : 0;
    }
  }
  return {
    'image_embeddings.0': { data: grid, dims: [1, 1, S, S] },
    'image_embeddings.1': one(),
    'image_embeddings.2': one(),
  };
};
const decoder = (feeds) => {
  if (!(feeds.input_labels.data instanceof BigInt64Array)) throw new Error('labels not int64');
  const grid = feeds['image_embeddings.0'].data;
  if (grid.length !== S * S) throw new Error('not the encoder’s');
  const [x1, y1, x2, y2] = Array.from(feeds.input_boxes.data, (v) => (v / 1024) * S);
  const data = new Float32Array(3 * S * S).fill(10);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const inBox = x + 0.5 >= x1 && x + 0.5 <= x2 && y + 0.5 >= y1 && y + 0.5 <= y2;
      data[S * S + y * S + x] = inBox && grid[y * S + x] ? 10 : -10;
    }
  }
  return {
    iou_scores: { data: Float32Array.from([0.1, 0.9, 0.2]), dims: [1, 1, 3] },
    pred_masks: { data, dims: [1, 1, 3, S, S] },
  };
};
const MODELS = {
  'sam2.1-hiera-tiny-f32-1#0': {
    inputNames: ['pixel_values'],
    outputNames: ['image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'],
    run: encoder,
    weights: 'vision_encoder.onnx_data',
  },
  'sam2.1-hiera-tiny-f32-1#2': {
    inputNames: ['input_points', 'input_labels', 'input_boxes', 'image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'],
    outputNames: ['iou_scores', 'pred_masks', 'object_score_logits'],
    run: decoder,
    weights: 'prompt_encoder_mask_decoder.onnx_data',
  },
};
export const InferenceSession = {
  async create(model, options) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    if (found.weights) {
      const [data] = options.externalData ?? [];
      if (data?.path !== found.weights || !data.data.length) throw new Error('no weights');
    }
    return { ...found, run: async (feeds) => found.run(feeds) };
  },
};`,
      }),
    );
}
