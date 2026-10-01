import { formatConversion } from '../convert-image/conversion';

export const jpgToWebp = formatConversion({
  slug: 'jpg-to-webp',
  name: 'JPG to WebP',
  description:
    'Convert JPG photos to WebP, which looks the same at a smaller size and makes web pages load faster.',
  keywords: ['jpg to webp', 'jpeg to webp', 'webp converter', 'website images'],
  to: 'image/webp',
});
