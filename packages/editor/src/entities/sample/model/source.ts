import { loadSampleCatalog } from './catalog';

/**
 * A sample: a finished piece and how it was made, made with AI (`ai`) or by
 * hand (`hand`). Its project file (.toollyst) keeps the photo, the layers
 * and the making; Home opens it, and a work made from it opens its photo
 * from it again (never a copy of it).
 */
export type Sample = {
  id: string;
  name: string;
  made: 'ai' | 'hand';
  /** A picture of the result, ready to show. */
  thumbnail: string;
  /** Its shape, width over height: Home's card takes its height from it. */
  aspect: number;
  /** Its project file. Throws saying why when it can't be had. */
  file(): Promise<Blob>;
};

/**
 * Where the samples come from. The distribution registers one (the samples
 * on the assets CDN); until then there are none.
 */
export type SampleSource = {
  list(): Promise<Sample[]>;
};

/** No samples: what there is until a distribution registers its source. */
export const emptySampleSource: SampleSource = { list: async () => [] };

let source: SampleSource = emptySampleSource;

/** Sets where the samples come from (the distribution, at start). */
export function registerSampleSource(next: SampleSource) {
  source = next;
}

/** Where the samples come from. */
export const sampleSource = (): SampleSource => source;

/** The sample with this id; null when there is none (or no list). */
export async function findSample(id: string): Promise<Sample | null> {
  const list = await source.list().catch(() => []);
  return list.find((sample) => sample.id === id) ?? null;
}

/**
 * The samples on the assets CDN: a list (`samples.json`) and, beside it,
 * each one's project file and picture.
 */
export const cdnSampleSource: SampleSource = {
  list: async () =>
    (await loadSampleCatalog()).map((entry) => ({
      id: entry.id,
      name: entry.name,
      made: entry.made,
      thumbnail: entry.thumbnail,
      aspect: entry.aspect,
      file: async () => {
        const response = await fetch(entry.file);
        if (!response.ok) throw new Error('The sample could not be loaded.');
        return response.blob();
      },
    })),
};
