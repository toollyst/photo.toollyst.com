import type { MetadataRoute } from 'next';

import { absoluteUrl, TOOLS_PATH, toolPath } from '@/src/shared/lib/seo';

import { tools } from '../tools';

/** The home page, the tool index and every tool page. Tools join as soon as they are listed in src/app/tools. */
export function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/'), priority: 1 },
    { url: absoluteUrl(TOOLS_PATH), priority: 0.9 },
    ...tools.map((tool) => ({
      url: absoluteUrl(toolPath(tool)),
      priority: 0.8,
    })),
  ];
}
