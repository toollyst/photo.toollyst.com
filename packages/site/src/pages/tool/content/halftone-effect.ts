import type { ToolPageContent } from '../../../shared/lib/seo';

export const halftoneEffect: ToolPageContent = {
  title: 'Make a halftone image',
  description:
    'Turn a photo into printed halftone dots like a newspaper or pop-art poster. Set the dot spacing and angle, and pick ink and paper colors. Free, no uploads.',
  intro:
    'Set the dot spacing and screen angle, then pick the ink and paper colors. Dark areas get big dots and light areas small ones.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the dot spacing and angle, and the ink and paper colors.',
    'Download the halftone image.',
  ],
  features: [
    'Dot spacing and screen angle',
    'Any ink and paper color',
    'Contrast control',
    'See-through paper option',
  ],
  faq: [
    [
      'What is a halftone?',
      'A way of printing shades with dots of one ink: bigger dots look darker. Newspapers and comics use it.',
    ],
    [
      'How do I get a pop-art look?',
      'Use large dots, a bright ink such as red or blue, and a light paper color.',
    ],
    [
      'Can the background be transparent?',
      'Yes. Set Paper to None. If your photo is a JPEG, also add Convert Image and pick PNG, since JPEG can’t keep transparency.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is turned into halftone dots in your browser, and it never leaves your device.',
    ],
  ],
  related: ['duotone-effect', 'photo-to-sketch', 'black-and-white'],
};
