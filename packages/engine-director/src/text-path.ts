import {
  type FormValues,
  getLayerSpec,
  layerSchema,
  MAX_POINTS,
  MAX_SUBPATHS,
  materialize,
  type PathData,
  type Size,
  type TextOutline,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { placePath, turnedPlacement } from './place';

/*
 * Text turned into shapes (Illustrator's Create Outlines): its letters as
 * one path layer that draws them the same, in their place. The letters'
 * outlines come from the font's files, which only the window (or the worker)
 * can load; this takes them (`TextOutline`, engine) and stays pure.
 */

const PATH = 'layer:path';
const SHAPE = 'layer:shape';

/**
 * The props of a step that draws only text (a text layer, or a tool whose
 * one drawing layer is text), every one filled in. Null for anything else.
 */
export function textStepProps(
  photo: PhotoDocument,
  stepId: string,
): Record<string, unknown> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  const drawing = materialize(tool, step).filter(
    (layer) => getLayerSpec(layer.kind)?.role !== 'output',
  );
  return drawing.length === 1 && drawing[0].kind === 'text'
    ? drawing[0].props
    : null;
}

/** Whether a path is small enough for a layer to keep (see MAX_POINTS). */
export const pathFits = (path: PathData) =>
  path.length <= MAX_SUBPATHS &&
  path.reduce((sum, subpath) => sum + subpath.points.length, 0) <= MAX_POINTS;

/** What both a layer kind's props and `props` have: opacity, blend, mask. */
function shared(kind: string, props: Record<string, unknown>): FormValues {
  const spec = getLayerSpec(kind);
  const keys = spec ? Object.keys(layerSchema(spec)) : [];
  const values: FormValues = {};
  for (const key of [
    'opacity',
    'blend',
    ...keys.filter((key) => key.startsWith('mask')),
  ]) {
    if (keys.includes(key) && key in props) values[key] = props[key];
  }
  return values;
}

/**
 * Turns a text step into a path layer of its letters (Convert text to
 * shapes): `outline` is its outlines in `frame` (pixels of the picture the
 * layers draw on), from `textOutline`. The path is filled with the text's
 * color and outlined with its outline, in the text's place and turn, with
 * its opacity, blend and mask; a box behind the text becomes a rounded
 * rectangle under it. A shadow has no shape and is left out. One undo; the
 * result is the path's id. Null when the step is not text, or the letters
 * are more than a path holds.
 */
export function convertTextToPath(
  photo: PhotoDocument,
  stepId: string,
  outline: TextOutline,
  frame: Size,
): Edit<string> | null {
  const props = textStepProps(photo, stepId);
  const step = photo.steps.find((each) => each.id === stepId);
  const letters = outline.path.filter((subpath) => subpath.points.length > 1);
  if (!props || !step || !letters.length || !pathFits(letters)) return null;
  const short = Math.min(frame.width, frame.height);
  const placed = placePath(letters, frame, outline);
  const stroked = props.outline !== 'transparent';
  const values: FormValues = {
    ...shared('path', props),
    ...placed,
    fillStyle: 'solid',
    fill: props.color,
    fillRule: 'nonzero',
    strokeWidth: stroked
      ? Math.min(
          10,
          (((outline.px * Number(props.outlineWidth)) / 100) * 100) / short,
        )
      : 0,
    ...(stroked ? { stroke: props.outline } : {}),
  };
  const { knobs: _pins, overrides: _overrides, ...kept } = step;
  const id = crypto.randomUUID();
  const made: Step[] = [{ ...kept, id, toolId: PATH, values }];
  if (outline.background) {
    const { x, y, width, height, radius } = outline.background;
    const box = turnedPlacement({ x, y, width, height }, outline, frame);
    made.unshift({
      ...kept,
      id: crypto.randomUUID(),
      toolId: SHAPE,
      values: {
        ...shared('shape', props),
        shape: 'rect',
        placement: box.placement,
        fill: props.background,
        radius: Math.min(50, (radius / Math.min(width, height)) * 100),
      },
    });
  }
  return {
    label: 'Convert text to shapes',
    steps: photo.steps.flatMap((each) => (each.id === stepId ? made : [each])),
    selection: { kind: 'step', stepId: id },
    result: id,
  };
}
