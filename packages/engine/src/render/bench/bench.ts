import {
  type BrightnessContrast,
  brightnessCurve,
} from '../../adjust/brightness-contrast';
import { type PointColor, pointColorMove } from '../../adjust/point-color';
import { lookOf, type Profile } from '../../adjust/profile';
import type { Intent } from '../../color/icc';
import type { RgbSpaceId } from '../../color/profiles';
import {
  BLEND_MODES,
  dissolveSeed,
  dissolveShare,
  isCanvasBlend,
} from '../../core/color/blend-modes';
import {
  linearOfOklab,
  oklabOf,
  toLinear,
  toSrgb,
  toSrgbSigned,
} from '../../core/color/color-space';
import { curveFunction, LINEAR_CURVE } from '../../core/color/curve';
import { lutAsset, lutFromFunction } from '../../core/color/lut';
import type { Curve } from '../../core/types';
import {
  motionBlur,
  motionSteps,
  spinBlur,
  spinSteps,
  zoomBlur,
  zoomSteps,
} from '../../filters/blurs';
import type { Planes } from '../../filters/planes';
import { oilPaint } from '../../filters/stylize';
import { getLayerSpec, type LayerKind } from '../../layers';
import {
  adjustNumbers,
  slidColor,
  slidersMove,
} from '../../layers/adjust/sliders';
import { profileReading, readRgb } from '../../layers/assign-profile/reading';
import { convertRgb, rgbConversion } from '../../layers/convert-profile/linear';
import { isMaskable, layerSchema } from '../../layers/define';
import { displaceLights } from '../../layers/displace/gpu';
import { duotoneColor, duotoneNumbers } from '../../layers/duotone/tone';
import { LOOKS, lookColor } from '../../layers/filter/looks';
import { gpuRenderers } from '../../layers/gpu-renderers';
import { type HueSettings, hueColor } from '../../layers/hue/color';
import {
  hueSaturationColor,
  hueSaturationOf,
} from '../../layers/hue-saturation/color';
import { layerStyle } from '../../layers/style';
import { fillBytesOf } from '../../layers/transform/gpu';
import { guidedFilter } from '../../retouch/guided-filter';
import { normalizeProps, type PropSchema } from '../../schema';
import { assetPixels, setAsset } from '../assets';
import { blendOver } from '../blend';
import { blurCanvas } from '../blur';
import { createCanvas, drawOnCpu } from '../canvas';
import { exactBlur, exactFaded, exactShrunk } from '../exact';
import { assetPictures } from '../gpu/asset-pictures';
import { blendPictures, changedPictures } from '../gpu/blend';
import { blurPicture, premultiplied } from '../gpu/blur';
import { decontaminatedPicture } from '../gpu/decontaminate';
import { gpuDevice } from '../gpu/device';
import { guidedPicture, selfGuidedPicture } from '../gpu/guided';
import { kuwaharaPicture } from '../gpu/kuwahara';
import { layerMaskOf } from '../gpu/mask';
import { smearPicture } from '../gpu/paint/smear';
import { type PixelPass, runPixelPass } from '../gpu/pass';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import { regionPicture } from '../gpu/region';
import type { GpuContext } from '../gpu/renderer';
import { shrinkPicture } from '../gpu/resample';
import { styledPicture } from '../gpu/style';
import type { MaskValues } from '../mask/mask';
import { withinRegion } from '../mask/region';
import { computeStep } from '../pipeline';
import type { BenchEngine, BenchResult, ParityResult } from '../protocol';
import { NO_SETTINGS, SILENT } from '../state';
import { styled } from '../style';
import { exactStyled, over } from '../style-exact';
import { parityBright } from './bench-bright';
import { parityColorView } from './bench-color-view';
import { exactComposites, parityComposite } from './bench-composite';
import {
  parityCopies,
  parityEmpty,
  parityFrame,
  parityReadout,
} from './bench-copies';
import {
  DRAWING_GIVEN,
  DRAWING_PICTURES,
  type DrawingBench,
  holdDrawingAssets,
  parityDrawing,
} from './bench-drawing';
import { EXACT_PICTURES, floatsOfPlanes, planesOfFloats } from './bench-exact';
import {
  benchLayerSources,
  COPIES_GIVEN,
  exactCopies,
} from './bench-exact-copies';
import {
  exactDisplacedBy,
  exactDisplaceLights,
  exactTransform,
  exactTrim,
  type Floats,
  GEOMETRY_GIVEN,
  GEOMETRY_PICTURES,
} from './bench-exact-geometry';
import { SVG_PICTURES } from './bench-exact-svg';
import { parityBake, parityEncode } from './bench-files';
import { parityInk } from './bench-ink';
import { exactMerges, parityMerge } from './bench-merge';
import { exactModels, MODEL_GIVEN, parityModels } from './bench-models';
import {
  parityBlendIf,
  parityDecontaminate,
  parityMask,
  parityMix,
  parityPlacement,
} from './bench-parts';
import {
  apart,
  apartFromExact,
  BENCH_LAYER,
  benchLayerOf,
  bytesOf,
  fadeMask,
  farthest,
  layerApart,
  layerOf,
  OTHER_PHOTO,
  otherPhotoOf,
  pictureOf,
  shownApart,
} from './bench-pictures';
import { holdRawAssets, RAW_GIVEN, RAW_PICTURES } from './bench-raw';
import { exactRetouches, parityRetouch } from './bench-retouch';

/*
 * Worker only. How long one layer takes on a picture of a given size: the
 * step computed as a run computes it (the layer, then its blend), on a
 * made-up photo, its own settings moved a quarter of the way from their
 * defaults so it has work to do. The engine's speed budget is measured with
 * it, the same way for every engine; `parityLayer` compares the GPU
 * engine's result with the 8-bit one's (docs/high-bit-pipeline.md G3).
 */

/**
 * The layer's own settings moved a quarter of the way from their defaults,
 * toward the far end; everything else (opacity, blend, mask) as it is.
 */
export function benchProps(kind: string): Record<string, unknown> {
  // The worker holds the bench's assets as it holds the editor's.
  setAsset(BENCH_LUT.id, BENCH_LUT.blob);
  holdDrawingAssets(kind);
  holdRawAssets(kind);
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  const props: Record<string, unknown> = {};
  for (const [name, prop] of Object.entries(spec.props as PropSchema)) {
    if (prop.type !== 'number') continue;
    const value = prop.default;
    // A value with no most is benched as far as its slider goes.
    const most = prop.sliderMax ?? prop.max;
    const far = value < most ? most : (prop.sliderMin ?? prop.min);
    props[name] = value + (far - value) * 0.25;
  }
  return { ...props, ...BENCH_GIVEN[kind] };
}

/**
 * A 33³ table (finer than the 17 points function-made tables take) that
 * mixes the channels unevenly, so the LUT layer is benched and compared
 * through a real lookup between its points, never the picture passed on.
 */
const BENCH_LUT = lutAsset(
  lutFromFunction(
    (r, g, b) => [
      0.6 * r + 0.4 * g * g,
      0.5 * g + 0.5 * r * b,
      0.3 + 0.7 * b * b - 0.2 * r,
    ],
    33,
  ),
);

/**
 * Settings besides the numbers a layer is benched with: colorize by hand,
 * as its model isn't in the bench (both engines run the same code round
 * it); the other photo for the layers that read one; a table for the
 * LUT (`BENCH_LUT`); strokes, pins, planes, a face's and a body's points,
 * an area to fill and a soft edge to clean along for the layers that do
 * nothing without them.
 */
