import { describe, expect, it } from 'vitest';

import {
  forgetOpenedSmaller,
  noteOpenedSmaller,
  openedSmallerNote,
  openedSmallerOf,
} from '../../src/entities/photo/lib/opened-smaller';

describe('a photo that opened smaller than its file', () => {
  it('keeps its file’s size past a canvas, and the agent is told both', () => {
    // 30,000 px: past the 16,384 px a canvas holds yet.
    const from = { width: 30000, height: 20000 };
    const to = { width: 16384, height: 10922 };
    noteOpenedSmaller('pano', from, to);
    expect(openedSmallerOf('pano')).toEqual({ from, to });
    const note = openedSmallerNote({ from, to });
    expect(note).toContain('30000 × 20000 px');
    expect(note).toContain('16384 × 10922 px');
    // Closed, it is forgotten; one at its size never had anything.
    forgetOpenedSmaller('pano');
    expect(openedSmallerOf('pano')).toBeUndefined();
    expect(openedSmallerOf('beach')).toBeUndefined();
  });
});
