import type { GpuRenderer } from '../render/gpu/renderer';
import type { PropSchema } from '../schema';
import type { LayerKind, layerSpecs } from '.';
import { gpuAdjust } from './adjust/gpu';
import { gpuAnimation } from './animation/gpu';
import { gpuApplyImage } from './apply-image/gpu';
import { gpuArtboards } from './artboards/gpu';
import { gpuAssignProfile } from './assign-profile/gpu';
import { gpuAudio } from './audio/gpu';
import { gpuBalance } from './balance/gpu';
import { gpuBitmap } from './bitmap/gpu';
import { gpuBlackWhite } from './black-white/gpu';
import { gpuBlur } from './blur/gpu';
import { gpuBody } from './body/gpu';
import { gpuBorder } from './border/gpu';
import { gpuBrightnessContrast } from './brightness-contrast/gpu';
import { gpuCalibration } from './calibration/gpu';
import { gpuCanvas } from './canvas/gpu';
import { gpuCastShadow } from './cast-shadow/gpu';
import { gpuChannelMixer } from './channel-mixer/gpu';
import { gpuClone } from './clone/gpu';
import { gpuClouds } from './clouds/gpu';
import { gpuCollage } from './collage/gpu';
import { gpuColorBalance } from './color-balance/gpu';
import { gpuColorGrading } from './color-grading/gpu';
import { gpuColorize } from './colorize/gpu';
import { gpuContentAwareScale } from './content-aware-scale/gpu';
import { gpuConvertProfile } from './convert-profile/gpu';
import { gpuCrop } from './crop/gpu';
import { gpuCurve } from './curve/gpu';
import { gpuCustom } from './custom/gpu';
import { gpuCutout } from './cutout/gpu';
import { gpuDeblur } from './deblur/gpu';
import { gpuDecontaminate } from './decontaminate/gpu';
import { gpuDeinterlace } from './deinterlace/gpu';
import { gpuDenoise } from './denoise/gpu';
import { gpuDimension } from './dimension/gpu';
import { gpuDisplace } from './displace/gpu';
import { gpuDistort } from './distort/gpu';
import { gpuDodge } from './dodge/gpu';
import { gpuDuotone } from './duotone/gpu';
import { gpuEncode } from './encode/gpu';
import { gpuEqualize } from './equalize/gpu';
import { gpuExposure } from './exposure/gpu';
import { gpuFace } from './face/gpu';
import { gpuFill } from './fill/gpu';
import { gpuFilter } from './filter/gpu';
import { gpuFraming } from './framing/gpu';
import { gpuGallery } from './gallery/gpu';
import { gpuGlitch } from './glitch/gpu';
import { gpuGradient } from './gradient/gpu';
import { gpuGradientMap } from './gradient-map/gpu';
import { gpuGradientMesh } from './gradient-mesh/gpu';
import { gpuGrain } from './grain/gpu';
import { gpuGraph } from './graph/gpu';
import { gpuHalftone } from './halftone/gpu';
import { gpuHarmonize } from './harmonize/gpu';
import { gpuHdrToning } from './hdr-toning/gpu';
import { gpuHeal } from './heal/gpu';
import { gpuHighPass } from './high-pass/gpu';
import { gpuHue } from './hue/gpu';
import { gpuHueSaturation } from './hue-saturation/gpu';
import { gpuImage } from './image/gpu';
import { gpuInpaint } from './inpaint/gpu';
import { gpuInstance } from './instance/gpu';
import { gpuLensCorrection } from './lens-correction/gpu';
import { gpuLensFlare } from './lens-flare/gpu';
import { gpuLevels } from './levels/gpu';
import { gpuLightWrap } from './light-wrap/gpu';
import { gpuLighting } from './lighting/gpu';
import { gpuLiquify } from './liquify/gpu';
import { gpuLivePaint } from './live-paint/gpu';
import { gpuLut } from './lut/gpu';
import { gpuMatch } from './match/gpu';
import { gpuMatchFocus } from './match-focus/gpu';
import { gpuMatchGrain } from './match-grain/gpu';
import { gpuMatting } from './matting/gpu';
import { gpuMedian } from './median/gpu';
import { gpuMirror } from './mirror/gpu';
import { gpuMixer } from './mixer/gpu';
import { gpuNoiseReduction } from './noise-reduction/gpu';
import { gpuNtsc } from './ntsc/gpu';
import { gpuOffset } from './offset/gpu';
import { gpuPaint } from './paint/gpu';
import { gpuPanorama } from './panorama/gpu';
import { gpuPatch } from './patch/gpu';
import { gpuPath } from './path/gpu';
import { gpuPattern } from './pattern/gpu';
import { gpuPdf } from './pdf/gpu';
import { gpuPerspectiveCrop } from './perspective-crop/gpu';
import { gpuPerspectiveWarp } from './perspective-warp/gpu';
import { gpuPhotoFilter } from './photo-filter/gpu';
import { gpuPictureFrame } from './picture-frame/gpu';
import { gpuPixelate } from './pixelate/gpu';
import { gpuPointColor } from './point-color/gpu';
import { gpuPosterize } from './posterize/gpu';
import { gpuPresence } from './presence/gpu';
import { gpuPuppet } from './puppet/gpu';
import { gpuRaw } from './raw/gpu';
import { gpuRedEye } from './red-eye/gpu';
import { gpuRepeat } from './repeat/gpu';
import { gpuResize } from './resize/gpu';
import { gpuSelectiveColor } from './selective-color/gpu';
import { gpuShape } from './shape/gpu';
import { gpuSharpen } from './sharpen/gpu';
import { gpuShear } from './shear/gpu';
import { gpuSketch } from './sketch/gpu';
import { gpuSplit } from './split/gpu';
import { gpuStack } from './stack/gpu';
import { gpuStylize } from './stylize/gpu';
import { gpuSvgFilter } from './svg-filter/gpu';
import { gpuSymbols } from './symbols/gpu';
import { gpuText } from './text/gpu';
import { gpuThreshold } from './threshold/gpu';
import { gpuTimeline } from './timeline/gpu';
import { gpuTone } from './tone/gpu';
import { gpuTransform } from './transform/gpu';
import { gpuTree } from './tree/gpu';
import { gpuTrim } from './trim/gpu';
import { gpuUpscale } from './upscale/gpu';
import { gpuVideo } from './video/gpu';
import { gpuVignette } from './vignette/gpu';
import { gpuWideAngle } from './wide-angle/gpu';

