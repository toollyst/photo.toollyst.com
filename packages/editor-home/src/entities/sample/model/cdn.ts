import { loadSampleCatalog, openSampleProject } from '@photo/editor';

import type { SampleSource } from './source';

/**
 * The samples on the assets CDN: each opens as a photo with its layers and
 * how it was made, for the sample's screen and its replay.
 */
export const cdnSampleSource: SampleSource = {
  list: async () =>
    (await loadSampleCatalog()).map((entry) => ({
      id: entry.id,
      name: entry.name,
      made: entry.made,
      thumbnail: entry.thumbnail,
      aspect: entry.aspect,
      open: async () => {
        await openSampleProject(entry);
      },
    })),
};
