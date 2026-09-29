import {
  type AnyTool,
  layerKindOf,
  layerSpecs,
  layerTool,
} from '@photo/engine';
import { LayersIcon } from 'lucide-react';
import { addBorder } from './add-border';
import { addGrain } from './add-grain';
import { addText } from './add-text';
import { addVignette } from './add-vignette';
import { adjustColors } from './adjust-colors';
import { blackAndWhite } from './black-and-white';
import { blurImage } from './blur-image';
import { carouselSplitter } from './carousel-splitter';
import { circleCrop } from './circle-crop';
import { collage } from './collage';
import { compressImage } from './compress-image';
import { compressToSize } from './compress-to-size';
import { convertImage } from './convert-image';
import { cropImage } from './crop-image';
import { dateStamp } from './date-stamp';
import { disposableCamera } from './disposable-camera';
import { duotoneEffect } from './duotone-effect';
import { filmEffect } from './film-effect';
import { flipImage } from './flip-image';
import { gridSplit } from './grid-split';
import { invertColors } from './invert-colors';
import { jpgToPng } from './jpg-to-png';
import { jpgToWebp } from './jpg-to-webp';
import { memeGenerator } from './meme-generator';
import { mergeImages } from './merge-images';
import { noCrop } from './no-crop';
import { photoFilters } from './photo-filters';
import { photoStrip } from './photo-strip';
import { pixelArt } from './pixel-art';
import { pixelateImage } from './pixelate-image';
import { pngToJpg } from './png-to-jpg';
import { pngToWebp } from './png-to-webp';
import { polaroidFrame } from './polaroid-frame';
import { resizeImage } from './resize-image';
import { rotateFlip } from './rotate-flip';
import { rotateImage } from './rotate-image';
import { roundCorners } from './round-corners';
import { sharpenImage } from './sharpen-image';
import { socialMediaSize } from './social-media-size';
import { tiltShift } from './tilt-shift';
import { watermark } from './watermark';
import { webpToJpg } from './webp-to-jpg';
import { webpToPng } from './webp-to-png';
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
  resizeImage,
  cropImage,
  socialMediaSize,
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
  sharpenImage,
  // Effects
  photoFilters,
  blackAndWhite,
  filmEffect,
  y2kDigicam,
  disposableCamera,
  duotoneEffect,
  blurImage,
  pixelateImage,
  tiltShift,
  addGrain,
  addVignette,
  pixelArt,
  invertColors,
  // Text
  addText,
  memeGenerator,
  watermark,
  dateStamp,
  // Combine & split
  collage,
  photoStrip,
  mergeImages,
  carouselSplitter,
  gridSplit,
  // Convert
  convertImage,
  pngToJpg,
  jpgToPng,
  webpToJpg,
  webpToPng,
  jpgToWebp,
  pngToWebp,
];

export { presets } from './presets';

/** Tools shown in the workspace tool list and command palette. */
export const listedTools: readonly AnyTool[] = tools.filter(
  (tool) => tool.listed !== false,
);

/** Every engine layer as a raw tool. Lab mode only. */
export const labTools: readonly AnyTool[] = Object.keys(layerSpecs).flatMap(
  (kind) => layerTool(kind, LayersIcon) ?? [],
);

export function getTool(id: string): AnyTool | undefined {
  const kind = layerKindOf(id);
  if (kind) return layerTool(kind, LayersIcon);
  return tools.find((tool) => tool.id === id);
}

export const getToolBySlug = (slug: string): AnyTool | undefined =>
  tools.find((tool) => tool.slug === slug);
