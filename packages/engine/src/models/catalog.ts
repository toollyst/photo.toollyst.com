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

/** What runs a model's files (the window or the worker picks the code for it). */
export type ModelRunner = 'mediapipe-face-landmarker' | 'onnx';

/** What a device may lack that a model needs. */
export type ModelAbilities = {
  /** WebGPU with enough storage buffers for large graphs. */
  webgpu?: boolean;
};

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
  /** What the device must have to run it; a device without uses a later model of the item. */
  needs?: readonly (keyof ModelAbilities)[];
  /** What it runs faster with when the device has it; it runs without too. */
  faster?: readonly (keyof ModelAbilities)[];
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
  /**
   * Its models, the one in use first, then the ones it replaced. A device
   * uses the first one it can run (`needs`), so a model for devices without
   * WebGPU goes after the one that needs it.
   */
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

/**
 * BiRefNet lite (MIT) at 1024 px: the subject, hair and all. The graph is
 * the upstream export rewritten to run on WebGPU (same weights, bit-identical
 * on the CPU); at 1024 the WASM runner runs out of memory, so it needs WebGPU.
 */
export const BIREFNET_LITE: ModelEntry = {
  id: 'birefnet-lite-1024-f16-1',
  item: 'cutout',
  model: 'BiRefNet lite (1024, float16)',
  license: 'MIT',
  licenseUrl:
    'https://huggingface.co/jiabins0303/birefnet-lite-1024-webgpu/blob/1ad01cef0f4101a285c5a3e0bd7f15597d93403f/README.md',
  runner: 'onnx',
  needs: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/jiabins0303/birefnet-lite-1024-webgpu/resolve/1ad01cef0f4101a285c5a3e0bd7f15597d93403f/onnx/model_fp16.onnx',
      sha256:
        '4059896039dfccb0f15b9080ff06d11d90e499449bb045e797055eb8901cf5f4',
      bytes: 114_834_127,
    },
  ],
};

/** U²-Netp (Apache-2.0): the subject at 320 px, on any device. */
export const U2NETP: ModelEntry = {
  id: 'u2netp-320-1',
  item: 'cutout',
  model: 'U²-Netp (320)',
  license: 'Apache-2.0',
  licenseUrl: 'https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE',
  runner: 'onnx',
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/BritishWerewolf/U-2-Netp/resolve/7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8/onnx/model.onnx',
      sha256:
        '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
      bytes: 4_574_861,
    },
  ],
};

/**
 * Big LaMa (Apache-2.0), exported to ONNX with its Fourier units as plain
 * operators, at 512 px: fills a hole from what is around it, large ones too.
 * Runs on every device; on WebGPU a fill takes about 2 s, on the CPU 16 s.
 */
export const LAMA: ModelEntry = {
  id: 'lama-512-f32-1',
  item: 'erase',
  model: 'Big LaMa (512)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://huggingface.co/Carve/LaMa-ONNX/blob/c3c0c9e468934d62e79c329e35d82dd09ff8c444/README.md',
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/Carve/LaMa-ONNX/resolve/c3c0c9e468934d62e79c329e35d82dd09ff8c444/lama_fp32.onnx',
      sha256:
        '1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6',
      bytes: 208_044_816,
    },
  ],
};

/** Where Real-ESRGAN's weights and its license come from (BSD-3-Clause). */
const REAL_ESRGAN_LICENSE =
  'https://github.com/xinntao/Real-ESRGAN/blob/a4abfb2979a7bbff3f69f58f58ae324608821e27/LICENSE';

/**
 * Real-ESRGAN x2plus and x4plus (BSD-3-Clause; ONNX converted 1:1 from the
 * release weights, float16 weights): the ×2 file and the ×4 file, each
 * trained for its scale. Natural detail and skin texture, JPEG blocks and
 * noise cleaned; about 7 s (×2) and 28 s (×4) per megapixel of the photo
 * on an Apple M-series GPU. Too slow on the CPU (minutes per megapixel),
 * so it needs WebGPU.
 */
export const REAL_ESRGAN_PLUS: ModelEntry = {
  id: 'realesrgan-plus-x2-x4-f16-1',
  item: 'upscale',
  model: 'Real-ESRGAN x2plus and x4plus (float16)',
  license: 'BSD-3-Clause',
  licenseUrl: REAL_ESRGAN_LICENSE,
  runner: 'onnx',
  needs: ['webgpu'],
  files: [
    {
      name: 'x2.onnx',
      url: 'https://huggingface.co/skillsafe-ai/realesrgan-x2plus/resolve/8166b63ed4baafea3c2867a01050c6af919527d7/model_fp16.onnx',
      sha256:
        '382dc047b478d71200ff76e9fdb920953106a8ac63380ca7370aba357c44cc5f',
      bytes: 33_771_615,
    },
    {
      name: 'x4.onnx',
      url: 'https://huggingface.co/skillsafe-ai/realesrgan-x4plus/resolve/107475e49b7d46412cc966481efccc3500955801/model_fp16.onnx',
      sha256:
        '38fe853c9cd8e1d6fd0ff387f2d43c51c1352feb9d7b3e2533d4c07b1b932f68',
      bytes: 33_754_617,
    },
  ],
};

