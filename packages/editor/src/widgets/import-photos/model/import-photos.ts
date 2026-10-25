import {
  applyDevelopPreset,
  changeInfo,
  type InfoChange,
  type KeptDevelopPreset,
  NO_INFO,
  settleOn,
} from '@photo/doc';
import type { Size } from '@photo/engine';

import {
  discardPhoto,
  keepEditAssets,
  type Photo,
  renderDocument,
} from '../../../entities/photo';
import {
  listWorkRecords,
  type WorkSource,
  worksKept,
} from '../../../entities/work';
import {
  isPhotoFile,
  pickPhotoFolder,
  readPhotoFile,
} from '../../../features/open-photo';
import { developPreset, keepNewWork } from '../../../features/works';
import { importedAlready } from '../lib/duplicates';

/*
 * Lightroom's Import: many photos into the library (Home's Recent) at once,
 * none opened, each a work that refers to its file (never a copy), with a
 * develop preset and what is said of them (keywords, copyright …) put on
 * as they come in. Files a work refers to already are left out unless
 * asked. No screen offers it yet.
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
};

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

/**
 * Brings `files` into the library as works, one at a time. Throws when
 * works aren't kept on this device, or no preset has that name.
 */
export async function importPhotos(
  files: Iterable<File> | AsyncIterable<File>,
  { preset: asked, amount = 100, info, duplicates = false }: ImportOptions = {},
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
  const sources: WorkSource[] = duplicates
    ? []
    : (await listWorkRecords()).map((record) => record.source);
  const result: ImportResult = { imported: [], duplicates: [], failed: [] };
  for await (const file of files) {
    if (!isPhotoFile(file)) {
      result.failed.push(file.name);
      continue;
    }
    if (!duplicates && importedAlready(sources, file)) {
      result.duplicates.push(file.name);
      continue;
    }
    let read: Photo | null = null;
    try {
      const opened = await readPhotoFile(file);
      read = opened.photo;
      const smaller = opened.original
        ? {
            from: opened.original,
            to: {
              width: opened.photo.source.width,
              height: opened.photo.source.height,
            },
          }
        : undefined;
      const photo = prepared(read, preset, amount, info);
      // How it looks: the preset drawn, else the photo itself.
      const picture = photo.steps.length
        ? {
            blob: await renderDocument(
              `import:${photo.id}`,
              photo.source.blob,
              photo,
            ),
            width: photo.source.width,
            height: photo.source.height,
          }
        : photo.source;
      await keepNewWork(photo, file, picture);
      result.imported.push({
        id: photo.id,
        name: file.name,
        ...(smaller ? { smaller } : {}),
      });
      // A second file the same as this one is a duplicate too.
      sources.push({
        kind: 'file',
        ref: null,
        name: file.name,
        type: file.type,
        size: file.size,
        modified: file.lastModified || null,
      });
    } catch {
      result.failed.push(file.name);
    } finally {
      if (read) discardPhoto(read);
    }
  }
  return result;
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
