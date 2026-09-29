import type { ToolPageContent } from '@/src/shared/lib/seo';

export const pixelateImage: ToolPageContent = {
  title: 'Pixelate part of an image',
  description:
    'Pixelate a face, a name, a license plate or any area of a photo with a mosaic, or the whole image. Drag the frame and set the pixel size. Free, no uploads.',
  intro:
    'Drag the frame over what you want to hide and set the pixel size. Set Apply to to Everywhere to pixelate the whole photo.',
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
      'Usually, yes. Big pixels throw the detail away, while a light blur can leave text readable. Use pixels large enough that nothing can be recognized.',
    ],
    [
      'How do I hide a license plate?',
      'Drag the rectangle frame over the plate and raise the pixel size until the characters disappear.',
    ],
    [
      'Can I pixelate several areas?',
      'Yes. Add Pixelate Image once for each area; every step has its own frame.',
    ],
    [
      'Are my photos uploaded?',
      'No. Everything happens in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['blur-image', 'pixel-art', 'crop-image'],
};
