import type { ToolPageContent } from '../../../shared/lib/seo';

export const adjustColors: ToolPageContent = {
  title: 'Adjust photo brightness, contrast and color',
  description:
    'Brighten a dark photo and fix flat or off colors with exposure, contrast, saturation, vibrance and white balance sliders. Free, in your browser, no uploads.',
  intro:
    'Move the sliders to brighten a dark photo, add punch to a flat one, or fix colors that look too warm or too cool.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Adjust exposure, contrast, highlights, shadows, saturation or white balance.',
    'Compare it with the original, then download.',
  ],
  features: [
    'Exposure and brightness',
    'Contrast',
    'Highlights, shadows, whites and blacks',
    'Saturation and vibrance',
    'White balance: temperature and tint',
    'Side-by-side compare with the original',
  ],
  faq: [
    [
      'How do I brighten a dark photo?',
      'Raise exposure first. It brightens the whole photo like more light would. Then fine-tune with brightness and contrast.',
    ],
    [
      'What is the difference between saturation and vibrance?',
      'Saturation strengthens every color equally. Vibrance boosts dull colors more and leaves skin tones more natural.',
    ],
    [
      'How do I fix a photo that looks too yellow or too blue?',
      'Move temperature toward blue for a yellow photo or toward yellow for a blue one. Use tint for green or magenta casts.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is edited in your browser and never leaves your device.',
    ],
  ],
  related: ['highlights-shadows', 'rotate-flip', 'crop-image'],
};
