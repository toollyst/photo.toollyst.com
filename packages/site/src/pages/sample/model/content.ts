import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';

import {
  finalImage,
  SAMPLES,
  type Sample,
  samplePath,
  sharesAlike,
} from '../../../entities/sample';
import type { PageMetadata } from '../../../shared/lib/metadata';
import { pageMetadata } from '../../../shared/lib/seo';

/** Every sample's id, for the routes built ahead of time. */
export const sampleIds = (): { id: string }[] =>
  SAMPLES.map((sample) => ({ id: sample.id }));

export function sampleMetadata(
  sample: Sample,
  locale: Locale = DEFAULT_LOCALE,
): PageMetadata {
  const t = translatorFor(locale);
  return pageMetadata({
    title: t('{title}, made by AI', { title: t(sample.title) }),
    description: t(
      'Watch every step the AI took in Toollyst Photo to make it: “{request}”',
      { request: t(sample.request) },
    ),
    path: samplePath(sample),
    locale,
    // A share-alike picture goes out only with its credit: the site's own.
    image: sharesAlike(sample) ? undefined : finalImage(sample),
  });
}
