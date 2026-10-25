// Illustrator's Repeat: copies of artwork around a circle, in a grid, or
// mirrored across a line, as the affine maps each copy is drawn through
// (the first is the artwork where it is). Pure: the worker draws with them.

import {
  type Affine,
  applyAffine,
  IDENTITY_AFFINE,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  translateAffine,
} from './affine';
import type { Size } from './types';

export const REPEAT_MODES = ['radial', 'grid', 'mirror'] as const;
export type RepeatMode = (typeof REPEAT_MODES)[number];

export type RepeatSettings = {
  mode: RepeatMode;
  /** Radial: how many copies around, the artwork one of them. */
  count: number;
  /** Radial and mirror: the center, or a point on the axis, % of the picture. */
  x: number;
  y: number;
  /** Radial: copies turn as they go round; off, they keep upright. */
  turn: boolean;
  /** Grid: copies across and down, the artwork the first. */
  columns: number;
  rows: number;
  /** Grid: room between copies, % of the picture's shorter side (below 0 overlaps). */
  gapX: number;
  gapY: number;
  /** Grid: every other row (or column) moved half a step along, as bricks. */
  stagger: 'none' | 'rows' | 'columns';
  /** Mirror: the axis's angle, degrees from across (90 is upright). */
  axis: number;
};

/**
 * The most copies drawn at once: every copy the settings can ask for (a
 * 50 × 50 grid; around a circle, 100, Illustrator's most), so none is
 * ever left out (was 400, which cut a grid past 20 × 20).
 */
export const MAX_COPIES = 50 * 50;

/** The artwork's box, in pixels. */
export type Box = { x: number; y: number; width: number; height: number };

/**
 * Each copy's map, in pixels of a `size` picture, for artwork drawn within
 * `box`. The artwork itself first.
 */
export function repeatMaps(
  settings: RepeatSettings,
  size: Size,
  box: Box,
): Affine[] {
  const cx = (settings.x / 100) * size.width;
  const cy = (settings.y / 100) * size.height;
  if (settings.mode === 'mirror') {
    // A reflection across the line through (cx, cy) at `axis`.
    const flip = [
      translateAffine(cx, cy),
      rotateAffine(settings.axis),
      scaleAffine(1, -1),
      rotateAffine(-settings.axis),
      translateAffine(-cx, -cy),
    ].reduce(multiplyAffine);
    return [IDENTITY_AFFINE, flip];
  }
  if (settings.mode === 'radial') {
    const count = Math.max(1, Math.min(MAX_COPIES, Math.round(settings.count)));
    const middle: [number, number] = [
      box.x + box.width / 2,
      box.y + box.height / 2,
    ];
    return Array.from({ length: count }, (_, i) => {
      const turn = rotateAffine((360 * i) / count, cx, cy);
      if (settings.turn) return turn;
      // Upright: only where the artwork's middle goes.
      const [tx, ty] = applyAffine(turn, ...middle);
      return translateAffine(tx - middle[0], ty - middle[1]);
    });
  }
  const unit = Math.min(size.width, size.height) / 100;
  const stepX = box.width + settings.gapX * unit;
  const stepY = box.height + settings.gapY * unit;
  const columns = Math.max(1, Math.round(settings.columns));
  const rows = Math.max(
    1,
    Math.min(Math.round(settings.rows), Math.floor(MAX_COPIES / columns)),
  );
  const maps: Affine[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const shiftX = settings.stagger === 'rows' && row % 2 ? stepX / 2 : 0;
      const shiftY =
        settings.stagger === 'columns' && column % 2 ? stepY / 2 : 0;
      maps.push(translateAffine(column * stepX + shiftX, row * stepY + shiftY));
    }
  }
  return maps;
}
