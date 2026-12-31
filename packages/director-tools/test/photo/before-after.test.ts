import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('a photo before and after in one picture', () => {
  test('with the settings made whole; saved too when asked', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('before_after', {
      photoIds: ['a.jpg'],
      settings: { layout: 'split', at: 30, labels: null, sharpen: 'screen' },
      save: true,
    });
    expect(data).toMatchObject({ mimeType: 'image/jpeg', photos: 1 });
    expect(window.beforeAfterWith[0]).toMatchObject({
      photoIds: ['a.jpg'],
      settings: {
        layout: 'split',
        at: 30,
        gap: 1.5,
        labels: null,
        sharpen: { for: 'screen', amount: 'standard' },
      },
      save: true,
    });
  });

  test('every open photo when none is named; one that isn’t open is an error', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call, attempt } = await connectAgent(window, 'ask');
    const ask = { settings: null, save: null };
    const { data } = await call('before_after', { photoIds: null, ...ask });
    expect(data).toMatchObject({ mimeType: 'application/zip', photos: 2 });
    const missing = await attempt('before_after', {
      photoIds: ['zz.jpg'],
      ...ask,
    });
    expect(missing.result.isError).toBe(true);
  });
});
