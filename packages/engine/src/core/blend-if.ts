/*
 * Photoshop's Blend If (Blending Options): a layer shows only where its own
 * pixels, and the pixels under it, are in a range of a channel. Each range
 * has a black and a white end, each split to fade in over the gap between
 * its halves. Pure: from RGBA bytes to how much the layer shows (0–255).
 *
 * Past 0–255 (floats; RT-122, after the user's decisions of 2026-10-23:
 * values past white are kept, and a slider at its far end means no
 * limit): a white end with both its points at 255 is open above, so a
 * value past white counts as inside it; a black end with both its points
 * at 0 is open below, so a value under 0 counts as inside it. An end with
 * a point moved in keeps its limit: a fade out to 255 (or in from 0) runs
 * on past it, so nothing past it shows and the weight never jumps there.
 * The GPU (`render/gpu/blend-if.ts`) has the same rule.
 */

export const BLEND_IF_CHANNELS = ['gray', 'red', 'green', 'blue'] as const;
export type BlendIfChannel = (typeof BLEND_IF_CHANNELS)[number];

/** A range: hidden below `black`, fading in to `blackSplit`, fading out from `whiteSplit` to `white`, hidden above. */
export type BlendIfRange = {
  black: number;
  blackSplit: number;
  whiteSplit: number;
  white: number;
};

export type BlendIf = {
  channel: BlendIfChannel;
  self: BlendIfRange;
  under: BlendIfRange;
};

export const FULL_RANGE: BlendIfRange = {
  black: 0,
  blackSplit: 0,
  whiteSplit: 255,
  white: 255,
};

export const isFullRange = (range: BlendIfRange) =>
  range.black <= 0 &&
  range.blackSplit <= 0 &&
  range.whiteSplit >= 255 &&
  range.white >= 255;

/** How much (0–1) a value is let through by a range. */
export function rangeWeight(value: number, range: BlendIfRange): number {
  const black = Math.min(range.black, range.blackSplit);
  const blackFull = Math.max(range.black, range.blackSplit);
  const whiteFull = Math.min(range.white, range.whiteSplit);
  const white = Math.max(range.white, range.whiteSplit);
  // An end with both points at the far end is open past it; a split one
  // fades on past it (below).
  if (value > 255 && whiteFull >= 255) return 1;
  if (value < 0 && blackFull <= 0) return 1;
  let w = 1;
  if (value < black) return 0;
  if (value < blackFull) w = (value - black) / (blackFull - black);
  if (value > white) return 0;
  if (value > whiteFull) w = Math.min(w, (white - value) / (white - whiteFull));
  return w;
}

const channelOf = (
  data: ArrayLike<number>,
  i: number,
  channel: BlendIfChannel,
) =>
  channel === 'red'
    ? data[i]
    : channel === 'green'
      ? data[i + 1]
      : channel === 'blue'
        ? data[i + 2]
        : 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

/**
 * How much (0–1) the layer shows where its pixel and the one under it
 * start at `i` (RGBA, in levels: bytes, or floats × 255 unrounded).
 */
export function blendIfWeight(
  layer: ArrayLike<number>,
  under: ArrayLike<number>,
  i: number,
  settings: BlendIf,
): number {
  let w = 1;
  if (!isFullRange(settings.self))
    w *= rangeWeight(channelOf(layer, i, settings.channel), settings.self);
  if (!isFullRange(settings.under))
    w *= rangeWeight(channelOf(under, i, settings.channel), settings.under);
  return w;
}

/** How much the layer shows at each pixel, one byte a pixel. */
export function blendIfMask(
  layer: Uint8ClampedArray,
  under: Uint8ClampedArray,
  settings: BlendIf,
): Uint8ClampedArray {
  const count = layer.length / 4;
  const out = new Uint8ClampedArray(count);
  for (let p = 0; p < count; p++) {
    out[p] = Math.round(blendIfWeight(layer, under, p * 4, settings) * 255);
  }
  return out;
}
