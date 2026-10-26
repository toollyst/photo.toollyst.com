import '@/src/app/styles/app.css';
import '@/src/app/host';

import { GoogleAnalytics } from '@photo/distribution-web';
import { assetsOrigin } from '@photo/editor/host';
import { studioBootScript } from '@photo/editor/paths';
import {
  type Locale,
  siteConfig,
  siteDescription,
  siteVerification,
} from '@photo/site/seo';
import type { Metadata, Viewport } from 'next';
import type { ComponentType, ReactNode } from 'react';

// What every language's root layout shares. Each language is a root layout
// of its own (app/(en), app/ko), because <html lang> is the layout's.

// Fonts are served from the Google Fonts CDN, never self-hosted on Vercel.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Geist:wght@300..500&family=Geist+Mono:wght@100..900&family=Montserrat:wght@100..900&family=Oxanium:wght@200..800&display=swap';

const OG_LOCALES: Record<Locale, string> = { en: 'en_US', ko: 'ko_KR' };

export const rootMetadata = (locale: Locale): Metadata => ({
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteDescription(locale),
  applicationName: siteConfig.name,
  openGraph: {
    type: 'website',
    siteName: siteConfig.name,
    locale: OG_LOCALES[locale],
  },
  formatDetection: { telephone: false, email: false, address: false },
  verification: siteVerification(),
});

export const rootViewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0e12' },
  ],
};

export function RootDocument({
  locale,
  Providers,
  script,
  children,
}: Readonly<{
  locale: Locale;
  /** The client providers, with this language's texts. */
  Providers: ComponentType<{ children: ReactNode }>;
  /** The page's own script, run in <head> before the first paint. */
  script?: string;
  children: ReactNode;
}>) {
  return (
    <html lang={locale} suppressHydrationWarning className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        {/* Our images: the first screen's picture is the page's largest paint. */}
        <link rel="preconnect" href={assetsOrigin()} />
        <link rel="stylesheet" href={FONTS_URL} />
        {/* A photo's address: the studio opens it before Home can show. Test builds only: the web ships no studio. */}
        {process.env.NEXT_PUBLIC_E2E === 'true' && (
          <script
            // biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant, run before the first paint.
            dangerouslySetInnerHTML={{ __html: studioBootScript }}
          />
        )}
        {script && (
          <script
            // biome-ignore lint/security/noDangerouslySetInnerHtml: the page's own constant, run before the first paint.
            dangerouslySetInnerHTML={{ __html: script }}
          />
        )}
      </head>
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
        <GoogleAnalytics />
      </body>
    </html>
  );
}
