import {
  keepLensFiles,
  LENS_BYTES,
  LENS_FILES,
  LENS_FOLDER,
  lensFilePath,
  loadLensDatabase,
} from '@photo/engine';
import { create } from 'zustand';

import { ModelNotKeptError } from '../../../shared/models';
import { files } from '../../../shared/platform';

/*
 * lensfun's lens data on this device: each of its files kept as it is
 * first looked in, or all of them at once, so a lens is found with no
 * network after.
 */

type State = {
  /** How many of its files are here, of how many; null until looked at. */
  here: { files: number; of: number; bytes: number } | null;
  /** All of them being got: how many are. */
  getting: number | null;
};

export const useLensData = create<State>(() => ({ here: null, getting: null }));

/** Sees what is on the device, again when it changed. */
export async function readLensData(): Promise<void> {
  const sizes = await Promise.all(
    LENS_FILES.map((file) =>
      files()
        .size(lensFilePath(file))
        .catch(() => null),
    ),
  );
  const kept = sizes.filter((size) => size !== null);
  useLensData.setState({
    here: {
      files: kept.length,
      of: LENS_FILES.length,
      bytes: kept.reduce((sum, size) => sum + size, 0),
    },
  });
}

/** What all of it takes, in bytes. */
export const lensDataBytes = LENS_BYTES;

/** Gets all of it, once at a time. Rejects when it didn't come, or couldn't be kept; what came stays. */
export async function getLensData(): Promise<void> {
  if (useLensData.getState().getting !== null) return;
  useLensData.setState({ getting: 0 });
  try {
    const isKept = await keepLensFiles(files(), (there) =>
      useLensData.setState({ getting: there }),
    );
    if (!isKept) throw new ModelNotKeptError();
  } finally {
    useLensData.setState({ getting: null });
    await readLensData();
  }
}

/** Takes it off the device; it comes again when a lens is looked for. */
export async function removeLensData(): Promise<void> {
  await files().remove(LENS_FOLDER);
  await readLensData();
}

/** The data's files, from the device where they are kept. */
export const lensDatabase = (of: readonly string[]) =>
  loadLensDatabase(of, files());
