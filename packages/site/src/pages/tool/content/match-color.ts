import type { ToolPageContent } from '../../../shared/lib/seo';

export const matchColor: ToolPageContent = {
  title: 'Match colors between photos',
  description:
    'Make a photo take the colors and light of a reference photo, so a set of shots looks consistent. White backgrounds stay white. Free, with no uploads.',
  intro:
    'Open the photo to fix and a reference photo together. The first takes the color and light of the second: its average color, contrast and saturation move to the reference’s, while white backgrounds and deep shadows stay as they are.',
  steps: [
    'Open two photos at once: first the one to change, then the reference.',
    'Set how much color and brightness to take from the reference.',
    'Download the matched photo. Add Match Color to the other photos of the set with the same reference.',
  ],
  features: [
    'Color and brightness set apart, from 0 to 100%',
    'White backgrounds and blacks neither change nor count',
    'Updates when the reference photo is edited',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How does Match Color work?',
      'It measures the average and the spread of lightness and of color in both photos, in a color space made to match how eyes see, and moves this photo’s numbers to the reference’s. It is the same idea as Match Color in Photoshop.',
    ],
    [
      'How do I make a set of product photos consistent?',
      'Pick the photo whose colors are right as the reference, then add Match Color to each of the other photos with that reference. Fix the reference first if it needs it; the others follow its edits.',
    ],
    [
      'Will the white background change color?',
      'No, while Keep whites and blacks is on. Near-white and near-black pixels are left out of the numbers and are not changed, so a white background stays white instead of taking the reference’s tint.',
    ],
    [
      'Can I match only the colors and not the brightness?',
      'Yes. Set Brightness to 0% and only the color moves. Set Color to 0% to match only the light and contrast.',
    ],
    [
      'Are my photos uploaded?',
      'No. Both photos are read and matched in your browser, and neither leaves your device.',
    ],
  ],
  related: ['white-balance', 'apply-lut', 'photo-filters'],
};
