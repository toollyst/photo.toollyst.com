import {
  getLayerSpec,
  type Rect,
  type Size,
  type Stroke,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { type Photo, usePhotoStore } from '../../../entities/photo';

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
    name: 'Text',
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

const SHAPE_NAMES = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' };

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
    name: 'Paint',
    toolId: 'layer:paint',
    values: { strokes: [stroke] },
  });
  return true;
}