/**
 * Real-ESRGAN realesr-general-x4v3 (BSD-3-Clause), the small ×4 model (×2 is
 * its ×4 halved, as upstream does): runs on every device, about a minute
 * per megapixel on the CPU and 10 s on WebGPU. Sharper and flatter than
 * x2plus / x4plus, with less texture.
 */
export const REALESR_GENERAL: ModelEntry = {
  id: 'realesr-general-x4v3-1',
  item: 'upscale',
  model: 'Real-ESRGAN general x4v3',
  license: 'BSD-3-Clause',
  licenseUrl: REAL_ESRGAN_LICENSE,
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/skillsafe-ai/realesr-general-x4v3/resolve/042a40bc4c918349ad3e2e607a68ae509a4c27b5/model.onnx',
      sha256:
        'a946f7a9397021b9b6b7e71df3d2821b04cc09ff244423b7ca79cb191ce4a00e',
      bytes: 4_866_428,
    },
  ],
};

/**
 * SCUNet (Apache-2.0) trained on real noise, its GAN weights: takes out the
 * grain of low light and high ISO and the blocks of JPEG compression,
 * keeping the texture of skin and fabric (the PSNR weights of the same
 * model leave skin waxy). Any size; the layer runs it in tiles. The ONNX
 * export is deepghs' (MIT), of the weights KAIR released (MIT).
 */
export const SCUNET_GAN: ModelEntry = {
  id: 'scunet-real-gan-1',
  item: 'denoise',
  model: 'SCUNet real (GAN)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://github.com/cszn/SCUNet/blob/52e440a80a655b01e0b41e9dd9bfe599bc11625e/LICENSE',
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/deepghs/image_restoration/resolve/77885239ff28876d6b37dd080ab86aa1de2c49cc/SCUNet-GAN.onnx',
      sha256:
        '79ae6073c91c2d25d1f199137a67c8d0f0807df27219cdd7d890f3cc6d5b43e7',
      bytes: 91_264_256,
    },
  ],
};

/** Every item, in the order a list of downloads shows them. */
export const MODEL_ITEMS: readonly ModelItem[] = [
  {
    id: 'faces',
    name: 'Faces',
    does: 'Face shape, eyes, smile and skin',
    features: ['Face-Aware Liquify', 'Smooth Skin'],
    models: [FACE_LANDMARKER],
  },
  {
    id: 'cutout',
    name: 'Subject',
    does: 'Remove or blur the background, select the subject',
    features: ['Remove Background', 'Select Subject'],
    models: [BIREFNET_LITE, U2NETP],
  },
  {
    id: 'erase',
    name: 'Remove',
    does: 'Remove people and things, filling where they were',
    features: ['Remove Tool', 'Content-Aware Fill'],
    models: [LAMA],
  },
  {
    id: 'upscale',
    name: 'Upscale',
    does: 'Make small photos larger with real detail',
    features: ['Super Resolution', 'Preserve Details 2.0'],
    models: [REAL_ESRGAN_PLUS, REALESR_GENERAL],
  },
  {
    id: 'denoise',
    name: 'Noise',
    does: 'Clean up grainy low-light photos and blocky JPEGs',
    features: ['Reduce Noise', 'Denoise'],
    models: [SCUNET_GAN],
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

/** True when a device with these abilities can run the model. */
export const canRun = (model: ModelEntry, can: ModelAbilities = {}) =>
  (model.needs ?? []).every((need) => can[need]);

/** True when the model runs on WebGPU on a device with these abilities. */
export const onWebgpu = (model: ModelEntry, can: ModelAbilities = {}) =>
  Boolean(model.needs?.includes('webgpu')) ||
  Boolean(can.webgpu && model.faster?.includes('webgpu'));

/** The model an item uses now on a device with these abilities: the first it can run. */
export const currentModel = (item: ModelItem, can: ModelAbilities = {}) =>
  item.models.find((model) => canRun(model, can)) ??
  item.models[item.models.length - 1];

/** Bytes a model takes on the device. */
export const modelBytes = (model: ModelEntry) =>
  model.files.reduce((sum, file) => sum + file.bytes, 0);
