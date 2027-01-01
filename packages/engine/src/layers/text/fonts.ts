/*
 * Google Fonts for text, on both threads: the render worker draws with
 * them and the main thread measures with them. A family loads from the
 * Google Fonts CDN the first time text uses it, and only the subsets its
 * letters need (a Korean font is split in many). Without the network the
 * text falls back to the device's fonts.
 */

import { readableFace } from '../../codecs/sfnt';
import { fontDirectory } from './font-directory';

const CSS_URL = 'https://fonts.googleapis.com/css2';

/** Every weight, Thin to Black. */
const ALL = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const span = (from: number, to: number) =>
  ALL.filter((weight) => weight >= from && weight <= to);
const ONE = [400];

type GoogleFont = {
  family: string;
  kind: string;
  /** The weights it has: asking Google for another is refused. */
  weights: number[];
  /** Whether it has italics, at each of its weights. */
  italic: boolean;
};

const font = (
  kind: string,
  family: string,
  weights: number[],
  italic = false,
): GoogleFont => ({ family, kind, weights, italic });

/**
 * Families offered, by kind, with the weights and italics each has (as
 * Google and Fontsource serve them both): a weight a family lacks draws
 * from the nearest it has, and italic without italics is slanted.
 */
export const GOOGLE_FONTS: GoogleFont[] = [
  font('Sans', 'Inter', ALL, true),
  font('Sans', 'Roboto', ALL, true),
  font('Sans', 'Montserrat', ALL, true),
  font('Sans', 'Poppins', ALL, true),
  font('Sans', 'Lato', [100, 300, 400, 700, 900], true),
  font('Sans', 'Nunito', span(200, 900), true),
  font('Sans', 'Raleway', ALL, true),
  font('Sans', 'Work Sans', ALL, true),
  font('Sans', 'DM Sans', ALL, true),
  font('Sans', 'Rubik', span(300, 900), true),
  font('Sans', 'Geist', ALL, true),
  font('Sans', 'Open Sans', span(300, 800), true),
  font('Sans', 'Oswald', span(200, 700)),
  font('Sans', 'Bricolage Grotesque', span(200, 800)),
  font('Sans', 'Bebas Neue', ONE),
  font('Sans', 'Anton', ONE),
  font('Sans', 'Archivo Black', ONE),
  font('Serif', 'Playfair Display', span(400, 900), true),
  font('Serif', 'Merriweather', span(300, 900), true),
  font('Serif', 'Lora', span(400, 700), true),
  font('Serif', 'Cormorant Garamond', span(300, 700), true),
  font('Serif', 'Libre Baskerville', span(400, 700), true),
  font('Serif', 'EB Garamond', span(400, 800), true),
  font('Serif', 'DM Serif Display', ONE, true),
  font('Serif', 'Abril Fatface', ONE),
  font('Display', 'Dancing Script', span(400, 700)),
  font('Display', 'Caveat', span(400, 700)),
  font('Display', 'Fredoka', span(300, 700)),
  font('Display', 'Comfortaa', span(300, 700)),
  font('Display', 'Pacifico', ONE),
  font('Display', 'Lobster', ONE),
  font('Display', 'Permanent Marker', ONE),
  font('Display', 'Bangers', ONE),
  font('Display', 'Righteous', ONE),
  font('Display', 'Great Vibes', ONE),
  font('Mono', 'Geist Mono', ALL, true),
  font('Mono', 'Space Mono', [400, 700], true),
  font('Mono', 'JetBrains Mono', span(100, 800), true),
  font('Mono', 'Fira Code', span(300, 700)),
  font('Korean', 'Noto Sans KR', ALL),
  font('Korean', 'Noto Serif KR', span(200, 900)),
  font('Korean', 'Nanum Gothic', [400, 700, 800]),
  font('Korean', 'Nanum Myeongjo', [400, 700, 800]),
  font('Korean', 'Gaegu', [300, 400, 700]),
  font('Korean', 'Black Han Sans', ONE),
  font('Korean', 'Do Hyeon', ONE),
  font('Korean', 'Jua', ONE),
  font('Korean', 'Gowun Dodum', ONE),
  font('Korean', 'Nanum Pen Script', ONE),
];

