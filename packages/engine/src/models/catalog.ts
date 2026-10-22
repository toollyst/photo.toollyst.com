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
export type ModelRunner =
  | 'mediapipe-face-landmarker'
  | 'mediapipe-pose-landmarker'
  | 'mediapipe-image-segmenter'
  | 'onnx'
  /** Native code the app runs beside the window (the desktop app's generator). */
  | 'stable-diffusion-cpp';

/** What a device may lack that a model needs. */
export type ModelAbilities = {
  /** WebGPU with enough storage buffers for large graphs. */
  webgpu?: boolean;
  /** Runs native code beside the window: the desktop app's generator. */
  native?: boolean;
};

export type ModelFile = {
  /** The file's name where it is kept on the device. */
  name: string;
  url: string;
  sha256: string;
  bytes: number;
  /**
   * A graph whose weights are kept apart: the file (its index in `files`)
   * that holds them, and the name the graph gives that file.
   */
  externalData?: { file: number; path: string };
  /** What the file is to a model native code runs (its diffusion model, text encoder, VAE). */
  role?: 'diffusion' | 'text-encoder' | 'vae';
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
 * MediaPipe Pose Landmarker (Apache-2.0, its model card), the full model:
 * each body's 33 points (BlazePose), on the CPU, so every device finds the
 * same. What reshaping a body moves the picture by.
 */
export const POSE_LANDMARKER: ModelEntry = {
  id: 'mediapipe-pose-landmarker-full-f16-1',
  item: 'bodies',
  model: 'MediaPipe Pose Landmarker (full, float16, v1)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker#models',
  runner: 'mediapipe-pose-landmarker',
  files: [
    {
      name: 'pose_landmarker_full.task',
      url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
      sha256:
        '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1',
      bytes: 9_398_198,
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

/**
 * FLUX.2 [klein] 4B (Apache-2.0, Black Forest Labs): pictures from words
 * and changes to a picture by words (its reference editing), run by
 * stable-diffusion.cpp (MIT) natively, so only the desktop app has it.
 * The diffusion model in GGUF Q4_0 (leejet's conversion, same license),
 * its text encoder Qwen3 4B in GGUF Q4_K_M (Apache-2.0, unsloth's
 * conversion) and its VAE from the model's own repository; about 5 GB.
 * Four steps; about a minute for 512 × 512 on an Apple M1 Pro.
 */
export const FLUX2_KLEIN_4B: ModelEntry = {
  id: 'flux2-klein-4b-q4-1',
  item: 'generate',
  model: 'FLUX.2 [klein] 4B (Q4_0)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://huggingface.co/black-forest-labs/FLUX.2-klein-4B/blob/e7b7dc27f91deacad38e78976d1f2b499d76a294/LICENSE.md',
  runner: 'stable-diffusion-cpp',
  needs: ['native'],
  files: [
    {
      name: 'flux-2-klein-4b-Q4_0.gguf',
      url: 'https://huggingface.co/leejet/FLUX.2-klein-4B-GGUF/resolve/3b1f5a9dc3abb32238b053aeb3d823c30afdacbd/flux-2-klein-4b-Q4_0.gguf',
      sha256:
        'd1023499ef3f2f82ff7c50e6778495195c1b6cc34835741778868428111f9ff4',
      bytes: 2_460_378_560,
      role: 'diffusion',
    },
    {
      name: 'Qwen3-4B-Q4_K_M.gguf',
      url: 'https://huggingface.co/unsloth/Qwen3-4B-GGUF/resolve/22c9fc8a8c7700b76a1789366280a6a5a1ad1120/Qwen3-4B-Q4_K_M.gguf',
      sha256:
        'f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a',
      bytes: 2_497_281_312,
      role: 'text-encoder',
    },
    {
      name: 'vae.safetensors',
      url: 'https://huggingface.co/black-forest-labs/FLUX.2-klein-4B/resolve/e7b7dc27f91deacad38e78976d1f2b499d76a294/vae/diffusion_pytorch_model.safetensors',
      sha256:
        'ca70d2202afe6415bdbcb8793ba8cd99fd159cfe6192381504d6c4d3036e0f04',
      bytes: 168_120_878,
      role: 'vae',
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
const SCUNET_GAN: ModelEntry = {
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

/**
 * DDColor tiny (Apache-2.0, of its authors' code and weights): the colors
 * of a black-and-white photo, as CIELAB's a and b, from its 512 × 512 gray
 * copy; the photo keeps its own lightness. The ONNX export is Edge Tools'
 * (Apache-2.0, as its model card says), float16 weights, float32 in and out.
 */
const DDCOLOR_TINY: ModelEntry = {
  id: 'ddcolor-tiny-512-f16-1',
  item: 'colorize',
  model: 'DDColor tiny (512)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://github.com/piddnad/DDColor/blob/2adb63f2656ac41cbdf7b894cddd94121a3faf13/LICENSE',
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/edgetools/ddcolor/resolve/4755ae9f1f7a35a9e7693b96c2a88f3432cb6ab0/ddcolor-tiny-fp16.onnx',
      sha256:
        '2653da00dc15e54a45e5200b61dbf82ee9ceaf56b02bb9b9657569ac775e82e6',
      bytes: 135_444_402,
    },
  ],
};

/**
 * MediaPipe Selfie Multiclass (Apache-2.0, its model card): each pixel's
 * likelihood of background, hair, body skin, face skin, clothes and other
 * things worn, at 256 px, on the CPU. With the face landmarker's points it
 * tells people and their parts apart (Select People).
 */
export const SELFIE_MULTICLASS: ModelEntry = {
  id: 'mediapipe-selfie-multiclass-256-f32-1',
  item: 'people',
  model: 'MediaPipe Selfie Multiclass (256, float32, v1)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Multiclass%20Segmentation.pdf',
  runner: 'mediapipe-image-segmenter',
  files: [
    {
      name: 'selfie_multiclass_256x256.tflite',
      url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite',
      sha256:
        'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0',
      bytes: 16_371_837,
    },
  ],
};

/**
 * The sky (MIT, xiongzhu666's Sky Segmentation, a U²-Net trained on sky),
 * at 320 px: the sky's likelihood for each pixel, trees and wires let
 * through. The ONNX file is the author's, hosted as it is.
 */
export const SKYSEG: ModelEntry = {
  id: 'skyseg-u2net-320-1',
  item: 'sky',
  model: 'Sky Segmentation (U²-Net, 320)',
  license: 'MIT',
  licenseUrl:
    'https://huggingface.co/JianyuanWang/skyseg/blob/3ba8c6df1d9ba9ff26f637c7ba9568ac11a9aa7f/README.md',
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/JianyuanWang/skyseg/resolve/3ba8c6df1d9ba9ff26f637c7ba9568ac11a9aa7f/skyseg.onnx',
      sha256:
        'ab9c34c64c3d821220a2886a4a06da4642ffa14d5b30e8d5339056a089aa1d39',
      bytes: 175_997_079,
    },
  ],
};

/**
 * Depth Anything V2 Small (Apache-2.0; only Small is, Base and Large are
 * not): how near each pixel is, at 518 px on the shorter side. The ONNX
 * export is onnx-community's.
 */
export const DEPTH_ANYTHING_V2_SMALL: ModelEntry = {
  id: 'depth-anything-v2-small-f32-1',
  item: 'depth',
  model: 'Depth Anything V2 Small',
  license: 'Apache-2.0',
  licenseUrl:
    'https://huggingface.co/onnx-community/depth-anything-v2-small/blob/4472b7362082ad9968fee890ca0f1e5aca36b93d/README.md',
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx',
      sha256:
        'afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c',
      bytes: 99_060_839,
    },
  ],
};

/** onnx-community's export of SAM 2.1 tiny, pinned. */
const SAM21_TINY_ONNX =
  'https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/814a066640debee5a91e70aa401fb8e17e030503/onnx';

/**
 * SAM 2.1 Hiera tiny (Apache-2.0, code and weights): the thing in a box or
 * under brush strokes. The image encoder runs once per picture (at 1024
 * px), the prompt decoder once per box. Each graph keeps its weights in a
 * file of its own.
 */
export const SAM21_TINY: ModelEntry = {
  id: 'sam2.1-hiera-tiny-f32-1',
  item: 'objects',
  model: 'SAM 2.1 Hiera tiny',
  license: 'Apache-2.0',
  licenseUrl:
    'https://github.com/facebookresearch/sam2/blob/2b90b9f5ceec907a1c18123530e92e794ad901a4/LICENSE',
  runner: 'onnx',
  faster: ['webgpu'],
  files: [
    {
      name: 'vision_encoder.onnx',
      url: `${SAM21_TINY_ONNX}/vision_encoder.onnx`,
      sha256:
        '4f30aacd3aaefbca81a0b7fe4c1fc96345570ea0a6f80ced599493d1b3be2e8c',
      bytes: 354_238,
      externalData: { file: 1, path: 'vision_encoder.onnx_data' },
    },
    {
      name: 'vision_encoder.onnx_data',
      url: `${SAM21_TINY_ONNX}/vision_encoder.onnx_data`,
      sha256:
        'e83df9866a5afe68ea7f0f721f18f65137fc3acbf0da1c74e946d363e09c69cc',
      bytes: 134_084_864,
    },
    {
      name: 'prompt_encoder_mask_decoder.onnx',
      url: `${SAM21_TINY_ONNX}/prompt_encoder_mask_decoder.onnx`,
      sha256:
        '874414704c5d686db7d206a35f6e15d26563d50c8c4468fccc6739bd7e491dcf',
      bytes: 213_114,
      externalData: { file: 3, path: 'prompt_encoder_mask_decoder.onnx_data' },
    },
    {
      name: 'prompt_encoder_mask_decoder.onnx_data',
      url: `${SAM21_TINY_ONNX}/prompt_encoder_mask_decoder.onnx_data`,
      sha256:
        'e9874d900dd4134ed60eab1e97910327c2419e0b2954485d8fd6e7f1a1470f47',
      bytes: 20_958_208,
    },
  ],
};

/**
 * SFace (OpenCV Zoo, Apache-2.0): a MobileFaceNet that gives a face (set
 * upright at 112 px by its eyes, nose and mouth) 128 numbers; faces of one
 * person point the same way. What Lightroom's People view groups by.
 */
export const SFACE: ModelEntry = {
  id: 'sface-2021dec-f32-1',
  item: 'identity',
  model: 'SFace (2021 Dec)',
  license: 'Apache-2.0',
  licenseUrl:
    'https://huggingface.co/opencv/face_recognition_sface/blob/3d7082438a6e4551e840c9b2bb60b71e8da4b524/LICENSE',
  runner: 'onnx',
  files: [
    {
      name: 'model.onnx',
      url: 'https://huggingface.co/opencv/face_recognition_sface/resolve/3d7082438a6e4551e840c9b2bb60b71e8da4b524/face_recognition_sface_2021dec.onnx',
      sha256:
        '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79',
      bytes: 38_696_353,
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
    id: 'bodies',
    name: 'Bodies',
    does: 'Shoulders, waist, hips, arms and legs',
    features: ['Body reshaping'],
    models: [POSE_LANDMARKER],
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
    id: 'generate',
    name: 'Generate',
    does: 'Make or change part of a picture from words',
    features: ['Generative Fill', 'Generate Image', 'Generative Expand'],
    models: [FLUX2_KLEIN_4B],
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
  {
    id: 'colorize',
    name: 'Colorize',
    does: 'Bring color to black-and-white photos',
    features: ['Colorize'],
    models: [DDCOLOR_TINY],
  },
  {
    id: 'people',
    name: 'People',
    does: 'Select people and their skin, hair, clothes, eyes and lips',
    features: ['Select People'],
    models: [SELFIE_MULTICLASS],
  },
  {
    id: 'sky',
    name: 'Sky',
    does: 'Select the sky',
    features: ['Select Sky'],
    models: [SKYSEG],
  },
  {
    id: 'objects',
    name: 'Objects',
    does: 'Select a thing by drawing a box or brushing over it',
    features: ['Object Selection Tool', 'Select Objects'],
    models: [SAM21_TINY],
  },
  {
    id: 'identity',
    name: 'Who is who',
    does: 'Find the same person across your photos',
    features: ['People View'],
    models: [SFACE],
  },
  {
    id: 'depth',
    name: 'Depth',
    does: 'Select what is near or far',
    features: ['Depth Range'],
    models: [DEPTH_ANYTHING_V2_SMALL],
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
