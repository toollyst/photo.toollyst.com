import type { RenderContext } from '../../layers/define';
import {
  type MaskValues,
  MISSING_LAYER,
  MISSING_PIXELS,
  maskShape,
} from '../mask';
import { valueKey } from '../stroke-cache';
import { blurPicture } from './blur';
import { drawnBoxOf } from './bounds';
import { keepDrawing, keptDrawing } from './kept-drawings';
import { modelViewOf, subjectMaskOf } from './model-input';
import { type PixelPass, runPixelPass } from './pass';
import {
  bitmapOf,
  closePicture,
  floatsOf,
  type Picture,
  type PictureBox,
  pictureOfBitmap,
} from './picture';
import type { GpuContext } from './renderer';
import { stretchedPicture } from './resample';

/*
 * Worker only. A layer's mask on the GPU (`render/mask.ts`'s `maskOf`
 * makes it in 8 bits): a picture the size of the layer's input whose
 * alpha, in floats, is where the layer shows. Shapes (a box, an ellipse,
 * a path, brush strokes, the subject, an area) are drawn by the same
 * canvas code and taken up as they are; the gradient, the soft edge, the
 * inversion and a layer's brightness are worked out here, unrounded.
 */

/** What masks that read something else draw from (`MaskSources`, on the GPU). */
export type GpuMaskSources = {
  /** The layer a clipping mask clips by, drawn alone at the input's size: the mask's to close. */
  clip(id: string): Promise<Picture | null>;
  /** A pixel mask's asset: kept by whoever gave it. */
  asset(id: string): Promise<Picture | null>;
  /**
   * What a subject, an area or a brush's auto mask looks at, when it is not
   * the input: read in 8 bits only when a shape looks at its pixels, and
   * let go with the mask (as the input is, `modelViewOf`). Kept by whoever
   * gave it.
   */
  seen?: Picture;
  /**
   * What the layer drew alone: what a brush's auto mask compares, and a
   * live area's shapes sampled from the layer (`self`) look at; read in 8
   * bits only for those, and let go with the mask. Kept by whoever gave it.
   */
  own?: Picture;
  /** The masked layer's step id (`MaskSources.self`). */
  self?: string;
};

const NO_SOURCES: GpuMaskSources = {
  clip: async () => null,
  asset: async () => null,
};

/** All in at the line's first point (pixels), fading out at its second; nothing when they meet (as a canvas paints nothing). */
const LINEAR: PixelPass = {
  name: 'mask: linear',
  values: ['x1', 'y1', 'x2', 'y2'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let p = vec2f(here) + 0.5;
  let a = vec2f(values.x1, values.y1);
  let d = vec2f(values.x2, values.y2) - a;
  let length2 = dot(d, d);
  if (length2 == 0.0) { return vec4f(0.0); }
  let t = clamp(dot(p - a, d) / length2, 0.0, 1.0);
  return vec4f(0.0, 0.0, 0.0, 1.0 - t);
}
`,
};

/**
 * A picture's brightness as its mask (`luminanceAsAlpha`): Photoshop's
 * gray times its own alpha, so what is not drawn hides too. Brighter than
 * white shows fully, below black not at all.
 */
const LUMINANCE: PixelPass = {
  name: 'mask: luminance',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(0.0, 0.0, 0.0, clamp(gray601_of(color.rgb), 0.0, 1.0) * clamp(color.a, 0.0, 1.0));
}
`,
};

/** Only the alpha: a picture's shape as a mask, in a copy of its own. */
const ALPHA: PixelPass = {
  name: 'mask: alpha',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(0.0, 0.0, 0.0, color.a); }
`,
};

/** Clear where it was opaque and opaque where it was clear (`invert`). */
const INVERT: PixelPass = {
  name: 'mask: invert',
  values: [],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f { return vec4f(0.0, 0.0, 0.0, 1.0 - color.a); }
`,
};

