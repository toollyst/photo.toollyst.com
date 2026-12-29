import { afterEach, describe, expect, it } from 'vitest';

import {
  bring,
  brought,
  connectElsewhere,
  noteElsewhere,
} from '../../src/render/elsewhere';

/* What only a photo's history draws, brought when a layer asks for it. */

type Asked = { id: number; kind: string; key: string };
const asked: Asked[] = [];
connectElsewhere((id, kind, key) => asked.push({ id, kind, key }));

afterEach(() => {
  noteElsewhere('asset', ['a', 'b'], false);
  asked.length = 0;
});

describe('what the window can bring', () => {
  it('is asked for once, however many wait, and only when it is there', async () => {
    noteElsewhere('asset', ['a'], true);
    expect(bring('asset', 'nowhere')).toBeNull();
    expect(bring('answer', 'a')).toBeNull();
    const [first, second] = [bring('asset', 'a'), bring('asset', 'a')];
    expect(second).toBe(first);
    expect(asked.map(({ kind, key }) => `${kind} ${key}`)).toEqual(['asset a']);
    let done = false;
    void first?.then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    brought(asked[0].id);
    await first;
    // Given or not, it isn't asked for again.
    expect(bring('asset', 'a')).toBeNull();
  });

  it('is not asked for once it is there no more, and is again when it is', () => {
    noteElsewhere('asset', ['b'], true);
    noteElsewhere('asset', ['b'], false);
    expect(bring('asset', 'b')).toBeNull();
    noteElsewhere('asset', ['b'], true);
    expect(bring('asset', 'b')).not.toBeNull();
    brought(asked[0].id);
  });
});
