import type { MetadataRoute } from 'next';

import { absoluteUrl } from '@/src/shared/lib/seo';

/** Everyone may crawl, including AI search and answer engines. */
export function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/' }],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
