'use client';

import type { Locale } from '@photo/editor/i18n';
import { useEffect } from 'react';

/**
 * The tab's title in the language the address set (`notFoundLocaleScript`):
 * the one document's <title> is English, and React owns it until hydrated.
 */
export function NotFoundTitle({ titles }: { titles: Record<Locale, string> }) {
  useEffect(() => {
    const title = titles[document.documentElement.lang as Locale];
    if (title) document.title = title;
  }, [titles]);
  return null;
}
