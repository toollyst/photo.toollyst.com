import type { ToolPageContent } from '@/src/shared/lib/seo';

export const convertImage: ToolPageContent = {
  title: 'Convert images to JPG, PNG or WebP',
  description:
    'Convert PNG to JPG, JPG to PNG, WebP to JPG and more, free in your browser. Pick the quality and a background for transparent areas. Nothing is uploaded.',
  intro:
    'Choose JPEG, PNG or WebP and download the converted photo. Transparent areas get a background color when the new format has no transparency.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose the format to convert to, and the quality for JPEG or WebP.',
    'Download the converted photo.',
  ],
  features: [
    'PNG to JPG, JPG to PNG, WebP to JPG, JPG to WebP, WebP to PNG, PNG to WebP',
    'Quality control for JPEG and WebP',
    'Background color for transparent areas when saving as JPEG',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Can I convert several photos at once?',
      'Open several photos together, and each one gets its own steps. Add Convert Image to each and download them one by one.',
    ],
    [
      'What happens to transparent areas?',
      'They stay transparent in PNG and WebP. JPEG has no transparency, so they are filled with a color you pick.',
    ],
    [
      'Which format should I use?',
      'JPEG for photos that must open everywhere, PNG for graphics or transparency, and WebP for the smallest files on the web.',
    ],
    [
      'Can it open HEIC photos from an iPhone?',
      'Not yet. It opens JPEG, PNG and WebP. On an iPhone, sharing or exporting a photo usually saves it as JPEG.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is converted in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-image', 'compress-to-size', 'resize-image'],
};
