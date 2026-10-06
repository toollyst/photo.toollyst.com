'use client';

import '../host';
import '../locale-ko';

import { WebProviders } from '@photo/distribution-web';

/** The providers of the Korean pages: the same, saying Korean. */
export function KoProviders({ children }: { children: React.ReactNode }) {
  return <WebProviders locale="ko">{children}</WebProviders>;
}
