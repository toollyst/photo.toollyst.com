import { importCode } from '../../core/import-code';
import type { FontAxes } from '../../core/text/font-variations';
import { isComplex } from '../../core/text/scripts';
import type { Size } from '../../core/types';
import { appearanceHasEffects } from '../appearance';
import { deviceFace, isDeviceFont } from './device-faces';
import { hasTextEffects, withTextEffects } from './effects';
import {
  drawsItalics,
  ensureFont,
  fontsCame,
  googleFamily,
  type HeldFont,
  heldFont,
  heldFontBytes,
  knowFont,
  readableFont,
  weightFor,
} from './fonts';
import { readFrom, readyToShape } from './harfbuzz';
import { ensureHyphenation } from './hyphenation';
import {
  canvasMeasurer,
  isOutlinable,
  isOutlineProblem,
  layoutOutline,
  type OutlineFace,
  type OutlineFont,
  type OutlineProblem,
  settersOf,
  type TextOutline,
  textOutline,
} from './outline';
import type { Measurer } from './plan';
import { fontKey, fontsOf, isRich, richText } from './rich';
import { textFeatures } from './shape';
import { fontAxesOf } from './variable';

/*
 * The font files text outlines are read from, on either thread. The
 * browser draws Google families from Google's own files (WOFF2), which
 * need a Brotli decoder to read; the same families are on jsDelivr as
 * Fontsource packages in WOFF, which opentype.js reads as they are. Both
 * the parser and the files load from jsDelivr the first time text is
 * outlined, at pinned versions, and only the files for the letters used.
 */

/** opentype.js, its ES module build: reads WOFF, TTF and OTF. */
const OPENTYPE_URL =
  'https://cdn.jsdelivr.net/npm/opentype.js@2.0.0/dist/opentype.min.mjs';

/** Fontsource packages are versioned together; every family offered is at this one. */
const FONTSOURCE_VERSION = '5.3.0';

/** A family's Fontsource CSS for one weight, upright or italic: its faces, a file per range of letters. */
export const fontsourceCss = (family: string, weight: number, italic = false) =>
  `https://cdn.jsdelivr.net/npm/@fontsource/${family
    .toLowerCase()
    .replace(
      /\s+/g,
      '-',
    )}@${FONTSOURCE_VERSION}/${weight}${italic ? '-italic' : ''}.css`;

/** What of opentype.js (its module) is used here. */
type OpenType = { parse(buffer: ArrayBuffer): OutlineFont };

let opentype: Promise<OpenType> | null = null;

/** opentype.js, loaded the first time text is outlined. */
function loadOpenType(): Promise<OpenType> {
  opentype ??= importCode<OpenType>(OPENTYPE_URL).then(
    (module: OpenType) => module,
    (error: unknown) => {
      // Let the next try load it again, e.g. once the connection is back.
      opentype = null;
      throw error;
    },
  );
  return opentype;
}

/** A face of a CSS file: its WOFF file and the code points it has. */
export type FaceRule = { url: string; ranges: [number, number][] | null };

/** `U+0000-00FF, U+0131, U+3?? …` as ranges of code points. */
export function parseUnicodeRange(value: string): [number, number][] {
  return value
    .split(',')
    .map((part) => part.trim().replace(/^u\+/i, ''))
    .filter(Boolean)
    .flatMap((part): [number, number][] => {
      if (part.includes('?')) {
        return [
          [
            Number.parseInt(part.replace(/\?/g, '0'), 16),
            Number.parseInt(part.replace(/\?/g, 'f'), 16),
          ],
        ];
      }
      const [from, to = from] = part.split('-');
      const a = Number.parseInt(from, 16);
      const b = Number.parseInt(to, 16);
      return Number.isFinite(a) && Number.isFinite(b) ? [[a, b]] : [];
    });
}

/**
 * The faces of a CSS file at `base`: each one's WOFF (or else TrueType or
 * OpenType) file, and its unicode-range. WOFF2-only faces are left out:
 * opentype.js can't read them.
 *
 * Only files beside the CSS, in its package at its pinned version: they
 * are not checked by SHA-256 like the engine's other CDN data, since any
 * Google family can be asked for, each in many letter ranges (AGENTS.md,
 * RT-54), so the version in the address is what pins them.
 */
