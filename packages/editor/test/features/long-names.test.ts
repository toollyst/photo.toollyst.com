import { DEFAULT_EXPORT } from '@photo/doc';
import type { Platform, Settings } from '@photo/platform';
import { describe, expect, it } from 'vitest';

/*
 * Photoshop, Illustrator and Lightroom keep a name as long as it is given
 * (RT-139): an export preset's (was cut at 60) and a photo's (was 120).
 */

const { exportPreset, saveExportPreset } = await import(
  '../../src/features/download-image/model/export-presets'
);
const { usePhotoStore } = await import('../../src/entities/photo');
const { registerPlatform } = await import('../../src/shared/platform');

const values = new Map<string, string>();
const settings: Partial<Settings> = {
  get: (key) => values.get(key) ?? null,
  set: (key, value) => {
    values.set(key, value);
  },
  remove: (key) => {
    values.delete(key);
  },
};
registerPlatform({ settings } as unknown as Platform);

const long = `A ${'very '.repeat(60)}long name`;

describe('names as long as given', () => {
  it('an export preset keeps its whole name, read back', async () => {
    expect(await saveExportPreset(long, DEFAULT_EXPORT)).toBe(true);
    expect(exportPreset(long)?.name).toBe(long);
  });

  it('a photo renamed keeps its whole name', () => {
    usePhotoStore.setState({
      photos: { p: { id: 'p', name: 'beach.jpg' } as never },
    });
    usePhotoStore.getState().renamePhoto('p', long);
    expect(usePhotoStore.getState().photos.p.name).toBe(long);
  });
});
