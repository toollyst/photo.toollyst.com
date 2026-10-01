import type { ToolPageContent } from '../../../shared/lib/seo';

export const flipImage: ToolPageContent = {
  title: 'Flip an image',
  description:
    'Flip a photo horizontally to mirror it, or vertically to turn it upside down, in one click. It fixes mirrored selfies too. Free in your browser, no uploads.',
  intro:
    'Open a photo and it’s mirrored left to right straight away. Turn on Flip vertically to turn it upside down as well, or instead.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose horizontal, vertical or both.',
    'Download the result.',
  ],
  features: [
    'Mirror horizontally',
    'Flip vertically',
    'No resampling',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I un-mirror a selfie?',
      'Open it here; it’s flipped horizontally straight away. Download it and any text reads the right way round.',
    ],
    [
      'Why do front-camera selfies look mirrored?',
      'Many phones save the photo as you saw it in the preview, like a mirror. Flipping it horizontally shows how others see you.',
    ],
    [
      'What is the difference between flipping and rotating?',
      'Flipping mirrors the image; rotating turns it. To turn a sideways photo upright, use Rotate Image.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is flipped in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['rotate-image', 'rotate-flip', 'crop-image'],
};
