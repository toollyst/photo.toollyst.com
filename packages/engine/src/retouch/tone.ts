/*
 * Dodge, burn and sponge, as the darkroom tools they are named after: dodge
 * lightens, burn darkens, the sponge takes color out or adds it. Dodge and
 * burn work most on the tones asked for (shadows, midtones or highlights),
 * fading out of the others, so lightening shadows leaves the sky alone.
 */

export type ToneMode = 'dodge' | 'burn' | 'desaturate' | 'saturate';
export type ToneRange = 'shadows' | 'midtones' | 'highlights';

/** How much a pixel of brightness `l` (0–1) is in `range`, 0–1. */
export function rangeWeight(range: ToneRange, l: number): number {
  if (range === 'shadows') return (1 - l) * (1 - l);
  if (range === 'highlights') return l * l;
  return 4 * l * (1 - l);
}

/**
 * Applies the tool at `strength` (0–1) to RGBA `data` (levels, 0–255:
 * bytes, or unrounded floats), in place. At full strength, dodge takes
 * the tones in range halfway to white, burn halfway to black, and the
 * sponge all the way to gray or twice as colorful.
 */
export function toneBrush(
  data: Uint8ClampedArray | Float32Array,
  mode: ToneMode,
  range: ToneRange,
  strength: number,
): void {
  const k = Math.max(0, Math.min(1, strength));
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (mode === 'dodge' || mode === 'burn') {
      const amount = 0.5 * k * rangeWeight(range, gray / 255);
      for (let c = 0; c < 3; c++) {
        const v = data[i + c];
        data[i + c] =
          mode === 'dodge' ? v + (255 - v) * amount : v * (1 - amount);
      }
      continue;
    }
    const factor = mode === 'saturate' ? 1 + k : 1 - k;
    data[i] = gray + (r - gray) * factor;
    data[i + 1] = gray + (g - gray) * factor;
    data[i + 2] = gray + (b - gray) * factor;
  }
}
