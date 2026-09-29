import type { ToolPageContent } from '@/src/shared/lib/seo';

export const disposableCamera: ToolPageContent = {
  title: 'Make a photo look like a disposable camera shot',
  description:
    'Turn phone photos into disposable camera shots: warm, faded color, heavy grain, dark corners and a date stamp. Free in your browser, and nothing is uploaded.',
  intro:
    'Open a photo to get the disposable camera look straight away, then adjust the grain, dark corners, warmth and date stamp.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Adjust the grain, dark corners, warmth and date stamp.',
    'Download the result.',
  ],
  features: [
    'Warm, faded film color',
    'Coarse grain and a strong vignette',
    'Editable date stamp',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What makes a photo look like a disposable camera?',
      'Faded, warm color, visible grain, dark corners and a date in the corner. Flash photos of friends and parties look the most authentic.',
    ],
    [
      'How is this different from Film Effect?',
      'Disposable Camera is stronger and warmer, with heavy grain and a date stamp. Film Effect is subtler and has no date.',
    ],
    ['Can I hide the date?', 'Yes. Clear the Date stamp field.'],
    [
      'Are my photos uploaded?',
      'No. The effect is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['film-effect', 'y2k-digicam', 'add-grain'],
};
