// The engine's leaf, not its root: the site's pages say texts through this
// module, and the root would bring every layer into them (RT-51).
import {
  fillText,
  type TextVars,
  type Translate,
} from '@photo/engine/translate';

// Languages. The editor is written in English: a text is its own key, said
// through `t('Download')`, and a language is a set of the same texts in
// another language (packages/locale-ko). The page says which language it is
// (<html lang>, and the provider around it); a distribution registers the
// sets it ships, each only on that language's pages.

export const LOCALES = ['en', 'ko'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** Each language in its own words, for the place people switch. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ko: '한국어',
};

/** A language's texts by their English. */
export type Messages = Readonly<Record<string, string>>;

export type { TextVars, Translate };

const translators = new Map<Locale, Translate>([
  [DEFAULT_LOCALE, (text, vars) => fillText(text, vars)],
]);

/**
 * The key of a text said in a context: `t('Black', undefined, 'color')`
 * looks up "Black {{color}}" first, then "Black".
 */
const contextKey = (text: string, context: string): string =>
  `${text} {{${context}}}`;

/** Adds a language. Call it where the host is registered, before rendering. */
export function registerLocale(locale: Locale, messages: Messages) {
  translators.set(locale, (text, vars, context) =>
    fillText(
      (context ? messages[contextKey(text, context)] : undefined) ??
        messages[text] ??
        text,
      vars,
    ),
  );
}

/** How to say a text in a language: the same function every time. */
export function translatorFor(locale: Locale): Translate {
  const translate = translators.get(locale);
  if (!translate) throw new Error(`Locale "${locale}" was not registered.`);
  return translate;
}

export const isLocale = (value: unknown): value is Locale =>
  LOCALES.includes(value as Locale);

/** The page's language, in the browser; English where there is no page. */
export const pageLocale = (): Locale => {
  if (typeof document === 'undefined') return DEFAULT_LOCALE;
  const { lang } = document.documentElement;
  return isLocale(lang) && translators.has(lang) ? lang : DEFAULT_LOCALE;
};

/**
 * Says a text in the page's language, outside rendering: in a click handler,
 * a store action, a toast. While rendering use `useT()`, which is also right
 * in the static HTML.
 */
export const translate: Translate = (text, vars) =>
  translatorFor(pageLocale())(text, vars);

/**
 * Marks a text that is said later, where it is shown: a list of tabs or menu
 * entries keeps `msg('Tools')` and its renderer says `t(tab.label)`. Returns
 * the text as it is; the mark is how the Korean set knows the text exists.
 */
export const msg = (text: string): string => text;

/** A page's address in a language: "/tools" is "/ko/tools" in Korean. */
export function localePath(locale: Locale, path: string): string {
  if (locale === DEFAULT_LOCALE) return path;
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/** The language an address is in, and the address without it. */
export function splitLocalePath(pathname: string): {
  locale: Locale;
  path: string;
} {
  const [, first, ...rest] = pathname.split('/');
  if (first !== DEFAULT_LOCALE && isLocale(first)) {
    return { locale: first, path: `/${rest.join('/')}` };
  }
  return { locale: DEFAULT_LOCALE, path: pathname };
}
