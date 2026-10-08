import '@/src/app/styles/app.css';
import '@/src/app/host';

import type { Metadata, Viewport } from 'next';
import { Providers } from '@/src/app/providers';

// Fonts come from the Google Fonts CDN, as on the web.
const FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,800&family=Geist:wght@300..500&family=Geist+Mono:wght@100..900&family=Montserrat:wght@100..900&family=Oxanium:wght@200..800&display=swap';

export const metadata: Metadata = {
  title: 'Toollyst Photo',
};

// Dark only, as the studio is (the design's background).
export const viewport: Viewport = {
  themeColor: '#0e0e12',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="dark h-full antialiased"
    >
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
      </body>
    </html>
  );
}
