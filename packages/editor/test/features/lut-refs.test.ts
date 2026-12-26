import type { Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A photo that closes lets go of the device's references to its files
 * unless something else needs them. A LUT the person keeps does (S-13):
 * its reference is all the app has of its file.
 */

let forgotten: string[];
/** The library as kept; null: the device can't read it. */
let index: string | null;

/** A window started afresh over that library. */
async function forget(refs: string[]) {
  vi.resetModules();
  const { registerPlatform } = await import('../../src/shared/platform');
  registerPlatform({
    files: {
      read: async (path: string) => {
        if (path !== 'luts/index.json') return null;
        if (index === null) throw new Error('The disk is gone.');
        return new File([index], 'index.json');
      },
      write: async () => {},
      remove: async () => {},
      folders: async () => [],
    },
    settings: { get: () => null, set: () => {}, remove: () => {} },
    photos: { forget: async (ref: string) => void forgotten.push(ref) },
  } as unknown as Platform);
  const { forgetUnusedRefs } = await import(
    '../../src/features/works/model/refs'
  );
  await forgetUnusedRefs(refs);
}

beforeEach(() => {
  forgotten = [];
  index = JSON.stringify({
    luts: [{ id: 'l', name: 'Warm', table: 'lut-1', ref: 'ref-lut' }],
    gone: [{ id: 'g', name: 'Cold', table: 'lut-2', ref: 'ref-gone' }],
  });
});

// Each starts the editor afresh, which takes seconds on a busy machine.
describe('the files of the LUTs the person keeps', { timeout: 60_000 }, () => {
  it('stay known when a photo that used them closes, one just taken off the list too', async () => {
    await forget(['ref-lut', 'ref-gone', 'ref-photo']);
    expect(forgotten).toEqual(['ref-photo']);
  });

  it('are none let go of when the library can’t be read', async () => {
    index = null;
    await forget(['ref-lut', 'ref-photo']);
    expect(forgotten).toEqual([]);
  });
});
