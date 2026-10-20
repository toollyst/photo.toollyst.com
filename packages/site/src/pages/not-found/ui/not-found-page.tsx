import { Link } from '@photo/editor/host';
import { DEFAULT_LOCALE } from '@photo/editor/i18n';
import { buttonVariants } from '@photo/ui/components/button';

import { SiteHeader } from '../../../shared/ui/site-header';

/** Unknown URLs: point people at the home page instead of a dead end. */
export function NotFoundPage() {
  return (
    <div className="flex w-full flex-1 flex-col">
      <SiteHeader locale={DEFAULT_LOCALE} />
      <main className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 px-4 py-12 lg:px-8 lg:py-16">
        <header className="grid grid-cols-1 gap-3">
          <p className="text-sm font-semibold text-brand">404</p>
          <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
            This page doesn’t exist
          </h1>
          <p className="max-w-prose text-base text-muted-foreground">
            The link may be old. Toollyst Photo is a free photo editor app for
            Mac and Windows.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/" className={buttonVariants()}>
              Go to the home page
            </Link>
          </div>
        </header>
      </main>
    </div>
  );
}
