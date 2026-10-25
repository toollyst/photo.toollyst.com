import {
  FIRST_REACH,
  INSIDE,
  LAST_REACH,
  LEAST_WEIGHT,
} from '../../selection/decontaminate';
import { blurPicture, boxMeanPicture } from './blur';
import { type PixelPass, runPixelPass } from './pass';
import { closePicture, type Picture } from './picture';

/*
 * Worker only. Photoshop's Decontaminate Colors on the GPU
 * (`selection/decontaminate.ts` does it on the CPU in 8 bits): each pixel
 * on a mask's soft edge takes on the mean color of the fully shown pixels
 * nearest it, by how little of it shows. The mean over a reach is a blur
 * of the fully shown pixels weighted by their alpha (`blurPicture` blurs
 * premultiplied: what comes out is that mean, and the weight found as its
 * alpha). The CPU looks from the smallest reach out and stops at the
 * first that finds any; here every reach is blurred and laid from the
 * widest in, so the nearest that finds any is the one left.
 */

/** The fully shown pixels, weighted by their alpha; nothing elsewhere. */
const INSIDE_PASS: PixelPass = {
  name: 'decontaminate: inside',
  values: ['inside'],
  pictures: ['mask'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  if (textureLoad(mask, here, 0).a < values.inside) { return vec4f(0.0); }
  return color;
}
`,
};

/** Recolored from the layer where the mask is partly shown and this reach finds a color. */
const RECOLOR: PixelPass = {
  name: 'decontaminate: recolor',
  values: ['some', 'inside', 'least', 'strength'],
  pictures: ['layer', 'mask', 'near'],
  code: /* wgsl */ `
fn pixel(color: vec4f) -> vec4f {
  let m = textureLoad(mask, here, 0).a;
  let found = textureLoad(near, here, 0);
  if (m < values.some || m >= values.inside || found.a < values.least) { return color; }
  let own = textureLoad(layer, here, 0);
  let t = values.strength * (1.0 - m);
  return vec4f(own.rgb + (found.rgb - own.rgb) * t, own.a);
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
export function decontaminatedPicture(
  device: GPUDevice,
  layer: Picture,
  mask: Picture,
  amount: number,
): Picture {
  const strength = Math.max(0, Math.min(100, amount)) / 100;
  if (!strength) return layer;
  // Where a mask in floats would round to a level shown at all, and to
  // one counted as fully shown, as the 8-bit masks are.
  const some = 0.5 / 255;
  const inside = (INSIDE - 0.5) / 255;
  const shown = runPixelPass(
    device,
    INSIDE_PASS,
    layer,
    { inside },
    { pictures: { mask } },
  );
  const reaches: number[] = [];
  for (let reach = FIRST_REACH; reach <= LAST_REACH; reach *= 2) {
    reaches.push(reach);
  }
  const short = Math.min(layer.width, layer.height);
  let current = layer;
  for (const reach of reaches.reverse()) {
    const near = blurPicture(device, shown, Math.max(1, (reach / 100) * short));
    const next = runPixelPass(
      device,
      RECOLOR,
      current,
      { some, inside, least: LEAST_WEIGHT, strength },
      { pictures: { layer, mask, near } },
    );
    if (near !== shown) closePicture(device, near);
    if (current !== layer) closePicture(device, current);
    current = next;
  }
  closePicture(device, shown);
  return current;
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
export function defringedPicture(
  device: GPUDevice,
  picture: Picture,
  reach: number,
): Picture {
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
  const out = decontaminatedPicture(device, picture, mask, 100);
  closePicture(device, mask);
  return out;
}
