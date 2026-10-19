import { LOCALES, localePath } from '@photo/editor/i18n';
import type { SitemapData } from './metadata';
import { absoluteUrl, languagePaths } from './seo';

/** The site's pages in every language, each naming its other languages. */
export function sitemap(
  pages: readonly { path: string; priority: number }[],
): SitemapData {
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
