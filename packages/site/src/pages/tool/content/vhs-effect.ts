import type { ToolPageContent } from '../../../shared/lib/seo';

export const vhsEffect: ToolPageContent = {
  title: 'Make a photo look like a VHS tape',
  description:
    'Turn a photo into a frame from a VHS tape: faded color, color bleed, scan lines, noise and a PLAY label you can change. Free in your browser, with no uploads.',
  intro:
    'Open a photo to get the VHS look right away. Change the color bleed, scan lines and noise, and retype or move the label.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Adjust the label, color bleed, scan lines and noise.',
    'Download the VHS frame.',
  ],
  features: [
    'Faded tape color and soft focus',
    'Color bleed and scan lines',
    'Colored noise',
    'On-screen label you can retype and move',
  ],
  faq: [
    [
      'What makes a photo look like VHS?',
      'Washed-out color, slightly soft detail, color that bleeds sideways, horizontal scan lines and noise, plus an on-screen label.',
    ],
    [
      'Can I change or remove the PLAY label?',
      'Yes. The label is a text layer of its own: type any text, such as REC or a time, drag it anywhere, or bypass it in Steps to hide it.',
    ],
    [
      'How is this different from the glitch effect?',
      'VHS is a full retro tape look with faded color and noise. Glitch Effect only adds the digital damage.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is turned into a VHS frame in your browser and never leaves your device.',
    ],
  ],
  related: ['glitch-effect', 'y2k-digicam', 'date-stamp'],
};
