import type { ModelEntry, ModelItem } from '@photo/engine';
import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A file of `text`, as a model's catalog entry pins it. */
async function pinned(text: string, url: string) {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return {
    name: 'model.bin',
    url,
    sha256: [...new Uint8Array(hash)]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(''),
    bytes: bytes.length,
  };
}

const entry = async (id: string, text: string): Promise<ModelEntry> => ({
  id,
  item: 'tests',
  model: id,
  license: 'MIT',
  licenseUrl: 'https://example.com/license',
  runner: 'mediapipe-face-landmarker',
  files: [await pinned(text, `https://models.example/${id}/model.bin`)],
});

const NEW = await entry('test-2', 'second weights');
const OLD = await entry('test-1', 'first weights');
const ITEM: ModelItem = {
  id: 'tests',
  name: 'Tests',
  does: 'Tests',
  features: ['Testing'],
  models: [NEW, OLD],
};
/** A model native code runs: the generator keeps its files, not the window. */
const NATIVE: ModelEntry = {
  ...(await entry('native-1', 'native weights')),
  item: 'native',
  runner: 'stable-diffusion-cpp',
  needs: ['native'],
};
const NATIVE_ITEM: ModelItem = {
  id: 'native',
  name: 'Native',
  does: 'Tests',
  features: ['Testing'],
  models: [NATIVE],
};

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    MODEL_ITEMS: [ITEM, NATIVE_ITEM],
    modelItem: (id: string) =>
      [ITEM, NATIVE_ITEM].find((item) => item.id === id) ?? null,
  };
});

const { downloadModel, modelFor, modelStates, removeModel, updateModel } =
  await import('../../src/shared/models');
const { registerPlatform } = await import('../../src/shared/platform');

/** Files in memory, like a disk, and what was downloaded. */
const kept = new Map<string, Blob>();
const fetched: string[] = [];
const store: FileStore = {
  available: async () => true,
  persist: async () => true,
  read: async (path) => {
    const blob = kept.get(path);
    return blob ? new File([blob], path) : null;
  },
  write: async (path, data) => void kept.set(path, new Blob([data])),
  remove: async (path) => {
    for (const key of [...kept.keys()]) {
      if (key === path || key.startsWith(`${path}/`)) kept.delete(key);
    }
  },
  folders: async () => [],
  usage: async () => null,
};

beforeEach(() => {
  kept.clear();
  fetched.length = 0;
  registerPlatform({ files: store } as unknown as Platform);
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    const text = url.includes('test-2') ? 'second weights' : 'first weights';
    return new Response(new TextEncoder().encode(text));
  });
});

const decode = (bytes: Uint8Array[]) => new TextDecoder().decode(bytes[0]);

describe('the models on this device', () => {
  it('downloads the current model once, then reads it from the device', async () => {
    expect((await modelStates())[0]).toMatchObject({
      onDevice: [],
      update: false,
    });
    const first = await modelFor('tests');
    expect(first.model.id).toBe('test-2');
    expect(decode(first.bytes)).toBe('second weights');
    await modelFor('tests');
    expect(fetched).toHaveLength(1);
    expect((await modelStates())[0]).toMatchObject({
      onDevice: [NEW],
      update: false,
    });
  });

  it('keeps using a replaced model on the device until it is updated', async () => {
    // A device that downloaded the model before it was replaced.
    const [file] = OLD.files;
    kept.set(
      `models/tests/test-1/${file.sha256.slice(0, 16)}/model.bin`,
      new Blob(['first weights']),
    );
    expect((await modelStates())[0]).toMatchObject({
      onDevice: [OLD],
      update: true,
    });
    expect((await modelFor('tests')).model.id).toBe('test-1');
    expect(fetched).toHaveLength(0);

    await updateModel('tests');
    expect((await modelStates())[0]).toMatchObject({
      onDevice: [NEW],
      update: false,
    });
    expect((await modelFor('tests')).model.id).toBe('test-2');
  });

  it('removes an item’s models, and downloads again when asked', async () => {
    await downloadModel('tests');
    expect((await modelStates())[0].bytes).toBe(NEW.files[0].bytes);
    await removeModel('tests');
    expect((await modelStates())[0]).toMatchObject({ onDevice: [], bytes: 0 });
    await downloadModel('tests');
    expect(fetched).toHaveLength(2);
  });

  it('lists a native model only where the app has a generator, which keeps it', async () => {
    expect((await modelStates()).map(({ item }) => item.id)).toEqual(['tests']);
    const onDisk = new Set<string>();
    const generator = {
      isKept: async (model: ModelEntry) => onDisk.has(model.id),
      download: async (model: ModelEntry) => void onDisk.add(model.id),
      remove: async (model: ModelEntry) => void onDisk.delete(model.id),
      generate: async () => [],
    };
    registerPlatform({ files: store, generator } as unknown as Platform);
    expect((await modelStates())[1]).toMatchObject({ onDevice: [] });
    await downloadModel('native');
    expect(await generator.isKept(NATIVE)).toBe(true);
    // Not through the window: nothing fetched, nothing in its files.
    expect(fetched).toEqual([]);
    expect(kept.size).toBe(0);
    expect((await modelStates())[1]).toMatchObject({ onDevice: [NATIVE] });
    await removeModel('native');
    expect(await generator.isKept(NATIVE)).toBe(false);
  });

  it('says there is no such item', async () => {
    await expect(modelFor('nothing')).rejects.toThrow('no model item');
  });
});
