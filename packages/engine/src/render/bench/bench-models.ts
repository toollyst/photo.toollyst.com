import {
  contactShadow,
  frameAround,
  type SubjectGrid,
  subjectAlphas,
  subjectBox,
} from '../../core/area/subject';
import { boxBlur } from '../../core/pixels/box-blur';
import { resamplePixels } from '../../core/pixels/resample-filter';
import { levelSink, withAlpha } from '../../core/pixels/tiles';
import { FULL_RECT, parseAspect } from '../../core/place/geometry';
import type { LayerKind } from '../../layers';
import { bodyField } from '../../layers/body/field';
import { BODY_POINT_COUNT, JOINTS } from '../../layers/body/points';
import {
  backgroundBlur,
  edgeCurve,
  REFINE_EPS,
  refineRadius,
  shadowCoverage,
} from '../../layers/cutout/edge';
import { DEBLURRER, passesFor } from '../../layers/deblur/model';
import type { Shake } from '../../layers/deblur/spec';
import { DENOISER } from '../../layers/denoise/model';
import { faceField } from '../../layers/face/field';
import { FACE_POINT_COUNT, faceParts } from '../../layers/face/points';
import { skinArea } from '../../layers/face/skin-mask';
import { gpuRenderers } from '../../layers/gpu-renderers';
import { REMOVE_SIZE, removeModel } from '../../layers/inpaint/model-fill';
import {
  type FillPart,
  fillParts,
  holeOfAlpha,
  holeOnSquare,
} from '../../layers/inpaint/parts';
import { photoFill, type ReadPicture } from '../../layers/inpaint/photo-fill';
import { upscaler } from '../../layers/upscale/model';
import { guidedFilter } from '../../retouch/guided-filter';
import { inpaintParallel } from '../../retouch/patch-match-parallel';
import type { LevelPixels } from '../../retouch/pixels';
import { withoutReflection } from '../../retouch/reflection';
import { smoothSkin } from '../../retouch/skin';
import { smoothFill } from '../../retouch/smooth-fill';
import { dilate } from '../../retouch/spot';
import { createCanvas } from '../canvas';
import { exactBlur, exactDecontaminated } from '../exact';
import { assetPictures } from '../gpu/asset-pictures';
import { rgbaOf } from '../gpu/color';
import { gpuDevice } from '../gpu/device';
import { layerMaskOf, maskAlphaOf } from '../gpu/mask';
import { subjectMaskOf } from '../gpu/model-input';
import {
  closePicture,
  floatsOf,
  levelsOf,
  type Picture,
  pictureOfFloats,
} from '../gpu/picture';
import type { GpuContext } from '../gpu/renderer';
import type { MaskValues } from '../mask/mask';
import { drawInto } from '../models/redraw/pixel-model';
import { addSmoothly, smallerBy } from '../models/redraw/redrawn';
import { NO_SETTINGS } from '../state';
import { displacePixels } from '../strokes/liquify';
import { brightPicture } from './bench-bright';
import {
  type CompositeLayers,
  eightBit,
  pictureOfBytes,
  subjectOf,
} from './bench-composite';
import {
  bytesOf,
  layerApart,
  OTHER_PHOTO,
  pictureOf,
  shownApart,
} from './bench-pictures';
import { LevelCanvas } from './bench-retouch';

/*
 * Worker only. The layers that use the device's models (cutout, center
 * subject, upscale, reduce noise, Content-Aware Fill and Remove,
 * Decontaminate Colors, Matting, face and body; docs/high-bit-pipeline.md
 * §5 P4), over the stand-in models the tests give (no CDN): what the model
 * draws is the same for both sides, everything round it is checked.
 * `exactModels`: what the GPU draws against the same steps worked out on
 * the CPU in floats from what the model gave, for `bench.ts`'s
 * `exactLayers` (`kind n`, `kind n at half`); `parityModels`: each step
 * against the 8-bit step as they show (`8-bit kind n`, G3), how much of
 * the picture it changes (`changed kind n`), and on a picture past 0–1, no
 * NaN (`bright kind n nonfinite`) and its light past white kept
 * (`bright kind n most`, in levels).
 */

type Props = Record<string, unknown>;
type Input = 'photo' | 'subject' | 'bright';
type Case = { input: Input; given: Props };

