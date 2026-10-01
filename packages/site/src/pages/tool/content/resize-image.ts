import type { ToolPageContent } from '../../../shared/lib/seo';

export const resizeImage: ToolPageContent = {
  title: 'Resize an image',
  description:
    'Resize a photo by pixels or percentage for free, right in your browser. Keep its shape or fit it to an exact width and height. Nothing is uploaded.',
  intro:
    'Set a new width, height or percentage and download the resized photo. The aspect ratio stays the same unless you ask for an exact size.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose how to resize: by percentage, width, height, longest side, or an exact size.',
    'Download the resized photo.',
  ],
  features: [
    'Resize by percentage, width, height or longest side',
    'Fit into an exact size with padding, or stretch to fill',
    'Keeps the aspect ratio by default',
    'Won’t enlarge small photos unless you allow it',
  ],
  faq: [
    [
      'How do I resize without changing the shape?',
      'Set only the width, the height, or the longest side. The other side follows so the photo keeps its proportions.',
    ],
    [
      'How do I make a photo an exact size, like 1080×1080?',
      'Choose the exact size mode and enter both numbers. To avoid stretching, fit it inside with padding, or crop it to the same ratio first.',
    ],
    [
      'Does resizing lower the quality?',
      'Making a photo smaller keeps it sharp. Making it bigger than the original can look soft, so enlarging is off by default.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is resized in your browser and never leaves your device.',
    ],
  ],
  related: ['crop-image', 'social-media-size', 'compress-image'],
};
