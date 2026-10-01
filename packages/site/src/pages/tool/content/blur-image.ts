import type { ToolPageContent } from '../../../shared/lib/seo';

export const blurImage: ToolPageContent = {
  title: 'Blur an image',
  description:
    'Blur a whole photo or just part of it, like a face, a license plate or the background. Pick the strength and a soft edge, free in your browser. No uploads.',
  intro:
    'Set the blur strength for the whole photo, or choose Inside or Outside under Apply to and drag the frame over the part you want blurred.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the strength, or choose Inside and drag the frame over a face or plate.',
    'Download the result.',
  ],
  features: [
    'Blur everywhere, or only inside or outside a frame',
    'Rectangle or ellipse frame with a soft edge',
    'Strength that scales with the photo size',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I blur a face in a photo?',
      'Choose Inside, pick the ellipse shape and drag the frame over the face. Raise the strength until the face can’t be recognized.',
    ],
    [
      'How do I blur the background?',
      'Choose Outside and drag the frame around your subject, then add a soft edge so the change is gradual. You place the frame yourself; nothing is detected automatically.',
    ],
    [
      'Can someone undo a blur?',
      'A strong blur can’t be reversed from the image, but a light blur on text or numbers may stay readable. For sensitive details, use a strong blur or Pixelate Image.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is blurred in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['pixelate-image', 'tilt-shift', 'sharpen-image'],
};