const BENCH_GIVEN: Record<string, Record<string, unknown>> = {
  colorize: {
    auto: false,
    points: [{ x: 0.3, y: 0.4, color: '#c03040', spread: 30 }],
  },
  collage: { photos: [OTHER_PHOTO] },
  displace: { photos: [OTHER_PHOTO] },
  stack: { photos: [OTHER_PHOTO] },
  lut: { lut: { name: 'Mix', asset: BENCH_LUT.id } },
  ...GEOMETRY_GIVEN,
  ...DRAWING_GIVEN,
  ...MODEL_GIVEN,
  ...COPIES_GIVEN,
  ...RAW_GIVEN,
};

/** Waits for drawing queued on `bitmap` by reading one of its pixels. */
export function settled(bitmap: ImageBitmap) {
  const [, context] = createCanvas(1, 1);
  context.drawImage(bitmap, 0, 0, 1, 1, 0, 0, 1, 1);
  context.getImageData(0, 0, 1, 1);
}

/**
 * One step of just this layer, as the 8-bit engine computes it, at
 * `scale` (below 1, a preview); the other photo open
 * (`otherPhotoOf`, sized after the input), and another layer of the photo
 * to draw again (`benchLayerOf`, `BENCH_LAYER`).
 */
export async function canvasStep(
  kind: string,
  input: ImageBitmap,
  props: Record<string, unknown> = benchProps(kind),
  scale = 1,
) {
  const step = {
    id: 'bench',
    enabled: true,
    layers: [{ id: 'layer', kind, props }],
  };
  const others = new Map([
    [OTHER_PHOTO, otherPhotoOf(input.width, input.height)],
  ]);
  return computeStep(input, step, NO_SETTINGS, SILENT, others, scale, {
    clip: async (id) =>
      id === BENCH_LAYER ? benchLayerOf(input.width, input.height) : null,
    asset: assetPixels,
  });
}

/** The 8-bit engine's step (`canvasStep`) read back as RGBA, at the size it makes. */
async function eightBitBytes(
  kind: string,
  bitmap: ImageBitmap,
  props: Record<string, unknown>,
) {
  const done = await canvasStep(kind, bitmap, props);
  const [, made] = createCanvas(done.bitmap.width, done.bitmap.height);
  made.drawImage(done.bitmap, 0, 0);
  const { data } = made.getImageData(
    0,
    0,
    made.canvas.width,
    made.canvas.height,
  );
  if (done.bitmap !== bitmap) done.bitmap.close();
  return data;
}

/**
 * The layer's GPU renderer with its settings filled out (`benchProps` by
 * default), or null when it has none yet. Its picture is laid over its
 * input at its opacity and blend (an overlay layer's always), as the 8-bit
 * step lays it: through its mask when it has one and doesn't read its own
 * (a clipping mask clips by the context's `layer`), its colors cleaned
 * along the mask's soft edge when asked (`maskDecontaminate`).
 */
export function gpuLayer(kind: string, given = benchProps(kind)) {
  const render = gpuRenderers[kind as LayerKind];
  const spec = getLayerSpec(kind);
  if (!render || !spec) return null;
  const props = normalizeProps(layerSchema(spec), given);
  return async (input: Picture, context: GpuContext) => {
    let out = await render(input, props as never, context);
    if (spec.role !== 'pixel' || out === input) return out;
    const { device } = context;
    const mask =
      isMaskable(spec) && !spec.ownMask
        ? await layerMaskOf(
            device,
            props as unknown as MaskValues,
            input,
            context.status,
            context,
          )
        : null;
    if (mask && Number(props.maskDecontaminate) > 0) {
      const clean = decontaminatedPicture(
        device,
        out,
        mask,
        Number(props.maskDecontaminate),
      );
      if (clean !== out) closePicture(device, out);
      out = clean;
    }
    const laid = [
      device,
      input,
      out,
      Number(props.opacity),
      String(props.blend),
    ] as const;
    const shown = spec.overlay
      ? blendPictures(...laid, true, mask)
      : changedPictures(...laid, mask);
    if (mask) closePicture(device, mask);
    if (shown !== out) closePicture(device, out);
    return shown;
  };
}

/**
 * As `canvasStep`'s: the other photo (`other`, uploaded), nothing under
 * the layer, the worker's assets; with the input's `size`, the bench's
 * other layer too (`BENCH_LAYER`: drawn alone at that size, and as a brush
 * draws it, as the pipeline's `brushArt` cuts it).
 */
export const gpuContext = (
  device: GPUDevice,
  other: Picture | null = null,
  scale = 1,
  size: { width: number; height: number } | null = null,
): GpuContext => ({
  ...NO_SETTINGS,
  device,
  scale,
  status: () => {},
  photo: (id) => (id === OTHER_PHOTO ? other : null),
  under: null,
  // The assets the worker holds, as `canvasStep`'s.
  asset: assetPictures(device),
  ...(size ? benchLayerSources(device, size) : {}),
});

