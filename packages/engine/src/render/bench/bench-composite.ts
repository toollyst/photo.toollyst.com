import { colorStats, matchColors } from '../../core/color/color-match';
import { boxBlur, boxSizesFor } from '../../core/pixels/box-blur';
import { resamplePixels } from '../../core/pixels/resample-filter';
import type { Rect } from '../../core/types';
import {
  focusBlur,
  harmonize,
  harmonyStats,
  matchFocus,
  matchGrain,
} from '../../filters/composite';
import type { LayerKind } from '../../layers';
import { gpuRenderers } from '../../layers/gpu-renderers';
import { focusSigmaOf } from '../../layers/match-focus/gpu';
import { assetPixels } from '../assets';
import { createCanvas } from '../canvas';
import { gpuDevice } from '../gpu/device';
import { otherOfPicture } from '../gpu/other-photo';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../gpu/picture';
import type { GpuContext } from '../gpu/renderer';
import { NO_SETTINGS, SILENT } from '../state';
import { brightPicture } from './bench-bright';
import { canvasComputeStep } from './bench-canvas-step';
import {
  bytesOf,
  cutOutOf,
  farthest,
  layerApart,
  OTHER_PHOTO,
  otherPhotoOf,
  pictureOf,
  samePhotoOf,
  shownApart,
  softOf,
} from './bench-pictures';

/*
 * Worker only. The layers that put one picture with another (Apply Image,
 * Match Color, Harmonize, Match Grain, Match Focus; docs/high-bit-pipeline.md
 * §5 P4): each in a few settings, on the bench's photo or on a cut-out of
 * it over a background (what a layer holds over what is under it), with
 * another open photo. `exactComposites`: the GPU result against the same
 * pure functions worked out on the CPU in unrounded levels (`kind n`, and
 * as a preview `kind n at half`), for `bench.ts`'s `exactLayers`.
 * `parityComposite`: the step against the 8-bit step as they show
 * (`8-bit …`, G3); for the color layers, on a picture past 0–1 too: none
 * NaN (`bright … nonfinite`) and the GPU against the CPU there (`exact
 * bright …`).
 */

/** A layer's GPU step (laid over its input as a step lays it) and its settings, from `bench.ts`. */
export type CompositeLayers = {
  layer(
    kind: string,
    given: Record<string, unknown>,
  ): ((input: Picture, context: GpuContext) => Promise<Picture>) | null;
  props(kind: string, given: Record<string, unknown>): Record<string, unknown>;
};

/** A picture as levels (0–255, unrounded), RGBA row by row. */
type Levels = { data: Float32Array; width: number; height: number };

/** What a case's exact result is worked out from, all as levels. */
type Sources = {
  input: Levels;
  /** The picture under the layer, at the input's size. */
  under: Levels;
  /** The other photo, at its own size. */
  other: Levels;
};

type Props = Record<string, unknown>;
type Exact = (props: Props, from: Sources) => Float32Array;
export type Under = 'clean' | 'soft' | 'noisy';

type Case = {
  /** The photo, or a cut-out of it (a layer's own pixels). */
  input: 'photo' | 'subject';
  /** What is under the layer: the other photo clean, blurred or noisy. */
  under?: Under;
  given: Props;
};

const n = (props: Props, name: string) => Number(props[name]);

/**
 * `area` (pixels, between them too) of a picture made `w` × `h`, each
 * pixel the mean of what it covers, premultiplied: `shrinkPicture`, across
 * then down, edges held.
 */
