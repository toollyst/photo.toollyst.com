import { openProject, usePhotoStore } from '../../../entities/photo';
import { cdnConfig } from '../../../shared/config/cdn';
import { hostAssets } from '../../../shared/host';

/** Where the samples are: a list and, beside it, each one's project file and picture. */
const folder = () => `${hostAssets() ?? cdnConfig.assets}/photo/samples`;

/** A sample on the assets CDN: a project file that keeps how it was made. */
export type SampleEntry = {
  id: string;
  name: string;
  made: 'ai' | 'hand';
  /** The project file (.toollyst), by address. */
  file: string;
  /** A picture of the result, by address. */
  thumbnail: string;
  /** Width over height. */
  aspect: number;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A file name beside the list, never an address elsewhere. */
const beside = (value: unknown) =>
  typeof value === 'string' && /^[\w.-]+$/.test(value)
    ? `${folder()}/${value}`
    : null;

/** One entry of the list as kept (`samples.json`); null for anything else. */
export function readSampleEntry(kept: unknown): SampleEntry | null {
  if (!isObject(kept)) return null;
  const { id, name, made, aspect } = kept;
  const file = beside(kept.file);
  const thumbnail = beside(kept.thumbnail);
  if (
    typeof id !== 'string' ||
    !id ||
    typeof name !== 'string' ||
    !name ||
    (made !== 'ai' && made !== 'hand') ||
    typeof aspect !== 'number' ||
    !(aspect > 0.2 && aspect < 5) ||
    !file ||
    !thumbnail
  ) {
    return null;
  }
  return { id, name, made, file, thumbnail, aspect };
}

/** The samples on the assets CDN, in the list's order. Throws when it can't be read. */
export async function loadSampleCatalog(): Promise<SampleEntry[]> {
  const response = await fetch(`${folder()}/samples.json`);
  if (!response.ok) throw new Error('The samples could not be loaded.');
  const kept: unknown = await response.json();
  const list =
    isObject(kept) && Array.isArray(kept.samples) ? kept.samples : [];
  return list.flatMap((entry) => {
    const sample = readSampleEntry(entry);
    return sample ? [sample] : [];
  });
}

/**
 * Opens a sample with its layers and how it was made (for its replay), and
 * shows it. Returns the photo's id; throws saying why when it doesn't open.
 */
export async function openSampleProject(sample: SampleEntry): Promise<string> {
  const response = await fetch(sample.file);
  if (!response.ok) throw new Error('The sample could not be loaded.');
  // Its picture shows until its layers are calculated, never step by step.
  const side = 1000;
  const photoId = await openProject(await response.blob(), {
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
