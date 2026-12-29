import { type PhotoDocument, samePictureUpTo } from '@photo/doc';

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

type Document = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The document whose run last reported each step's picture, by photo and step. */
const stepsMadeFrom = new Map<string, Map<string, Document>>();
const waiting = new Set<() => void>();

/** Steps' pictures, as the store has them now, are of `document`. */
export function noteStepsMadeFrom(
  photoId: string,
  document: Document,
  stepIds: Iterable<string>,
) {
  let made = stepsMadeFrom.get(photoId);
  if (!made) {
    made = new Map();
    stepsMadeFrom.set(photoId, made);
  }
  for (const id of stepIds) made.set(id, document);
  for (const look of waiting) look();
}

/** The documents of the pictures drawn last of a photo's last step, by their chain. */
const drawnOf = new Map<string, Map<string, Document>>();
/** The stage is at most a few pictures behind. */
const MOST_DRAWN = 12;

/** The picture `chain` of the photo's last step is of `document`. */
export function noteDrawnOf(
  photoId: string,
  document: Document,
  chain: string,
) {
  const drawn = drawnOf.get(photoId) ?? new Map<string, Document>();
  drawnOf.set(photoId, drawn);
  drawn.delete(chain);
  drawn.set(chain, document);
  if (drawn.size > MOST_DRAWN) drawn.delete([...drawn.keys()][0]);
}

/**
 * The document a picture on the stage is of, by its chain; null for one
 * drawn long ago. What is drawn over the picture where its letters are goes
 * by this, not by the document a hand has changed since.
 */
export const documentDrawn = (
  photoId: string,
  chain: string,
): Document | null => drawnOf.get(photoId)?.get(chain) ?? null;

/** Forgets what the photo's pictures were made from (it closed). */
export function forgetStepsMadeFrom(photoId: string) {
  stepsMadeFrom.delete(photoId);
  drawnOf.delete(photoId);
  for (const look of waiting) look();
}

/** Whether the picture the store has after a step is that step's as `document` is, a preview or not. */
export function stepIsOf(
  photoId: string,
  document: Document,
  stepId: string,
): boolean {
  const made = stepsMadeFrom.get(photoId)?.get(stepId);
  return !!made && samePictureUpTo(document, made, stepId);
}

/** Calls `look` as steps' pictures come in, until what it returns is called. */
export function onStepsMade(look: () => void): () => void {
  waiting.add(look);
  return () => {
    waiting.delete(look);
  };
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
