import { lookOf, type Profile } from '../adjust/profile';
import { BLEND_MODES } from '../core/blend-modes';
import { boxBlur } from '../core/box-blur';
import { toLinear, toSrgb } from '../core/color-space';
import { getLayerSpec, type LayerKind } from '../layers';
import {
  adjustNumbers,
  slidColor,
  slidersMove,
} from '../layers/adjust/sliders';
import { layerSchema } from '../layers/define';
import { duotoneColor, duotoneNumbers } from '../layers/duotone/tone';
import { gpuRenderers } from '../layers/gpu-renderers';
import { normalizeProps, type PropSchema } from '../schema';
import { assetPixels } from './assets';
import { blendOver } from './blend';
import { blurCanvas } from './blur';
import { createCanvas } from './canvas';
import { blendPictures } from './gpu/blend';
import { blurPicture } from './gpu/blur';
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

/**
 * The layer's GPU renderer with its settings filled out (`benchProps` by
 * default), or null when it has none yet.
 */
function gpuLayer(kind: string, given = benchProps(kind)) {
  const render = gpuRenderers[kind as LayerKind];
  const spec = getLayerSpec(kind);
  if (!render || !spec) return null;
  const props = normalizeProps(layerSchema(spec), given);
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

/** A see-through layer for blending: colors across, alpha rising from the middle out. */
function layerOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const across = context.createLinearGradient(0, 0, width, 0);
  across.addColorStop(0, '#ff2050');
  across.addColorStop(0.5, '#30d0a0');
  across.addColorStop(1, '#4060ff');
  context.fillStyle = across;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = 'destination-in';
  const reach = context.createRadialGradient(
    width / 2,
    height / 2,
    0,
    width / 2,
    height / 2,
    Math.max(width, height) / 2,
  );
  reach.addColorStop(0, 'rgb(0 0 0 / 0.2)');
  reach.addColorStop(1, 'rgb(0 0 0 / 1)');
  context.fillStyle = reach;
  context.fillRect(0, 0, width, height);
  return canvas.transferToImageBitmap();
}

/** A mask fading from hidden at the top to shown at the bottom. */
function maskOf(width: number, height: number): OffscreenCanvas {
  const [canvas, context] = createCanvas(width, height);
  const down = context.createLinearGradient(0, 0, 0, height);
  down.addColorStop(0, 'rgb(0 0 0 / 0)');
  down.addColorStop(1, 'rgb(0 0 0 / 1)');
  context.fillStyle = down;
  context.fillRect(0, 0, width, height);
  return canvas;
}

/** The largest difference, in levels of 255, between 8-bit RGBA and floats. */
function apart(bytes: Uint8ClampedArray, floats: Float32Array) {
  let max = 0;
  for (let i = 0; i < bytes.length; i++) {
    // Where nothing shows, its color means nothing.
    if (i % 4 !== 3 && bytes[i - (i % 4) + 3] === 0) continue;
    const level = Math.min(255, Math.max(0, floats[i] * 255));
    max = Math.max(max, Math.abs(level - bytes[i]));
  }
  return Math.round(max * 100) / 100;
}

/** The largest difference between two float pictures, in levels of 255. */
function farthest(a: Float32Array, b: Float32Array) {
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    max = Math.max(max, Math.abs(a[i] - b[i]) * 255);
  }
  return Math.round(max * 100) / 100;
}

/**
 * A Normal layer through a mask, worked out in floats from the same 8-bit
 * pictures: what both engines should give. The 8-bit engine rounds three
 * times on the way (the faded below, the masked layer, their sum), up to
 * a few levels where little shows, so the mask is checked against this.
 */
function exactMasked(
  below: ImageBitmap,
  layer: ImageBitmap,
  mask: OffscreenCanvas,
  opacity: number,
): Float32Array {
  const { width, height } = below;
  const read = (picture: ImageBitmap | OffscreenCanvas) => {
    const [, context] = createCanvas(width, height);
    context.drawImage(picture, 0, 0);
    return context.getImageData(0, 0, width, height).data;
  };
  const b = read(below);
  const l = read(layer);
  const m = read(mask);
  const out = new Float32Array(b.length);
  for (let p = 0; p < b.length; p += 4) {
    const k = (m[p + 3] / 255) * (opacity / 100);
    const ba = (b[p + 3] / 255) * (1 - k);
    const la = (l[p + 3] / 255) * k;
    const a = ba + la;
    for (let c = 0; c < 3; c++) {
      out[p + c] =
        a > 0 ? ((b[p + c] / 255) * ba + (l[p + c] / 255) * la) / a : 0;
    }
    out[p + 3] = a;
  }
  return out;
}

