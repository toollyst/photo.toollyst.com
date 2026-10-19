import {
  boxToImage,
  type Envelope,
  editRequest,
  getLayerSpec,
  hasLiveEffects,
  liveBoxOutline,
  MAX_EFFECTS,
  materialize,
  normalizeEffects,
  normalizeWarp,
  type PathData,
  type Placement,
  pathExtent,
  pathInto,
  type Size,
  type VectorEffect,
  type VectorEffectType,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, replaceStep } from './edit';
import { changeList, type ListChange } from './list-change';
import { outlineOf, pathValues } from './paths';
import { isStepLocked, PATH_TOOL } from './read';
import { pathFits } from './text-path';

/*
 * Illustrator's live effects and Envelope Distort as edits: a shape's or
 * path's effects (Effect › Distort & Transform, Path › Offset Path,
 * Stylize › Round Corners) added, changed, moved or taken away; an
 * envelope (a warp style, or a mesh) put on a shape, a path or text, or
 * taken off; and Expand Appearance, which bakes them into the outline of a
 * plain path. The effects and envelope are values on the layer, drawn
 * live (the engine's `liveOutline`), so until expanded they stay editable.
 */

/** No live effects and no envelope: what a baked outline keeps. */
export const NO_LIVE_EFFECTS = { effects: [], warp: 'none' } as const;

/** The step's first layer whose kind takes `prop`, with its tool. */
function layerTaking(step: Step | undefined, prop: string) {
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  for (const layer of materialize(tool, step)) {
    if (getLayerSpec(layer.kind)?.props[prop]) return { tool, layer };
  }
  return null;
}

/** Whether a step takes live effects: a shape or a path. */
export const takesEffects = (step: Step | undefined) =>
  layerTaking(step, 'effects') !== null;

/** Whether a step takes an envelope: a shape, a path, or text (by a style). */
export const takesEnvelope = (step: Step | undefined) =>
  layerTaking(step, 'warp') !== null;

/** Whether a step's outline changes live: effects that draw, or an envelope that bends. */
export function hasLiveOutline(step: Step | undefined): boolean {
  const found = layerTaking(step, 'effects');
  return !!found && hasLiveEffects(found.layer.props);
}

/** What changes in an outline's live effects; places are from 0, the first applied. */
export type EffectsChange = ListChange<
  Partial<VectorEffect> & { type: VectorEffectType },
  Partial<VectorEffect>
>;

const EFFECT_LABELS: Record<EffectsChange['action'], string> = {
  add: 'Add effect',
  change: 'Change effect',
  duplicate: 'Duplicate effect',
  move: 'Move effect',
  remove: 'Remove effect',
  clear: 'Clear effects',
};

/**
 * Changes a shape's or path's live effects (`change`), applied first to
 * last. One undo, except changes to one effect close together (a value
 * dragged), which merge into one. The result is the place of the effect
 * it touched (−1 when cleared). Null when the step takes none, the place
 * is not there, the list is full, or nothing would change.
 */
export function editEffects(
  photo: PhotoDocument,
  stepId: string,
  change: EffectsChange,
): Edit<number> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = layerTaking(step, 'effects');
  if (!step || !found) return null;
  const list = normalizeEffects(
    Array.isArray(found.layer.props.effects) ? found.layer.props.effects : [],
  );
  const made = changeList(list, change, {
    max: MAX_EFFECTS,
    make: (values, over) =>
      normalizeEffects([{ ...over, ...values }])[0] ?? null,
    full: (effect) => effect,
  });
  if (!made || JSON.stringify(made.list) === JSON.stringify(list)) return null;
  const { tool, layer } = found;
  const next = {
    ...step,
    ...editRequest(tool, step, `${layer.id}.effects`, made.list),
  };
  return {
    label: EFFECT_LABELS[change.action],
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    ...(change.action === 'change'
      ? { key: `effects:${stepId}:${change.index}`, live: true }
      : {}),
    result: made.index,
  };
}

/**
 * Puts an envelope on a shape, a path or text (Object › Envelope Distort:
 * Make with Warp, Make with Mesh), or takes it off (null). Text bends by a
 * style only. One undo, a value dragged merging into one. Null when the
 * step takes no envelope (or not a mesh), the mesh is not one, or nothing
 * changes.
 */
