import { describe, expect, it, vi } from 'vitest';

import type { RenderContext } from '../../src/layers/define';
import { gpuMatch } from '../../src/layers/match/gpu';
import { renderMatch } from '../../src/layers/match/render';
import { match } from '../../src/layers/match/spec';
import { defaultsOf } from '../../src/schema';

/*
 * S-13: a Match color step whose reference is gone is an error the step
 * shows (the layer's row, the export and an agent hear it), never the photo
 * passed on unmatched as if it were done. One that names none is a step not
 * set yet: the photo as it is.
 */

const input = { width: 4, height: 3 } as ImageBitmap;
const context = { photo: () => null } as unknown as RenderContext;
const props = defaultsOf(match.props);

describe('Match color without its reference', () => {
  it('is an error on both engines when the photo it names is gone', async () => {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => ({ drawImage: () => {} });
      },
    );
    const gone = { ...props, photos: ['gone'], neutralize: false };
    // Neutralize alone needs none, but this one was to take its light too.
    for (const neutralize of [false, true]) {
      await expect(
        renderMatch(input, { ...gone, neutralize }, context),
      ).rejects.toThrow(/reference photo/i);
      await expect(
        gpuMatch({} as never, { ...gone, neutralize }, {
          photo: () => null,
        } as never),
      ).rejects.toThrow(/reference photo/i);
    }
    vi.unstubAllGlobals();
  });

  it('is the photo as it is when it names none', async () => {
    const picture = {} as never;
    expect(await gpuMatch(picture, props, { photo: () => null } as never)).toBe(
      picture,
    );
  });
});
