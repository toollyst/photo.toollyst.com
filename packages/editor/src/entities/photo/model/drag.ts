import type { LeftEdits } from '@photo/doc';

import type { HistoryEntry } from './types';

/**
 * One drag on the photo, from its press to its end: every edit made in it
 * is one undo entry, however long it rests on the way, and the next drag is
 * another. Taken back (Escape, a call, a second finger), it leaves the
 * photo and its history as they were, but for what others did meanwhile.
 */
export type Drag = {
  photoId: string;
  /** The undo entry its edits make. */
  key: string;
  /** The history as it began, to put back. */
  undo: readonly HistoryEntry[];
  redo: readonly HistoryEntry[];
  left: readonly LeftEdits<HistoryEntry>[];
};

/** The drag whose change is being made right now. */
let making: Drag | null = null;

/** The drag an edit of this photo belongs to, if a hand is making it. */
export const dragOn = (photoId: string): Drag | null =>
  making?.photoId === photoId ? making : null;

/** The edits from here on are the drag's (`null`: no drag's), for one whose changes come from handlers that aren't its own. */
export const setDragOn = (drag: Drag | null) => {
  making = drag;
};

/** Makes a change as part of a drag: the edits in it are the drag's. */
export function inDrag(drag: Drag, change: () => void) {
  const before = making;
  making = drag;
  try {
    change();
  } finally {
    making = before;
  }
}