function exactShrink(
  from: Levels,
  w: number,
  h: number,
  area: { x: number; y: number; width: number; height: number },
): Levels {
  const { width, height, data } = from;
  const across = new Float64Array(w * height * 4);
  const span = area.width / w;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < w; x++) {
      const start = area.x + x * span;
      const end = start + span;
      for (let i = Math.floor(start); i < end; i++) {
        const cover = Math.min(end, i + 1) - Math.max(start, i);
        const p = (y * width + Math.min(width - 1, Math.max(0, i))) * 4;
        const a = data[p + 3] / 255;
        for (let c = 0; c < 3; c++) {
          across[(y * w + x) * 4 + c] += data[p + c] * a * cover;
        }
        across[(y * w + x) * 4 + 3] += a * cover;
      }
    }
  }
  const out = new Float32Array(w * h * 4);
  const down = area.height / h;
  for (let y = 0; y < h; y++) {
    const start = area.y + y * down;
    const end = start + down;
    for (let x = 0; x < w; x++) {
      const sum = [0, 0, 0, 0];
      for (let i = Math.floor(start); i < end; i++) {
        const cover = Math.min(end, i + 1) - Math.max(start, i);
        const p = (Math.min(height - 1, Math.max(0, i)) * w + x) * 4;
        for (let c = 0; c < 4; c++) sum[c] += across[p + c] * cover;
      }
      const o = (y * w + x) * 4;
      const a = sum[3] / span / down;
      out[o + 3] = a * 255;
      if (a > 0) {
        for (let c = 0; c < 3; c++) out[o + c] = sum[c] / span / down / a;
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** `countedLevels` on the CPU: the `area` (0–1) made at most 256 px long, or `size`. */
function exactCounted(
  from: Levels,
  area: Rect = { x: 0, y: 0, width: 1, height: 1 },
  size?: { width: number; height: number },
): Levels {
  const x = Math.max(0, area.x) * from.width;
  const y = Math.max(0, area.y) * from.height;
  const across = Math.max(1, Math.min(1, area.x + area.width) * from.width - x);
  const down = Math.max(1, Math.min(1, area.y + area.height) * from.height - y);
  const scale = Math.min(1, 256 / Math.max(across, down));
  const w = size?.width ?? Math.max(1, Math.round(across * scale));
  const h = size?.height ?? Math.max(1, Math.round(down * scale));
  return exactShrink(from, w, h, { x, y, width: across, height: down });
}

/** Levels as straight RGBA floats, 0–1. */
const unit = (levels: Float32Array) => levels.map((v) => v / 255);

const CHANNELS: Record<string, number> = { red: 0, green: 1, blue: 2 };

/**
 * Apply Image: the channel of this picture, or of the other photo
 * stretched to it by Photoshop's bicubic (`resamplePixels`), in floats.
 */
const applyImage: Exact = (props, from) => {
  const { width, height } = from.input;
  const data = unit(
    props.source === 'photo'
      ? resamplePixels(from.other, width, height, 'bicubic').data
      : from.input.data,
  );
  const one = CHANNELS[String(props.channel)];
  for (let i = 0; i < data.length; i += 4) {
    let rgb = [data[i], data[i + 1], data[i + 2]];
    if (one !== undefined) rgb = [rgb[one], rgb[one], rgb[one]];
    else if (props.channel === 'gray') {
      const gray = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2];
      rgb = [gray, gray, gray];
    } else if (props.channel === 'alpha') {
      rgb = [data[i + 3], data[i + 3], data[i + 3]];
      data[i + 3] = 1;
    }
    if (props.invert) rgb = rgb.map((v) => 1 - v);
    data.set(rgb, i);
  }
  return data;
};

/** Match Color: the numbers of the areas' mean copies, the transfer in levels. */
const match: Exact = (props, from) => {
  const keep = Boolean(props.keepWhites);
  const out = from.input.data.slice();
  const reference = Boolean((props.photos as string[])[0]);
  const own = colorStats(exactCounted(from.input, props.area as Rect), keep);
  const taken = reference
    ? colorStats(exactCounted(from.other, props.referenceArea as Rect), keep)
    : own;
  if (!own || !taken || (!reference && !props.neutralize)) return unit(out);
  const target = props.neutralize
    ? { ...taken, mean: [taken.mean[0], 0, 0] as typeof taken.mean }
    : taken;
  matchColors(out, own, target, {
    light: n(props, 'light') / 100,
    color: n(props, 'color') / 100,
    ignoreExtremes: keep,
  });
  return unit(out);
};

const harmonized: Exact = (props, from) => {
  const out = from.input.data.slice();
  const subject = exactCounted(from.input);
  const background = exactCounted(from.under, undefined, subject);
  const strength = n(props, 'strength') / 100;
  const stats =
    strength > 0
      ? harmonyStats(
          subject.data,
          background.data,
          subject.width,
          subject.height,
        )
      : null;
  harmonize(out, stats, {
    strength,
    brightness: n(props, 'brightness'),
    saturation: n(props, 'saturation'),
    cyanRed: n(props, 'cyanRed'),
    magentaGreen: n(props, 'magentaGreen'),
    yellowBlue: n(props, 'yellowBlue'),
  });
  return unit(out);
};

const grain: Exact = (props, from) => {
  const out = from.input.data.slice();
  matchGrain(out, from.under.data, from.input.width, from.input.height, {
    amount: n(props, 'amount') / 100,
    seed: n(props, 'seed'),
  });
  return unit(out);
};

const focus: Exact = (props, from) => {
  const out = from.input.data.slice();
  matchFocus(
    out,
    from.under.data,
    from.input.width,
    from.input.height,
    n(props, 'amount') / 100,
  );
  return unit(out);
};

/** Each layer's exact result and its cases. */
const COMPOSITES: Record<string, { exact: Exact; cases: Case[] }> = {
  'apply-image': {
    exact: applyImage,
    cases: [
      { input: 'photo', given: {} },
      {
        input: 'photo',
        given: { channel: 'gray', invert: true, blend: 'screen' },
      },
      {
        input: 'photo',
        given: { source: 'photo', photos: [OTHER_PHOTO], channel: 'blue' },
      },
      { input: 'subject', given: { channel: 'alpha', blend: 'source-over' } },
    ],
  },
  match: {
    exact: match,
    cases: [
      { input: 'photo', given: { photos: [OTHER_PHOTO] } },
      {
        input: 'photo',
        given: {
          photos: [OTHER_PHOTO],
          keepWhites: false,
          light: 100,
          color: 60,
          referenceArea: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
          area: { x: 0.3, y: 0, width: 0.6, height: 0.7 },
        },
      },
      { input: 'photo', given: { neutralize: true } },
    ],
  },
  harmonize: {
    exact: harmonized,
    cases: [
      { input: 'subject', under: 'clean', given: {} },
      {
        input: 'subject',
        under: 'clean',
        given: {
          strength: 100,
          brightness: 20,
          saturation: -30,
          cyanRed: 15,
          magentaGreen: -10,
          yellowBlue: 25,
        },
      },
      {
        input: 'subject',
        under: 'noisy',
        given: { strength: 0, brightness: -25, saturation: 40 },
      },
    ],
  },
  'match-grain': {
    exact: grain,
    cases: [
      // Grain added to a cleaner subject, and a noisier one softened.
      { input: 'subject', under: 'noisy', given: { amount: 100, seed: 7 } },
      { input: 'subject', under: 'clean', given: { amount: 70, seed: 7 } },
      { input: 'subject', under: 'noisy', given: { amount: 40, seed: 99 } },
    ],
  },
  'match-focus': {
    exact: focus,
    cases: [
      { input: 'subject', under: 'soft', given: { amount: 100 } },
      { input: 'subject', under: 'soft', given: { amount: 50 } },
    ],
  },
};

/** The color layers checked past 0–1 too (G2). */
const BRIGHT = ['apply-image', 'match', 'harmonize'];

/** The bench's photo cut to a soft ellipse: what a layer holds. */
export function subjectOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  context.globalCompositeOperation = 'destination-in';
  context.beginPath();
  context.ellipse(
    width * 0.45,
    height * 0.5,
    width * 0.28,
    height * 0.32,
    0.3,
    0,
    Math.PI * 2,
  );
  context.fill();
  return canvas.transferToImageBitmap();
}

/**
 * The other photo at `width` × `height`, as a layer's background: as it
 * is, blurred (σ 3 px) or with white noise (σ 8 levels).
 */
export function backgroundOf(
  width: number,
  height: number,
  kind: Under,
): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(otherPhotoOf(width, height), 0, 0, width, height);
  if (kind === 'clean') return canvas.transferToImageBitmap();
  const image = context.getImageData(0, 0, width, height);
  if (kind === 'soft') boxBlur(image.data, width, height, 3);
  else {
    let seed = 11;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < image.data.length; i += 4) {
      const g = Math.sqrt(-2 * Math.log(Math.max(1e-9, next())));
      const t = 2 * Math.PI * next();
      for (let c = 0; c < 3; c++) {
        image.data[i + c] += 8 * g * Math.cos(t + c * 2.1);
      }
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.transferToImageBitmap();
}

/** The step of just this layer on `input` as the 8-bit engine computes it, as bytes. */
export async function eightBit(
  kind: string,
  props: Props,
  input: ImageBitmap,
  other: ImageBitmap,
  under: ImageBitmap | null,
) {
  const step = {
    id: 'bench',
    enabled: true,
    layers: [{ id: 'layer', kind, props }],
  };
  const done = await canvasComputeStep(
    input,
    step,
    NO_SETTINGS,
    SILENT,
    new Map([[OTHER_PHOTO, other]]),
    1,
    { clip: async () => null, asset: assetPixels },
    under,
  );
  if (done.error) throw new Error(`8-bit ${kind}: ${done.error}`);
  const { width, height } = done.bitmap;
  const [, context] = createCanvas(width, height);
  context.drawImage(done.bitmap, 0, 0);
  if (done.bitmap !== input) done.bitmap.close();
  return context.getImageData(0, 0, width, height).data;
}

/** A picture's floats as levels. */
async function levelsOf(device: GPUDevice, picture: Picture): Promise<Levels> {
  const data = await floatsOf(device, picture);
  for (let i = 0; i < data.length; i++) data[i] *= 255;
  return { data, width: picture.width, height: picture.height };
}

/**
 * A bitmap on the GPU as the 8-bit engine reads it: its straight bytes
 * (`getImageData`), so both engines start from the same colors where it
 * is see-through (a premultiplied bitmap holds a straight color there
 * only to the byte the canvas gives back).
 */
export function pictureOfBytes(
  device: GPUDevice,
  bitmap: ImageBitmap,
): Picture {
  const bytes = bytesOf(bitmap);
  const floats = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) floats[i] = bytes[i] / 255;
  return pictureOfFloats(device, bitmap.width, bitmap.height, floats);
}

