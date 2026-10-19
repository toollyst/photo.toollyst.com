import type { Locale } from '@photo/editor/i18n';

import { siteConfig } from '../config/site';
import { LocaleLinks } from './locale-links';

/** The site's end: its name and the page in the other languages. */
export function SiteFooter({ locale, path }: { locale: Locale; path: string }) {
  return (
    <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-4 py-6 text-sm text-muted-foreground lg:px-10">
      <span className="flex-1 whitespace-nowrap">{siteConfig.name}</span>
      <LocaleLinks locale={locale} path={path} />
    </footer>
  );
}
