import type { ToolPageContent } from '../../../shared/lib/seo';

export const circleCrop: ToolPageContent = {
  title: 'Crop an image into a circle',
  description:
    'Crop a photo into a circle for a profile picture or avatar. Drag the frame to pick the face, keep the outside transparent, and download. Free, no uploads.',
  intro:
    'Drag the circle over the face or subject and download. The outside stays transparent, ready for a profile picture.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Drag the frame so the face or subject sits in the circle.',
    'Download the circle photo.',
  ],
  features: [
    'Drag the frame right on the photo',
    'Transparent outside, saved as PNG',
    'Or fill the outside with any color',
    'Good for profile pictures, avatars and stickers',
  ],
  faq: [
    [
      'How do I make a round profile picture?',
      'Open the photo, drag the frame over your face, and download. Most sites crop profile pictures to a circle anyway, so this shows you exactly what will be seen.',
    ],
    [
      'Why is the circle photo a PNG?',
      'The area outside the circle is transparent, and only formats like PNG can store that. Pick an outside color if you need a JPEG.',
    ],
    [
      'How do I make it a specific size, like 400×400?',
      'Add Resize Image after this step and set an exact size. Steps can be stacked in any order.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is cropped in your browser and never leaves your device.',
    ],
  ],
  related: ['crop-image', 'round-corners', 'resize-image'],
};
