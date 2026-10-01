import { tools } from '@photo/engine-tools';
import type { SitemapData } from './metadata';
import { absoluteUrl, DESKTOP_PATH, TOOLS_PATH, toolPath } from './seo';

/** The home page, the tool index, the desktop app and every tool page. Tools join as soon as they are listed in @photo/engine-tools. */
export function sitemap(): SitemapData {
  return [
    { url: absoluteUrl('/'), priority: 1 },
    { url: absoluteUrl(TOOLS_PATH), priority: 0.9 },
    { url: absoluteUrl(DESKTOP_PATH), priority: 0.7 },
    ...tools.map((tool) => ({
      url: absoluteUrl(toolPath(tool)),
      priority: 0.8,
    })),
  ];
}
