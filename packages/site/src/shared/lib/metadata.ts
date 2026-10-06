// The part of Next's route data the site fills, as plain objects: the site
// knows no router. The app's routes assign these to Next's `Metadata` and
// `MetadataRoute` types, where the compiler checks that the two agree.

/** A page's title, description, canonical address and share cards. */
export type PageMetadata = {
  title: string | { absolute: string };
  description?: string;
  alternates?: {
    canonical: string;
    /** The same page in each language, for `hreflang`. */
    languages?: Record<'en' | 'ko' | 'x-default', string>;
  };
  openGraph?: {
    type: 'website';
    siteName: string;
    locale: string;
    url: string;
    title: string;
    description: string;
    images?: string[];
  };
  twitter?: {
    card: 'summary' | 'summary_large_image';
    title: string;
    description: string;
    images?: string[];
  };
};

/** Search console verification tags. */
export type Verification = {
  google?: string;
  other: Record<string, string>;
};

export type RobotsData = {
  rules: { userAgent: string; allow: string }[];
  sitemap: string;
};

export type SitemapData = {
  url: string;
  priority: number;
  /** The same page in each language. */
  alternates: { languages: Record<'en' | 'ko' | 'x-default', string> };
}[];

export type ManifestData = {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string }[];
  file_handlers: { action: string; accept: Record<string, string[]> }[];
  launch_handler: { client_mode: 'focus-existing' };
};
