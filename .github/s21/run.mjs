// Asks a Mac's GPU whether SAM 2.1's decoder takes a point with an empty box
// (docs/build/items/S-21.md), as the CPU does: node .github/s21/run.mjs
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url).pathname;
const { chromium } = createRequire(`${root}apps/web/package.json`)(
  '@playwright/test',
);
const server = createServer((_, answer) => {
  answer.setHeader('content-type', 'text/html');
  answer.end('<!doctype html><title>s21</title>');
});
await new Promise((ready) => server.listen(0, ready));
const mac = process.platform === 'darwin';
const browser = await chromium.launch({
  args: [
    '--enable-unsafe-webgpu',
    mac ? '--use-angle=metal' : '--enable-unsafe-swiftshader',
  ],
});
const page = await browser.newPage();
page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
await page.goto(`http://localhost:${server.address().port}/`);

/** Three things on gray, a point on each: what each runner finds there. */
const ask = async () => {
  const BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';
  const SAM =
    'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx/';
  const adapter = await navigator.gpu?.requestAdapter();
  const out = {
    gpu: adapter && {
      info: `${adapter.info?.vendor} ${adapter.info?.architecture} ${adapter.info?.description}`,
      f16: adapter.features.has('shader-f16'),
      buffers: adapter.limits.maxStorageBuffersPerShaderStage,
    },
  };
  const get = async (name) =>
    new Uint8Array(await (await fetch(SAM + name)).arrayBuffer());
  const names = ['vision_encoder.onnx', 'prompt_encoder_mask_decoder.onnx'];
  const files = {};
  for (const name of names) {
    files[name] = await get(name);
    files[`${name}_data`] = await get(`${name}_data`);
  }
  const S = 1024;
  const canvas = new OffscreenCanvas(S, S);
  const c = canvas.getContext('2d');
  c.fillStyle = '#777';
  c.fillRect(0, 0, S, S);
  const things = [
    ['#c22', 250, 300, 150],
    ['#2a4', 700, 250, 110],
    ['#26c', 560, 720, 190],
  ];
  for (const [color, x, y, r] of things) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  }
  const { data } = c.getImageData(0, 0, S, S);
  const pixels = new Float32Array(3 * S * S);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  for (let i = 0; i < S * S; i++) {
    for (let k = 0; k < 3; k++) {
      pixels[k * S * S + i] = (data[i * 4 + k] / 255 - mean[k]) / std[k];
    }
  }
  const masks = {};
  for (const ep of ['wasm', 'webgpu']) {
    const ort = await import(
      BASE + (ep === 'webgpu' ? 'ort.webgpu.min.mjs' : 'ort.wasm.min.mjs')
    );
    ort.env.wasm.wasmPaths = BASE;
    ort.env.wasm.numThreads = 1;
    const said = { decoder: [] };
    out[ep] = said;
    try {
      const open = async (name) => {
        const from = performance.now();
        const session = await ort.InferenceSession.create(files[name], {
          executionProviders: [ep],
          logSeverityLevel: 3,
          externalData: [{ path: `${name}_data`, data: files[`${name}_data`] }],
        });
        return [session, Math.round(performance.now() - from)];
      };
      const [encoder, opened] = await open(names[0]);
      said.encoderOpens = opened;
      for (let k = 0; k < 2; k++) {
        const from = performance.now();
        const made = await encoder.run({
          [encoder.inputNames[0]]: new ort.Tensor('float32', pixels, [
            1,
            3,
            S,
            S,
          ]),
        });
        said[`encoder${k + 1}`] = Math.round(performance.now() - from);
        said.made = {};
        for (const [name, tensor] of Object.entries(made)) {
          said.made[name] = tensor.dims;
          masks[name] = tensor;
        }
        if (k) continue;
      }
      const seen = Object.fromEntries(
        Object.keys(said.made).map((name) => [
          name,
          new ort.Tensor('float32', masks[name].data.slice(), said.made[name]),
        ]),
      );
      delete said.made;
      const [decoder] = await open(names[1]);
      for (const [, x, y] of things) {
        const from = performance.now();
        const answer = await decoder.run({
          ...seen,
          input_points: new ort.Tensor(
            'float32',
            Float32Array.from([x, y]),
            [1, 1, 1, 2],
          ),
          input_labels: new ort.Tensor(
            'int64',
            BigInt64Array.from([1n]),
            [1, 1, 1],
          ),
          input_boxes: new ort.Tensor(
            'float32',
            new Float32Array(0),
            [1, 0, 4],
          ),
        });
        const took = Math.round(performance.now() - from);
        const found = answer.pred_masks.data.slice();
        const key = `mask ${x} ${y}`;
        const cells = found.length / 3;
        const ious = [0, 1, 2].map((k) => {
          if (!masks[key]) return null;
          let both = 0;
          let either = 0;
          for (let i = k * cells; i < (k + 1) * cells; i++) {
            const a = found[i] > 0;
            const b = masks[key][i] > 0;
            if (a && b) both++;
            if (a || b) either++;
          }
          return either ? +(both / either).toFixed(4) : 1;
        });
        masks[key] ??= found;
        said.decoder.push({
          took,
          dims: answer.pred_masks.dims,
          scores: [...answer.iou_scores.data].map((v) => +v.toFixed(3)),
          againstCpu: ious,
        });
      }
    } catch (error) {
      said.failed = String(error).slice(0, 600);
    }
  }
  return out;
};
try {
  const value = await Promise.race([
    page.evaluate(ask),
    new Promise((_, no) =>
      setTimeout(() => no(new Error('over 8 minutes')), 480_000),
    ),
  ]);
  console.log(JSON.stringify(value, null, 1));
} catch (error) {
  console.log('failed', String(error).slice(0, 600));
}
await browser.close();
server.close();
process.exit(0);
