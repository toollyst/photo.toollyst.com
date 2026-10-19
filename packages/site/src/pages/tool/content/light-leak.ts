import type { ToolPageContent } from '../../../shared/lib/seo';

export const lightLeak: ToolPageContent = {
  title: 'Add a light leak to a photo',
  description:
    'Add a warm glow bleeding in from a corner of a photo, like light leaking into an old film camera. Pick the corner, color and strength. Free, no uploads.',
  intro:
    'Pick the corner the light comes from, then set its color, size and strength. The glow lightens the photo where it falls, as real light leaks do.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick the corner, then the color, size and strength.',
    'Download the photo with its light leak.',
  ],
  features: [
    'Glow from any corner',
    'Any color, from amber to pink',
    'Size and strength controls',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What is a light leak?',
      'A glow of color on film where light got into the camera by accident. It is popular again as an analog look.',
    ],
    [
      'Which colors look most like real film leaks?',
      'Orange, red and amber look like classic 35mm leaks. Pink and magenta give a softer, dreamier look.',
    ],
    [
      'Can I add more than one leak?',
      'Yes. Duplicate the layer (⌘J) and pick another corner or color for the copy.',
    ],
    [
      'Are my photos uploaded?',
      'No. The light leak is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['film-effect', 'gradient-overlay', 'add-grain'],
};
