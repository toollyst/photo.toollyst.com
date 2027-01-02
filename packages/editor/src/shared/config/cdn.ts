/**
 * Heavy code the browser loads on demand from public CDNs, never from our
 * host (Vercel serves no assets). Versions are pinned so a release upstream
 * can't change what runs here.
 */
export const cdnConfig = {
  /** HEIC/HEIF decoder (libheif), for browsers that can't open iPhone photos. */
  heicDecoder: 'https://cdn.jsdelivr.net/npm/heic-to@1.5.2/dist/heic-to.min.js',
  /**
   * LibRaw (LGPL-2.1/CDDL, built to WASM by libraw-wasm, ISC), which
   * develops camera RAW files: the folder of its ES module glue (about 70 KB)
   * and WebAssembly (1.4 MB), the first time a RAW is opened.
   */
  libraw: 'https://cdn.jsdelivr.net/npm/libraw-wasm@1.6.0/dist/',
  /**
   * paper.js, for combining shapes (unite, subtract …) on their curves. The
   * jsDelivr ES module build of the core (no PaperScript), about 60 KB gzipped.
   */
  paper: 'https://cdn.jsdelivr.net/npm/paper@0.16.0/dist/paper-core.js/+esm',
  /**
   * ag-psd (MIT), which reads and writes Photoshop files: opening a .psd as
   * layers, saving a photo as one. The jsDelivr ES module build, about 80 KB
   * gzipped with pako, the first time a PSD is opened or saved.
   */
  agPsd: 'https://cdn.jsdelivr.net/npm/ag-psd@34.4.6/+esm',
  /**
   * pdf.js (Apache-2.0), which reads PDF files: its last version with the
   * SVG backend, so a page comes in as a drawing (its vectors, text and
   * pictures as layers). The jsDelivr ES module build (about 320 KB) and
   * the worker that parses the file (about 1 MB), the first time a PDF is
   * opened.
   */
  pdfjs: {
    module: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/+esm',
    worker:
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
    /** The worker runs from its text, so it is checked against this first. */
    workerSha256:
      'feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b',
  },
  /**
   * MediaPipe Tasks Vision (Apache-2.0), which runs the face landmark model:
   * its ES module (about 40 KB gzipped) and the folder of its WebAssembly
   * runtime (about 13 MB, cached by the browser), the first time a face is
   * looked for. The model itself is in the engine's catalog (`MODELS`).
   */
  mediapipe: {
    module:
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0/vision_bundle.mjs',
    wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.1.0/wasm',
  },
  /**
   * MapLibre GL (BSD-3-Clause), which draws the streets of Home's map: its
   * ES module (about 1 MB) and its worker (0.5 MB), once the person turns
   * the streets on.
   */
  maplibre: {
    module:
      'https://cdn.jsdelivr.net/npm/maplibre-gl@6.23.1/dist/maplibre-gl.mjs',
    worker:
      'https://cdn.jsdelivr.net/npm/maplibre-gl@6.23.1/dist/maplibre-gl-worker.mjs',
    /** The worker runs from its text, so it is checked against this first. */
    workerSha256:
      'e3fcb6ebf12f6192267019387b9d430c84303a78102e8270340f5366099dbd57',
  },
  /**
   * OpenFreeMap (free, no key, for commercial use too; its data is
   * OpenStreetMap's): the look of the streets, which names where their
   * tiles, letters and signs come from, all on its own host.
   */
  streets: {
    light: 'https://tiles.openfreemap.org/styles/liberty',
    dark: 'https://tiles.openfreemap.org/styles/fiord',
  },
  /**
   * Our own images, from the public
   * toollyst/assets repository through jsDelivr. Bump the tag to publish new
   * files. A host may serve them from elsewhere (`Host.assets`: the assets
   * checkout in development).
   */
  assets: 'https://cdn.jsdelivr.net/gh/toollyst/assets@v6',
} as const;
