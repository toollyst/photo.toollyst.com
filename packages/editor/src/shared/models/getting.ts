import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import {
  cancelModelDownload,
  downloadModel,
  forgetFailedDownload,
  type ModelDownload,
  type ModelHere,
  ModelNotKeptError,
  modelHere,
  useModelDownloads,
  useModelsHere,
} from './keep';

/*
 * The models something needs before it can start, got together: asked for
 * by the person, stopped by them alone. Finding people takes two (people
 * and faces), one thing to them: one size, one bar, one Stop.
 */

/** How the models of something stand on this device. */
export type ModelsNeed =
  /** Not known yet: the device is being asked. */
  | { state: 'asking' }
  | { state: 'here' }
  | { state: 'missing'; bytes: number }
  | { state: 'getting'; received: number; bytes: number }
  /** `unkept`: it came, and the device could not keep it. */
  | { state: 'failed'; bytes: number; unkept: boolean };

const nameOf = (items: readonly string[]) => items.join();

/** Of those being got together, which were not here as it began, by `nameOf`. */
const useBatches = create<Record<string, readonly string[] | undefined>>(
  () => ({}),
);

export function needOf(
  items: readonly string[],
  here: Record<string, ModelHere | undefined>,
  downloads: Record<string, ModelDownload>,
  batch?: readonly string[],
): ModelsNeed {
  if (items.some((item) => !here[item])) return { state: 'asking' };
  const missing = items.filter((item) => !here[item]?.here);
  if (!missing.length) return { state: 'here' };
  const sum = (of: readonly string[], each: (item: string) => number) =>
    of.reduce((total, item) => total + each(item), 0);
  const sizeOf = (item: string) => here[item]?.bytes ?? 0;
  const now = missing.map((item) => downloads[item]);
  if (now.some((download) => download?.status === 'downloading')) {
    const all = batch ?? missing;
    return {
      state: 'getting',
      bytes: sum(all, sizeOf),
      received: sum(all, (item) => {
        const download = downloads[item];
        if (here[item]?.here) return sizeOf(item);
        return download?.status === 'downloading' ? download.received : 0;
      }),
    };
  }
  const bytes = sum(missing, sizeOf);
  const failed = now.filter((download) => download?.status === 'failed');
  return failed.length
    ? {
        state: 'failed',
        bytes,
        unkept: failed.some(
          (download) => download?.status === 'failed' && !!download.unkept,
        ),
      }
    : { state: 'missing', bytes };
}

/** How the models of something stand, while rendering. */
export function useModelsNeed(items: readonly string[]): ModelsNeed {
  const here = useModelsHere();
  const downloads = useModelDownloads((s) => s.downloads);
  const name = nameOf(items);
  const batch = useBatches((s) => s[name]);
  useEffect(() => {
    for (const item of name ? name.split(',') : []) void modelHere(item);
  }, [name]);
  return useMemo(
    () => needOf(name ? name.split(',') : [], here, downloads, batch),
    [name, here, downloads, batch],
  );
}

/** Whether all of them are on this device. */
export const modelsHere = async (items: readonly string[]): Promise<boolean> =>
  (await Promise.all(items.map((item) => modelHere(item)))).every(Boolean);

/**
 * Downloads those that are not on this device, together: `here` once all
 * are, `stopped` by the person, or `failed` (`useModelsNeed` says how).
 */
export async function getModels(
  items: readonly string[],
): Promise<'here' | 'stopped' | 'failed'> {
  const here = await Promise.all(items.map((item) => modelHere(item)));
  const missing = items.filter((_, k) => !here[k]);
  const name = nameOf(items);
  useBatches.setState({ [name]: missing });
  const done = await Promise.allSettled(
    missing.map(async (item) => {
      forgetFailedDownload(item);
      await downloadModel(item);
    }),
  );
  useBatches.setState({ [name]: undefined });
  const errors = done.flatMap((each) =>
    each.status === 'rejected' ? [each.reason as unknown] : [],
  );
  if (!errors.length) return 'here';
  return errors.every(isStopped) ? 'stopped' : 'failed';
}

const isStopped = (error: unknown) =>
  !(error instanceof ModelNotKeptError) &&
  error instanceof DOMException &&
  error.name === 'AbortError';

/** Stops the downloads of all of them. */
export function stopModels(items: readonly string[]) {
  for (const item of items) cancelModelDownload(item);
}

/** Forgets that any of them failed: they are asked for anew. */
export function forgetFailedModels(items: readonly string[]) {
  for (const item of items) forgetFailedDownload(item);
}
