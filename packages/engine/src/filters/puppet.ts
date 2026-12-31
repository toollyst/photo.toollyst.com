import { type PuppetMode, pinnedPoint } from '../core/place/mls';
import type { Stroke } from '../core/types';
import { fieldSize, type LiquifyField } from '../render/strokes/liquify';

/*
 * Photoshop's Puppet Warp: pins on the picture, some moved, the picture
 * bending with them as little as it can (Schaefer, McPhail and Warren's
 * moving least squares). Rigid keeps every part's shape, turning it only;
 * normal also lets parts grow or shrink; distort lets them shear. Each
 * pixel reads from where the pins, taken back, send it: a field like
 * liquify's, the same at any size. Pure.
 */

export { type PuppetMode, pinnedPoint };

/** A pin: where it was put and where it is now, 0–1 of the picture. */
export type Pin = { from: [number, number]; to: [number, number] };

/** Pins kept as strokes: two points (from, to), or one for a pin that stays. */
export function pinsOf(strokes: readonly Stroke[]): Pin[] {
  return strokes.map(({ points }) => ({
    from: [points[0], points[1]],
    to: points.length >= 4 ? [points[2], points[3]] : [points[0], points[1]],
  }));
}

/**
 * What `puppetField` works from: the field's size, and the pins in the
 * picture's own proportions (x times its aspect, so a turn stays a turn),
 * `p` where they are and `q` where they were. Null when no pin moved.
 */
export function puppetPlan(
  pins: readonly Pin[],
  width: number,
  height: number,
) {
  if (!pins.some(({ from, to }) => from[0] !== to[0] || from[1] !== to[1])) {
    return null;
  }
  const { width: fw, height: fh } = fieldSize(width, height);
  const aspect = width / height;
  const p = pins.map(({ to }): [number, number] => [to[0] * aspect, to[1]]);
  const q = pins.map(({ from }): [number, number] => [
    from[0] * aspect,
    from[1],
  ]);
  return { fw, fh, aspect, p, q };
}

/**
 * The field the pins make on a `width` × `height` picture: how far each
 * spot reads from, in the field's cells. Null when no pin moved.
 */
export function puppetField(
  pins: readonly Pin[],
  width: number,
  height: number,
  mode: PuppetMode,
  reach = 1,
): LiquifyField | null {
  const plan = puppetPlan(pins, width, height);
  if (!plan) return null;
  const { fw, fh, aspect, p, q } = plan;
  const dx = new Float32Array(fw * fh);
  const dy = new Float32Array(fw * fh);
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const v: [number, number] = [((x + 0.5) / fw) * aspect, (y + 0.5) / fh];
      const [sx, sy] = pinnedPoint(v, p, q, mode, reach);
      dx[y * fw + x] = ((sx - v[0]) / aspect) * fw;
      dy[y * fw + x] = (sy - v[1]) * fh;
    }
  }
  return { width: fw, height: fh, dx, dy, touched: [0, 0, fw - 1, fh - 1] };
}
