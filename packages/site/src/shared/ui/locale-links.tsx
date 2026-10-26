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
 * `<html lang>`), so the browser loads it. They take the colour of where
 * they sit (the footer's night).
 */
export function LocaleLinks({
  locale,
  path,
}: {
  locale: Locale;
  /** The page's path without the language, e.g. "/". */
  path: string;
}) {
  const t = translatorFor(locale);
  return (
    <nav
      aria-label={t('Language')}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 text-(length:--pop-type-sm)"
    >
      {LOCALES.map((other) =>
        other === locale ? (
          <span
            key={other}
            aria-current="true"
            className="font-semibold whitespace-nowrap underline decoration-2 underline-offset-4"
          >
            {LOCALE_NAMES[other]}
          </span>
        ) : (
          <a
            key={other}
            href={localePath(other, path)}
            hrefLang={other}
            lang={other}
            className="rounded-sm whitespace-nowrap opacity-75 outline-none decoration-2 underline-offset-4 hover:underline hover:opacity-100 focus-visible:ring-3 focus-visible:ring-pop-lemon"
          >
            {LOCALE_NAMES[other]}
          </a>
        ),
      )}
    </nav>
  );
}
