/** Pixels per level (0–255) of each channel. Fully transparent pixels don't count. */
export type ChannelCounts = {
  red: Uint32Array;
  green: Uint32Array;
  blue: Uint32Array;
};

export function countChannels(data: Uint8ClampedArray): ChannelCounts {
  const red = new Uint32Array(256);
  const green = new Uint32Array(256);
  const blue = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    red[data[i]]++;
    green[data[i + 1]]++;
    blue[data[i + 2]]++;
  }
  return { red, green, blue };
}

/** Height of the histogram's drawing, in its own units; 256 wide. */
export const HISTOGRAM_HEIGHT = 100;

/**
 * An SVG area path per channel, all on one scale. The scale ignores pure
 * black and pure white, whose spikes would flatten everything else.
 */
export function channelPaths(counts: ChannelCounts) {
  const channels = [counts.red, counts.green, counts.blue];
  let peak = 0;
  for (const bins of channels) {
    for (let v = 1; v < 255; v++) peak = Math.max(peak, bins[v]);
  }
  if (!peak) {
    for (const bins of channels) peak = Math.max(peak, bins[0], bins[255]);
  }
  const path = (bins: Uint32Array) => {
    let d = `M0 ${HISTOGRAM_HEIGHT}`;
    for (let v = 0; v < 256; v++) {
      const height = peak ? Math.min(1, bins[v] / peak) * HISTOGRAM_HEIGHT : 0;
      d += `L${v} ${(HISTOGRAM_HEIGHT - height).toFixed(1)}`;
    }
    return `${d}L255 ${HISTOGRAM_HEIGHT}Z`;
  };
  return {
    red: path(counts.red),
    green: path(counts.green),
    blue: path(counts.blue),
  };
}
