import type { Size } from '../core/types';
import type { TextBox } from './lines';

/** A line of text in a picture: where it is, in the picture's own pixels, and what it says. */
export type WordLine = TextBox & {
  text: string;
  /** How sure the model is of its letters, 0–1. */
  sure: number;
};

/** The lines of a picture so big, from the top. */
export type Words = Size & { lines: WordLine[] };