/**
 * GPU blending against 8-bit blending (`blendOver`): every mode at full
 * and part opacity, with and without a mask, as an overlay and not. Each
 * case's largest difference in levels of 255; `exact masked …`, a Normal
 * layer through the mask against the exact result.
 */
async function parityBlend(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const below = pictureOf(width, height);
  const layer = layerOf(width, height);
  const mask = maskOf(width, height);
  const belowPicture = pictureOfBitmap(device, below);
  const layerPicture = pictureOfBitmap(device, layer);
  const maskPicture = pictureOfBitmap(device, mask);
  const [, context] = createCanvas(width, height);
  const out: Record<string, number> = {};
  try {
    for (const { value: mode } of BLEND_MODES) {
      for (const opacity of [100, 60]) {
        for (const masked of [false, true]) {
          for (const overlay of [false, true]) {
            const copy = await createImageBitmap(layer);
            const blended = blendOver(
              below,
              copy,
              opacity,
              mode,
              overlay,
              masked ? mask : null,
            );
            context.clearRect(0, 0, width, height);
            context.drawImage(blended, 0, 0);
            const bytes = context.getImageData(0, 0, width, height).data;
            if (blended !== below) blended.close();
            const result = blendPictures(
              device,
              belowPicture,
              layerPicture,
              opacity,
              mode,
              overlay,
              masked ? maskPicture : null,
            );
            const floats = await floatsOf(device, result);
            if (result !== layerPicture) closePicture(device, result);
            out[
              `${mode} ${opacity}${masked ? ' masked' : ''}${overlay ? ' overlay' : ''}`
            ] = apart(bytes, floats);
            if (masked && !overlay && mode === 'source-over') {
              const exact = exactMasked(below, layer, mask, opacity);
              out[`exact masked ${opacity}`] = farthest(exact, floats);
            }
          }
        }
      }
    }
  } finally {
    for (const picture of [belowPicture, layerPicture, maskPicture]) {
      closePicture(device, picture);
    }
    layer.close();
  }
  return out;
}

/**
 * The three box blurs `blurPicture` and `blurCanvas` both stand for, worked
 * out in floats at full size on premultiplied color: what both should give.
 * `floats` is straight RGBA, 0–1.
 */
function exactBlur(
  floats: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const out = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i += 4) {
    const a = floats[i + 3];
    for (let c = 0; c < 3; c++) out[i + c] = floats[i + c] * a;
    out[i + 3] = a;
  }
  boxBlur(out, width, height, sigma);
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    for (let c = 0; c < 3; c++) out[i + c] = a > 0 ? out[i + c] / a : 0;
  }
  return out;
}

/**
 * GPU blurring and 8-bit blurring (`blurCanvas`) against the exact result,
 * at a few sizes, on an opaque photo and on a see-through layer: each
 * case's largest difference in levels of 255 (`gpu …`, `8-bit …`) and the
 * GPU's time at this size (`ms …`).
 */
