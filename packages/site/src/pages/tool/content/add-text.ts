import type { ToolPageContent } from '../../../shared/lib/seo';

export const addText: ToolPageContent = {
  title: 'Add text to a photo',
  description:
    'Write text on a photo online. Choose the font, size, color and position, and add an outline, shadow or box so it stays readable. Free, with no uploads.',
  intro:
    'Type your text, then pick a font, size, color and one of nine positions, or choose Anywhere and drag it into place. An outline, shadow or box keeps it readable on busy photos.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Type your text, then set the font, size, color and position.',
    'Download the result.',
  ],
  features: [
    'Six font styles and three weights',
    'Nine positions, or drag, resize and turn it anywhere',
    'Outline, shadow and background box',
    'Multi-line text and all caps',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I make text readable on a busy photo?',
      'Turn on the shadow, add a dark outline, or put a semi-transparent box behind the text.',
    ],
    [
      'Which fonts can I use?',
      'Sans, serif, mono, an Impact style, handwritten and rounded. They use your device’s fonts, so they can look slightly different on another computer.',
    ],
    [
      'Can I add more than one text?',
      'Yes. Press T, or open Add › Text, for each one; every text layer has its own text and position.',
    ],
    [
      'Are my photos uploaded?',
      'No. The text is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['meme-generator', 'watermark', 'date-stamp'],
};
