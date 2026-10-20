/*
 * Google Fonts for text, on both threads: the render worker draws with
 * them and the main thread measures with them. A family loads from the
 * Google Fonts CDN the first time text uses it, and only the subsets its
 * letters need (a Korean font is split in many). Without the network the
 * text falls back to the device's fonts.
 */

import { readableFace } from '../../codecs/sfnt';

const CSS_URL = 'https://fonts.googleapis.com/css2';

/** The weights the editor draws with: Regular, Bold, Black. */
const ALL = [400, 700, 900];
const BOLD = [400, 700];
const ONE = [400];

const kind = (name: string, weights: number[], families: string[]) =>
  families.map((family) => ({ family, kind: name, weights }));

/**
 * Families offered, by kind, with which of the editor's weights each has:
 * asking Google for a weight a family lacks is refused, so a missing one
 * draws from the nearest it has.
 */
export const GOOGLE_FONTS: {
  family: string;
  kind: string;
  weights: number[];
}[] = [
  ...kind('Sans', ALL, [
    'Inter',
    'Roboto',
    'Montserrat',
    'Poppins',
    'Lato',
    'Nunito',
    'Raleway',
    'Work Sans',
    'DM Sans',
    'Rubik',
    'Geist',
  ]),
  ...kind('Sans', BOLD, ['Open Sans', 'Oswald', 'Bricolage Grotesque']),
  ...kind('Sans', ONE, ['Bebas Neue', 'Anton', 'Archivo Black']),
  ...kind('Serif', ALL, ['Playfair Display', 'Merriweather']),
  ...kind('Serif', BOLD, [
    'Lora',
    'Cormorant Garamond',
    'Libre Baskerville',
    'EB Garamond',
  ]),
  ...kind('Serif', ONE, ['DM Serif Display', 'Abril Fatface']),
  ...kind('Display', BOLD, [
    'Dancing Script',
    'Caveat',
    'Fredoka',
    'Comfortaa',
  ]),
  ...kind('Display', ONE, [
    'Pacifico',
    'Lobster',
    'Permanent Marker',
    'Bangers',
    'Righteous',
    'Great Vibes',
  ]),
  ...kind('Mono', ALL, ['Geist Mono']),
  ...kind('Mono', BOLD, ['Space Mono', 'JetBrains Mono', 'Fira Code']),
  ...kind('Korean', ALL, ['Noto Sans KR', 'Noto Serif KR']),
  ...kind('Korean', BOLD, ['Nanum Gothic', 'Nanum Myeongjo', 'Gaegu']),
  ...kind('Korean', ONE, [
    'Black Han Sans',
    'Do Hyeon',
    'Jua',
    'Gowun Dodum',
    'Nanum Pen Script',
  ]),
];

/** The weight to load and draw a family with: the asked one, or the nearest it has. */
export function weightFor(family: string, asked: number) {
  const weights =
    GOOGLE_FONTS.find((each) => each.family === family)?.weights ?? ONE;
  return weights.reduce((best, weight) =>
    Math.abs(weight - asked) < Math.abs(best - asked) ? weight : best,
  );
}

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
};

/** The thread's font set: the worker's, or the page's. */
function fontSet(): Fonts | null {
  const scope = globalThis as { fonts?: Fonts; document?: { fonts: Fonts } };
  return scope.fonts ?? scope.document?.fonts ?? null;
}

const familyParam = (family: string) =>
  encodeURIComponent(family).replace(/%20/g, '+');

/** Adds a family's faces at `weight`, a weight it has. */
async function register(fonts: Fonts, family: string, weight: number) {
  try {
    const response = await fetch(
      `${CSS_URL}?family=${familyParam(family)}:wght@${weight}&display=swap`,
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
          style: 'normal',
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
    return true;
  } catch {
    return false;
  }
}

/**
 * Makes sure a Google family can draw `text` at `weight` on this thread.
 * Resolves once it can, or once it is clear it can't (the text then uses
 * the fallback). A font file the photo holds is added from its bytes.
 * Does nothing for the device's own fonts.
 */
export async function ensureFont(
  font: unknown,
  weight: unknown,
  text: string,
): Promise<void> {
  const family = googleFamily(font);
  const fonts = fontSet();
  if (!fonts || typeof FontFace === 'undefined') return;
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
  const w = weightFor(family, Number(weight) || 400);
  const key = `${family}|${w}`;
  let ready = registered.get(key);
  if (!ready) {
    ready = register(fonts, family, w);
    registered.set(key, ready);
  }
  if (!(await ready)) return;
  try {
    await fonts.load(`${w} 40px "${family}"`, text || 'A');
  } catch {
    // A face that won't load: the fallback draws.
  }
}

/** The CSS font stack for a Google family: it, then the device's sans. */
export const googleStack = (family: string) =>
  `"${family}", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
