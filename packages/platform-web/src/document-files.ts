import type { DocumentFiles, FileSaver } from '@photo/platform';

/**
 * Documents in a browser: each save downloads a copy, so saving again
 * downloads another. Nothing a page opened can be written back.
 */
export function createWebDocumentFiles(saver: FileSaver): DocumentFiles {
  return {
    async saveAs(data, fileName) {
      saver.save(data, fileName);
      return { name: fileName, id: `download:${fileName}` };
    },
    async save(place, data) {
      saver.save(data, place.name);
    },
    placeOf: () => null,
  };
}
