import {
  DEFAULT_LOCALE,
  LOCALES,
  type Locale,
  localePath,
} from '@photo/editor/i18n';
import { OG_LOCALES, siteConfig, siteDescription } from '../config/site';
import type { PageMetadata, Verification } from './metadata';

type JsonLdNode = Record<string, unknown>;

export const absoluteUrl = (path: string): string =>
  new URL(path, siteConfig.url).toString();

/** A page in every language, for `hreflang`: English is also the default. */
export const languagePaths = (
  path: string,
): Record<Locale | 'x-default', string> => ({
  ...(Object.fromEntries(
    LOCALES.map((locale) => [locale, localePath(locale, path)]),
  ) as Record<Locale, string>),
  'x-default': path,
});

/**
 * Metadata for one page: canonical URL plus Open Graph and Twitter cards.
 * Next replaces (not merges) `openGraph` per page, so every field is set here.
 */
export function pageMetadata({
  title,
  description,
  path,
  locale = DEFAULT_LOCALE,
  absoluteTitle = false,
  image,
}: {
  title: string;
  description: string;
  /** Route path without the language, e.g. "/". */
  path: string;
  /** The language the page is written in. */
  locale?: Locale;
  /** Skip the "| Toollyst Photo" template, for the home page. */
  absoluteTitle?: boolean;
  /** The page's own picture when shared; the site's otherwise. */
  image?: string;
}): PageMetadata {
  const shareTitle = absoluteTitle ? title : `${title} | ${siteConfig.name}`;
  const shared = image ?? siteConfig.ogImage;
  const images = shared ? [shared] : undefined;
  const url = localePath(locale, path);
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: url, languages: languagePaths(path) },
    openGraph: {
      type: 'website',
      siteName: siteConfig.name,
      locale: OG_LOCALES[locale],
      url,
      title: shareTitle,
      description,
      images,
    },
    twitter: {
      card: images ? 'summary_large_image' : 'summary',
      title: shareTitle,
      description,
      images,
    },
  };
}

/** Search console verification tags, only for the codes that are set. */
export function siteVerification(): Verification {
  const { google, bing, naver } = siteConfig.verification;
  const other: Record<string, string> = {};
  if (bing) other['msvalidate.01'] = bing;
  if (naver) other['naver-site-verification'] = naver;
  return { google: google ?? undefined, other };
}

/*
 * schema.org builders. Search engines read these for rich results, and answer
 * engines (ChatGPT, Perplexity, Google AI Overviews) read them to understand
 * what a page offers. Keep them in sync with the visible content.
 */

const ORGANIZATION_ID = `${siteConfig.url}/#organization`;
const WEBSITE_ID = `${siteConfig.url}/#website`;

export function organizationSchema(): JsonLdNode {
  return {
    '@type': 'Organization',
    '@id': ORGANIZATION_ID,
    name: siteConfig.name,
    url: siteConfig.url,
  };
}

export function websiteSchema(locale: Locale = DEFAULT_LOCALE): JsonLdNode {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: siteConfig.name,
    url: absoluteUrl(localePath(locale, '/')),
    description: siteDescription(locale),
    inLanguage: locale,
    publisher: { '@id': ORGANIZATION_ID },
  };
}

/** The desktop app: free, for Mac and Windows, downloaded when there is a release. */
export function softwareApplicationSchema({
  name,
  description,
  path,
  features,
  downloadUrl,
  locale = DEFAULT_LOCALE,
}: {
  name: string;
  description: string;
  path: string;
  features: readonly string[];
  downloadUrl: string | null;
  locale?: Locale;
}): JsonLdNode {
  return {
    '@type': 'SoftwareApplication',
    name,
    description,
    url: absoluteUrl(localePath(locale, path)),
    inLanguage: locale,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'macOS, Windows',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    featureList: features,
    downloadUrl: downloadUrl ?? undefined,
    publisher: { '@id': ORGANIZATION_ID },
  };
}

export function faqSchema(
  items: readonly (readonly [question: string, answer: string])[],
): JsonLdNode {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

export function howToSchema({
  name,
  steps,
}: {
  name: string;
  steps: readonly string[];
}): JsonLdNode {
  return {
    '@type': 'HowTo',
    name,
    step: steps.map((text, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      text,
    })),
  };
}

/** Wraps nodes in one `@graph` so they can reference each other by `@id`. */
export const jsonLdGraph = (nodes: readonly JsonLdNode[]): JsonLdNode => ({
  '@context': 'https://schema.org',
  '@graph': nodes,
});
