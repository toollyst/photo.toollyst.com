import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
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
