import {
  applyDevelopPreset,
  changeInfo,
  type InfoChange,
  type KeptDevelopPreset,
  NO_INFO,
  settleOn,
} from '@photo/doc';
import { renderEngine, type Size } from '@photo/engine';

import {
  keepEditAssets,
  type Photo,
  renderDocument,
} from '../../../entities/photo';
import {
  loadWorks,
  putWorks,
  removeWorkFiles,
  THUMB_BOX,
  type WorkRecord,
  worksKept,
} from '../../../entities/work';
import { isPhotoFile, pickPhotoFolder } from '../../../features/open-photo';
import { developPreset, keepNewWork } from '../../../features/works';
import { eachOf } from '../../../shared/lib/each-of';
import { duplicateFinder } from '../lib/duplicates';
import { type FileLook, lookAt } from '../lib/look';

/*
 * Lightroom's Import: many photos into the library (Home's Recent) at once,
 * none opened, each a work that refers to its file (never a copy), with a
 * develop preset and what is said of them (keywords, copyright …) put on
 * as they come in. Each file is only looked at (`lookAt`): its photo is
 * read whole when it first opens. Files a work refers to already are left
 * out unless asked.
 */

export type ImportOptions = {
  /**
   * A develop preset (or the name of one kept here) put on each, with the
   * files its settings name.
   */
  preset?: KeptDevelopPreset | string;
  /** How much of the preset, % (100 by default). */
  amount?: number;
  /** What is said of each: keywords added, creator, copyright, stars … */
  info?: InfoChange;
  /** Files a work refers to already come in again too (false by default). */
  duplicates?: boolean;
  /** Stops it: what came in stays, nothing more does. */
  signal?: AbortSignal;
  /** How many files are done with. */
  onProgress?: (done: number) => void;
  /** Looks at files made already (the Import screen's); each is asked for once. */
  look?: (file: File) => Promise<FileLook>;
};

export type ImportResult = {
  /**
   * The new works (their ids) and their files' names, in the files' order;
   * `smaller` when the file is larger than this device edits, and opens at
   * that size (the file itself is kept as it is).
   */
  imported: {
    id: string;
    name: string;
    smaller?: { from: Size; to: Size };
  }[];
  /** Names of files a work refers to already, left out. */
  duplicates: string[];
  /** Names of files that aren't photos, or couldn't be read. */
  failed: string[];
  /**
   * Why it ended before the last file: asked to (`signal`), or the device
   * kept no more of them.
   */
  stopped?: 'asked' | 'device';
};

/**
 * How many come in at once: more than are looked at, as each then waits
 * for the disk a few times, which takes many side by side.
 */
const atOnce = () => 2 * renderEngine.glancesAtOnce() + 8;

/** How often what came in is shown in Recent. */
const SHOW_MS = 250;

/** The photo as it comes in: the preset and what is said put on. */
function prepared(
  photo: Photo,
  preset: KeptDevelopPreset | null,
  amount: number,
  info: InfoChange | undefined,
): Photo {
  let made: Photo = photo;
  const edit = preset
    ? applyDevelopPreset(made, preset.preset, amount, preset.assets)
    : null;
  if (edit) {
    // Its files (a LUT's table) here to draw and keep with the work.
    keepEditAssets(edit.assets);
    made = { ...made, ...settleOn(made, edit, made.source) };
  }
  return info
    ? { ...made, info: changeInfo(made.info ?? NO_INFO, info) }
    : made;
}

/** A photo looked at, as the store would hold it: nothing of it is open. */
function photoOf(file: File, { photo, small }: FileLook, at: number): Photo {
  return {
    id: crypto.randomUUID(),
    name: file.name,
    source: {
      blob: small,
      thumbBlob: small,
      type: file.type,
      size: file.size,
      url: '',
      thumbUrl: '',
      ...photo,
    },
    steps: [],
    groups: {},
    selection: { kind: 'output' },
    createdAt: at,
    updatedAt: at,
  };
}

