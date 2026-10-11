import { openProject, usePhotoStore } from '../../../entities/photo';
import { findSample, type Sample } from '../../../entities/sample';

/**
 * Opens a sample with its layers and how it was made (for its replay), and
 * shows it. Its photo is the sample's: untouched it is just the sample
 * (its own address, nothing kept in Recent), and once edited it is kept as
 * a work that opens its photo from the sample again. Returns the photo's
 * id; throws saying why when it doesn't open.
 */
export async function openSample(sample: Sample): Promise<string> {
  // Its picture shows until its layers are calculated, never step by step.
  const side = 1000;
  const photoId = await openProject(await sample.file(), {
    sample: sample.id,
    firstLook: {
      url: sample.thumbnail,
      width: Math.round(sample.aspect >= 1 ? side : side * sample.aspect),
      height: Math.round(sample.aspect >= 1 ? side / sample.aspect : side),
      owned: false,
    },
  });
  // Nothing selected, whatever its maker last touched: its card comes first.
  usePhotoStore.getState().select(photoId, { kind: 'output' });
  return photoId;
}

/** Opens the sample with this id; null when there is no such sample. */
export async function openSampleById(id: string): Promise<string | null> {
  const sample = await findSample(id);
  return sample ? openSample(sample) : null;
}
