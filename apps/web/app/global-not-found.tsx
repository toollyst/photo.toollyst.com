// The page is written in every language on the server, so Korean is
// registered here too; its client code says no text, so the browser never
// loads the Korean set for it.
import '@/src/app/locale-ko';

import {
  NotFoundPage,
  notFoundLocaleScript,
  notFoundMetadata,
} from '@photo/site/not-found';
import type { Metadata } from 'next';
import { RootDocument } from '@/src/app/document';
import { Providers } from '@/src/app/providers';

export const metadata: Metadata = notFoundMetadata;

// Unknown addresses in any language. Each language has a root layout of its
// own, so this page brings the whole document: one for every address, which
// shows the page in the address's language (`notFoundLocaleScript`).
export default function GlobalNotFound() {
  return (
    <RootDocument
      locale="en"
      Providers={Providers}
      script={notFoundLocaleScript}
    >
      <NotFoundPage />
    </RootDocument>
  );
}
