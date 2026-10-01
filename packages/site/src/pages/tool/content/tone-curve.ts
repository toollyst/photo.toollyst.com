import type { ToolPageContent } from '../../../shared/lib/seo';

export const toneCurve: ToolPageContent = {
  title: 'Adjust a photo with a tone curve',
  description:
    'Edit the RGB, red, green and blue curves of a photo by dragging points: add contrast, fade the blacks or tint the shadows. Free, in your browser, no uploads.',
  intro:
    'Drag points on the curve to change how dark and light tones come out: an S shape adds contrast, raising the bottom end gives a faded matte look, and the red, green and blue curves tint shadows or highlights.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'It starts with a gentle S curve. Drag the points, or press on the line to add one.',
    'Pick Red, Green or Blue to tint one channel, then download.',
  ],
  features: [
    'RGB curve plus separate red, green and blue curves',
    'Up to 16 points per curve, moved by mouse, touch or arrow keys',
    'Smooth curves that never overshoot the points',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I add contrast with curves?',
      'Pull the point in the dark quarter down and the one in the bright quarter up, making a gentle S. The steeper the middle, the more contrast.',
    ],
    [
      'How do I get a faded, matte film look?',
      'Drag the bottom-left end of the RGB curve straight up. Black turns into dark gray, which fades the photo the way old prints look.',
    ],
    [
      'What do the red, green and blue curves do?',
      'Each one changes a single color channel. Raising the blue curve in the shadows and lowering it in the highlights gives cool shadows and warm highlights.',
    ],
    [
      'How do I remove a point from the curve?',
      'Drag it off the box, or select it and press Delete. The two end points always stay.',
    ],
    [
      'Are my photos uploaded?',
      'No. The curve is applied in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['highlights-shadows', 'adjust-colors', 'hsl-color-mixer'],
};
