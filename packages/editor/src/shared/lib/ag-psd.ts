import type { PsdFile } from '@photo/engine-director';

import { cdnConfig } from '../config/cdn';

/** What the editor uses of ag-psd (Photoshop files), by the shapes engine-director maps. */
export type AgPsd = {
  readPsd(
    buffer: ArrayBuffer,
    options: {
      /** Pixels as bytes, not canvases (no premultiplied alpha). */
      useImageData: true;
      skipThumbnail: true;
      skipLinkedFilesData: true;
    },
  ): PsdFile;
  writePsdUint8Array(psd: PsdFile): Uint8Array;
};

let library: Promise<AgPsd> | null = null;

/** ag-psd, loaded from the CDN the first time a Photoshop file is opened or saved. */
export function loadAgPsd(): Promise<AgPsd> {
  library ??= import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ cdnConfig.agPsd
  ).then(
    (module: AgPsd) => module,
    (error: unknown) => {
      // Let the next try load it again, e.g. once the connection is back.
      library = null;
      throw error;
    },
  );
  return library;
}
