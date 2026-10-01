import { formatConversion } from '../convert-image/conversion';

export const pngToJpg = formatConversion({
  slug: 'png-to-jpg',
  name: 'PNG to JPG',
  description:
    'Convert PNG images to JPG to make them much smaller. Transparent areas get a background color you choose.',
  keywords: ['png to jpg', 'png to jpeg', 'convert png'],
  to: 'image/jpeg',
});
