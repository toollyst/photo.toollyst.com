import {
  DEFAULT_LOCALE,
  LOCALES,
  type Locale,
  localePath,
  translatorFor,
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
}: {
  title: string;
  description: string;
  /** Route path without the language, e.g. "/tools/resize". */
  path: string;
  /** The language the page is written in. */
  locale?: Locale;
  /** Skip the "| Toollyst Photo" template, for the home page. */
  absoluteTitle?: boolean;
}): PageMetadata {
  const shareTitle = absoluteTitle ? title : `${title} | ${siteConfig.name}`;
  const images = siteConfig.ogImage ? [siteConfig.ogImage] : undefined;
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

/** A free, in-browser app: the whole workspace or a single tool. */
export function webApplicationSchema({
  name,
  description,
  path,
  features,
  locale = DEFAULT_LOCALE,
}: {
  name: string;
  description: string;
  path: string;
  features?: readonly string[];
  locale?: Locale;
}): JsonLdNode {
  const t = translatorFor(locale);
  return {
    '@type': 'WebApplication',
    name,
    description,
    url: absoluteUrl(localePath(locale, path)),
    inLanguage: locale,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    browserRequirements: t('Requires JavaScript and a modern web browser.'),
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    featureList: features?.length ? features : undefined,
    publisher: { '@id': ORGANIZATION_ID },
  };
}

/** The desktop app: free, for Mac, downloaded when there is a release. */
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
    operatingSystem: 'macOS',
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

export function breadcrumbSchema(
  items: readonly { name: string; path: string }[],
  locale: Locale = DEFAULT_LOCALE,
): JsonLdNode {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(localePath(locale, item.path)),
    })),
  };
}

/** Wraps nodes in one `@graph` so they can reference each other by `@id`. */
export const jsonLdGraph = (nodes: readonly JsonLdNode[]): JsonLdNode => ({
  '@context': 'https://schema.org',
  '@graph': nodes,
});

/** A list of pages, e.g. the tool directory. */
export function itemListSchema(
  items: readonly { name: string; path: string }[],
  locale: Locale = DEFAULT_LOCALE,
): JsonLdNode {
  return {
    '@type': 'ItemList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: absoluteUrl(localePath(locale, item.path)),
    })),
  };
}

/*
 * Tool pages. Every tool gets a page at /tools/<slug>, the landing page for
 * the task people search for.
 */

type ToolRef = { slug: string; name: string };

/**
 * What a tool page says about its tool. Write it for the question people type
 * into a search box or ask an assistant.
 */
export type ToolPageContent = {
  /** The task as people search for it, starting with a verb: "Resize an image". Used for the h1 and the title. */
  title: string;
  /** 140–160 characters, different on every page. */
  description: string;
  /** Answers the search in one or two sentences, right under the h1. Answer engines quote it. */
  intro: string;
  /** How to do the task here, one sentence per step. */
  steps: readonly string[];
  /** Short capability phrases, e.g. "Keeps the aspect ratio". */
  features: readonly string[];
  /** 3–6 questions people actually ask. The first sentence of each answer stands on its own. */
  faq: readonly (readonly [question: string, answer: string])[];
  /** Slugs of tools to link to, in order. */
  related: readonly string[];
};

/** A tool's page, without the language: links and metadata add it. */
export const toolPath = (tool: Pick<ToolRef, 'slug'>): string =>
  `/tools/${tool.slug}`;

export const TOOLS_PATH = '/tools';
/** The desktop app's page. */
export const DESKTOP_PATH = '/desktop';

/** "Resize an image" → "How to resize an image"; "이미지 크기 조절" → "이미지 크기 조절 방법". */
export const howToTitle = (
  title: string,
  locale: Locale = DEFAULT_LOCALE,
): string =>
  locale === 'ko'
    ? `${title} 방법`
    : `How to ${title.charAt(0).toLowerCase()}${title.slice(1)}`;

export function toolPageMetadata(
  tool: ToolRef,
  content: ToolPageContent,
  locale: Locale = DEFAULT_LOCALE,
): PageMetadata {
  return pageMetadata({
    title: content.title,
    description: content.description,
    path: toolPath(tool),
    locale,
  });
}

/** Structured data for a tool page. Render it with `JsonLd` next to the visible steps and FAQ. */
export function toolPageJsonLd(
  tool: ToolRef,
  content: ToolPageContent,
  locale: Locale = DEFAULT_LOCALE,
): JsonLdNode {
  const t = translatorFor(locale);
  const path = toolPath(tool);
  const name = t(tool.name);
  return jsonLdGraph([
    organizationSchema(),
    webApplicationSchema({
      name,
      description: content.description,
      path,
      features: content.features,
      locale,
    }),
    howToSchema({
      name: howToTitle(content.title, locale),
      steps: content.steps,
    }),
    faqSchema(content.faq),
    breadcrumbSchema(
      [
        { name: t('Home'), path: '/' },
        { name: t('Tools'), path: TOOLS_PATH },
        { name, path },
      ],
      locale,
    ),
  ]);
}
