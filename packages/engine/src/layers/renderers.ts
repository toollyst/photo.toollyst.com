import { renderAdjust } from './adjust/render';
import { renderAnimation } from './animation/render';
import { renderApplyImage } from './apply-image/render';
import { renderArtboards } from './artboards/render';
import { renderAssignProfile } from './assign-profile/render';
import { renderAudio } from './audio/render';
import { renderBalance } from './balance/render';
import { renderBitmap } from './bitmap/render';
import { renderBlackWhite } from './black-white/render';
import { renderBlur } from './blur/render';
import { renderBoard } from './board/render';
import { renderBody } from './body/render';
import { renderBorder } from './border/render';
import { renderBrightnessContrast } from './brightness-contrast/render';
import { renderCalibration } from './calibration/render';
import { renderCanvas } from './canvas/render';
import { renderCastShadow } from './cast-shadow/render';
import { renderChannelMixer } from './channel-mixer/render';
import { renderClone } from './clone/render';
import { renderClouds } from './clouds/render';
import { renderCollage } from './collage/render';
import { renderColorBalance } from './color-balance/render';
import { renderColorGrading } from './color-grading/render';
import { renderColorize } from './colorize/render';
import { renderContentAwareScale } from './content-aware-scale/render';
import { renderConvertProfile } from './convert-profile/render';
import { renderCrop } from './crop/render';
import { renderCurve } from './curve/render';
import { renderCustom } from './custom/render';
import { renderCutout } from './cutout/render';
import { renderDeblur } from './deblur/render';
import { renderDecontaminate } from './decontaminate/render';
import type { LayerRenderer } from './define';
import { renderDeinterlace } from './deinterlace/render';
import { renderDenoise } from './denoise/render';
import { renderDimension } from './dimension/render';
import { renderDisplace } from './displace/render';
import { renderDistort } from './distort/render';
import { renderDodge } from './dodge/render';
import { renderDuotone } from './duotone/render';
import { renderEncode } from './encode/render';
import { renderEqualize } from './equalize/render';
import { renderExposure } from './exposure/render';
import { renderFace } from './face/render';
import { renderFewColors } from './few-colors/render';
import { renderFill } from './fill/render';
import { renderFilter } from './filter/render';
import { renderFlame } from './flame/render';
import { renderFraming } from './framing/render';
import { renderGallery } from './gallery/render';
import { renderGlitch } from './glitch/render';
import { renderGradient } from './gradient/render';
import { renderGradientMap } from './gradient-map/render';
import { renderGradientMesh } from './gradient-mesh/render';
import { renderGrain } from './grain/render';
import { renderGraph } from './graph/render';
import { renderHalftone } from './halftone/render';
import { renderHarmonize } from './harmonize/render';
import { renderHdrToning } from './hdr-toning/render';
import { renderHeal } from './heal/render';
import { renderHighPass } from './high-pass/render';
import { renderHue } from './hue/render';
import { renderHueSaturation } from './hue-saturation/render';
import { renderImage } from './image/render';
import type { LayerKind, layerSpecs } from './index';
import { renderInpaint } from './inpaint/render';
import { renderInstance } from './instance/render';
import { renderLensCorrection } from './lens-correction/render';
import { renderLensFlare } from './lens-flare/render';
import { renderLevels } from './levels/render';
import { renderLightWrap } from './light-wrap/render';
import { renderLighting } from './lighting/render';
import { renderLiquify } from './liquify/render';
import { renderLivePaint } from './live-paint/render';
import { renderLut } from './lut/render';
import { renderMatch } from './match/render';
import { renderMatchFocus } from './match-focus/render';
import { renderMatchGrain } from './match-grain/render';
import { renderMatting } from './matting/render';
import { renderMedian } from './median/render';
import { renderMirror } from './mirror/render';
import { renderMixer } from './mixer/render';
import { renderNoiseReduction } from './noise-reduction/render';
import { renderNtsc } from './ntsc/render';
import { renderOffset } from './offset/render';
import { renderPaint } from './paint/render';
import { renderPanorama } from './panorama/render';
import { renderPatch } from './patch/render';
import { renderPath } from './path/render';
import { renderPattern } from './pattern/render';
import { renderPdf } from './pdf/render';
import { renderPerspectiveCrop } from './perspective-crop/render';
import { renderPerspectiveWarp } from './perspective-warp/render';
import { renderPhotoFilter } from './photo-filter/render';
import { renderPictureFrame } from './picture-frame/render';
import { renderPixelate } from './pixelate/render';
import { renderPointColor } from './point-color/render';
import { renderPosterize } from './posterize/render';
import { renderPresence } from './presence/render';
import { renderPuppet } from './puppet/render';
import { renderRaw } from './raw/render';
import { renderRedEye } from './red-eye/render';
import { renderRepeat } from './repeat/render';
import { renderResize } from './resize/render';
import { renderRub } from './rub/render';
import { renderSelectiveColor } from './selective-color/render';
import { renderShape } from './shape/render';
import { renderSharpen } from './sharpen/render';
import { renderShear } from './shear/render';
import { renderSketch } from './sketch/render';
import { renderSplit } from './split/render';
import { renderStack } from './stack/render';
import { renderStylize } from './stylize/render';
import { renderSvgFilter } from './svg-filter/render';
import { renderSymbols } from './symbols/render';
import { renderText } from './text/render';
import { renderThreshold } from './threshold/render';
import { renderTimeline } from './timeline/render';
import { renderTone } from './tone/render';
import { renderTransform } from './transform/render';
import { renderTree } from './tree/render';
import { renderTrim } from './trim/render';
import { renderUpscale } from './upscale/render';
import { renderVideo } from './video/render';
import { renderVignette } from './vignette/render';
import { renderWideAngle } from './wide-angle/render';

