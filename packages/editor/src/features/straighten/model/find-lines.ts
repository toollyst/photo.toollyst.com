import {
  canStand,
  levelDocument,
  type Perspective,
  type PhotoDocument,
  type StandBy,
  type Stood,
  sameSteps,
  standByGathered,
  standByWalls,
  wallsDocument,
} from '@photo/doc';
import { type LinesWanted, renderEngine } from '@photo/engine';

import {
  type Photo,
  pictureWithSoon,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * What a photo's own straight lines say: how far it leans, and the
 * perspective that stands its walls up. Looked for in a picture of the
 * photo made for it, so its layers, its undo and its results stay as they
 * are; nothing is put on the photo here.
 */

export type LinesProblem =
  /** No line long and clear enough: better nothing than a wrong turn. */
  | 'none'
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
 * The lines in the picture of what `read` takes of the photo, and the photo
 * they are of: looked for again when that changed meanwhile. Null once the
 * photo is closed or they aren't wanted.
 */
async function linesOf<What extends LinesWanted>(
  photoId: string,
  what: What,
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
    const lines = await renderEngine.lines(picture, what);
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
  const said = await linesOf(photoId, 'lean', levelDocument, look);
  if (!said) return { problem: 'gone' };
  return said.lines === null ? { problem: 'none' } : { found: said.lines };
}

/** The perspective that stands a photo's walls up, as the photo is seen. */
export async function findWalls(
  photoId: string,
  look: LookFor = {},
): Promise<LinesSay<Perspective>> {
  const photo = now(photoId);
  if (photo && !canStand(look.draft ?? photo, photo.source)) {
    return { problem: 'moved' };
  }
  const said = await linesOf(photoId, 'uprights', wallsDocument, look);
  if (!said) return { problem: 'gone' };
  const found = standByWalls(said.of, said.lines, said.source);
  return found ? { found } : { problem: 'none' };
}

/**
 * The perspective one of the buttons that straighten a photo by themselves
 * writes, by how what is built in it gathers (`gather`). `apart`: its left
 * and its right lean each its own way, and no perspective stands both up.
 */
export async function findPerspective(
  photoId: string,
  by: StandBy,
  look: LookFor = {},
): Promise<{ found: Stood } | { problem: LinesProblem | 'apart' }> {
  const photo = now(photoId);
  if (photo && !canStand(look.draft ?? photo, photo.source)) {
    return { problem: 'moved' };
  }
  const want = by === 'vertical' ? 'upright' : 'square';
  const said = await linesOf(photoId, want, wallsDocument, look);
  if (!said) return { problem: 'gone' };
  if ('why' in said.lines) return { problem: said.lines.why };
  const found = standByGathered(said.of, said.lines, by, said.source);
  return found ? { found } : { problem: 'moved' };
}
