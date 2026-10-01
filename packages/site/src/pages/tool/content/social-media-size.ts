import type { ToolPageContent } from '../../../shared/lib/seo';

export const socialMediaSize: ToolPageContent = {
  title: 'Resize a photo for social media',
  description:
    'Resize a photo to the exact size for Instagram, TikTok, YouTube, X, Facebook, LinkedIn and Pinterest. Crop to fill or keep it whole. Free, no uploads.',
  intro:
    'Pick the platform and format, and the photo is sized to its exact pixels. Crop to fill the frame, or keep the whole photo with padding.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick a size, such as Instagram portrait or YouTube thumbnail, and choose crop or padding.',
    'Drag the frame to choose what stays in, then download.',
  ],
  features: [
    'Instagram square 1080×1080, portrait 1080×1350, landscape 1080×566',
    'Story or Reel (Instagram, TikTok) 1080×1920',
    'YouTube thumbnail 1280×720 and banner 2560×1440',
    'X post 1600×900 and header 1500×500',
    'Facebook post 1200×630 and cover 851×315',
    'LinkedIn post 1200×627 and banner 1584×396, Pinterest pin 1000×1500',
  ],
  faq: [
    [
      'What size is an Instagram post?',
      'A square post is 1080×1080, a portrait post is 1080×1350 (4:5), and a landscape post is 1080×566.',
    ],
    [
      'What size is a Story, Reel or TikTok?',
      '1080×1920, a 9:16 ratio. Keep text and faces away from the top and bottom edges, where buttons cover them.',
    ],
    ['What size is a YouTube thumbnail?', '1280×720, a 16:9 ratio.'],
    [
      'How do I post a photo without it being cropped?',
      'Choose “Fit with padding”. The whole photo fits inside the size and the rest is filled with a color you pick.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is resized in your browser and never leaves your device.',
    ],
  ],
  related: ['no-crop', 'crop-image', 'resize-image'],
};
