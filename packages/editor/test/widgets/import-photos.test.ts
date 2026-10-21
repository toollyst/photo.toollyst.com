import { describe, expect, it } from 'vitest';

import { importedAlready } from '../../src/widgets/import-photos/lib/duplicates';

describe('importedAlready', () => {
  const kept = [
    {
      kind: 'file' as const,
      ref: null,
      name: 'IMG_0412.jpg',
      type: 'image/jpeg',
      size: 2048,
      modified: 1000,
    },
    { kind: 'canvas' as const, background: '#ffffff' },
  ];

  it('knows a file a work has: its name, size and time', () => {
    expect(
      importedAlready(kept, {
        name: 'IMG_0412.jpg',
        size: 2048,
        lastModified: 1000,
      }),
    ).toBe(true);
    // Changed since, or another file by that name.
    expect(
      importedAlready(kept, {
        name: 'IMG_0412.jpg',
        size: 2048,
        lastModified: 2000,
      }),
    ).toBe(false);
    expect(
      importedAlready(kept, {
        name: 'IMG_0413.jpg',
        size: 2048,
        lastModified: 1000,
      }),
    ).toBe(false);
  });
});
