import type { ToolPageContent } from '../../../shared/lib/seo';

export const whiteBalance: ToolPageContent = {
  title: 'Fix the white balance of a photo',
  description:
    'Remove a yellow, blue or pink color cast: put the frame on something that should be white or grey and the photo turns neutral. Free, with no uploads.',
  intro:
    'Open a photo and drag the frame onto something that should be white or grey, like a white background, a wall or a shirt. That part turns neutral at its own brightness, and the rest of the photo loses the same cast.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Drag the frame onto a part that should be white or grey.',
    'Lower the strength if you want some of the warmth back, then download.',
  ],
  features: [
    'Picks the white from the frame you place',
    'Keeps the brightness of the photo',
    'Corrected in linear light, as a camera would',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What does white balance do?',
      'It removes the color the light gave a photo. Indoor bulbs make photos yellow or orange, shade and screens make them blue; white balance makes white things white again and every other color shifts with them.',
    ],
    [
      'Why is the white background of my product photo pink or blue?',
      'The camera guessed the light wrong. Put the frame on the background: it turns neutral white or grey, and the product gets its true color back at the same time.',
    ],
    [
      'What should I put the frame on?',
      'Anything that is white or grey in real life and not blown out: a white wall, paper, a grey card, a white shirt. The lightest part inside the frame is read as the white, so the frame can be loose; pure white highlights carry no color and are left out.',
    ],
    [
      'What happens if the frame covers the whole photo?',
      'The lightest part of the whole photo is made neutral. That works when the lightest thing should be white, like a white background or a shirt. When it is a colored thing, like a yellow wall or a bright sky, move the frame onto a white or grey part.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is corrected in your browser, and it never leaves your device.',
    ],
  ],
  related: ['match-color', 'auto-enhance', 'adjust-colors'],
};
