import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('check with a paper', () => {
  test('reports the dpi of the photo as it comes out', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connectAgent(window, 'auto');
    await call('new_canvas', {
      width: 1240,
      height: 1754,
      background: '#ffffff',
      name: null,
      pages: null,
      gap: null,
    });
    const { data } = await call('check', { photoId: null, print: 'A4' });
    expect(data.print).toMatchObject({
      dpi: 150,
      verdict: 'acceptable',
      upscale: { factor: 2, dpi: 300 },
    });
    // Without a paper, nothing about printing.
    expect(
      (await call('check', { photoId: null, print: null })).data.print,
    ).toBeUndefined();
    await expect(
      call('check', { photoId: null, print: 'huge' }),
    ).rejects.toThrow('Unknown paper');
  });
});
