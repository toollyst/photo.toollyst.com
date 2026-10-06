import '@/src/app/locale-ko';

import { RootDocument, rootMetadata, rootViewport } from '@/src/app/document';
import { KoProviders } from '@/src/app/providers/ko';

export const metadata = rootMetadata('ko');
export const viewport = rootViewport;

// Korean: the same pages under /ko, with <html lang="ko">.
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument locale="ko" Providers={KoProviders}>
      {children}
    </RootDocument>
  );
}
