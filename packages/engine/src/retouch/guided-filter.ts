import { boxMean } from '../core/pixels/box-blur';

/*
 * The guided filter (He, Sun and Tang): an edge-keeping smoothing that
 * works out, in each box round a pixel, the straight line from the guide to
 * the input, and averages those lines. Where the guide is flat (its spread
 * in the box well under `eps`) the input becomes the box's mean; where the
 * guide has an edge the input follows it, so the edge stays sharp. One gray
 * guide for every channel: the channels keep their edges in the same place,
 * and color that the guide does not show (a red patch on even skin) is
 * smoothed away. Plain arithmetic on floats, no canvas.
 */

/**
 * The `planes` (each `width` × `height` floats) filtered with `guide` (the
 * same size), in boxes `radius` cells round; `eps` is the spread, in the
 * guide's units squared, below which differences are smoothed away (one
 * for every plane, or each plane its own).
 */
export function guidedFilter(
  guide: Float32Array,
  planes: readonly Float32Array[],
  width: number,
  height: number,
  radius: number,
  eps: number | readonly number[],
): Float32Array[] {
  const epsOf = (p: number) => (typeof eps === 'number' ? eps : eps[p]);
  const count = width * height;
  const c = planes.length;
  // Means of the guide, its square, each plane and guide × plane, in one go.
  // A plane that is its own guide has them already: they are the guide's.
  const own = c === 1 && planes[0] === guide ? 0 : 2;
  const k = own + 2 * c;
  const sums = new Float32Array(count * k);
  for (let i = 0; i < count; i++) {
    const g = guide[i];
    const at = i * k;
    sums[at] = g;
    sums[at + 1] = g * g;
    for (let p = 0; p < c; p++) {
      const v = planes[p][i];
      sums[at + own + p] = v;
      sums[at + own + c + p] = g * v;
    }
  }
  boxMean(sums, width, height, radius, k);
  // Each box's line, a × guide + b, per plane; then their means.
  const lines = new Float32Array(count * 2 * c);
  for (let i = 0; i < count; i++) {
    const at = i * k;
    const mean = sums[at];
    const spread = sums[at + 1] - mean * mean;
    for (let p = 0; p < c; p++) {
      const meanP = sums[at + own + p];
      const a = (sums[at + own + c + p] - mean * meanP) / (spread + epsOf(p));
      lines[i * 2 * c + p] = a;
      lines[i * 2 * c + c + p] = meanP - a * mean;
    }
  }
  boxMean(lines, width, height, radius, 2 * c);
  return planes.map((_, p) => {
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      out[i] = lines[i * 2 * c + p] * guide[i] + lines[i * 2 * c + c + p];
    }
    return out;
  });
}
