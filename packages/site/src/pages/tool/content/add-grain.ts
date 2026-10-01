import type { ToolPageContent } from '../../../shared/lib/seo';

export const addGrain: ToolPageContent = {
  title: 'Add film grain to a photo',
  description:
    'Add realistic film grain or noise to a photo online, fine or coarse, gray or colored, at any amount. Free in your browser, and your photo is never uploaded.',
  intro:
    'Set the amount and grain size, and turn on Colored grain for the look of color film. The grain stays the same between edits, so it never flickers.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the amount, the grain size and gray or colored grain.',
    'Download the result.',
  ],
  features: [
    'Grain amount and size',
    'Gray or colored grain',
    'Grain that doesn’t change between edits',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Why add grain to a photo?',
      'Grain adds texture, hides banding in skies and makes digital photos feel like film.',
    ],
    [
      'How much grain looks natural?',
      'Around 20–35%. Go higher for a gritty, pushed-film look.',
    ],
    [
      'Gray or colored grain?',
      'Gray grain looks like black and white film or a clean analog texture. Colored grain looks like color film or an older digital sensor.',
    ],
    [
      'Are my photos uploaded?',
      'No. The grain is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['film-effect', 'add-vignette', 'photo-filters'],
};
