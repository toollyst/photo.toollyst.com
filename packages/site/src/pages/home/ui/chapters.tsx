import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, type Translate } from '@photo/editor/i18n';
import { ArrowRightIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  finalImage,
  type Sample,
  SampleCard,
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
 * A chapter of samples: its number and name, a big line, a sentence, then
 * what it shows. The samples are the page's whole account of the app.
 */
export function Chapter({
  id,
  number,
  name,
  title,
  text,
  children,
}: {
  id: string;
  number: string;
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
        <span className="flex items-center gap-3 font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
          <span className="text-brand">{number}</span>
          <span aria-hidden className="h-px w-8 bg-border" />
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

/** The request a featured sample began with, and the way to its replay. */
export function FeatureCaption({
  t,
  locale,
  sample,
}: {
  t: Translate;
  locale: Locale;
  sample: Sample;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
      <p className="grid max-w-2xl min-w-0 gap-1">
        <span className="text-lg [overflow-wrap:anywhere]">
          {t('“{request}”', { request: t(sample.request) })}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {sampleMeta(t, sample)}
        </span>
      </p>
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

/**
 * More samples of a chapter in a row that scrolls sideways, each card as
 * tall as the others and as wide as its picture's shape.
 */
export function SampleStrip({
  t,
  locale,
  samples,
}: {
  t: Translate;
  locale: Locale;
  samples: readonly Sample[];
}) {
  return (
    <ul
      aria-label={t('More samples')}
      className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-5 overflow-x-auto px-4 pb-4 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent lg:-mx-8 lg:scroll-px-8 lg:px-8"
    >
      {samples.map((sample) => (
        <li
          key={sample.id}
          className="shrink-0 snap-start [--strip-h:15rem] sm:[--strip-h:19rem]"
          style={{
            width: `min(calc(var(--strip-h) * ${sample.width / sample.height}), 82vw)`,
          }}
        >
          <SampleCard
            sample={sample}
            href={localePath(locale, samplePath(sample))}
          />
        </li>
      ))}
    </ul>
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
