import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../testing';
import { connectAgent } from './connect';

/** Photos that show each other (E-11): the tool says why it won't, by name. */
describe('placing a photo that shows this one', () => {
  const place = (photoId: string, shows: string) => ({
    photoId,
    toolId: 'layer:image',
    values: { photos: [shows] },
    layerId: null,
  });

  for (const mode of ['propose', 'auto'] as const) {
    test(`is refused, through a third photo and of itself too (${mode})`, async () => {
      const window = createMemoryWindow(['a.jpg', 'b.jpg', 'c.jpg']);
      const { call, attempt } = await connectAgent(window, mode);
      const document = (id: string) =>
        window.drafts.get(id) ?? window.committed.get(id);
      const refused = async (photoId: string, shows: string) => {
        const before = document(photoId);
        const { result, text } = await attempt(
          'add_layer',
          place(photoId, shows),
        );
        expect(result.isError).toBe(true);
        expect(text).toContain(shows);
        expect(document(photoId)).toBe(before);
      };
      await call('add_layer', place('a.jpg', 'b.jpg'));
      await refused('b.jpg', 'a.jpg');
      await call('add_layer', place('b.jpg', 'c.jpg'));
      await refused('c.jpg', 'a.jpg');
      await refused('c.jpg', 'c.jpg');
      await call('add_layer', {
        photoId: 'c.jpg',
        toolId: 'layer:pdf',
        values: null,
        layerId: null,
      });
    });
  }
});
