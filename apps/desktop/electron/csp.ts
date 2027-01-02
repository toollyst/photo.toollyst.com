// What the window may load (its Content-Security-Policy), apart from main
// so a test can read it: test-e2e/csp.spec.ts checks it against every CDN
// address the editor and the engine name in their sources.

const CDN = 'https://cdn.jsdelivr.net';

/**
 * Code comes only from the packages and versions below (a module's `+esm`
 * imports included). A new CDN script, or a new version, adds its path
 * here; the test says which is missing.
 */
export const SCRIPT_PACKAGES = [
  'heic-to@1.5.2',
  'libheif-js@1.19.8',
  '@jsquash/avif@2.1.1',
  'jxl-oxide-wasm@0.12.6',
  '@cornerstonejs/codec-openjpeg@1.3.7',
  '@cornerstonejs/codec-charls@1.2.8',
  'libraw-wasm@1.6.0',
  'paper@0.16.0',
  'ag-psd@34.4.6',
  'pako@2.1.0',
  'base64-js@1.5.1',
  'pdfjs-dist@3.11.174',
  '@mediapipe/tasks-vision@1.1.0',
  'onnxruntime-web@1.30.0',
  'opentype.js@2.0.0',
  'harfbuzzjs@1.6.4',
  'hunspell-wasm@0.3.0',
  'maplibre-gl@6.23.1',
  'mediabunny@1.66.8',
  '@mediabunny/prores@1.66.8',
  '@mediabunny/ac3@1.66.8',
].map((name) => `${CDN}/npm/${name}/`);

/**
 * What the window fetches from the CDN besides those packages' own files:
 * data, each checked against its SHA-256 where it is read (dictionaries,
 * hyphenation patterns, lens profiles, the list of Google's fonts), fonts'
 * outlines from Fontsource, and our own images.
 */
export const CONNECT_PATHS = [
  `${CDN}/npm/dictionary-en@4.0.0/`,
  `${CDN}/npm/dictionary-en-gb@3.0.0/`,
  `${CDN}/npm/dictionary-en-ca@3.0.0/`,
  `${CDN}/npm/dictionary-en-au@3.0.0/`,
  `${CDN}/npm/dictionary-ko@2.0.0/`,
  `${CDN}/npm/dictionary-bg@2.0.0/`,
  `${CDN}/npm/dictionary-ca@3.0.0/`,
  `${CDN}/npm/dictionary-hr@2.0.0/`,
  `${CDN}/npm/dictionary-cs@4.0.0/`,
  `${CDN}/npm/dictionary-da@6.0.0/`,
  `${CDN}/npm/dictionary-nl@2.0.0/`,
  `${CDN}/npm/dictionary-et@2.0.0/`,
  `${CDN}/npm/dictionary-fr@3.0.0/`,
  `${CDN}/npm/dictionary-de@3.0.0/`,
  `${CDN}/npm/dictionary-el@4.0.0/`,
  `${CDN}/npm/dictionary-hu@3.0.0/`,
  `${CDN}/npm/dictionary-it@2.0.0/`,
  `${CDN}/npm/dictionary-lv@2.0.0/`,
  `${CDN}/npm/dictionary-lt@2.0.0/`,
  `${CDN}/npm/dictionary-nb@3.0.0/`,
  `${CDN}/npm/dictionary-pl@2.0.0/`,
  `${CDN}/npm/dictionary-pt@4.0.0/`,
  `${CDN}/npm/dictionary-pt-pt@2.0.0/`,
  `${CDN}/npm/dictionary-ro@3.0.0/`,
  `${CDN}/npm/dictionary-ru@3.0.0/`,
  `${CDN}/npm/dictionary-sk@2.0.0/`,
  `${CDN}/npm/dictionary-sl@3.0.0/`,
  `${CDN}/npm/dictionary-es@4.0.0/`,
  `${CDN}/npm/dictionary-sv@4.0.0/`,
  `${CDN}/npm/dictionary-tr@2.0.0/`,
  `${CDN}/npm/dictionary-uk@4.0.0/`,
  `${CDN}/npm/@fontsource/`,
  `${CDN}/npm/google-font-metadata@6.0.8/data/`,
  `${CDN}/gh/hyphenation/tex-hyphen@5684c0f51c0b81133db2efbe60a408b4155a3ff5/`,
  `${CDN}/gh/lensfun/lensfun@b98997f7f1c020d0fac3136c2abbf06126385971/`,
  `${CDN}/gh/toollyst/`,
];

/** The streets of Home's map: asked for only once the person turns them on. */
export const STREETS = 'https://tiles.openfreemap.org';

/**
 * What the window may load: its own build, and the public CDNs the editor
 * loads heavy code from (AGENTS.md: fonts, decoders, models).
 * Inline scripts are Next's and the boot scripts'; WASM runs the decoders,
 * and the HEIC decoders (libheif, emscripten: heic-to's, and libheif-js's
 * for 10 and 12 bits, whose bindings make functions from strings) also
 * evaluate strings. The
 * window has no Node and runs only this build and those pinned files.
 */
export const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' ${SCRIPT_PACKAGES.join(' ')}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${CDN}`,
  "media-src 'self' data: blob:",
  `connect-src 'self' data: blob: ${[...SCRIPT_PACKAGES, ...CONNECT_PATHS].join(' ')} https://storage.googleapis.com/mediapipe-models/ https://huggingface.co https://*.huggingface.co https://*.hf.co https://fonts.googleapis.com https://fonts.gstatic.com ${STREETS}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
