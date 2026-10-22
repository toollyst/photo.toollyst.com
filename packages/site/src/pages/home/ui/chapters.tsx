import { Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ArrowRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  RequestCard,
  type Sample,
  sampleMeta,
  samplePath,
} from '../../../entities/sample';
import { RequestFold } from './request-fold';

/**
 * Chapters, and the cards in their rows, rise into place as they scroll in;
 * with less motion they simply are.
 */
export const CHAPTER_CSS = `
@keyframes site-rise {
  from { opacity: 0; transform: translateY(3rem); }
}
.site-rise {
  animation: site-rise linear both;
  animation-timeline: view();
  animation-range: entry 0% entry 60%;
}
/* A row of samples: each card rises a little after the one before it. */
@keyframes site-card-in {
  from { opacity: 0; transform: translateY(2.5rem) scale(0.97); }
}
.site-strip { view-timeline: --site-strip block; }
.site-strip-card {
  animation: site-card-in cubic-bezier(0.2, 0.7, 0.2, 1) both;
  animation-timeline: --site-strip;
  animation-range: entry calc(min(var(--i), 6) * 7%)
    entry calc(55% + min(var(--i), 6) * 7%);
}
@media (prefers-reduced-motion: reduce) {
  .site-rise, .site-strip-card { animation: none; }
}
@supports not (animation-timeline: view()) {
  .site-rise, .site-strip-card { animation: none; }
}
`;

/**
 * A chapter of samples: its name and a big line on the left, a sentence
 * beside it at its foot (under it on narrow pages), then what it shows. The
 * samples are the page's whole account of the app.
 */
export function Chapter({
  id,
  name,
  title,
  text,
  children,
}: {
  id: string;
  name: string;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-12 px-4 lg:px-8"
    >
      <div className="site-rise grid grid-cols-1 gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
        <div className="grid gap-5">
          <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
            {name}
          </span>
          <h2
            id={id}
            className="text-[clamp(2.5rem,5.6vw,4.75rem)] leading-[0.98] font-light tracking-[-0.045em] text-balance"
          >
            {title}
          </h2>
        </div>
        <p className="max-w-xl text-lg text-muted-foreground text-pretty lg:pb-1.5">
          {text}
        </p>
      </div>
      {children}
    </section>
  );
}

/** The way to a sample's replay, its arrow leaning in on hover. */
function WatchLink({
  t,
  locale,
  sample,
}: {
  t: Translate;
  locale: Locale;
  sample: Sample;
}) {
  return (
    <Link
      href={localePath(locale, samplePath(sample))}
      className="group/watch flex h-9 items-center gap-2 rounded-full text-sm whitespace-nowrap text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      {t('Watch every step')}
      <ArrowRightIcon
        aria-hidden
        className="size-3.5 transition-transform duration-300 group-hover/watch:translate-x-1 motion-reduce:transition-none"
      />
    </Link>
  );
}

/**
 * What a featured sample was asked for, said before it so its steps read as
 * the way there, and the way to its replay, on a card of glass. On wide
 * pages it floats over the picture's corner (the parent places it: `relative`),
 * or sits above it without `floating` (over a short picture it would hide
 * too much of it). On phones and tablets it comes after the picture (the
 * parent orders it: `className`), the request folded. Without `request`
 * (its replay shows the request itself), only how long it took and the way
 * to the replay.
 */
export function FeatureCaption({
  t,
  locale,
  sample,
  request = true,
  floating = true,
  className,
}: {
  t: Translate;
  locale: Locale;
  sample: Sample;
  request?: boolean;
  floating?: boolean;
  className?: string;
}) {
  const meta = (
    <p className="mr-auto font-mono text-xs whitespace-nowrap text-muted-foreground">
      {sampleMeta(t, sample)}
    </p>
  );
  if (!request) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-x-8 gap-y-3">
        {meta}
        <WatchLink t={t} locale={locale} sample={sample} />
      </div>
    );
  }
  return (
    <div
      className={cn(
        'grid min-w-0 gap-3 lg:max-w-md lg:gap-4 lg:rounded-2xl lg:border lg:bg-background/85 lg:p-5 lg:shadow-[0_24px_60px_-28px_rgb(0_0_0/45%)] lg:backdrop-blur-xl',
        floating && 'lg:absolute lg:top-10 lg:-left-6 lg:z-10',
        className,
      )}
    >
      <RequestFold label={t('The request')}>
        <RequestCard
          sample={sample}
          className="text-[15px] leading-snug max-lg:[&>figcaption]:hidden"
        />
      </RequestFold>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 lg:border-t lg:pt-3">
        {meta}
        <WatchLink t={t} locale={locale} sample={sample} />
      </div>
    </div>
  );
}
