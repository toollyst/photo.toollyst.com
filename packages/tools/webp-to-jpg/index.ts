import { formatConversion } from '../convert-image/conversion';

export const webpToJpg = formatConversion({
  slug: 'webp-to-jpg',
  name: 'WebP to JPG',
  description:
    'Convert WebP images saved from the web into JPG files that every app and site accepts.',
  keywords: ['webp to jpg', 'webp to jpeg', 'convert webp', 'open webp'],
  to: 'image/jpeg',
});