/** A face drawn as rings (as the face model's stand-in finds one): centre and size as 0–1 of the picture. */
function benchFace(x: number, y: number, size: number): number[] {
  const a = size / 2;
  const ring = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    count: number,
    start: number,
  ) =>
    Array.from({ length: count }, (_, i) => {
      const t = start + (i / count) * Math.PI * 2;
      return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
    });
  const points = [
    ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
    ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, 0),
    ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI),
    [x, y + a * 0.15],
    ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, 0),
    ...ring(x, y + a * 0.25, a * 0.12, a * 0.05, 8, Math.PI),
  ].flat();
  if (points.length !== FACE_POINT_COUNT * 2) {
    throw new Error('The bench face has the wrong number of points.');
  }
  return points;
}

/** A body standing (as the pose model's stand-in finds one): shoulders' middle at `x`, head at `top`, `height` tall, 0–1. */
function benchBody(x: number, top: number, height: number): number[] {
  const at = (dx: number, dy: number) => [x + dx * height, top + dy * height];
  const joints: Record<keyof typeof JOINTS, number[]> = {
    nose: at(0, 0.05),
    leftShoulder: at(0.12, 0.18),
    rightShoulder: at(-0.12, 0.18),
    leftElbow: at(0.15, 0.36),
    rightElbow: at(-0.15, 0.36),
    leftWrist: at(0.16, 0.52),
    rightWrist: at(-0.16, 0.52),
    leftHip: at(0.06, 0.5),
    rightHip: at(-0.06, 0.5),
    leftKnee: at(0.06, 0.72),
    rightKnee: at(-0.06, 0.72),
    leftAnkle: at(0.06, 0.95),
    rightAnkle: at(-0.06, 0.95),
  };
  const points: number[] = [];
  for (let i = 0; i < BODY_POINT_COUNT; i++) points.push(...at(0, 0.3));
  for (const [name, [px, py]] of Object.entries(joints)) {
    const i = JOINTS[name as keyof typeof JOINTS];
    points[i * 2] = px;
    points[i * 2 + 1] = py;
  }
  return points;
}

/** An ellipse the bench fills: on the sun's rim, where there is texture round it. */
const HOLE = {
  mask: 'ellipse',
  maskArea: { x: 0.42, y: 0.3, width: 0.1, height: 0.14 },
  maskFeather: 0,
};

/** Another shot of the bench's photo: in less light, a blue thing where `HOLE` is. */
function otherShotOf(width: number, height: number): ImageBitmap {
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  context.fillStyle = 'rgb(0 0 0 / 0.2)';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#2040c0';
  context.fillRect(width * 0.44, height * 0.34, width * 0.06, height * 0.06);
  return canvas.transferToImageBitmap();
}

/** A soft edge to clean along (`bench-parts.ts`'s Decontaminate). */
const SOFT_EDGE = {
  mask: 'ellipse',
  maskArea: { x: 0.15, y: 0.1, width: 0.6, height: 0.75 },
  maskFeather: 8,
};

/**
 * What the main parity (`bench.ts`'s `BENCH_GIVEN`) gives the layers that
 * do nothing without it: a face and a body's points, an area to fill, a
 * soft edge to clean along.
 */
export const MODEL_GIVEN: Record<string, Props> = {
  face: { points: benchFace(0.45, 0.5, 0.3) },
  body: { points: benchBody(0.5, 0.08, 0.84) },
  inpaint: HOLE,
  decontaminate: SOFT_EDGE,
};

