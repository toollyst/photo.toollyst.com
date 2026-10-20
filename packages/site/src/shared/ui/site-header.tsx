import { Link } from '@photo/editor/host';
import { type Locale, localePath, translatorFor } from '@photo/editor/i18n';
import { AiMark } from '@photo/ui-scene';

import { siteConfig } from '../config/site';
import { Download } from './download';

/** A link in the site's bar. */
const SITE_LINK =
  'rounded-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40';

/**
 * The site's bar, the same on every page: the name (home), the home's
 * sections, then the download.
 */
export function SiteHeader({ locale }: { locale: Locale }) {
  const t = translatorFor(locale);
  const home = localePath(locale, '/');
  const sections = [
    ['samples', t('Samples')],
    ['app', t('The app')],
    ['ai', t('Connect AI')],
    ['questions', t('Questions')],
  ] as const;
  return (
    <header className="flex h-15 items-center gap-6 px-4 font-studio lg:px-10">
      <Link
        href={home}
        className="flex flex-1 items-center gap-2 rounded-sm font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <AiMark dot={4} />
        {siteConfig.name}
      </Link>
      <nav
        aria-label={t('Sections')}
        className="flex items-center gap-6 text-sm max-md:hidden"
      >
        {sections.map(([id, name]) => (
          <Link key={id} href={`${home}#${id}`} className={SITE_LINK}>
            {name}
          </Link>
        ))}
      </nav>
      <Download t={t} size="sm" />
    </header>
  );
}
