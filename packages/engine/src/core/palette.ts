// A picture's main colors: what the agents' `check` reports and the colors
// the text bar offers from the photo. A pure function over RGBA bytes, so it
// runs on any thread and in tests.

/** A picture's pixels: RGBA, row by row. */
export type Pixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
};

/** One main color: `#rrggbb` and its share of the visible pixels, 0–1. */
export type PaletteColor = { color: string; share: number };

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');

/**
 * The main colors of the visible pixels, most first: up to `count` of them,
 * each at least 2% of the picture. Near colors count as one (16 levels a
 * channel), given as their average.
 */
export function palette(pixels: Pixels, count = 5): PaletteColor[] {
  const { data } = pixels;
  const buckets = new Map<number, [number, number, number, number]>();
  let seen = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key =
      ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const bucket = buckets.get(key) ?? [0, 0, 0, 0];
    bucket[0] += data[i];
    bucket[1] += data[i + 1];
    bucket[2] += data[i + 2];
    bucket[3] += 1;
    buckets.set(key, bucket);
    seen += 1;
  }
  if (!seen) return [];
  return [...buckets.values()]
    .sort((a, b) => b[3] - a[3])
    .filter(([, , , n]) => n / seen >= 0.02)
    .slice(0, count)
    .map(([r, g, b, n]) => ({
      color: `#${hex(r / n)}${hex(g / n)}${hex(b / n)}`,
      share: n / seen,
    }));
}