/** Each layer's cases. */
export const MODEL_CASES: Record<string, Case[]> = {
  cutout: [
    { input: 'photo', given: { edge: 50 } },
    {
      input: 'photo',
      given: {
        edge: 80,
        refine: 4,
        defringe: 3,
        background: 'color',
        color: '#3366cc',
        shadow: 60,
        shadowSoftness: 70,
      },
    },
    { input: 'photo', given: { background: 'blur', blur: 3, edge: 20 } },
    {
      input: 'bright',
      given: { refine: 2, background: 'color', color: '#202020', shadow: 40 },
    },
  ],
  framing: [
    { input: 'photo', given: {} },
    {
      input: 'photo',
      given: {
        aspect: '4:5',
        margin: 15,
        align: 'bottom',
        background: '#e0d8c8',
      },
    },
    { input: 'subject', given: { aspect: '16:9', margin: 5 } },
  ],
  upscale: [
    { input: 'photo', given: { factor: '2' } },
    { input: 'subject', given: { factor: '4' } },
    { input: 'bright', given: { factor: '2' } },
  ],
  denoise: [
    { input: 'photo', given: { strength: 100 } },
    { input: 'subject', given: { strength: 40 } },
    { input: 'bright', given: { strength: 70 } },
  ],
  deblur: [
    { input: 'photo', given: { strength: 100 } },
    { input: 'bright', given: { strength: 60, shake: 'medium' } },
    { input: 'subject', given: { strength: 100, shake: 'large' } },
  ],
  inpaint: [
    { input: 'photo', given: { ...HOLE, seed: 3 } },
    { input: 'photo', given: { ...HOLE, fill: 'model' } },
    {
      input: 'photo',
      given: {
        ...HOLE,
        maskArea: { x: 0.2, y: 0.55, width: 0.12, height: 0.1 },
        maskFeather: 2,
        around: 1.5,
      },
    },
    { input: 'photo', given: { ...HOLE, fill: 'smooth' } },
    { input: 'photo', given: { ...HOLE, fill: 'reflection', reduce: 150 } },
    {
      input: 'photo',
      given: { ...HOLE, fill: 'photo', photos: [OTHER_PHOTO] },
    },
  ],
  decontaminate: [
    { input: 'photo', given: { ...SOFT_EDGE, amount: 100 } },
    { input: 'subject', given: { ...SOFT_EDGE, amount: 40 } },
  ],
  matting: [
    { input: 'subject', given: { method: 'defringe', width: 3 } },
    { input: 'subject', given: { method: 'black' } },
    { input: 'subject', given: { method: 'white' } },
  ],
  face: [
    {
      input: 'photo',
      given: { width: -40, jawline: -30, eyeSize: 35, smile: 40, skin: 60 },
    },
    { input: 'photo', given: { chin: 30, head: -20, skin: 0 } },
    { input: 'bright', given: { mouthWidth: 30, skin: 50, texture: 40 } },
  ],
  body: [
    { input: 'photo', given: { waist: -50, legs: 30 } },
    { input: 'photo', given: { shoulders: -30, arms: -40, thighs: -30 } },
    { input: 'bright', given: { hips: -40 } },
  ],
};

/** Floats (0–1) as levels (0–255), and back. */
const levelsIn = (floats: ArrayLike<number>) =>
  Float32Array.from(floats, (v) => v * 255);
const unitIn = (levels: ArrayLike<number>) =>
  Float32Array.from(levels, (v) => v / 255);
const clip = (v: number) => Math.min(1, Math.max(0, v));

/** `top` straight over `bottom` (both 0–1, a pixel at `t` and `b`), into `out` at `o`. */
function overInto(
  top: ArrayLike<number>,
  t: number,
  bottom: ArrayLike<number>,
  b: number,
  out: Float32Array,
  o: number,
) {
  const ta = top[t + 3];
  const ba = bottom[b + 3];
  const a = ta + ba * (1 - ta);
  if (a <= 0) {
    out.fill(0, o, o + 4);
    return;
  }
  for (let c = 0; c < 3; c++) {
    out[o + c] = (top[t + c] * ta + bottom[b + c] * ba * (1 - ta)) / a;
  }
  out[o + 3] = a;
}

/** `top` over `bottom`, the same size, as a new picture. */
function over(top: Float32Array, bottom: Float32Array) {
  const out = new Float32Array(top.length);
  for (let i = 0; i < top.length; i += 4) overInto(top, i, bottom, i, out, i);
  return out;
}

/** What one case's exact result is worked out from. */
type From = {
  device: GPUDevice;
  /** The GPU input, for what the model sees of it and the layer's own mask. */
  input: Picture;
  /** Its floats (0–1, straight). */
  floats: Float32Array;
  width: number;
  height: number;
  scale: number;
};

/** The subject model's grid for the input, as both engines get it (the model's answer is kept by the picture). */
const gridOf = ({ device, input }: From): Promise<SubjectGrid> =>
  subjectMaskOf(device, input, () => {});

