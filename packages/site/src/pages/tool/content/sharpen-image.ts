import type { ToolPageContent } from '../../../shared/lib/seo';

export const sharpenImage: ToolPageContent = {
  title: 'Sharpen a blurry photo',
  description:
    'Sharpen soft or slightly blurry photos online with an unsharp mask. Set the amount, radius and threshold, and compare before and after. Free, no uploads.',
  intro:
    'Raise the amount until the edges look crisp. A small radius brings out fine detail, and the threshold keeps skin and sky smooth.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the amount, then fine-tune the radius and threshold.',
    'Download the result.',
  ],
  features: [
    'Unsharp mask with amount, radius and threshold',
    'Before and after comparison',
    'Leaves smooth areas clean',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Can sharpening fix an out-of-focus photo?',
      'It helps with slight softness, but it can’t recover detail that was never captured. Badly blurred photos stay blurry.',
    ],
    [
      'What settings should I start with?',
      '80% and a 1 px radius. For large photos try 1.5–2 px, and lower the amount if edges get halos.',
    ],
    [
      'Should I sharpen before or after resizing?',
      'After. Resizing softens a photo, so sharpen as the last step before you download.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is sharpened in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['adjust-colors', 'resize-image', 'compress-image'],
};
