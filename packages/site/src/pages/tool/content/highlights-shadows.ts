import type { ToolPageContent } from '../../../shared/lib/seo';

export const highlightsShadows: ToolPageContent = {
  title: 'Fix highlights and shadows in a photo',
  description:
    'Recover a blown-out sky and lift a dark, backlit face with highlights, shadows, whites and blacks sliders. Free, in your browser, no uploads, no sign-up.',
  intro:
    'Lower highlights to bring back a bright sky, and raise shadows to see into dark areas. Each slider moves only its part of the photo, so the rest stays as it was.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'It starts at highlights −40 and shadows +40. Move them until both ends show detail.',
    'Set whites and blacks for the brightest and darkest points, then download.',
  ],
  features: [
    'Highlights and shadows that keep local contrast',
    'Whites and blacks for the end points',
    'Colors keep their hue as they brighten or darken',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I fix a backlit photo where the face is too dark?',
      'Raise shadows until the face is clear, then lower highlights so the bright background doesn’t wash out.',
    ],
    [
      'Can I recover an overexposed sky?',
      'Partly. Lowering highlights brings back clouds and color that are still there, but areas that are pure white have no detail left to recover.',
    ],
    [
      'What is the difference between shadows and blacks?',
      'Shadows brighten or darken whole dark areas and keep their detail. Blacks set how dark the very darkest points get, which changes overall contrast.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is adjusted in your browser, and it never leaves your device.',
    ],
  ],
  related: ['adjust-colors', 'auto-enhance', 'sharpen-image'],
};
