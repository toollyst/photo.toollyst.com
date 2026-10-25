import type { FileStore, Platform, Settings } from '@photo/platform';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

// The work sync listens for the window hiding; there is no page here.
vi.stubGlobal('document', {
  visibilityState: 'visible',
  addEventListener: () => {},
  removeEventListener: () => {},
});

const { forgetOpenPhotoRefs, setWorksKept, startWorkSync } = await import(
  '../../src/features/works'
);
const { setAssetOrigin, setPhotoOrigin } = await import(
  '../../src/entities/photo'
);
const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { registerPlatform } = await import('../../src/shared/platform');

const photo = (id: string, font?: string) => ({
  id,
  name: `${id}.jpg`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 10,
    height: 10,
    type: 'image/jpeg',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' as const },
  createdAt: 0,
  updatedAt: 0,
  ...(font
    ? {
        library: {
          fonts: [{ id: font, name: 'a.ttf', family: 'A', style: 'Regular' }],
        },
      }
    : {}),
});

/** Opens a photo picked from the device, its file remembered as `ref`. */
function openPicked(
  id: string,
  ref: string,
  font?: { id: string; ref: string },
) {
  usePhotoStore.getState().addPhotos([photo(id, font?.id)]);
  setPhotoOrigin(id, { kind: 'file', file: new File([], `${id}.jpg`), ref });
  if (font) {
    setAssetOrigin(font.id, {
      file: new File([], 'a.ttf'),
      part: { kind: 'whole' },
      ref: font.ref,
    });
  }
}

const close = (id: string) => usePhotoStore.getState().removePhoto(id);

/** Lets the forgetting that closing starts finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('the files of photos closed with Recent off (RT-176)', () => {
  let forgotten: string[];
  let values: Map<string, string>;
  let stop: () => void = () => {};

  beforeEach(() => {
    forgotten = [];
    values = new Map();
    const files: Partial<FileStore> = {
      read: async () => null,
      write: async () => {},
      remove: async () => {},
      folders: async () => [],
    };
    const settings: Partial<Settings> = {
      get: (key) => values.get(key) ?? null,
      set: (key, value) => {
        values.set(key, value);
      },
      remove: (key) => {
        values.delete(key);
      },
    };
    registerPlatform({
      files,
      settings,
      photos: {
        forget: async (ref: string) => {
          forgotten.push(ref);
        },
      },
    } as unknown as Platform);
  });

  afterEach(() => {
    stop();
    for (const id of Object.keys(usePhotoStore.getState().photos)) close(id);
  });

  it('forgets the file of a photo closed after Recent is turned off', async () => {
    openPicked('a', 'ref-a');
    await setWorksKept(false);
    // Still open: its file stays known.
    expect(forgotten).toEqual([]);
    stop = startWorkSync();

    close('a');
    await settle();
    expect(forgotten).toEqual(['ref-a']);
  });

  it('forgets the files its layers read too', async () => {
    await setWorksKept(false);
    stop = startWorkSync();
    openPicked('a', 'ref-a', { id: 'font-a', ref: 'ref-font' });

    close('a');
    await settle();
    expect(forgotten.sort()).toEqual(['ref-a', 'ref-font']);
  });

  it('keeps a file another open photo still holds', async () => {
    await setWorksKept(false);
    stop = startWorkSync();
    openPicked('a', 'ref-same');
    openPicked('b', 'ref-same');

    close('a');
    await settle();
    expect(forgotten).toEqual([]);

    close('b');
    await settle();
    expect(forgotten).toEqual(['ref-same']);
  });

  it('forgets nothing a photo closed with Recent on holds: its work names it', async () => {
    stop = startWorkSync();
    openPicked('a', 'ref-a');

    close('a');
    await settle();
    expect(forgotten).toEqual([]);
  });

  it('forgets the open photos’ files when the window goes with Recent off', async () => {
    openPicked('a', 'ref-a');
    openPicked('b', 'ref-b', { id: 'font-b', ref: 'ref-font' });
    await setWorksKept(false);

    await forgetOpenPhotoRefs();
    expect(forgotten.sort()).toEqual(['ref-a', 'ref-b', 'ref-font']);
  });

  it('forgets nothing when the window goes with Recent on', async () => {
    openPicked('a', 'ref-a');

    await forgetOpenPhotoRefs();
    expect(forgotten).toEqual([]);
  });
});
