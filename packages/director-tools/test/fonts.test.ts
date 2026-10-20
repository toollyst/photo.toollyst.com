import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

describe('installed fonts', () => {
  test('finds them by every word of a name, each a font value for text', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call('installed_fonts', { query: 'avenir heavy' });
    expect(data).toEqual({
      fonts: [
        {
          font: 'l:Avenir-Heavy',
          name: 'Avenir Heavy',
          family: 'Avenir',
          style: 'Heavy',
        },
      ],
    });
    const all = await call('installed_fonts', { query: null });
    expect(all.data.fonts).toHaveLength(3);

    // Set on text, only the name is kept.
    const { data: text } = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Hi', font: 'l:Avenir-Heavy' },
      layerId: null,
    });
    const photo = window.committed.get('beach.jpg');
    expect(
      photo?.steps.find((step) => step.id === text.stepId)?.values.font,
    ).toBe('l:Avenir-Heavy');
  });
});
