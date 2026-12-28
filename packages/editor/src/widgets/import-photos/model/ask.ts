import { create } from 'zustand';

import { pickPhotoFiles, pickPhotoFolder } from '../../../features/open-photo';

/**
 * The photos the person is asked about before they come in, the Import
 * screen's: null while it isn't open.
 */
export const useImportAsk = create<{ files: readonly File[] | null }>()(() => ({
  files: null,
}));

/** Opens the Import screen on photos: which of them, and with what. */
export function askToImport(files: readonly File[]) {
  if (files.length) useImportAsk.setState({ files });
}

/** Asks for photos, then what to bring in of them. */
export const importFromFiles = async () =>
  askToImport(await pickPhotoFiles({ multiple: true }));

/** Asks for a folder, then what to bring in of it and its subfolders. */
export const importFromFolder = async () =>
  askToImport(await pickPhotoFolder({ subfolders: true }));

export const closeImport = () => useImportAsk.setState({ files: null });
