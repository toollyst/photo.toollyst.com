import type { PhotoDocument } from '../document';
import type { Again } from './again';

export type HistoryEntry = {
  /** Its own, however it is changed by what merges into it. */
  id: string;
  label: string;
  before: PhotoDocument;
  after: PhotoDocument;
  /** Edits with the same key close together merge into one undo step. */
  key?: string;
  at: number;
  /** Who made it and what they said, when an agent did. */
  note?: EditNote;
  /** What it asked of the photo, for an action to ask another. */
  again?: Again;
};

/** An agent's words on an edit: who, the tool it called and what it told the person; and how many edits it is, a script's made as one. */
export type EditNote = {
  by?: string;
  tool?: string;
  say?: string;
  edits?: number;
};
