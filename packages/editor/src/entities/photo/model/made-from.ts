import type { PhotoDocument } from '@photo/doc';

/*
 * What each open photo's output file was last made from: its steps and
 * groups as its run had them, and what the photos its layers read showed
 * then. A run that fails, or one a newer edit replaced, leaves the last
 * one, so whoever takes the output for a document (`render-steps.ts`) can
 * tell it is that document's, not an earlier one's, nor one made from an
 * earlier picture of a photo it reads.
 */

/**
 * What the photos a run read showed, by id: their output's chain, the
 * worker's identity of what a photo shows (`photoChain`, which the steps
 * reading it key their results by); undefined for one with no output yet.
 */
export type PhotosRead = ReadonlyMap<string, string | undefined>;

type MadeFrom = Pick<PhotoDocument, 'steps' | 'groups'> & {
  /** The output's chain (`onOutput`). */
  chain: string;
  /** Null when one of them was still computing as the run began: unknown. */
  reads: PhotosRead | null;
};

const madeFrom = new Map<string, MadeFrom>();

/**
 * What the photos `photoIds` show now, for a run about to read them: null
 * when one is computing, whose picture the run may or may not get.
 */
export function photosRead(
  photoIds: string[],
  computing: (photoId: string) => boolean,
): PhotosRead | null {
  const reads = new Map<string, string | undefined>();
  for (const id of photoIds) {
    if (computing(id)) return null;
    reads.set(id, madeFrom.get(id)?.chain);
  }
  return reads;
}

/** The run's output for `photoId` was made from `document`, as `chain`, reading `reads`. */
export function noteOutputMadeFrom(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
  chain: string,
  reads: PhotosRead | null,
) {
  madeFrom.set(photoId, {
    steps: document.steps,
    groups: document.groups,
    chain,
    reads,
  });
}

/** Forgets what the photo's output was made from (it closed). */
export function forgetOutputMadeFrom(photoId: string) {
  madeFrom.delete(photoId);
}

/**
 * Whether the photo's output was made from `document`, as it is (the same
 * steps and groups), and from the photos it reads as they are now.
 */
export function outputIsOf(
  photoId: string,
  document: Pick<PhotoDocument, 'steps' | 'groups'>,
): boolean {
  const made = madeFrom.get(photoId);
  if (
    !made?.reads ||
    made.steps !== document.steps ||
    made.groups !== document.groups
  ) {
    return false;
  }
  for (const [id, chain] of made.reads) {
    if (madeFrom.get(id)?.chain !== chain) return false;
  }
  return true;
}
