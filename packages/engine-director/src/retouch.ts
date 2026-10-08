import {
  type FormValues,
  layerKindOf,
  type Rect,
  type Stroke,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { addLayer } from './layers';

/*
 * Retouching as edits: a retouching layer (clone stamp, healing brush,
 * content-aware fill, dodge and burn) added like any layer, its strokes
 * added afterwards one undo at a time, and "remove what is here" as a
 * content-aware fill whose mask is the area.
 */

/** The engine's retouching layers, by kind. */
export const RETOUCH_KINDS = ['clone', 'heal', 'inpaint', 'dodge'] as const;
export type RetouchKind = (typeof RETOUCH_KINDS)[number];

/** Whether a step is a retouching layer. */
export const isRetouchStep = (step: { toolId: string }) =>
  (RETOUCH_KINDS as readonly string[]).includes(layerKindOf(step.toolId) ?? '');

/** Mask soft edge (% of the short side) a filled area gets: it reaches a little past the area and fades in. */
export const FILL_FEATHER = 1;

/**
 * Adds a retouching layer, with its first strokes if given, where `addLayer`
 * puts an adjustment: on the selected layer, or by itself over everything
 * under it. The result is the new step's id.
 */
export function addRetouch(
  photo: PhotoDocument,
  layer: { kind: RetouchKind; values?: FormValues; strokes?: Stroke[] },
  others: string[],
): Edit<string> | null {
  const toolId = `layer:${layer.kind}`;
  const tool = getTool(toolId);
  if (!tool) return null;
  return addLayer(
    photo,
    {
      toolId,
      name: tool.name,
      values: {
        ...layer.values,
        ...(layer.strokes ? { strokes: layer.strokes } : {}),
      },
    },
    others,
  );
}

/**
 * Adds strokes to a layer that keeps them (retouching, paint): one undo for
 * them all, as a brush adds one per stroke. Null when the step has no
 * strokes to add to, or no strokes are given.
 */
export function addStrokes(
  photo: PhotoDocument,
  stepId: string,
  strokes: Stroke[],
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool || !('strokes' in tool.fields) || !strokes.length) {
    return null;
  }
  const kept = (valuesOf(tool, step).strokes as Stroke[] | undefined) ?? [];
  const values = { ...step.values, strokes: [...kept, ...strokes] };
  return {
    label:
      strokes.length === 1 ? `${tool.name} stroke` : `${tool.name} strokes`,
    steps: photo.steps.map((each) =>
      each.id === stepId ? { ...each, values } : each,
    ),
    selection: photo.selection,
    result: undefined,
  };
}

/**
 * Where to remove what is there: a box (rectangle or ellipse) or brush
 * strokes in 0–1 units, or the props of any mask (`mask`, `maskArea`,
 * `maskStrokes` …), such as a selection turned into one.
 */
export type FillArea =
  | { shape: 'rect' | 'ellipse'; box: Rect }
  | { shape: 'brush'; strokes: Stroke[] }
  | { mask: FormValues };

/** The mask props of an area. */
export function areaMask(area: FillArea): FormValues {
  if ('mask' in area) return { maskFeather: FILL_FEATHER, ...area.mask };
  return area.shape === 'brush'
    ? { mask: 'brush', maskStrokes: area.strokes, maskFeather: FILL_FEATHER }
    : { mask: area.shape, maskArea: area.box, maskFeather: FILL_FEATHER };
}

/**
 * Removes what is in `area`: a content-aware fill layer whose mask is the
 * area, filled from the picture around it. The result is its step's id.
 */
export function contentAwareFill(
  photo: PhotoDocument,
  area: FillArea,
  others: string[],
  values: FormValues = {},
): Edit<string> | null {
  return addRetouch(
    photo,
    { kind: 'inpaint', values: { ...values, ...areaMask(area) } },
    others,
  );
}
