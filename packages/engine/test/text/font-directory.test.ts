import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fontDirectory,
  readDirectory,
} from '../../src/layers/text/font-directory';

const ENTRY = {
  family: 'Nanum Myeongjo',
  variants: ['800', 'regular', '700italic'],
  subsets: ['korean', 'latin'],
  category: 'serif' as const,
};

describe('Google’s families', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('say their weights in order, italics and whose letters they have', () => {
    expect(readDirectory([ENTRY])).toEqual([
      {
        family: 'Nanum Myeongjo',
        kind: 'serif',
        weights: [400, 700, 800],
        italic: true,
        scripts: ['korean', 'latin'],
      },
    ]);
    // A family with italics alone has the weight they are.
    expect(
      readDirectory([{ ...ENTRY, variants: ['italic'] }])[0],
    ).toMatchObject({ weights: [400], italic: true });
  });

  it('are none from another file, or without a connection, and are asked for again', async () => {
    const answer = vi.fn(async () => new Response(JSON.stringify([ENTRY])));
    vi.stubGlobal('fetch', answer);
    expect(await fontDirectory()).toEqual([]);
    answer.mockRejectedValueOnce(new TypeError('offline'));
    expect(await fontDirectory()).toEqual([]);
    expect(answer).toHaveBeenCalledTimes(2);
  });
});