export function parseFaceRules(css: string, base: string): FaceRule[] {
  const folder = new URL('./', base).href;
  const rules: FaceRule[] = [];
  for (const [, block] of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const sources = [
      ...block.matchAll(
        /url\(\s*['"]?([^'")]+)['"]?\s*\)\s*format\(\s*['"]?([\w-]+)['"]?\s*\)/g,
      ),
    ];
    const readable = sources.find(([, , format]) =>
      ['woff', 'truetype', 'opentype'].includes(format.toLowerCase()),
    );
    if (!readable) continue;
    const url = new URL(readable[1], base).href;
    if (!url.startsWith(folder)) continue;
    const range = /unicode-range:\s*([^;]+);?/i.exec(block)?.[1];
    rules.push({
      url,
      ranges: range ? parseUnicodeRange(range) : null,
    });
  }
  return rules;
}

/** The rules whose letters `text` uses, in their order. */
export function rulesFor(rules: FaceRule[], text: string): FaceRule[] {
  const codes = new Set(Array.from(text, (char) => char.codePointAt(0) ?? 0));
  return rules.filter(
    (rule) =>
      !rule.ranges ||
      [...codes].some((code) =>
        (rule.ranges as [number, number][]).some(
          ([from, to]) => code >= from && code <= to,
        ),
      ),
  );
}

const sheets = new Map<string, Promise<FaceRule[]>>();
const files = new Map<string, Promise<OutlineFont | null>>();

async function sheetOf(url: string): Promise<FaceRule[]> {
  let sheet = sheets.get(url);
  if (!sheet) {
    sheet = fetch(url).then(async (response) => {
      if (!response.ok)
        throw new Error(`The font list did not load (${response.status}).`);
      return parseFaceRules(await response.text(), url);
    });
    sheets.set(url, sheet);
    // A failure is tried again next time.
    sheet.catch(() => sheets.delete(url));
  }
  return sheet;
}

function fileOf(lib: OpenType, url: string): Promise<OutlineFont | null> {
  let file = files.get(url);
  if (!file) {
    file = fetch(url)
      .then((response) => (response.ok ? response.arrayBuffer() : null))
      .then((buffer) => (buffer ? readFrom(lib.parse(buffer), buffer) : null))
      .catch(() => null);
    files.set(url, file);
    file.then((font) => {
      if (!font) files.delete(url);
    });
  }
  return file;
}

/** What a font file says it is. */
export type FontFileInfo = { family: string; style: string; name: string };

type Names = Record<string, Record<string, string> | undefined>;
type Named = {
  /** Names by platform (opentype.js 1.3 and later), or by key. */
  names?: Names | Record<string, Names | undefined>;
  getEnglishName?(key: string): string | undefined;
};

/**
 * A font file's family and style from its names (TTF, OTF, WOFF); null when
 * opentype.js can't read it (WOFF2: the browser still draws it).
 */
export async function readFontFile(
  bytes: ArrayBuffer,
): Promise<FontFileInfo | null> {
  try {
    const font = (await loadOpenType()).parse(bytes) as unknown as Named;
    const tables = font.names ?? {};
    const byKey = (key: string, names: Names | undefined) => {
      const all = names?.[key];
      return all ? (all.en ?? Object.values(all)[0] ?? '') : '';
    };
    const name = (key: string) =>
      (
        font.getEnglishName?.(key) ||
        byKey(key, tables as Names) ||
        ['windows', 'macintosh', 'unicode']
          .map((platform) =>
            byKey(key, (tables as Record<string, Names>)[platform]),
          )
          .find(Boolean) ||
        ''
      ).trim();
    const family = name('preferredFamily') || name('fontFamily');
    const style = name('preferredSubfamily') || name('fontSubfamily');
    if (!family) return null;
    return {
      family,
      style,
      name: name('fullName') || [family, style].filter(Boolean).join(' '),
    };
  } catch {
    return null;
  }
}

/** A font file the photo holds or an installed font, read; null when it isn't here or can't be read (WOFF2). */
function heldFileOf(lib: OpenType, font: HeldFont) {
  const key = font.kind === 'file' ? `asset:${font.id}` : `local:${font.name}`;
  let file = files.get(key);
  if (!file) {
    file = heldFontBytes(font)
      .then((buffer) => (buffer ? readFrom(lib.parse(buffer), buffer) : null))
      .catch(() => null);
    files.set(key, file);
    file.then((font) => {
      if (!font) files.delete(key);
    });
  }
  return file;
}

/**
 * The axes and named instances of a font a text can be set in (its
 * `font` value): a font file the photo holds or an installed font, read
 * on this thread; none for one that doesn't vary. Null when its bytes
 * aren't here or can't be read (a Google family's files don't vary).
 */
export async function fontAxes(font: unknown): Promise<FontAxes | null> {
  const held = heldFont(font);
  if (!held) return null;
  try {
    const parsed = await heldFileOf(await loadOpenType(), held);
    return parsed ? fontAxesOf(parsed) : null;
  } catch {
    return null;
  }
}

/**
 * The font files that draw `text` in a text layer's font and weight (in
 * its italics when `italic` and it has them), for outlines (a device font's: the installed face it draws with); null when
 * the device has no such face or they did not load.
 */
export async function outlineFaces(
  font: unknown,
  weight: unknown,
  text: string,
  italic?: unknown,
): Promise<OutlineFace[] | null> {
  const held = heldFont(font) ?? (await deviceFace(font, weight));
  if (held) {
    try {
      const parsed = await heldFileOf(await loadOpenType(), held);
      return parsed ? [{ font: parsed, ranges: null }] : null;
    } catch {
      return null;
    }
  }
  const family = googleFamily(font);
  if (!family) return null;
  await knowFont(font);
  const w = weightFor(family, Number(weight) || 400);
  try {
    const [lib, rules] = await Promise.all([
      loadOpenType(),
      sheetOf(fontsourceCss(family, w, drawsItalics({ font, italic }))),
    ]);
    const wanted = rulesFor(rules, text);
    const fonts = await Promise.all(
      wanted.map((rule) => fileOf(lib, rule.url)),
    );
    const faces = wanted.flatMap((rule, i) => {
      const parsed = fonts[i];
      return parsed ? [{ font: parsed, ranges: rule.ranges }] : [];
    });
    return faces.length ? faces : null;
  } catch {
    return null;
  }
}

/** The files of a Google family at a weight, each with the letters it has; null for any other font, and when they can't be told. */
export async function rulesOfFont(
  font: unknown,
  weight: unknown,
): Promise<FaceRule[] | null> {
  const family = googleFamily(font);
  if (!family) return null;
  await knowFont(font);
  try {
    return await sheetOf(
      fontsourceCss(family, weightFor(family, Number(weight) || 400)),
    );
  } catch {
    return null;
  }
}

/** Each font a text uses, its files loaded for its letters; null when any did not load. */
async function facesOfText(
  props: Record<string, unknown>,
  capitals: boolean,
): Promise<{
  faces: OutlineFace[];
  facesOf: (style: Record<string, unknown>) => OutlineFace[] | null;
} | null> {
  const fonts = fontsOf(props);
  const [loaded] = await Promise.all([
    Promise.all(
      fonts.map((font) =>
        outlineFaces(
          font.props.font,
          font.props.weight,
          capitals ? font.text + font.text.toUpperCase() : font.text,
          font.props.italic,
        ),
      ),
    ),
    // Words break as the worker breaks them.
    ensureHyphenation(props),
  ]);
  if (loaded.some((faces) => !faces)) return null;
  // Writing that joins or clusters is shaped as the browser shapes it, and
  // so is all that runs from the right beside it.
  const whole = String(props.text ?? '');
  const shaped =
    isComplex(whole) || props.direction === 'rtl'
      ? loaded.flatMap((faces) => (faces ?? []).map((face) => face.font))
      : [];
  if (shaped.length && !(await readyToShape(shaped))) return null;
  const key = fontKey;
  const byFont = new Map(
    fonts.map((font, i) => [key(font.props), loaded[i] as OutlineFace[]]),
  );
  return {
    faces: byFont.get(key(props)) ?? (loaded[0] as OutlineFace[]),
    facesOf: (style) => byFont.get(key(style)) ?? null,
  };
}

/**
 * A text layer's outlines in `image`, on this thread: its fonts' files
 * loaded (and the fonts themselves, so the canvas measures the lines as
 * the worker draws them), then `textOutline`.
 */
export async function outlineText(
  props: Record<string, unknown>,
  image: Size,
): Promise<TextOutline | OutlineProblem> {
  if (!isOutlinable(props)) return { problem: 'not-outlinable' };
  const [found] = await Promise.all([
    facesOfText(props, false),
    ...fontsOf(props).map((font) =>
      ensureFont(
        font.props.font,
        font.props.weight,
        font.text,
        font.props.italic,
      ),
    ),
  ]);
  if (!found) {
    return fontsOf(props).some((font) => isDeviceFont(font.props.font))
      ? { problem: 'device-font' }
      : { problem: 'unavailable' };
  }
  // A style with OpenType features is set from its font's tables, as the worker does.
  return textOutline(
    props,
    image,
    found.faces,
    canvasMeasurer(props) ?? undefined,
    found.facesOf,
  );
}

/**
 * Text with OpenType features, as the worker draws it: outlines from its
 * fonts' files, its box mirrored or slanted too (drawn in the box). Null
 * when it asks for none, is not one block in Google fonts, or the files
 * did not load: the canvas then draws it as it can.
 */
export async function featuredOutline(
  props: Record<string, unknown>,
  image: Size,
): Promise<TextOutline | null> {
  if (!hasFeatures(props)) return null;
  const [found] = await Promise.all([
    // Small caps made from capitals need the capitals' files too.
    facesOfText(props, true),
    // A style without features is set as the canvas sets it, as without
    // effects and in vector files (`outlineText`).
    ...fontsOf(props).map((font) =>
      ensureFont(
        font.props.font,
        font.props.weight,
        font.text,
        font.props.italic,
      ),
    ),
  ]);
  if (!found) return null;
  const outline = layoutOutline(
    props,
    image,
    found.faces,
    canvasMeasurer(props) ?? undefined,
    found.facesOf,
  );
  return isOutlineProblem(outline)
    ? null
    : withTextEffects(outline, props, image);
}

type Faces = NonNullable<Awaited<ReturnType<typeof facesOfText>>>;
/** The files of the texts measured last, by their fonts and letters; null while they load, or when they can't. */
const facesHere = new Map<string, Faces | null>();
const MOST_TEXTS = 40;

/**
 * What text with OpenType features (or axes) measures by, on this thread,
 * as the worker draws it; null for text without, and until its fonts'
 * files are here (`onFonts` says when).
 */
export function featuredMeasurer(
  props: Record<string, unknown>,
): Measurer | null {
  if (!hasFeatures(props)) return null;
  const key = fontsOf(props)
    .map(
      (font) =>
        `${fontKey(font.props)}|${[...new Set(font.text)].sort().join('')}`,
    )
    .join('\n');
  const found = facesHere.get(key);
  if (found) {
    return settersOf(
      props,
      found.faces,
      canvasMeasurer(props) ?? undefined,
      found.facesOf,
    )(props).measurer;
  }
  if (found === undefined) {
    if (facesHere.size >= MOST_TEXTS) facesHere.clear();
    facesHere.set(key, null);
    void facesOfText(props, true).then((faces) => {
      if (!faces) {
        // Tried again once something else came.
        facesHere.delete(key);
        return;
      }
      facesHere.set(key, faces);
      fontsCame();
    });
  }
  return null;
}

/**
 * Whether text asks for OpenType features the canvas can't set, or live
 * effects, all in fonts whose files are read (Google's, the photo's), as
 * one block: drawn from its fonts'
 * outlines.
 */
export function hasFeatures(props: Record<string, unknown>): boolean {
  if (props.repeat === true) return false;
  const fonts = fontsOf(props);
  if (!fonts.some((font) => font.text.trim())) return false;
  if (!fonts.every((font) => readableFont(font.props.font))) return false;
  const rich = isRich(props) ? richText(props) : null;
  const styles = rich ? rich.styles.map((style) => style.props) : [props];
  return (
    hasTextEffects(props) ||
    appearanceHasEffects(props.appearance) ||
    styles.some((style) => textFeatures(style) !== null)
  );
}
