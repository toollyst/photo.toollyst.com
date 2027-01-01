/** What of bidi-js (1.1.0, MIT, no types of its own) is used here. */
declare module 'bidi-js' {
  export default function bidiFactory(): {
    getEmbeddingLevels(
      text: string,
      direction?: 'ltr' | 'rtl',
    ): {
      /** A level a UTF-16 unit. */
      levels: Uint8Array;
      paragraphs: { start: number; end: number; level: number }[];
    };
  };
}
