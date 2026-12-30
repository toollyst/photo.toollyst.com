import type { Together } from './types';

/*
 * The layers whose values are set together: the column shows those of
 * `lead`, and an edit that changes values of it alone changes them on the
 * others of `ids` too (`doc`'s `spreadOver`), as the store makes it. Said by
 * the column while it shows several.
 */

let now: Together | null = null;

export const setTogether = (together: Together | null) => {
  now = together;
};

export const togetherOn = (photoId: string): Together | null =>
  now?.photoId === photoId ? now : null;
