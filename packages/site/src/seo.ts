// The site's data without React: its settings, page metadata helpers and the
// files every crawler reads (robots, sitemap, llms.txt, the web manifest).
// The app's routes export these as Next's route data.

import type { Locale } from '@photo/editor/i18n';

import { SAMPLES, samplePath } from './entities/sample';
import { llmsTxt as siteLlmsTxt } from './shared/lib/llms';
import type { SitemapData } from './shared/lib/metadata';
import { sitemap as siteSitemap } from './shared/lib/sitemap';

export type { Locale } from '@photo/editor/i18n';
export { siteConfig, siteDescription } from './shared/config/site';

export { manifest } from './shared/lib/manifest';
export type {
  ManifestData,
  PageMetadata,
  RobotsData,
  SitemapData,
  Verification,
} from './shared/lib/metadata';
export { robots } from './shared/lib/robots';
export { siteVerification } from './shared/lib/seo';

/** The home, the samples and each one's replay, in every language. */
export const sitemap = (): SitemapData =>
  siteSitemap([
    { path: '/', priority: 1 },
    { path: '/samples', priority: 0.8 },
    ...SAMPLES.map((sample) => ({ path: samplePath(sample), priority: 0.7 })),
  ]);

/** /llms.txt in a language, with the samples to replay. */
export const llmsTxt = (locale?: Locale): string =>
  siteLlmsTxt(
    locale,
    SAMPLES.map((sample) => ({ ...sample, path: samplePath(sample) })),
  );
