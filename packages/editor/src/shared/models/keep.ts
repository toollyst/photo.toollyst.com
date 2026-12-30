import {
  canRun,
  currentModel,
  deviceAbilities,
  MODEL_ITEMS,
  type ModelAbilities,
  type ModelEntry,
  type ModelFiles,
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
import { files } from '../platform';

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
  | {
      status: 'failed';
      message: string;
      /** It came whole, and the device could not keep it (a full disk, say). */
      unkept?: true;
    };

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

async function isKept(model: ModelEntry): Promise<boolean> {
  const found = await Promise.all(
    model.files.map(async (file) => {
      const size = await files()
        .size(modelPath(model, file))
        .catch(() => null);
      return size === file.bytes;
    }),
  );
  return found.every(Boolean);
}

/** Whether an item runs here without a download, and the bytes one is (of its current model). */
export type ModelHere = { here: boolean; bytes: number };

/**
 * `ModelHere` by item: asked of the device once (`modelHere`), then kept
 * true as models come and go.
 */
export const useModelsHere = create<Record<string, ModelHere | undefined>>(
  () => ({}),
);

const noteHere = (item: string, here: boolean, current: ModelEntry) => {
  const known = useModelsHere.getState()[item];
  const bytes = modelBytes(current);
  if (known?.here === here && known.bytes === bytes) return;
  useModelsHere.setState({ [item]: { here, bytes } });
};

/** Every item's state on this device, in list order. */
export async function modelStates(): Promise<ModelState[]> {
  const can = await deviceAbilities();
  return Promise.all(
    MODEL_ITEMS.map(async (item) => {
      const onDevice: ModelEntry[] = [];
      for (const model of item.models) {
        if (await isKept(model)) onDevice.push(model);
      }
      const current = currentModel(item, can);
      noteHere(
        item.id,
        onDevice.some((model) => canRun(model, can)),
        current,
      );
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

/** What a download gave: the model's files, in catalog order, and whether the device kept them all. */
type Got = { files: Blob[]; kept: boolean };

const pending = new Map<
  string,
  { loading: Promise<Got>; stop: AbortController }
>();

/** A model's files: from this device, or downloaded and kept. */
function download(model: ModelEntry): Promise<Got> {
  const running = pending.get(model.item);
  if (running) return running.loading;
  const stop = new AbortController();
  const total = modelBytes(model);
  // From the press on, not from its first byte.
  note(model.item, { status: 'downloading', received: 0, total });
  const loading = (async () => {
    const got: Got = { files: [], kept: true };
    let before = 0;
    for (const file of model.files) {
      const each = await modelFile(model, file, {
        keeping: files(),
        signal: stop.signal,
        onProgress: (received) =>
          note(model.item, {
            status: 'downloading',
            received: before + received,
            total,
          }),
        // Off the window, which a large one would hold.
        join: (parts) => renderEngine.joinParts(parts),
      });
      got.files.push(each.file);
      got.kept &&= each.kept;
      before += file.bytes;
    }
    return got;
  })().then(
    (got) => {
      note(model.item, null);
      if (got.kept) noteHere(model.item, true, model);
      return got;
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

/**
 * Waits for an item's download in progress to end, stopping it first if
 * asked: a file it was already writing lands before this returns, so a
 * removal after it can't be undone by that write.
 */
async function settled(item: string, stop: boolean): Promise<void> {
  const running = pending.get(item);
  if (!running) return;
  if (stop) running.stop.abort();
  await running.loading.catch(() => undefined);
}

const itemOf = (id: string) => {
  const item = modelItem(id);
  if (!item) throw new Error(`There is no model item ${id}.`);
  return item;
};

/**
 * The model an item runs with here, and whether it is on this device: the
 * current one when it is, else an earlier one that is (until the item is
 * updated), else the current one.
 */
async function modelHereOf(
  item: ModelItem,
  can: ModelAbilities,
): Promise<{ model: ModelEntry; here: boolean }> {
  const current = currentModel(item, can);
  for (const model of item.models.slice(item.models.indexOf(current))) {
    if (canRun(model, can) && (await isKept(model))) {
      return { model, here: true };
    }
  }
  return { model: current, here: false };
}

/**
 * Whether an item runs here without a download. One that is here is asked of
 * the device once; one that isn't, each time: another window of the app may
 * have brought it.
 */
export async function modelHere(id: string): Promise<boolean> {
  const known = useModelsHere.getState()[id];
  if (known?.here) return true;
  const can = await deviceAbilities();
  const item = itemOf(id);
  const { here } = await modelHereOf(item, can);
  // What came or went meanwhile knows better.
  if (useModelsHere.getState()[id] === known && (here || !known)) {
    noteHere(id, here, currentModel(item, can));
  }
  return useModelsHere.getState()[id]?.here ?? here;
}

/** Whether file `k` of a model is asked for: all are, or the graph's own and its weights. */
const isWanted = ({ files }: ModelEntry, wanted: ModelFiles, k: number) =>
  wanted === 'all' ||
  k === wanted ||
  (typeof wanted === 'number' && k === files[wanted]?.externalData?.file);

/** The files of a model on this device asked for (null for the others); null when one is gone. */
async function keptFiles(
  model: ModelEntry,
  wanted: ModelFiles,
): Promise<(Blob | null)[] | null> {
  const read: (Blob | null)[] = [];
  for (const [k, file] of model.files.entries()) {
    const asked = isWanted(model, wanted, k);
    const kept = asked
      ? await files()
          .read(modelPath(model, file))
          .catch(() => null)
      : null;
    if (asked && !kept) return null;
    read.push(kept);
  }
  return read;
}

/**
 * The model an item runs with and those of its files asked for: from this
 * device, or downloaded now. Which model it is alone (`none`) is told
 * without reading or downloading any of it.
 */
export async function modelFor(
  id: string,
  can?: ModelAbilities,
  wanted: ModelFiles = 'all',
): Promise<{ model: ModelEntry; files: (Blob | null)[] }> {
  const item = itemOf(id);
  const { model, here } = await modelHereOf(
    item,
    can ?? (await deviceAbilities()),
  );
  if (wanted === 'none') return { model, files: model.files.map(() => null) };
  const kept = here && !pending.has(id) ? await keptFiles(model, wanted) : null;
  if (kept) return { model, files: kept };
  const got = await download(model);
  return {
    model,
    files: got.files.map((file, k) =>
      isWanted(model, wanted, k) ? file : null,
    ),
  };
}

/** A model came whole and could not be kept on this device. */
export class ModelNotKeptError extends Error {}

/**
 * Downloads an item's current model, if it is not on this device yet.
 * Throws a ModelNotKeptError when it came and the device could not keep it
 * (its disk is full, say): it would come again the next time.
 */
export async function downloadModel(id: string): Promise<void> {
  const model = currentModel(itemOf(id), await deviceAbilities());
  const { kept } = await download(model);
  if (kept) return;
  const message = `${model.model} could not be kept on this device. Its disk may be full.`;
  note(id, { status: 'failed', message, unkept: true });
  throw new ModelNotKeptError(message);
}

/** Downloads an item's current model, then removes the ones it replaced. */
export async function updateModel(id: string): Promise<void> {
  const item = itemOf(id);
  const current = currentModel(item, await deviceAbilities());
  await downloadModel(id);
  await settled(item.id, false);
  for (const earlier of item.models.slice(item.models.indexOf(current) + 1)) {
    await files().remove(`${modelFolder(item.id)}/${earlier.id}`);
  }
  renderEngine.forgetModel(item.id);
}

/** Removes an item's models from this device; it downloads again when next needed. */
export async function removeModel(id: string): Promise<void> {
  const item = itemOf(id);
  await settled(item.id, true);
  await files().remove(modelFolder(item.id));
  noteHere(item.id, false, currentModel(item, await deviceAbilities()));
  note(item.id, null);
  renderEngine.forgetModel(item.id);
}

/** Forgets that an item's download failed: it is asked for anew. */
export function forgetFailedDownload(id: string) {
  if (useModelDownloads.getState().downloads[id]?.status === 'failed') {
    note(id, null);
  }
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
  renderEngine.provideModels(async (item, can, wanted) => {
    const { model, files } = await modelFor(item, can, wanted);
    return { model: model.id, files };
  }, cdnConfig.mediapipe);
}
