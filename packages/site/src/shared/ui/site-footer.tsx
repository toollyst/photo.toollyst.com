import { Link } from '@photo/editor/host';
import { type Locale, localePath, translatorFor } from '@photo/editor/i18n';

import { siteConfig } from '../config/site';
import { LocaleLinks } from './locale-links';

/** A link at the site's end. */
const FOOT_LINK =
  'rounded-sm font-medium whitespace-nowrap underline-offset-4 outline-none decoration-2 hover:underline focus-visible:ring-3 focus-visible:ring-pop-lemon';

/**
 * The site's end (the design canvas, 930): on the night, what the app
 * promises, the site's links and the page in the other languages, over the
 * name in outline.
 */
export function SiteFooter({ locale, path }: { locale: Locale; path: string }) {
  const t = translatorFor(locale);
  const home = localePath(locale, '/');
  const links = [
    ['samples', localePath(locale, '/samples'), t('Samples')],
    ['what', `${home}#what`, t('What it does')],
    ['questions', `${home}#questions`, t('Questions')],
  ] as const;
  return (
    <footer className="overflow-hidden bg-pop-night text-pop-night-text">
      <div className="mx-auto grid max-w-(--pop-wrap) gap-7 px-8 pt-6 pb-10 max-sm:gap-5.5 max-sm:px-4 max-sm:pt-2 max-sm:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-t-2 border-pop-night-line pt-6 max-sm:pt-5.5">
          <p className="m-0 font-mono text-(length:--pop-type-xs) tracking-wider uppercase opacity-75 max-sm:order-last max-sm:basis-full max-sm:text-(length:--pop-type-2xs)">
            {t('Free · No ads · Your photos stay on your computer')}
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <nav
              aria-label={t('Site')}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 text-(length:--pop-type-sm)"
            >
              {links.map(([id, href, name]) => (
                <Link key={id} href={href} className={FOOT_LINK}>
                  {name}
                </Link>
              ))}
            </nav>
            <LocaleLinks locale={locale} path={path} />
          </div>
        </div>
        <div
          aria-hidden
          className="pop-display text-(length:--pop-type-wordmark) leading-pop-flat tracking-tighter whitespace-nowrap text-transparent opacity-45 [-webkit-text-stroke:2px_var(--pop-night-text)] max-sm:[-webkit-text-stroke-width:1.5px]"
        >
          {siteConfig.name}
        </div>
      </div>
    </footer>
  );
}