/**
 * Brings `files` into the library as works, a few at a time. Throws when
 * works aren't kept on this device, or no preset has that name.
 */
export async function importPhotos(
  files: Iterable<File> | AsyncIterable<File>,
  {
    preset: asked,
    amount = 100,
    info,
    duplicates = false,
    signal,
    onProgress,
    look = (file) => lookAt(file, THUMB_BOX),
  }: ImportOptions = {},
): Promise<ImportResult> {
  if (!worksKept()) {
    throw new Error(
      'Recent is turned off on this device: turn it on to import.',
    );
  }
  const preset =
    typeof asked === 'string' ? await developPreset(asked) : (asked ?? null);
  if (typeof asked === 'string' && !preset) {
    throw new Error(`There is no preset named "${asked}".`);
  }
  const known = duplicateFinder(
    duplicates ? [] : (await loadWorks()).map((work) => work.source),
  );
  const imported: ImportResult['imported'] = [];
  const result: ImportResult = { imported: [], duplicates: [], failed: [] };
  // One import is one moment: its photos go by when they were taken.
  const at = Date.now();
  let done = 0;

  // Many come in at once: Recent takes them a few times a second.
  let waiting: { record: WorkRecord; thumb: boolean }[] = [];
  let shows: ReturnType<typeof setTimeout> | null = null;
  const show = () => {
    if (shows) clearTimeout(shows);
    shows = null;
    if (waiting.length) putWorks(waiting);
    waiting = [];
  };

  const bring = async (file: File, index: number) => {
    let read: FileLook;
    try {
      read = await look(file);
    } catch {
      result.failed.push(file.name);
      return;
    }
    if (signal?.aborted) return;
    const photo = prepared(photoOf(file, read, at), preset, amount, info);
    // How it looks: the preset drawn, else the photo itself.
    const small = photo.steps.length
      ? await renderDocument(`import:${photo.id}`, read.small, photo).catch(
          () => read.small,
        )
      : read.small;
    if (signal?.aborted) return;
    try {
      await keepNewWork(
        photo,
        file,
        { blob: small, ...read.size },
        (record) => {
          waiting.push({ record, thumb: true });
          shows ??= setTimeout(show, SHOW_MS);
        },
      );
    } catch {
      // The device keeps no more: nothing half kept, and no more tried.
      result.stopped = 'device';
      result.failed.push(file.name);
      await removeWorkFiles(photo.id).catch(() => {});
      return;
    }
    imported[index] = {
      id: photo.id,
      name: file.name,
      ...(read.smaller ? { smaller: read.smaller } : {}),
    };
  };

  /** The files still to come, while it goes on. */
  async function* coming() {
    for await (const file of files) {
      if (signal?.aborted || !worksKept()) result.stopped ??= 'asked';
      if (result.stopped) return;
      yield file;
    }
  }
  try {
    await eachOf(coming(), atOnce(), async (file, index) => {
      if (!isPhotoFile(file)) result.failed.push(file.name);
      else if (!duplicates && known.has(file)) {
        result.duplicates.push(file.name);
      } else {
        // A second file the same as this one is a duplicate too.
        known.add(file);
        await bring(file, index);
      }
      if (!signal?.aborted) onProgress?.(++done);
    });
  } finally {
    show();
  }
  if (signal?.aborted) result.stopped ??= 'asked';
  return { ...result, imported: imported.filter(Boolean) };
}

/**
 * Brings in the photos of a folder the person picks, its subfolders too
 * unless `subfolders` is false. Null when they cancel.
 */
export async function importFolder({
  subfolders = true,
  ...options
}: ImportOptions & {
  subfolders?: boolean;
} = {}): Promise<ImportResult | null> {
  if (!worksKept()) {
    throw new Error(
      'Recent is turned off on this device: turn it on to import.',
    );
  }
  const files = await pickPhotoFolder({ subfolders });
  return files.length ? importPhotos(files, options) : null;
}
