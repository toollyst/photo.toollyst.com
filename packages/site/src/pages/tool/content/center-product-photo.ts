import type { ToolPageContent } from '../../../shared/lib/seo';

export const centerProductPhoto: ToolPageContent = {
  title: 'Center a product photo with an even margin',
  description:
    'Center a product in a square photo with the same margin on every side, sized for Amazon, Etsy or Naver Smartstore. AI finds the product in your browser.',
  intro:
    'Open a product photo and the product is centred in a square with a 7.5% margin on every side, so it fills 85% of the image, as Amazon asks. Pick a marketplace size, another ratio or a bigger margin, then download.',
  steps: [
    'Open a product photo. Drop it here, paste it, or choose a file.',
    'Pick a marketplace size or a ratio, and the margin.',
    'Download the framed photo.',
  ],
  features: [
    'Finds the product with AI and puts it in the middle',
    'Square, 4:5, 3:4, the photo’s own shape or any ratio',
    'Amazon 2000×2000, Etsy 2667×2000 and Naver Smartstore 1000×1000',
    'Shoes and bottles can stand on the bottom margin',
    'Runs on your device, with no uploads, no sign-up and no watermark',
  ],
  faq: [
    [
      'How do I center a product in a photo?',
      'Open the photo here. The AI finds the product, then crops or extends the picture so the product sits in the middle with the same margin on every side.',
    ],
    [
      'How much margin does Amazon want around the product?',
      'Amazon asks for the product to fill 85% of the main image, which is a 7.5% margin on each side, the default here. It also asks for a pure white background and at least 1,000 pixels on the longest side for zoom.',
    ],
    [
      'Does it make the background white?',
      'It fills the space past the edges of the photo with white, or a color you pick. To make the photo’s own background white, add Change Background Color after it.',
    ],
    [
      'Will all my product photos line up?',
      'Yes. Each photo is framed around its own product with the same ratio and margin, so products of different sizes and places in the shot line up in your shop.',
    ],
    [
      'Are my photos uploaded?',
      'No. The product is found and centred in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['change-background-color', 'remove-background', 'no-crop'],
};
