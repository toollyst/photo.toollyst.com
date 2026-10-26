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
    ['ways', `${home}#ways`, t('How it works')],
    ['questions', `${home}#questions`, t('Questions')],
  ] as const;
  return (
    <header className="relative z-10 mx-auto flex w-full max-w-[1240px] items-center justify-between gap-6 px-8 py-[22px] max-sm:gap-3 max-sm:px-4 max-sm:py-4">
      <PopStyles />
      <Link
        href={home}
        className="flex items-center gap-2.5 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-pop-violet/50"
      >
        <span aria-hidden className="grid grid-cols-[repeat(2,11px)] gap-[3px]">
          <span className="size-[11px] rounded-full bg-pop-violet" />
          <span className="size-[11px] rounded-full bg-pop-sky" />
          <span className="size-[11px] rounded-full bg-pop-mint" />
          <span className="size-[11px] rounded-full bg-pop-tang" />
        </span>
        <span className="pop-display text-2xl tracking-[-0.02em] whitespace-nowrap max-sm:text-[21px]">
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
            className={cn(SITE_LINK, 'max-sm:hidden')}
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
            'h-11 px-[18px] text-[15px] shadow-pop-xs hover:shadow-pop-xs disabled:opacity-100 max-sm:h-[42px] max-sm:px-4 max-sm:text-sm max-sm:[&_svg]:hidden',
          )}
        />
      </nav>
    </header>
  );
}
