import { describe, expect, test } from 'vitest';

import { bitsRender, type PhotoDocument, type Step } from '../../src';
import { EMPTY, layered } from '../fixtures';

const step = (id: string, toolId: string, values = {}): Step => ({
  id,
  enabled: true,
  toolId,
  values,
});

/** A crop, a text layer, and export settings: a file and a split. */
function photo(file: Record<string, unknown> | null): PhotoDocument {
  const text = layered(EMPTY, 'layer:text', { values: { text: 'Hi' } }).photo;
  return {
    ...text,
    steps: [
      step('crop', 'layer:crop'),
      ...text.steps,
      ...(file ? [step('file', 'layer:encode', file)] : []),
      step('split', 'layer:split', { columns: 2 }),
    ],
  };
}

const fileOf = (run: Pick<PhotoDocument, 'steps'>) => {
  const files = run.steps.filter((s) => s.toolId === 'layer:encode');
  expect(files).toHaveLength(1);
  expect(run.steps.at(-1)).toBe(files[0]);
  return files[0].values;
};

describe('the finished picture at a bit depth', () => {
  test('keeps the canvas, the layers and the export but its file, which is the one asked for', () => {
    const before = photo({ format: 'image/png' });
    const run = bitsRender(before, 16, {
      own: { format: 'image/png' },
      sourceType: 'image/jpeg',
    });
    // The split still cuts it, in files of those bits.
    expect(run.steps.slice(0, -1)).toEqual(
      before.steps.filter((s) => s.id !== 'file'),
    );
    expect(run.groups).toBe(before.groups);
    expect(fileOf(run)).toMatchObject({ format: 'image/png', depth: 16 });
    // Nothing of the photo changed.
    expect(before.steps.map((s) => s.id)).toContain('file');
  });

  test('stays in its format when that holds the bits, else TIFF', () => {
    const cases: [Record<string, unknown>, 8 | 16 | 32, string][] = [
      [{ format: 'image/png' }, 16, 'image/png'],
      [{ format: 'image/png' }, 32, 'image/tiff'],
      [{ format: 'image/tiff' }, 32, 'image/tiff'],
      [{ format: 'image/jpeg', quality: 70 }, 16, 'image/tiff'],
      [{ format: 'image/webp' }, 8, 'image/webp'],
      // Same as original: the source's type decides.
      [{ format: 'keep' }, 16, 'image/png'],
      [{ format: 'keep' }, 32, 'image/tiff'],
    ];
    for (const [own, bits, format] of cases) {
      const values = fileOf(
        bitsRender(photo(own), bits, { own, sourceType: 'image/png' }),
      );
      expect(values).toMatchObject({ format, depth: bits });
    }
  });

  test('a palette PNG asked for more than 8 bits is a full-color one', () => {
    const own = { format: 'image/png', png8: true, colors: 16 };
    expect(
      fileOf(bitsRender(photo(own), 16, { own, sourceType: 'image/jpeg' })),
    ).toMatchObject({ format: 'image/png', png8: false, depth: 16 });
    expect(
      fileOf(bitsRender(photo(own), 8, { own, sourceType: 'image/jpeg' })),
    ).toMatchObject({ format: 'image/png', png8: true, depth: 8 });
  });

  test('keeps the quality and size limit of a lossy file it stays in, never a size limit on a lossless one', () => {
    const own = { format: 'image/jpeg', mode: 'size', targetKB: 300 };
    expect(
      fileOf(bitsRender(photo(own), 8, { own, sourceType: 'image/jpeg' })),
    ).toMatchObject({ format: 'image/jpeg', mode: 'size', targetKB: 300 });
    expect(
      fileOf(bitsRender(photo(own), 16, { own, sourceType: 'image/jpeg' })),
    ).toMatchObject({ format: 'image/tiff', mode: 'quality', depth: 16 });
  });

  test('sizes the picture first when asked, after the canvas', () => {
    const resize = { mode: 'width', width: 1080, enlarge: false };
    const run = bitsRender(photo(null), 16, {
      own: null,
      sourceType: 'image/png',
      resize,
    });
    expect(run.steps[0].id).toBe('crop');
    expect(run.steps[1]).toMatchObject({
      toolId: 'layer:resize',
      enabled: true,
      values: resize,
    });
    // No file chosen: the source's type, Same as original.
    expect(fileOf(run)).toMatchObject({ format: 'image/png', depth: 16 });
  });
});
