import '@/src/app/styles/app.css';

import type { Metadata, Viewport } from 'next';
import { GoogleAnalytics } from '@/src/app/analytics';
import { Providers } from '@/src/app/providers';
import { siteConfig } from '@/src/shared/config/site';
import { siteVerification } from '@/src/shared/lib/seo';

// Fonts are served from the Google Fonts CDN, never self-hosted on Vercel.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&family=Montserrat:wght@100..900&family=Oxanium:wght@200..800&display=swap';

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  openGraph: {
    type: 'website',
    siteName: siteConfig.name,
    locale: siteConfig.locale,
  },
  formatDetection: { telephone: false, email: false, address: false },
  verification: siteVerification(),
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={FONTS_URL} />
      </head>
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
        <GoogleAnalytics />
      </body>
    </html>
  );
}
