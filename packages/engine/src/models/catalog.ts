/*
 * The models the app can download and run on the device. Each is pinned: a
 * fixed URL per file (a version or commit in it, never "latest"), the file's
 * SHA-256 and size, so what runs is what was checked. Only licenses that allow
 * commercial use without conditions on the output (MODEL_LICENSES); the
 * tests hold every entry to that. See docs/local-models.md §2.
 */

/** Licenses a model may have. */
export const MODEL_LICENSES = [
  'Apache-2.0',
  'MIT',
  'BSD-3-Clause',
  'MPL-2.0',
] as const;

export type ModelLicense = (typeof MODEL_LICENSES)[number];

export type ModelFile = {
  /** The file's name where it is kept on the device. */
  name: string;
  url: string;
  sha256: string;
  bytes: number;
};

export type ModelEntry = {
  id: string;
  /** What a person calls it, in a list of downloads. */
  name: string;
  /** What it lets the app do, in a few words. */
  does: string;
  /** The model's own name, for the licenses list. */
  model: string;
  license: ModelLicense;
  /** Where the license is stated. */
  licenseUrl: string;
  files: readonly ModelFile[];
};

/** MediaPipe Face Landmarker: 478 points of each face, run on the CPU. */
export const FACE_LANDMARKER: ModelEntry = {
  id: 'face-landmarker',
  name: 'Faces',
  does: 'Face shape, eyes and smile',
  model: 'MediaPipe Face Landmarker',
  license: 'Apache-2.0',
  licenseUrl:
    'https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker#models',
  files: [
    {
      name: 'face_landmarker.task',
      url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      sha256:
        '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
      bytes: 3_758_596,
    },
  ],
};

/** Every model, in the order a list of downloads shows them. */
export const MODELS: readonly ModelEntry[] = [FACE_LANDMARKER];

export const modelById = (id: string) =>
  MODELS.find((model) => model.id === id) ?? null;

/** Bytes a model takes on the device. */
export const modelBytes = (model: ModelEntry) =>
  model.files.reduce((sum, file) => sum + file.bytes, 0);
