import { Link } from '@photo/editor/host';
import { type Locale, localePath, translatorFor } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';

import { siteConfig } from '../config/site';
import { Download } from './download';
import { POP_BUTTON, POP_PRIMARY, PopStyles } from './pop';

/** A link in the site's bar. */
const SITE_LINK =
  'rounded-sm font-medium whitespace-nowrap underline-offset-4 outline-none decoration-2 hover:underline focus-visible:ring-3 focus-visible:ring-pop-violet/50 aria-[current=page]:underline';

/**
 * The site's bar, the same on every page (the design canvas, 930): the name
 * (home), the samples and the home's sections, then the download. It sits
 * on the page's first field and takes its words' colour. It brings the pop
 * look's rules to the page.
 */
export function SiteHeader({
  locale,
  current,
}: {
  locale: Locale;
  /** The page it is on, when that page is in the bar. */
  current?: 'samples';
}) {
  const t = translatorFor(locale);
  const home = localePath(locale, '/');
  const links = [
    ['samples', localePath(locale, '/samples'), t('Samples')],
    ['what', `${home}#what`, t('What it does')],
    ['questions', `${home}#questions`, t('Questions')],
  ] as const;
  return (
    <header className="relative z-10 mx-auto flex w-full max-w-(--pop-wrap) h-(--pop-bar) items-center justify-between gap-6 px-8 max-sm:h-auto max-sm:gap-3 max-sm:px-4 max-sm:py-4">
      <PopStyles />
      <Link
        href={home}
        className="flex items-center gap-2.5 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-pop-violet/50"
      >
        <span aria-hidden className="grid w-max grid-cols-2 gap-0.75">
          <span className="size-2.75 rounded-full bg-pop-violet" />
          <span className="size-2.75 rounded-full bg-pop-sky" />
          <span className="size-2.75 rounded-full bg-pop-mint" />
          <span className="size-2.75 rounded-full bg-pop-tang" />
        </span>
        <span className="pop-display text-2xl tracking-tight whitespace-nowrap max-sm:text-(length:--pop-type-xl)">
          {siteConfig.name}
        </span>
      </Link>
      <nav
        aria-label={t('Sections')}
        className="flex items-center gap-7 max-lg:gap-5.5"
      >
        {links.map(([id, href, name]) => (
          <Link
            key={id}
            href={href}
            aria-current={id === current ? 'page' : undefined}
            // The home's sections only from a wide tablet up: below, the
            // download would not fit beside them.
            className={cn(
              SITE_LINK,
              id === 'samples' ? 'max-sm:hidden' : 'max-md:hidden',
            )}
          >
            {name}
          </Link>
        ))}
        <Download
          t={t}
          size="sm"
          className={cn(
            POP_BUTTON,
            POP_PRIMARY,
            'h-11 px-4.5 text-(length:--pop-type-sm) shadow-pop-xs hover:shadow-pop-xs disabled:opacity-100 max-sm:h-10.5 max-sm:px-4 max-sm:text-sm max-sm:[&_svg]:hidden',
          )}
        />
      </nav>
    </header>
  );
}
