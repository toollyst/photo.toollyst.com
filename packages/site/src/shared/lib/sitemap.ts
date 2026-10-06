import { LOCALES, localePath } from '@photo/editor/i18n';
import { tools } from '@photo/engine-tools';
import type { SitemapData } from './metadata';
import {
  absoluteUrl,
  DESKTOP_PATH,
  languagePaths,
  TOOLS_PATH,
  toolPath,
} from './seo';

/**
 * The home page, the tool index, the desktop app and every tool page, in
 * every language, each naming its other languages. Tools join as soon as
 * they are listed in @photo/engine-tools.
 */
export function sitemap(): SitemapData {
  const pages = [
    { path: '/', priority: 1 },
    { path: TOOLS_PATH, priority: 0.9 },
    { path: DESKTOP_PATH, priority: 0.7 },
    ...tools.map((tool) => ({ path: toolPath(tool), priority: 0.8 })),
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
