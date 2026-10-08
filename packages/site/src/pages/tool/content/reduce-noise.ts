import type { ToolPageContent } from '../../../shared/lib/seo';

export const reduceNoise: ToolPageContent = {
  title: 'Reduce noise in a photo',
  description:
    'Remove grain from night, indoor and high-ISO photos and clean up blocky JPEGs with AI that runs in your browser. Skin and fabric keep their detail. No uploads.',
  intro:
    'Open a grainy or blocky photo and an AI model takes the noise out while keeping edges, hair and texture. Lower the strength to leave a little of the original grain.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Wait while the AI cleans the photo, tile by tile.',
    'Set the strength, then download the result.',
  ],
  features: [
    'AI noise reduction for low-light and high-ISO photos',
    'Cleans up blocky JPEG compression too',
    'Keeps the texture of skin, hair and fabric',
    'Works on JPEG, PNG and HEIC, no RAW file needed',
    'Runs on your device, with no uploads, no sign-up and no watermark',
  ],
  faq: [
    [
      'How do I remove grain from a night photo?',
      'Open the photo here and the noise is taken out automatically. If the result looks too smooth, lower Strength to keep some of the original grain.',
    ],
    [
      'Do I need a RAW file?',
      'No. It works on the JPEG, PNG or HEIC your phone or camera saved, so you can clean up photos you have already shared.',
    ],
    [
      'Can it fix blocky, over-compressed JPEGs?',
      'Yes. The same model smooths out the square blocks and ringing around edges that heavy JPEG compression leaves, though it can’t bring back detail the compression threw away.',
    ],
    [
      'How long does noise reduction take?',
      'It depends on the photo’s size, because every pixel goes through the AI model: in a browser with WebGPU on a recent laptop, about 15 seconds a megapixel, and without WebGPU a couple of minutes a megapixel. The first time, the model (about 91 MB) is downloaded and kept on your device.',
    ],
    [
      'Are my photos uploaded?',
      'No. The AI runs in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['sharpen-image', 'auto-enhance', 'highlights-shadows'],
};
