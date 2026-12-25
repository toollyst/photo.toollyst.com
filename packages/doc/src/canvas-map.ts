import {
  fitAspect,
  type Homography,
  invertHomography,
  layerSize,
  parseAspect,
  pixelRect,
  type Rect,
  type Size,
  squareToQuad,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { perspectiveCropOf } from './perspective-crop';
import { CROP_TOOL, PERSPECTIVE_CROP_TOOL, TURN_TOOL } from './photo-side';
import { isStepOn } from './read';
import { stepLayers } from './step-layers';

/*
 * Where the canvas steps put the picture they are given: one map in pixels
 * for turns, mirrors, tilts, crops, sizes and straightened corners, so a
 * place of one is known on the other. Maps are 3 × 3, row by row.
 */

/**
 * Whether a step only makes the whole picture larger or smaller, so a
 * share of it is the same share after: an upscale, or a resize that
 * neither cuts nor pads.
 */
export const onlyScales = (step: Step) =>
  step.toolId === 'layer:upscale' ||
  (step.toolId === 'layer:resize' &&
    (stepLayers(step) ?? []).every(
      ({ props }) => props.mode !== 'exact' || props.fill === 'stretch',
    ));

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

const SAME: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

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
  flip: Homography = SAME,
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

/** What one canvas step does to a picture of `size`; null when only drawing it tells. */
function stepMap(
  step: Step,
  size: Size,
): { map: Homography; size: Size } | null {
  const [layer] = stepLayers(step) ?? [];
  const tool = getTool(step.toolId);
  if (!layer || !tool) return { map: SAME, size };
  const values = valuesOf(tool, step);
  if (step.toolId === CROP_TOOL) {
    const { x, y, width, height } = pixelRect(
      fitAspect(values.area as Rect, parseAspect(values.aspect), size),
      size,
    );
    return { map: moved(-x, -y), size: { width, height } };
  }
  const to = layerSize(layer, size);
  if (!to) return null;
  if (onlyScales(step)) {
    return {
      map: scaled(to.width / size.width, to.height / size.height),
      size: to,
    };
  }
  if (step.toolId === TURN_TOOL) {
    const rotate = Number(values.rotate);
    const upright =
      rotate % 180 ? { width: size.height, height: size.width } : size;
    const flip = scaled(values.flipH ? -1 : 1, values.flipV ? -1 : 1);
    return {
      map: mapThrough(
        turned(Number(values.angle), upright, to),
        turned(rotate, size, upright, flip),
      ),
      size: to,
    };
  }
  if (step.toolId === PERSPECTIVE_CROP_TOOL) {
    const own = perspectiveCropOf({ steps: [step], groups: {} });
    const quad = own?.corners.flatMap(({ x, y }) => [
      x * size.width,
      y * size.height,
    ]);
    const from = quad && squareToQuad(quad);
    const map = from && invertHomography(from);
    return map
      ? { map: mapThrough(scaled(to.width, to.height), map), size: to }
      : { map: SAME, size };
  }
  return null;
}

/**
 * What canvas steps do to a picture of `size` they are put on, those that
 * are on, in order: the map of its pixels to the finished canvas's, and
 * how large that is. Null when one of them moves the picture where only
 * drawing tells (a border, a trim, a frame round the subject).
 */
export function canvasMap(
  photo: Steps,
  steps: readonly Step[],
  size: Size,
): { map: Homography; size: Size } | null {
  let all = { map: SAME, size };
  for (const step of steps) {
    if (!isStepOn(photo, step)) continue;
    const next = stepMap(step, all.size);
    if (!next) return null;
    all = { map: mapThrough(next.map, all.map), size: next.size };
  }
  return all;
}
