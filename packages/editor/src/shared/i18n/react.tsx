'use client';

import { createContext, Fragment, type ReactNode, useContext } from 'react';

import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  type Translate,
  translatorFor,
} from './i18n';

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** The language of everything inside. English without one. */
export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export const useLocale = (): Locale => useContext(LocaleContext);

/** `const t = useT()`, then `t('Download')` or `t('{count} photos', { count })`. */
export const useT = (): Translate => translatorFor(useContext(LocaleContext));

/** Addresses in the reader's language: `path('/tools')`. */
export function useLocalePath(): (path: string) => string {
  const locale = useContext(LocaleContext);
  return (path) => localePath(locale, path);
}

/**
 * A translated text with elements in its `{name}` places:
 * `rich(t('Press {key} to search'), { key: <Kbd>⌘K</Kbd> })`.
 */
export function rich(text: string, parts: Record<string, ReactNode>) {
  return text.split(/\{(\w+)\}/g).map((piece, index) => {
    const key = `${index}`;
    return (
      <Fragment key={key}>
        {index % 2 && piece in parts ? parts[piece] : piece}
      </Fragment>
    );
  });
}
