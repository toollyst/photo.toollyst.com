import type { ToolPageContent } from '../../../shared/lib/seo';

export const blackAndWhite: ToolPageContent = {
  title: 'Make a photo black and white',
  description:
    'Turn a color photo black and white online: classic grayscale, high-contrast noir or warm sepia, at any strength. Free in your browser, with no uploads.',
  intro:
    'Choose Classic, Noir or Sepia and download. Lower the strength to keep a faint hint of the original color.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose Classic, Noir or Sepia and set the strength.',
    'Download the result.',
  ],
  features: [
    'Classic grayscale, noir and sepia',
    'Strength for a partly colored look',
    'Grays based on real brightness, not a flat average',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Is grayscale the same as black and white?',
      'For photos, yes: both mean a picture made only of grays. Noir adds extra contrast for deep blacks and bright whites.',
    ],
    [
      'How do I make a sepia photo?',
      'Choose the Sepia style. It gives the warm brown tone of old prints.',
    ],
    [
      'Can I keep a little color?',
      'Yes. Lower the strength; at around 70% most color is gone but a faint tint remains.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is converted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['photo-filters', 'film-effect', 'duotone-effect'],
};
