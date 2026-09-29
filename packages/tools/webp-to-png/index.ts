import { formatConversion } from '../convert-image/conversion';

export const webpToPng = formatConversion({
  slug: 'webp-to-png',
  name: 'WebP to PNG',
  description:
    'Convert WebP images into PNG files, keeping transparency and every pixel.',
  keywords: ['webp to png', 'convert webp', 'transparent webp'],
  to: 'image/png',
});
