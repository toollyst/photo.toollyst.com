import type { ToolPageContent } from '../../../shared/lib/seo';

export const photoStrip: ToolPageContent = {
  title: 'Make a photo booth strip',
  description:
    'Make a photo booth strip from 3 or 4 photos online, with a colored frame and a date or caption at the bottom, like a four-cut booth print. Free, no uploads.',
  intro:
    'Open three or four photos and get a vertical photo booth strip straight away, with today’s date at the bottom. Change the frame color, photo shape and caption.',
  steps: [
    'Open all the photos you want to use. Choose several in the file picker, or drop them in together.',
    'Add Photo Booth Strip and check the order of the photos.',
    'Pick the frame color and caption, then download the strip.',
  ],
  features: [
    'Strips of 3 or 4 photos, or two strips of 4',
    '4:3, 1:1 or 3:4 photos',
    'Any frame color',
    'Caption or date under the photos',
  ],
  faq: [
    [
      'What is a four-cut photo strip?',
      'A tall print of four photos in a row with a frame and a small caption, as made by photo booths. It is popular in Korea as life four cuts.',
    ],
    [
      'Can I print two identical strips side by side?',
      'Choose 2 strips of 4 and pick the same four photos again for spots 5 to 8. Then cut the print down the middle.',
    ],
    [
      'What goes in the caption?',
      'Today’s date, to start with. The caption is a text layer of its own: type anything, such as names or a place, change its color, drag it, or bypass it for no caption.',
    ],
    [
      'Are my photos uploaded?',
      'No. The strip is made in your browser, and your photos never leave your device.',
    ],
  ],
  related: ['collage', 'polaroid-frame', 'film-effect'],
};
