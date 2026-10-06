import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
import { tools } from '@photo/engine-tools';
import type { PageMetadata } from '../../../shared/lib/metadata';
import {
  breadcrumbSchema,
  itemListSchema,
  jsonLdGraph,
  organizationSchema,
  pageMetadata,
  TOOLS_PATH,
  toolPath,
} from '../../../shared/lib/seo';

export function toolsIndexMetadata(
  locale: Locale = DEFAULT_LOCALE,
): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    title: t('Free photo tools'),
    description: t(
      'Every Toollyst Photo tool in one place: compress, resize, crop, convert, rotate and more. Free, in your browser, and your photos are never uploaded.',
    ),
    path: TOOLS_PATH,
    locale,
  });
}

export function toolsIndexJsonLd(locale: Locale = DEFAULT_LOCALE) {
  const t = translatorFor(locale);
  return jsonLdGraph([
    organizationSchema(),
    itemListSchema(
      tools.map((tool) => ({ name: t(tool.name), path: toolPath(tool) })),
      locale,
    ),
    breadcrumbSchema(
      [
        { name: t('Home'), path: '/' },
        { name: t('Tools'), path: TOOLS_PATH },
      ],
      locale,
    ),
  ]);
}