/** The bench's pictures at `width` × `height`, as bitmaps and on the GPU. */
function picturesOf(device: GPUDevice, width: number, height: number) {
  const bitmaps = {
    photo: pictureOf(width, height),
    subject: subjectOf(width, height),
    other: otherPhotoOf(width, height),
    clean: backgroundOf(width, height, 'clean'),
    soft: backgroundOf(width, height, 'soft'),
    noisy: backgroundOf(width, height, 'noisy'),
  };
  const pictures = Object.fromEntries(
    Object.entries(bitmaps).map(([name, bitmap]) => [
      name,
      pictureOfBytes(device, bitmap),
    ]),
  ) as Record<keyof typeof bitmaps, Picture>;
  const close = () => {
    for (const picture of Object.values(pictures))
      closePicture(device, picture);
    // The photo and the other are the bench's kept ones.
    for (const name of ['subject', 'clean', 'soft', 'noisy'] as const) {
      bitmaps[name].close();
    }
  };
  const contextOf = (under: Picture | null, scale: number): GpuContext => ({
    ...NO_SETTINGS,
    device,
    scale,
    status: () => {},
    photo: (id) =>
      id === OTHER_PHOTO ? otherOfPicture(device, pictures.other) : null,
    under,
  });
  const sourcesOf = async (input: Picture, under = 'clean' as Under) => ({
    input: await levelsOf(device, input),
    under: await levelsOf(device, pictures[under]),
    other: await levelsOf(device, pictures.other),
  });
  return { bitmaps, pictures, close, contextOf, sourcesOf };
}

