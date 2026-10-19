'use client';

import Studio from './studio';

/**
 * The route's page inside the studio: test builds only, in place of
 * `./workspace`. Imported, not lazy: a lazy studio is prerendered into a
 * hidden boundary that a script shows after the first paint, so Home would
 * flash in.
 */
export function Workspace({ children }: { children: React.ReactNode }) {
  return <Studio>{children}</Studio>;
}
