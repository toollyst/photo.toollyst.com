import {
  type Homography,
  invertHomography,
  squareToQuad,
} from '../core/place/placement';
import type { LayerData, Size } from '../core/types';
import { quadOf } from '../filters/perspective';
import { normalizeProps, type PropsOf } from '../schema';
import { crop, cropRect } from './crop/spec';
import { layerSchema } from './define';
import { layerSize } from './index';
import { perspectiveCrop } from './perspective-crop/spec';
import { transform, turnedSize } from './transform/spec';

/*
 * Where a canvas layer puts the picture it is given: one map in pixels for
 * turns, mirrors, tilts, crops, sizes and straightened corners, so a place
 * of one is known on the other. Maps are 3 × 3, row by row.
 */

export const SAME_PLACE: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** `b` first, then `a`. */
export function mapThrough(a: Homography, b: Homography): Homography {
  const out = new Array<number>(9).fill(0);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      for (let k = 0; k < 3; k++) {
        out[row * 3 + column] += a[row * 3 + k] * b[k * 3 + column];
      }
    }
  }
  return out;
}

const moved = (x: number, y: number): Homography => [1, 0, x, 0, 1, y, 0, 0, 1];
const scaled = (x: number, y: number): Homography => [
  x,
  0,
  0,
  0,
  y,
  0,
  0,
  0,
  1,
];

/** Turned round the middle of `from` into the middle of `to`, `flip` first. */
function turned(
  degrees: number,
  from: Size,
  to: Size,
  flip: Homography = SAME_PLACE,
): Homography {
  const angle = (degrees * Math.PI) / 180;
  // Whole quarters are whole: no pixel off by rounding.
  const quarter = degrees % 90 === 0;
  const cos = quarter ? Math.round(Math.cos(angle)) : Math.cos(angle);
  const sin = quarter ? Math.round(Math.sin(angle)) : Math.sin(angle);
  return mapThrough(
    mapThrough(moved(to.width / 2, to.height / 2), [
      cos,
      -sin,
      0,
      sin,
      cos,
      0,
      0,
      0,
      1,
    ]),
    mapThrough(flip, moved(-from.width / 2, -from.height / 2)),
  );
}

/**
 * Whether a layer only makes the whole picture larger or smaller, so a
 * share of it is the same share after: an upscale, or a resize that
 * neither cuts nor pads.
 */
export const isOnlySize = ({
  kind,
  props,
}: Pick<LayerData, 'kind' | 'props'>) =>
  kind === 'upscale' ||
  (kind === 'resize' && (props.mode !== 'exact' || props.fill === 'stretch'));

/** What a canvas layer does to a picture of `size`; null when only drawing it tells. */
export function canvasMapOf(
  layer: Pick<LayerData, 'kind' | 'props'>,
  size: Size,
): { map: Homography; size: Size } | null {
  if (layer.kind === 'crop') {
    const values = normalizeProps(layerSchema(crop), layer.props) as PropsOf<
      typeof crop.props
    >;
    const { x, y, width, height } = cropRect(size, values);
    return { map: moved(-x, -y), size: { width, height } };
  }
  const to = layerSize(layer, size);
  if (!to) return null;
  if (isOnlySize(layer)) {
    return {
      map: scaled(to.width / size.width, to.height / size.height),
      size: to,
    };
  }
  if (layer.kind === 'transform') {
    const values = normalizeProps(
      layerSchema(transform),
      layer.props,
    ) as PropsOf<typeof transform.props>;
    const rotate = Number(values.rotate);
    const upright = turnedSize(size, rotate);
    const flip = scaled(values.flipH ? -1 : 1, values.flipV ? -1 : 1);
    return {
      map: mapThrough(
        turned(values.angle, upright, to),
        turned(rotate, size, upright, flip),
      ),
      size: to,
    };
  }
  if (layer.kind === 'perspective-crop') {
    const { top, bottom } = normalizeProps(
      layerSchema(perspectiveCrop),
      layer.props,
    ) as PropsOf<typeof perspectiveCrop.props>;
    const from = squareToQuad(
      quadOf(top, bottom, size.width, size.height).flat(),
    );
    const map = from && invertHomography(from);
    return map
      ? { map: mapThrough(scaled(to.width, to.height), map), size: to }
      : { map: SAME_PLACE, size };
  }
  return null;
}