/**
 * Each case's GPU picture (the layer's own, before it is laid over its
 * input) against its formula in floats, as they show, at full size
 * (`kind n`) and as a preview (`kind n at half`: half the size at scale
 * 0.5), in levels of 255.
 */
export async function exactComposites(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  for (const scale of [1, 0.5]) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const at = scale === 1 ? '' : ' at half';
    const { pictures, close, contextOf, sourcesOf } = picturesOf(device, w, h);
    try {
      for (const [kind, { exact, cases }] of Object.entries(COMPOSITES)) {
        const render = gpuRenderers[kind as LayerKind];
        if (!render) throw new Error(`"${kind}" has no GPU renderer yet.`);
        for (const [n, entry] of cases.entries()) {
          const props = layers.props(kind, entry.given);
          const under = entry.under ? pictures[entry.under] : null;
          const input = pictures[entry.input];
          const made = await render(
            input,
            props as never,
            contextOf(under, scale),
          );
          const floats = await floatsOf(device, made);
          if (made !== input) closePicture(device, made);
          out[`${kind} ${n}${at}`] = shownApart(
            floats,
            exact(props, await sourcesOf(input, entry.under)),
          );
        }
      }
    } finally {
      close();
    }
  }
  return out;
}

/**
 * How far a float engine's own rounding may move a value, as a share of
 * it: 16 floats' roundings (2⁻²³ each), what WGSL lets `pow` be off by
 * for the exponents of sRGB's curve on light past white (3 + 2 × |y ×
 * log2 x| ULP).
 */
