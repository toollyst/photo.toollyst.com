// Photoshop's Stroke Path: a brush drawn along the outlines of shapes and
// paths, as strokes on a paint layer (a new one, or one given), so the
// strokes stay strokes: the brush, color and size can change afterwards.

import {
  type Brush,
  boxToImage,
  MAX_STROKE_POINTS,
  normalizeStroke,
  type PathXY,
  polylineOf,
  type Size,
  type Stroke,
} from '@photo/engine';

import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { addLayer } from './layers';
import { named, outlineOf } from './paths';
import { addStrokes } from './retouch';

export type StrokePathInput = {
  /** The shapes and paths (or layers, for what is on them) whose outlines are stroked. */
  ids: string[];
  /** #rrggbb; black when none. */
  color?: string;
  /** The brush's size, % of the picture's shorter side; 1 when none. */
  size?: number;
  /** 0–100: its edge, hard to soft. */
  soft?: number;
  brush?: Brush;
  /** Fades in and out along each line, as a pen pressed harder in its middle. */
  simulatePressure?: boolean;
  /** The paint layer the strokes go on; a new one when none. */
  into?: string;
};

/** Steps along a line, about `every` apart, its ends kept. */
function along(
  line: NonNullable<ReturnType<typeof polylineOf>>,
  every: number,
): PathXY[] {
  const length = line.sums[line.sums.length - 1];
  const count = Math.min(
    MAX_STROKE_POINTS - 1,
    Math.max(1, Math.ceil(length / every)),
  );
  const points: PathXY[] = [];
  let index = 0;
  for (let i = 0; i <= count; i++) {
    const distance = (length * i) / count;
    while (index < line.sums.length - 2 && line.sums[index + 1] < distance) {
      index++;
    }
    const span = line.sums[index + 1] - line.sums[index];
    const t = span > 0 ? (distance - line.sums[index]) / span : 0;
    points.push({
      x: line.xs[index] + (line.xs[index + 1] - line.xs[index]) * t,
      y: line.ys[index] + (line.ys[index + 1] - line.ys[index]) * t,
    });
  }
  return points;
}

/** The strokes along every outline among `ids`, shown or hidden (a path kept to stroke), in 0–1 of the picture. */
export function pathStrokes(
  photo: PhotoDocument,
  input: StrokePathInput,
  frame: Size,
): Stroke[] {
  const size = Math.max(0.05, Math.min(100, input.size ?? 1));
  const short = Math.min(frame.width, frame.height);
  // Points a quarter of the brush apart, two pixels at least.
  const every = Math.max(2, (size / 100) * short * 0.25);
  const brush: Brush | undefined = input.simulatePressure
    ? { ...input.brush, pressureSize: true }
    : input.brush;
  const strokes: Stroke[] = [];
  for (const step of named(photo, input.ids)) {
    const outline = outlineOf(step, frame);
    if (!outline) continue;
    const toFrame = (point: PathXY) => {
      const at = boxToImage(point, outline.box, frame);
      return { x: at.x * frame.width, y: at.y * frame.height };
    };
    for (const subpath of outline.path) {
      const line = polylineOf(subpath, toFrame);
      if (!line) continue;
      const points = along(line, every);
      const last = points.length - 1;
      const stroke = normalizeStroke({
        erase: false,
        size,
        points: points.flatMap((point) => [
          point.x / frame.width,
          point.y / frame.height,
        ]),
        color: input.color ?? '#000000',
        ...(input.soft !== undefined ? { soft: input.soft } : {}),
        ...(brush ? { brush } : {}),
        ...(input.simulatePressure
          ? {
              pressure: points.map((_, i) =>
                Math.sin((Math.PI * i) / Math.max(1, last)),
              ),
            }
          : {}),
      });
      if (stroke) strokes.push(stroke);
    }
  }
  return strokes;
}

/**
 * Stroke Path: the outlines of the shapes and paths named drawn with the
 * brush, on the paint layer `into` or on a new one over what is chosen.
 * One undo; the paint layer's id is the result. Null when nothing named
 * has an outline, or `into` is no paint layer.
 */
export function strokePath(
  photo: PhotoDocument,
  input: StrokePathInput,
  frame: Size,
  others: string[] = [],
): Edit<string> | null {
  const strokes = pathStrokes(photo, input, frame);
  if (!strokes.length) return null;
  if (input.into) {
    const step = photo.steps.find((each) => each.id === input.into);
    if (step?.toolId !== 'layer:paint') return null;
    const made = addStrokes(photo, input.into, strokes);
    return made && { ...made, label: 'Stroke path', result: input.into };
  }
  const made = addLayer(
    photo,
    { toolId: 'layer:paint', values: { strokes }, name: 'Stroke path' },
    others,
  );
  return made && { ...made, label: 'Stroke path' };
}
