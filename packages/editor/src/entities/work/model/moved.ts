import type { PhotoRef } from '@photo/platform';

/*
 * Photos found where their folder is now: told by whoever had one of them
 * picked again, heard by whoever keeps the works that refer to the others.
 */

/** Each reference that finds nothing any more, with the one that may be it now. */
export type MovedPhotos = Readonly<Record<PhotoRef, PhotoRef>>;

/** Refers to what moved; how many other photos were found so. */
type Mover = (
  moved: MovedPhotos,
  but: string,
  same?: ReadonlySet<PhotoRef>,
) => Promise<number>;

let mover: Mover | null = null;

export function whenPhotosMoved(next: Mover | null) {
  mover = next;
}

/**
 * Tells the works what moved, all but the one asked about (`but`): how many
 * photos were found. `same`: those known to be the very file, written anew
 * since, so a later time says nothing of it.
 */
export const photosMoved = async (
  moved: MovedPhotos,
  but: string,
  same?: ReadonlySet<PhotoRef>,
) => (await mover?.(moved, but, same)) ?? 0;
