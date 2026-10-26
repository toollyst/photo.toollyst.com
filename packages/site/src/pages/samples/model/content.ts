import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';

import { siteConfig } from '../../../shared/config/site';
import type { PageMetadata } from '../../../shared/lib/metadata';
import { pageMetadata } from '../../../shared/lib/seo';

/** Every sample, to pick one and replay it. */
export const SAMPLES_PATH = '/samples';

/** The sample shown big at first: the same in the HTML and after. */
export const FIRST_SAMPLE = 'eiffel-crowd';

export function samplesMetadata(locale: Locale = DEFAULT_LOCALE): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    title: `${t('Samples made by AI')} · ${siteConfig.name}`,
    description: t(
      'Photos, designs and sets of photos an AI made in Toollyst Photo, every step recorded. Pick one to replay it.',
    ),
    path: SAMPLES_PATH,
    locale,
    absoluteTitle: true,
  });
}
