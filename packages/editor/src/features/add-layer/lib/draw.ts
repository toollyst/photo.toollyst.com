import {
  getLayerSpec,
  type PathEnd,
  type PathPoint,
  pathExtent,
  pathInto,
  type Rect,
  type Size,
  type Stroke,
  valuesOf,
} from '@photo/engine';
import { extendPath } from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import { type Photo, usePhotoStore } from '../../../entities/photo';
import { msg } from '../../../shared/i18n';

import { addLayer } from './add-layer';

/** Width of new text, in 0–1 units of the photo. */
const TEXT_WIDTH = 0.4;

const selectedStep = (photo: Photo) => {
  const { selection } = photo;
  return selection.kind === 'step'
    ? photo.steps.find((step) => step.id === selection.stepId)
    : undefined;
};

/**
 * Text placed where the photo was clicked, centered on the point, on the
 * selected layer or one of its own. Returns the new step's id.
 */
export function placeText(
  photo: Photo,
  point: { x: number; y: number },
  frame: Size,
): string | null {
  const values = { position: 'free' };
  const tool = getTool('layer:text');
  const handles = getLayerSpec('text')?.handles;
  const measure =
    handles?.type === 'transform' && typeof handles.aspect === 'function'
      ? handles.aspect
      : undefined;
  const aspect =
    tool && measure && frame.width && frame.height
      ? measure(valuesOf(tool, { toolId: tool.id, values }))
      : 0;
  const width = TEXT_WIDTH;
  const height = aspect
    ? (width * frame.width) / aspect / frame.height
    : width / 4;
  return addLayer(photo, {
    name: msg('Text'),
    toolId: 'layer:text',
    values: {
      ...values,
      placement: {
        x: point.x - width / 2,
        y: point.y - height / 2,
        width,
        height,
        rotation: 0,
      },
    },
  });
}

const SHAPE_NAMES = {
  rect: msg('Rectangle'),
  ellipse: msg('Ellipse'),
  line: msg('Line'),
};

/** A shape drawn by dragging, filled with `color` (a line's stroke). */
export function drawShape(
  photo: Photo,
  shape: 'rect' | 'ellipse' | 'line',
  rect: Rect,
  color: string,
): string | null {
  return addLayer(photo, {
    name: SHAPE_NAMES[shape],
    toolId: 'layer:shape',
    values: {
      shape,
      placement: { ...rect, rotation: 0 },
      ...(shape === 'line'
        ? { stroke: color, strokeWidth: 1 }
        : { fill: color }),
    },
  });
}

/** The smallest side of a drawn path's box, so a straight line still has one. */
const THIN = 0.002;

/**
 * A path drawn with the pen, its points in 0–1 units of the picture: its
 * box is the drawing's extent, and the points go into that box. Closed, it
 * is filled with `color`; open, outlined with it. Returns the new step's id.
 */
export function drawPath(
  photo: Photo,
  points: PathPoint[],
  closed: boolean,
  color: string,
): string | null {
  if (points.length < 2) return null;
  const drawn = [{ closed, points }];
  const extent = pathExtent(drawn);
  // A flat line has no height (or width): give its box a little.
  const box = {
    x: extent.width < THIN ? extent.x - THIN / 2 : extent.x,
    y: extent.height < THIN ? extent.y - THIN / 2 : extent.y,
    width: Math.max(extent.width, THIN),
    height: Math.max(extent.height, THIN),
  };
  return addLayer(photo, {
    name: msg('Path'),
    toolId: 'layer:path',
    values: {
      path: pathInto(drawn, box),
      placement: { ...box, rotation: 0 },
      ...(closed
        ? { fill: color }
        : { fill: 'transparent', stroke: color, strokeWidth: 0.6 }),
    },
  });
}

/**
 * The pen carrying on an open path from one of its ends: `points` (0–1
 * units of the picture, `frame` pixels big) start at that end. One undo.
 * Returns whether it took.
 */
export function continuePath(
  photo: Photo,
  stepId: string,
  from: { subpath: number; end: PathEnd },
  points: PathPoint[],
  close: boolean,
  frame: Size,
): boolean {
  const done = usePhotoStore
    .getState()
    .edit(photo.id, (now) =>
      extendPath(now, stepId, { ...from, points, close }, frame),
    );
  return done !== undefined;
}

/**
 * A brush stroke: onto the selected paint, as its own undo, or as new
 * paint. The eraser only takes paint away, so it needs paint selected.
 * Returns false when there was nothing to erase.
 */
export function paintStroke(photo: Photo, stroke: Stroke): boolean {
  const step = selectedStep(photo);
  const store = usePhotoStore.getState();
  if (step?.toolId === 'layer:paint') {
    const tool = getTool(step.toolId);
    const strokes = tool
      ? ((valuesOf(tool, step).strokes as Stroke[] | undefined) ?? [])
      : [];
    store.editStepProp(
      photo.id,
      step.id,
      'layer.strokes',
      [...strokes, stroke],
      { separate: true },
    );
    return true;
  }
  if (stroke.erase) return false;
  addLayer(photo, {
    name: msg('Paint'),
    toolId: 'layer:paint',
    values: { strokes: [stroke] },
  });
  return true;
}
