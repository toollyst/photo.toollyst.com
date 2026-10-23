import { getLayerSpec, type LayerKind } from '../layers';
import { layerSchema } from '../layers/define';
import { gpuRenderers } from '../layers/gpu-renderers';
import { normalizeProps, type PropSchema } from '../schema';
import { assetPixels } from './assets';
import { createCanvas } from './canvas';
import { gpuDevice } from './gpu/device';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
} from './gpu/picture';
import type { GpuContext } from './gpu/renderer';
import { computeStep } from './pipeline';
import type { BenchEngine, BenchResult, ParityResult } from './protocol';
import { NO_SETTINGS } from './state';

/*
 * Worker only. How long one layer takes on a picture of a given size: the
 * step computed as a run computes it (the layer, then its blend), on a
 * made-up photo, its own settings moved a quarter of the way from their
 * defaults so it has work to do. The engine's speed budget is measured with
 * it, the same way for every engine; `parityLayer` compares the GPU
 * engine's result with the 8-bit one's (docs/high-bit-pipeline.md G3).
 */

let picture: { key: string; bitmap: ImageBitmap } | null = null;

/** A photo-like picture: soft gradients, hard edges and fine grain. */
function pictureOf(width: number, height: number): ImageBitmap {
  const key = `${width}x${height}`;
  if (picture?.key === key) return picture.bitmap;
  picture?.bitmap.close();
  const [canvas, context] = createCanvas(width, height);
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#1d3b6e');
  sky.addColorStop(0.55, '#f3c27a');
  sky.addColorStop(1, '#2b2118');
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  const sun = context.createRadialGradient(
    width * 0.7,
    height * 0.45,
    0,
    width * 0.7,
    height * 0.45,
    height * 0.4,
  );
  sun.addColorStop(0, 'rgb(255 244 214 / 0.9)');
  sun.addColorStop(1, 'rgb(255 244 214 / 0)');
  context.fillStyle = sun;
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#3a5a40';
  for (let i = 0; i < 24; i++) {
    const x = ((i * 0.618) % 1) * width;
    context.fillRect(x, height * 0.6, width / 40, height * 0.4);
  }
  const grain = context.getImageData(0, 0, width, height);
  let seed = 1;
  for (let i = 0; i < grain.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = (seed % 9) - 4;
    grain.data[i] += n;
    grain.data[i + 1] += n;
    grain.data[i + 2] += n;
  }
  context.putImageData(grain, 0, 0);
  picture = { key, bitmap: canvas.transferToImageBitmap() };
  return picture.bitmap;
}

/**
 * The layer's own settings moved a quarter of the way from their defaults,
 * toward the far end; everything else (opacity, blend, mask) as it is.
 */
export function benchProps(kind: string): Record<string, unknown> {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  const props: Record<string, unknown> = {};
  for (const [name, prop] of Object.entries(spec.props as PropSchema)) {
    if (prop.type !== 'number') continue;
    const value = prop.default;
    const far = value < prop.max ? prop.max : prop.min;
    props[name] = value + (far - value) * 0.25;
  }
  return props;
}

/** Waits for drawing queued on `bitmap` by reading one of its pixels. */
function settled(bitmap: ImageBitmap) {
  const [, context] = createCanvas(1, 1);
  context.drawImage(bitmap, 0, 0, 1, 1, 0, 0, 1, 1);
  context.getImageData(0, 0, 1, 1);
}

/** One step of just this layer, as the 8-bit engine computes it. */
async function canvasStep(kind: string, input: ImageBitmap) {
  const step = {
    id: 'bench',
    enabled: true,
    layers: [{ id: 'layer', kind, props: benchProps(kind) }],
  };
  return computeStep(input, step, NO_SETTINGS, () => {}, new Map(), 1, {
    clip: async () => null,
    asset: assetPixels,
  });
}

/** The layer's GPU renderer and its settings filled out, or null when it has none yet. */
function gpuLayer(kind: string) {
  const render = gpuRenderers[kind as LayerKind];
  const spec = getLayerSpec(kind);
  if (!render || !spec) return null;
  const props = normalizeProps(layerSchema(spec), benchProps(kind));
  return (input: Picture, context: GpuContext) =>
    render(input, props as never, context);
}

const gpuContext = (device: GPUDevice): GpuContext => ({
  device,
  scale: 1,
  status: () => {},
});

export async function benchLayer(
  kind: string,
  width: number,
  height: number,
  runs: number,
  engine: BenchEngine,
): Promise<BenchResult> {
  const props = benchProps(kind);
  const bitmap = pictureOf(width, height);
  const ms: number[] = [];
  let passthrough = false;
  if (engine === 'gpu') {
    const layer = gpuLayer(kind);
    if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
    const device = await gpuDevice();
    const input = pictureOfBitmap(device, bitmap);
    await device.queue.onSubmittedWorkDone();
    try {
      for (let run = -1; run < runs; run++) {
        const start = performance.now();
        const output = await layer(input, gpuContext(device));
        await device.queue.onSubmittedWorkDone();
        if (run >= 0) ms.push(performance.now() - start);
        passthrough = output === input;
        if (output !== input) closePicture(device, output);
      }
    } finally {
      closePicture(device, input);
    }
    return { kind, engine, props, ms, passthrough };
  }
  // The first run is not counted: it loads what the layer needs.
  for (let run = -1; run < runs; run++) {
    const start = performance.now();
    const done = await canvasStep(kind, bitmap);
    settled(done.bitmap);
    if (run >= 0) ms.push(performance.now() - start);
    passthrough = done.passthrough;
    if (done.bitmap !== bitmap) done.bitmap.close();
  }
  return { kind, engine, props, ms, passthrough };
}

/**
 * How far the GPU engine's result is from the 8-bit engine's for this
 * layer, in levels of 255: the largest difference over the color channels
 * and alpha, the mean, and the share of channels more than a level apart.
 */
export async function parityLayer(
  kind: string,
  width: number,
  height: number,
): Promise<ParityResult> {
  const layer = gpuLayer(kind);
  if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
  const bitmap = pictureOf(width, height);
  const done = await canvasStep(kind, bitmap);
  const [, context] = createCanvas(width, height);
  context.drawImage(done.bitmap, 0, 0);
  if (done.bitmap !== bitmap) done.bitmap.close();
  const bytes = context.getImageData(0, 0, width, height).data;
  const device = await gpuDevice();
  const input = pictureOfBitmap(device, bitmap);
  const output = await layer(input, gpuContext(device));
  const floats = await floatsOf(device, output);
  if (output !== input) closePicture(device, output);
  closePicture(device, input);
  let max = 0;
  let sum = 0;
  let over = 0;
  for (let i = 0; i < bytes.length; i++) {
    const level = Math.min(255, Math.max(0, floats[i] * 255));
    const apart = Math.abs(level - bytes[i]);
    if (apart > max) max = apart;
    sum += apart;
    if (apart > 1) over++;
  }
  return {
    kind,
    props: benchProps(kind),
    max: Math.round(max * 100) / 100,
    mean: Math.round((sum / bytes.length) * 1000) / 1000,
    over: over / bytes.length,
  };
}
