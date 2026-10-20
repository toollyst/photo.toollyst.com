// opentype.js ships no types: what the tests use of it.
declare module 'opentype.js' {
  export class Path {
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    close(): void;
  }
  export class Glyph {
    constructor(options: {
      name: string;
      unicode?: number;
      advanceWidth: number;
      path: Path;
    });
  }
  export class Font {
    constructor(options: {
      familyName: string;
      styleName: string;
      postScriptName?: string;
      unitsPerEm: number;
      ascender: number;
      descender: number;
      glyphs: Glyph[];
    });
    toArrayBuffer(): ArrayBuffer;
    charToGlyphIndex(char: string): number;
    substitution: {
      addSingle(
        feature: string,
        substitution: { sub: number; by: number },
        script?: string,
        language?: string,
      ): void;
      addAlternate(
        feature: string,
        substitution: { sub: number; by: number[] },
        script?: string,
        language?: string,
      ): void;
      addLigature(
        feature: string,
        ligature: { sub: number[]; by: number },
        script?: string,
        language?: string,
      ): void;
    };
  }
  export function parse(buffer: ArrayBuffer): unknown;
}
