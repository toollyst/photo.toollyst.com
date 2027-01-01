import { deviceFace } from './device-faces';
import { googleFamily, heldFont } from './fonts';
import type { OutlineFont } from './outline';
import { outlineFaces, rulesOfFont } from './outline-fonts';
import { glyphAlternates } from './shape';

/*
 * What letters a font has, for a hand to pick from (Illustrator's Glyphs
 * panel): read from its files. A Google family is many files of a stretch
 * of letters each; one with more than `FEW` (Korean, Chinese) says what it
 * has by those stretches, its files read only as its letters are drawn.
 */

const FEW = 24;

/** Nothing to see: controls, and letters no font is asked to draw. */
const DRAWN = /^[^\p{C}\p{Z}]$|^[\u00ad\u200c\u200d]$/u;

type Mapped = OutlineFont & {
  tables: { cmap?: { glyphIndexMap?: Record<string, number> } };
};

const lettersOfFile = (font: OutlineFont): number[] =>
  Object.keys((font as Mapped).tables.cmap?.glyphIndexMap ?? {}).map(Number);

const sorted = (codes: Iterable<number>) =>
  [...new Set(codes)]
    .filter((code) => DRAWN.test(String.fromCodePoint(code)))
    .sort((a, b) => a - b);

const found = new Map<string, Promise<number[] | null>>();

/**
 * Every letter (code point) a text's font has at a weight, in order; null
 * when its files can't be read (the device's own fonts where they aren't
 * given, or offline).
 */
export function fontLetters(
  font: unknown,
  weight: unknown,
): Promise<number[] | null> {
  const key = `${font}|${weight}`;
  let letters = found.get(key);
  if (!letters) {
    letters = readLetters(font, weight);
    found.set(key, letters);
    // Tried again once what was missing may be here.
    void letters.then((codes) => {
      if (!codes) found.delete(key);
    });
  }
  return letters;
}

async function readLetters(font: unknown, weight: unknown) {
  if (!googleFamily(font)) {
    const held = heldFont(font) ?? (await deviceFace(font, weight));
    const faces = held && (await outlineFaces(font, weight, 'A'));
    return faces
      ? sorted(faces.flatMap((face) => lettersOfFile(face.font)))
      : null;
  }
  const rules = await rulesOfFont(font, weight);
  if (!rules?.length) return null;
  const all = rules.flatMap(({ ranges }) =>
    (ranges ?? []).flatMap(([from, to]) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i),
    ),
  );
  if (rules.length > FEW) return sorted(all);
  const faces = await outlineFaces(
    font,
    weight,
    // A letter of each file, for all of them.
    rules
      .map(({ ranges }) => String.fromCodePoint(ranges?.[0]?.[0] ?? 65))
      .join(''),
  );
  return faces && sorted(faces.flatMap((face) => lettersOfFile(face.font)));
}

/** How many other forms a letter has in a font (`alternate` 1 to that), 0 for none. */
export async function letterForms(
  font: unknown,
  weight: unknown,
  letter: string,
): Promise<number> {
  const faces = await outlineFaces(font, weight, letter);
  return faces ? glyphAlternates(faces, letter) : 0;
}
