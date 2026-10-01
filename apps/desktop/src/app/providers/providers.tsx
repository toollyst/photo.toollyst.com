'use client';

import '../host';

import { DesktopProviders } from '@photo/distribution-desktop';

// The client side of the app's start: the host registration above runs in
// the client's module graph before anything renders.
export function Providers({ children }: { children: React.ReactNode }) {
  return <DesktopProviders>{children}</DesktopProviders>;
}