/** Defringe in floats (`filters/matting.ts`): within `reach` of the clear, the colors of those farther in. */
function exactDefringe(
  picture: Float32Array,
  width: number,
  height: number,
  reach: number,
) {
  const count = width * height;
  const clear = new Uint8Array(count);
  // Clear as its byte would be: under half a level.
  for (let p = 0; p < count; p++)
    clear[p] = picture[p * 4 + 3] < 0.5 / 255 ? 1 : 0;
  const near = dilate(clear, width, height, Math.max(1, Math.round(reach)));
  const mask = new Float32Array(count * 4);
  for (let p = 0; p < count; p++) {
    mask[p * 4 + 3] = clear[p] ? 0 : near[p] ? 1 / 255 : 1;
  }
  return exactDecontaminated(picture, mask, width, height, 100);
}

/** The exact cutout, from the model's grid. */
async function exactCutout(props: Props, from: From) {
  const { floats, width, height, scale } = from;
  const grid = await gridOf(from);
  const count = width * height;
  let mask = subjectAlphas(grid, width, height);
  const refine = Number(props.refine);
  if (refine > 0) {
    const guide = new Float32Array(count);
    for (let p = 0; p < count; p++) {
      const i = p * 4;
      guide[p] =
        0.299 * floats[i] + 0.587 * floats[i + 1] + 0.114 * floats[i + 2];
    }
    const [kept] = guidedFilter(
      guide,
      [mask],
      width,
      height,
      refineRadius(width, height, refine),
      REFINE_EPS,
    );
    mask = kept.map(clip);
  }
  const curve = edgeCurve(Number(props.edge));
  mask = mask.map(curve);
  let subject: Float32Array = new Float32Array(floats.length);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    subject.set(floats.subarray(i, i + 3), i);
    subject[i + 3] = floats[i + 3] * mask[p];
  }
  const defringe = Number(props.defringe);
  if (defringe > 0) {
    subject = exactDefringe(subject, width, height, defringe * scale);
  }
  const background = String(props.background);
  const box = background === 'blur' ? null : subjectBox(grid);
  const shadow = box
    ? contactShadow(
        {
          x: box.x * width,
          y: box.y * height,
          width: box.width * width,
          height: box.height * height,
        },
        {
          strength: Number(props.shadow),
          size: Number(props.shadowSize),
          softness: Number(props.shadowSoftness),
        },
        height,
      )
    : [];
  if (background === 'transparent' && !shadow.length) return subject;
  let ground = new Float32Array(floats.length);
  if (background === 'blur') {
    const radius = backgroundBlur(width, height, Number(props.blur));
    const behind = floats.slice();
    for (let p = 0; p < count; p++) behind[p * 4 + 3] *= 1 - mask[p];
    const own = exactBlur(behind, width, height, radius);
    const plain = exactBlur(floats, width, height, radius);
    for (let i = 0; i < ground.length; i += 4) {
      const k = Math.min(1, own[i + 3] * 8);
      for (let c = 0; c < 3; c++) {
        ground[i + c] = own[i + c] * k + plain[i + c] * (1 - k);
      }
      ground[i + 3] = 1;
    }
  } else if (background === 'color') {
    const color = rgbaOf(String(props.color));
    for (let i = 0; i < ground.length; i += 4) ground.set(color, i);
  }
  for (const part of shadow) {
    const { canvas, x, y } = shadowCoverage(part);
    const bytes = bytesOf(canvas);
    const { width: w, height: h } = canvas;
    canvas.width = 0;
    const soft = new Float32Array(w * h * 4);
    for (let i = 3; i < soft.length; i += 4) soft[i] = bytes[i] / 255;
    boxBlur(soft, w, h, part.blur);
    const black = new Float32Array(4);
    for (let py = Math.max(0, y); py < Math.min(height, y + h); py++) {
      for (let px = Math.max(0, x); px < Math.min(width, x + w); px++) {
        black[3] = soft[((py - y) * w + px - x) * 4 + 3] * part.alpha;
        const i = (py * width + px) * 4;
        overInto(black, 0, ground, i, ground, i);
      }
    }
  }
  ground = over(subject, ground);
  return ground;
}

