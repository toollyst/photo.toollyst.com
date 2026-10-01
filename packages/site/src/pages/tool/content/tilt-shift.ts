import type { ToolPageContent } from '../../../shared/lib/seo';

export const tiltShift: ToolPageContent = {
  title: 'Make a tilt-shift miniature photo',
  description:
    'Turn a city or landscape shot into a tiny model with a sharp band, blurred top and bottom and richer color. Drag the band to set the focus. Free, no uploads.',
  intro:
    'Drag the sharp band over what should stay in focus. Everything above and below it blurs, and the color is boosted so the scene looks like a toy model.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Drag the sharp band over the subject and set the blur and color boost.',
    'Download the result.',
  ],
  features: [
    'Draggable sharp band',
    'Blur amount and fade',
    'Color boost for the toy look',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Which photos work best for tilt-shift?',
      'Scenes shot from high up, such as streets, crowds, trains or harbors. Looking down on the scene is what makes it read as a miniature.',
    ],
    [
      'Can the sharp band be vertical?',
      'Yes. Drag the frame’s handles to make it tall and narrow. The band is always a rectangle.',
    ],
    [
      'Is this a real tilt-shift?',
      'It imitates the look of a tilt-shift lens by blurring outside the band. A real lens does it optically when the photo is taken.',
    ],
    [
      'Are my photos uploaded?',
      'No. The blur is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['blur-image', 'adjust-colors', 'photo-filters'],
};
