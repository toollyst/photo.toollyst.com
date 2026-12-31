import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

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

  test('a variable font’s axes and instances, set on text and on letters', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call('font_axes', { font: 'l:Avenir-Book' });
    expect(data).toEqual({
      font: 'l:Avenir-Book',
      axes: [{ tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 }],
      instances: [{ name: 'Heavy', variations: '"wght" 800' }],
    });
    expect((await call('font_axes', { font: 'l:Georgia' })).data).toEqual({
      font: 'l:Georgia',
      axes: [],
      note: 'This font doesn’t vary.',
    });
    await expect(call('font_axes', { font: 'g:Inter' })).rejects.toThrow(
      /can’t be read/,
    );

    const { data: text } = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: {
        text: 'Heavy',
        font: 'l:Avenir-Book',
        variations: '"wght" 800',
      },
      layerId: null,
    });
    const step = () =>
      window.committed
        .get('beach.jpg')
        ?.steps.find((each) => each.id === text.stepId);
    expect(step()?.values.variations).toBe('"wght" 800');
    await call('text_style', {
      photoId: null,
      stepId: text.stepId,
      action: 'characters',
      at: { find: 'Hea' },
      style: { variations: "'wght' 300" },
      text: null,
    });
    expect(step()?.values.runs).toEqual([
      { start: 0, end: 3, variations: '"wght" 300' },
    ]);
  });
});