/** The exact center subject: the photo at whole pixels on the frame over its background. */
async function exactFraming(props: Props, from: From) {
  const { floats, width, height } = from;
  const box = subjectBox(await gridOf(from)) ?? FULL_RECT;
  const frame = frameAround({ width, height }, box, {
    aspect: parseAspect(String(props.aspect)),
    margin: Number(props.margin),
    align: props.align === 'bottom' ? 'bottom' : 'center',
  });
  const x0 = Math.round(frame.x);
  const y0 = Math.round(frame.y);
  const background = rgbaOf(String(props.background));
  const out = new Float32Array(frame.width * frame.height * 4);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) {
      const o = (y * frame.width + x) * 4;
      const sx = x - x0;
      const sy = y - y0;
      const inside = sx >= 0 && sy >= 0 && sx < width && sy < height;
      if (inside)
        overInto(floats, (sy * width + sx) * 4, background, 0, out, o);
      else out.set(background, o);
    }
  }
  return out;
}

/** `levels` (0–255 RGBA) made `width` × `height` by Photoshop's bicubic (`sizedPicture`). */
const bicubic = (levels: LevelPixels, width: number, height: number) =>
  levels.width === width && levels.height === height
    ? levels
    : resamplePixels(levels, width, height, 'bicubic');

/** The exact upscale: the model's tiles laid unrounded, the picture's alpha and its range past 0–1 put back. */
async function exactUpscale(props: Props, from: From) {
  const { device, input, floats, width, height, scale } = from;
  const factor = props.factor === '4' ? 4 : 2;
  const w = width * factor;
  const h = height * factor;
  if (scale < 1) {
    return unitIn(
      bicubic({ width, height, data: levelsIn(floats) }, w, h).data,
    );
  }
  const { draw } = await upscaler(factor, () => {});
  const sink = levelSink(w, h);
  await draw({ width, height, data: await levelsOf(device, input) }, sink);
  const past = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      past[i + c] = (floats[i + c] - clip(floats[i + c])) * 255;
    }
    past[i + 3] = 255;
  }
  const range = bicubic({ width, height, data: past }, w, h).data;
  const out = { width: w, height: h, data: new Float32Array(w * h * 4) };
  withAlpha(out, { width, height, data: floats }, { x: 0, y: 0 }, factor);
  const colors = sink.pixels.data;
  for (let i = 0; i < out.data.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      out.data[i + c] = (colors[i + c] + range[i + c]) / 255;
    }
  }
  return out.data;
}

/** The exact reduce noise: the model's tiles laid unrounded, its change put on the picture as it is. */
async function exactDenoise(props: Props, from: From) {
  const { device, input, floats, width, height } = from;
  const amount = Number(props.strength) / 100;
  if (amount <= 0) return floats;
  const sink = levelSink(width, height);
  await drawInto(
    DENOISER,
    { width, height, data: await levelsOf(device, input) },
    sink,
    { status: () => {} },
  );
  const clean = sink.pixels.data;
  const out = floats.slice();
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      out[i + c] += (clean[i + c] / 255 - clip(floats[i + c])) * amount;
    }
  }
  return out;
}

/** The exact shake reduction: each pass's tiles laid unrounded, its change laid back at the picture's own size. */
async function exactDeblur(props: Props, from: From) {
  const { device, input, floats, width, height, scale } = from;
  const amount = Number(props.strength) / 100;
  if (amount <= 0) return floats;
  const passes = passesFor(props.shake as Shake, scale);
  const now = floats.slice();
  for (const times of passes) {
    const levels = new Float32Array(now.length);
    for (let i = 0; i < now.length; i++) levels[i] = now[i] * 255;
    const picture = { width, height, data: levels };
    const of = times > 1 ? smallerBy(picture, times) : { width, height };
    const small =
      times > 1 ? bicubic(picture, of.width, of.height).data : levels;
    // The very bytes the GPU reads of the layer's own picture.
    const seen =
      passes[0] === 1
        ? await levelsOf(device, input)
        : Uint8ClampedArray.from(small);
    const sink = levelSink(of.width, of.height);
    await drawInto(DEBLURRER, { ...of, data: seen }, sink, {
      status: () => {},
    });
    const change = new Float32Array(of.width * of.height * 3);
    for (let i = 0; i < change.length / 3; i++) {
      for (let c = 0; c < 3; c++) {
        change[i * 3 + c] =
          sink.pixels.data[i * 4 + c] / 255 - clip(small[i * 4 + c] / 255);
      }
    }
    addSmoothly(now, { x: 0, y: 0, width, height }, picture, change, of);
  }
  const out = floats.slice();
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++)
      out[i + c] += (now[i + c] - out[i + c]) * amount;
  }
  return out;
}

