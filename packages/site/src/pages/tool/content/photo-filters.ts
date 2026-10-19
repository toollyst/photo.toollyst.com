import type { ToolPageContent } from '../../../shared/lib/seo';

export const photoFilters: ToolPageContent = {
  title: 'Add a filter to a photo',
  description:
    'Apply photo filters free in your browser: film, vintage, faded, golden hour, noir, vivid, chrome and more, each at any strength. Nothing is uploaded.',
  intro:
    'Pick a look and set its strength. The filter is mixed into your photo, so 50% gives a gentle version of the same look.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick a look and set the strength.',
    'Download the result.',
  ],
  features: [
    '12 looks, from film and vintage to noir and chrome',
    'Strength from 0 to 100%',
    'Stack several filters as separate steps',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Which filter is best for Instagram?',
      'Film and Faded give the soft, muted look that’s popular in feeds, and Vivid and Golden hour make colors pop. A strength of 60–80% keeps it natural.',
    ],
    [
      'Can I combine filters?',
      'Yes. Pick a look under Looks as well, or duplicate the layer (⌘J) and choose another filter for the copy. Each layer applies on top of the one below.',
    ],
    [
      'Does a filter lower the quality?',
      'No. Filters change colors, not resolution, and every step stays lossless until you download.',
    ],
    [
      'Are my photos uploaded?',
      'No. The filter is applied in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['film-effect', 'black-and-white', 'adjust-colors'],
};
