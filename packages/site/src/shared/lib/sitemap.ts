import { LOCALES, localePath } from '@photo/editor/i18n';
import type { SitemapData } from './metadata';
import { absoluteUrl, DESKTOP_PATH, languagePaths } from './seo';

/**
 * The home page and the desktop app, in every language, each naming its
 * other languages.
 */
export function sitemap(): SitemapData {
  const pages = [
    { path: '/', priority: 1 },
    { path: DESKTOP_PATH, priority: 0.7 },
  ];
  return LOCALES.flatMap((locale) =>
    pages.map(({ path, priority }) => {
      const languages = languagePaths(path);
      return {
        url: absoluteUrl(localePath(locale, path)),
        priority,
        alternates: {
          languages: {
            en: absoluteUrl(languages.en),
            ko: absoluteUrl(languages.ko),
            'x-default': absoluteUrl(languages['x-default']),
          },
        },
      };
    }),
  );
}