/** What the remove model draws in `area` of what shows (levels), at the area's size. */
async function exactRemoved(shown: LevelPixels, own: Uint8Array) {
  const small = bicubic(shown, REMOVE_SIZE, REMOVE_SIZE).data;
  const count = REMOVE_SIZE * REMOVE_SIZE;
  const seen = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) seen[i * 3 + c] = clip(small[i * 4 + c] / 255);
  }
  const hole = holeOnSquare(own, shown.width, shown.height, REMOVE_SIZE);
  const drawn = await removeModel(seen, hole, () => {});
  const square = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) square[i * 4 + c] = drawn[i * 3 + c];
    square[i * 4 + 3] = 255;
  }
  return bicubic(
    { width: REMOVE_SIZE, height: REMOVE_SIZE, data: square },
    shown.width,
    shown.height,
  );
}

/** The layer's own mask as the GPU makes it (the mask has its own checks). */
async function maskFloats(props: Props, from: From) {
  const { device, input } = from;
  const mask = await layerMaskOf(
    device,
    props as unknown as MaskValues,
    input,
    () => {},
    { asset: assetPictures(device) },
  );
  if (!mask) return null;
  const alpha = await maskAlphaOf(device, mask);
  closePicture(device, mask);
  return alpha;
}

/**
 * The texture fill of `area` of the picture (0–1 floats, `width` wide) by
 * the GPU's parallel fill's reference, on the picture's very floats, as
 * levels.
 */
function exactTextureFill(
  floats: Float32Array,
  width: number,
  area: { x: number; y: number; width: number; height: number },
  own: Uint8Array,
  seed: number,
  avoid?: Uint8Array,
): LevelPixels {
  const crop = new Float32Array(area.width * area.height * 4);
  for (let y = 0; y < area.height; y++) {
    const from = ((y + area.y) * width + area.x) * 4;
    crop.set(floats.subarray(from, from + area.width * 4), y * area.width * 4);
  }
  const filled = inpaintParallel(crop, area.width, area.height, own, {
    seed,
    avoid,
  });
  return { width: area.width, height: area.height, data: levelsIn(filled) };
}

/** A canvas as `photoFill` reads it, at a size by Photoshop's bicubic. */
const readable = (canvas: LevelCanvas): ReadPicture => ({
  width: canvas.width,
  height: canvas.height,
  read: async (box, width, height) => bicubic(canvas.read(box), width, height),
});

/**
 * The exact Content-Aware Fill and Remove: the parts the 8-bit layer
 * plans, the texture filled by the parallel fill (the GPU's; the 8-bit
 * layer runs the sequential one) from the picture's floats, Remove from
 * unrounded levels; only the fill.
 */
async function exactInpaint(props: Props, from: From) {
  const { floats, width, height } = from;
  const canvas = new LevelCanvas(levelsIn(floats), width, height);
  const alpha = await maskFloats(props, from);
  if (!alpha) return canvas.painted;
  const parts = fillParts(holeOfAlpha(alpha), width, height, props as never);
  const fromPhoto =
    props.fill === 'photo'
      ? await photoFill(
          readable(canvas),
          [
            readable(
              new LevelCanvas(
                Float32Array.from(bytesOf(otherShotOf(width, height))),
                width,
                height,
              ),
            ),
          ],
          () => {},
        )
      : null;
  const filled = (each: FillPart) => {
    const { area, own, avoid } = each;
    const seed = Number(props.seed);
    if (fromPhoto) return fromPhoto(each, canvas.read(area));
    if (props.fill === 'model') return exactRemoved(canvas.read(area), own);
    if (props.fill === 'reflection') {
      return withoutReflection(
        canvas.read(area),
        own,
        Number(props.reduce) / 100,
      );
    }
    if (props.fill === 'smooth')
      return smoothFill(canvas.read(area), own, seed);
    return exactTextureFill(floats, width, area, own, seed, avoid);
  };
  for (const each of parts) {
    const { area, own } = each;
    const part = await filled(each);
    canvas.paint(
      area,
      part,
      Uint8Array.from(own, (inside) => inside * 255),
    );
  }
  return unitIn(canvas.painted);
}

