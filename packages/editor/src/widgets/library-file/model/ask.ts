import { create } from 'zustand';

import { pickPhotoFolder } from '../../../features/open-photo';
import { pickFiles } from '../../../shared/lib/pick-files';
import { PHOTOS_FILE, readPhotosFile } from '../lib/file';
import type { WhenBoth } from '../lib/which';
import {
  type Brought,
  bringPhotosFile,
  type Look,
  lookAtPhotosFile,
} from './bring';
import { countMissing, findPhotosIn } from './find';

/*
 * What the dialogs of a library's file show: one being made, one being
 * brought in, photos that aren't where they were.
 */

type Asking =
  /** Photos to go in a file: these, or all there are (null). */
  | { kind: 'save'; ids: readonly string[] | null }
  | { kind: 'reading'; name: string }
  | { kind: 'bring'; name: string; look: Look }
  | { kind: 'bringing'; done: number; total: number }
  /** Photos that aren't where they were; `brought`: what a file brought just now. */
  | {
      kind: 'missing';
      count: number;
      brought: Brought | null;
      beside: Readonly<Record<string, string>>;
      /** What the last folder came to. */
      found: { found: number; unkept: boolean } | null;
    }
  | { kind: 'looking' }
  | { kind: 'problem'; message: string };

export const usePhotosFile = create<{ asking: Asking | null }>()(() => ({
  asking: null,
}));

const show = (asking: Asking | null) => usePhotosFile.setState({ asking });

/** What is under way now, and stops as its dialog closes. */
let working: AbortController | null = null;

/** Starts something a closed dialog stops. */
function start(): AbortSignal {
  working?.abort();
  working = new AbortController();
  return working.signal;
}

export function closePhotosFile() {
  working?.abort();
  working = null;
  show(null);
}

const problem = (error: unknown) =>
  show({
    kind: 'problem',
    message: error instanceof Error ? error.message : '',
  });

/** Asks how photos go in a file: these, or every one of Recent. */
export const askPhotosFile = (ids: readonly string[] | null) =>
  show({ kind: 'save', ids });

/** Looks at a library's file, and asks before it comes in. */
export async function openPhotosFile(file: File): Promise<void> {
  const signal = start();
  show({ kind: 'reading', name: file.name });
  try {
    const look = await lookAtPhotosFile(await readPhotosFile(file), signal);
    if (!signal.aborted) show({ kind: 'bring', name: file.name, look });
  } catch (error) {
    if (!signal.aborted) problem(error);
  }
}

/** Asks for a library's file. */
export async function pickPhotosFile(): Promise<void> {
  const [file] = await pickFiles({ accept: PHOTOS_FILE, multiple: false });
  if (file) await openPhotosFile(file);
}

/** Brings in what was looked at; those whose files aren't here are asked for next. */
export async function bringIn(look: Look, whenBoth: WhenBoth): Promise<void> {
  const signal = start();
  const said = (done: number) =>
    show({ kind: 'bringing', done, total: look.count });
  said(0);
  try {
    const brought = await bringPhotosFile(look, {
      whenBoth,
      signal,
      onDone: (done) => {
        if (!signal.aborted) said(done);
      },
    });
    show({
      kind: 'missing',
      count: brought.missing.length,
      brought,
      beside: look.file.beside,
      found: null,
    });
  } catch (error) {
    problem(error);
  }
}

/** Shows how many photos aren't where they were. */
export async function askMissing(): Promise<void> {
  const signal = start();
  show({ kind: 'looking' });
  try {
    const count = await countMissing();
    if (signal.aborted) return;
    show({ kind: 'missing', count, brought: null, beside: {}, found: null });
  } catch (error) {
    if (!signal.aborted) problem(error);
  }
}

/** Looks for them in a folder the person picks. Call it on a click. */
export async function findInFolder(
  asking: Extract<Asking, { kind: 'missing' }>,
): Promise<void> {
  const files = await pickPhotoFolder({ subfolders: true });
  if (!files.length) return;
  const signal = start();
  show({ kind: 'looking' });
  try {
    const { found, left, unkept } = await findPhotosIn(files, asking.beside);
    if (signal.aborted) return;
    show({ ...asking, count: left, found: { found, unkept } });
  } catch (error) {
    if (!signal.aborted) problem(error);
  }
}
