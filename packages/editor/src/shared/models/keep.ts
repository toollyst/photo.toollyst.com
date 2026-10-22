import {
  canRun,
  currentModel,
  MODEL_ITEMS,
  type ModelAbilities,
  type ModelEntry,
  type ModelItem,
  modelBytes,
  modelFile,
  modelFolder,
  modelItem,
  modelPath,
  renderEngine,
} from '@photo/engine';
import { create } from 'zustand';

import { cdnConfig } from '../config/cdn';
import { files, imageGenerator } from '../platform';

/*
 * The models on this device: each downloaded once into the platform's files
 * (the browser's private storage, the desktop app's data folder) under
 * `models/<item>/`, checked against its pinned hash, and read from there
 * after that. An item whose model was replaced keeps using the one on the
 * device until it is updated (`updateModel`), so nothing large downloads in
 * the middle of an edit. Downloads in progress are kept here for screens.
 */

export type ModelDownload =
  | { status: 'downloading'; received: number; total: number }
  | { status: 'failed'; message: string };

type Downloads = { downloads: Record<string, ModelDownload> };

/** Downloads in progress or failed, by item. */
export const useModelDownloads = create<Downloads>(() => ({ downloads: {} }));

const note = (item: string, download: ModelDownload | null) =>
  useModelDownloads.setState(({ downloads }) => {
    const next = { ...downloads };
    if (download) next[item] = download;
    else delete next[item];
    return { downloads: next };
  });

/** An item's state on this device. */
export type ModelState = {
  item: ModelItem;
  /** The model the item uses now. */
  current: ModelEntry;
  /** Its models on this device, the newest first. */
  onDevice: ModelEntry[];
  /** An earlier model is here and the current one is not. */
  update: boolean;
  /** Bytes its models take on this device. */
  bytes: number;
};

/** A model native code runs: its files are the generator's, not the window's. */
const isNative = (model: ModelEntry) => model.runner === 'stable-diffusion-cpp';

async function isKept(model: ModelEntry): Promise<boolean> {
  if (isNative(model)) {
    return (await imageGenerator()?.isKept(model)) ?? false;
  }
  const found = await Promise.all(
    model.files.map(async (file) => {
      const kept = await files()
        .read(modelPath(model, file))
        .catch(() => null);
      return kept?.size === file.bytes;
    }),
  );
  return found.every(Boolean);
}

let webgpu: Promise<boolean> | null = null;

/**
 * What this device can run: WebGPU with room for large graphs (the worker
 * checks the same), and native code where the app has a generator.
 */
export async function deviceAbilities(): Promise<ModelAbilities> {
  webgpu ??= (async () => {
    const gpu = (
      navigator as {
        gpu?: {
          requestAdapter(): Promise<{
            limits: { maxStorageBuffersPerShaderStage: number };
          } | null>;
        };
      }
    ).gpu;
    const adapter = await gpu?.requestAdapter().catch(() => null);
    return (adapter?.limits.maxStorageBuffersPerShaderStage ?? 0) >= 8;
  })();
  return { webgpu: await webgpu, native: imageGenerator() !== null };
}

/** Every item's state on this device, in list order. */
export async function modelStates(): Promise<ModelState[]> {
  const can = await deviceAbilities();
  // An item no model of runs here (the generator, on the web) isn't listed.
  const runs = MODEL_ITEMS.filter((item) =>
    item.models.some((model) => canRun(model, can)),
  );
  return Promise.all(
    runs.map(async (item) => {
      const onDevice: ModelEntry[] = [];
      for (const model of item.models) {
        if (await isKept(model)) onDevice.push(model);
      }
      const current = currentModel(item, can);
      return {
        item,
        current,
        onDevice,
        update: onDevice.length > 0 && !onDevice.includes(current),
        bytes: onDevice.reduce((sum, model) => sum + modelBytes(model), 0),
      };
    }),
  );
}

const pending = new Map<
  string,
  { loading: Promise<Uint8Array[]>; stop: AbortController }
>();

