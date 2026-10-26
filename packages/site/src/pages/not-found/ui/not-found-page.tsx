import { Link } from '@photo/editor/host';
import {
  LOCALES,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';

import { SiteHeader } from '../../../shared/ui/site-header';
import { notFoundMetadata } from '../model/content';
import { NotFoundTitle } from './not-found-title';

// The one 404 document holds the page in every language; the one <html lang>
// names (set from the address before the first paint, `notFoundLocaleScript`)
// is shown. Written out, so the stylesheet has each.
const SHOWN_IN: Record<Locale, string> = {
  en: '[:root:not([lang=en])_&]:hidden',
  ko: '[:root:not([lang=ko])_&]:hidden',
};

/** Unknown URLs: point people at the home page instead of a dead end. */
export function NotFoundPage() {
  const titles = Object.fromEntries(
    LOCALES.map((locale) => [
      locale,
      translatorFor(locale)(notFoundMetadata.title),
    ]),
  ) as Record<Locale, string>;
  return (
    <>
      {LOCALES.map((locale) => (
        <NotFoundIn key={locale} locale={locale} />
      ))}
      <NotFoundTitle titles={titles} />
    </>
  );
}

function NotFoundIn({ locale }: { locale: Locale }) {
  const t = translatorFor(locale);
  return (
    <div
      lang={locale}
      className={cn('flex w-full flex-1 flex-col', SHOWN_IN[locale])}
    >
      <SiteHeader locale={locale} />
      <main className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-12 lg:px-8 lg:py-16">
        <header className="grid grid-cols-1 gap-3">
          <p className="text-sm font-semibold text-brand">404</p>
          <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
            {t('This page doesn’t exist')}
          </h1>
          <p className="max-w-prose text-base text-muted-foreground">
            {t(
              'The link may be old. Toollyst Photo is a free photo editor app for Mac and Windows.',
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={localePath(locale, '/')} className={buttonVariants()}>
              {t('Go to the home page')}
            </Link>
          </div>
        </header>
      </main>
    </div>
  );
}