/** The exact Decontaminate Colors, along the layer's own mask. */
async function exactDecontaminate(props: Props, from: From) {
  const { floats, width, height } = from;
  const amount = Number(props.amount);
  const alpha = amount > 0 ? await maskFloats(props, from) : null;
  if (!alpha) return floats;
  const mask = new Float32Array(floats.length);
  for (let p = 0; p < alpha.length; p++) mask[p * 4 + 3] = alpha[p] / 255;
  return exactDecontaminated(floats, mask, width, height, amount);
}

/** The exact Matting, in floats. */
async function exactMatting(
  props: Props,
  { floats, width, height, scale }: From,
) {
  if (props.method === 'defringe') {
    return exactDefringe(floats, width, height, Number(props.width) * scale);
  }
  const matte = props.method === 'white' ? 1 : 0;
  const out = floats.slice();
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    if (a <= 0 || a >= 1) continue;
    for (let c = 0; c < 3; c++) out[i + c] = (out[i + c] - matte * (1 - a)) / a;
  }
  return out;
}

/** A picture (0–1) read through a face's or a body's field, edges held (`displacePixels`, unrounded). */
function displaced(
  floats: Float32Array,
  width: number,
  height: number,
  field: ReturnType<typeof bodyField>,
) {
  if (!field) return floats;
  const out = new Float32Array(floats.length);
  displacePixels({ data: levelsIn(floats), width, height }, field, out);
  return unitIn(out);
}

/** The exact face: the skin smoothed on unrounded levels, then the face moved by its field. */
async function exactFace(props: Props, { floats, width, height }: From) {
  const {
    points,
    skin,
    texture,
    background: _,
    person: _who,
    ...shape
  } = props;
  const kept = points as number[];
  const field = faceField(kept, shape as never, width, height);
  const parts = Number(skin) > 0 ? faceParts(kept, width, height) : null;
  const area = parts && skinArea(parts, width, height);
  const levels = { width, height, data: levelsIn(floats) };
  if (area) {
    smoothSkin(levels, area, {
      smooth: Number(skin) / 100,
      texture: Number(texture) / 100,
    });
  }
  return displaced(unitIn(levels.data), width, height, field);
}

/** The exact body: the picture moved by the body's field. */
async function exactBody(props: Props, { floats, width, height }: From) {
  const { points, background: _, person: _who, ...shape } = props;
  return displaced(
    floats,
    width,
    height,
    bodyField(points as number[], shape as never, width, height),
  );
}

const EXACT: Record<
  string,
  (props: Props, from: From) => Promise<Float32Array>
> = {
  cutout: exactCutout,
  framing: exactFraming,
  upscale: exactUpscale,
  deblur: exactDeblur,
  denoise: exactDenoise,
  inpaint: exactInpaint,
  decontaminate: exactDecontaminate,
  matting: exactMatting,
  face: exactFace,
  body: exactBody,
};

/** The bench's pictures at `width` × `height`: as bitmaps (but the one past 0–1) and on the GPU. */
async function picturesOf(device: GPUDevice, width: number, height: number) {
  const bitmaps = {
    photo: pictureOf(width, height),
    subject: subjectOf(width, height),
  };
  const photo = pictureOfBytes(device, bitmaps.photo);
  const bright = brightPicture(await floatsOf(device, photo), width, height);
  const pictures: Record<Input, Picture> = {
    photo,
    subject: pictureOfBytes(device, bitmaps.subject),
    bright: pictureOfFloats(device, width, height, bright),
  };
  const otherShot = otherShotOf(width, height);
  const shot = pictureOfBytes(device, otherShot);
  const close = () => {
    closePicture(device, shot);
    for (const picture of Object.values(pictures)) {
      closePicture(device, picture);
    }
    // The photo is the bench's kept one.
    bitmaps.subject.close();
    otherShot.close();
  };
  const contextOf = (scale: number): GpuContext => ({
    ...NO_SETTINGS,
    device,
    scale,
    status: () => {},
    photo: (id) => (id === OTHER_PHOTO ? shot : null),
    under: null,
    asset: assetPictures(device),
  });
  return { bitmaps, otherShot, pictures, close, contextOf };
}

