'use client';

import { useLocale } from '@photo/editor';
import { siteConfig, siteDescription } from '../../../shared/config/site';
import {
  jsonLdGraph,
  organizationSchema,
  webApplicationSchema,
  websiteSchema,
} from '../../../shared/lib/seo';
import { JsonLd } from '../../../shared/ui/json-ld';

/**
 * Home's own part of the page: nothing to see (Home is the studio's, as
 * designed), only what search engines read about the site and the app.
 */
export function HomePage() {
  const locale = useLocale();
  return (
    <JsonLd
      data={jsonLdGraph([
        organizationSchema(),
        websiteSchema(locale),
        webApplicationSchema({
          name: siteConfig.name,
          description: siteDescription(locale),
          path: '/',
          locale,
        }),
      ])}
    />
  );
}
