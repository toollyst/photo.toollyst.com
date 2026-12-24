import {
  FIRST_REACH,
  INSIDE,
  LAST_REACH,
  LEAST_WEIGHT,
} from '../../selection/decontaminate';
import { boxBlurPicture, boxMeanPicture } from './blur';
import { type PixelTest, testedBoxesOf } from './bounds';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. Photoshop's Decontaminate Colors on the GPU
 * (`selection/decontaminate.ts` does it on the CPU in 8 bits): each pixel
 * on a mask's soft edge takes on the mean color of the fully shown pixels
 * nearest it, by how little of it shows. The mean over a reach is a blur
 * of the fully shown pixels weighted by their alpha (premultiplied: what
 * comes out is that mean, and the weight found as its alpha). It looks
 * from the smallest reach out, keeping for each pixel the first that
 * finds any, and stops once every pixel on the edge has its color, as the
 * CPU does: what a wider reach finds would not be used.
 */

/** The fully shown pixels, premultiplied by their alpha; nothing elsewhere. */
const INSIDE_PASS: PixelPass = {
  name: 'decontaminate: inside',
  values: ['inside'],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (textureLoad(mask, here, 0).a < values.inside) { return vec4f(0.0); }
  return vec4f(color.rgb * color.a, color.a);
}
`,
};

/**
 * The colors found so far: `input` is a reach's (premultiplied, blurred),
 * `found` those of the reaches before it (none on the first). Off the
 * edge nothing is looked for: marked found.
 */
const foundPass = (first: boolean): PixelPass => ({
  name: 'decontaminate: found',
  values: ['some', 'inside', 'least'],
  pictures: first ? ['mask'] : ['mask', 'found'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let m = textureLoad(mask, here, 0).a;
  if (m < values.some || m >= values.inside) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  ${
    first
      ? ''
      : `let before = textureLoad(found, here, 0);
  if (!(before.a < values.least)) { return before; }`
  }
  if (color.a <= 0.0) { return vec4f(0.0); }
  return vec4f(color.rgb / color.a, color.a);
}
`,
});
const FIRST_FOUND = foundPass(true);
const NEXT_FOUND = foundPass(false);

/** Pixels on the edge no reach has found a color for yet. */
const NOT_FOUND: PixelTest = {
  name: 'decontaminate: not found',
  code: /* wgsl */ `
fn test(c: vec4f, at: vec2u) -> u32 {
  return select(0u, 2u, c.a < values.x);
}
`,
};

/** The layer recolored where its mask is partly shown and a color was found. */
const RECOLOR: PixelPass = {
  name: 'decontaminate: recolor',
  values: ['some', 'inside', 'least', 'strength'],
  pictures: ['mask', 'found'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let m = textureLoad(mask, here, 0).a;
  let near = textureLoad(found, here, 0);
  if (m < values.some || m >= values.inside || near.a < values.least) { return color; }
  let t = values.strength * (1.0 - m);
  return vec4f(color.rgb + (near.rgb - color.rgb) * t, color.a);
}
`,
};

/**
 * A layer's picture with the colors along its mask's soft edge taken from
 * those fully inside (`render/blend.ts`'s `decontaminated`), `amount`
 * 0–100: a new picture; `layer` and `mask` (a picture whose alpha is the
 * mask, the layer's size) are left to the caller. Returns `layer` itself
 * when the amount is none.
 */
export async function decontaminatedPicture(
  device: GPUDevice,
  layer: Picture,
  mask: Picture,
  amount: number,
): Promise<Picture> {
  const strength = Math.max(0, Math.min(100, amount)) / 100;
  if (!strength) return layer;
  // Where a mask in floats would round to a level shown at all, and to
  // one counted as fully shown, as the 8-bit masks are.
  const some = 0.5 / 255;
  const inside = (INSIDE - 0.5) / 255;
  const least = LEAST_WEIGHT;
  const shown = runPixelPass(
    device,
    INSIDE_PASS,
    layer,
    { inside },
    { pictures: { mask } },
  );
  const short = Math.min(layer.width, layer.height);
  let found: Picture | null = null;
  try {
    for (let reach = FIRST_REACH; reach <= LAST_REACH; reach *= 2) {
      const near = boxBlurPicture(
        device,
        shown,
        Math.max(1, (reach / 100) * short),
      );
      const next: Picture = runPixelPass(
        device,
        found ? NEXT_FOUND : FIRST_FOUND,
        near,
        { some, inside, least },
        { pictures: { mask, ...(found ? { found } : {}) } },
      );
      closePicture(device, near);
      if (found) closePicture(device, found);
      found = next;
      if (reach * 2 > LAST_REACH) break;
      const { sure } = await testedBoxesOf(device, found, NOT_FOUND, [least]);
      if (!sure) break;
    }
    if (!found) return layer;
    return runPixelPass(
      device,
      RECOLOR,
      layer,
      { some, inside, least, strength },
      { pictures: { mask, found } },
    );
  } finally {
    closePicture(device, shown);
    if (found) closePicture(device, found);
  }
}

/** The alpha under which Defringe takes a pixel as clear: it would round to no level. */
export const DEFRINGE_CLEAR = 0.5 / 255;

/** 1 where the picture is clear (its alpha would round to no level, as `defringe`'s byte under 1), else 0. */
const CLEAR_PASS: PixelPass = {
  name: 'defringe: clear',
  values: ['clear'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  return vec4f(select(0.0, 1.0, color.a < values.clear), 0.0, 0.0, 1.0);
}
`,
};

/**
 * Defringe's mask (`filters/matting.ts`): clear where the picture is,
 * barely shown (a level) where it is drawn within reach of the clear,
 * fully shown farther in. `input` is the clear pixels; `near` the share
 * of them round each pixel.
 */
const FRINGE_PASS: PixelPass = {
  name: 'defringe: fringe',
  values: [],
  pictures: ['near'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (color.r > 0.0) { return vec4f(0.0); }
  if (textureLoad(near, here, 0).r > 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0 / 255.0); }
  return vec4f(0.0, 0.0, 0.0, 1.0);
}
`,
};

/**
 * Photoshop's Defringe (`filters/matting.ts`'s `defringe`, in floats): the
 * pixels drawn within `reach` pixels (a square, as `dilate`) of where the
 * picture is clear take the colors of the nearest ones farther in. A new
 * picture; `picture` is left to the caller.
 */
export async function defringedPicture(
  device: GPUDevice,
  picture: Picture,
  reach: number,
): Promise<Picture> {
  const clear = runPixelPass(device, CLEAR_PASS, picture, {
    clear: DEFRINGE_CLEAR,
  });
  const near = boxMeanPicture(device, clear, Math.max(1, Math.round(reach)));
  const mask = runPixelPass(
    device,
    FRINGE_PASS,
    clear,
    {},
    { pictures: { near } },
  );
  if (near !== clear) closePicture(device, near);
  closePicture(device, clear);
  try {
    return await decontaminatedPicture(device, picture, mask, 100);
  } finally {
    closePicture(device, mask);
  }
}
