import {
  DEFAULT_LOCALE,
  type Locale,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { siteConfig } from '../../../shared/config/site';
import type { PageMetadata } from '../../../shared/lib/metadata';
import { pageMetadata } from '../../../shared/lib/seo';

export function homeMetadata(locale: Locale = DEFAULT_LOCALE): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    // Named for what people search, not for the brand.
    title: `${t('Free Online Photo Editor, No Uploads')} · ${siteConfig.name}`,
    description: t(
      'Free online photo editor that runs in your browser. Resize, crop, compress and convert, add filters, text, frames or a collage, then download. No uploads.',
    ),
    path: '/',
    locale,
    absoluteTitle: true,
  });
}

export const homeSteps = (t: Translate): string[] => [
  t('Open a photo. Drop it here, paste it, or choose a file.'),
  t(
    'Add tools in the order you want. Drag them to reorder and the output updates on its own.',
  ),
  t('Download the output, or any step along the way.'),
];

export const homeFaq = (t: Translate): [question: string, answer: string][] => [
  [
    t('Are my photos uploaded?'),
    t(
      'No. Everything runs in your browser, so photos never leave your device.',
    ),
  ],
  [
    t('Where is my history kept?'),
    t(
      'Only in this browser, in its private file storage (OPFS), and only if you turn history on. It isn’t synced to other devices, and clearing site data removes it.',
    ),
  ],
  [
    t('Can I change a step later?'),
    t(
      'Yes. Select any step to change its settings, bypass it, or drag it to a new position. ⌘Z undoes.',
    ),
  ],
  [t('Is it free?'), t('Yes. Toollyst Photo is supported by ads.')],
];
