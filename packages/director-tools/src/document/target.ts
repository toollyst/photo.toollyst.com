import type { ToolContext } from '@photo/director-mcp';
import { BOARD_TOOL, type PhotoDocument } from '@photo/doc';
import { z } from 'zod';

import type { PhotoAccess, PhotoView } from './deps';

export const PhotoId = z
  .string()
  .min(1)
  .nullable()
  .describe('From list_photos; null for the photo the person is editing.');

/** Ids of steps or groups a tool works on. */
export const Ids = (what: string) =>
  z
    .array(z.string().min(1).describe('A stepId or groupId, from get_photo.'))
    .min(1)
    .describe(what);

/** The photo a call is about, and the ids of the other open photos in order. */
export function photoOf(
  deps: PhotoAccess,
  context: ToolContext,
  photoId: string | null,
): { photo: PhotoView; others: string[] } {
  const { photos, activeId } = deps.photos(context);
  if (!photos.length) {
    throw new Error('No photo is open. The person opens photos in the editor.');
  }
  const id = photoId ?? activeId;
  if (!id) {
    throw new Error(
      'No photo is being edited now (the Start page is showing). Give a photoId from list_photos.',
    );
  }
  const photo = photos.find((each) => each.id === id);
  if (!photo) {
    throw new Error(`There is no photo ${id}. list_photos lists them.`);
  }
  return {
    photo,
    others: photos.filter((each) => each.id !== id).map((each) => each.id),
  };
}

/**
 * The other open photos a call works on: those in `to` (every other one
 * when null), never `photoId` itself. Throws when one is not open or there
 * is none.
 */
export function otherPhotos(
  photoId: string,
  others: string[],
  to: string[] | null,
): string[] {
  const targets = to ?? others;
  const unknown = targets.filter(
    (id) => id !== photoId && !others.includes(id),
  );
  if (unknown.length) {
    throw new Error(
      `There is no open photo ${unknown.join(', ')}. list_photos lists them.`,
    );
  }
  const chosen = [...new Set(targets)].filter((id) => id !== photoId);
  if (!chosen.length) {
    throw new Error('Only one photo is open: there is nothing to copy to.');
  }
  return chosen;
}

/** The shape of each open photo's picture, for images that draw one whole. */
export const pictureAspectIn =
  (photos: readonly PhotoView[]) =>
  (photoId: string): number => {
    const frame = photos.find((each) => each.id === photoId)?.frame;
    return frame ? frame.width / frame.height : 0;
  };

/** With nothing selected, an edit goes on top by itself, as an agent means it. */
export const unselected = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  selection: { kind: 'output' },
});

/** A step or a group of the photo, by id. */
export function find(photo: PhotoDocument, id: string) {
  const index = photo.steps.findIndex((step) => step.id === id);
  if (index >= 0) {
    const step = photo.steps[index];
    // A layer's own step stands for the layer.
    if (step.toolId === BOARD_TOOL && step.groupId) {
      return { kind: 'group' as const, group: photo.groups[step.groupId] };
    }
    return { kind: 'step' as const, step, index };
  }
  const group = photo.groups[id];
  if (group) return { kind: 'group' as const, group };
  throw new Error(
    `The photo has no step or group ${id}. get_photo shows them.`,
  );
}
