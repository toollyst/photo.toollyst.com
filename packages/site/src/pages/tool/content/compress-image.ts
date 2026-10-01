import type { ToolPageContent } from '../../../shared/lib/seo';

export const compressImage: ToolPageContent = {
  title: 'Compress an image',
  description:
    'Compress JPEG, PNG and WebP images for free in your browser. Pick the quality, see the new file size before you download, and keep your photos private.',
  intro:
    'Open a photo, lower the quality until the file is small enough, and download it. Compression runs on your device, so the photo is never uploaded.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Lower the quality until the file size is right. Switch to JPEG or WebP for smaller files.',
    'Compare it with the original, then download the compressed photo.',
  ],
  features: [
    'Quality slider with the new file size shown as you go',
    'Keep the original format, or save as JPEG or WebP',
    'Side-by-side compare with the original',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How much smaller will my photo get?',
      'It depends on the photo, but a quality around 70–80% usually cuts a camera JPEG by half or more with no visible difference. The new size shows before you download.',
    ],
    [
      'Why is my PNG still large?',
      'PNG keeps every pixel exactly, so lowering quality does little. Save it as JPEG or WebP instead, which usually makes it several times smaller.',
    ],
    [
      'Is WebP better than JPEG?',
      'WebP is usually 25–35% smaller than JPEG at the same quality and works in all modern browsers. Use JPEG when a site or app doesn’t accept WebP.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-to-size', 'resize-image', 'convert-image'],
};
