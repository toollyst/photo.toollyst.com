/*
 * Messages of the spots worker: the thread the view of a photo's dust and
 * specks is worked out on (`core/color/spots.ts`), apart from the window. It keeps
 * what is round each pixel of the last picture, so another sensitivity is
 * only another table of it.
 */

export type SpotsRequest =
  /** Another picture, handed over: drawn at the sensitivity given. */
  | { id: number; picture: ImageBitmap; sensitivity: number }
  /** The same at another sensitivity. */
  | { id: number; sensitivity: number };

export type SpotsMessage =
  | { id: number; view: ImageBitmap }
  | { id: number; error: string };
