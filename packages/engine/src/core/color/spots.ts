import { boxMean } from '../pixels/box-blur';
import type { Pixels } from './palette';

/*
 * Lightroom's Visualize Spots: dust on the sensor, specks and blemishes are
 * small changes of lightness in parts that are otherwise even (a sky, a
 * wall, skin). The map shows how far each pixel stands out from what is
 * round it, as Lightroom does (white where even, dark where it stands
 * out; more shows the higher the sensitivity); `findSpots` gives where the
 * small ones in even parts are, to heal. Pure.
 */

/** A spot: its middle (0–1 of the picture), its width (of the shorter side) and how far it stands out (lightness × 100). */
export type Spot = { x: number; y: number; size: number; contrast: number };

/** What is round a pixel is read this far, of the shorter side (and at least in pixels). */
const AROUND = 0.015;
const AROUND_LEAST = 3;
/** The widest a spot is, of the shorter side (and at least in pixels). */
const WIDEST = 0.03;
const WIDEST_LEAST = 3;
/** How busy what is round a spot may be, of the step it stands out by. */
const EVEN = 0.35;

/** The lightness step (0–1) a pixel stands out by to show, at a sensitivity 0–100. */
export const spotStep = (sensitivity: number) =>
  0.015 + 0.12 * (1 - Math.min(100, Math.max(0, sensitivity)) / 100);

/** Each pixel's lightness less the mean of what is round it, and that reach: what a map of any sensitivity is made of. */
export function spotDetail({ width, height, data }: Pixels) {
  const n = width * height;
  const light = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    light[p] =
      (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
  }
  const reach = Math.max(
    AROUND_LEAST,
    Math.round(Math.min(width, height) * AROUND),
  );
  const round = light.slice();
  boxMean(round, width, height, reach);
  const detail = new Float32Array(n);
  for (let p = 0; p < n; p++) detail[p] = light[p] - round[p];
  return { detail, reach };
}

/**
 * Lightroom's Visualize Spots view: white where the picture is even, darker
 * the more a pixel stands out from what is round it; black at the step a
 * sensitivity (0–100) finds.
 */
export function spotMap(pixels: Pixels, sensitivity = 50): Pixels {
  const { width, height } = pixels;
  const data = spotShades(spotDetail(pixels).detail, sensitivity);
  return { width, height, data };
}

/** The view of pixels that stand out so (`spotDetail`), RGBA. */
export function spotShades(
  detail: Float32Array,
  sensitivity: number,
): Uint8ClampedArray<ArrayBuffer> {
  const step = spotStep(sensitivity);
  const data = new Uint8ClampedArray(detail.length * 4);
  for (let p = 0; p < detail.length; p++) {
    const shade = 255 * (1 - Math.min(1, Math.abs(detail[p]) / step));
    data[p * 4] = shade;
    data[p * 4 + 1] = shade;
    data[p * 4 + 2] = shade;
    data[p * 4 + 3] = 255;
  }
  return data;
}

/**
 * The spots of a picture: small parts lighter or darker than what is round
 * them by the step a sensitivity (0–100) finds, in parts that are
 * otherwise even, the most standing out first (`most` of them).
 */
export function findSpots(
  pixels: Pixels,
  { sensitivity = 50, most = 20 }: { sensitivity?: number; most?: number } = {},
): Spot[] {
  const { width, height } = pixels;
  const short = Math.min(width, height);
  if (short < 8) return [];
  const { detail, reach } = spotDetail(pixels);
  const step = spotStep(sensitivity);
  // How busy what is round each pixel is: the mean of how far each stands out.
  const busy = new Float32Array(detail.length);
  for (let p = 0; p < detail.length; p++) busy[p] = Math.abs(detail[p]);
  boxMean(busy, width, height, reach);
  const box = (reach * 2 + 1) ** 2;
  const widest = Math.max(WIDEST_LEAST, Math.round(short * WIDEST));
  const seen = new Uint8Array(detail.length);
  const spots: (Spot & { weight: number })[] = [];
  const queue: number[] = [];
  for (let start = 0; start < detail.length; start++) {
    if (seen[start] || Math.abs(detail[start]) < step) continue;
    // The part round it that stands out the same way.
    const sign = Math.sign(detail[start]);
    seen[start] = 1;
    queue.length = 0;
    queue.push(start);
    let left = width;
    let right = 0;
    let top = height;
    let bottom = 0;
    let sumX = 0;
    let sumY = 0;
    let sum = 0;
    for (let k = 0; k < queue.length; k++) {
      const p = queue[k];
      const x = p % width;
      const y = (p - x) / width;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      sumX += x;
      sumY += y;
      sum += Math.abs(detail[p]);
      for (const q of [
        x > 0 ? p - 1 : -1,
        x < width - 1 ? p + 1 : -1,
        y > 0 ? p - width : -1,
        y < height - 1 ? p + width : -1,
      ]) {
        if (q < 0 || seen[q]) continue;
        if (Math.sign(detail[q]) !== sign || Math.abs(detail[q]) < step) {
          continue;
        }
        seen[q] = 1;
        queue.push(q);
      }
    }
    const across = right - left + 1;
    const down = bottom - top + 1;
    if (across > widest || down > widest) continue;
    const cx = sumX / queue.length;
    const cy = sumY / queue.length;
    // Every way round it the picture is even: not a part of something
    // busy, nor at the edge of something busy. Its own standing out is
    // taken off what each side reads.
    const own = sum / box;
    let busiest = 0;
    for (const [dx, dy] of [
      [-reach, -reach],
      [reach, -reach],
      [-reach, reach],
      [reach, reach],
    ]) {
      const x = Math.min(width - 1, Math.max(0, Math.round(cx) + dx));
      const y = Math.min(height - 1, Math.max(0, Math.round(cy) + dy));
      busiest = Math.max(busiest, busy[y * width + x] - own);
    }
    if (busiest > step * EVEN) continue;
    const contrast = sum / queue.length;
    spots.push({
      x: Math.round(((cx + 0.5) / width) * 1e4) / 1e4,
      y: Math.round(((cy + 0.5) / height) * 1e4) / 1e4,
      size: Math.round((Math.max(across, down) / short) * 1e4) / 1e4,
      contrast: Math.round(contrast * 100),
      weight: contrast * queue.length,
    });
  }
  return spots
    .sort((a, b) => b.weight - a.weight)
    .slice(0, most)
    .map(({ weight: _, ...spot }) => spot);
}
