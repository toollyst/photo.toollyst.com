import type { Translate } from '@photo/editor/i18n';
import type { ReactNode } from 'react';

import { Download } from './download';

/** The site's bar: what is on the left (the name, a trail), then the download. */
export function SiteHeader({
  t,
  children,
}: {
  t: Translate;
  children: ReactNode;
}) {
  return (
    <header className="flex h-15 items-center gap-6 px-4 lg:px-10">
      <div className="flex min-w-0 flex-1 items-center gap-6">{children}</div>
      <Download t={t} size="sm" />
    </header>
  );
}

/** A link in the site's bar or trail. */
export const SITE_LINK =
  'rounded-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40';
