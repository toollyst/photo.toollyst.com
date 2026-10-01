import { siteConfig } from '../../../shared/config/site';
import { pageMetadata } from '../../../shared/lib/seo';

export const homeMetadata = pageMetadata({
  // Named for what people search, not for the brand.
  title: `Free Online Photo Editor, No Uploads · ${siteConfig.name}`,
  description:
    'Free online photo editor that runs in your browser. Resize, crop, compress and convert, add filters, text, frames or a collage, then download. No uploads.',
  path: '/',
  absoluteTitle: true,
});

export const HOME_STEPS = [
  'Open a photo. Drop it here, paste it, or choose a file.',
  'Add tools in the order you want. Drag them to reorder and the output updates on its own.',
  'Download the output, or any step along the way.',
] as const;

export const HOME_FAQ = [
  [
    'Are my photos uploaded?',
    'No. Everything runs in your browser, so photos never leave your device.',
  ],
  [
    'Where is my history kept?',
    'Only in this browser, in its private file storage (OPFS), and only if you turn history on. It isn’t synced to other devices, and clearing site data removes it.',
  ],
  [
    'Can I change a step later?',
    'Yes. Select any step to change its settings, bypass it, or drag it to a new position. ⌘Z undoes.',
  ],
  ['Is it free?', 'Yes. Toollyst Photo is supported by ads.'],
] as const;