/** What each family has: those offered first, and every one once the list of them is here. */
const known = new Map<string, Pick<GoogleFont, 'weights' | 'italic'>>(
  GOOGLE_FONTS.map((each) => [each.family, each]),
);

/** Every Google family, known by name from then on; none while there is no connection. */
export async function googleFamilies() {
  const all = await fontDirectory();
  for (const each of all)
    if (!known.has(each.family)) known.set(each.family, each);
  return all;
}

/** Makes sure what weights and italics a font has is known: any family of Google's may be asked for by name. */
export async function knowFont(font: unknown) {
  const family = googleFamily(font);
  if (family && !known.has(family)) await googleFamilies();
}

/** The weights a Google font has; null for another font. */
export const weightsOf = (font: unknown): number[] | null => {
  const family = googleFamily(font);
  return family === null ? null : (known.get(family)?.weights ?? ONE);
};

/** The weight to load and draw a family with: the asked one, or the nearest it has. */
export function weightFor(family: string, asked: number) {
  const weights = known.get(family)?.weights ?? ONE;
  return weights.reduce((best, weight) =>
    Math.abs(weight - asked) < Math.abs(best - asked) ? weight : best,
  );
}

/**
 * Whether italic text in `font` draws with the font's own italics: a
 * Google family that has them. Any other font (a device kind, a font file,
 * an installed font: one face, or one we can't outline the same) is
 * slanted instead, the same on the canvas and in outlines.
 */
export const hasItalics = (font: unknown) => {
  const family = googleFamily(font);
  return family !== null && known.get(family)?.italic === true;
};

/** Whether text with these values draws in the font's own italics. */
export const drawsItalics = (props: { font?: unknown; italic?: unknown }) =>
  props.italic === true && hasItalics(props.font);

/** Whether text with these values is slanted, its font having no italics. */
export const slanted = (props: { font?: unknown; italic?: unknown }) =>
  props.italic === true && !hasItalics(props.font);

/** A font value that names a Google family: `g:<family>`. */
export const GOOGLE_FONT = 'g:';

export const googleFamily = (font: unknown): string | null =>
  typeof font === 'string' && font.startsWith(GOOGLE_FONT)
    ? font.slice(GOOGLE_FONT.length)
    : null;

/**
 * A font value that names a font file the photo holds, by its asset id:
 * `a:<id>` (a person's .ttf, .otf or .woff, as Photoshop uses any font
 * installed). Each file is one face, drawn as it is (never made bolder).
 */
export const FILE_FONT = 'a:';

export const fileFontAsset = (font: unknown): string | null =>
  typeof font === 'string' &&
  font.startsWith(FILE_FONT) &&
  font.length > FILE_FONT.length
    ? font.slice(FILE_FONT.length)
    : null;

/**
 * A font value that names a font installed on the device, by its PostScript
 * name: `l:<name>` (Photoshop's installed fonts). Only the name is kept,
 * never a copy of the person's font: each thread reads its bytes from the
 * device when it draws, and a device without it draws the fallback.
 */
export const LOCAL_FONT = 'l:';

export const localFontName = (font: unknown): string | null =>
  typeof font === 'string' &&
  font.startsWith(LOCAL_FONT) &&
  font.length > LOCAL_FONT.length
    ? font.slice(LOCAL_FONT.length)
    : null;

/** A font drawn from bytes this thread reads: a file the photo holds, or one installed. */
export type HeldFont =
  | { kind: 'file'; id: string }
  | { kind: 'local'; name: string };

export function heldFont(font: unknown): HeldFont | null {
  const id = fileFontAsset(font);
  if (id) return { kind: 'file', id };
  const name = localFontName(font);
  return name ? { kind: 'local', name } : null;
}

