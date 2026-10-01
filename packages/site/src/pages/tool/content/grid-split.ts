import type { ToolPageContent } from '../../../shared/lib/seo';

export const gridSplit: ToolPageContent = {
  title: 'Split an image into a grid',
  description:
    'Cut a photo into a grid of tiles, such as a 3 × 3 Instagram profile grid, and save the tiles numbered in order, one by one or as a ZIP. Free, with no uploads.',
  intro:
    'Pick the columns, rows and tile shape, and drag the frame over the part to use. The tiles are numbered left to right, top to bottom.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the columns, rows and tile shape, and drag the frame.',
    'Download all tiles as a ZIP, tap a tile to save just that one, or use Share where your browser offers it.',
  ],
  features: [
    'Up to 10 columns and 10 rows',
    'Square, 4:5 or 3:4 tiles, or keep the photo’s shape',
    'Tiles numbered in reading order',
    'ZIP download, single tiles, or the share sheet on supported phones',
  ],
  faq: [
    [
      'In what order do I post a grid on Instagram?',
      'Post the highest number first and tile 1 last. Instagram shows the newest post at the top left, so tile 1 ends up there.',
    ],
    [
      'Which tile shape fits the Instagram profile grid?',
      'Profiles now show posts as 3:4 tiles, so choose 3:4 to keep the picture lined up across the grid.',
    ],
    [
      'Can I split an image without cropping it?',
      'Yes. Choose Keep shape and the whole photo is cut into equal tiles.',
    ],
    [
      'Are my photos uploaded?',
      'No. The tiles are cut in your browser, and your photo never leaves your device.',
    ],
  ],
  related: ['carousel-splitter', 'crop-image', 'social-media-size'],
};
