import { aimedAt, changePicked, deselect, maskHeld } from '@photo/editor';
import type { AreaShape, NamedBox } from '@photo/engine';
import { create } from 'zustand';

import { findNamed } from './find';
import { useLastPick } from './find-values';

export type Named = Extract<AreaShape, { kind: 'named' }>;

/** The words asked for last: what the field has, whichever way they were asked; and whether it is open. */
export const useWords = create<{ words: string; open: boolean }>(() => ({
  words: '',
  open: false,
}));

export const openWords = () => useWords.setState({ open: true });

/** Finds the things called so. */
export function askNamed(photoId: string, words: string) {
  useWords.setState({ words, open: true });
  const asked = words.trim();
  if (asked) void findNamed(photoId, asked);
}

/** What was found last by its name on a photo, each of it selected or left out; null when that isn't what was selected last. */
export const useNamed = (photoId: string): Named | null =>
  useLastPick(photoId, 'named');

/** Them with one left out, or put back. */
export const toggled = (boxes: readonly NamedBox[], at: number) =>
  boxes.map(
    ({ off, ...box }, i): NamedBox =>
      (i === at) === !!off ? box : { ...box, off: true },
  );

/**
 * Takes one of them out of the selection, or puts it back. With none left
 * nothing is selected, where there is nothing else.
 */
export function toggleNamed(photoId: string, { boxes }: Named, at: number) {
  const next = boxes.map(
    ({ off, ...box }, i): NamedBox =>
      (i === at) === !!off ? box : { ...box, off: true },
  );
  const area = aimedAt(photoId)?.area;
  if (
    next.every(({ off }) => off) &&
    area?.parts.length === 1 &&
    !maskHeld(photoId)
  ) {
    deselect(photoId);
  } else changePicked(photoId, { boxes: next });
}