/** Worker only. One renderer per layer kind; the type keeps the two lists in sync. */
export const renderers: {
  [K in LayerKind]: LayerRenderer<(typeof layerSpecs)[K]['props']>;
} = {
  crop: renderCrop,
  trim: renderTrim,
  'content-aware-scale': renderContentAwareScale,
  transform: renderTransform,
  resize: renderResize,
  upscale: renderUpscale,
  canvas: renderCanvas,
  raw: renderRaw,
  border: renderBorder,
  framing: renderFraming,
  collage: renderCollage,
  board: renderBoard,
  adjust: renderAdjust,
  tone: renderTone,
  levels: renderLevels,
  curve: renderCurve,
  lut: renderLut,
  balance: renderBalance,
  match: renderMatch,
  hue: renderHue,
  mixer: renderMixer,
  presence: renderPresence,
  'color-grading': renderColorGrading,
  posterize: renderPosterize,
  'few-colors': renderFewColors,
  deinterlace: renderDeinterlace,
  ntsc: renderNtsc,
  matting: renderMatting,
  equalize: renderEqualize,
  exposure: renderExposure,
  'hdr-toning': renderHdrToning,
  puppet: renderPuppet,
  'perspective-warp': renderPerspectiveWarp,
  'wide-angle': renderWideAngle,
  'red-eye': renderRedEye,
  threshold: renderThreshold,
  'gradient-map': renderGradientMap,
  'gradient-mesh': renderGradientMesh,
  'live-paint': renderLivePaint,
  'color-balance': renderColorBalance,
  'brightness-contrast': renderBrightnessContrast,
  'hue-saturation': renderHueSaturation,
  'photo-filter': renderPhotoFilter,
  'channel-mixer': renderChannelMixer,
  'apply-image': renderApplyImage,
  calibration: renderCalibration,
  'convert-profile': renderConvertProfile,
  'assign-profile': renderAssignProfile,
  displace: renderDisplace,
  offset: renderOffset,
  shear: renderShear,
  custom: renderCustom,
  'black-white': renderBlackWhite,
  'selective-color': renderSelectiveColor,
  gradient: renderGradient,
  fill: renderFill,
  glitch: renderGlitch,
  halftone: renderHalftone,
  sketch: renderSketch,
  mirror: renderMirror,
  repeat: renderRepeat,
  liquify: renderLiquify,
  face: renderFace,
  filter: renderFilter,
  duotone: renderDuotone,
  blur: renderBlur,
  'lens-correction': renderLensCorrection,
  distort: renderDistort,
  stylize: renderStylize,
  'svg-filter': renderSvgFilter,
  gallery: renderGallery,
  animation: renderAnimation,
  timeline: renderTimeline,
  audio: renderAudio,
  median: renderMedian,
  clouds: renderClouds,
  'lens-flare': renderLensFlare,
  decontaminate: renderDecontaminate,
  'light-wrap': renderLightWrap,
  harmonize: renderHarmonize,
  'cast-shadow': renderCastShadow,
  'match-grain': renderMatchGrain,
  'match-focus': renderMatchFocus,
  lighting: renderLighting,
  panorama: renderPanorama,
  pattern: renderPattern,
  'perspective-crop': renderPerspectiveCrop,
  stack: renderStack,
  'high-pass': renderHighPass,
  cutout: renderCutout,
  clone: renderClone,
  heal: renderHeal,
  inpaint: renderInpaint,
  patch: renderPatch,
  dodge: renderDodge,
  rub: renderRub,
  deblur: renderDeblur,
  denoise: renderDenoise,
  colorize: renderColorize,
  body: renderBody,
  sharpen: renderSharpen,
  'noise-reduction': renderNoiseReduction,
  'point-color': renderPointColor,
  pixelate: renderPixelate,
  grain: renderGrain,
  vignette: renderVignette,
  image: renderImage,
  instance: renderInstance,
  symbols: renderSymbols,
  tree: renderTree,
  'picture-frame': renderPictureFrame,
  flame: renderFlame,
  bitmap: renderBitmap,
  video: renderVideo,
  path: renderPath,
  shape: renderShape,
  graph: renderGraph,
  dimension: renderDimension,
  paint: renderPaint,
  text: renderText,
  split: renderSplit,
  artboards: renderArtboards,
  pdf: renderPdf,
  encode: renderEncode,
};
