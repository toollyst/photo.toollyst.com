import { formatConversion } from '../convert-image/conversion';

export const heicToJpg = formatConversion({
  slug: 'heic-to-jpg',
  name: 'HEIC to JPG',
  description:
    'Convert iPhone HEIC photos into JPG files that open on Windows, Android and every upload form.',
  keywords: [
    'heic to jpg',
    'heic to jpeg',
    'heif',
    'iphone photo',
    'convert heic',
  ],
  to: 'image/jpeg',
});
