import {
  type Affine,
  type AreaShape,
  applyAffine,
  normalizeAreaShape,
  type Rect,
  type Stroke,
} from '@photo/engine';

import { boundsOf } from '../canvas/canvas-turn';

/*
 * What was looked for, where kept pixels are what was found of it: where on
 * the picture it was asked for goes where they go.
 */

/** A question once what it was asked of moved by a map of 0–1 of the picture. */
export function mapAsked(
  shape: AreaShape,
  by: Affine,
  strokes: (strokes: Stroke[]) => Stroke[],
): AreaShape {
  const box = (rect: Rect) => boundsOf(rect, by);
  const point = (at: { x: number; y: number }) => {
    const [x, y] = applyAffine(by, at.x, at.y);
    return { x, y };
  };
  switch (shape.kind) {
    case 'object':
      return {
        ...shape,
        rect: box(shape.rect),
        ...(shape.at ? { at: point(shape.at) } : {}),
        ...(shape.strokes ? { strokes: strokes(shape.strokes) } : {}),
      };
    case 'named':
      return {
        ...shape,
        boxes: shape.boxes.map((each) => ({ ...each, ...box(each) })),
      };
    case 'people':
      return shape.box ? { ...shape, box: box(shape.box) } : shape;
    case 'color':
      return { ...shape, ...point(shape) };
    case 'quick':
      return { ...shape, strokes: strokes(shape.strokes) };
    case 'area':
      return {
        ...shape,
        area: {
          ...shape.area,
          parts: shape.area.parts.map((part) => ({
            ...part,
            shape: mapAsked(part.shape, by, strokes),
          })),
        },
      };
    default:
      return shape;
  }
}

/** A question as one asked of a picture, whichever that is: what it looked at when it was asked is no part of it. */
export function askedShape(shape: AreaShape): AreaShape | null {
  if (shape.kind === 'area') {
    const [part] = shape.area.parts;
    const inner = part && askedShape(part.shape);
    return inner
      ? {
          kind: 'area',
          area: { ...shape.area, parts: [{ op: 'add', shape: inner }] },
        }
      : null;
  }
  return normalizeAreaShape({
    ...shape,
    from: undefined,
    upTo: undefined,
    without: undefined,
  });
}
