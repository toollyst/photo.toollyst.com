import {
  type CustomShapePreset,
  customShapesOf,
  type PhotoDocument,
} from '@photo/doc';
import { layerFrame, type Photo } from '@photo/editor';
import type { FormValues, Placement } from '@photo/engine';
import type { ComponentType } from 'react';

import { pathD } from '../../../shared/lib/path-svg';

/*
 * The shapes a person kept, as tiles of the Add sheet: their own of this
 * device, and those the photo itself has.
 */

/** An outline is told to a hundredth: large enough for that to be fine. */
const LARGE = 1000;

const icons = new WeakMap<
  CustomShapePreset,
  ComponentType<{ className?: string }>
>();

/** A shape as its tile shows it. */
export function shapeIcon(shape: CustomShapePreset) {
  const known = icons.get(shape);
  if (known) return known;
  const { path, aspect, fillRule } = shape.style;
  const width = LARGE * Math.min(1, aspect);
  const height = LARGE * Math.min(1, 1 / aspect);
  const at = ({ x, y }: { x: number; y: number }) => ({
    x: x * width,
    y: y * height,
  });
  const d = pathD(
    path.map((subpath) => ({
      ...subpath,
      points: subpath.points.map((point) => ({
        ...point,
        ...at(point),
        ...(point.in ? { in: at(point.in) } : {}),
        ...(point.out ? { out: at(point.out) } : {}),
      })),
    })),
  );
  const Icon = ({ className }: { className?: string }) => (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      className={className}
    >
      <path d={d} fillRule={fillRule} fill="currentColor" />
    </svg>
  );
  icons.set(shape, Icon);
  return Icon;
}

/** Where it goes at first: a third of the photo's shorter side, in the middle, in its own proportions. */
export function shapeBox(
  photo: Photo,
  { style }: CustomShapePreset,
): Placement {
  const { width, height } = layerFrame(photo);
  const side = Math.min(width, height) / 3;
  const w = (side * Math.min(1, style.aspect)) / width;
  const h = (side * Math.min(1, 1 / style.aspect)) / height;
  return { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h, rotation: 0 };
}

export const shapeValues = ({ style }: CustomShapePreset): FormValues => ({
  path: style.path,
  fillRule: style.fillRule,
});

export const SHAPE_ID = 'own-shape:';

/** All there are for a photo: the person's `own` first, then those its library has; one of both once. */
export function shapesFor(
  own: readonly CustomShapePreset[],
  library: PhotoDocument['library'],
): readonly CustomShapePreset[] {
  const ids = new Set(own.map(({ id }) => id));
  return [
    ...own,
    ...customShapesOf({ library }).filter(({ id }) => !ids.has(id)),
  ];
}
