import type { ToolPageContent } from '../../../shared/lib/seo';

export const pixelArt: ToolPageContent = {
  title: 'Turn a photo into pixel art',
  description:
    'Convert a photo into retro 8-bit pixel art online. Choose the pixel size and cut the colors down for a game sprite look. Free, and nothing is uploaded.',
  intro:
    'Set the pixel size, then lower the colors per channel for a classic 8-bit palette. For sharp pixels, add Convert Image after it and choose PNG.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the pixel size and the number of colors.',
    'Download the result.',
  ],
  features: [
    'Pixel size you control',
    '2–16 color levels per channel',
    'Crisp, blocky edges',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I make 8-bit art from a photo?',
      'Use a pixel size of 1–3% and 4–6 colors per channel. Simple subjects with strong shapes turn out best.',
    ],
    [
      'Why does my pixel art look blurry after saving?',
      'JPEG smooths hard edges. Convert the result to PNG, for example with Convert Image, to keep sharp pixels.',
    ],
    [
      'How is this different from Pixelate Image?',
      'Pixelate Image hides parts of a photo. Pixel Art styles the whole photo and can reduce the colors.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is turned into pixel art in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['pixelate-image', 'convert-image', 'duotone-effect'],
};
