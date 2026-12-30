import {
  type LookIn,
  type MaskNow,
  type MaskRow,
  maskHost,
  maskNow,
  maskStepOf,
  type PhotoDocument,
  refineDoc,
} from '@photo/doc';
import type { AreaOp } from '@photo/engine';
import { create } from 'zustand';

import { type Photo, usePhotoStore } from '../../../entities/photo';

/*
 * The mask being changed: whose it is, and what a hand does to it. While
 * there is one, the tools that select a part of the photo put what they
 * draw or find in it, and its edge is refined, instead of the selection's.
 * This visit's: no part of the photo, nor an edit.
 */

/** Where a part is in a mask's list. */
export type RowAt = Pick<MaskRow, 'path' | 'role'>;

export type MaskHold = {
  photoId: string;
  /** Whose mask (`layerMaskId`): a step, or a layer by its group id. */
  id: string;
  /** What `id` was when it was taken: a blur's mask is another layer's from its first part on. */
  taken: string;
  /** The part picked in its list; null: none, and a stroke goes over all of them. */
  row: RowAt | null;
  /** How a part drawn or found next is combined, and what it is looked for in: null, what suits the layer. */
  op: AreaOp;
  lookIn: LookIn | null;
  /** Its edge is what a hand is on. */
  refining: boolean;
  /** Its place is: a box round it, in the brush's stead. */
  moving: boolean;
  /** Counts the parts put in by a tool: it is done with then. */
  put: number;
};

export const useMaskHold = create<{ now: MaskHold | null }>(() => ({
  now: null,
}));

/** The mask being changed on a photo. */
export const maskHeld = (photoId: string): MaskHold | null => {
  const { now } = useMaskHold.getState();
  return now?.photoId === photoId ? now : null;
};

/** `maskHeld` while rendering. */
export const useMaskHeld = (photoId: string): MaskHold | null =>
  useMaskHold((s) => (s.now?.photoId === photoId ? s.now : null));

/** Takes a layer's mask to change; none of it is changed by that. */
export const holdMask = (photoId: string, id: string) => {
  const now = maskHeld(photoId);
  if (now?.id === id) return;
  useMaskHold.setState({
    now: {
      photoId,
      id,
      taken: id,
      row: null,
      op: 'add',
      lookIn: null,
      refining: false,
      moving: false,
      put: 0,
    },
  });
};

export const letMaskGo = () => useMaskHold.setState({ now: null });

/** Says something else of how the mask held is changed. */
export const setMaskHold = (change: Partial<Omit<MaskHold, 'photoId'>>) =>
  useMaskHold.setState(({ now }) =>
    now ? { now: { ...now, ...change } } : {},
  );

/** The mask of a layer as it is now; one it has no place for yet (a blur's) as none. Null for one that can't be changed as parts. */
export function maskOfLayer(photo: PhotoDocument, id: string): MaskNow | null {
  const mask = maskNow(photo, id);
  if (mask) return mask === 'brightness' ? null : mask;
  const host = maskHost(photo, id);
  const hosted = host && maskNow(host.photo, host.id);
  return hosted && hosted !== 'brightness' ? hosted : null;
}

/** A photo with another selection than its own: `below`, on what is under that step. */
export type Aimed = Photo & { below?: string };

/** Of each photo, what the tools of a selection work on: one while neither it nor the mask held changed. */
const aimed = new WeakMap<Photo, { of: MaskHold; photo: Aimed }>();

/**
 * The photo as the tools of a selection have it: as it is, or, while a mask
 * is changed, on what is under its layer with nothing selected, what they
 * make being a part of that; refining it, with that mask for its selection
 * (`refineDoc`). The selection there is stays as it is, out of the way.
 */
export function aimedPhoto<P extends Photo | undefined>(photo: P): P | Aimed {
  const hold = photo && maskHeld(photo.id);
  if (!photo || !hold) return photo;
  const known = aimed.get(photo);
  if (
    known?.of.id === hold.id &&
    known.of.row === hold.row &&
    known.of.refining === hold.refining
  ) {
    return known.photo;
  }
  const { area: _, ...rest } = photo;
  const doc = hold.refining && refineDoc(photo, hold.id, hold.row);
  const made: Aimed = doc
    ? keptArea({ ...rest, ...doc })
    : { ...rest, below: maskStepOf(photo, hold.id)?.id ?? hold.id };
  aimed.set(photo, { of: hold, photo: made });
  return made;
}

let last: Aimed | null = null;
/** The same area as before while nothing of it changed: what is worked out of it goes by which it is. */
function keptArea(photo: Aimed): Aimed {
  const same =
    last?.id === photo.id &&
    last.area &&
    photo.area &&
    JSON.stringify(last.area) === JSON.stringify(photo.area);
  const made = same ? { ...photo, area: last?.area } : photo;
  last = made;
  return made;
}

/** `aimedPhoto` of a photo that is open. */
export const aimedAt = (photoId: string): Aimed | undefined =>
  aimedPhoto(usePhotoStore.getState().photos[photoId]);

/** `aimedPhoto` while rendering. */
export function useAimed(photo: Photo): Aimed {
  // Another mask, or none: what it is changes with it.
  useMaskHeld(photo.id);
  return aimedPhoto(photo);
}

export const useAimedAt = (photoId: string): Aimed | undefined => {
  useMaskHeld(photoId);
  return aimedPhoto(usePhotoStore((s) => s.photos[photoId]));
};
