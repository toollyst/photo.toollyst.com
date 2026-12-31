import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('print to a file', () => {
  test('a template, changed, for the photos given or every open one', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png', 'c.jpg']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('print_photos', {
      photoIds: null,
      template: '2×2 cells',
      settings: {
        caption: { text: '{n}. {name}', size: 8, color: null },
        sharpen: 'matte',
        guides: 'lines',
      },
      save: null,
    });
    // Three photos in four cells: one page.
    expect(data).toMatchObject({ pages: 1, mimeType: 'application/pdf' });
    const [made] = window.printedWith;
    expect(made.photoIds).toEqual(['a.jpg', 'b.png', 'c.jpg']);
    expect(made.save).toBe(false);
    expect(made.settings).toMatchObject({
      rows: 2,
      columns: 2,
      rotate: true,
      caption: { text: '{n}. {name}', size: 8, color: '#000000' },
      sharpen: { for: 'matte', amount: 'standard' },
      guides: 'lines',
    });
  });

  test('a picture package repeats a photo a page; a border comes off', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('print_photos', {
      photoIds: ['b.png', 'a.jpg'],
      template: 'picture package',
      settings: { format: 'jpeg' },
      save: true,
    });
    expect(data).toMatchObject({ pages: 2, name: 'Print.zip' });
    const { data: plain } = await call('print_photos', {
      photoIds: ['a.jpg'],
      template: '1 large with stroke',
      settings: { noBorder: true },
      save: null,
    });
    expect(plain.pages).toBe(1);
    expect(window.printedWith[1].settings.border).toBeNull();
    expect(window.printedWith[0].save).toBe(true);
  });

  test('an unknown template or photo is refused, saying what there is', async () => {
    const { attempt } = await connectAgent(
      createMemoryWindow(['a.jpg']),
      'ask',
    );
    const { result, text } = await attempt('print_photos', {
      photoIds: ['a.jpg'],
      template: 'Nope',
      settings: null,
      save: null,
    });
    expect(result.isError).toBe(true);
    expect(text).toContain('Picture package');
    const missing = await attempt('print_photos', {
      photoIds: ['zz.jpg'],
      template: null,
      settings: null,
      save: null,
    });
    expect(missing.result.isError).toBe(true);
  });
});
