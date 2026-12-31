import { MAX_LUT_3D } from '@photo/engine';
import { afterEach, describe, expect, it } from 'vitest';

import { heldAsset, holdAsset, takeHeldAssets } from '../../src/assets';

/*
 * Tables a .cube input made wait here for their edit. They are bounded by
 * bytes, not by count: eight 256³ tables would be 1.6 GB, and many small
 * ones cost nothing.
 */

/** The largest table a file may hold, as its asset's bytes. */
const LARGEST = MAX_LUT_3D ** 3 * 3 * 4;

/** A stand-in file of `size` bytes: holding reads only its size. */
const file = (size: number) => ({ size }) as Blob;

const ids: string[] = [];
const hold = (id: string, size: number) => {
  ids.push(id);
  holdAsset(id, file(size));
};

afterEach(() => {
  takeHeldAssets(ids.splice(0));
});

describe('held tables', () => {
  it('never hold much more than the largest table a file may hold', () => {
    for (let i = 0; i < 8; i++) hold(`big ${i}`, LARGEST);
    const kept = ids.filter((id) => heldAsset(id));
    expect(kept).toEqual(['big 7']);
  });

  it('keep the newest, letting the oldest go first', () => {
    hold('small', 1024);
    hold('big', LARGEST);
    expect(heldAsset('big')).toBeDefined();
    expect(heldAsset('small')).toBeUndefined();
  });

  it('keep many small ones', () => {
    for (let i = 0; i < 20; i++) hold(`small ${i}`, 33 ** 3 * 12);
    expect(ids.every((id) => heldAsset(id))).toBe(true);
  });
});
