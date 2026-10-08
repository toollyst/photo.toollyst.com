import type { FileSaver } from '@photo/platform';
import { documentFilesContract } from '@photo/platform/contract';

import { createWebDocumentFiles } from '../src/document-files';

// Documents over the browser's downloads, with the download recorded in
// place of the link: each save is a download of that name.
documentFilesContract('web', () => {
  const downloads: { name: string; data: Blob }[] = [];
  const saver: FileSaver = {
    save: (data, name) => void downloads.push({ name, data }),
    canShare: () => false,
    share: async () => {},
  };
  return {
    documents: createWebDocumentFiles(saver),
    read: async (place) =>
      downloads.findLast((download) => download.name === place.name)?.data ??
      null,
    // A page opens nothing it can write back.
    open: async () => null,
  };
});
