'use client';

import { lazy, Suspense } from 'react';

// The web ships the site only (AGENTS.md): the Mac app and its samples. The
// editor comes back later with what works well in a browser. Test builds
// still put the studio around the page, so the engine and screen specs run
// on the web (apps/web/test-e2e). `NEXT_PUBLIC_E2E` is a constant in every
// bundle (next.config.ts), so other builds drop the studio's chunk.
const Studio =
  process.env.NEXT_PUBLIC_E2E === 'true'
    ? lazy(() => import('./studio'))
    : null;

/** The route's page; in test builds, inside the studio. */
export function Workspace({ children }: { children: React.ReactNode }) {
  if (!Studio) return children;
  return (
    <Suspense>
      <Studio>{children}</Studio>
    </Suspense>
  );
}
