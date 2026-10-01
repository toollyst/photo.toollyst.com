import type { ToolPageContent } from '../../../shared/lib/seo';

export const autoEnhance: ToolPageContent = {
  title: 'Auto enhance a photo',
  description:
    'Fix a flat, hazy or tinted photo in one step: tones are stretched, color casts removed and detail sharpened. Fine-tune each part. Free, with no uploads.',
  intro:
    'Open a photo and it is enhanced right away: the darkest and brightest tones are set from the photo itself, color casts are balanced, and detail is sharpened a little.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Check the result, and turn off Fix color cast if the photo’s tint was on purpose.',
    'Download the enhanced photo.',
  ],
  features: [
    'Automatic black and white points',
    'Removes yellow, blue or green casts',
    'Midtone, vibrance and sharpening controls',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What does auto enhance change?',
      'It sets the black and white points from the photo’s own tones, balances red, green and blue, adds a little vibrance and sharpens slightly.',
    ],
    [
      'Why did my sunset lose its orange glow?',
      'Fix color cast treats strong tints as a cast. Turn it off to keep the warm light and only stretch the tones.',
    ],
    [
      'Can I make it stronger or gentler?',
      'Raise Contrast to let more of the darkest and brightest pixels turn pure black and white. Strength sets how much of the tone and color fix is mixed in.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is enhanced in your browser and never leaves your device.',
    ],
  ],
  related: ['adjust-colors', 'sharpen-image', 'photo-filters'],
};
