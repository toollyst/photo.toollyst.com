import type { ToolPageContent } from '../../../shared/lib/seo';

export const hslColorMixer: ToolPageContent = {
  title: 'Change one color in a photo',
  description:
    'Adjust the hue, saturation and luminance of each color on its own: deepen a blue sky, tone down yellow grass or brighten skin. Free and private, no uploads.',
  intro:
    'Pick Hue, Saturation or Luminance, then move the slider for the color you want to change. Only that color moves, and the rest of the photo stays as it was.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose Hue, Saturation or Luminance, and move the slider for one color.',
    'Compare it with the original, then download.',
  ],
  features: [
    'Eight colors: red, orange, yellow, green, aqua, blue, purple and magenta',
    'Hue, saturation and luminance for each',
    'Smooth blending between neighbouring colors',
    'Grays and whites stay neutral',
  ],
  faq: [
    [
      'How do I make the sky bluer?',
      'Choose Saturation and raise Blue, then choose Luminance and lower Blue a little. Aqua helps when the sky leans toward cyan.',
    ],
    [
      'How do I make green grass look less yellow?',
      'Choose Hue and move Yellow to the right, toward green. Lowering Yellow saturation helps too.',
    ],
    [
      'How do I make only one color stand out?',
      'Choose Saturation and lower every color except the one you want to keep. At −100 a color turns gray.',
    ],
    [
      'Are my photos uploaded?',
      'No. The colors are changed in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['change-hue', 'adjust-colors', 'highlights-shadows'],
};
