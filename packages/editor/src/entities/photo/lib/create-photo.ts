import { pngBits, renderEngine, type Size } from '@photo/engine';
import { createImageAsset, releaseImageAsset } from '../../../shared/lib/image';
import { provideModelsToEngine } from '../../../shared/models';
import { localFonts } from '../../../shared/platform';
import { answersKnown, noteAsked } from '../model/answers';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';
import { provideMachineToEngine } from './machine';
import {
  forgetOpenedSmaller,
  noteOpenedSmaller,
  tellOpenedSmaller,
} from './opened-smaller';

export type CreatedPhoto = {
  photo: Photo;
  /** Set when the file was too large for this device and opened scaled down. */
  original?: Size;
};

export type CreatePhotoOptions = {
  /**
   * The file's own size, when it was made smaller before it came here (a
   * HEIC drawn at the device's largest canvas): it opened smaller too.
   */
  original?: Size;
  /** The caller tells the person (several photos in one toast); noted all the same. */
  quiet?: boolean;
  /**
   * Bits a sample of the file the picture was made from, when it was
   * converted first (a 16-bit TIFF drawn in 8 bits). A PNG says its own.
   */
  bits?: number;
};

/** Bits a sample the picture's file says it has, past the 8 the browser decodes. */
async function bitsOf(blob: Blob, given?: number): Promise<number | undefined> {
  const bits =
    given ?? pngBits(new Uint8Array(await blob.slice(0, 26).arrayBuffer()));
  return bits && bits > 8 ? bits : undefined;
}

/**
 * Opens a file as a photo. The render worker decodes it once, off the main
 * thread, and keeps the pixels for the steps; this side only gets the size
 * and a thumbnail, so a large photo never blocks the page. One larger than
 * this device edits opens smaller, never in silence: the person is told
 * (unless `quiet`), and `openedSmallerOf` keeps it for the agent.
 */
export async function createPhoto(
  blob: Blob,
  name: string,
  /** Its id when it has one already: a work opened again keeps its own. */
  id: string = crypto.randomUUID(),
  { original: before, quiet = false, bits: given }: CreatePhotoOptions = {},
): Promise<CreatedPhoto> {
  // The machine's memory (the engine's one budget) and the disk's scratch.
  void provideMachineToEngine();
  // Its layers may need a model (the subject, …): the worker asks the store.
  provideModelsToEngine();
  // What was answered before is found, whoever asks first.
  renderEngine.provideKnown((photoId) => {
    const photo = usePhotoStore.getState().photos[photoId];
    return photo && answersKnown(photoId, photo);
  });
  renderEngine.whenAsked(noteAsked);
  // Text in an installed font reads it from the device, by its name.
  renderEngine.provideFonts(
    async (name) => (await localFonts()?.read(name)) ?? null,
  );
  let info: Awaited<ReturnType<typeof renderEngine.open>>;
  try {
    info = await renderEngine.open(id, blob);
  } catch (error) {
    renderEngine.close(id);
    throw error;
  }
  const source = await createImageAsset(info.file ?? blob, {
    width: info.width,
    height: info.height,
    thumbBlob: info.thumb,
  });
  const original = before ?? info.original;
  const size = { width: info.width, height: info.height };
  if (original) {
    noteOpenedSmaller(id, original, size);
    if (!quiet) tellOpenedSmaller([{ name, from: original, to: size }]);
  } else {
    forgetOpenedSmaller(id);
  }
  const now = Date.now();
  // A file made smaller for this device is a new 8-bit one.
  const bits = info.file ? undefined : await bitsOf(blob, given);
  return {
    photo: {
      id,
      name,
      source,
      ...(bits ? { sourceBits: bits } : {}),
      steps: [],
      groups: {},
      selection: { kind: 'output' },
      createdAt: now,
      updatedAt: now,
    },
    ...(original ? { original } : {}),
  };
}

/**
 * Lets go of a photo made by `createPhoto` and never added (one kept
 * straight away, as an import does): its pixels in the worker and here.
 */
export function discardPhoto(photo: Photo) {
  forgetOpenedSmaller(photo.id);
  renderEngine.close(photo.id);
  releaseImageAsset(photo.source);
}
