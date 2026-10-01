import type { ToolPageContent } from '../../../shared/lib/seo';

export const invertColors: ToolPageContent = {
  title: 'Invert the colors of an image',
  description:
    'Invert the colors of a photo online to make a negative, or blend the inverted colors in partway. Free in your browser, and your photo is never uploaded.',
  intro:
    'Open a photo and it turns into its negative. Lower the strength to mix the inverted colors with the original.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Keep 100% for a full negative, or lower the strength.',
    'Download the result.',
  ],
  features: [
    'Full negative in one step',
    'Strength for a partial blend',
    'Works on photos and screenshots',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What does inverting colors do?',
      'Every color becomes its opposite: black turns white and blue turns yellow, like a photo negative.',
    ],
    [
      'Can I turn a film negative into a positive?',
      'A scanned black and white negative inverts cleanly. Color negatives come out with a strong color cast, because the film has an orange base.',
    ],
    [
      'Can I invert only part of a photo?',
      'Not yet. It inverts the whole image.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is inverted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['black-and-white', 'duotone-effect', 'photo-filters'],
};
