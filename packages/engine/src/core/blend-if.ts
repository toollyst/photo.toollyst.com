/*
 * Photoshop's Blend If (Blending Options): a layer shows only where its own
 * pixels, and the pixels under it, are in a range of a channel. Each range
 * has a black and a white end, each split to fade in over the gap between
 * its halves. Pure: from RGBA bytes to how much the layer shows (0–255).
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
  let w = 1;
  if (value < black) return 0;
  if (value < blackFull) w = (value - black) / (blackFull - black);
  if (value > white) return 0;
  if (value > whiteFull) w = Math.min(w, (white - value) / (white - whiteFull));
  return w;
}

const channelOf = (
  data: Uint8ClampedArray,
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

/** How much the layer shows at each pixel, one byte a pixel. */
export function blendIfMask(
  layer: Uint8ClampedArray,
  under: Uint8ClampedArray,
  settings: BlendIf,
): Uint8ClampedArray {
  const count = layer.length / 4;
  const out = new Uint8ClampedArray(count);
  const self = !isFullRange(settings.self);
  const below = !isFullRange(settings.under);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    let w = 1;
    if (self)
      w *= rangeWeight(channelOf(layer, i, settings.channel), settings.self);
    if (below)
      w *= rangeWeight(channelOf(under, i, settings.channel), settings.under);
    out[p] = Math.round(w * 255);
  }
  return out;
}