async function parityBlur(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const pictures = {
    opaque: pictureOf(width, height),
    'see-through': layerOf(width, height),
  };
  const [, context] = createCanvas(width, height);
  const read = (picture: ImageBitmap | OffscreenCanvas) => {
    context.clearRect(0, 0, width, height);
    context.drawImage(picture, 0, 0);
    return context.getImageData(0, 0, width, height).data;
  };
  for (const [name, bitmap] of Object.entries(pictures)) {
    const picture = pictureOfBitmap(device, bitmap);
    // The input exactly as the GPU holds it.
    const source = await floatsOf(device, picture);
    for (const sigma of [0.5, 2, 4, 12, 60]) {
      const exact = exactBlur(source, width, height, sigma);
      out[`8-bit ${name} ${sigma}`] = apart(
        read(blurCanvas(bitmap, sigma)),
        exact,
      );
      // Timed the second time, when its pictures come from the pool.
      closePicture(device, blurPicture(device, picture, sigma));
      await device.queue.onSubmittedWorkDone();
      const start = performance.now();
      const result = blurPicture(device, picture, sigma);
      await device.queue.onSubmittedWorkDone();
      out[`ms ${name} ${sigma}`] = Math.round(performance.now() - start);
      const floats = await floatsOf(device, result);
      if (result !== picture) closePicture(device, result);
      out[`gpu ${name} ${sigma}`] = farthest(floats, exact);
    }
    closePicture(device, picture);
  }
  pictures['see-through'].close();
  return out;
}

type Color = (rgb: readonly number[]) => number[];

/**
 * Layers checked against their own formulas worked out in floats, where
 * the 8-bit result is wrong (docs/high-bit-pipeline.md §7): the color
 * function for a layer's settings, and the cases tried over `benchProps`.
 */
const EXACT: Record<
  string,
  {
    cases: Record<string, unknown>[];
    color(props: Record<string, unknown>): Color;
  }
> = {
  adjust: {
    cases: [
      {},
      { profile: 'vivid', profileAmount: 125 },
      { profile: 'portrait', profileAmount: 200, exposure: 0 },
      // Light pushed past white, then saturated: nothing clipped between.
      { exposure: 80, contrast: 40, saturation: 60, vibrance: 50 },
    ],
    color: (props) => {
      const look = lookOf(
        props.profile as Profile,
        Number(props.profileAmount),
      );
      const sliders = props as Parameters<typeof slidersMove>[0];
      const numbers = slidersMove(sliders) ? adjustNumbers(sliders) : null;
      return (rgb) => {
        let color = rgb;
        if (look) {
          color = look(
            toLinear(rgb[0]),
            toLinear(rgb[1]),
            toLinear(rgb[2]),
          ).map(toSrgb);
        }
        return numbers ? slidColor(color, numbers) : [...color];
      };
    },
  },
  duotone: {
    cases: [{}, { contrast: 70 }, { contrast: -50 }],
    color: (props) => {
      const numbers = duotoneNumbers(
        props as Parameters<typeof duotoneNumbers>[0],
      );
      return (rgb) => duotoneColor(rgb, numbers);
    },
  },
};

/**
 * The GPU result of the layers in `EXACT` against their formulas in
 * floats, case by case (`kind n`), in levels of 255.
 */
async function exactLayers(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const input = pictureOfBitmap(device, pictureOf(width, height));
  const source = await floatsOf(device, input);
  const out: Record<string, number> = {};
  try {
    for (const [kind, { cases, color }] of Object.entries(EXACT)) {
      const spec = getLayerSpec(kind);
      if (!spec) throw new Error(`Unknown layer "${kind}".`);
      for (const [n, given] of cases.entries()) {
        const props = normalizeProps(layerSchema(spec), {
          ...benchProps(kind),
          ...given,
        }) as Record<string, unknown>;
        const layer = gpuLayer(kind, props);
        if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
        const output = await layer(input, gpuContext(device));
        const floats = await floatsOf(device, output);
        if (output !== input) closePicture(device, output);
        const exact = new Float32Array(source.length);
        const each = color(props);
        for (let i = 0; i < source.length; i += 4) {
          exact.set(each([source[i], source[i + 1], source[i + 2]]), i);
          exact[i + 3] = source[i + 3];
        }
        out[`${kind} ${n}`] = farthest(floats, exact);
      }
    }
  } finally {
    closePicture(device, input);
  }
  return out;
}

/** The GPU parts compared with their 8-bit counterparts, by name. */
const PARTS: Record<
  string,
  (width: number, height: number) => Promise<Record<string, number>>
> = { blend: parityBlend, blur: parityBlur, 'exact-layers': exactLayers };

/** How far a GPU part is from its 8-bit counterpart, case by case (G3). */
export function parityPart(
  part: string,
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const compare = PARTS[part];
  if (!compare) throw new Error(`No GPU part "${part}".`);
  return compare(width, height);
}
