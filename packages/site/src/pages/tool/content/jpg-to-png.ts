import type { ToolPageContent } from '../../../shared/lib/seo';

export const jpgToPng: ToolPageContent = {
  title: 'Convert JPG to PNG',
  description:
    'Convert JPG photos to PNG in your browser. PNG is lossless, so later edits and saves add no more compression. Free, no sign-up, and nothing is uploaded.',
  intro:
    'Open a JPG and download it as a PNG. The pixels are kept exactly as they are, and every later save is lossless.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Nothing to set: the PNG keeps every pixel.',
    'Download the result.',
  ],
  features: [
    'Lossless PNG output',
    'Keeps every pixel of the JPG',
    'Good for editing later',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Why is the PNG bigger than my JPG?',
      'PNG stores every pixel without lossy compression, so a photo is often several times larger as PNG. That’s expected.',
    ],
    [
      'Does converting to PNG improve quality?',
      'No. It can’t bring back detail the JPG already lost, but it stops further loss when you edit and save again.',
    ],
    [
      'Does it make the background transparent?',
      'No. A JPG has no transparency, so the PNG is fully opaque. Round Corners and Circle Crop make transparent areas.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is converted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['png-to-jpg', 'convert-image', 'round-corners'],
};
