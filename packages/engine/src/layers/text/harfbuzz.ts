import { importCode } from '../../core/import-code';
import type { FontVariations } from '../../core/text/font-variations';
import type { OutlineFont } from './outline';

/*
 * The shapes of writing that joins or clusters (Arabic, Devanagari, Thai
 * …), by HarfBuzz, which the browser draws the same text with: the glyphs
 * of a font for a run of text, and where each goes. Loaded from jsDelivr
 * the first time such text is outlined; the outlines stay opentype.js's.
 */

const HARFBUZZ_URL =
  'https://cdn.jsdelivr.net/npm/harfbuzzjs@1.6.4/dist/index.mjs';

type Given = object;
/** What of harfbuzzjs (1.6.4, MIT) is used here. */
export type HarfBuzz = {
  Blob: new (bytes: ArrayBuffer) => Given;
  Face: new (blob: Given) => Given;
  Font: new (face: Given) => ShaperFont;
  Buffer: new () => {
    addText(text: string): void;
    setDirection(direction: number): void;
    guessSegmentProperties(): void;
    getGlyphInfos(): { codepoint: number; cluster: number }[];
    getGlyphPositions(): {
      xAdvance: number;
      xOffset: number;
      yOffset: number;
    }[];
  };
  Feature: new (tag: string, value?: number) => Given;
  Variation: new (tag: string, value?: number) => Given;
  Direction: { LTR: number; RTL: number };
  shape(font: ShaperFont, buffer: Given, features?: Given[]): void;
};
type ShaperFont = { setVariations(variations: Given[]): void };

let library: Promise<HarfBuzz> | null = null;
let here: HarfBuzz | null = null;

/** HarfBuzz as given (tests), or from the CDN. */
export function useShaper(shaper: HarfBuzz | null) {
  here = shaper;
  library = shaper && Promise.resolve(shaper);
}

function loadShaper(): Promise<HarfBuzz> {
  library ??= importCode<HarfBuzz>(HARFBUZZ_URL).then(
    (module) => {
      here = module;
      return module;
    },
    (error: unknown) => {
      // The next try loads it again, e.g. once the connection is back.
      library = null;
      throw error;
    },
  );
  return library;
}

/** The bytes each font read here came of. */
const sources = new WeakMap<OutlineFont, ArrayBuffer>();
const fonts = new WeakMap<OutlineFont, ShaperFont>();

/** Fonts whose letters are in colors of their own (emoji): pictures, no outlines. */
const colored = new WeakSet<OutlineFont>();
export const isColored = (font: OutlineFont) => colored.has(font);

/** The tables of a font file or a WOFF, by their names. */
function tablesOf(bytes: ArrayBuffer): string[] {
  if (bytes.byteLength < 12) return [];
  const view = new DataView(bytes);
  const woff = view.getUint32(0) === 0x774f4646;
  const [count, from, each] = woff
    ? [view.getUint16(12), 44, 20]
    : [view.getUint16(4), 12, 16];
  return Array.from({ length: count }, (_, i) => from + i * each)
    .filter((at) => at + 4 <= bytes.byteLength)
    .map((at) => String.fromCharCode(...new Uint8Array(bytes, at, 4)));
}

/** Keeps what a font was read from, for its text to be shaped. */
export function readFrom(font: OutlineFont, bytes: ArrayBuffer): OutlineFont {
  sources.set(font, bytes);
  if (tablesOf(bytes).some((tag) => /^(COLR|CBDT|sbix)$/.test(tag))) {
    colored.add(font);
  }
  return font;
}

/** A WOFF's tables unpacked into the font file they were; any other file as it is. */
export async function sfntOf(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const from = new DataView(bytes);
  if (bytes.byteLength < 44 || from.getUint32(0) !== 0x774f4646) return bytes;
  const count = from.getUint16(12);
  const tables = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const at = 44 + i * 20;
      const [tag, offset, packed, length, sum] = [0, 4, 8, 12, 16].map((by) =>
        from.getUint32(at + by),
      );
      const own = new Uint8Array(bytes, offset, packed);
      const data =
        packed < length
          ? new Uint8Array(
              await new Response(
                new Blob([own])
                  .stream()
                  .pipeThrough(new DecompressionStream('deflate')),
              ).arrayBuffer(),
            )
          : own;
      return { tag, sum, data };
    }),
  );
  let size = 12 + count * 16;
  const places = tables.map(({ data }) => {
    const at = size;
    size += (data.length + 3) & ~3;
    return at;
  });
  const out = new Uint8Array(size);
  const to = new DataView(out.buffer);
  to.setUint32(0, from.getUint32(4));
  to.setUint16(4, count);
  const power = Math.floor(Math.log2(Math.max(1, count)));
  to.setUint16(6, 16 << power);
  to.setUint16(8, power);
  to.setUint16(10, count * 16 - (16 << power));
  tables.forEach(({ tag, sum, data }, i) => {
    const at = 12 + i * 16;
    to.setUint32(at, tag);
    to.setUint32(at + 4, sum);
    to.setUint32(at + 8, places[i]);
    to.setUint32(at + 12, data.length);
    out.set(data, places[i]);
  });
  return out.buffer;
}

/** Makes fonts ready to shape by (`shapeRun`); false when one can't be. */
export async function readyToShape(
  all: readonly OutlineFont[],
): Promise<boolean> {
  try {
    const shaper = await loadShaper();
    for (const font of all) {
      if (fonts.has(font)) continue;
      const bytes = sources.get(font);
      if (!bytes) return false;
      const face = new shaper.Face(new shaper.Blob(await sfntOf(bytes)));
      fonts.set(font, new shaper.Font(face));
    }
    return true;
  } catch {
    return false;
  }
}

/** A glyph of a shaped run: its index, its first letter's place in the run's UTF-16, and where it goes, in font units, y up. */
export type RunGlyph = {
  index: number;
  cluster: number;
  advance: number;
  dx: number;
  dy: number;
};

/** A run of one font's letters as its glyphs, from the left; null when the font was not made ready. */
export function shapeRun(
  font: OutlineFont,
  text: string,
  how: {
    rtl?: boolean;
    features?: Readonly<Record<string, number>>;
    variation?: FontVariations;
  } = {},
): RunGlyph[] | null {
  const ready = fonts.get(font);
  if (!here || !ready) return null;
  const { Buffer, Direction, Feature, Variation } = here;
  ready.setVariations(
    Object.entries(how.variation ?? {}).map(
      ([tag, value]) => new Variation(tag, value),
    ),
  );
  const buffer = new Buffer();
  buffer.addText(text);
  buffer.setDirection(how.rtl ? Direction.RTL : Direction.LTR);
  buffer.guessSegmentProperties();
  here.shape(
    ready,
    buffer,
    Object.entries(how.features ?? {}).map(
      ([tag, value]) => new Feature(tag, value),
    ),
  );
  const places = buffer.getGlyphPositions();
  return buffer.getGlyphInfos().map(({ codepoint, cluster }, i) => ({
    index: codepoint,
    cluster,
    advance: places[i].xAdvance,
    dx: places[i].xOffset,
    dy: places[i].yOffset,
  }));
}
