import '@/src/app/styles/app.css';
import '@/src/app/host';

import { studioBootScript } from '@photo/editor/paths';
import type { Metadata, Viewport } from 'next';
import { Providers } from '@/src/app/providers';

// Fonts come from the Google Fonts CDN, as on the web.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Geist:wght@300..500&family=Geist+Mono:wght@100..900&family=Montserrat:wght@100..900&family=Oxanium:wght@200..800&display=swap';

export const metadata: Metadata = {
  title: 'Toollyst Photo',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0e12' },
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
        {/* A photo's address: the studio opens it before Home can show. */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant, run before the first paint.
          dangerouslySetInnerHTML={{ __html: studioBootScript }}
        />
      </head>
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
