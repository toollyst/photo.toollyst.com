import type { ToolPageContent } from '@/src/shared/lib/seo';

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

/** Page content by tool slug. Every tool in `@photo/tools` needs an entry, or the build fails. */
export const toolPageContent: Readonly<Record<string, ToolPageContent>> = {
  'add-border': addBorder,
  'add-grain': addGrain,
  'add-text': addText,
  'add-vignette': addVignette,
  'adjust-colors': adjustColors,
  'black-and-white': blackAndWhite,
  'blur-image': blurImage,
  'carousel-splitter': carouselSplitter,
  'circle-crop': circleCrop,
  collage: collage,
  'compress-image': compressImage,
  'compress-to-size': compressToSize,
  'convert-image': convertImage,
  'crop-image': cropImage,
  'date-stamp': dateStamp,
  'disposable-camera': disposableCamera,
  'duotone-effect': duotoneEffect,
  'film-effect': filmEffect,
  'flip-image': flipImage,
  'grid-split': gridSplit,
  'invert-colors': invertColors,
  'jpg-to-png': jpgToPng,
  'jpg-to-webp': jpgToWebp,
  'meme-generator': memeGenerator,
  'merge-images': mergeImages,
  'no-crop': noCrop,
  'photo-filters': photoFilters,
  'photo-strip': photoStrip,
  'pixel-art': pixelArt,
  'pixelate-image': pixelateImage,
  'png-to-jpg': pngToJpg,
  'png-to-webp': pngToWebp,
  'polaroid-frame': polaroidFrame,
  'resize-image': resizeImage,
  'rotate-flip': rotateFlip,
  'rotate-image': rotateImage,
  'round-corners': roundCorners,
  'sharpen-image': sharpenImage,
  'social-media-size': socialMediaSize,
  'tilt-shift': tiltShift,
  watermark: watermark,
  'webp-to-jpg': webpToJpg,
  'webp-to-png': webpToPng,
  'y2k-digicam': y2kDigicam,
};
