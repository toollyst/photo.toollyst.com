import { ditherThreshold } from '../../codecs/dither';
import { type GradientStop, paintAt, paintStopValues } from './paint-geometry';

/*
 * A gradient in 8 bits with no bands, where the canvas has no paint of its
 * own for it (its linear and radial ones have none): the color worked out in
 * floats, and every level between two that 8 bits have mixed of the two,
 * pixel by pixel, by the same threshold a float picture is made 8 bits with
 * (`codecs/dither.ts`). Pure.
 */

/** So many places along a gradient have their color worked out: finer than a level of any two colors. */
const PLACES = 4096;

const placeOf = (t: number) =>
  t <= 0 ? 0 : t >= 1 ? PLACES : Math.floor(t * PLACES + 0.5);

/** The gradient's straight color and how much of it shows (0–1) at every place. */
function tableOf(stops: readonly GradientStop[]): Float32Array {
  const values = paintStopValues(stops);
  const table = new Float32Array((PLACES + 1) * 4);
  for (let i = 0; i <= PLACES; i++) {
    table.set(paintAt(values, i / PLACES), i * 4);
  }
  return table;
}

/**
 * Paints a gradient over clear RGBA bytes, `at` telling how far along it
 * (0–1) a pixel's middle is. A canvas keeps a color times how much of it
 * shows in 8 bits, so that is what is mixed of two levels, and what is
 * written the straight color that comes to just that.
 */
export function paintSmooth(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  at: (x: number, y: number) => number,
  stops: readonly GradientStop[],
) {
  const table = tableOf(stops);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const from = placeOf(at(x + 0.5, y + 0.5)) * 4;
      const t = ditherThreshold(x, y);
      const a = table[from + 3];
      const shown = Math.floor(a * 255 + t);
      if (shown <= 0) continue;
      const back = 255 / shown;
      for (let c = 0; c < 3; c++) {
        data[i + c] = Math.floor(table[from + c] * a * 255 + t) * back;
      }
      data[i + 3] = shown;
    }
  }
}

/** Each pixel of straight RGBA bytes as the gradient's color at how light it is (`lightOf`, 0–1); how much of it shows stays. */
export function mapSmooth(
  data: Uint8ClampedArray,
  width: number,
  lightOf: (r: number, g: number, b: number) => number,
  stops: readonly GradientStop[],
) {
  const table = tableOf(stops);
  for (let i = 0, x = 0, y = 0; i < data.length; i += 4) {
    const from = placeOf(lightOf(data[i], data[i + 1], data[i + 2])) * 4;
    const t = ditherThreshold(x, y);
    for (let c = 0; c < 3; c++) {
      data[i + c] = Math.floor(table[from + c] * 255 + t);
    }
    if (++x === width) {
      x = 0;
      y++;
    }
  }
}