const ROUNDING = 16 * 2 ** -23;

/**
 * `exact` where the formula holds its value: with each channel of the
 * input moved by a float engine's rounding (`ROUNDING`) either way, each
 * result that moves by more than half the gate (1/8192) is one no float
 * engine can hold (Oklab's cube root is steep where a color far past
 * sRGB leaves one of its cones near 0), so it is not compared (NaN, as
 * `farthest` reads it); `unsteady`, the share of colors left out.
 */
function steadyExact(exact: Exact, props: Props, from: Sources) {
  const values = exact(props, from);
  // Each channel up and down on its own.
  const nudged = [0, 1, 2].flatMap((channel) =>
    [1, -1].map((sign) =>
      exact(props, {
        ...from,
        input: {
          ...from.input,
          data: from.input.data.map((v, i) =>
            i % 4 === channel ? v * (1 + sign * ROUNDING) : v,
          ),
        },
      }),
    ),
  );
  let left = 0;
  for (let i = 0; i < values.length; i++) {
    if (i % 4 === 3) continue;
    if (nudged.some((other) => Math.abs(other[i] - values[i]) > 1 / 8192)) {
      values[i] = Number.NaN;
      left++;
    }
  }
  return { exact: values, unsteady: left / ((values.length / 4) * 3) };
}

/**
 * Each case's step against the 8-bit step as they show (`8-bit kind n`,
 * G3); for the color layers, the same settings on the photo past 0–1:
 * no NaN or infinity (`bright kind n nonfinite`) and the GPU against its
 * formula in floats (`exact bright kind n`).
 */
