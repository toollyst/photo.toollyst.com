/*
 * The models the app can download and run on the device, by item: what a
 * model lets the editor do (find faces, cut out, erase …), and for each item
 * the models it has had, the one in use first. A better model for an item
 * goes first and the one before stays listed, so a device that has it keeps
 * working and is offered the update; nothing changes models silently.
 *
 * Each model is pinned: a fixed URL per file (a version or commit in it,
 * never "latest"), the file's SHA-256 and size, so what runs is what was
 * checked. Only licenses that allow commercial use without conditions on
 * the output (MODEL_LICENSES); the tests hold every entry to that. See
 * docs/local-models.md §2.
 */

/** Licenses a model may have. */
export const MODEL_LICENSES = [
  'Apache-2.0',
  'MIT',
  'BSD-3-Clause',
  'MPL-2.0',
] as const;

export type ModelLicense = (typeof MODEL_LICENSES)[number];

/** What runs a model's files (the window picks the code for it). */
export type ModelRunner = 'mediapipe-face-landmarker';

export type ModelFile = {
  /** The file's name where it is kept on the device. */
  name: string;
  url: string;
  sha256: string;
  bytes: number;
};

export type ModelEntry = {
  /** Unique across versions: a new version is a new id. */
  id: string;
  /** The item it serves (`ModelItem.id`). */
  item: string;
  /** The model's own name and version, for the list of downloads. */
  model: string;
  license: ModelLicense;
  /** Where the license is stated. */
  licenseUrl: string;
  runner: ModelRunner;
  files: readonly ModelFile[];
};

export type ModelItem = {
  id: string;
  /** What a person calls it, in a list of downloads. */
  name: string;
  /** What it lets the app do, in a few words. */
  does: string;
  /** The editor's features it powers, as Photoshop and Illustrator name them. */
  features: readonly string[];
  /** Its models, the one in use first, then the ones it replaced. */
  models: readonly ModelEntry[];
};

/** MediaPipe Face Landmarker: 478 points of each face, run on the CPU. */
export const FACE_LANDMARKER: ModelEntry = {
  id: 'mediapipe-face-landmarker-f16-1',
  item: 'faces',
  model: 'MediaPipe Face Landmarker (float16, v1)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker#models',
  runner: 'mediapipe-face-landmarker',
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

/** Every item, in the order a list of downloads shows them. */
export const MODEL_ITEMS: readonly ModelItem[] = [
  {
    id: 'faces',
    name: 'Faces',
    does: 'Face shape, eyes and smile',
    features: ['Face-Aware Liquify'],
    models: [FACE_LANDMARKER],
  },
];

/** Every model of every item, the ones in use and the ones they replaced. */
export const MODELS: readonly ModelEntry[] = MODEL_ITEMS.flatMap(
  (item) => item.models,
);

export const modelItem = (id: string) =>
  MODEL_ITEMS.find((item) => item.id === id) ?? null;

export const modelById = (id: string) =>
  MODELS.find((model) => model.id === id) ?? null;

/** The model an item uses now. */
export const currentModel = (item: ModelItem) => item.models[0];

/** Bytes a model takes on the device. */
export const modelBytes = (model: ModelEntry) =>
  model.files.reduce((sum, file) => sum + file.bytes, 0);