/** A model's files as bytes, in catalog order: from this device, or downloaded and kept. */
function download(model: ModelEntry): Promise<Uint8Array[]> {
  const running = pending.get(model.item);
  if (running) return running.loading;
  const stop = new AbortController();
  const total = modelBytes(model);
  const loading = (async () => {
    const bytes: Uint8Array[] = [];
    const generator = imageGenerator();
    if (isNative(model)) {
      if (!generator) throw new Error('This app runs no native models.');
      // Gigabytes, kept by the app on disk: never read into the window.
      await generator.download(
        model,
        (received) =>
          note(model.item, { status: 'downloading', received, total }),
        stop.signal,
      );
      return bytes;
    }
    let before = 0;
    for (const file of model.files) {
      bytes.push(
        await modelFile(model, file, {
          keeping: files(),
          signal: stop.signal,
          onProgress: (received) =>
            note(model.item, {
              status: 'downloading',
              received: before + received,
              total,
            }),
        }),
      );
      before += file.bytes;
    }
    return bytes;
  })().then(
    (bytes) => {
      note(model.item, null);
      return bytes;
    },
    (error: unknown) => {
      note(
        model.item,
        stop.signal.aborted
          ? null
          : {
              status: 'failed',
              message: error instanceof Error ? error.message : String(error),
            },
      );
      throw error;
    },
  );
  pending.set(model.item, { loading, stop });
  void loading.finally(() => pending.delete(model.item)).catch(() => undefined);
  return loading;
}

const itemOf = (id: string) => {
  const item = modelItem(id);
  if (!item) throw new Error(`There is no model item ${id}.`);
  return item;
};

/**
 * The model an item runs with, and its files: the current one if it is on
 * this device, else an earlier one that is (until the item is updated), else
 * the current one, downloaded now.
 */
export async function modelFor(
  id: string,
  can?: ModelAbilities,
): Promise<{ model: ModelEntry; bytes: Uint8Array[] }> {
  const item = itemOf(id);
  const abilities = can ?? (await deviceAbilities());
  let model = currentModel(item, abilities);
  if (!(await isKept(model))) {
    const after = item.models.slice(item.models.indexOf(model) + 1);
    for (const earlier of after) {
      if (canRun(earlier, abilities) && (await isKept(earlier))) {
        model = earlier;
        break;
      }
    }
  }
  return { model, bytes: await download(model) };
}

/**
 * The model of an item native code runs (the generator's), when it is on
 * this device: the current one, else an earlier one kept until updated.
 * Null when none is here (nothing downloads for it in the middle of an edit).
 */
export async function keptNativeModel(id: string): Promise<ModelEntry | null> {
  const item = itemOf(id);
  for (const model of item.models) {
    if (isNative(model) && (await isKept(model))) return model;
  }
  return null;
}

/** Downloads an item's current model, if it is not on this device yet. */
export async function downloadModel(id: string): Promise<void> {
  await download(currentModel(itemOf(id), await deviceAbilities()));
}

/** Downloads an item's current model, then removes the ones it replaced. */
export async function updateModel(id: string): Promise<void> {
  const item = itemOf(id);
  const current = currentModel(item, await deviceAbilities());
  await download(current);
  for (const earlier of item.models.slice(item.models.indexOf(current) + 1)) {
    if (isNative(earlier)) await imageGenerator()?.remove(earlier);
    else await files().remove(`${modelFolder(item.id)}/${earlier.id}`);
  }
  renderEngine.forgetModel(item.id);
}

/** Removes an item's models from this device; it downloads again when next needed. */
export async function removeModel(id: string): Promise<void> {
  const item = itemOf(id);
  pending.get(item.id)?.stop.abort();
  for (const model of item.models.filter(isNative)) {
    await imageGenerator()?.remove(model);
  }
  await files().remove(modelFolder(item.id));
  note(item.id, null);
  renderEngine.forgetModel(item.id);
}

/** Stops an item's download in progress. */
export function cancelModelDownload(id: string) {
  pending.get(id)?.stop.abort();
}

/**
 * Lets the render worker's layers get their models here, as the window's
 * do, and MediaPipe from the CDN.
 */
export function provideModelsToEngine() {
  renderEngine.provideModels(async (item, can) => {
    const { model, bytes } = await modelFor(item, can);
    return { model: model.id, files: bytes };
  }, cdnConfig.mediapipe);
}
