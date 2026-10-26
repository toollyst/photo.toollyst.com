import { LOCALES, type Locale, msg, translatorFor } from '@photo/editor/i18n';

// Next marks the 404 page noindex on its own. The route gives it no title:
// the page writes its own, in the address's language (ui/not-found-title).
const TITLE = msg('Page not found');

/** The page's title in every language. */
export const notFoundTitles = () =>
  Object.fromEntries(
    LOCALES.map((locale) => [locale, translatorFor(locale)(TITLE)]),
  ) as Record<Locale, string>;
