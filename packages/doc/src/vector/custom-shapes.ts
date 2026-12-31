// Photoshop's custom shapes (Edit › Define Custom Shape and the Custom
// Shape tool): an outline kept by name in the photo's library, to draw
// again as a new path layer anywhere, at any size. Defining one takes the
// filled shapes and paths chosen, as they are drawn, into one outline in
// 0–1 units of the box around them and that box's proportions.

import { normalizePath, type PathData, type Size } from '@photo/engine';

import type { DocumentLibrary, NamedStyle, PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { addLayer } from '../layers/layers';
import { placePath } from '../layers/place';
import { withinRange } from '../prop-range';
import { PATH_TOOL } from '../read';
import { shapeOutlines } from './paths';

export type CustomShape = {
  /** The outline in 0–1 units of its box. */
  path: PathData;
  /** The box's width over its height. */
  aspect: number;
  fillRule: 'nonzero' | 'evenodd';
};

export type CustomShapePreset = NamedStyle<CustomShape>;

/** The custom shapes a photo keeps. */
export const customShapesOf = (photo: Pick<PhotoDocument, 'library'>) =>
  photo.library?.shapes ?? [];

const withShapes = (
  photo: PhotoDocument,
  shapes: CustomShapePreset[],
): DocumentLibrary => {
  const { shapes: _old, ...rest } = photo.library ?? {};
  return shapes.length ? { ...rest, shapes } : rest;
};

/** A custom shape as kept, or null when it does not read. */
export function readCustomShape(kept: unknown): CustomShape | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const { path, aspect, fillRule } = kept as Record<string, unknown>;
  const read = normalizePath(path);
  if (!read?.length || typeof aspect !== 'number' || !(aspect > 0)) {
    return null;
  }
  return {
    path: read,
    aspect,
    fillRule: fillRule === 'evenodd' ? 'evenodd' : 'nonzero',
  };
}

/**
 * Keeps the filled shapes and paths `ids` (steps, or layers for what is on
 * them; shown and unlocked) as one custom shape by `name`, or as the one
 * with `id` again. One undo; its id. Null when none of them has an outline,
 * or `id` is not one.
 */
export function defineCustomShape(
  photo: PhotoDocument,
  { ids, name, id }: { ids: readonly string[]; name?: string; id?: string },
  frame: Size,
): Edit<string> | null {
  const list = customShapesOf(photo);
  const was = id ? list.find((each) => each.id === id) : undefined;
  if (id && !was) return null;
  const { outlines } = shapeOutlines(photo, ids, frame);
  const path = outlines.flatMap((outline) =>
    outline.path.filter((subpath) => subpath.points.length > 1),
  );
  if (!path.length) return null;
  const placed = placePath(path, frame);
  const box = placed.placement;
  const kept: CustomShapePreset = {
    id: was?.id ?? crypto.randomUUID(),
    name: name || was?.name || `Shape ${list.length + 1}`,
    style: {
      path: placed.path,
      aspect: (box.width * frame.width) / (box.height * frame.height),
      // One shape keeps its rule; shapes laid together keep their holes
      // only where they cross themselves.
      fillRule:
        outlines.length === 1 && outlines[0].fillRule === 'evenodd'
          ? 'evenodd'
          : 'nonzero',
    },
  };
  return {
    label: was ? 'Redefine custom shape' : 'Define custom shape',
    steps: photo.steps,
    selection: photo.selection,
    library: withShapes(
      photo,
      was
        ? list.map((each) => (each.id === kept.id ? kept : each))
        : [...list, kept],
    ),
    result: kept.id,
  };
}

/** The custom shape with `id` taken out of the photo's library; null when it isn't there. */
export function removeCustomShape(
  photo: PhotoDocument,
  id: string,
): Edit<string> | null {
  const list = customShapesOf(photo);
  if (!list.some((each) => each.id === id)) return null;
  return {
    label: 'Delete custom shape',
    steps: photo.steps,
    selection: photo.selection,
    library: withShapes(
      photo,
      list.filter((each) => each.id !== id),
    ),
    result: id,
  };
}

/** A kept custom shape by its id or name, or null. */
export function customShape(
  photo: Pick<PhotoDocument, 'library'>,
  idOrName: string,
): CustomShapePreset | null {
  const list = customShapesOf(photo);
  return (
    list.find((each) => each.id === idOrName) ??
    list.find((each) => each.name === idOrName) ??
    null
  );
}

export type PlaceShapeInput = {
  /** The custom shape's id or name. */
  shape: string;
  /** Its middle, 0–1 of the picture; the middle of it when left out. */
  x?: number;
  y?: number;
  /** Its width, % of the picture's shorter side (50); its height keeps the shape's proportions. */
  size?: number;
  fill?: string;
  stroke?: string;
  /** % of the shorter side. */
  strokeWidth?: number;
};

/**
 * Draws a kept custom shape as a new path layer (the Custom Shape tool):
 * on the chosen layer, or a layer of its own. One undo; the path's id.
 * Null when there is no such shape.
 */
export function placeCustomShape(
  photo: PhotoDocument,
  input: PlaceShapeInput,
  frame: Size,
  others: string[] = [],
): Edit<string> | null {
  const kept = customShape(photo, input.shape);
  if (!kept) return null;
  const short = Math.min(frame.width, frame.height);
  const width = (Math.max(0.1, input.size ?? 50) / 100) * short;
  const height = width / kept.style.aspect;
  const placement = {
    x: (input.x ?? 0.5) - width / frame.width / 2,
    y: (input.y ?? 0.5) - height / frame.height / 2,
    width: width / frame.width,
    height: height / frame.height,
    rotation: 0,
  };
  return addLayer(
    photo,
    {
      toolId: PATH_TOOL,
      name: kept.name,
      values: {
        path: kept.style.path,
        placement,
        fillRule: kept.style.fillRule,
        fill: input.fill ?? '#000000',
        ...(input.stroke ? { stroke: input.stroke } : {}),
        ...(input.strokeWidth !== undefined
          ? {
              strokeWidth: withinRange(
                'path',
                'strokeWidth',
                input.strokeWidth,
              ),
            }
          : {}),
      },
    },
    others,
  );
}
