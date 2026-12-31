import { FULL_PLACEMENT, getLayerSpec, layerKindOf } from '@photo/engine';

import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { editStepProps, groupIntoBoard, insertStep } from '../edits';
import { BOARD_TOOL, isStepLocked } from '../read';
import { placedBounds } from './transform';

/*
 * Photoshop's frames (the Frame tool, Convert to Frame): a layer holding a
 * hidden shape, path or text, the frame, and what fills it, clipped by it.
 * Nothing new is stored: the layer moves both together, the picture moves
 * inside on its own, and every part stays a layer to open by hand.
 */

/** A frame: its layer, the hidden step that shapes it, and the steps that fill it. */
export type FrameParts = { groupId: string; frameId: string; fills: string[] };

/** What can shape a frame: a filled outline or text. */
const shapes = (toolId: string) => {
  const kind = layerKindOf(toolId);
  return !!kind && (!!getLayerSpec(kind)?.outline || kind === 'text');
};

/**
 * The frame `id` is part of (its layer, its frame or a fill), or null: a
 * layer whose first step is a hidden shape, path or text and whose other
 * steps are all clipped by it, with no layer in it.
 */
export function frameOf(photo: PhotoDocument, id: string): FrameParts | null {
  const groupId = photo.groups[id]
    ? id
    : photo.steps.find((step) => step.id === id)?.groupId;
  if (!groupId || !photo.groups[groupId]?.board) return null;
  if (Object.values(photo.groups).some((group) => group.parent === groupId)) {
    return null;
  }
  const own = photo.steps.filter(
    (step) => step.groupId === groupId && step.toolId !== BOARD_TOOL,
  );
  const [frame, ...fills] = own;
  if (!frame || frame.enabled || !shapes(frame.toolId)) return null;
  const clipped = fills.every(
    (step) =>
      step.values.mask === 'layer' && step.values.maskLayer === frame.id,
  );
  return clipped
    ? { groupId, frameId: frame.id, fills: fills.map((step) => step.id) }
    : null;
}

/**
 * The open photo `photoId` in the frame `id` (any part of it): what fills it
 * shows that photo instead, or the photo goes in, filling the frame's box.
 * One undo; the result is the fill's step id.
 */
export function fillFrame(
  photo: PhotoDocument,
  id: string,
  photoId: string,
): Edit<string> | null {
  const parts = frameOf(photo, id);
  if (!parts || photo.groups[parts.groupId]?.locked) return null;
  const image = photo.steps.find(
    (step) => parts.fills.includes(step.id) && step.toolId === 'layer:image',
  );
  if (image) {
    const made = editStepProps(photo, image.id, [['layer.photos', [photoId]]]);
    return made && { ...made, label: 'Place in frame', result: image.id };
  }
  const index = photo.steps.findIndex((step) => step.id === parts.frameId);
  const box = placedBounds(
    {
      ...photo,
      steps: photo.steps.map((step) => ({ ...step, locked: false })),
    },
    [parts.frameId],
  );
  const added = insertStep(photo, {
    toolId: 'layer:image',
    index: index + 1 + parts.fills.length,
    into: parts.groupId,
    values: {
      photos: [photoId],
      placement: box ? { ...box, rotation: 0 } : FULL_PLACEMENT,
      fit: 'cover',
      mask: 'layer',
      maskLayer: parts.frameId,
      maskFeather: 0,
    },
    others: [],
  });
  return added && { ...added, label: 'Place in frame' };
}

/** Whether the step `stepId` can become a frame: a shape (not a line), path or text, not locked and not a frame yet. */
export function canFrame(photo: PhotoDocument, stepId: string): boolean {
  const step = photo.steps.find((each) => each.id === stepId);
  return (
    !!step &&
    shapes(step.toolId) &&
    step.values.shape !== 'line' &&
    !isStepLocked(photo, step) &&
    !frameOf(photo, stepId)
  );
}

/**
 * Convert to Frame: the shape, path or text `stepId` becomes a frame on a
 * layer of its own (named Frame when it gets one), hidden, a shape filled
 * solid so all of it shows what fills it; the open photo `photoId` goes in
 * when given. One undo; the result is the frame's parts.
 */
export function makeFrame(
  photo: PhotoDocument,
  { stepId, photoId }: { stepId: string; photoId?: string | null },
): Edit<FrameParts> | null {
  if (!canFrame(photo, stepId)) return null;
  const step = photo.steps.find((each) => each.id === stepId);
  const outline = step?.toolId !== 'layer:text';
  const made = chained(photo, [
    (now) => groupIntoBoard(now, [stepId], 'Frame'),
    (now) =>
      outline
        ? editStepProps(now, stepId, [
            ['layer.fillStyle', 'solid'],
            ['layer.fill', '#000000'],
          ])
        : null,
    (now) => ({
      label: 'Hide',
      steps: now.steps.map((each) =>
        each.id === stepId ? { ...each, enabled: false } : each,
      ),
      selection: now.selection,
      result: undefined,
    }),
    (now) => (photoId ? fillFrame(now, stepId, photoId) : null),
  ]);
  if (!made) return null;
  const after = {
    ...photo,
    steps: made.steps,
    groups: made.groups ?? photo.groups,
  };
  const parts = frameOf(after, stepId);
  if (!parts) return null;
  return {
    ...made,
    label: 'Convert to frame',
    selection: { kind: 'group', groupId: parts.groupId },
    result: parts,
  };
}
