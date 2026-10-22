import { describe, expect, it } from 'vitest';

import { sentOf, sentWords } from '../src/lib/sent';

/** A PNG's first bytes, enough for its size: the signature and IHDR. */
function pngHead(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return btoa(String.fromCharCode(...bytes));
}

describe('what a result gives the AI to read', () => {
  it('counts text by characters and pictures by their pixels', () => {
    const sent = sentOf({
      content: [
        { type: 'text', text: 'x'.repeat(400) },
        { type: 'image', mimeType: 'image/png', data: pngHead(512, 384) },
      ],
    });
    // 400 / 4 + 512 × 384 / 750.
    expect(sent).toEqual({ tokens: 100 + 263, pictures: 1 });
  });

  it('takes a large picture at the size the model looks at it', () => {
    const { tokens } = sentOf({
      content: [
        { type: 'image', mimeType: 'image/png', data: pngHead(4096, 4096) },
      ],
    });
    expect(tokens).toBe(Math.ceil((1568 * 1568) / 750));
  });

  it('counts a file handed back only when it is a picture', () => {
    const sent = sentOf({
      content: [
        {
          type: 'resource',
          resource: { uri: 'a.zip', mimeType: 'application/zip', blob: 'AAAA' },
        },
        {
          type: 'resource',
          resource: {
            uri: 'a.png',
            mimeType: 'image/png',
            blob: pngHead(750, 1),
          },
        },
      ],
    });
    expect(sent).toEqual({ tokens: 1, pictures: 1 });
    expect(sentOf(null)).toEqual({ tokens: 0, pictures: 0 });
  });

  it('says it in words', () => {
    expect(sentWords({ tokens: 800, pictures: 0 })).toBe('about 800 tokens');
    expect(sentWords({ tokens: 12_345, pictures: 1 })).toBe(
      'about 12.3k tokens and 1 picture',
    );
  });
});
