import { Font, Glyph, Path, parse } from 'opentype.js';
import { describe, expect, it } from 'vitest';

import {
  faceOfCollection,
  isFontCollection,
  readableFace,
  withReadableCmap,
} from '../../src/codecs/sfnt';

/** What the tests read of a parsed font. */
type Parsed = {
  getEnglishName(name: string): string;
  charToGlyphIndex(char: string): number;
};
const read = (bytes: ArrayBuffer | null) =>
  parse(bytes as ArrayBuffer) as Parsed;

/** A font file named `name` (its PostScript name too) with one letter. */
function face(name: string, letter: string): ArrayBuffer {
  const path = new Path();
  path.moveTo(0, 0);
  path.lineTo(500, 0);
  path.lineTo(500, 700);
  path.close();
  return new Font({
    familyName: name,
    styleName: 'Regular',
    postScriptName: name,
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
      new Glyph({
        name: letter,
        unicode: letter.charCodeAt(0),
        advanceWidth: 600,
        path,
      }),
    ],
  }).toArrayBuffer();
}

/** Font files put in one collection, each face's tables where they land. */
function collection(fonts: ArrayBuffer[]): ArrayBuffer {
  const head = 12 + fonts.length * 4;
  const size = fonts.reduce((sum, font) => sum + font.byteLength, head);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x74746366);
  view.setUint16(4, 1);
  view.setUint32(8, fonts.length);
  let at = head;
  fonts.forEach((font, i) => {
    view.setUint32(12 + i * 4, at);
    out.set(new Uint8Array(font), at);
    // Its tables' offsets count from the collection's start.
    const tables = view.getUint16(at + 4);
    for (let t = 0; t < tables; t++) {
      const record = at + 12 + t * 16 + 8;
      view.setUint32(record, view.getUint32(record) + at);
    }
    at += font.byteLength;
  });
  return out.buffer;
}

describe('font collections', () => {
  const both = collection([face('Face-A', 'A'), face('Face-B', 'B')]);

  it('knows a collection from a font file', () => {
    expect(isFontCollection(both)).toBe(true);
    expect(isFontCollection(face('Face-A', 'A'))).toBe(false);
    expect(faceOfCollection(face('Face-A', 'A'), 'Face-A')).toBeNull();
  });

  it('takes a face out by its PostScript name, a font file of its own', () => {
    const font = read(faceOfCollection(both, 'Face-B'));
    expect(font.getEnglishName('postScriptName')).toBe('Face-B');
    expect(font.charToGlyphIndex('B')).toBeGreaterThan(0);
    expect(font.charToGlyphIndex('A')).toBe(0);
  });

  it('gives the first face when none has the name', () => {
    const font = read(faceOfCollection(both, 'Nope'));
    expect(font.getEnglishName('postScriptName')).toBe('Face-A');
  });
});

/** A font file with its character map swapped for one Apple trimmed (format 6) map of A and B. */
function withTrimmedCmap(font: ArrayBuffer): ArrayBuffer {
  const view = new DataView(font);
  const cmap = new Uint8Array(12 + 14);
  const map = new DataView(cmap.buffer);
  map.setUint16(2, 1); // one subtable: Unicode 2.0 BMP
  map.setUint16(4, 0);
  map.setUint16(6, 3);
  map.setUint32(8, 12);
  map.setUint16(12, 6); // format 6
  map.setUint16(14, 14);
  map.setUint16(18, 65); // from A
  map.setUint16(20, 2); // two codes
  map.setUint16(22, 1);
  map.setUint16(24, 2);
  const out = new Uint8Array(font.byteLength + cmap.length + 3);
  out.set(new Uint8Array(font));
  out.set(cmap, font.byteLength);
  const write = new DataView(out.buffer);
  for (let t = 0; t < view.getUint16(4); t++) {
    const record = 12 + t * 16;
    if (view.getUint32(record) !== 0x636d6170) continue; // 'cmap'
    write.setUint32(record + 8, font.byteLength);
    write.setUint32(record + 12, cmap.length);
  }
  return out.buffer;
}

describe('character maps', () => {
  const trimmed = withTrimmedCmap(
    new Font({
      familyName: 'Trimmed',
      styleName: 'Regular',
      unitsPerEm: 1000,
      ascender: 800,
      descender: -200,
      glyphs: [
        new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
        new Glyph({
          name: 'A',
          unicode: 65,
          advanceWidth: 600,
          path: new Path(),
        }),
        new Glyph({
          name: 'B',
          unicode: 66,
          advanceWidth: 700,
          path: new Path(),
        }),
      ],
    }).toArrayBuffer(),
  );

  it('writes a map opentype.js can’t read again as one it can, the same letters', () => {
    expect(() => parse(trimmed)).toThrow(/cmap/);
    const font = read(withReadableCmap(trimmed));
    expect(font.charToGlyphIndex('A')).toBe(1);
    expect(font.charToGlyphIndex('B')).toBe(2);
    expect(font.charToGlyphIndex('C')).toBe(0);
  });

  it('leaves a font it reads as it is', () => {
    const plain = face('Face-A', 'A');
    expect(withReadableCmap(plain)).toBe(plain);
    expect(readableFace(plain, 'Face-A')).toBe(plain);
  });

  it('makes an installed face readable from a collection too', () => {
    const both = collection([face('Face-A', 'A'), trimmed]);
    const font = read(readableFace(both, 'Nope'));
    expect(font.getEnglishName('postScriptName')).toBe('Face-A');
  });
});
