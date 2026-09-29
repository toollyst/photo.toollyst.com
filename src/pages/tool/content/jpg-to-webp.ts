import type { ToolPageContent } from '@/src/shared/lib/seo';

export const jpgToWebp: ToolPageContent = {
  title: 'Convert JPG to WebP',
  description:
    'Convert JPG photos to WebP to shrink them for websites while they look the same, with quality control. Free in your browser, and your photos stay private.',
  intro:
    'Open a JPG, choose the quality and download a WebP. It is usually 25–35% smaller than a JPG of the same visual quality.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose the quality.',
    'Download the result.',
  ],
  features: [
    'Smaller files for faster pages',
    'Quality control',
    'Output every current browser can show',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Is WebP better than JPG?',
      'For websites, usually yes: similar quality at a smaller size. JPG is still the safest choice for sharing and printing.',
    ],
    [
      'What quality should I use?',
      'Around 80% is a good balance for photos on a website.',
    ],
    [
      'Does saving WebP work in every browser?',
      'Saving WebP needs a browser that can encode it, such as Chrome, Edge or Firefox. If yours can’t, the photo is saved as PNG and you’re told so.',
    ],
    [
      'Are my photos uploaded?',
      'No. Everything happens in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['png-to-webp', 'compress-image', 'webp-to-jpg'],
};
