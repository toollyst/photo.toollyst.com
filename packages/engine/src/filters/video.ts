/*
 * Photoshop's Filter › Video: De-Interlace, which drops a video still's
 * odd or even lines (the other field, caught a moment apart) and fills
 * them from the lines kept, and NTSC Colors, which holds colors to what
 * an NTSC broadcast can carry. Pure, on RGBA bytes.
 */

export const DEINTERLACE_FIELDS = ['odd', 'even'] as const;
export const DEINTERLACE_FILLS = ['duplication', 'interpolation'] as const;

/**
 * Drops the `field` lines (odd: the 1st, 3rd …; even: the 2nd, 4th …) and
 * makes them again by repeating the line above (`duplication`, the one
 * below for the first) or as the mean of the lines either side.
 */
export function deinterlace(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  field: (typeof DEINTERLACE_FIELDS)[number],
  fill: (typeof DEINTERLACE_FILLS)[number],
): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(data);
  const row = width * 4;
  // Lines counted from 1: odd lines are rows 0, 2 …
  const first = field === 'odd' ? 0 : 1;
  for (let y = first; y < height; y += 2) {
    const above = y - 1 >= 0 ? y - 1 : y + 1;
    const below = y + 1 < height ? y + 1 : y - 1;
    if (above < 0 || above >= height) continue;
    for (let i = 0; i < row; i++) {
      out[y * row + i] =
        fill === 'duplication'
          ? data[above * row + i]
          : (data[above * row + i] + data[below * row + i] + 1) >> 1;
    }
  }
  return out;
}

/** The highest and lowest composite signal NTSC carries (Y ± chroma, 0–1 of white). */
const NTSC_HIGH = 1.1;
const NTSC_LOW = -0.2;

/**
 * Holds each pixel's chroma to what NTSC carries: in YIQ, where the
 * brightness plus or minus the chroma would pass the signal's limits, the
 * chroma shrinks (its hue and brightness stay).
 */
export function ntscColors(data: Uint8ClampedArray): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(data);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const ci = 0.596 * r - 0.274 * g - 0.322 * b;
    const cq = 0.211 * r - 0.523 * g + 0.312 * b;
    const chroma = Math.hypot(ci, cq);
    const room = Math.min(NTSC_HIGH - y, y - NTSC_LOW);
    if (chroma <= room || chroma <= 0) continue;
    const k = Math.max(0, room) / chroma;
    const i2 = ci * k;
    const q2 = cq * k;
    out[i] = Math.round((y + 0.956 * i2 + 0.621 * q2) * 255);
    out[i + 1] = Math.round((y - 0.272 * i2 - 0.647 * q2) * 255);
    out[i + 2] = Math.round((y - 1.106 * i2 + 1.703 * q2) * 255);
  }
  return out;
}
