import { formatConversion } from '../convert-image/conversion';

export const pngToWebp = formatConversion({
  slug: 'png-to-webp',
  name: 'PNG to WebP',
  description:
    'Convert PNG images to WebP to cut the file size a lot while keeping transparency.',
  keywords: [
    'png to webp',
    'convert png',
    'transparent webp',
    'website images',
  ],
  to: 'image/webp',
});
