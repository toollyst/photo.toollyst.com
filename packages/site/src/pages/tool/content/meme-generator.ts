import type { ToolPageContent } from '../../../shared/lib/seo';

export const memeGenerator: ToolPageContent = {
  title: 'Make a meme from a photo',
  description:
    'Make a classic meme online: bold white top and bottom text with a black outline, on any photo. Change the size and color. Free, no watermark, no uploads.',
  intro:
    'Type the top and bottom text and download. The text is in the classic meme style: bold, white and all caps with a black outline.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Type the top and bottom text.',
    'Download the result.',
  ],
  features: [
    'Top and bottom text',
    'Classic outlined meme style',
    'Text size and color',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What font do memes use?',
      'Classic memes use Impact, white with a black outline. This uses Impact where your device has it and a similar bold font where it doesn’t.',
    ],
    [
      'Can I leave the top or bottom empty?',
      'Yes. Clear either field and only the other text is drawn.',
    ],
    [
      'Will my meme have a watermark?',
      'No. Nothing is added except your text.',
    ],
    [
      'Are my photos uploaded?',
      'No. The meme is made in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['add-text', 'crop-image', 'compress-image'],
};
