import type { PhotoDocument } from '@photo/doc';

/*
 * The document each open photo's output file was last made from: its
 * steps and groups as its run had them. A run that fails, or one a newer
 * edit replaced, leaves the last one, so whoever takes the output for a
 * document (`render-steps.ts`) can tell it is that document's, not an
 * earlier one's.
 */

type MadeFrom = Pick<PhotoDocument, 'steps' | 'groups'>;

const madeFrom = new Map<string, MadeFrom>();

/** The run's output for `photoId` was made from `document`. */
export function noteOutputMadeFrom(photoId: string, document: MadeFrom) {
  madeFrom.set(photoId, { steps: document.steps, groups: document.groups });
}

/** Forgets what the photo's output was made from (it closed). */
export function forgetOutputMadeFrom(photoId: string) {
  madeFrom.delete(photoId);
}

/** Whether the photo's output was made from `document`, as it is (the same steps and groups). */
export function outputIsOf(photoId: string, document: MadeFrom): boolean {
  const made = madeFrom.get(photoId);
  return (
    !!made && made.steps === document.steps && made.groups === document.groups
  );
}