/** The other photo for a picture `width` × `height`, on the GPU and as floats. */
async function otherOn(device: GPUDevice, width: number, height: number) {
  const picture = pictureOfBitmap(device, otherPhotoOf(width, height));
  const floats: Floats = {
    data: await floatsOf(device, picture),
    width: picture.width,
    height: picture.height,
  };
  return { picture, floats };
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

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
    const other = pictureOfBitmap(device, otherPhotoOf(width, height));
    await device.queue.onSubmittedWorkDone();
    try {
      for (let run = -1; run < runs; run++) {
        const start = performance.now();
        const output = await layer(
          input,
          gpuContext(device, other, 1, { width, height }),
        );
        await device.queue.onSubmittedWorkDone();
        if (run >= 0) ms.push(performance.now() - start);
        passthrough = output === input;
        if (output !== input) closePicture(device, output);
      }
    } finally {
      closePicture(device, input);
      closePicture(device, other);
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
 * and alpha, the mean, and the share of channels more than a level apart;
 * at full size, and again as a preview (`half`: a picture half the size
 * at scale 0.5). An error on one side is the result's `error`; both
 * failing the same way leaves the layer `untested`, never a match.
 */
export async function parityLayer(
  kind: string,
  width: number,
  height: number,
): Promise<ParityResult> {
  if (!gpuLayer(kind)) throw new Error(`"${kind}" has no GPU renderer yet.`);
  const full = await compared(kind, width, height, 1);
  const half = await compared(
    kind,
    Math.max(1, Math.round(width / 2)),
    Math.max(1, Math.round(height / 2)),
    0.5,
  );
  const { error, untested, ...apartFull } = full;
  return {
    kind,
    props: benchProps(kind),
    ...apartFull,
    ...(error || half.error
      ? { error: error ?? `At half size: ${half.error}` }
      : {}),
    ...(untested || half.untested
      ? { untested: untested ?? half.untested }
      : {}),
    half: { max: half.max, mean: half.mean, over: half.over },
  };
}

type Compared = Omit<ParityResult, 'kind' | 'props' | 'half'>;

/** One comparison of the layer's two results, on a picture `width` × `height` at `scale`. */
async function compared(
  kind: string,
  width: number,
  height: number,
  scale: number,
): Promise<Compared> {
  const nothing = { max: Number.NaN, mean: Number.NaN, over: Number.NaN };
  const layer = gpuLayer(kind);
  if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
  const bitmap = pictureOf(width, height);
  const done = await canvasStep(kind, bitmap, benchProps(kind), scale);
  // A layer that changes the size is read at its own.
  const made = { width: done.bitmap.width, height: done.bitmap.height };
  const [, context] = createCanvas(made.width, made.height);
  context.drawImage(done.bitmap, 0, 0);
  if (done.bitmap !== bitmap) done.bitmap.close();
  const bytes = context.getImageData(0, 0, made.width, made.height).data;
  const device = await gpuDevice();
  const input = pictureOfBitmap(device, bitmap);
  const other = pictureOfBitmap(device, otherPhotoOf(width, height));
  let output: Picture;
  try {
    output = await layer(
      input,
      gpuContext(device, other, scale, { width, height }),
    );
  } catch (error) {
    closePicture(device, input);
    closePicture(device, other);
    const gpu = messageOf(error);
    // Both failing alike compares nothing: the layer is untested.
    if (done.error === gpu) return { ...nothing, untested: gpu };
    return {
      ...nothing,
      error: done.error ? `8-bit: ${done.error}; GPU: ${gpu}` : `GPU: ${gpu}`,
    };
  }
  closePicture(device, other);
  if (done.error) {
    if (output !== input) closePicture(device, output);
    closePicture(device, input);
    return { ...nothing, error: `8-bit: ${done.error}` };
  }
  const size = { width: output.width, height: output.height };
  const floats = await floatsOf(device, output);
  if (output !== input) closePicture(device, output);
  closePicture(device, input);
  if (size.width !== made.width || size.height !== made.height) {
    throw new Error(
      `"${kind}" makes ${size.width}×${size.height} on the GPU, ${made.width}×${made.height} in 8 bits.`,
    );
  }
  // As they show (`layerApart`): a premultiplied canvas holds no color
  // where little shows.
  return layerApart(bytes, floats);
}

/**
 * A layer over `below`, worked out in floats from the pictures as the GPU
 * holds them (straight RGBA, 0–1): what both engines should give
 * (`blendOver`'s rules), past 0–1 by `blendColors`'s rule (`clipped`, the
 * 8-bit one). Without a mask the layer is composited over `below` at its
 * opacity with its mode (a full-strength Normal layer not an overlay
 * replaces it). Through a mask it is composited in full (an overlay's
 * always), then faded into `below` by the mask's alpha × opacity; the
 * 8-bit engine rounds three times on the way there (the faded below, the
 * masked layer, their sum), up to a few levels where little shows, so the
 * mask is checked against this.
 */
function exactBlended(
  below: Float32Array,
  layer: Float32Array,
  mask: Float32Array | null,
  width: number,
  height: number,
  opacity: number,
  mode: string,
  overlay: boolean,
  clipped = false,
): Float32Array {
  const composited = (amount: number) =>
    over(
      { data: below, width, height },
      { data: layer, width, height },
      amount,
      mode,
      clipped,
    ).data;
  if (!mask) {
    if (!overlay && opacity >= 100 && mode === 'source-over') return layer;
    return composited(opacity);
  }
  const top = overlay || mode !== 'source-over' ? composited(100) : layer;
  return exactFaded(below, top, mask, opacity);
}

/**
 * A Dissolve layer over `below`, worked out as `exactBlended` is: each
 * pixel shows the layer whole by its share (`dissolveShare`, `perPixel`
 * full-size pixels to one of these), its cover reckoned in 32-bit floats
 * as the GPU reckons it, so both pick the same pixels.
 */
function exactDissolved(
  below: Float32Array,
  layer: Float32Array,
  mask: Float32Array | null,
  width: number,
  height: number,
  opacity: number,
  perPixel: number,
): Float32Array {
  const whole = Float32Array.from(layer);
  for (let p = 3; p < whole.length; p += 4) whole[p] = 1;
  const top = over(
    { data: below, width, height },
    { data: whole, width, height },
    100,
    'dissolve',
  ).data;
  const f32 = Math.fround;
  const amount = f32(opacity / 100);
  const shares = new Float32Array(below.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const k = mask ? f32(mask[p + 3] * amount) : amount;
      const cover = f32(layer[p + 3] * k);
      shares[p + 3] = dissolveShare(x, y, perPixel, DISSOLVE_SEED, cover);
    }
  }
  return exactFaded(below, top, shares, 100);
}

/** The bench's Dissolve layer's seed. */
const DISSOLVE_SEED = dissolveSeed('bench dissolve');

/**
 * The modes whose result may pass 1 where the 8-bit engine (Photoshop's 8
 * and 16 bits) clips it toward the color's luminosity (RT-121).
 */
const CLIPPED_ABOVE_ONE = new Set(['hue', 'saturation', 'color', 'luminosity']);

/** `floats` with each channel times `gain`, plus `lift`; alpha as it is. */
function brightened(floats: Float32Array, gain: number, lift: number) {
  const out = Float32Array.from(floats);
  for (let i = 0; i < out.length; i++) {
    if (i % 4 !== 3) out[i] = out[i] * gain + lift;
  }
  return out;
}

/**
 * GPU blending against 8-bit blending (`blendOver`): every mode at full
 * and part opacity, with and without a mask, as an overlay and not. Each
 * case's largest difference in levels of 255 (`mode …`, the canvas's 16
 * modes only: the old engine refuses the other 11); against the exact
 * result in floats (`exact …`); the same on inputs past 0–1, a photo
 * brighter than white with colors below 0 under a layer past white
 * (`exact bright …`); for the modes whose float result passes 1 where
 * the 8-bit one clips, the 8-bit result against the exact one by its own
 * rule (`8-bit rule …`), so the clip is the only difference; and Dissolve
 * on a preview at half size against the full-size pattern made smaller
 * (`exact dissolve … at half`).
 */
async function parityBlend(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const below = pictureOf(width, height);
  const layer = layerOf(width, height);
  const mask = fadeMask(width, height);
  const belowPicture = pictureOfBitmap(device, below);
  const layerPicture = pictureOfBitmap(device, layer);
  const maskPicture = pictureOfBitmap(device, mask);
  const [, context] = createCanvas(width, height);
  const out: Record<string, number> = {};
  const made: Picture[] = [];
  try {
    // The inputs exactly as the GPU holds them.
    const [belowFloats, layerFloats, maskFloats] = await Promise.all(
      [belowPicture, layerPicture, maskPicture].map((picture) =>
        floatsOf(device, picture),
      ),
    );
    // Past 0–1: as after an exposure up, and a layer brighter than white.
    const brightBelow = brightened(belowFloats, 2.5, -0.2);
    const brightLayer = brightened(layerFloats, 1.6, 0);
    const brightBelowPicture = pictureOfFloats(
      device,
      width,
      height,
      brightBelow,
    );
    const brightLayerPicture = pictureOfFloats(
      device,
      width,
      height,
      brightLayer,
    );
    made.push(brightBelowPicture, brightLayerPicture);
    for (const { value: mode } of BLEND_MODES) {
      for (const opacity of [100, 60]) {
        for (const masked of [false, true]) {
          for (const overlay of [false, true]) {
            const gpu = async (from: Picture, top: Picture, scale = 1) => {
              const result = blendPictures(
                device,
                from,
                top,
                opacity,
                mode,
                overlay,
                masked ? maskPicture : null,
                { seed: DISSOLVE_SEED, scale },
              );
              const floats = await floatsOf(device, result);
              if (result !== top) closePicture(device, result);
              return floats;
            };
            const exact = (
              from: Float32Array,
              top: Float32Array,
              clipped = false,
              perPixel = 1,
            ) =>
              mode === 'dissolve'
                ? exactDissolved(
                    from,
                    top,
                    masked ? maskFloats : null,
                    width,
                    height,
                    opacity,
                    perPixel,
                  )
                : exactBlended(
                    from,
                    top,
                    masked ? maskFloats : null,
                    width,
                    height,
                    opacity,
                    mode,
                    overlay,
                    clipped,
                  );
            const floats = await gpu(belowPicture, layerPicture);
            const name = `${mode} ${opacity}${masked ? ' masked' : ''}${overlay ? ' overlay' : ''}`;
            out[`exact ${name}`] = farthest(
              floats,
              exact(belowFloats, layerFloats),
            );
            out[`exact bright ${name}`] = farthest(
              await gpu(brightBelowPicture, brightLayerPicture),
              exact(brightBelow, brightLayer),
            );
            if (mode === 'dissolve' && opacity < 100 && !overlay) {
              // These pictures as a preview of one twice their size.
              out[`exact ${name} at half`] = farthest(
                await gpu(belowPicture, layerPicture, 0.5),
                exact(belowFloats, layerFloats, false, 2),
              );
            }
            if (!isCanvasBlend(mode)) continue;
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
            out[name] = apart(bytes, floats);
            if (CLIPPED_ABOVE_ONE.has(mode)) {
              out[`8-bit rule ${name}`] = apartFromExact(
                bytes,
                exact(belowFloats, layerFloats, true),
              );
            }
          }
        }
      }
    }
  } finally {
    for (const picture of [belowPicture, layerPicture, maskPicture, ...made]) {
      closePicture(device, picture);
    }
    layer.close();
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
      out[`8-bit ${name} ${sigma}`] = apartFromExact(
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
  'assign-profile': {
    cases: [
      { space: 'adobe-rgb' },
      { space: 'prophoto-rgb' },
      { space: 'srgb', was: 'adobe-rgb' },
      { space: 'display-p3', was: 'prophoto-rgb' },
    ],
    color: (props) => {
      const reading = profileReading(
        props.space as RgbSpaceId,
        props.was as RgbSpaceId,
      );
      return (rgb) => readRgb(reading, rgb);
    },
  },
  'convert-profile': {
    cases: [
      { space: 'adobe-rgb' },
      { space: 'prophoto-rgb' },
      { space: 'display-p3', intent: 'absolute', blackPoint: false },
    ],
    color: (props) => {
      const conversion = rgbConversion(
        props.space as RgbSpaceId,
        props.intent as Intent,
      );
      return (rgb) => convertRgb(conversion, rgb);
    },
  },
  curve: {
    // More contrast, a red of its own: as it is, and its colors held.
    cases: [100, 40, 0].map((refine) => ({
      curve: {
        ...LINEAR_CURVE,
        rgb: [0, 0, 0.25, 0.14, 0.75, 0.88, 1, 1],
        red: [0, 0.03, 0.5, 0.56, 1, 1],
      },
      // Their own table is checked with the 8-bit engine's.
      shadows: 0,
      darks: 0,
      lights: 0,
      highlights: 0,
      refine,
    })),
    color: (props) => {
      const { rgb: all, red, green, blue } = props.curve as Curve;
      const own = [red, green, blue].map((points) => curveFunction(points));
      const over = curveFunction(all);
      const way = Number(props.refine) / 100;
      return (rgb) => {
        const kept = rgb.map((v, c) => own[c](v));
        const full = kept.map(over);
        if (way === 1) return full;
        const [a, b] = [full, kept].map(([r, g, b]) => {
          const lab = [0, 0, 0];
          oklabOf(toLinear(r), toLinear(g), toLinear(b), lab);
          return lab;
        });
        const light = [0, 0, 0];
        linearOfOklab(
          a[0],
          b[1] + (a[1] - b[1]) * way,
          b[2] + (a[2] - b[2]) * way,
          light,
        );
        return light.map(toSrgbSigned);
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
  'point-color': {
    cases: [
      {},
      { color: '#3060c0', hue: -90, saturation: -100, range: 100 },
      { color: '#40a040', lightness: -100, saturation: 100, range: 0 },
      { variance: -100 },
      { variance: 100, hue: 20, range: 100 },
    ],
    color: (props) => {
      const move = pointColorMove(props as PointColor);
      const encoded = (v: number) => Math.sign(v) * toSrgb(Math.abs(v));
      return (rgb) => move(rgb.map(toLinear))?.map(encoded) ?? [...rgb];
    },
  },
  hue: {
    cases: [
      {},
      // Saturation pushed past HSL's 1: colors past sRGB, kept.
      { saturation: 100, shift: 40 },
      { mode: 'colorize', color: 200, strength: 80, lightness: -30 },
      { shift: -120, saturation: -50, lightness: 40 },
    ],
    color: (props) => (rgb) => hueColor(rgb, props as HueSettings),
  },
  'hue-saturation': {
    cases: [
      { saturation: 60, hue: 25, lightness: 10 },
      { redsHue: -60, redsSaturation: 90, greensSaturation: -100 },
      // Edges of its own, and lightness both ways where two ranges meet.
      {
        bluesLightness: -70,
        cyansLightness: 80,
        cyansFrom: 150,
        cyansFull: 190,
        cyansFades: 192,
        cyansTo: 250,
      },
    ],
    color: (props) => {
      const settings = hueSaturationOf(props);
      return (rgb) => hueSaturationColor(rgb, settings);
    },
  },
  'brightness-contrast': {
    cases: [
      { brightness: 90, contrast: 40 },
      { brightness: -120, contrast: -50 },
      { brightness: 30, contrast: 60, legacy: true },
    ],
    color: (props) => {
      const curve = brightnessCurve(props as BrightnessContrast);
      return (rgb) => rgb.map(curve);
    },
  },
  filter: {
    cases: [{}, { look: 'vintage' }, { look: 'noir' }, { look: 'sepia' }],
    color: (props) => {
      const look = LOOKS[String(props.look)];
      const mix = Number(props.amount) / 100;
      return (rgb) =>
        lookColor(
          look,
          rgb.map((v) => v * 255),
          mix,
        ).map((v) => v / 255);
    },
  },
};

/**
 * Layers one after another, against the same chain worked out exactly
 * (`GEOMETRY_PICTURES`, `exactTrim`), each layer's settings over the
 * bench's: Trim after a Resize finds the same box on floats a resample
 * left noise in (RT-106).
 */
const EXACT_CHAINS: Record<string, [string, Record<string, unknown>][]> = {
  'trim after resize': [
    ['transform', { angle: 7, edges: 'expand', background: 'transparent' }],
    ['resize', { scale: 45, smoothing: 'bicubic' }],
    ['trim', { by: 'clear' }],
  ],
  'trim after resize, one side': [
    ['transform', { angle: -5, edges: 'expand', background: 'transparent' }],
    ['resize', { scale: 70, smoothing: 'bicubic-sharper' }],
    ['trim', { by: 'clear', top: false, left: false }],
  ],
};

/**
 * A layer's defaults with what the bench gives it (`BENCH_GIVEN`) and
 * `given` over them, as the layer reads them.
 */
function defaultsWith(kind: string, given: Record<string, unknown>) {
  setAsset(BENCH_LUT.id, BENCH_LUT.blob);
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  return normalizeProps(layerSchema(spec), {
    ...BENCH_GIVEN[kind],
    ...given,
  }) as Record<string, unknown>;
}

/** The tone and color layers past 0–1 (`bench-bright.ts`), at their defaults with each case over them. */
const parityBrightTones = (width: number, height: number) =>
  parityBright(width, height, {
    layer: (kind, given) => gpuLayer(kind, defaultsWith(kind, given)),
    props: defaultsWith,
    context: (device) => gpuContext(device),
  });

/** The layers that put one picture with another (`bench-composite.ts`), at their defaults with each case over them. */
const COMPOSITE_LAYERS = {
  layer: (kind: string, given: Record<string, unknown>) =>
    gpuLayer(kind, defaultsWith(kind, given)),
  props: defaultsWith,
};
const parityComposites = (width: number, height: number) =>
  parityComposite(width, height, COMPOSITE_LAYERS);
const parityRetouches = (width: number, height: number) =>
  parityRetouch(width, height, COMPOSITE_LAYERS);
const parityMerges = (width: number, height: number) =>
  parityMerge(width, height, COMPOSITE_LAYERS);
const parityModelLayers = (width: number, height: number) =>
  parityModels(width, height, COMPOSITE_LAYERS);

/** `benchProps` with `given` over them, as the layer reads them. */
function propsWith(kind: string, given: Record<string, unknown>) {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`Unknown layer "${kind}".`);
  return normalizeProps(layerSchema(spec), {
    ...benchProps(kind),
    ...given,
  }) as Record<string, unknown>;
}

/**
 * The GPU result of the layers in `EXACT`, `EXACT_PICTURES` and
 * `GEOMETRY_PICTURES` against their formulas in floats, case by case
 * (`kind n`), in levels of 255, and again as a preview: half the size at
 * scale 0.5 (`kind n at half`); for the pictures, the 8-bit result too
 * (`8-bit kind n`, at full size), to show how far off it is. Displace is
 * measured in two parts (`displace map n`, its map smoothed and stretched;
 * `displace n`, the move by the map the GPU made): at the bench's 257 % a
 * level of the map moves a pixel 2.6 px, so a float's rounding in the map
 * is a level at a hard edge of the picture, and the map is held on its
 * own instead. The layers that put one picture with another, the
 * retouching layers that copy, the layers that merge shots and the layers
 * that use the device's models are measured by `bench-composite.ts`,
 * `bench-retouch.ts`, `bench-merge.ts` and `bench-models.ts`
 * (`exactComposites`, `exactRetouches`, `exactMerges`, `exactModels`).
 */
async function exactLayers(
  width: number,
  height: number,
  only?: ReadonlySet<string>,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  for (const scale of [1, 0.5]) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const at = scale === 1 ? '' : ' at half';
    const bitmap = pictureOf(w, h);
    const input = pictureOfBitmap(device, bitmap);
    const source = await floatsOf(device, input);
    const other = await otherOn(device, w, h);
    const context = gpuContext(device, other.picture, scale, {
      width: w,
      height: h,
    });
    try {
      for (const [kind, { cases, color }] of Object.entries(EXACT)) {
        if (only && !only.has(kind)) continue;
        for (const [n, given] of cases.entries()) {
          const props = propsWith(kind, given);
          const layer = gpuLayer(kind, props);
          if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
          const output = await layer(input, context);
          const floats = await floatsOf(device, output);
          if (output !== input) closePicture(device, output);
          const exact = new Float32Array(source.length);
          const each = color(props);
          for (let i = 0; i < source.length; i += 4) {
            exact.set(each([source[i], source[i + 1], source[i + 2]]), i);
            exact[i + 3] = source[i + 3];
          }
          out[`${kind} ${n}${at}`] = farthest(floats, exact);
        }
      }
      const pictures = {
        ...EXACT_PICTURES,
        ...SVG_PICTURES,
        ...GEOMETRY_PICTURES,
        ...RAW_PICTURES,
        ...DRAWING_PICTURES,
      };
      for (const [kind, entry] of Object.entries(pictures)) {
        if (only && !only.has(kind)) continue;
        const { cases, picture } = entry;
        // The picture the case works on: the bench's, or one made from it.
        const given =
          'input' in entry && entry.input ? entry.input(source, w, h) : null;
        const start = given
          ? pictureOfFloats(device, given.width, given.height, given.data)
          : input;
        const from = given ?? { data: source, width: w, height: h };
        for (const [n, values] of cases.entries()) {
          const props = propsWith(kind, values);
          const layer = gpuLayer(kind, props);
          if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
          const output = await layer(start, context);
          const floats = await floatsOf(device, output);
          if (output !== start) closePicture(device, output);
          let exact: Float32Array;
          if (kind === 'displace') {
            const lights = await displaceLights(start, props as never, context);
            out[`displace map ${n}${at}`] = farthest(
              lights,
              exactDisplaceLights(
                props,
                from.data,
                from.width,
                from.height,
                other.floats,
                scale,
              ),
            );
            exact = exactDisplacedBy(
              props,
              from.data,
              from.width,
              from.height,
              lights,
              scale,
            );
          } else if (kind === 'transform') {
            // Fill finds its corners on the GPU's tilt in bytes: the
            // exact fill is found on the same (`filledTilt`).
            exact = exactTransform(
              props,
              from.data,
              from.width,
              from.height,
              await fillBytesOf(device, start, props as never),
            );
          } else {
            exact = await picture(
              props,
              from.data,
              from.width,
              from.height,
              other.floats,
              scale,
            );
          }
          out[`${kind} ${n}${at}`] =
            floats.length === exact.length
              ? farthest(floats, exact)
              : Number.NaN;
          if (scale !== 1 || given) continue;
          const eightBit = async () => {
            const data = await eightBitBytes(kind, bitmap, props);
            const whole = await picture(props, source, w, h, other.floats, 1);
            return data.length === whole.length
              ? apartFromExact(data, whole)
              : Number.NaN;
          };
          out[`8-bit ${kind} ${n}`] = await eightBit();
          if (!('onCpu' in entry && entry.onCpu)) continue;
          // Both drawn by one rasteriser: what is left is how each lays
          // the coverage on.
          drawOnCpu(true);
          try {
            out[`8-bit on the CPU ${kind} ${n}`] = await eightBit();
          } finally {
            drawOnCpu(false);
          }
        }
        if (start !== input) closePicture(device, start);
      }
      if (scale !== 1) continue;
      const chained = { ...pictures, trim: { picture: exactTrim } };
      for (const [name, chain] of Object.entries(EXACT_CHAINS)) {
        if (only) break;
        let gpu = input;
        let exact: Float32Array | null = source;
        let size = { width: w, height: h };
        for (const [kind, given] of chain) {
          const props = propsWith(kind, given);
          const layer = gpuLayer(kind, props);
          if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
          const next = await layer(gpu, context);
          if (gpu !== input && next !== gpu) closePicture(device, gpu);
          gpu = next;
          // Each exact step at the size it was given; a size the GPU
          // doesn't match fails below.
          exact =
            exact && exact.length === size.width * size.height * 4
              ? await chained[kind as keyof typeof chained].picture(
                  props,
                  exact,
                  size.width,
                  size.height,
                  other.floats,
                  scale,
                )
              : null;
          size = { width: gpu.width, height: gpu.height };
        }
        const floats = await floatsOf(device, gpu);
        if (gpu !== input) closePicture(device, gpu);
        // As they show: a resample leaves colors on pixels all but clear.
        out[name] =
          exact && floats.length === exact.length
            ? shownApart(floats, exact)
            : Number.NaN;
      }
    } finally {
      closePicture(device, input);
      closePicture(device, other.picture);
    }
  }
  // The layers that use the device's models, over their stand-ins.
  Object.assign(out, await exactModels(width, height, COMPOSITE_LAYERS, only));
  if (only) return out;
  // The layers that put one picture with another, over what is under them.
  Object.assign(out, await exactComposites(width, height, COMPOSITE_LAYERS));
  // And the retouching layers that copy, with real strokes and areas.
  Object.assign(out, await exactRetouches(width, height, COMPOSITE_LAYERS));
  // And the layers that merge shots.
  Object.assign(out, await exactMerges(width, height, COMPOSITE_LAYERS));
  // And the layers that draw a picture again: instances, Repeat.
  Object.assign(out, await exactCopies(width, height, COMPOSITE_LAYERS));
  return out;
}

/**
 * A see-through shape layer for styles: a rounded box with a hole in it,
 * colors across, 90 % opaque, its edges smooth.
 */
function shapeOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const across = context.createLinearGradient(0, 0, width, 0);
  across.addColorStop(0, '#ff2050');
  across.addColorStop(1, '#3060ff');
  context.fillStyle = across;
  context.globalAlpha = 0.9;
  const short = Math.min(width, height);
  context.beginPath();
  context.roundRect(
    width * 0.2,
    height * 0.24,
    width * 0.6,
    height * 0.52,
    short * 0.08,
  );
  context.moveTo(width * 0.62 + short * 0.08, height * 0.5);
  context.arc(width * 0.62, height * 0.5, short * 0.08, 0, Math.PI * 2);
  context.fill('evenodd');
  return canvas.transferToImageBitmap();
}

/** `shapeOf`'s, its colors fading out across it to nothing: soft edges. */
function fadingOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  const shape = shapeOf(width, height);
  context.drawImage(shape, 0, 0);
  shape.close();
  const out = context.createLinearGradient(width * 0.25, 0, width * 0.7, 0);
  out.addColorStop(0, '#000000');
  out.addColorStop(1, 'transparent');
  context.globalCompositeOperation = 'destination-in';
  context.fillStyle = out;
  context.fillRect(0, 0, width, height);
  return canvas.transferToImageBitmap();
}

/**
 * Layer styles for `parityStyle`, as a layer's values: each effect alone,
 * with its options, and a few together. Sizes are % of the shorter side;
 * the pattern overlay's 6.25 % repeats every 24 pixels at 512 × 384, so
 * the canvas copies its tile unscaled.
 */
const STYLE_CASES: Record<string, Record<string, unknown>> = {
  'drop shadow': { styleShadow: true },
  'drop shadow spread, cone, noise': {
    styleShadow: true,
    styleShadowBlend: 'source-over',
    styleShadowSpread: 30,
    styleShadowContour: 'cone',
    styleShadowNoise: 20,
    styleShadowSize: 4,
    styleShadowDistance: 3,
  },
  'drop shadow not knocked out, fill 40': {
    styleShadow: true,
    styleShadowKnockout: false,
    styleFill: 40,
    styleShadowBlend: 'source-over',
  },
  'outer glow': { styleGlow: true },
  'outer glow precise, range': {
    styleGlow: true,
    styleGlowTechnique: 'precise',
    styleGlowRange: 30,
    styleGlowSize: 4,
    styleGlowSpread: 20,
    styleGlowBlend: 'source-over',
  },
  'outer glow gradient, jitter, noise': {
    styleGlow: true,
    styleGlowFill: 'gradient',
    styleGlowStops: [{ at: 40, color: '#ff8800' }],
    styleGlowJitter: 20,
    styleGlowNoise: 10,
    styleGlowSize: 4,
    styleGlowBlend: 'source-over',
  },
  'inner shadow': { styleInnerShadow: true },
  'inner shadow choke, ring': {
    styleInnerShadow: true,
    styleInnerShadowChoke: 25,
    styleInnerShadowContour: 'ring',
    styleInnerShadowSize: 3,
    styleInnerShadowBlend: 'source-over',
  },
  'inner glow': { styleInnerGlow: true },
  'inner glow from the center, precise': {
    styleInnerGlow: true,
    styleInnerGlowSource: 'center',
    styleInnerGlowTechnique: 'precise',
    styleInnerGlowSize: 3,
    styleInnerGlowBlend: 'source-over',
  },
  'stroke outside': { styleStroke: true },
  'stroke inside': {
    styleStroke: true,
    styleStrokePosition: 'inside',
    styleStrokeWidth: 1.5,
    styleStrokeColor: '#ffee00',
  },
  'stroke center, multiply': {
    styleStroke: true,
    styleStrokePosition: 'center',
    styleStrokeWidth: 2,
    styleStrokeBlend: 'multiply',
    styleStrokeColor: '#20a040',
  },
  'stroke gradient': {
    styleStroke: true,
    styleStrokeWidth: 2,
    styleStrokeFill: 'gradient',
    styleStrokeGradientAngle: 30,
  },
  'stroke pattern': {
    styleStroke: true,
    styleStrokeWidth: 2.5,
    styleStrokeFill: 'pattern',
    styleStrokePatternSize: 3,
  },
  // Drawn on `fadingOf`'s soft edges, and round `shapeOf`'s own outline.
  'stroke outside, soft': { styleStroke: true },
  'stroke center, soft': {
    styleStroke: true,
    styleStrokePosition: 'center',
    styleStrokeWidth: 2,
  },
  'stroke center, round its outline': {
    styleStroke: true,
    styleStrokePosition: 'center',
    styleStrokeWidth: 2,
  },
  'color overlay': { styleOverlay: true },
  'color overlay 60': { styleOverlay: true, styleOverlayOpacity: 60 },
  'color overlay hard light': {
    styleOverlay: true,
    styleOverlayBlend: 'hard-light',
    styleOverlayColor: '#30c0ff',
  },
  'gradient overlay': { styleGradient: true, styleGradientOpacity: 80 },
  'gradient radial, reversed': {
    styleGradient: true,
    styleGradientStyle: 'radial',
    styleGradientReverse: true,
    styleGradientScale: 70,
  },
  'gradient angle, stops': {
    styleGradient: true,
    styleGradientStyle: 'angle',
    styleGradientStops: [
      { at: 30, color: '#ff0000' },
      { at: 60, color: 'transparent' },
    ],
    styleGradientAngle: 45,
  },
  'gradient diamond, overlay': {
    styleGradient: true,
    styleGradientStyle: 'diamond',
    styleGradientBlend: 'overlay',
  },
  'gradient reflected': {
    styleGradient: true,
    styleGradientStyle: 'reflected',
    styleGradientAngle: 10,
  },
  'gradient noise': { styleGradient: true, styleGradientType: 'noise' },
  'pattern overlay': { stylePattern: true, stylePatternSize: 6.25 },
  'pattern overlay turned': {
    stylePattern: true,
    stylePatternAngle: 30,
    stylePatternName: 'checker',
    stylePatternBackground: '#ffffff',
    stylePatternOpacity: 70,
  },
  'picture pattern overlay, turned, moved': {
    stylePattern: true,
    stylePatternName: 'image',
    stylePatternImage: 'tile',
    stylePatternSize: 20,
    stylePatternAngle: 20,
    stylePatternX: 30,
    stylePatternY: -45,
  },
  'picture pattern stroke': {
    styleStroke: true,
    styleStrokeWidth: 6,
    styleStrokeFill: 'pattern',
    styleStrokePattern: 'image',
    styleStrokePatternImage: 'tile',
    styleStrokePatternSize: 12,
    styleStrokePatternX: 50,
  },
  satin: { styleSatin: true },
  'satin gaussian, not inverted': {
    styleSatin: true,
    styleSatinInvert: false,
    styleSatinContour: 'gaussian',
    styleSatinBlend: 'source-over',
  },
  'bevel inner, smooth': { styleBevel: true, styleBevelSize: 3 },
  'bevel outer, chisel': {
    styleBevel: true,
    styleBevelKind: 'outer',
    styleBevelTechnique: 'chisel',
    styleBevelSize: 3,
  },
  'emboss softened, gloss, contour': {
    styleBevel: true,
    styleBevelKind: 'emboss',
    styleBevelSize: 4,
    styleBevelSoften: 1,
    styleBevelGloss: 'cone',
    styleBevelContour: 'gaussian',
  },
  'pillow emboss down, deep': {
    styleBevel: true,
    styleBevelKind: 'pillow',
    styleBevelDown: true,
    styleBevelSize: 3,
    styleBevelDepth: 250,
  },
  'fill 40: shadow, stroke, inner shadow': {
    styleFill: 40,
    styleShadow: true,
    styleStroke: true,
    styleStrokePosition: 'center',
    styleInnerShadow: true,
  },
  'fill 30: overlay multiply, satin, inner glow': {
    styleFill: 30,
    styleOverlay: true,
    styleOverlayBlend: 'multiply',
    styleSatin: true,
    styleInnerGlow: true,
  },
  'blends with what is under: dodge shadow, luminosity glow': {
    styleShadow: true,
    styleShadowBlend: 'color-dodge',
    styleShadowColor: '#ffaa00',
    styleGlow: true,
    styleGlowBlend: 'luminosity',
  },
  'every effect': {
    styleShadow: true,
    styleGlow: true,
    styleInnerShadow: true,
    styleInnerGlow: true,
    styleStroke: true,
    styleOverlay: true,
    styleOverlayOpacity: 30,
    styleGradient: true,
    styleGradientOpacity: 40,
    stylePattern: true,
    stylePatternOpacity: 30,
    styleSatin: true,
    styleBevel: true,
  },
};

/**
 * Cases the 8-bit engine works out with a single rounding of its own (a
 * solid color painted on the content), so the GPU matches it to a level.
 */
const STYLE_EXACT_IN_8_BITS = ['color overlay'];

/**
 * GPU layer styles (`styledPicture`) and 8-bit ones (`styled`) against the
 * exact result (`exactStyled`, floats on the CPU), each style on a
 * see-through shape layer over a photo, the photo under it as its
 * backdrop, compared once the layer is on the photo: each case's largest
 * difference in levels of 255 (`gpu …`, `8-bit …`), and the GPU against
 * the 8-bit engine (`gpu to 8-bit …`) where that rounds once. The 8-bit
 * engine rounds each of its masks' steps (six box blur passes, the
 * contour's table) and every canvas it draws on, so the exact result is
 * the measure.
 */
async function parityStyle(
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const photo = pictureOf(width, height);
  /** A layer's picture, and it exactly as the GPU holds it. */
  const inputOf = async (bitmap: ImageBitmap) => {
    const picture = pictureOfBitmap(device, bitmap);
    const data = await floatsOf(device, picture);
    const size = { width: bitmap.width, height: bitmap.height };
    return { bitmap, picture, surface: { data, ...size } };
  };
  const tile = await inputOf(layerOf(40, 30));
  const tiled = <T>(each: T) => new Map([['tile', each]]);
  const { picture: photoPicture, surface: photoSurface } = await inputOf(photo);
  const whole = await inputOf(shapeOf(width, height));
  const fading = await inputOf(fadingOf(width, height));
  const [, context] = createCanvas(width, height);
  const out: Record<string, number> = {};
  try {
    for (const [name, values] of Object.entries(STYLE_CASES)) {
      const style = layerStyle(values);
      if (!style) throw new Error(`"${name}" draws no style.`);
      const outline = name.endsWith('outline') ? whole : null;
      const drawn = outline || name.endsWith('soft') ? fading : whole;
      const old = styled(
        await createImageBitmap(drawn.bitmap),
        style,
        photo,
        undefined,
        outline?.bitmap,
        tiled(tile.bitmap),
      );
      const blended = blendOver(photo, old, 100, 'source-over', true);
      context.clearRect(0, 0, width, height);
      context.drawImage(blended, 0, 0);
      const bytes = context.getImageData(0, 0, width, height).data;
      blended.close();
      const result = await styledPicture(
        device,
        drawn.picture,
        style,
        photoPicture,
        outline?.picture,
        tiled(tile.picture),
      );
      const onPhoto = blendPictures(
        device,
        photoPicture,
        result,
        100,
        'source-over',
        true,
      );
      const floats = await floatsOf(device, onPhoto);
      if (result !== drawn.picture) closePicture(device, result);
      closePicture(device, onPhoto);
      const exact = over(
        photoSurface,
        exactStyled(
          drawn.surface,
          style,
          photoSurface,
          outline?.surface,
          tiled(tile.surface),
        ),
        100,
        'source-over',
      ).data;
      out[`gpu ${name}`] = farthest(floats, exact);
      out[`8-bit ${name}`] = apartFromExact(bytes, exact);
      if (STYLE_EXACT_IN_8_BITS.includes(name)) {
        out[`gpu to 8-bit ${name}`] = apart(bytes, floats);
      }
    }
  } finally {
    closePicture(device, photoPicture);
    for (const { bitmap, picture } of [whole, fading, tile]) {
      closePicture(device, picture);
      bitmap.close();
    }
  }
  return out;
}

/** The two test pictures on the GPU and as the GPU holds them, for `compare`. */
async function eachPicture(
  width: number,
  height: number,
  compare: (
    name: string,
    picture: Picture,
    source: Float32Array,
    bitmap: ImageBitmap,
  ) => Promise<void>,
) {
  const device = await gpuDevice();
  const pictures = {
    opaque: pictureOf(width, height),
    'see-through': layerOf(width, height),
  };
  for (const [name, bitmap] of Object.entries(pictures)) {
    const picture = pictureOfBitmap(device, bitmap);
    await compare(name, picture, await floatsOf(device, picture), bitmap);
    closePicture(device, picture);
  }
  pictures['see-through'].close();
}

/** A GPU result's floats, the picture let go unless it is `kept`. */
async function readOut(device: GPUDevice, result: Picture, kept: Picture) {
  const floats = await floatsOf(device, result);
  if (result !== kept) closePicture(device, result);
  return floats;
}

/**
 * The GPU smear (motion, spin, zoom) against `filters/blurs.ts`'s, which
 * the 8-bit engine runs in floats on the same premultiplied planes.
 */
async function paritySmear(width: number, height: number) {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const short = Math.min(width, height);
  const [cx, cy] = [width * 0.4, height * 0.6];
  const smears = {
    motion: {
      steps: motionSteps(30, short * 0.05),
      cpu: (p: Planes) => motionBlur(p, 30, short * 0.05),
    },
    spin: {
      steps: spinSteps(width, height, cx, cy, 12),
      cpu: (p: Planes) => spinBlur(p, cx, cy, 12),
    },
    zoom: {
      steps: zoomSteps(width, height, cx, cy, 1.25),
      cpu: (p: Planes) => zoomBlur(p, cx, cy, 1.25),
    },
  };
  await eachPicture(width, height, async (name, picture, source) => {
    for (const [kind, { steps, cpu }] of Object.entries(smears)) {
      const exact = floatsOfPlanes(cpu(planesOfFloats(source, width, height)));
      const result = premultiplied(device, picture, (colors) =>
        smearPicture(device, colors, steps),
      );
      out[`gpu ${name} ${kind}`] = farthest(
        await readOut(device, result, picture),
        exact,
      );
    }
  });
  return out;
}

/** The picture's color in red, green and blue, its brightness in alpha. */
const GUIDED_PLANES: PixelPass = {
  name: 'bench guided planes',
  values: [],
  code: 'fn pixel(c: vec4f) -> vec4f { return vec4f(c.rgb, luma_of(c.rgb)); }',
};

/**
 * The GPU guided filter against `retouch/guided-filter.ts`: the color
 * guided by its brightness, and each channel by itself, at a few sizes.
 */
async function parityGuided(width: number, height: number) {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  await eachPicture(width, height, async (name, picture, source) => {
    const count = width * height;
    const channels = [0, 1, 2].map((c) =>
      Float32Array.from({ length: count }, (_, p) => source[p * 4 + c]),
    );
    const guide = Float32Array.from(
      { length: count },
      (_, p) =>
        0.2126 * channels[0][p] +
        0.7152 * channels[1][p] +
        0.0722 * channels[2][p],
    );
    const planes = runPixelPass(device, GUIDED_PLANES, picture, {});
    for (const [radius, eps] of [
      [2, 0.001],
      [12, 0.01],
    ]) {
      const gray = guidedFilter(guide, channels, width, height, radius, eps);
      const floats = await readOut(
        device,
        guidedPicture(device, planes, radius, [eps, eps, eps]),
        planes,
      );
      const self = channels.map(
        (plane) => guidedFilter(plane, [plane], width, height, radius, eps)[0],
      );
      const selfFloats = await readOut(
        device,
        selfGuidedPicture(device, picture, radius, eps),
        picture,
      );
      let apartGray = 0;
      let apartSelf = 0;
      for (let p = 0; p < count; p++) {
        for (let c = 0; c < 3; c++) {
          apartGray = Math.max(
            apartGray,
            Math.abs(floats[p * 4 + c] - gray[c][p]) * 255,
          );
          apartSelf = Math.max(
            apartSelf,
            Math.abs(selfFloats[p * 4 + c] - self[c][p]) * 255,
          );
        }
      }
      out[`gpu ${name} gray ${radius}`] = Math.round(apartGray * 100) / 100;
      out[`gpu ${name} self ${radius}`] = Math.round(apartSelf * 100) / 100;
    }
    closePicture(device, planes);
  });
  return out;
}

/**
 * The GPU's area shrink against the exact mean of what each pixel covers
 * (premultiplied), and the 8-bit engine's scaled canvas against it too.
 */
async function parityShrink(width: number, height: number) {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  await eachPicture(width, height, async (name, picture, source, bitmap) => {
    for (const factor of [2, 7.3]) {
      const w = Math.max(1, Math.round(width / factor));
      const h = Math.max(1, Math.round(height / factor));
      const exact = exactShrunk(source, width, height, w, h);
      const [canvas, context] = createCanvas(w, h);
      context.drawImage(bitmap, 0, 0, w, h);
      out[`8-bit ${name} ${factor}`] = apartFromExact(
        context.getImageData(0, 0, w, h).data,
        exact,
      );
      canvas.width = 0;
      const floats = await readOut(
        device,
        shrinkPicture(device, picture, w, h),
        picture,
      );
      out[`gpu ${name} ${factor}`] = farthest(floats, exact);
    }
  });
  return out;
}

/** The GPU Kuwahara against the 8-bit engine's (`oilPaint`), largest and mean. */
async function parityKuwahara(width: number, height: number) {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  await eachPicture(width, height, async (name, picture, _source, bitmap) => {
    const [, context] = createCanvas(width, height);
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, width, height).data;
    for (const radius of [2, 6]) {
      const bytes = oilPaint({ data, width, height }, radius);
      const floats = await readOut(
        device,
        kuwaharaPicture(device, picture, radius),
        picture,
      );
      out[`8-bit ${name} ${radius}`] = apart(bytes, floats);
      let sum = 0;
      for (let i = 0; i < bytes.length; i++) {
        sum += Math.abs(Math.min(255, Math.max(0, floats[i] * 255)) - bytes[i]);
      }
      out[`8-bit mean ${name} ${radius}`] =
        Math.round((sum / bytes.length) * 1000) / 1000;
    }
  });
  return out;
}

/**
 * A layer kept to a frame on the GPU against the 8-bit engine's
 * (`withinRegion`): inside and outside a rectangle and an ellipse, with and
 * without a soft edge. They differ at the frame's edge, where each draws
 * its own anti-aliasing and the canvas its shadow.
 */
async function parityRegion(width: number, height: number) {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  const below = pictureOf(width, height);
  const layer = layerOf(width, height);
  const belowPicture = pictureOfBitmap(device, below);
  const layerPicture = pictureOfBitmap(device, layer);
  const [, context] = createCanvas(width, height);
  for (const scope of ['inside', 'outside']) {
    for (const shape of ['rect', 'ellipse']) {
      for (const feather of [0, 4]) {
        const region = {
          scope,
          shape,
          feather,
          area: { x: 0.21, y: 0.33, width: 0.43, height: 0.38 },
        };
        const kept = withinRegion(below, layer, region);
        context.clearRect(0, 0, width, height);
        context.drawImage(kept, 0, 0);
        const floats = await readOut(
          device,
          regionPicture(device, belowPicture, layerPicture, region),
          layerPicture,
        );
        out[`8-bit ${scope} ${shape} ${feather}`] = apart(
          context.getImageData(0, 0, width, height).data,
          floats,
        );
      }
    }
  }
  closePicture(device, belowPicture);
  closePicture(device, layerPicture);
  layer.close();
  return out;
}

/**
 * Distort round centers off the middle, a wide and a tall picture: the GPU
 * against the filter's own floats (`filters/distort.ts`).
 */
async function parityDistortCenters(width: number, height: number) {
  const out: Record<string, number> = {};
  const exact = GEOMETRY_PICTURES.distort.picture;
  for (const [w, h] of [
    [width, height],
    [height, width],
  ]) {
    await eachPicture(w, h, async (name, _picture, source, bitmap) => {
      const other = { data: source, width: w, height: h };
      for (const method of [
        'spherize',
        'pinch',
        'twirl',
        'zigzag',
        'polar',
        'rectangular',
      ]) {
        for (const [centerX, centerY] of [
          [0, 25],
          [25, 100],
          [100, 0],
          [33.3, 66.6],
        ]) {
          const props = propsWith('distort', { method, centerX, centerY });
          out[`${name} ${w}×${h} ${method} ${centerX} ${centerY}`] = farthest(
            await DRAWING_BENCH.gpu('distort', bitmap, props),
            exact(props, source, w, h, other, 1),
          );
        }
      }
    });
  }
  return out;
}

/** The bench's steps for the drawing layers' cases (`bench-drawing.ts`). */
const DRAWING_BENCH: DrawingBench = {
  async eightBit(kind, bitmap, props) {
    const done = await canvasStep(kind, bitmap, props);
    if (done.error) throw new Error(`8-bit: ${done.error}`);
    const bytes = bytesOf(done.bitmap);
    if (done.bitmap !== bitmap) done.bitmap.close();
    return bytes;
  },
  async gpu(kind, bitmap, props) {
    const layer = gpuLayer(kind, props);
    if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
    const device = await gpuDevice();
    const input = pictureOfBitmap(device, bitmap);
    try {
      const output = await layer(input, gpuContext(device));
      const floats = await floatsOf(device, output);
      if (output !== input) closePicture(device, output);
      return floats;
    } finally {
      closePicture(device, input);
    }
  },
};

/** The GPU parts compared with their 8-bit counterparts, by name. */
const PARTS: Record<
  string,
  (
    width: number,
    height: number,
    only?: ReadonlySet<string>,
  ) => Promise<Record<string, number>>
> = {
  blend: parityBlend,
  blur: parityBlur,
  'exact-layers': exactLayers,
  'bright-tones': parityBrightTones,
  style: parityStyle,
  guided: parityGuided,
  kuwahara: parityKuwahara,
  region: parityRegion,
  shrink: parityShrink,
  smear: paritySmear,
  placement: parityPlacement,
  mix: parityMix,
  mask: parityMask,
  'blend-if': parityBlendIf,
  decontaminate: parityDecontaminate,
  'color-view': parityColorView,
  ink: parityInk,
  composite: parityComposites,
  retouch: parityRetouches,
  merge: parityMerges,
  models: parityModelLayers,
  drawing: (width, height) => parityDrawing(DRAWING_BENCH, width, height),
  copies: parityCopies,
  empty: parityEmpty,
  'distort-centers': parityDistortCenters,
  frame: parityFrame,
  readout: parityReadout,
  encode: parityEncode,
  bake: parityBake,
};

/** How far a GPU part is from its 8-bit counterpart, case by case (G3); `exact-layers` of some kinds alone: `exact-layers:curve,lens-correction`. */
export function parityPart(
  part: string,
  width: number,
  height: number,
): Promise<Record<string, number>> {
  const [name, kinds] = part.split(':');
  const compare = PARTS[name];
  if (!compare) throw new Error(`No GPU part "${part}".`);
  return compare(width, height, kinds ? new Set(kinds.split(',')) : undefined);
}
