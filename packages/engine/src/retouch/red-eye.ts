import { boxBlur } from '../core/box-blur';

/*
 * Photoshop's Red Eye tool: the red a flash leaves in pupils, found as
 * round red spots in an area (a face, or both eyes) and turned back to a
 * dark pupil, its highlight kept. Each spot is a joined patch of strongly
 * red pixels about as wide as tall that fills most of its box; it is
 * grown by `pupil` and its red taken down to the green and blue there,
 * then darkened by `darken`. Straight RGBA bytes, changed in place. Pure.
 */

export type RedEyeSettings = {
  /** 1–100: how far past the red spot the fix reaches, % of its size. */
  pupil: number;
  /** 0–100: how dark the pupil turns. */
  darken: number;
};

/** How red a pixel is, 0–1: red well over green and blue, and bright enough to be a flash. */
function redness(r: number, g: number, b: number): number {
  const rest = (g + b) / 2;
  if (r < 70 || r < rest * 1.6) return 0;
  return Math.min(1, (r - rest) / Math.max(1, r) / 0.6);
}

type Box = { x: number; y: number; width: number; height: number };

/** Fixes the red eyes in `area` (pixels); how many it found. */
export function fixRedEye(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  area: Box,
  { pupil, darken }: RedEyeSettings,
): number {
  const x0 = Math.max(0, Math.floor(area.x));
  const y0 = Math.max(0, Math.floor(area.y));
  const x1 = Math.min(width, Math.ceil(area.x + area.width));
  const y1 = Math.min(height, Math.ceil(area.y + area.height));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 2 || h < 2) return 0;
  const red = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y + y0) * width + x + x0) * 4;
      red[y * w + x] = redness(data[p], data[p + 1], data[p + 2]);
    }
  }
  // Joined patches of red, kept when round and solid enough to be a pupil.
  const label = new Int32Array(w * h).fill(-1);
  const keep = new Float32Array(w * h);
  const stack: number[] = [];
  let found = 0;
  const shortSide = Math.min(width, height);
  for (let start = 0; start < w * h; start++) {
    if (red[start] < 0.35 || label[start] >= 0) continue;
    const patch: number[] = [];
    label[start] = start;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop() as number;
      patch.push(p);
      const px = p % w;
      const py = (p - px) / w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (label[q] >= 0 || red[q] < 0.2) continue;
        label[q] = start;
        stack.push(q);
      }
    }
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    for (const p of patch) {
      const px = p % w;
      const py = (p - px) / w;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const round = Math.max(bw, bh) / Math.min(bw, bh) <= 2;
    const solid = patch.length / (bw * bh) >= 0.45;
    // A pupil is small next to the picture, and more than a speck.
    const sized = patch.length >= 6 && Math.max(bw, bh) <= shortSide * 0.12;
    if (!round || !solid || !sized) continue;
    found++;
    for (const p of patch) keep[p] = Math.max(red[p], 0.6);
    // Grown to the pupil's soft edge.
    const grow = Math.max(1, (Math.max(bw, bh) * pupil) / 100 / 2);
    const cx = minX + bw / 2;
    const cy = minY + bh / 2;
    const reach = Math.max(bw, bh) / 2 + grow;
    for (
      let y = Math.max(0, Math.floor(cy - reach));
      y < Math.min(h, Math.ceil(cy + reach));
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(cx - reach));
        x < Math.min(w, Math.ceil(cx + reach));
        x++
      ) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > reach) continue;
        const q = y * w + x;
        keep[q] = Math.max(keep[q], red[q] * Math.min(1, (reach - d) / grow));
      }
    }
  }
  if (!found) return 0;
  // A soft edge, never into what isn't red (the glint stays white).
  const soft = Float32Array.from(keep);
  boxBlur(soft, w, h, 0.7, 1);
  const dark = 1 - (darken / 100) * 0.8;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = y * w + x;
      const m =
        Math.min(1, Math.max(keep[q], soft[q])) * Math.min(1, red[q] / 0.15);
      if (m <= 0.01) continue;
      const p = ((y + y0) * width + x + x0) * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      // The pupil's own light: green and blue, the red taken down to them.
      const rest = ((g + b) / 2) * dark;
      data[p] = r + (rest - r) * m;
      data[p + 1] = g + (g * dark - g) * m;
      data[p + 2] = b + (b * dark - b) * m;
    }
  }
  return found;
}
