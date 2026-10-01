import type { ToolPageContent } from '../../../shared/lib/seo';

export const blurBackground: ToolPageContent = {
  title: 'Blur the background of a photo',
  description:
    'Blur the background of any photo like a portrait-mode camera. AI keeps the person or object sharp in your browser, and you set how strong the blur is. Free, no uploads.',
  intro:
    'Open a photo and everything behind the subject is blurred, while the person or object stays sharp. Adjust the blur strength until it looks natural.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the blur strength.',
    'Download the result.',
  ],
  features: [
    'Portrait-mode look for any photo',
    'Adjustable blur strength',
    'Edge sharpness for hair and soft edges',
    'Runs on your device, with no uploads, no sign-up and no watermark',
  ],
  faq: [
    [
      'How do I get a portrait-mode blur on a normal photo?',
      'Open it here. The AI finds the subject and blurs only what is behind it, which looks like a camera’s portrait mode.',
    ],
    [
      'How is this different from Blur Image?',
      'Blur Image blurs the whole photo or a frame you draw. Blur Background finds the subject for you and blurs everything else.',
    ],
    [
      'What if part of the subject gets blurred too?',
      'Raise Edge sharpness for a cleaner cut. Photos where the subject stands out clearly from the background work best.',
    ],
    [
      'Are my photos uploaded?',
      'No. The blur is made in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['remove-background', 'tilt-shift', 'blur-image'],
};
