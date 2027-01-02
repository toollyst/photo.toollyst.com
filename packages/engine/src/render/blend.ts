import { type BlendIf, blendIfMask } from '../core/color/blend-if';
import { isCanvasBlend } from '../core/color/blend-modes';
import { blendPixels, type DissolveAt } from '../core/color/blend-pixels';
import { decontaminate } from '../selection/decontaminate';
import { letGoOf } from './cache';
import { createCanvas, toBitmap, withPixels } from './canvas';
import { keepInside } from './mask/mask';

/*
 * Worker only. How a layer's pixels go over what is below them.
 */

/** The rows blended at a time: a large picture's bytes are never all held. */
const ROWS = 512;

/**
 * `layer` (what of it shows, its alpha) over `below` by a mode the canvas
 * doesn't have, on their bytes (`blendPixels`), as new pixels.
 */
function blendBytes(
  below: ImageBitmap,
  layer: ImageBitmap,
  opacity: number,
  mode: string,
  pattern: Omit<DissolveAt, 'y'>,
): ImageBitmap {
  const { width, height } = below;
  const [canvas, context] = createCanvas(width, height);
  const band = Math.min(height, ROWS);
  const [, under] = createCanvas(width, band);
  const [, over] = createCanvas(width, band);
  for (const rows of [under, over]) rows.globalCompositeOperation = 'copy';
  for (let y = 0; y < height; y += band) {
    const tall = Math.min(band, height - y);
    under.drawImage(below, 0, -y);
    over.drawImage(layer, 0, -y, width, height);
    const image = under.getImageData(0, 0, width, tall);
    const own = over.getImageData(0, 0, width, tall);
    blendPixels(image.data, own.data, width, mode, opacity / 100, {
      y,
      ...pattern,
    });
    context.putImageData(image, 0, y);
  }
  return canvas.transferToImageBitmap();
}

/** Where a layer that isn't told its own pattern shows through by Dissolve. */
const ANY_PATTERN = { perPixel: 1, seed: 0 };

/**
 * Mixes a pixel layer's result over its input with the layer's opacity, blend
 * mode and mask (alpha: where the layer shows). `pattern`: a Dissolve
 * layer's own (its seed, and the full-size pixels to one of the picture's).
 */
