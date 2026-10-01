import type { ToolPageContent } from '../../../shared/lib/seo';

export const filmEffect: ToolPageContent = {
  title: 'Make a photo look like film',
  description:
    'Give digital photos a film look online: soft, faded color, real-looking grain and gentle dark corners, with film stocks from everyday color to black and white.',
  intro:
    'Pick a film stock, then set the color strength, grain and dark corners. Together they copy the soft color and texture of 35mm film.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick a film stock and set the grain and dark corners.',
    'Download the result.',
  ],
  features: [
    'Five film stocks',
    'Adjustable grain and vignette',
    'Grain that stays the same on every edit',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I make my photos look like film?',
      'Open a photo here, pick a film stock and download. Soft color, grain and slightly dark corners are what make a digital photo read as film.',
    ],
    [
      'Which stock looks like Kodak Portra or Gold?',
      'Everyday color and Golden give the warm, gentle tones people associate with Portra and Gold. They’re inspired by film, not exact copies.',
    ],
    [
      'Should I add grain before or after resizing?',
      'After. Grain is measured in pixels, so shrinking the photo afterwards makes the grain finer than you saw.',
    ],
    [
      'Are my photos uploaded?',
      'No. The film look is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['disposable-camera', 'add-grain', 'photo-filters'],
};
