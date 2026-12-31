import {
  type FormValues,
  type KindWith,
  kindsWith,
  layerIs,
  layerKindOf,
  type PlaneEdges,
  type Stroke,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { type AreaMask, maskValues } from '../area/area';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { addLayer } from '../layers/layers';

/*
 * Retouching as edits: a retouching layer (clone stamp, healing brush,
 * content-aware fill, dodge and burn) added like any layer, its strokes
 * added afterwards one undo at a time, and "remove what is here" as a
 * content-aware fill whose mask is the area.
 */

/** The engine's retouching layers, by kind: those whose spec says `retouch`. */
export type RetouchKind = KindWith<'retouch'>;
export const RETOUCH_KINDS: readonly RetouchKind[] = kindsWith('retouch');
/** Those a hand works on the photo's own pixels with: retouching, and moving them. */
export type HandKind = RetouchKind | KindWith<'moves'>;

/** Whether a step is a retouching layer. */
export const isRetouchStep = (step: { toolId: string }) =>
  layerIs(layerKindOf(step.toolId) ?? '', 'retouch');

/** Whether a step moves the photo's pixels by hand: liquify, pins, planes. */
export const isMovingStep = (step: { toolId: string }) =>
  layerIs(layerKindOf(step.toolId) ?? '', 'moves');

/** Whether a step is one a hand works on the photo's own pixels with: those that retouch, and those that move them. */
export const isHandStep = (step: { toolId: string }) =>
  isRetouchStep(step) || isMovingStep(step);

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

/** What a fill made now has that those made before haven't: the model fills a long thing in pieces, and the photo's own texture goes over what it draws. */
export const NEW_FILL: Readonly<FormValues> = { pieces: true, detail: 100 };

/**
 * Removes what is in `area` (a box, brush strokes, a selection made a
 * mask: any `AreaMask`): a content-aware fill layer whose mask is the
 * area, filled from the picture around it. Its edge is softened by at
 * least `FILL_FEATHER`. The result is its step's id.
 */
export function contentAwareFill(
  photo: PhotoDocument,
  area: AreaMask,
  others: string[],
  values: FormValues = {},
): Edit<string> | null {
  const mask = maskValues(area);
  return addRetouch(
    photo,
    {
      kind: 'inpaint',
      values: {
        ...NEW_FILL,
        ...values,
        ...mask,
        maskFeather: Math.max(FILL_FEATHER, Number(mask.maskFeather) || 0),
      },
    },
    others,
  );
}

/** What a patch does with its area: Photoshop's Patch tool, or Content-Aware Move (move, or copy as Extend). */
export type PatchMode = 'patch' | 'move' | 'extend';

/**
 * Photoshop's Patch tool and Content-Aware Move as one layer whose mask is
 * `area` (any `AreaMask`). `patch` covers the area with the picture `by`
 * away; `move` takes what is in it `by` away and fills where it was;
 * `extend` copies it there. `by` is in % of the picture's shorter side;
 * `adapt` heal matches the color and light to where it lands (copy keeps
 * them). Its edge is softened by at least `FILL_FEATHER`. The result is
 * its step's id; null when `by` goes nowhere.
 */
export function patchArea(
  photo: PhotoDocument,
  area: AreaMask,
  options: {
    mode: PatchMode;
    by: { x: number; y: number };
    adapt?: 'heal' | 'copy';
    /** Vanishing Point: the plane it moves along. */
    plane?: PlaneEdges;
  },
  others: string[],
): Edit<string> | null {
  const { mode, by, adapt = 'heal', plane } = options;
  if (!by.x && !by.y) return null;
  const mask = maskValues(area);
  const made = addRetouch(
    photo,
    {
      kind: 'patch',
      values: {
        ...mask,
        maskFeather: Math.max(FILL_FEATHER, Number(mask.maskFeather) || 0),
        mode,
        byX: by.x,
        byY: by.y,
        adapt,
        ...(plane ? { planeTop: plane.top, planeBottom: plane.bottom } : {}),
      },
    },
    others,
  );
  if (!made) return null;
  const label =
    mode === 'patch'
      ? 'Patch'
      : mode === 'move'
        ? 'Content-aware move'
        : 'Content-aware extend';
  return { ...made, label };
}
