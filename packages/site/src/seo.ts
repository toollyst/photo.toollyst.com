// The site's data without React: its settings, page metadata helpers and the
// files every crawler reads (robots, sitemap, llms.txt, the web manifest).
// The app's routes export these as Next's route data.

export type { Locale } from '@photo/editor/i18n';
export { siteConfig, siteDescription } from './shared/config/site';
export { llmsTxt } from './shared/lib/llms';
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
export { sitemap } from './shared/lib/sitemap';
