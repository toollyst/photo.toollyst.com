import { formatConversion } from '../convert-image/conversion';

export const jpgToPng = formatConversion({
  slug: 'jpg-to-png',
  name: 'JPG to PNG',
  description:
    'Convert JPG photos to lossless PNG so later edits add no more compression.',
  keywords: ['jpg to png', 'jpeg to png', 'convert jpg'],
  to: 'image/png',
});
