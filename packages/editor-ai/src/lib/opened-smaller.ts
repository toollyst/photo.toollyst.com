import { openedSmallerNote, openedSmallerOf } from '@photo/editor';
import type { Size } from '@photo/engine';

/**
 * What an agent is told of a photo that opened smaller than its file (one
 * larger than this device edits yet): `openedSmaller`, or nothing.
 */
export function smallerOf(photoId: string): { openedSmaller?: string } {
  const opened = openedSmallerOf(photoId);
  return opened ? { openedSmaller: openedSmallerNote(opened) } : {};
}

type Imported = {
  id: string;
  name: string;
  smaller?: { from: Size; to: Size };
};

/** Imported works as the agent is told of them: each that opens smaller says so. */
export const importedForAgent = (imported: readonly Imported[]) =>
  imported.map(({ id, name, smaller }) => ({
    workId: id,
    name,
    ...(smaller ? { openedSmaller: openedSmallerNote(smaller) } : {}),
  }));

/** What the person is told of imported works that open smaller than their files; '' for none. */
export function importedSmallerWords(imported: readonly Imported[]): string {
  const count = imported.filter((each) => each.smaller).length;
  if (!count) return '';
  return count === 1
    ? 'One is larger than this app edits yet: it opens smaller.'
    : `${count} are larger than this app edits yet: they open smaller.`;
}
