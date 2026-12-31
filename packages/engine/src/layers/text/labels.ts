import type { PathData } from '../../core/path/vector-path';
import { PathRecorder } from '../shape/to-path';
import { type OutlineFace, topToBaseline, traceGlyph } from './outline';
import { outlineFaces } from './outline-fonts';
import { glyphOf } from './shape';

/*
 * Short words set at points (a graph's names and numbers) as outlines from
 * their font's files, so a vector file draws them as the canvas does.
 * Each hangs from its point by its alignment; widths are the font's own
 * advances (no kerning). Only fonts whose files can be read (Google
 * families) have outlines.
 */

/** A word at (x, y), `px` big, hanging from that point. */
export type PlacedWord = {
  text: string;
  x: number;
  y: number;
  px: number;
  align: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
};

/** Where a word's em box starts, from the point it hangs from: its top. */
export const wordTop = (word: Pick<PlacedWord, 'y' | 'px' | 'valign'>) =>
  word.valign === 'top'
    ? word.y
    : word.valign === 'middle'
      ? word.y - word.px / 2
      : word.y - word.px;

/** A space's width when the font has no glyph for it, in ems. */
const SPACE = 0.25;

/**
 * Each word's outline from the font files in `faces`, in the same units
 * as the words' points; null when a letter is in none of them (the canvas
 * would draw it in another font).
 */
export function wordOutlines(
  faces: OutlineFace[],
  words: readonly PlacedWord[],
): PathData[] | null {
  if (!faces.length) return words.length ? null : [];
  const outlines: PathData[] = [];
  for (const word of words) {
    const letters: { char: string; advance: number }[] = [];
    let width = 0;
    for (const char of word.text) {
      const found = glyphOf(faces, char);
      if (!found && !/\s/.test(char)) return null;
      const advance = found
        ? ((found.glyph.advanceWidth ?? 0) * word.px) /
          found.face.font.unitsPerEm
        : word.px * SPACE;
      letters.push({ char, advance });
      width += advance;
    }
    const start =
      word.align === 'left'
        ? word.x
        : word.align === 'right'
          ? word.x - width
          : word.x - width / 2;
    const baseline = wordTop(word) + topToBaseline(faces[0].font, word.px);
    const recorder = new PathRecorder();
    let at = start;
    for (const { char, advance } of letters) {
      const found = glyphOf(faces, char);
      if (found) {
        const pen = at;
        traceGlyph(
          recorder,
          found.glyph.getPath(0, 0, word.px).commands,
          (gx, gy) => ({ x: pen + gx, y: baseline + gy }),
        );
      }
      at += advance;
    }
    outlines.push(
      recorder.subpaths.filter((subpath) => subpath.points.length > 1),
    );
  }
  return outlines;
}

/**
 * Words' outlines in `font` (a font value: `g:<family>`) at `weight`,
 * its files loaded for their letters; null when the font is the device's
 * own, its files did not load, or a letter is missing.
 */
export async function outlineWords(
  font: unknown,
  weight: number,
  words: readonly PlacedWord[],
): Promise<PathData[] | null> {
  if (!words.length) return [];
  const faces = await outlineFaces(
    font,
    weight,
    words.map((word) => word.text).join(''),
  );
  return faces ? wordOutlines(faces, words) : null;
}
