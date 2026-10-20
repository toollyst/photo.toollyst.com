import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ArrowRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  finalImage,
  RequestCard,
  type Sample,
  sampleMeta,
  samplePath,
  stepImage,
} from '../../../entities/sample';

/** Chapters rise into place as they scroll in; with less motion they simply are. */
export const CHAPTER_CSS = `
@keyframes site-rise {
  from { opacity: 0; transform: translateY(3rem); }
}
.site-rise {
  animation: site-rise linear both;
  animation-timeline: view();
  animation-range: entry 0% entry 60%;
}
@media (prefers-reduced-motion: reduce) {
  .site-rise { animation: none; }
}
@supports not (animation-timeline: view()) {
  .site-rise { animation: none; }
}
`;

/**
 * A chapter of samples: its name, a big line, a sentence, then what it
 * shows. The samples are the page's whole account of the app.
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
      <div className="site-rise grid max-w-4xl gap-5">
        <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
          {name}
        </span>
        <h2
          id={id}
          className="text-[clamp(2.5rem,6.4vw,5.25rem)] leading-[0.98] font-light tracking-[-0.045em] text-balance"
        >
          {title}
        </h2>
        <p className="max-w-2xl text-lg text-muted-foreground text-pretty sm:text-xl">
          {text}
        </p>
      </div>
      {children}
    </section>
  );
}

/**
 * What a featured sample was asked for, said before it so its steps read as
 * the way there, and the way to its replay. Without `request` (its replay
 * shows the request itself), only the way to the replay.
 */
export function FeatureCaption({
  t,
  locale,
  sample,
  request = true,
}: {
  t: Translate;
  locale: Locale;
  sample: Sample;
  request?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-x-8 gap-y-3',
        request ? 'justify-between' : 'justify-end',
      )}
    >
      {request ? (
        <div className="grid max-w-2xl min-w-0 gap-1.5">
          <RequestCard sample={sample} className="text-lg leading-snug" />
          <p className="font-mono text-xs text-muted-foreground">
            {sampleMeta(t, sample)}
          </p>
        </div>
      ) : (
        <p className="mr-auto font-mono text-xs text-muted-foreground">
          {sampleMeta(t, sample)}
        </p>
      )}
      <Link
        href={localePath(locale, samplePath(sample))}
        className="flex h-10 items-center gap-2 rounded-full px-1 text-sm whitespace-nowrap text-muted-foreground underline-offset-4 outline-none transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        {t('Watch every step')}
        <ArrowRightIcon aria-hidden className="size-3.5" />
      </Link>
    </div>
  );
}

/** Three photos as they were opened, fanned out, and the page made of them. */
export function SeriesFeature({
  t,
  sample,
  sources,
}: {
  t: Translate;
  sample: Sample;
  /** The steps that opened each photo, from 0. */
  sources: readonly number[];
}) {
  const turns = [-6, 0, 6];
  return (
    <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,4fr)_auto_minmax(0,7fr)]">
      <ul
        aria-label={t('As they were opened')}
        className="flex justify-center py-6"
      >
        {sources.map((step, index) => (
          <li
            key={step}
            className="-mx-4 w-[34%] max-w-40 sm:-mx-5"
            style={{ rotate: `${turns[index % turns.length]}deg` }}
          >
            <span className="relative block aspect-[3/4] overflow-hidden rounded-2xl border-4 border-card bg-muted shadow-xl">
              <Image
                src={stepImage(sample, step)}
                alt={t(sample.steps[step].name)}
                fill
                unoptimized
                className="object-cover"
              />
            </span>
          </li>
        ))}
      </ul>
      <ArrowRightIcon
        aria-hidden
        className="mx-auto size-6 text-muted-foreground max-lg:rotate-90"
      />
      <span
        className="relative block overflow-hidden rounded-3xl bg-muted shadow-2xl"
        style={{ aspectRatio: `${sample.width} / ${sample.height}` }}
      >
        <Image
          src={finalImage(sample)}
          alt={t(sample.title)}
          fill
          unoptimized
          className="object-cover"
        />
      </span>
    </div>
  );
}
