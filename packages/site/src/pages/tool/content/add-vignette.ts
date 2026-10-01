import type { ToolPageContent } from '../../../shared/lib/seo';

export const addVignette: ToolPageContent = {
  title: 'Add a vignette to a photo',
  description:
    'Darken or lighten the edges of a photo online to draw the eye to your subject. Control the size, softness and shape. Free in your browser, with no uploads.',
  intro:
    'Set the amount to darken the edges, or go below zero to lighten them. Size and softness decide how far in it reaches and how gently it fades.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the amount, size and softness.',
    'Download the result.',
  ],
  features: [
    'Dark or light vignette',
    'Size, softness and roundness',
    'Follows the photo’s shape or makes a circle',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What is a vignette?',
      'A gradual darkening toward the edges of a photo. It keeps the eye on the middle, where the subject usually is.',
    ],
    [
      'How do I make a white vignette?',
      'Set the amount below zero. The edges fade to white, which suits bright, airy photos.',
    ],
    [
      'How strong should a vignette be?',
      'Subtle works best: 20–40 with high softness is barely noticed but still guides the eye.',
    ],
    [
      'Are my photos uploaded?',
      'No. The vignette is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['film-effect', 'photo-filters', 'add-grain'],
};
