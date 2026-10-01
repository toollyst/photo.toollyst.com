import type { RobotsData } from './metadata';

import { absoluteUrl } from './seo';

/** Everyone may crawl, including AI search and answer engines. */
export function robots(): RobotsData {
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