/*
 * Worker only. The layers the GPU engine computes: every kind but those
 * still to come (`NOT_ON_GPU_YET`), the type keeping the list whole. When
 * those are here the engine switches to them and `renderers.ts` goes
 * (docs/high-bit-pipeline.md P7).
 */

/**
 * Kinds without a GPU renderer, and why: a board is the pipeline's own work
 * (its layers drawn on a clear picture), not a renderer's.
 */
export const NOT_ON_GPU_YET = {
  'few-colors':
    'mixes its colors pixel by pixel on the processor (`adjust/few-colors.ts`), in 8 bits: what it leaves is handed over as the engine switches',
  flame:
    'works its fire out on the processor (`core/drawn/flame.ts`), in 8 bits: what it draws is handed over as the engine switches',
  rub: 'rubs dab by dab on the processor (`retouch/rub.ts`), in 16 bits: what it reads and leaves is handed over as the engine switches',
  board: "is the pipeline's own work: its layers, drawn on a clear picture",
} as const;

type GpuKind = Exclude<LayerKind, keyof typeof NOT_ON_GPU_YET>;

const byKind: {
  [K in GpuKind]: GpuRenderer<(typeof layerSpecs)[K]['props']>;
} = {
  adjust: gpuAdjust,
  'apply-image': gpuApplyImage,
  harmonize: gpuHarmonize,
  match: gpuMatch,
  'match-focus': gpuMatchFocus,
  'match-grain': gpuMatchGrain,
  balance: gpuBalance,
  bitmap: gpuBitmap,
  'black-white': gpuBlackWhite,
  blur: gpuBlur,
  body: gpuBody,
  border: gpuBorder,
  calibration: gpuCalibration,
  canvas: gpuCanvas,
  'cast-shadow': gpuCastShadow,
  'channel-mixer': gpuChannelMixer,
  clone: gpuClone,
  collage: gpuCollage,
  clouds: gpuClouds,
  'color-balance': gpuColorBalance,
  'brightness-contrast': gpuBrightnessContrast,
  'hue-saturation': gpuHueSaturation,
  'color-grading': gpuColorGrading,
  'content-aware-scale': gpuContentAwareScale,
  crop: gpuCrop,
  colorize: gpuColorize,
  'convert-profile': gpuConvertProfile,
  'assign-profile': gpuAssignProfile,
  curve: gpuCurve,
  cutout: gpuCutout,
  decontaminate: gpuDecontaminate,
  deblur: gpuDeblur,
  denoise: gpuDenoise,
  displace: gpuDisplace,
  distort: gpuDistort,
  deinterlace: gpuDeinterlace,
  dodge: gpuDodge,
  duotone: gpuDuotone,
  equalize: gpuEqualize,
  exposure: gpuExposure,
  face: gpuFace,
  fill: gpuFill,
  filter: gpuFilter,
  framing: gpuFraming,
  glitch: gpuGlitch,
  gradient: gpuGradient,
  'gradient-map': gpuGradientMap,
  grain: gpuGrain,
  halftone: gpuHalftone,
  'hdr-toning': gpuHdrToning,
  heal: gpuHeal,
  'high-pass': gpuHighPass,
  'lens-correction': gpuLensCorrection,
  hue: gpuHue,
  image: gpuImage,
  inpaint: gpuInpaint,
  'lens-flare': gpuLensFlare,
  levels: gpuLevels,
  liquify: gpuLiquify,
  'light-wrap': gpuLightWrap,
  lighting: gpuLighting,
  lut: gpuLut,
  matting: gpuMatting,
  median: gpuMedian,
  mirror: gpuMirror,
  mixer: gpuMixer,
  'noise-reduction': gpuNoiseReduction,
  ntsc: gpuNtsc,
  offset: gpuOffset,
  panorama: gpuPanorama,
  'perspective-crop': gpuPerspectiveCrop,
  'perspective-warp': gpuPerspectiveWarp,
  patch: gpuPatch,
  paint: gpuPaint,
  path: gpuPath,
  pattern: gpuPattern,
  'photo-filter': gpuPhotoFilter,
  pixelate: gpuPixelate,
  'point-color': gpuPointColor,
  posterize: gpuPosterize,
  presence: gpuPresence,
  puppet: gpuPuppet,
  raw: gpuRaw,
  resize: gpuResize,
  'red-eye': gpuRedEye,
  'selective-color': gpuSelectiveColor,
  shape: gpuShape,
  sharpen: gpuSharpen,
  shear: gpuShear,
  sketch: gpuSketch,
  stack: gpuStack,
  stylize: gpuStylize,
  'svg-filter': gpuSvgFilter,
  text: gpuText,
  threshold: gpuThreshold,
  tone: gpuTone,
  transform: gpuTransform,
  trim: gpuTrim,
  upscale: gpuUpscale,
  vignette: gpuVignette,
  'wide-angle': gpuWideAngle,
  animation: gpuAnimation,
  artboards: gpuArtboards,
  audio: gpuAudio,
  custom: gpuCustom,
  dimension: gpuDimension,
  tree: gpuTree,
  'picture-frame': gpuPictureFrame,
  encode: gpuEncode,
  gallery: gpuGallery,
  'gradient-mesh': gpuGradientMesh,
  graph: gpuGraph,
  instance: gpuInstance,
  'live-paint': gpuLivePaint,
  pdf: gpuPdf,
  repeat: gpuRepeat,
  split: gpuSplit,
  symbols: gpuSymbols,
  timeline: gpuTimeline,
  video: gpuVideo,
};

export const gpuRenderers = byKind as unknown as Partial<
  Record<LayerKind, GpuRenderer<PropSchema>>
>;
