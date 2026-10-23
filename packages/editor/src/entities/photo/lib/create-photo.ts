import { renderEngine, type Size } from '@photo/engine';
import { createImageAsset, releaseImageAsset } from '../../../shared/lib/image';
import { provideModelsToEngine } from '../../../shared/models';
import { localFonts } from '../../../shared/platform';
import type { Photo } from '../model/types';
import { provideMachineToEngine } from './machine';

export type CreatedPhoto = {
  photo: Photo;
  /** Set when the file was too large for this device and opened scaled down. */
  original?: Size;
};

/**
 * Opens a file as a photo. The render worker decodes it once, off the main
 * thread, and keeps the pixels for the steps; this side only gets the size
 * and a thumbnail, so a large photo never blocks the page.
 */
export async function createPhoto(
  blob: Blob,
  name: string,
  /** Its id when it has one already: a work opened again keeps its own. */
  id: string = crypto.randomUUID(),
): Promise<CreatedPhoto> {
  // The machine's memory (the engine's one budget) and the disk's scratch.
  void provideMachineToEngine();
  // Its layers may need a model (the subject, …): the worker asks the store.
  provideModelsToEngine();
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
  const now = Date.now();
  return {
    photo: {
      id,
      name,
      source,
      steps: [],
      groups: {},
      selection: { kind: 'output' },
      createdAt: now,
      updatedAt: now,
    },
    original: info.original,
  };
}

/**
 * Lets go of a photo made by `createPhoto` and never added (one kept
 * straight away, as an import does): its pixels in the worker and here.
 */
export function discardPhoto(photo: Photo) {
  renderEngine.close(photo.id);
  releaseImageAsset(photo.source);
}
