import { type ExportSettings, normalizeExportSettings } from '@photo/doc';
import type { FileStore, Platform, Settings } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * An export preset with a picture watermark keeps the logo's file with it,
 * as Lightroom keeps a watermark's: the preset still marks photos once the
 * logo's photo is closed (was "The watermark’s picture is not open.").
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

/** The layers each export ran, and the files a re-encode made. */
const ran: { toolId: string; values?: Record<string, unknown> }[][] = [];
vi.mock('../../src/entities/photo/lib/render-steps', async (original) => ({
  ...(await original<object>()),
  renderSteps: async () =>
    new Blob(['logo as png'], {
      type: 'image/png',
    }),
}));
vi.mock('../../src/entities/photo/lib/finished', async (original) => ({
  ...(await original<object>()),
  withFinished: async (_of: unknown, use: (made: unknown) => unknown) =>
    use({
      size: { width: 100, height: 50 },
      missing: [],
      files: async (steps: (typeof ran)[number]) => {
        ran.push(steps);
        const blob = new Blob(['made'], { type: 'image/webp' });
        return [{ blob, width: 100, height: 50 }];
      },
    }),
}));

const {
  exportPreset,
  exportPresets,
  lastExportSettings,
  removeExportPreset,
  saveExportPreset,
} = await import('../../src/features/download-image/model/export-presets');
const { exportPhotos } = await import(
  '../../src/features/download-image/lib/export-photos'
);
const { usePhotoStore, assetBlob, forgetAssets } = await import(
  '../../src/entities/photo'
);
const { registerPlatform } = await import('../../src/shared/platform');

/** A device: settings and files in memory; writes can be made to fail, as on a full disk. */
function device() {
  const values = new Map<string, string>();
  const kept = new Map<string, Blob>();
  const failing = { setting: null as string | null, file: false };
  const settings: Partial<Settings> = {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      if (key === failing.setting) throw new Error('The storage is full.');
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
  };
  const files: Partial<FileStore> = {
    read: async (path) => {
      const blob = kept.get(path);
      return blob === undefined ? null : new File([blob], path);
    },
    write: async (path, data) => {
      if (failing.file) throw new Error('The disk is full.');
      kept.set(path, typeof data === 'string' ? new Blob([data]) : data);
    },
    remove: async (path) => {
      kept.delete(path);
    },
  };
  const platform = { settings, files } as unknown as Platform;
  return { values, kept, failing, platform };
}

/** An open photo with no layers: its finished picture is its file. */
function open(id: string, blob: Blob, width: number, height: number) {
  usePhotoStore.setState((state) => ({
    photos: {
      ...state.photos,
      [id]: {
        id,
        name: `${id}.png`,
        source: {
          blob,
          url: '',
          thumbUrl: '',
          thumbBlob: new Blob(),
          width,
          height,
          type: blob.type,
          size: blob.size,
        },
        steps: [],
        groups: {},
        selection: { kind: 'output' },
        createdAt: 1,
        updatedAt: 1,
      } as never,
    },
  }));
}

const close = (id: string) =>
  usePhotoStore.setState((state) => {
    const { [id]: _, ...photos } = state.photos;
    return { photos };
  });

const logosIn = (kept: Map<string, Blob>) =>
  [...kept.keys()].filter((path) => path.startsWith('export-presets/logos/'));

const signed = (picture: string): ExportSettings =>
  normalizeExportSettings({
    format: 'webp',
    watermark: { picture, size: 20, anchor: 'bottom-right' },
  });

