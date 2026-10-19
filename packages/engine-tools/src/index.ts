import {
  type AnyTool,
  layerKindOf,
  layerSpecs,
  type PresetStep,
} from '@photo/engine';
import { addBorder } from './add-border';
import { addGrain } from './add-grain';
import { addLogo } from './add-logo';
import { addText } from './add-text';
import { addVignette } from './add-vignette';
import { adjustColors } from './adjust-colors';
import { applyLut } from './apply-lut';
import { autoEnhance } from './auto-enhance';
import { blackAndWhite } from './black-and-white';
import { blurBackground } from './blur-background';
import { blurFace } from './blur-face';
import { blurImage } from './blur-image';
import { carouselSplitter } from './carousel-splitter';
import { centerProductPhoto } from './center-product-photo';
import { changeBackgroundColor } from './change-background-color';
import { changeHue } from './change-hue';
import { circleCrop } from './circle-crop';
import { collage } from './collage';
import { compressImage } from './compress-image';
import { compressTo20kb } from './compress-to-20kb';
import { compressTo50kb } from './compress-to-50kb';
import { compressTo100kb } from './compress-to-100kb';
import { compressTo500kb } from './compress-to-500kb';
import { compressToSize } from './compress-to-size';
import { convertImage } from './convert-image';
import { cropImage } from './crop-image';
import { dateStamp } from './date-stamp';
import { disposableCamera } from './disposable-camera';
import { duotoneEffect } from './duotone-effect';
import {
  EDIT_FEATURES,
  FEATURE_GROUPS,
  type Feature,
  type FeatureTarget,
  toolFeature,
} from './features';
import { filmEffect } from './film-effect';
import { flipImage } from './flip-image';
import { glitchEffect } from './glitch-effect';
import { gradientOverlay } from './gradient-overlay';
import { gridSplit } from './grid-split';
import { halftoneEffect } from './halftone-effect';
import { heicToJpg } from './heic-to-jpg';
import { highlightsShadows } from './highlights-shadows';
import { hslColorMixer } from './hsl-color-mixer';
import { imageToPdf } from './image-to-pdf';
import { invertColors } from './invert-colors';
import { jpgToPdf } from './jpg-to-pdf';
import { jpgToPng } from './jpg-to-png';
import { jpgToWebp } from './jpg-to-webp';
import { manualLayerTool } from './layers';
import { lightLeak } from './light-leak';
import { matchColor } from './match-color';
import { memeGenerator } from './meme-generator';
import { mergeImages } from './merge-images';
import { mirrorEffect } from './mirror-effect';
import { noCrop } from './no-crop';
import { passportPhoto } from './passport-photo';
import { photoFilters } from './photo-filters';
import { photoStrip } from './photo-strip';
import { photoToSketch } from './photo-to-sketch';
import { pixelArt } from './pixel-art';
import { pixelateImage } from './pixelate-image';
import { pngToJpg } from './png-to-jpg';
import { pngToPdf } from './png-to-pdf';
import { pngToWebp } from './png-to-webp';
import { polaroidFrame } from './polaroid-frame';
import { reduceNoise } from './reduce-noise';
import { removeBackground } from './remove-background';
import { removeMetadata } from './remove-metadata';
import { resizeImage } from './resize-image';
import { rotateFlip } from './rotate-flip';
import { rotateImage } from './rotate-image';
import { roundCorners } from './round-corners';
import { sharpenImage } from './sharpen-image';
import { socialMediaSize } from './social-media-size';
import { tiltShift } from './tilt-shift';
import { tintPhoto } from './tint-photo';
import { toneCurve } from './tone-curve';
import { upscaleImage } from './upscale-image';
import { vhsEffect } from './vhs-effect';
import { watermark } from './watermark';
import { webpToJpg } from './webp-to-jpg';
import { webpToPng } from './webp-to-png';
import { whiteBalance } from './white-balance';
import { y2kDigicam } from './y2k-digicam';

/**
 * Every tool, in library order. A tool is a folder with one `defineTool` call:
 * a request form over engine layers. To add one, create `<slug>/index.ts` and
 * list it here. To remove one, delete both. Tools with `listed: false` are
 * variants that only get their own page.
 */
