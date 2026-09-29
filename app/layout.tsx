import '@/src/app/styles/globals.css';

import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Montserrat, Oxanium } from 'next/font/google';
import { Providers } from '@/src/app/providers';
import { cn } from '@/src/shared/lib/utils';

const fontSans = Oxanium({
  subsets: ['latin'],
  variable: '--font-sans',
});

const fontHeading = Montserrat({
  subsets: ['latin'],
  variable: '--font-heading',
});

const fontMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://photo.toollyst.com'),
  title: {
    default: 'Toollyst Photo',
    template: '%s | Toollyst Photo',
  },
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
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        'h-full antialiased',
        fontSans.variable,
        fontHeading.variable,
        fontMono.variable,
      )}
    >
      <body className="flex min-h-full flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