describe('an export preset keeps its watermark’s logo', () => {
  let made: ReturnType<typeof device>;

  beforeEach(() => {
    made = device();
    registerPlatform(made.platform);
    usePhotoStore.setState({ photos: {} });
    ran.length = 0;
  });

  it('marks a photo with the kept logo once the logo’s photo is closed', async () => {
    open('logo', new Blob(['logo pixels'], { type: 'image/png' }), 40, 20);
    expect(await saveExportPreset('Signed', signed('logo'))).toBe(true);

    // The preset names the kept logo, not the photo.
    const mark = exportPreset('signed')?.settings.watermark;
    expect(mark).toMatchObject({ picture: null, text: null });
    expect(mark?.logo).toMatchObject({ width: 40, height: 20 });
    const id = mark?.logo?.id ?? '';
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(logosIn(made.kept)).toEqual([`export-presets/logos/${id}`]);

    // The logo's photo closed, its pixels let go; a new visit.
    close('logo');
    forgetAssets([id]);
    expect(assetBlob(id)).toBeNull();
    registerPlatform({ ...made.platform });

    open('beach', new Blob(['beach'], { type: 'image/png' }), 100, 50);
    const settings = exportPreset('Signed')?.settings;
    if (!settings) throw new Error('no preset');
    const done = await exportPhotos(['beach'], settings);
    expect(done.files).toHaveLength(1);
    // The watermark drawn from the kept file, in its corner, its shape kept.
    const drawn = ran[0].find((step) => step.toolId === 'layer:bitmap');
    expect(drawn?.values).toMatchObject({ asset: id, opacity: 70 });
    expect(drawn?.values?.placement).toMatchObject({ width: 0.2 });
    expect(await assetBlob(id)?.text()).toBe('logo pixels');
  });

  it('keeps a logo that isn’t a PNG as one', async () => {
    open('logo', new Blob(['jpeg'], { type: 'image/jpeg' }), 30, 30);
    await saveExportPreset('Signed', signed('logo'));
    const id = exportPreset('Signed')?.settings.watermark?.logo?.id;
    expect(await made.kept.get(`export-presets/logos/${id}`)?.text()).toBe(
      'logo as png',
    );
  });

  it('a save that can’t keep it says why and keeps the presets as they were', async () => {
    open('logo', new Blob(['logo pixels'], { type: 'image/png' }), 40, 20);
    open('other', new Blob(['other logo'], { type: 'image/png' }), 10, 10);
    await saveExportPreset('Signed', signed('logo'));
    const presets = made.values.get('toollyst:export-presets');
    const files = logosIn(made.kept);

    // The settings won't write: the new logo is taken back off.
    made.failing.setting = 'toollyst:export-presets';
    await expect(saveExportPreset('Signed', signed('other'))).rejects.toThrow(
      'Couldn’t save the preset: The storage is full.',
    );
    // The logo won't write: the settings are never changed.
    made.failing.setting = null;
    made.failing.file = true;
    await expect(saveExportPreset('Other', signed('other'))).rejects.toThrow(
      'Couldn’t save the preset: The disk is full.',
    );
    expect(made.values.get('toollyst:export-presets')).toBe(presets);
    expect(logosIn(made.kept)).toEqual(files);

    // A picture that isn't open is said, not kept as a photo's id.
    made.failing.file = false;
    close('other');
    await expect(saveExportPreset('Other', signed('other'))).rejects.toThrow(
      'The watermark’s picture is not open.',
    );
    expect(exportPresets().map((preset) => preset.name)).not.toContain('Other');
  });

  it('a logo with a layer that couldn’t be drawn is not kept, and says which', async () => {
    open('logo', new Blob(['logo pixels'], { type: 'image/png' }), 40, 20);
    const store = usePhotoStore.getState();
    const mark = { id: 'mark', toolId: 'layer:pattern', values: {} };
    usePhotoStore.setState({
      photos: {
        ...store.photos,
        logo: { ...store.photos.logo, steps: [{ ...mark, enabled: true }] },
      },
    });
    store.setOutput('logo', null, undefined, []);
    store.setUndrawn('logo', { mark: 'This pattern has no picture.' });
    await expect(saveExportPreset('Signed', signed('logo'))).rejects.toThrow(
      'Couldn’t save the preset: “Pattern fill” of logo.png couldn’t be drawn',
    );
    expect(logosIn(made.kept)).toEqual([]);
    store.setUndrawn('logo', undefined);
  });

  it('one file for a logo however many name it, let go when none does', async () => {
    open('logo', new Blob(['logo pixels'], { type: 'image/png' }), 40, 20);
    await saveExportPreset('Signed', signed('logo'));
    await saveExportPreset('Signed small', {
      ...signed('logo'),
      quality: 60,
    });
    expect(logosIn(made.kept)).toHaveLength(1);

    // The last export's settings keep it too, never the photo's id.
    const { rememberExportSettings } = await import(
      '../../src/features/download-image/model/export-presets'
    );
    await rememberExportSettings(signed('logo'));
    expect(lastExportSettings().watermark?.picture).toBeNull();
    expect(lastExportSettings().watermark?.logo?.id).toBe(
      exportPreset('Signed')?.settings.watermark?.logo?.id,
    );

    expect(await removeExportPreset('Signed')).toBe(true);
    expect(await removeExportPreset('signed small')).toBe(true);
    // The last export still names it.
    expect(logosIn(made.kept)).toHaveLength(1);
    await rememberExportSettings(normalizeExportSettings({}));
    expect(logosIn(made.kept)).toEqual([]);
    expect(await removeExportPreset('Signed')).toBe(false);
  });
});