/** The CSS family a held font draws with, the same on either thread. */
export const heldFamily = (held: HeldFont) =>
  held.kind === 'file' ? `tf-${held.id}` : `tl-${held.name}`;

/** The CSS family a font file draws with, the same on either thread. */
export const fileFamily = (assetId: string) =>
  heldFamily({ kind: 'file', id: assetId });

/** Whether a font's files can be read (for outlines, OpenType): a Google family's, a font file's or an installed font's. */
export const readableFont = (font: unknown) =>
  googleFamily(font) !== null || heldFont(font) !== null;

type FontFileReader = (assetId: string) => Promise<Blob | null> | Blob | null;

let fontFiles: FontFileReader | null = null;
let localFonts: FontFileReader | null = null;

/** How this thread reads a font file the photo holds: the worker's assets, the editor's. */
export function readFontFilesWith(read: FontFileReader | null) {
  fontFiles = read;
}

/** How this thread reads an installed font, by its PostScript name: the device, or the window for the worker. */
export function readLocalFontsWith(read: FontFileReader | null) {
  localFonts = read;
}

/** Whether this thread can read installed fonts. */
export const readsLocalFonts = () => localFonts !== null;

async function bytesOf(
  read: FontFileReader | null,
  key: string,
): Promise<ArrayBuffer | null> {
  try {
    const blob = await read?.(key);
    return blob ? await blob.arrayBuffer() : null;
  } catch {
    return null;
  }
}

/** A font file's bytes, or null when this thread doesn't have it. */
export const fontFileBytes = (assetId: string) => bytesOf(fontFiles, assetId);

/**
 * A held font's bytes, or null when this thread (or device) doesn't have
 * it. An installed font comes out as one face both the browser and
 * opentype.js read (out of a collection, its character map readable).
 */
export async function heldFontBytes(
  held: HeldFont,
): Promise<ArrayBuffer | null> {
  if (held.kind === 'file') return bytesOf(fontFiles, held.id);
  const bytes = await bytesOf(localFonts, held.name);
  return bytes && readableFace(bytes, held.name);
}

type Fonts = {
  add(face: FontFace): void;
  load(font: string, text?: string): Promise<FontFace[]>;
  addEventListener?(type: 'loadingdone', heard: () => void): void;
};

let epoch = 0;
const heard = new WeakSet<Fonts>();
const told = new Set<() => void>();

/**
 * Counts up each time a font may measure otherwise than it did: a width
 * measured before is measured again.
 */
export const fontEpoch = () => epoch;

/** A font came: letters may measure otherwise. */
export function fontsCame() {
  epoch += 1;
  for (const each of [...told]) each();
}

/** Calls `hear` each time one does, until what it returns is called. */
export function onFonts(hear: () => void): () => void {
  told.add(hear);
  return () => {
    told.delete(hear);
  };
}

/** The thread's font set: the worker's, or the page's. */
function fontSet(): Fonts | null {
  const scope = globalThis as { fonts?: Fonts; document?: { fonts: Fonts } };
  const found = scope.fonts ?? scope.document?.fonts ?? null;
  if (found && !heard.has(found)) {
    heard.add(found);
    found.addEventListener?.('loadingdone', fontsCame);
  }
  return found;
}

const familyParam = (family: string) =>
  encodeURIComponent(family).replace(/%20/g, '+');

/** Adds a family's faces at `weight`, a weight it has, upright or in its italics. */
async function register(
  fonts: Fonts,
  family: string,
  weight: number,
  italic: boolean,
) {
  const axes = italic ? `ital,wght@1,${weight}` : `wght@${weight}`;
  try {
    const response = await fetch(
      `${CSS_URL}?family=${familyParam(family)}:${axes}&display=swap`,
    );
    if (!response.ok) return false;
    const css = await response.text();
    let added = 0;
    for (const [, block] of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
      const src = /src:\s*url\(([^)]+)\)/.exec(block)?.[1];
      if (!src) continue;
      const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
      const faceWeight = /font-weight:\s*(\d+)/.exec(block)?.[1];
      fonts.add(
        new FontFace(family, `url(${src.replace(/['"]/g, '')})`, {
          weight: faceWeight ?? String(weight),
          style: italic ? 'italic' : 'normal',
          display: 'swap',
          ...(range ? { unicodeRange: range.trim() } : {}),
        }),
      );
      added += 1;
    }
    return added > 0;
  } catch {
    return false;
  }
}

