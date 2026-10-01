import type { ToolPageContent } from '../../../shared/lib/seo';

export const glitchEffect: ToolPageContent = {
  title: 'Add a glitch effect to a photo',
  description:
    'Break a photo up like a corrupted screen: red and blue pulled apart, torn slices and scan lines. Change the pattern with one number. Free, no uploads.',
  intro:
    'Set how far the colors split, how many slices tear sideways and how strong the scan lines are. Change Variation for a different tear pattern.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the color split, torn slices and scan lines.',
    'Download the glitched photo.',
  ],
  features: [
    'RGB color split',
    'Torn horizontal slices',
    'Scan lines',
    'Repeatable patterns from a number',
  ],
  faq: [
    [
      'What is an RGB split?',
      'The red and blue parts of the picture slide apart, which makes edges fringe in color like a broken screen or cheap lens.',
    ],
    [
      'Why does the glitch look the same every time?',
      'The tears come from the Variation number, so edits never shuffle them. Change the number for a new pattern.',
    ],
    [
      'How do I make it subtle?',
      'Keep the color split under 0.5% and use few slices, or lower the scan lines.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is glitched in your browser and never leaves your device.',
    ],
  ],
  related: ['vhs-effect', 'pixel-art', 'invert-colors'],
};
