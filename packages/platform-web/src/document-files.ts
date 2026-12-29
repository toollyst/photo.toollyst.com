import type { DocumentFiles, FileSaver } from '@photo/platform';

/**
 * Documents in a browser: each save downloads a copy, so saving again
 * downloads another. Nothing a page opened can be written back.
 */
export function createWebDocumentFiles(saver: FileSaver): DocumentFiles {
  return {
    async saveAs(data, fileName) {
      const place = { name: fileName, id: `download:${fileName}` };
      const made = typeof data === 'function' ? await data(place) : data;
      await saver.save(made, fileName);
      return place;
    },
    async save(place, data) {
      await saver.save(data, place.name);
    },
    placeOf: () => null,
    // A download is a file of its own.
    isAt: () => false,
  };
}
