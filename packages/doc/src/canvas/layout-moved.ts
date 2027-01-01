import { type Affine, applyAffine, type Size } from '@photo/engine';

import type { DocumentLayout } from '../document';

/*
 * What a layout holds in the canvas's pixels (guides, where the rulers'
 * zero is, the slices' boxes, the counts, the
 * color samples, the perspective grid, the horizon, the bleed, the middle of
 * a kept view),
 * gone where the picture under it went: the canvas grew, was cropped,
 * turned, mirrored or scaled. The grid's spacing is a measure of its own and
 * stays; so does what was recorded.
 */

/** A pixel place to a thousandth, as guides are kept. */
const tidy = (n: number) => Math.round(n * 1000) / 1000 + 0;

type XY = { x: number; y: number };

/** Which way a line runs (radians) as a guide has it: degrees over −90, up to 90. */
export function slantAngle(turn: number): number {
  const angle = tidy(((turn * 180) / Math.PI) % 180);
  return angle > 90
    ? tidy(angle - 180)
    : angle <= -90
      ? tidy(angle + 180)
      : angle;
}

/** The parts of a layout that say where something is. */
const PLACED = [
  'guides',
  'slants',
  'zero',
  'slices',
  'counts',
  'samples',
  'perspective',
  'ground',
  'bleed',
  'scale',
  'views',
] as const satisfies readonly (keyof DocumentLayout)[];

/**
 * The layout with each place in it through `map`, from pixels of the old
 * picture (`from` its size) to pixels of the new.
 */
export function mapLayout(
  layout: DocumentLayout,
  map: Affine,
  from: Size,
): DocumentLayout {
  const {
    guides,
    slants,
    zero,
    slices,
    counts,
    samples,
    perspective,
    ground,
    bleed,
    scale,
    views,
  } = layout;
  const [a, b, c, d] = map;
  const through = ({ x, y }: XY): XY => {
    const [px, py] = applyAffine(map, x, y);
    return { x: tidy(px), y: tidy(py) };
  };
  const move = <P extends XY>(point: P): P => ({ ...point, ...through(point) });
  // One length for both ways: the ratio, or its middle when let go.
  const longer = Math.sqrt(Math.abs(a * d - b * c));
  const { ground: _old, ...rest } = layout;
  return {
    ...rest,
    // A picture on its side, or upside down, has no ground under it.
    ...(ground && d > Math.abs(b)
      ? {
          ground: {
            ...ground,
            horizon: through({ x: from.width / 2, y: ground.horizon }).y,
          },
        }
      : {}),
    ...(guides?.length
      ? {
          // Level or upright still, whichever it is nearer: by its middle.
          guides: guides.map((guide) => {
            const upright = guide.axis === 'x';
            const at = through(
              upright
                ? { x: guide.at, y: from.height / 2 }
                : { x: from.width / 2, y: guide.at },
            );
            const stays = Math.abs(a) >= Math.abs(b);
            const axis = upright === stays ? 'x' : 'y';
            return { ...guide, axis, at: at[axis] };
          }),
        }
      : {}),
    ...(slants?.length
      ? {
          slants: slants.map((slant) => {
            const turn = (slant.angle * Math.PI) / 180;
            const [x, y] = [Math.cos(turn), Math.sin(turn)];
            return {
              ...slant,
              ...through(slant),
              angle: slantAngle(Math.atan2(b * x + d * y, a * x + c * y)),
            };
          }),
        }
      : {}),
    ...(zero ? { zero: through(zero) } : {}),
    ...(slices?.length
      ? {
          slices: slices.map((slice) => {
            if (!slice.box) return slice;
            const { x, y, width, height } = slice.box;
            const corners = [
              [x, y],
              [x + width, y],
              [x, y + height],
              [x + width, y + height],
            ].map(([cx, cy]) => through({ x: cx, y: cy }));
            const left = Math.min(...corners.map((each) => each.x));
            const top = Math.min(...corners.map((each) => each.y));
            return {
              ...slice,
              box: {
                x: left,
                y: top,
                width: tidy(Math.max(...corners.map((each) => each.x)) - left),
                height: tidy(Math.max(...corners.map((each) => each.y)) - top),
              },
            };
          }),
        }
      : {}),
    ...(counts?.length
      ? {
          counts: counts.map((group) => ({
            ...group,
            points: group.points.map(move),
          })),
        }
      : {}),
    ...(samples?.points.length
      ? { samples: { ...samples, points: samples.points.map(move) } }
      : {}),
    ...(views?.length
      ? {
          views: views.map((view) => ({
            ...move(view),
            zoom: view.zoom / longer,
          })),
        }
      : {}),
    ...(bleed ? { bleed: tidy(bleed * longer) } : {}),
    ...(scale ? { scale: { ...scale, pixels: scale.pixels * longer } } : {}),
    ...(perspective
      ? {
          perspective: {
            ...perspective,
            left: move(perspective.left),
            origin: move(perspective.origin),
            ...(perspective.right ? { right: move(perspective.right) } : {}),
            ...(perspective.vertical
              ? { vertical: move(perspective.vertical) }
              : {}),
            cell: tidy(perspective.cell * longer),
          },
        }
      : {}),
  };
}

/** The same as part of an edit: nothing where the layout says no place. */
export const layoutMoved = (
  layout: DocumentLayout | undefined,
  map: Affine,
  from: Size,
): { layout?: DocumentLayout } =>
  layout && PLACED.some((key) => layout[key] !== undefined)
    ? { layout: mapLayout(layout, map, from) }
    : {};
