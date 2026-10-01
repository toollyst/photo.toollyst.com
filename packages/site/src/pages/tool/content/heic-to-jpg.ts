import type { ToolPageContent } from '../../../shared/lib/seo';

export const heicToJpg: ToolPageContent = {
  title: 'Convert HEIC to JPG',
  description:
    'Convert iPhone HEIC photos to JPG in your browser, one photo or many at once. Pick the quality and download JPGs that open anywhere. Nothing is uploaded.',
  intro:
    'Open your HEIC photos and download them as JPG. Each photo is converted on your device, so it works for private photos too.',
  steps: [
    'Open your HEIC photos. Drop them here, paste them, or choose files.',
    'Choose the JPG quality.',
    'Download each JPG, or all of them in one ZIP.',
  ],
  features: [
    'HEIC and HEIF photos from iPhone and iPad',
    'Several photos at once',
    'Quality control',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What is a HEIC file?',
      'HEIC is the format iPhones use to save photos. It keeps files small, but Windows, many Android phones and many websites can’t open it.',
    ],
    [
      'Can I convert several HEIC photos at once?',
      'Yes. Open them together on this page and each one becomes a JPG. Download all in the Photos window saves them in one ZIP.',
    ],
    [
      'Does converting HEIC to JPG lower the quality?',
      'Barely. At 90% quality the JPG is very hard to tell apart from the HEIC, though the file is usually larger.',
    ],
    [
      'Why does the first HEIC photo take a moment?',
      'Most browsers can’t read HEIC, so the converter is downloaded the first time you open one. Later photos convert faster.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is converted in your browser, and it never leaves your device.',
    ],
  ],
  related: ['convert-image', 'compress-image', 'resize-image'],
};
