import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  heldHyphenator,
  loadHyphenation,
} from '../../src/layers/text/hyphenation';
import { EN_US_EXCEPTIONS, EN_US_PATTERNS } from '../../testing';

/** Serves the patterns as jsDelivr would, or another text in their place. */
const serve = (patterns: string) =>
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('hyph-en-us.pat.txt')
      ? new Response(patterns)
      : url.endsWith('hyph-en-us.hyp.txt')
        ? new Response(EN_US_EXCEPTIONS)
        : new Response('', { status: 404 }),
  );

describe('the patterns words break by', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('load only when they are the files they should be', async () => {
    serve('a1b');
    await loadHyphenation('en-us');
    expect(heldHyphenator('en-us')).toBeNull();
    serve(EN_US_PATTERNS);
    await loadHyphenation('en-us');
    const hyphenate = heldHyphenator('en-us');
    expect(hyphenate?.('photography')).toEqual([3, 6, 8]);
    // An exception: as-so-ciate.
    expect(hyphenate?.('associate')).toEqual([2, 4]);
  });
});
