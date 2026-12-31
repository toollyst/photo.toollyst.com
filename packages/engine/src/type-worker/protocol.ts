import type { PathData } from '../core/path/vector-path';
import type { FontMatch } from '../reading/match';
import type { Strip } from '../reading/strip';

/*
 * Messages of the type worker: the thread a line of text is taken apart on
 * and its font looked for, a second or two, apart from the window and from
 * the render worker. The window keeps it a while for the next line, whose
 * fonts are there by then.
 */

/** An installed font to try: its PostScript name, and the family it is a face of. */
export type InstalledFace = { name: string; family: string };

export type TypeRequest = {
  /** The line, level, with `rim` pixels of what is round it on every side. */
  strip: Strip;
  rim: number;
  text: string;
  installed: readonly InstalledFace[];
};

export type LineSet = {
  color: [number, number, number];
  /** How far it is still turned in the strip, in degrees clockwise. */
  lean: number;
  /** Where the letters' ink is, in pixels of the strip turned back by that. */
  ink: { left: number; top: number; right: number; bottom: number };
  /** What to take away for the line to be gone, 0–1 of the strip. */
  hole: PathData;
  /** What is behind it is a plain wall, paper or a sky, which can simply run on. */
  plain: boolean;
  /** The fonts most like it, a family once, the most alike first. */
  fonts: FontMatch[];
};

/** Null: nothing in the strip stands apart from the rest. */
export type TypeMessage = { id: number } & (
  | { found: LineSet | null }
  | { error: string }
);

export type TypeAsk = TypeRequest & { id: number };
