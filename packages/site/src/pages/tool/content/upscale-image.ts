import type { ToolPageContent } from '../../../shared/lib/seo';

export const upscaleImage: ToolPageContent = {
  title: 'Upscale an image with AI',
  description:
    'Upscale a small or low-resolution photo 2× or 4× with AI that runs in your browser. Get real detail for printing instead of blur. Free, with no uploads.',
  intro:
    'Open a photo and choose 2× or 4×. An AI model draws the photo again at the larger size, with sharp edges and texture instead of the blur of plain enlarging.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose 2× or 4×. The AI model downloads the first time.',
    'Wait while it upscales, then download the larger photo.',
  ],
  features: [
    '2× and 4× upscaling with Real-ESRGAN models',
    'Sharp edges and texture, with JPEG blocks and noise cleaned up',
    'Runs on your device, faster in browsers with WebGPU',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How large can I print my photo?',
      'For a sharp print you want about 300 pixels per inch. An A4 page (21×29.7 cm) needs about 2480×3508 pixels and a 4×6 inch print 1200×1800. Divide your photo’s pixels by 300 to get the inches it prints sharply at; 2× doubles that.',
    ],
    [
      'Should I choose 2× or 4×?',
      '2× when the photo is a bit too small: it keeps skin and textures the most natural. 4× for very small photos, such as a thumbnail or an old web image.',
    ],
    [
      'How is upscaling different from resizing a photo bigger?',
      'Resizing spreads the same pixels over a larger image, so it looks soft. The AI model draws new pixels that fit the edges and textures it sees, so the larger photo stays sharp.',
    ],
    [
      'How long does upscaling take?',
      'A photo of about one megapixel takes around 10 seconds at 2× in a browser with WebGPU, such as a recent Chrome or Edge, and a minute or more without it. 4× takes longer.',
    ],
    [
      'Are my photos uploaded?',
      'No. The AI runs in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['resize-image', 'sharpen-image', 'crop-image'],
};
