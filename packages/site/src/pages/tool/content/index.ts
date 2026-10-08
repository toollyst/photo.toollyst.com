import type { ToolPageContent } from '../../../shared/lib/seo';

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

/** Page content by tool slug. Every tool in `@photo/engine-tools` needs an entry, or the build fails. */
export const toolPageContent: Readonly<Record<string, ToolPageContent>> = {
  'add-border': addBorder,
  'add-grain': addGrain,
  'add-logo': addLogo,
  'add-text': addText,
  'add-vignette': addVignette,
  'adjust-colors': adjustColors,
  'auto-enhance': autoEnhance,
  'black-and-white': blackAndWhite,
  'blur-background': blurBackground,
  'blur-face': blurFace,
  'blur-image': blurImage,
  'carousel-splitter': carouselSplitter,
  'change-background-color': changeBackgroundColor,
  'center-product-photo': centerProductPhoto,
  'change-hue': changeHue,
  'circle-crop': circleCrop,
  collage: collage,
  'compress-image': compressImage,
  'compress-to-100kb': compressTo100kb,
  'compress-to-20kb': compressTo20kb,
  'compress-to-500kb': compressTo500kb,
  'compress-to-50kb': compressTo50kb,
  'compress-to-size': compressToSize,
  'convert-image': convertImage,
  'crop-image': cropImage,
  'date-stamp': dateStamp,
  'disposable-camera': disposableCamera,
  'duotone-effect': duotoneEffect,
  'film-effect': filmEffect,
  'flip-image': flipImage,
  'glitch-effect': glitchEffect,
  'gradient-overlay': gradientOverlay,
  'grid-split': gridSplit,
  'halftone-effect': halftoneEffect,
  'heic-to-jpg': heicToJpg,
  'highlights-shadows': highlightsShadows,
  'tone-curve': toneCurve,
  'apply-lut': applyLut,
  'white-balance': whiteBalance,
  'match-color': matchColor,
  'hsl-color-mixer': hslColorMixer,
  'image-to-pdf': imageToPdf,
  'invert-colors': invertColors,
  'jpg-to-pdf': jpgToPdf,
  'jpg-to-png': jpgToPng,
  'jpg-to-webp': jpgToWebp,
  'light-leak': lightLeak,
  'meme-generator': memeGenerator,
  'merge-images': mergeImages,
  'mirror-effect': mirrorEffect,
  'no-crop': noCrop,
  'passport-photo': passportPhoto,
  'photo-filters': photoFilters,
  'photo-strip': photoStrip,
  'photo-to-sketch': photoToSketch,
  'pixel-art': pixelArt,
  'pixelate-image': pixelateImage,
  'png-to-jpg': pngToJpg,
  'png-to-pdf': pngToPdf,
  'png-to-webp': pngToWebp,
  'polaroid-frame': polaroidFrame,
  'reduce-noise': reduceNoise,
  'remove-background': removeBackground,
  'remove-metadata': removeMetadata,
  'resize-image': resizeImage,
  'rotate-flip': rotateFlip,
  'rotate-image': rotateImage,
  'round-corners': roundCorners,
  'sharpen-image': sharpenImage,
  'social-media-size': socialMediaSize,
  'tilt-shift': tiltShift,
  'tint-photo': tintPhoto,
  'upscale-image': upscaleImage,
  'vhs-effect': vhsEffect,
  watermark: watermark,
  'webp-to-jpg': webpToJpg,
  'webp-to-png': webpToPng,
  'y2k-digicam': y2kDigicam,
};
