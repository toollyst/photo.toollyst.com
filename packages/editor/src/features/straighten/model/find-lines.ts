import {
  canStand,
  type LensBy,
  lensLevelDocument,
  levelByLens,
  levelDocument,
  type PhotoDocument,
  type Stood,
  sameSteps,
  standByGathered,
  wallsDocument,
} from '@photo/doc';
import { type Gathered, renderEngine } from '@photo/engine';

import {
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * How far a photo leans, and the perspective that straightens it, by what
 * shows in it. Looked for in a picture of the photo made for it, so its
 * layers, its undo and its results stay as they are; nothing is put on the
 * photo here.
 */

export type LinesProblem =
  /** Nothing long or much enough to go by: better nothing than a wrong turn. */
  | 'none'
  /** Its left and its right lean each its own way: no perspective stands both up. */
  | 'apart'
  /** A step after the lens moves the photo where only drawing tells. */
  | 'moved'
  /** The photo was closed, or `wanted` says it is no more. */
  | 'gone';

export type LinesSay<T> = { found: T } | { problem: LinesProblem };

/** Which photo is looked at, and how. */
export type LookFor = {
  /** Asked now and then: false, it isn't wanted any more. */
  wanted?: () => boolean;
  /** A draft of the photo (what an agent proposes) to look at instead. */
  draft?: PhotoDocument;
};

const now = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/**
 * How far the picture of what `read` takes of the photo leans, and the photo
 * it is of: looked for again when that changed meanwhile. Null once the
 * photo is closed or it isn't wanted.
 */
async function leanIn(
  photoId: string,
  read: (document: PhotoDocument) => Pick<PhotoDocument, 'steps' | 'groups'>,
  { wanted, draft }: LookFor,
) {
  for (;;) {
    let seen: ReturnType<typeof read> | null = null;
    const picture = await pictureWithSoon(
      photoId,
      (photo) => {
        seen = read(draft ?? photo);
        return seen;
      },
      wanted,
    );
    if (!picture || !seen) return null;
    const lines = await renderEngine.lines(picture, 'lean');
    const photo = now(photoId);
    if (!photo || wanted?.() === false) return null;
    const of = draft ?? photo;
    if (sameSteps(read(of), seen)) return { lines, of, source: photo.source };
  }
}

/** How far a photo leans with its lens corrected and before it is straightened, in degrees, clockwise. */
export async function findLevel(
  photoId: string,
  look: LookFor = {},
): Promise<LinesSay<number>> {
  const said = await leanIn(photoId, levelDocument, look);
  if (!said) return { problem: 'gone' };
  return said.lines === null ? { problem: 'none' } : { found: said.lines };
}

/** What gathers in a photo (`gather`), and the photo it was looked for in. */
type Gathering = {
  seen: Pick<PhotoDocument, 'steps' | 'groups'>;
  said: Promise<Gathered | null>;
};

/**
 * What gathered in each photo last: every button asks for the same, and so
 * does one pressed again, so it is looked for once and none waits for what
 * the one before is being drawn.
 */
const gatherings = new WeakMap<Photo['source'], Gathering>();

/** What gathers in what `read` takes of a photo, as `leanIn` does. */
async function gatheredIn(
  photoId: string,
  read: (document: PhotoDocument) => Gathering['seen'],
  { wanted, draft }: LookFor,
) {
  for (;;) {
    const photo = now(photoId);
    if (!photo || wanted?.() === false) return null;
    const { source } = photo;
    const seen = read(draft ?? photo);
    let asked = gatherings.get(source);
    if (!asked || !sameSteps(asked.seen, seen)) {
      const said = pictureWithSoon(photoId, () => seen).then(
        (picture) => picture && renderEngine.lines(picture, 'gathered'),
      );
      asked = { seen, said };
      gatherings.set(source, asked);
    }
    const lines = await asked.said.catch((error) => {
      gatherings.delete(source);
      throw error;
    });
    const after = now(photoId);
    if (!lines || !after || wanted?.() === false) return null;
    const of = draft ?? after;
    if (sameSteps(read(of), asked.seen)) return { lines, of, source };
  }
}

/**
 * What makes a photo straight by itself, as the sliders of its own Lens
 * correction, or of `lens`, one that isn't: its perspective (`gather`), or
 * its turn alone (`level`), by its clearest lines.
 */
export async function findPerspective(
  photoId: string,
  by: LensBy,
  { lens, ...look }: LookFor & { lens?: string } = {},
): Promise<LinesSay<Stood>> {
  const photo = now(photoId);
  if (photo && !canStand(look.draft ?? photo, photo.source, lens)) {
    return { problem: 'moved' };
  }
  const say = (found: Stood | null): LinesSay<Stood> =>
    found ? { found } : { problem: 'moved' };
  if (by === 'level') {
    const read = (of: PhotoDocument) => lensLevelDocument(of, lens);
    const said = await leanIn(photoId, read, look);
    if (!said) return { problem: 'gone' };
    if (said.lines === null) return { problem: 'none' };
    return say(levelByLens(said.of, said.lines, said.source, lens));
  }
  const read = (of: PhotoDocument) => wallsDocument(of, lens);
  const said = await gatheredIn(photoId, read, look);
  if (!said) return { problem: 'gone' };
  if ('why' in said.lines) return { problem: said.lines.why };
  return say(standByGathered(said.of, said.lines, by, said.source, lens));
}
