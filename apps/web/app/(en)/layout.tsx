import { RootDocument, rootMetadata, rootViewport } from '@/src/app/document';
import { Providers } from '@/src/app/providers';

export const metadata = rootMetadata('en');
export const viewport = rootViewport;

// English: the pages without a language in their address.
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootDocument locale="en" Providers={Providers}>
      {children}
    </RootDocument>
  );
}