/** Only what is inside the mask kept (`keepInside`). */
const KEEP_INSIDE: PixelPass = {
  name: 'keep inside',
  values: [],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(color.rgb, color.a * textureLoad(mask, here, 0).a);
}
`,
};

/** `picture` through a pass, the old one let go. */
function then(device: GPUDevice, picture: Picture, pass: PixelPass): Picture {
  const out = runPixelPass(device, pass, picture, {});
  closePicture(device, picture);
  return out;
}

/**
 * Whether a mask's shapes compare what the layer drew (`own`): a brush's
 * auto mask, a live area (its shapes sampled from the layer).
 */
function looksAtOwn(values: MaskValues): boolean {
  if (values.mask === 'area') return true;
  if (values.mask !== 'brush') return false;
  return values.maskStrokes.some((stroke) => stroke.autoMask !== undefined);
}

const sameSize = (a: Picture, b: Picture) =>
  a.width === b.width && a.height === b.height;

/** The mask before its soft edge and inversion; null when the layer shows everywhere. */
async function shapeOf(
  device: GPUDevice,
  values: MaskValues,
  input: Picture,
  status: RenderContext['status'],
  sources: GpuMaskSources,
): Promise<Picture | null> {
  const { width, height } = input;
  switch (values.mask) {
    case 'none':
      return null;
    case 'linear': {
      const { x1, y1, x2, y2 } = values.maskLine;
      return runPixelPass(device, LINEAR, input, {
        x1: x1 * width,
        y1: y1 * height,
        x2: x2 * width,
        y2: y2 * height,
      });
    }
    case 'layer': {
      const clip = values.maskLayer
        ? await sources.clip(values.maskLayer)
        : null;
      if (!clip) throw new Error(MISSING_LAYER);
      // A clip is drawn for this mask alone.
      let shape = clip;
      if (!sameSize(clip, input)) {
        shape = stretchedPicture(device, clip, input);
        closePicture(device, clip);
      }
      return values.maskLuminance ? then(device, shape, LUMINANCE) : shape;
    }
    case 'pixels': {
      const pixels = values.maskImage
        ? await sources.asset(values.maskImage)
        : null;
      if (!pixels) throw new Error(MISSING_PIXELS);
      // The asset is kept: the mask is a copy.
      return sameSize(pixels, input)
        ? runPixelPass(device, ALPHA, pixels, {})
        : stretchedPicture(device, pixels, input);
    }
    default: {
      // What the shapes look at (the input, or `seen`) in 8 bits, read only
      // if a shape looks at its pixels (an area, a brush's auto mask) and
      // let go with this mask (RT-155); so is what the layer drew (`own`),
      // read only for a shape that compares it.
      const looked = sources.seen ?? input;
      let view: Promise<ImageBitmap> | undefined;
      const own =
        sources.own && looksAtOwn(values)
          ? modelViewOf(device, sources.own)
          : undefined;
      try {
        const canvas = await maskShape(
          values,
          input,
          () => {
            view ??= modelViewOf(device, looked);
            return view;
          },
          status,
          {
            // Another layer a live area draws or looks at, in 8 bits as the
            // area's other shapes are drawn.
            clip: async (id) => {
              const clip = await sources.clip(id);
              if (!clip) return null;
              try {
                return await bitmapOf(device, clip);
              } finally {
                closePicture(device, clip);
              }
            },
            asset: async () => null,
            own: own && (await own),
            self: sources.self,
            // The subject's answer is kept by the picture: nothing read.
            subject: () => subjectMaskOf(device, looked, status),
          },
        );
        return canvas ? pictureOfBitmap(device, canvas) : null;
      } finally {
        for (const read of [view, own]) {
          read?.then(
            (bitmap) => bitmap.close(),
            () => {},
          );
        }
      }
    }
  }
}

/**
 * A layer's mask (`maskOf`, in floats): a new picture the input's size,
 * its alpha where the layer shows; null when it shows everywhere. A
 * gradient is soft already; the others get the soft edge asked for
 * (`maskFeather`, % of the short side, blurred as `softenAndInvert`
 * blurs), then the inversion.
 */
export async function gpuMaskOf(
  device: GPUDevice,
  values: MaskValues,
  input: Picture,
  status: RenderContext['status'],
  sources: GpuMaskSources = NO_SOURCES,
): Promise<Picture | null> {
  const key = keyOfDrawn(values, input);
  const found = key ? keptDrawing(device, key) : null;
  if (found) return found;
  let mask = await shapeOf(device, values, input, status, sources);
  if (!mask) return null;
  const feather = values.mask === 'linear' ? 0 : values.maskFeather;
  if (feather > 0) {
    const sigma = (Math.min(mask.width, mask.height) * feather) / 200;
    const soft = blurPicture(device, mask, sigma);
    if (soft !== mask) closePicture(device, mask);
    mask = soft;
  }
  if (values.maskInvert) mask = then(device, mask, INVERT);
  if (key) keepDrawing(device, key, mask);
  return mask;
}

/**
 * The key a mask is kept by (`kept-drawings.ts`) when it is drawn from its
 * values and size alone: a box, an ellipse, a path, brush strokes that
 * compare no colors; null for one that reads a picture or a layer, or is
 * quick to work out again (a gradient).
 */
function keyOfDrawn(values: MaskValues, { width, height }: Picture) {
  const alone =
    values.mask === 'rect' ||
    values.mask === 'ellipse' ||
    values.mask === 'path' ||
    (values.mask === 'brush' &&
      values.maskStrokes.every((stroke) => stroke.autoMask === undefined));
  if (!alone) return null;
  return valueKey(`mask ${width}x${height}`, {
    mask: values.mask,
    area:
      values.mask === 'rect' || values.mask === 'ellipse'
        ? values.maskArea
        : null,
    path: values.mask === 'path' ? values.maskPath : null,
    strokes: values.mask === 'brush' ? values.maskStrokes : null,
    feather: values.maskFeather,
    invert: values.maskInvert,
  });
}

/**
 * The mask of a layer that reads its own (an area to patch or fill, an
 * edge to clean: `layerMaskOf` as the 8-bit renderers ask `maskOf`): a
 * pixel mask's asset and the layer a clipping mask clips by from the
 * renderer's context (`asset`, `layer`; none found when left out). Null
 * when the layer shows everywhere.
 */
export async function layerMaskOf(
  device: GPUDevice,
  values: MaskValues,
  input: Picture,
  status: RenderContext['status'],
  { asset, layer }: Pick<GpuContext, 'asset' | 'layer'> = {},
): Promise<Picture | null> {
  return gpuMaskOf(device, values, input, status, {
    clip: async (id) => (layer ? layer(id) : null),
    asset: async (id) => (asset ? asset(id) : null),
  });
}

/** A mask's alpha (0–255, unrounded) over the whole picture, read only where it is drawn. */
export async function maskAlphaOf(
  device: GPUDevice,
  mask: Picture,
): Promise<Float32Array> {
  const whole = { x: 0, y: 0, width: mask.width, height: mask.height };
  const area = await maskAlphaIn(
    device,
    mask,
    whole,
    await drawnBoxOf(device, mask),
  );
  for (let i = 0; i < area.length; i++) area[i] *= 255;
  return area;
}

/**
 * A mask's alpha in `box` as it holds it (0–1, every bit), one float a
 * pixel: read off the GPU only where `drawn` (its drawn box,
 * `drawnBoxOf`) meets the box, 0 elsewhere. A band of a mask's file
 * (`bake.ts`'s `areaFileOfMask`), or all of it.
 */
export async function maskAlphaIn(
  device: GPUDevice,
  mask: Picture,
  box: PictureBox,
  drawn: PictureBox | null,
): Promise<Float32Array> {
  const out = new Float32Array(box.width * box.height);
  if (!drawn) return out;
  const left = Math.max(box.x, drawn.x);
  const top = Math.max(box.y, drawn.y);
  const right = Math.min(box.x + box.width, drawn.x + drawn.width);
  const bottom = Math.min(box.y + box.height, drawn.y + drawn.height);
  if (right <= left || bottom <= top) return out;
  const part = { x: left, y: top, width: right - left, height: bottom - top };
  const floats = await floatsOf(device, mask, part);
  for (let y = 0; y < part.height; y++) {
    const row = (y + top - box.y) * box.width + left - box.x;
    for (let x = 0; x < part.width; x++) {
      out[row + x] = floats[(y * part.width + x) * 4 + 3];
    }
  }
  return out;
}

/**
 * `picture` with only what is inside `mask` (its alpha) kept
 * (`keepInside`): a new picture; both are left to the caller.
 */
export function keepInsidePicture(
  device: GPUDevice,
  picture: Picture,
  mask: Picture,
): Picture {
  return runPixelPass(device, KEEP_INSIDE, picture, {}, { pictures: { mask } });
}
