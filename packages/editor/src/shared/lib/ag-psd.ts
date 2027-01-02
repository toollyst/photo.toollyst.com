import type { AbrFile, PsdFile } from '@photo/doc';

import { importCode } from '@photo/engine';

import { cdnConfig } from '../config/cdn';

/** What the editor uses of ag-psd (Photoshop files), by the shapes doc maps. */
export type AgPsd = {
  readPsd(
    buffer: ArrayBuffer,
    options: {
      /** Pixels as bytes, not canvases (no premultiplied alpha). */
      useImageData: true;
      skipThumbnail: true;
      /** Without the files smart objects hold. */
      skipLinkedFilesData: boolean;
      /** Only the picture of every layer drawn together. */
      skipLayerImageData?: boolean;
      /** Without that picture (it reads it at 8 bits only). */
      skipCompositeImageData?: boolean;
      /** Bytes it may read into: past it the file is refused, not the window. */
      totalMemoryLimit?: number;
    },
  ): PsdFile;
  writePsdUint8Array(
    psd: PsdFile,
    /** `psb`: the large document format, which a side past 30,000 px needs. */
    options?: { psb?: boolean },
  ): Uint8Array;
  /** The brushes of a Photoshop brush file (.abr). */
  readAbr(bytes: Uint8Array): AbrFile;
};

let library: Promise<AgPsd> | null = null;

/** ag-psd, loaded from the CDN the first time a Photoshop file is opened or saved. */
export function loadAgPsd(): Promise<AgPsd> {
  library ??= importCode<AgPsd>(cdnConfig.agPsd).then(
    (module: AgPsd) => module,
    (error: unknown) => {
      // Let the next try load it again, e.g. once the connection is back.
      library = null;
      throw error;
    },
  );
  return library;
}
