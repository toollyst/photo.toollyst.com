import { create } from 'zustand';

import {
  type LutIndex,
  readLutIndex,
  removeLutTables,
  writeLutIndex,
} from '../lib/repository';
import type { KeptLut } from './types';

/*
 * The LUTs the person keeps on this device, read once a visit when first
 * asked for, and written as they change: a change that comes while another
 * waits goes with it, so a folder of hundreds is a few writes.
 */

/** Null until the library was read. */
export const useLutLibrary = create<{ index: LutIndex | null }>()(() => ({
  index: null,
}));

let loading: Promise<LutIndex> | null = null;

/** Reads the library, once; throws when the device can't (asked again, it tries again). */
export function loadLuts(): Promise<LutIndex> {
  loading ??= readLutIndex().then(
    (index) => {
      useLutLibrary.setState({ index });
      return index;
    },
    (error) => {
      loading = null;
      throw error;
    },
  );
  return loading.then((index) => useLutLibrary.getState().index ?? index);
}

/** The library as it is now; `loadLuts` first. */
export const keptLuts = (): readonly KeptLut[] =>
  useLutLibrary.getState().index?.luts ?? [];

export const keptLut = (id: string): KeptLut | undefined =>
  keptLuts().find((lut) => lut.id === id);

let last: Promise<void> = Promise.resolve();
let waiting: Promise<void> | null = null;
/** A write a moment from now (`changeLutsSoon`). */
let soon: ReturnType<typeof setTimeout> | undefined;
const SOON_MS = 1000;

/** The library written, as it is once its turn comes. Throws when the device can't keep it. */
export function saveLuts(): Promise<void> {
  clearTimeout(soon);
  soon = undefined;
  if (!waiting) {
    waiting = last.then(async () => {
      waiting = null;
      const { index } = useLutLibrary.getState();
      if (index) await writeLutIndex(index);
    });
    last = waiting.catch(() => {});
  }
  return waiting;
}

function change(make: (index: LutIndex) => LutIndex) {
  const { index } = useLutLibrary.getState();
  if (!index) throw new Error('The LUTs were not read yet.');
  useLutLibrary.setState({ index: make(index) });
}

/** Changes the library at once, and writes it: throws when the device can't keep it. */
export function changeLuts(make: (index: LutIndex) => LutIndex) {
  change(make);
  return saveLuts();
}

/** The same for one of many changes: written a moment later, `saveLuts` when the last is in. */
export function changeLutsSoon(make: (index: LutIndex) => LutIndex) {
  change(make);
  soon ??= setTimeout(() => void saveLuts().catch(() => {}), SOON_MS);
}

/** Changes one LUT. */
export const changeLut = (id: string, to: Partial<KeptLut>) =>
  changeLuts((index) => ({
    ...index,
    luts: index.luts.map((lut) => (lut.id === id ? { ...lut, ...to } : lut)),
  }));

/** Stars a LUT, or takes its star off. */
export const starLut = (id: string, on: boolean) =>
  changeLut(id, { star: on || undefined });

/**
 * Takes LUTs out of the library: they wait among the gone, their stars and
 * files with them, until `letGoOfLuts`.
 */
export function removeLuts(ids: Iterable<string>) {
  const out = new Set(ids);
  return changeLuts(({ luts, gone }) => ({
    luts: luts.filter((lut) => !out.has(lut.id)),
    gone: [...gone, ...luts.filter((lut) => out.has(lut.id))],
  }));
}

/** Brings back LUTs taken out, where they were; not those whose file was put in again since. */
export function restoreLuts(ids: Iterable<string>) {
  const back = new Set(ids);
  return changeLuts(({ luts, gone }) => {
    const here = new Set(luts.map(({ ref }) => ref));
    return {
      luts: [
        ...luts,
        ...gone.filter(
          ({ id, ref }) => back.has(id) && (!ref || !here.has(ref)),
        ),
      ].sort((a, b) => a.at - b.at),
      gone: gone.filter((lut) => !back.has(lut.id)),
    };
  });
}

/**
 * Lets LUTs taken out go for good: the tables no other LUT has. The
 * references to their files, for the caller to let go of.
 */
export async function letGoOfLuts(ids: Iterable<string>): Promise<string[]> {
  const over = new Set(ids);
  const { index } = useLutLibrary.getState();
  const left = index?.gone.filter((lut) => over.has(lut.id)) ?? [];
  if (!left.length) return [];
  await changeLuts(({ luts, gone }) => ({
    luts,
    gone: gone.filter((lut) => !over.has(lut.id)),
  }));
  await dropTables(left.map((lut) => lut.table));
  return left.flatMap(({ ref }) => ref ?? []);
}

/** Removes the kept files of tables no LUT has any more. */
export async function dropTables(tables: Iterable<string>) {
  for (const table of new Set(tables)) {
    const { index } = useLutLibrary.getState();
    const used = [...(index?.luts ?? []), ...(index?.gone ?? [])];
    if (used.some((lut) => lut.table === table)) continue;
    await removeLutTables(table).catch(() => {});
  }
}

/**
 * Where the library's files are, those taken out and not let go yet too:
 * the references nothing else may let go of. Null when it can't be read,
 * and any of them may be its.
 */
export async function keptLutRefs(): Promise<string[] | null> {
  try {
    await loadLuts();
  } catch {
    return null;
  }
  const { index } = useLutLibrary.getState();
  return [...(index?.luts ?? []), ...(index?.gone ?? [])].flatMap(
    ({ ref }) => ref ?? [],
  );
}
