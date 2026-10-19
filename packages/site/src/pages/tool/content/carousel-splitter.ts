import type { ToolPageContent } from '../../../shared/lib/seo';

export const carouselSplitter: ToolPageContent = {
  title: 'Split a panorama into Instagram carousel slides',
  description:
    'Cut a panorama or wide photo into 2 to 10 equal slides for a seamless Instagram carousel, saved as one ZIP of numbered files. Free in your browser, no uploads.',
  intro:
    'Open a wide photo, pick how many slides and their shape, and drag the frame. Each slide is saved as its own image, numbered in order, so the carousel reads as one picture.',
  steps: [
    'Open a wide photo. Drop it here, paste it, or choose a file.',
    'Pick the number of slides and their shape, and drag the frame over the part to use.',
    'Download the slides: one ZIP, every slide numbered in posting order.',
  ],
  features: [
    '2 to 10 slides',
    '4:5, 1:1 or 3:4 slides',
    'Numbered files in posting order',
    'Every slide in one ZIP download',
  ],
  faq: [
    [
      'How do I make a seamless Instagram carousel?',
      'Split one wide photo into equal slides here, then post the slides in number order as one carousel. Swiping moves across the picture without a break.',
    ],
    [
      'Which slide shape should I use?',
      '4:5 takes up the most room in the feed. 1:1 is the classic square. Every slide in a carousel gets the shape of the first one, so keep them all the same.',
    ],
    [
      'How do I get the slides onto my phone?',
      'Download the ZIP, open it in your phone’s Files app to unzip it, and save the slides to your photos.',
    ],
    [
      'Are my photos uploaded?',
      'No. The slides are cut in your browser, and your photo never leaves your device.',
    ],
  ],
  related: ['grid-split', 'social-media-size', 'crop-image'],
};
