'use client';

import { DEFAULT_LOCALE, isLocale, type Locale } from '@photo/editor/i18n';
import { useLayoutEffect, useState } from 'react';

/**
 * The page's <title>, in the language the address set
 * (`notFoundLocaleScript`). The page writes it, not the route's metadata:
 * React doesn't hydrate a hoisted <title> but takes the document's first one
 * and writes its own text into it, so any title set before it ran is lost.
 * The static HTML says the default language, the <head> script the
 * address's, and once React owns the title it says the address's again,
 * before the first paint after hydrating.
 */
export function NotFoundTitle({ titles }: { titles: Record<Locale, string> }) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  useLayoutEffect(() => {
    const { lang } = document.documentElement;
    if (isLocale(lang)) setLocale(lang);
  }, []);
  return <title>{titles[locale]}</title>;
}
