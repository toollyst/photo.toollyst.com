import type { ToolPageContent } from '../../../shared/lib/seo';

export const pixelateImage: ToolPageContent = {
  title: 'Pixelate an image',
  description:
    'Pixelate a face, a name, a license plate or any area of a photo with a mosaic, or the whole image. Drag the frame and set the pixel size. Free, no uploads.',
  intro:
    'Drag the frame over what you want to hide and set the pixel size. To pixelate the whole photo, choose Everywhere under Apply to.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Drag the frame over the area and raise the pixel size until it is unreadable.',
    'Download the result.',
  ],
  features: [
    'Mosaic inside a frame, outside it, or everywhere',
    'Rectangle or ellipse frame',
    'Pixel size you control',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Is pixelating safer than blurring?',
      'Only if the pixels are big. Small blocks over text can sometimes be reversed, so make each block larger than a character.',
    ],
    [
      'How do I hide a license plate?',
      'Drag the rectangle frame over the plate and raise the pixel size until the characters disappear.',
    ],
    [
      'Can I pixelate several areas?',
      'Yes. Duplicate the layer (⌘J) for each area and drag the copy’s frame there; every layer has its own frame.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is pixelated in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['blur-image', 'pixel-art', 'crop-image'],
};
