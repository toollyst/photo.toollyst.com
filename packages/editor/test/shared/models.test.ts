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

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    MODEL_ITEMS: [ITEM],
    modelItem: (id: string) => (id === ITEM.id ? ITEM : null),
    // No workers here: a download's parts are made one file on this thread.
    renderEngine: { ...engine.renderEngine, joinParts: engine.joinParts },
  };
});

const {
  downloadModel,
  modelFor,
  ModelNotKeptError,
  modelHere,
  modelStates,
  removeModel,
  updateModel,
  useModelDownloads,
  useModelsHere,
} = await import('../../src/shared/models');
const { registerPlatform } = await import('../../src/shared/platform');

/** Files in memory, like a disk, and what was downloaded. */
const kept = new Map<string, Blob>();
const fetched: string[] = [];
/** Every file read, by path. */
const read: string[] = [];
/** The disk is full: nothing more is kept. */
let full = false;
/** A write that waits until it is let go, and tells when it has begun. */
let held: { began: () => void; until: Promise<void> } | null = null;
const store: FileStore = {
  available: async () => true,
  persist: async () => true,
  read: async (path) => {
    read.push(path);
    const blob = kept.get(path);
    return blob ? new File([blob], path) : null;
  },
  size: async (path) => kept.get(path)?.size ?? null,
  write: async (path, data) => {
    const holding = held;
    holding?.began();
    await holding?.until;
    if (full) throw new Error('No room.');
    kept.set(path, new Blob([data]));
  },
  remove: async (path) => {
    for (const key of [...kept.keys()]) {
      if (key === path || key.startsWith(`${path}/`)) kept.delete(key);
    }
  },
  folders: async () => [],
  usage: async () => null,
};

beforeEach(() => {
  held = null;
  full = false;
  read.length = 0;
  useModelsHere.setState({}, true);
  useModelDownloads.setState({ downloads: {} });
  kept.clear();
  fetched.length = 0;
  registerPlatform({ files: store } as unknown as Platform);
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    const text = url.includes('test-2') ? 'second weights' : 'first weights';
    return new Response(new TextEncoder().encode(text));
  });
});

const decode = (files: (Blob | null)[]) => files[0]?.text();

describe('the models on this device', () => {
  it('downloads the current model once, then reads it from the device', async () => {
    expect((await modelStates())[0]).toMatchObject({
      onDevice: [],
      update: false,
    });
    const first = await modelFor('tests');
    expect(first.model.id).toBe('test-2');
    expect(await decode(first.files)).toBe('second weights');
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

  it('keeps nothing when removed while the download is being written', async () => {
    let began!: () => void;
    let release!: () => void;
    const writing = new Promise<void>((resolve) => {
      began = resolve;
    });
    held = {
      began,
      until: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    const downloading = downloadModel('tests').catch(() => undefined);
    await writing;
    const removing = removeModel('tests');
    release();
    await Promise.all([downloading, removing]);
    expect([...kept.keys()]).toEqual([]);
    expect((await modelStates())[0]).toMatchObject({ onDevice: [], bytes: 0 });
  });

  it('tells which model it is without reading or downloading any of it', async () => {
    const asked = await modelFor('tests', undefined, 'none');
    expect(asked.model.id).toBe('test-2');
    expect(asked.files).toEqual([null]);
    await downloadModel('tests');
    read.length = 0;
    expect((await modelFor('tests', undefined, 'none')).model.id).toBe(
      'test-2',
    );
    await modelStates();
    expect(await modelHere('tests')).toBe(true);
    expect(read).toEqual([]);
    expect(fetched).toHaveLength(1);
  });

  it('remembers whether the item can run without a download, as it comes and goes', async () => {
    expect(await modelHere('tests')).toBe(false);
    expect(useModelsHere.getState().tests?.here).toBe(false);
    await downloadModel('tests');
    expect(useModelsHere.getState().tests?.here).toBe(true);
    await removeModel('tests');
    expect(useModelsHere.getState().tests?.here).toBe(false);
    // What a layer needed and got is here too.
    await modelFor('tests');
    expect(await modelHere('tests')).toBe(true);
  });

  it('sees what another window of the app brought', async () => {
    expect(await modelHere('tests')).toBe(false);
    await downloadModel('tests');
    // As this window remembers it, from before the other's download.
    useModelsHere.setState({ tests: { here: false } } as never);
    expect(await modelHere('tests')).toBe(true);
    expect(useModelsHere.getState().tests?.here).toBe(true);
  });

  it('says that what came could not be kept, and a layer still runs with it', async () => {
    full = true;
    await expect(downloadModel('tests')).rejects.toBeInstanceOf(
      ModelNotKeptError,
    );
    expect(useModelDownloads.getState().downloads.tests).toMatchObject({
      status: 'failed',
      unkept: true,
    });
    expect(await modelHere('tests')).toBe(false);
    expect(await decode((await modelFor('tests')).files)).toBe(
      'second weights',
    );
  });

  it('says there is no such item', async () => {
    await expect(modelFor('nothing')).rejects.toThrow('no model item');
  });
});
