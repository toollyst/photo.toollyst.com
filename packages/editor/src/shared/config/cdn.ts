/**
 * Heavy code the browser loads on demand from public CDNs, never from our
 * host (Vercel serves no assets). Versions are pinned so a release upstream
 * can't change what runs here.
 */
export const cdnConfig = {
  /** HEIC/HEIF decoder (libheif), for browsers that can't open iPhone photos. */
  heicDecoder: 'https://cdn.jsdelivr.net/npm/heic-to@1.5.2/dist/heic-to.min.js',
  /**
   * paper.js, for combining shapes (unite, subtract …) on their curves. The
   * jsDelivr ES module build of the core (no PaperScript), about 60 KB gzipped.
   */
  paper: 'https://cdn.jsdelivr.net/npm/paper@0.12.18/dist/paper-core.js/+esm',
  /**
   * ag-psd (MIT), which reads and writes Photoshop files: opening a .psd as
   * layers, saving a photo as one. The jsDelivr ES module build, about 80 KB
   * gzipped with pako, the first time a PSD is opened or saved.
   */
  agPsd: 'https://cdn.jsdelivr.net/npm/ag-psd@31.0.2/+esm',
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
   * Our own images (sample photos and their results), from the public
   * toollyst/assets repository through jsDelivr. Bump the tag to publish new
   * files. A host may serve them from elsewhere (`Host.assets`: the assets
   * checkout in development).
   */
  assets: 'https://cdn.jsdelivr.net/gh/toollyst/assets@v2',
} as const;