/**
 * Each case's GPU picture (the layer's own, before it is laid over its
 * input) against the same steps worked out on the CPU in floats from what
 * the model gave, as they show, at full size (`kind n`) and as a preview
 * (`kind n at half`: half the size at scale 0.5), in levels of 255.
 */
export async function exactModels(
  width: number,
  height: number,
  layers: CompositeLayers,
  only?: ReadonlySet<string>,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const out: Record<string, number> = {};
  for (const scale of [1, 0.5]) {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const at = scale === 1 ? '' : ' at half';
    const { pictures, close, contextOf } = await picturesOf(device, w, h);
    try {
      for (const [kind, cases] of Object.entries(MODEL_CASES)) {
        if (only && !only.has(kind)) continue;
        const render = gpuRenderers[kind as LayerKind];
        if (!render) throw new Error(`"${kind}" has no GPU renderer yet.`);
        for (const [n, entry] of cases.entries()) {
          const props = layers.props(kind, entry.given);
          const input = pictures[entry.input];
          const made = await render(input, props as never, contextOf(scale));
          const floats = await floatsOf(device, made);
          if (made !== input) closePicture(device, made);
          const exact = await EXACT[kind](props, {
            device,
            input,
            floats: await floatsOf(device, input),
            width: w,
            height: h,
            scale,
          });
          out[`${kind} ${n}${at}`] =
            floats.length === exact.length
              ? shownApart(floats, exact)
              : Number.NaN;
        }
      }
    } finally {
      close();
    }
  }
  return out;
}

/**
 * Each case's step against the 8-bit step as they show (`8-bit kind n`,
 * G3) and how much of the picture it changes (`changed kind n`); on the
 * picture past 0–1, no value that isn't a number (`bright kind n
 * nonfinite`, a count) and its brightest channel (`bright kind n most`,
 * levels), for the layers that keep light past white.
 */
export async function parityModels(
  width: number,
  height: number,
  layers: CompositeLayers,
): Promise<Record<string, number>> {
  const device = await gpuDevice();
  const { bitmaps, otherShot, pictures, close, contextOf } = await picturesOf(
    device,
    width,
    height,
  );
  const out: Record<string, number> = {};
  try {
    for (const [kind, cases] of Object.entries(MODEL_CASES)) {
      for (const [n, entry] of cases.entries()) {
        const layer = layers.layer(kind, entry.given);
        if (!layer) throw new Error(`"${kind}" has no GPU renderer yet.`);
        const input = pictures[entry.input];
        const shown = await layer(input, contextOf(1));
        const gpu = await floatsOf(device, shown);
        if (shown !== input) closePicture(device, shown);
        if (entry.input === 'bright') {
          let nonfinite = 0;
          let most = Number.NEGATIVE_INFINITY;
          for (let i = 0; i < gpu.length; i++) {
            if (!Number.isFinite(gpu[i])) nonfinite++;
            else if (i % 4 !== 3) most = Math.max(most, gpu[i] * 255);
          }
          out[`bright ${kind} ${n} nonfinite`] = nonfinite;
          out[`bright ${kind} ${n} most`] = most;
          continue;
        }
        const bitmap = bitmaps[entry.input];
        const bytes = await eightBit(
          kind,
          layers.props(kind, entry.given),
          bitmap,
          otherShot,
          null,
        );
        out[`8-bit ${kind} ${n}`] =
          bytes.length === gpu.length ? layerApart(bytes, gpu).max : Number.NaN;
        // How much of the picture the case changes: never nothing. A
        // layer that changes the size changes it all.
        const before = bytesOf(bitmap);
        const resized = before.length !== gpu.length;
        let changed = 0;
        for (let i = 0; i < gpu.length; i += 4) {
          const apart = [0, 1, 2, 3].some(
            (c) => Math.abs(gpu[i + c] - before[i + c] / 255) > 1 / 255,
          );
          if (resized || apart) changed++;
        }
        out[`changed ${kind} ${n}`] = changed / (gpu.length / 4);
      }
    }
  } finally {
    close();
  }
  return out;
}
