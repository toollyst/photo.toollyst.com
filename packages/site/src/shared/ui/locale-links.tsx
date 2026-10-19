import {
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';

/**
 * The page in the other languages, as plain links at its end. Real `<a>`s,
 * not the host's link: another language is another document (its own
 * `<html lang>`), so the browser loads it.
 */
export function LocaleLinks({
  locale,
  path,
}: {
  locale: Locale;
  /** The page's path without the language, e.g. "/desktop". */
  path: string;
}) {
  const t = translatorFor(locale);
  return (
    <nav
      aria-label={t('Language')}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"
    >
      {LOCALES.map((other) =>
        other === locale ? (
          <span
            key={other}
            aria-current="true"
            className="font-medium whitespace-nowrap text-foreground"
          >
            {LOCALE_NAMES[other]}
          </span>
        ) : (
          <a
            key={other}
            href={localePath(other, path)}
            hrefLang={other}
            lang={other}
            className="rounded-sm whitespace-nowrap transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {LOCALE_NAMES[other]}
          </a>
        ),
      )}
    </nav>
  );
}
