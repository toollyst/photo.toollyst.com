import type { ToolPageContent } from '../../../shared/lib/seo';

export const rotateFlip: ToolPageContent = {
  title: 'Rotate or flip an image',
  description:
    'Rotate a photo 90 or 180 degrees, flip or mirror it, or straighten a tilted horizon by any angle. Free, in your browser, with nothing uploaded.',
  intro:
    'Turn a sideways photo the right way up, mirror a selfie, or straighten a tilted horizon, then download it.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Rotate by 90° steps, flip it, or set an angle to straighten it.',
    'Download the photo.',
  ],
  features: [
    'Rotate 90°, 180° or 270°',
    'Flip horizontally (mirror) or vertically',
    'Straighten by any angle',
    'Crop the tilted edges away, or expand the canvas and fill them with a color',
  ],
  faq: [
    [
      'How do I mirror a selfie?',
      'Turn on horizontal flip. The photo is mirrored left to right.',
    ],
    [
      'How do I straighten a crooked horizon?',
      'Set a small angle until the horizon is level. Choose whether to crop the empty corners or fill them with a color.',
    ],
    [
      'Does rotating lower the quality?',
      'Turning by 90° steps and flipping move pixels without resampling. Straightening by other angles resamples the photo slightly.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is rotated in your browser and never leaves your device.',
    ],
  ],
  related: ['crop-image', 'resize-image', 'adjust-colors'],
};
