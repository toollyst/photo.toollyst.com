import type { ToolPageContent } from '../../../shared/lib/seo';

export const applyLut: ToolPageContent = {
  title: 'Apply a LUT to a photo',
  description:
    'Load a .cube LUT file and color grade a photo with it, then set the strength. 3D and 1D LUTs work. Free, in your browser, no uploads, no sign-up.',
  intro:
    'Open a photo, load a .cube LUT file, and the photo takes on its color grade right away. Lower the strength to blend the look with the original colors.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Press "Load a .cube file" and pick the LUT.',
    'Set the strength, then download. The same LUT works on every open photo.',
  ],
  features: [
    '3D and 1D .cube LUTs, with DOMAIN_MIN and DOMAIN_MAX',
    'Strength from 0 to 100% to blend with the original',
    'The LUT is read in your browser and saved with the steps',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What is a LUT?',
      'A LUT (lookup table) is a file that maps every color to a new one. Video and photo apps export color grades as .cube LUTs so the same look can go on other footage and photos.',
    ],
    [
      'Which LUT files can I use?',
      'Text .cube files, 3D up to 129 points per side or 1D. LUTs from Premiere Pro, DaVinci Resolve, Final Cut Pro and most LUT packs are .cube files.',
    ],
    [
      'Is the LUT applied exactly?',
      'Nearly. Big tables are resampled to 17 points per side, a common LUT size, so the step stays small. Colors between the points are blended smoothly.',
    ],
    [
      'How do I make the LUT look weaker?',
      'Lower the strength. At 50% the photo is halfway between its own colors and the LUT’s.',
    ],
    [
      'Are my photos uploaded?',
      'No. The LUT file and the photo are both read in your browser, and neither leaves your device.',
    ],
  ],
  related: ['tone-curve', 'photo-filters', 'hsl-color-mixer'],
};
