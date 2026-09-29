import type { ToolPageContent } from '@/src/shared/lib/seo';

export const mirrorEffect: ToolPageContent = {
  title: 'Mirror a photo for a symmetrical image',
  description:
    'Make a photo symmetrical by reflecting one half onto the other, or one quarter into all four corners like a kaleidoscope. Free in your browser, no uploads.',
  intro:
    'Choose which half to keep, and it is reflected onto the other side. Top left into all four makes a four-way kaleidoscope.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose which half or quarter to reflect.',
    'Download the symmetrical photo.',
  ],
  features: [
    'Left, right, top or bottom half',
    'Four-way kaleidoscope',
    'Reflects exactly at the center',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I make a face symmetrical?',
      'Center the face first with Crop Image, then reflect the left or right half. Small head tilts show more, so use a straight-on photo.',
    ],
    [
      'How is this different from flipping?',
      'Flipping mirrors the whole photo. The mirror effect keeps one half and reflects it onto the other, so both sides match.',
    ],
    [
      'What is the four-way option?',
      'It takes the top left quarter and reflects it into all four corners, like a kaleidoscope.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is mirrored in your browser and never leaves your device.',
    ],
  ],
  related: ['flip-image', 'crop-image', 'rotate-image'],
};
