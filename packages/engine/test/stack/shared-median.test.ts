import { describe, expect, it } from 'vitest';
import { sharedPixels } from '../../src/layers/stack/merge-gpu';

/*
 * The GPU median of more shots than the network sorts works a
 * workgroup's pixels out together (`SHARED`): as many pixels as their
 * shots' values fit in the workgroup memory every device has, and past
 * what one pixel's fit, a pixel alone (`RADIX`). Its values are held to
 * `stackPixels` bit for bit on the GPU (`stack many …` in G3's exact
 * layers).
 */

describe('the shared median', () => {
  it('takes as many pixels a workgroup as its memory holds', () => {
    expect([33, 70, 160, 300, 1342, 1343].map(sharedPixels)).toEqual([
      16, 8, 4, 4, 1, 0,
    ]);
  });
});
