import type { Stroke } from '../core/types';
import type { PixelPoint } from './plane';

/*
 * Photoshop's Clone Source panel for the copying retouch layers (clone
 * stamp, healing brush): the source scaled, flipped and turned about its
 * point as it lands where the stroke starts, so a copy can come in bigger,
 * mirrored or at an angle. Pure.
 */

/**
 * Where each picture pixel of a copying stroke reads from, its source
 * transformed (`fromTransform`); null for a stroke without one.
 */
export function cloneSourceMover(
  stroke: Stroke,
  width: number,
  height: number,
): ((point: PixelPoint) => PixelPoint) | null {
  const { from, fromTransform } = stroke;
  if (!from || !fromTransform || stroke.points.length < 2) return null;
  const source = [from.x * width, from.y * height];
  const start = [stroke.points[0] * width, stroke.points[1] * height];
  const sx = fromTransform.width / 100;
  const sy = fromTransform.height / 100;
  const turn = (fromTransform.angle * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // Where it lands is the source scaled, then turned: back is turned back, then unscaled.
  return ([x, y]) => {
    const dx = x - start[0];
    const dy = y - start[1];
    const ux = cos * dx + sin * dy;
    const uy = -sin * dx + cos * dy;
    return [source[0] + ux / sx, source[1] + uy / sy];
  };
}
