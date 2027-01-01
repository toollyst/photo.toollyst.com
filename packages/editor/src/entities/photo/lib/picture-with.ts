import { NotKept, type PhotoDocument } from '@photo/doc';
import {
  MODEL_NOT_ASKED,
  type PartPicture,
  type Rect,
  renderEngine,
  type StepJob,
} from '@photo/engine';

import { answersKnown } from '../model/answers';
import { photosOpened } from '../model/closed-photos';
import { jobsFor } from '../model/pipeline';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/** How a picture of the photo with other steps is asked for. */
export type AskedWith = {
  /** Files its steps name that no photo holds, there for this picture alone. */
  assets?: Readonly<Record<string, Blob>>;
  /** Made of what models answered before: none is asked, and one whose answer isn't kept fails it (`NotKept`). */
  keptOnly?: boolean;
  /** As large as the photo is, not at the size the screen needs. */
  full?: boolean;
  /** That one, but no larger than this on its long side: the pixels the stage shows of a picture (`frameSide`). */
  side?: number;
  /** Nothing of the photo as it is shows in it: it is drawn on while the photo is calculated. */
  apart?: boolean;
  /** Not it but these (`aloneJobs`), drawn on a clear picture where it is. */
  alone?: StepJob[];
  /** Stops it: what is left of it isn't drawn, and it rejects. */
  signal?: AbortSignal;
};

/**
 * The photo as other steps would make it, at the size the screen needs: a
 * LUT or a profile looked at before it is put on, the photo as it was.
 * Nothing of the photo changes: not its document, its undo, its work or its
 * results. Rejects when the photo is calculated again meanwhile. The caller
 * closes the picture.
 */
export const pictureWith = (
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  asked?: AskedWith,
): Promise<ImageBitmap> =>
  askedWith(photoId, document, asked, (steps, how) =>
    renderEngine.look(photoId, steps, how),
  );

/**
 * What is `seen` (0–1) of that picture, in the photo's own pixels, on a
 * large photo at 100 % and over; null where `pictureWith` is all there is
 * (a layer that needs the whole picture). Rejects as that does, and the
 * caller closes its picture.
 */
export const pictureWithPart = (
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  seen: Rect,
  asked?: Omit<AskedWith, 'full' | 'alone'>,
): Promise<PartPicture | null> =>
  askedWith(photoId, document, asked, (steps, { full: _full, ...how }) =>
    renderEngine.lookPart(photoId, steps, seen, how),
  );

/** Asks the engine for something of the photo with other steps, all it needs there. */
export async function askedWith<T>(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  { assets = {}, ...how }: AskedWith = {},
  ask: (
    steps: StepJob[],
    how: Omit<AskedWith, 'assets'> & {
      known: ReturnType<typeof answersKnown>;
    },
  ) => Promise<T>,
): Promise<T> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  await photosOpened(document.steps);
  void renderEngine.open(photoId, photo.source.blob);
  for (const [id, blob] of Object.entries(assets)) renderEngine.asset(id, blob);
  try {
    return await ask(jobsFor({ ...photo, ...document }), {
      known: answersKnown(photoId, document),
      ...how,
    });
  } catch (error) {
    throw asNotKept(error);
  } finally {
    for (const id of Object.keys(assets)) renderEngine.asset(id, null);
  }
}

/** The engine's word that only a model could draw it, as the document's own (`NotKept`); any other error as it is. */
export const asNotKept = (error: unknown): unknown =>
  error instanceof Error && error.message === MODEL_NOT_ASKED
    ? new NotKept()
    : error;

/** How long until a picture is asked for again, while the photo is calculated in between: longer each time. */
const AGAIN_MS = [50, 100, 200, 400, 800] as const;

/**
 * `pictureWith` as soon as it can be: asked for again while the photo is
 * calculated in between, of what `make` says the photo is by then. Null
 * once `wanted` says it isn't any more, the photo is closed, or `make` has
 * nothing. Rejects with `NotKept` when it is made of kept answers alone and
 * one isn't kept. The caller closes the picture.
 */
export async function pictureWithSoon(
  photoId: string,
  make: (photo: Photo) => Pick<PhotoDocument, 'steps' | 'groups'> | null,
  wanted: () => boolean = () => true,
  asked?: AskedWith,
): Promise<ImageBitmap | null> {
  for (let i = 0; wanted(); i++) {
    const photo = usePhotoStore.getState().photos[photoId];
    const document = photo && make(photo);
    if (!document) return null;
    try {
      const picture = await pictureWith(photoId, document, asked);
      if (wanted()) return picture;
      picture.close();
    } catch (error) {
      if (error instanceof NotKept || asked?.signal?.aborted) throw error;
      const wait = AGAIN_MS[Math.min(i, AGAIN_MS.length - 1)];
      await new Promise((next) => setTimeout(next, wait));
    }
  }
  return null;
}
