import type { ToolPageContent } from '../../../shared/lib/seo';

export const photoToSketch: ToolPageContent = {
  title: 'Turn a photo into a pencil sketch',
  description:
    'Turn a photo into a pencil drawing in graphite gray or colored pencil, with fine or broad lines. No AI, and your photo never leaves your browser. Free to use.',
  intro:
    'Open a photo to see it as a pencil sketch. Line width sets fine or broad strokes, darkness sets how heavy the pencil is, and Keep colors switches to colored pencil.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the line width and darkness, and choose gray or color.',
    'Download the sketch.',
  ],
  features: [
    'Graphite or colored pencil',
    'Fine to broad lines',
    'Darkness control',
    'Works on any photo',
  ],
  faq: [
    [
      'Which photos make the best sketches?',
      'Photos with clear edges and good light, such as portraits, buildings and pets. Very dark or blurry photos give faint results.',
    ],
    [
      'Is this made with AI?',
      'No. It uses a classic image filter on your device, so it’s quick and the result is predictable.',
    ],
    [
      'How do I make the lines darker?',
      'Raise Darkness. A larger Line width also gives heavier, broader strokes.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is sketched in your browser and never leaves your device.',
    ],
  ],
  related: ['halftone-effect', 'black-and-white', 'add-grain'],
};
