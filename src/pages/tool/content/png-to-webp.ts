import type { ToolPageContent } from '@/src/shared/lib/seo';

export const pngToWebp: ToolPageContent = {
  title: 'Convert PNG to WebP',
  description:
    'Convert PNG images to WebP to cut the file size sharply while keeping transparency. Great for websites and apps. Free in your browser, with no uploads.',
  intro:
    'Open a PNG, set the quality and download a WebP. Transparency is kept and the file is usually far smaller.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose the quality.',
    'Download the result.',
  ],
  features: [
    'Keeps transparency',
    'Much smaller than PNG',
    'Quality control',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Does PNG to WebP keep transparency?',
      'Yes. WebP supports transparency, so transparent areas stay transparent.',
    ],
    [
      'How much smaller will it be?',
      'Photos saved as PNG often shrink by 70% or more; simple graphics shrink less.',
    ],
    [
      'Does saving WebP work in every browser?',
      'Saving WebP needs a browser that can encode it, such as Chrome, Edge or Firefox. If yours can’t, the image is saved as PNG and you’re told so.',
    ],
    [
      'Are my photos uploaded?',
      'No. Everything happens in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['jpg-to-webp', 'png-to-jpg', 'compress-image'],
};