export const tools: readonly AnyTool[] = [
  // Edit
  compressImage,
  compressToSize,
  compressTo20kb,
  compressTo50kb,
  compressTo100kb,
  compressTo500kb,
  resizeImage,
  upscaleImage,
  cropImage,
  removeBackground,
  changeBackgroundColor,
  centerProductPhoto,
  socialMediaSize,
  passportPhoto,
  rotateFlip,
  addBorder,
  roundCorners,
  circleCrop,
  noCrop,
  polaroidFrame,
  flipImage,
  rotateImage,
  // Adjust
  adjustColors,
  highlightsShadows,
  hslColorMixer,
  toneCurve,
  applyLut,
  autoEnhance,
  whiteBalance,
  matchColor,
  changeHue,
  sharpenImage,
  reduceNoise,
  // Effects
  photoFilters,
  blackAndWhite,
  filmEffect,
  y2kDigicam,
  disposableCamera,
  duotoneEffect,
  blurImage,
  blurFace,
  blurBackground,
  pixelateImage,
  tiltShift,
  addGrain,
  addVignette,
  pixelArt,
  invertColors,
  tintPhoto,
  lightLeak,
  gradientOverlay,
  glitchEffect,
  vhsEffect,
  halftoneEffect,
  photoToSketch,
  mirrorEffect,
  // Text
  addText,
  memeGenerator,
  watermark,
  dateStamp,
  // Combine & split
  collage,
  photoStrip,
  mergeImages,
  addLogo,
  carouselSplitter,
  gridSplit,
  imageToPdf,
  jpgToPdf,
  pngToPdf,
  // Convert
  convertImage,
  removeMetadata,
  heicToJpg,
  pngToJpg,
  jpgToPng,
  webpToJpg,
  webpToPng,
  jpgToWebp,
  pngToWebp,
];

export {
  EDIT_FEATURES,
  FEATURE_GROUPS,
  type Feature,
  type FeatureEdit,
  type FeatureTarget,
  type FeatureUse,
  toolFeature,
} from './features';
export {
  getLayerPreset,
  type LayerPreset,
  layerPresets,
} from './layer-presets';
export { type LayerChoice, layerMenu } from './layers';
export {
  ID_PHOTO_SPECS,
  type IdPhotoSpec,
  idPhotoSpec,
} from './passport-photo/specs';
export { LOOK_CATEGORIES, presets } from './presets';
export { type TextPreset, textPresets } from './text-presets';
export { toolZone, ZONES, type Zone } from './zones';

/** Tools listed: the site's tool list and the agent's `help("tools")`. */
export const listedTools: readonly AnyTool[] = tools.filter(
  (tool) => tool.listed !== false,
);

/**
 * Every base feature (docs/features-by-object.md): each listed tool, then
 * the edits, brushes and stage tools that are not a tool.
 */
export const features: readonly Feature[] = [
  ...listedTools.map(toolFeature),
  ...EDIT_FEATURES,
];

/** The features of one target, in their groups' order. */
export function featuresOn(target: FeatureTarget): Feature[] {
  const order = FEATURE_GROUPS.filter((group) => group.on === target).map(
    (group) => group.id,
  );
  return features
    .filter((each) => each.on === target)
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

/** Every engine layer as a raw tool. Lab mode only. */
export const labTools: readonly AnyTool[] = Object.keys(layerSpecs).flatMap(
  (kind) => manualLayerTool(kind) ?? [],
);

export function getTool(id: string): AnyTool | undefined {
  const kind = layerKindOf(id);
  if (kind) return manualLayerTool(kind);
  return tools.find((tool) => tool.id === id);
}

/**
 * Steps as they go on a photo: each tool's step, then its companions (see
 * `companions`), e.g. a date stamp as a text layer.
 */
export function withCompanions(steps: readonly PresetStep[]): PresetStep[] {
  return steps.flatMap((step) => [
    step,
    ...(getTool(step.toolId)?.companions?.() ?? []),
  ]);
}

export const getToolBySlug = (slug: string): AnyTool | undefined =>
  tools.find((tool) => tool.slug === slug);
