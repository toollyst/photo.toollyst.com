import type { Stroke } from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';

/*
 * Photoshop's Perspective Warp buttons: Automatically straighten near
 * vertical (or horizontal) line segments. Each edge of the warped planes
 * that runs within STRAIGHT of upright (level) is made so, its two corners
 * meeting halfway; a corner the planes share moves as one.
 */

/** How far from upright or level an edge is still straightened, degrees. */
export const STRAIGHT = 20;

export type StraightenWay = 'vertical' | 'horizontal' | 'both';

const SAME = 1e-6;

/** The warped corners as points (0–1), each plane's four, from `warped` or else the layout. */
function cornersOf(planes: readonly Stroke[], warped: readonly Stroke[]) {
  return planes.map((plane, i) => {
    const from = (warped[i]?.points.length ?? 0) >= 8 ? warped[i] : plane;
    return [0, 1, 2, 3].map((k): [number, number] => [
      from.points[k * 2],
      from.points[k * 2 + 1],
    ]);
  });
}

/**
 * A perspective warp layer's warped planes with their near upright or
 * level edges straightened; null when it isn't one or nothing changes.
 * `aspect` is the picture's width over its height, so angles are seen as
 * on the picture.
 */
export function straightenWarp(
  photo: PhotoDocument,
  stepId: string,
  way: StraightenWay,
  aspect: number,
): Edit<string> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (step?.toolId !== 'layer:perspective-warp') return null;
  const planes = (step.values.planes ?? []) as Stroke[];
  const warped = (step.values.warped ?? []) as Stroke[];
  const quads = planes.filter((plane) => plane.points.length >= 8);
  if (!quads.length) return null;
  const corners = cornersOf(quads, warped);
  const all = corners.flat();
  /** Every corner at the same place as `point`: shared corners move as one. */
  const together = (point: [number, number]) =>
    all.filter(
      ([x, y]) =>
        Math.abs(x - point[0]) < SAME && Math.abs(y - point[1]) < SAME,
    );
  const limit = Math.tan((STRAIGHT * Math.PI) / 180);
  /** One pass over every edge; whether any corner moved. */
  const pass = () => {
    let moved = false;
    for (const quad of corners) {
      for (let k = 0; k < 4; k++) {
        const a = quad[k];
        const b = quad[(k + 1) % 4];
        const dx = (b[0] - a[0]) * aspect;
        const dy = b[1] - a[1];
        if (Math.abs(dx) + Math.abs(dy) < SAME) continue;
        const upright = Math.abs(dx) <= Math.abs(dy) * limit;
        const level = Math.abs(dy) <= Math.abs(dx) * limit;
        const axis =
          upright && way !== 'horizontal'
            ? 0
            : level && way !== 'vertical'
              ? 1
              : null;
        if (axis === null || Math.abs(a[axis] - b[axis]) < SAME) continue;
        const middle = (a[axis] + b[axis]) / 2;
        for (const point of [...together(a), ...together(b)]) {
          point[axis] = middle;
        }
        moved = true;
      }
    }
    return moved;
  };
  // Edges that meet at a corner settle on one line over a few passes.
  const changed = pass();
  for (let more = 0; more < 50 && pass(); more++);
  if (!changed) return null;
  const round = (n: number) => Math.round(n * 10000) / 10000;
  return {
    label: 'Straighten planes',
    steps: photo.steps.map((each) =>
      each.id === stepId
        ? {
            ...each,
            values: {
              ...each.values,
              warped: quads.map(
                (plane, i): Stroke => ({
                  ...plane,
                  points: corners[i].flatMap(([x, y]) => [round(x), round(y)]),
                }),
              ),
            },
          }
        : each,
    ),
    selection: photo.selection,
    result: stepId,
  };
}