export function blendOver(
  below: ImageBitmap,
  layer: ImageBitmap,
  opacity: number,
  mode: string,
  overlay = false,
  mask: OffscreenCanvas | null = null,
  pattern: Omit<DissolveAt, 'y'> = ANY_PATTERN,
): ImageBitmap {
  if (!isCanvasBlend(mode)) {
    const shown = mask ? keepInside(layer, mask) : layer;
    const mixed = blendBytes(below, shown, opacity, mode, pattern);
    if (shown !== layer) shown.close();
    letGoOf(layer);
    return mixed;
  }
  // A full-strength normal layer replaces what's below, unless it only holds
  // an overlay, which always goes over its input.
  if (!overlay && !mask && opacity >= 100 && mode === 'source-over') {
    return layer;
  }
  const { width, height } = below;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(below, 0, 0);
  if (!mask) {
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = mode;
    context.drawImage(layer, 0, 0, width, height);
    letGoOf(layer);
    return canvas.transferToImageBitmap();
  }
  const [shown, shownContext] = createCanvas(width, height);
  shownContext.drawImage(layer, 0, 0, width, height);
  shownContext.globalAlpha = opacity / 100;
  shownContext.globalCompositeOperation = 'destination-in';
  shownContext.drawImage(mask, 0, 0);
  if (overlay || mode !== 'source-over') {
    // What is blended goes as far as its alpha: the mask in it is the mask.
    context.globalCompositeOperation = mode;
  } else {
    // All of the picture anew, mixed with what's below by mask × opacity:
    // below × (1 − m) + layer × m, added up in premultiplied color.
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = 'destination-out';
    context.drawImage(mask, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'lighter';
  }
  context.drawImage(shown, 0, 0);
  letGoOf(layer);
  return canvas.transferToImageBitmap();
}

/**
 * `below` with what `region` covers (its alpha) cut away down to `floor`
 * (clear when null): where a knockout layer draws, as new pixels.
 */
export function knockedOut(
  below: ImageBitmap,
  floor: ImageBitmap | null,
  region: ImageBitmap,
): ImageBitmap {
  const { width, height } = below;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(below, 0, 0);
  context.globalCompositeOperation = 'destination-out';
  context.drawImage(region, 0, 0);
  if (floor) {
    const [shown, shownContext] = createCanvas(width, height);
    shownContext.drawImage(floor, 0, 0, width, height);
    shownContext.globalCompositeOperation = 'destination-in';
    shownContext.drawImage(region, 0, 0);
    context.globalCompositeOperation = 'lighter';
    context.drawImage(shown, 0, 0);
  }
  return canvas.transferToImageBitmap();
}

/**
 * `below` × (1 − m) + `above` × m, m the mask (whole when null) × opacity:
 * one picture faded into another, clear parts and all. `above` is closed.
 */
export function mixedInto(
  below: ImageBitmap,
  above: ImageBitmap,
  opacity: number,
  mask: OffscreenCanvas | null,
): ImageBitmap {
  let through = mask;
  if (!through) {
    const [whole, context] = createCanvas(below.width, below.height);
    context.fillRect(0, 0, below.width, below.height);
    through = whole;
  }
  return blendOver(below, above, opacity, 'source-over', false, through);
}

/** Pictures already looked at (`isWhole`): a layer is blended onto the same one again and again. */
const wholes = new WeakMap<ImageBitmap, boolean>();

/** Whether all of a picture is there: no pixel of it lets anything through. */
function isWhole(picture: ImageBitmap): boolean {
  let whole = wholes.get(picture);
  if (whole === undefined) {
    whole = letsNothingThrough(picture);
    wholes.set(picture, whole);
  }
  return whole;
}

function letsNothingThrough(picture: ImageBitmap): boolean {
  const { width, height } = picture;
  const [, context] = createCanvas(width, Math.min(height, ROWS));
  context.globalCompositeOperation = 'copy';
  for (let y = 0; y < height; y += ROWS) {
    const tall = Math.min(ROWS, height - y);
    context.drawImage(picture, 0, -y);
    const { data } = context.getImageData(0, 0, width, tall);
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return false;
  }
  return true;
}

/** A picture's colors, none of them see-through. */
const wholeOf = (picture: ImageBitmap) =>
  toBitmap(
    withPixels(picture, (data) => {
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
    }),
  );

/**
 * `changed`, which is `below` as a layer left it (an adjustment, a blur),
 * blended onto it: the colors by the mode, as far as the opacity and the
 * mask say, and how see-through it is by these too. Painted over `below`
 * instead, what is see-through would fill up. `changed` is closed, or the
 * result itself.
 */
export function blendChange(
  below: ImageBitmap,
  changed: ImageBitmap,
  opacity: number,
  mode: string,
  mask: OffscreenCanvas | null,
  pattern?: Omit<DissolveAt, 'y'>,
): ImageBitmap {
  if (mode === 'source-over') {
    if (mask) return mixedInto(below, changed, opacity, mask);
    if (opacity >= 100) return changed;
    const { width, height } = below;
    const [canvas, context] = createCanvas(width, height);
    context.globalAlpha = 1 - opacity / 100;
    context.drawImage(below, 0, 0);
    context.globalAlpha = opacity / 100;
    context.globalCompositeOperation = 'lighter';
    context.drawImage(changed, 0, 0, width, height);
    letGoOf(changed);
    return canvas.transferToImageBitmap();
  }
  if (isWhole(below)) {
    return blendOver(below, changed, opacity, mode, true, mask, pattern);
  }
  const ground = wholeOf(below);
  const whole = wholeOf(changed);
  const blended = blendOver(ground, whole, opacity, mode, true, mask, pattern);
  ground.close();
  const there = mixedInto(below, changed, opacity, mask);
  const [canvas, context] = createCanvas(below.width, below.height);
  context.drawImage(blended, 0, 0);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(there, 0, 0);
  blended.close();
  there.close();
  return canvas.transferToImageBitmap();
}

/**
 * `layer` painted onto `below` only where that has something drawn, its
 * alpha kept: a clipped layer on its base (`styleInside`). Blended, it is cut
 * back to it, as a style's overlays are. `layer` is closed.
 */
export function blendInside(
  below: ImageBitmap,
  layer: ImageBitmap,
  opacity: number,
  mode: string,
  mask: OffscreenCanvas | null,
  pattern?: Omit<DissolveAt, 'y'>,
): ImageBitmap {
  const { width, height } = below;
  const isNormal = mode === 'source-over';
  let painted = layer;
  if (mask) {
    painted = keepInside(layer, mask);
    letGoOf(layer);
  }
  if (!isNormal) {
    painted = blendOver(below, painted, opacity, mode, true, null, pattern);
  }
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(isNormal ? below : painted, 0, 0);
  if (isNormal) context.globalAlpha = opacity / 100;
  context.globalCompositeOperation = isNormal
    ? 'source-atop'
    : 'destination-in';
  context.drawImage(isNormal ? painted : below, 0, 0, width, height);
  letGoOf(painted);
  return canvas.transferToImageBitmap();
}

/** A picture's RGBA, drawn at `width` × `height`. */
function pixelsOf(picture: ImageBitmap, width: number, height: number) {
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
}

/**
 * The mask a layer blends through, with its Blend If folded in: where the
 * layer and what is under it are out of range, nothing shows.
 */
export function withBlendIf(
  mask: OffscreenCanvas | null,
  layer: ImageBitmap,
  under: ImageBitmap,
  settings: BlendIf,
): OffscreenCanvas {
  const { width, height } = under;
  const shows = blendIfMask(
    pixelsOf(layer, width, height),
    pixelsOf(under, width, height),
    settings,
  );
  const [canvas, context] = createCanvas(width, height);
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < shows.length; p++) rgba[p * 4 + 3] = shows[p];
  context.putImageData(new ImageData(rgba, width, height), 0, 0);
  if (mask) {
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(mask, 0, 0, width, height);
    context.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

/**
 * A layer's pixels with the colors along its mask's soft edge taken from
 * those fully inside (Decontaminate Colors), `amount` 0–100. A new bitmap;
 * `layer` is left to the caller.
 */
export function decontaminated(
  layer: ImageBitmap,
  mask: OffscreenCanvas,
  amount: number,
): ImageBitmap {
  const { width, height } = layer;
  const context = mask.getContext('2d');
  if (!context) return toBitmap(withPixels(layer, () => {}));
  const shown = context.getImageData(0, 0, width, height).data;
  const alpha = new Uint8ClampedArray(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = shown[p * 4 + 3];
  return toBitmap(
    withPixels(layer, (data) =>
      decontaminate(data, alpha, width, height, amount),
    ),
  );
}
