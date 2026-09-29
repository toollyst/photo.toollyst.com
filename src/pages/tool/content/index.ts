import type { ToolPageContent } from '@/src/shared/lib/seo';

import { addBorder } from './add-border';
import { adjustColors } from './adjust-colors';
import { circleCrop } from './circle-crop';
import { compressImage } from './compress-image';
import { compressToSize } from './compress-to-size';
import { convertImage } from './convert-image';
import { cropImage } from './crop-image';
import { noCrop } from './no-crop';
import { resizeImage } from './resize-image';
import { rotateFlip } from './rotate-flip';
import { roundCorners } from './round-corners';
import { socialMediaSize } from './social-media-size';

/** Page content by tool slug. Every tool in `@photo/tools` needs an entry, or the build fails. */
export const toolPageContent: Readonly<Record<string, ToolPageContent>> = {
  'add-border': addBorder,
  'adjust-colors': adjustColors,
  'circle-crop': circleCrop,
  'compress-image': compressImage,
  'compress-to-size': compressToSize,
  'convert-image': convertImage,
  'crop-image': cropImage,
  'no-crop': noCrop,
  'resize-image': resizeImage,
  'rotate-flip': rotateFlip,
  'round-corners': roundCorners,
  'social-media-size': socialMediaSize,
};
