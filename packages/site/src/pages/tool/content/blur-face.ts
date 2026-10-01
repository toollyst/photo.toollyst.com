import type { ToolPageContent } from '../../../shared/lib/seo';

export const blurFace: ToolPageContent = {
  title: 'Blur a face in a photo',
  description:
    'Blur faces, license plates or names in a photo before you share it. Drag a frame over the spot and set the strength. Free, in your browser, with nothing uploaded.',
  intro:
    'Open the photo and drag the oval frame over the face you want to hide. Only that spot is blurred, and you can make the blur as strong as you need.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Drag the frame over the face or plate, and set the strength.',
    'Download the result.',
  ],
  features: [
    'Blurs just the spot you choose',
    'Oval or rectangle frame with a soft edge',
    'Strong enough to make faces unrecognizable',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I blur more than one face?',
      'Add Blur Image for each extra face, set Apply to Inside, and drag its frame over the face. Every step has its own frame.',
    ],
    [
      'Can a blurred face be un-blurred?',
      'Not from the saved file: the original pixels are replaced. Use a high strength so no detail is left to guess from.',
    ],
    [
      'Should I blur or pixelate?',
      'Both hide a face. Blur looks softer; Pixelate Image gives the blocky look often used on the news.',
    ],
    [
      'Are my photos uploaded?',
      'No. The face is blurred in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['blur-image', 'pixelate-image', 'remove-metadata'],
};