export async function parityComposite(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const { bitmaps, pictures, close, contextOf, sourcesOf } = picturesOf(
    device,
    width,
    height,
  );
  const bright = pictureOfFloats(
    device,
    width,
    height,
    brightPicture(await floatsOf(device, pictures.photo), width, height),
  );
  const out: Record<string, number> = {};
  try {
    for (const [kind, { exact, cases }] of Object.entries(COMPOSITES)) {
      const render = gpuRenderers[kind as LayerKind];
      if (!render) throw new Error(`"${kind}" has no GPU renderer yet.`);
      for (const [n, entry] of cases.entries()) {
        const props = layers.props(kind, entry.given);
        const under = entry.under ? pictures[entry.under] : null;
        const context = contextOf(under, 1);
        const input = pictures[entry.input];
        const layer = layers.layer(kind, entry.given);
        if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
        const shown = await layer(input, context);
        const gpu = await floatsOf(device, shown);
        if (shown !== input) closePicture(device, shown);
        const bytes = await eightBit(
          kind,
          props,
          bitmaps[entry.input],
          bitmaps.other,
          entry.under ? bitmaps[entry.under] : null,
        );
        out[`8-bit ${kind} ${n}`] = layerApart(bytes, gpu).max;
        if (!BRIGHT.includes(kind)) continue;
        const lit = await render(bright, props as never, context);
        const floats = await floatsOf(device, lit);
        if (lit !== bright) closePicture(device, lit);
        out[`bright ${kind} ${n} nonfinite`] = floats.filter(
          (v) => !Number.isFinite(v),
        ).length;
        const held = steadyExact(
          exact,
          props,
          await sourcesOf(bright, entry.under),
        );
        out[`exact bright ${kind} ${n}`] = farthest(floats, held.exact);
        out[`exact bright ${kind} ${n} unsteady`] = held.unsteady;
      }
    }
    await focusApart(device, width, height, out);
  } finally {
    closePicture(device, bright);
    close();
  }
  return out;
}

/** Cut-outs and what is under them, for how much Match Focus blurs by: a soft background, a softer one, a sharp and a noisy one. */
const FOCUSED: Record<string, (w: number, h: number) => ImageBitmap[]> = {
  soft: (w, h) => [cutOutOf(w, h), softOf(w, h)],
  softer: (w, h) => [cutOutOf(w, h), softOf(w, h, 100)],
  'part way': (w, h) => [subjectOf(w, h), softOf(w, h, 250)],
  sharp: (w, h) => [cutOutOf(w, h), samePhotoOf(w, h, 1)],
};

/**
 * What Match Focus blurs by on the GPU (`focusSigmaOf`) against the walk
 * on the CPU over the same floats (`focusBlur`), in pixels (`focus blur
 * …`), how many of the three boxes that sets are of another size (`focus
 * boxes …`), and the blur itself (`focus σ …`).
 */
async function focusApart(
  device: GPUDevice,
  width: number,
  height: number,
  out: Record<string, number>,
) {
  for (const [name, draw] of Object.entries(FOCUSED)) {
    const pictures = draw(width * 2, height * 2).map((bitmap) => {
      const picture = pictureOfBitmap(device, bitmap);
      bitmap.close();
      return picture;
    });
    const [own, under] = pictures;
    const area = { x: 7, y: 5, width: width * 2 - 20, height: height * 2 - 9 };
    const [mine, theirs] = [
      await floatsOf(device, own, area),
      await floatsOf(device, under, area),
    ].map((floats) => floats.map((v) => v * 255));
    const exact = focusBlur(mine, theirs, area.width, area.height, 0.9);
    const gpu = await focusSigmaOf(device, own, under, area, 0.9);
    out[`focus blur ${name}`] = Math.abs(gpu - exact);
    const boxes = boxSizesFor(exact);
    out[`focus boxes ${name}`] = boxSizesFor(gpu).filter(
      (size, i) => size !== boxes[i],
    ).length;
    out[`focus σ ${name}`] = exact;
    for (const picture of pictures) closePicture(device, picture);
  }
}
