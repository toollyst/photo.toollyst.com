import { NotFoundPage, notFoundMetadata } from '@photo/site/not-found';
import type { Metadata } from 'next';
import { RootDocument, rootViewport } from '@/src/app/document';
import { Providers } from '@/src/app/providers';

export const metadata: Metadata = notFoundMetadata;
export const viewport = rootViewport;

// Unknown addresses in any language. Each language has a root layout of its
// own, so this page brings the whole document.
export default function GlobalNotFound() {
  return (
    <RootDocument locale="en" Providers={Providers}>
      <NotFoundPage />
    </RootDocument>
  );
}
