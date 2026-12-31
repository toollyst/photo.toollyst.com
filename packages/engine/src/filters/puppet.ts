import { type PuppetMode, pinnedPoint } from '../core/place/mls';
import type { Size, Stroke } from '../core/types';
import { fieldSize, type LiquifyField, smoothField } from '../warp/field';

/*
 * Photoshop's Puppet Warp: pins on the picture, some moved, the picture
 * bending with them as little as it can (Schaefer, McPhail and Warren's
 * moving least squares). Rigid keeps every part's shape, turning it only;
 * normal also lets parts grow or shrink; distort lets them shear. Each
 * pixel reads from where the pins, taken back, send it: a field like
 * liquify's, the same at any size. Pure.
 */

export { type PuppetMode, pinnedPoint };

/** A pin: where it was put and where it is now, 0–1 of the picture; one that is turned has a place beside it too, where that was and where it went. */
export type Pin = {
  from: [number, number];
  to: [number, number];
  arm?: { from: [number, number]; to: [number, number] };
};

/**
 * Pins kept as strokes: two points (from, to), or one for a pin that stays;
 * a turned one has the two of the place beside it as well.
 */
export function pinsOf(strokes: readonly Stroke[]): Pin[] {
  return strokes.flatMap(({ points }): Pin[] => {
    const at = (k: number): [number, number] => [points[k], points[k + 1]];
    const pin: Pin = { from: at(0), to: at(points.length >= 4 ? 2 : 0) };
    return points.length >= 8
      ? [{ ...pin, arm: { from: at(4), to: at(6) } }]
      : [pin];
  });
}

/**
 * What `puppetField` works from: the field's size, and the pins in the
 * picture's own proportions (x times its aspect, so a turn stays a turn),
 * `p` where they are and `q` where they were. A turned pin is five: itself
 * and four round it as far off as the place beside it, so all that is
 * between them turns with it, the same to every side. Null when no pin moved.
 */
export function puppetPlan(
  pins: readonly Pin[],
  width: number,
  height: number,
) {
  const still = pins.every(
    ({ from, to, arm }) => !arm && from[0] === to[0] && from[1] === to[1],
  );
  if (still) return null;
  const { width: fw, height: fh } = fieldSize(width, height);
  const aspect = width / height;
  const places = (of: 'from' | 'to') =>
    pins.flatMap(({ arm, ...pin }): [number, number][] => {
      const x = pin[of][0] * aspect;
      const y = pin[of][1];
      if (!arm) return [[x, y]];
      const dx = arm[of][0] * aspect - x;
      const dy = arm[of][1] - y;
      return [
        [x, y],
        [x + dx, y + dy],
        [x - dy, y + dx],
        [x - dx, y - dy],
        [x + dy, y - dx],
      ];
    });
  const p = places('to');
  const q = places('from');
  return { fw, fh, aspect, p, q };
}

/** The place (0–1) whose picture shows at `at` now that the pins are where they are. */
export function puppetSource(
  strokes: readonly Stroke[],
  { width, height }: Size,
  { mode, reach }: { mode: PuppetMode; reach: number },
  at: { x: number; y: number },
): { x: number; y: number } {
  const plan = puppetPlan(pinsOf(strokes), width, height);
  if (!plan) return at;
  const { aspect, p, q } = plan;
  const [x, y] = pinnedPoint([at.x * aspect, at.y], p, q, mode, 1 / reach);
  return { x: x / aspect, y };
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
  {
    reach = 1,
    sharp = false,
    side,
  }: {
    reach?: number;
    /** Worked out every few cells and filled in between: it is as smooth as it is far from bent in a few. */
    sharp?: boolean;
    /** The field's longer side, in cells: fewer for as long as the pins move. */
    side?: number;
  } = {},
): LiquifyField | null {
  const plan = puppetPlan(pins, width, height);
  if (!plan) return null;
  const { fw, fh, aspect, p, q } = plan;
  if (sharp) {
    const at = ({ x, y }: { x: number; y: number }) => {
      const v: [number, number] = [x / height, y / height];
      const [sx, sy] = pinnedPoint(v, p, q, mode, reach);
      return { x: (sx - v[0]) * height, y: (sy - v[1]) * height };
    };
    const whole = { left: 0, top: 0, right: width, bottom: height };
    const pinned = p.map(([x, y]) => ({ x: x * height, y: y * height }));
    return smoothField(width, height, whole, at, { side, sharply: pinned });
  }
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
