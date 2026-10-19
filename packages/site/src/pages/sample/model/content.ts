import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';

import {
  finalImage,
  SAMPLES,
  type Sample,
  samplePath,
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
    title: t('{title}, made by Claude', { title: t(sample.title) }),
    description: t(
      'Watch every step Claude took in Toollyst Photo for Mac to make it: “{request}”',
      { request: t(sample.request) },
    ),
    path: samplePath(sample),
    locale,
    image: finalImage(sample),
  });
}
