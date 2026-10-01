import type { ToolPageContent } from '../../../shared/lib/seo';

export const jpgToWebp: ToolPageContent = {
  title: 'Convert JPG to WebP',
  description:
    'Convert JPG photos to WebP to shrink them for websites while they look the same, with quality control. Free in your browser, and your photos stay private.',
  intro:
    'Open a JPG, choose the quality and download a WebP. At 80–85% it is usually noticeably smaller than the original.',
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
      'Around 80% is a good balance for web photos. The default is 90%, which favors quality over size.',
    ],
    [
      'Why is my WebP not smaller than the JPG?',
      'The JPG was probably compressed already. Lower the quality to around 80%, and the WebP should come out smaller.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is converted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['png-to-webp', 'compress-image', 'webp-to-jpg'],
};