const registered = new Map<string, Promise<boolean>>();
/** The letters each face was loaded for: asked for again, they are there. */
const lettersHere = new Map<string, Set<string>>();

/** Adds a held font's face, the whole weight range its own. */
async function registerHeld(fonts: Fonts, held: HeldFont) {
  const bytes = await heldFontBytes(held);
  if (!bytes) return false;
  try {
    const face = new FontFace(heldFamily(held), bytes, {
      weight: '1 1000',
      style: 'normal',
    });
    await face.load();
    fonts.add(face);
    fontsCame();
    return true;
  } catch {
    return false;
  }
}

/**
 * Makes sure a Google family can draw `text` at `weight` on this thread,
 * in its italics when `italic` and it has them.
 * Resolves once it can, or once it is clear it can't (the text then uses
 * the fallback). A font file the photo holds is added from its bytes.
 * Does nothing for the device's own fonts.
 */
export async function ensureFont(
  font: unknown,
  weight: unknown,
  text: string,
  italic?: unknown,
): Promise<void> {
  const family = googleFamily(font);
  const fonts = fontSet();
  if (!fonts || typeof FontFace === 'undefined') return;
  const emoji = family === EMOJI_FAMILY ? '' : emojiIn(text);
  if (emoji) await ensureFont(`${GOOGLE_FONT}${EMOJI_FAMILY}`, 400, emoji);
  const held = heldFont(font);
  if (held) {
    const key = String(font);
    let ready = registered.get(key);
    if (!ready) {
      ready = registerHeld(fonts, held);
      registered.set(key, ready);
      // A file not there yet (its asset on the way) is tried again next time.
      void ready.then((done) => {
        if (!done) registered.delete(key);
      });
    }
    await ready;
    return;
  }
  if (!family) return;
  await knowFont(font);
  const w = weightFor(family, Number(weight) || 400);
  const it = drawsItalics({ font, italic });
  const key = `${family}|${w}${it ? '|italic' : ''}`;
  let ready = registered.get(key);
  if (!ready) {
    ready = register(fonts, family, w, it);
    registered.set(key, ready);
  }
  let here = lettersHere.get(key);
  const missing: string[] = [];
  for (const letter of new Set(text || 'A')) {
    if (!here?.has(letter)) missing.push(letter);
  }
  if (!missing.length) return;
  if (!(await ready)) return;
  try {
    await fonts.load(
      `${it ? 'italic ' : ''}${w} 40px "${family}"`,
      missing.join(''),
    );
    here = lettersHere.get(key) ?? new Set();
    lettersHere.set(key, here);
    for (const letter of missing) here.add(letter);
    fontsCame();
  } catch {
    // A face that won't load: the fallback draws.
  }
}

/** Emoji are drawn in one font everywhere, whatever a device's own look like. */
const EMOJI_FAMILY = 'Noto Color Emoji';
/** What ends every font stack. */
export const EMOJI_STACK = `"${EMOJI_FAMILY}"`;
const EMOJI =
  /\p{Emoji_Presentation}|\p{Emoji}\ufe0f|\p{Emoji_Modifier_Base}\p{Emoji_Modifier}/gu;

/** The emoji of a text, with what joins and colors them. */
const emojiIn = (text: string) =>
  text.match(EMOJI) ? text.replace(/[\p{L}\p{N}\s\p{P}]/gu, '') : '';

/** The CSS font stack for a Google family: it, then the device's sans. */
export const googleStack = (family: string) =>
  `"${family}", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif, ${EMOJI_STACK}`;
