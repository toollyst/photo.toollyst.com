import {
  MODELS,
  type ModelEntry,
  modelById,
  modelFile,
  modelPath,
} from '@photo/engine';
import { create } from 'zustand';

import { files } from '../platform';

/*
 * The models on this device: each downloaded once into the platform's files
 * (the browser's private storage, the desktop app's data folder) under
 * `models/`, checked against its pinned hash, and read from there after
 * that. Downloads in progress are kept here, for a list of downloads and
 * progress where a screen shows them.
 */

export type ModelDownload =
  | { status: 'downloading'; received: number; total: number }
  | { status: 'failed'; message: string };

type Downloads = { downloads: Record<string, ModelDownload> };

export const useModelDownloads = create<Downloads>(() => ({ downloads: {} }));

const set = (id: string, download: ModelDownload | null) =>
  useModelDownloads.setState(({ downloads }) => {
    const next = { ...downloads };
    if (download) next[id] = download;
    else delete next[id];
    return { downloads: next };
  });

const pending = new Map<string, Promise<Uint8Array[]>>();

/**
 * A model's files as bytes, in its catalog order: from this device, or
 * downloaded, checked and kept. One download at a time per model.
 */
export function modelBytes(model: ModelEntry): Promise<Uint8Array[]> {
  const running = pending.get(model.id);
  if (running) return running;
  const total = model.files.reduce((sum, file) => sum + file.bytes, 0);
  let before = 0;
  const loading = (async () => {
    const bytes: Uint8Array[] = [];
    for (const file of model.files) {
      bytes.push(
        await modelFile(model, file, {
          keeping: files(),
          onProgress: (received) =>
            set(model.id, {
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
      set(model.id, null);
      return bytes;
    },
    (error: unknown) => {
      set(model.id, {
        status: 'failed',
        message: error instanceof Error ? error.message : String(error),
      });
      throw error;
    },
  );
  pending.set(model.id, loading);
  void loading.finally(() => pending.delete(model.id)).catch(() => undefined);
  return loading;
}

/** The ids of the models kept on this device, all their files there. */
export async function modelsOnDevice(): Promise<string[]> {
  const kept: string[] = [];
  for (const model of MODELS) {
    const all = await Promise.all(
      model.files.map(async (file) => {
        const found = await files()
          .read(modelPath(model, file))
          .catch(() => null);
        return found?.size === file.bytes;
      }),
    );
    if (all.every(Boolean)) kept.push(model.id);
  }
  return kept;
}

/** Removes a model from this device; it downloads again when next needed. */
export async function removeModel(id: string): Promise<void> {
  if (!modelById(id)) return;
  await files().remove(`models/${id}`);
}