export function envelopeDistort(
  photo: PhotoDocument,
  stepId: string,
  envelope: Envelope | null,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const found = layerTaking(step, 'warp');
  if (!step || !found || isStepLocked(photo, step)) return null;
  const { tool, layer } = found;
  let values: Record<string, unknown>;
  if (!envelope) values = { warp: 'none' };
  else if ('mesh' in envelope) {
    const mesh = normalizeWarp(envelope.mesh);
    if (!mesh || !getLayerSpec(layer.kind)?.props.warpMesh) return null;
    values = { warp: 'mesh', warpMesh: mesh };
  } else {
    values = {
      warp: envelope.style,
      warpBend: envelope.bend,
      warpHorizontal: envelope.horizontal ?? 0,
      warpVertical: envelope.vertical ?? 0,
      warpAxis: envelope.axis ?? 'horizontal',
    };
  }
  const changed = Object.entries(values).filter(
    ([key, value]) =>
      JSON.stringify(layer.props[key]) !== JSON.stringify(value),
  );
  if (!changed.length) return null;
  let next = step;
  for (const [key, value] of changed) {
    next = { ...next, ...editRequest(tool, next, `${layer.id}.${key}`, value) };
  }
  return {
    label: envelope ? 'Envelope distort' : 'Release envelope',
    steps: photo.steps.map((each) => (each.id === stepId ? next : each)),
    selection: photo.selection,
    key: `envelope:${stepId}`,
    live: true,
    result: undefined,
  };
}

/**
 * A piece (0–1 units of `box`) in a box of its own when it reaches out of
 * `box` (grown, moved): the part of `box` around it, turned, slanted and
 * mirrored as `box` is, so its points stay where they are. A piece within
 * `box` keeps it.
 */
function ownBox(
  piece: PathData,
  box: Placement,
  frame: Size,
): { path: PathData; placement: Placement } {
  const extent = pathExtent(piece);
  const within =
    extent.x >= -1e-3 &&
    extent.y >= -1e-3 &&
    extent.x + extent.width <= 1 + 1e-3 &&
    extent.y + extent.height <= 1 + 1e-3;
  if (within || !(extent.width > 0) || !(extent.height > 0)) {
    return { path: piece, placement: box };
  }
  const middle = boxToImage(
    { x: extent.x + extent.width / 2, y: extent.y + extent.height / 2 },
    box,
    frame,
  );
  const width = box.width * extent.width;
  const height = box.height * extent.height;
  return {
    path: pathInto(piece, extent),
    placement: {
      ...box,
      x: middle.x - width / 2,
      y: middle.y - height / 2,
      width,
      height,
    },
  };
}

/**
 * Expand Appearance: a shape's or path's live effects and envelope baked
 * into plain paths that draw the same (`frame` is the picture the layers
 * draw on, in pixels; lengths in % depend on it): each piece the effects
 * make (Transform's copies) a path of its own in its place (in a box of
 * its own when it reaches out of the layer's), bottom first,
 * with its fill, outline, opacity, blend and mask, and no effects or
 * envelope. A path keeps its id for the first piece. One undo; the result
 * is the paths' ids. Null when nothing is live, it is locked, or nothing
 * would be left (an outline shrunk away).
 */
export function expandAppearance(
  photo: PhotoDocument,
  stepId: string,
  frame: Size,
): Edit<string[]> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step || isStepLocked(photo, step) || !hasLiveOutline(step)) return null;
  const outline = outlineOf(step, frame);
  if (!outline) return null;
  const { props, box, path } = outline;
  const pieces = liveBoxOutline(
    props,
    path,
    { width: box.width * frame.width, height: box.height * frame.height },
    frame,
  );
  if (!pieces?.length || !pieces.every(pathFits)) return null;
  const isPath = step.toolId === PATH_TOOL;
  const made = pieces.map((piece, index) => {
    const placed = ownBox(piece, box, frame);
    const values = {
      ...pathValues(props, placed.path, placed.placement),
      // A shape fills all its outline covers, as it did.
      ...(isPath ? {} : { fillRule: 'nonzero' }),
      // A line draws at least a hairline; the path only its outline.
      ...(props.shape === 'line'
        ? { strokeWidth: Math.max(Number(props.strokeWidth) || 0, 0.1) }
        : {}),
      ...NO_LIVE_EFFECTS,
    };
    return isPath && index === 0
      ? { ...step, values: { ...step.values, ...values } }
      : replaceStep(step, PATH_TOOL, values);
  });
  const top = made[made.length - 1];
  return {
    label: 'Expand appearance',
    steps: photo.steps.flatMap((each) => (each.id === stepId ? made : [each])),
    selection: { kind: 'step', stepId: top.id },
    result: made.map((each) => each.id),
  };
}
