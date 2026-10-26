import { Image, Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ChevronLeftIcon, PlayIcon } from 'lucide-react';
import type { CSSProperties } from 'react';

import {
  finalImage,
  kindOf,
  SAMPLES,
  type Sample,
  SampleCard,
  sampleMeta,
  samplePath,
  toolsOf,
} from '../../../entities/sample';
import { tiltOf } from '../../../shared/lib/tilt';
import {
  CountBadge,
  POP_BUTTON,
  POP_PRIMARY,
  POP_SECONDARY,
  Say,
  Tape,
  withPart,
  YouSaid,
} from '../../../shared/ui/pop';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SiteHeader } from '../../../shared/ui/site-header';
import { PlaySteps, SampleSteps } from '../../../widgets/sample-steps';
import { SayItEnd } from '../../../widgets/say-it-end';

/** How many other samples the page ends with. */
const MORE = 5;

/**
 * One sample (the design canvas, 950): on the lemon field what it is, what
 * was asked and the finished picture; a tape of the tools the AI called;
 * every step, a card each, beside a picture that shows the step picked;
 * then the samples after it and the app to get. A tablet puts the finished
 * picture beside what was asked under the title; a phone puts it under the
 * title with what was asked over its foot.
 */
export function SamplePage({
  sample,
  locale = DEFAULT_LOCALE,
}: {
  sample: Sample;
  locale?: Locale;
}) {
  const t = translatorFor(locale);
  const at = SAMPLES.indexOf(sample);
  const more = [...SAMPLES.slice(at + 1), ...SAMPLES.slice(0, at)].slice(
    0,
    MORE,
  );
  const samples = localePath(locale, '/samples');
  const count = sample.steps.length;
  return (
    // `data-page-text`: the page's titles wrap like its sentences.
    <div
      data-page-text
      className="flex w-full flex-1 flex-col bg-pop-paper font-studio text-(length:--pop-type-md) leading-normal text-pop-text"
    >
      <div className="bg-pop-field-lemon text-pop-on-field">
        <SiteHeader locale={locale} current="samples" />
      </div>

      <main className="grid grid-cols-1">
        <section
          aria-labelledby="sample-title"
          className="relative overflow-hidden border-b-3 border-pop-line bg-pop-field-lemon text-pop-on-field sm:grid sm:min-h-(--pop-first-screen) sm:content-center"
        >
          <div
            aria-hidden
            className="pop-dots absolute -top-5 -right-40 size-150 rounded-full opacity-14 max-lg:top-10 max-lg:size-130 max-sm:top-45 max-sm:-right-42 max-sm:size-105"
          />
          <div className="relative mx-auto grid w-full max-w-(--pop-wrap) grid-cols-1 gap-x-16 gap-y-5 px-8 pt-6 pb-12 max-lg:pt-4 max-lg:pb-18 max-sm:px-4 max-sm:pt-1.5 max-sm:pb-11 sm:max-lg:grid-cols-2 sm:max-lg:gap-x-8 sm:max-lg:gap-y-7 lg:grid-cols-[minmax(0,calc(min(69.5rem,100%_-_4rem)*1.1/2))_minmax(0,1fr)] lg:items-center">
            {/* Its words: a column beside the picture on a computer, the
              page's own rows around it on a tablet and a phone. */}
            <div className="contents lg:grid lg:justify-items-start lg:gap-6">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 sm:max-lg:col-span-2 lg:contents">
                <Link
                  href={samples}
                  className={cn(
                    POP_BUTTON,
                    POP_SECONDARY,
                    'h-11 gap-2 px-4 text-(length:--pop-type-sm) shadow-pop-xs hover:shadow-pop-sm max-sm:h-10 max-sm:px-3.5 max-sm:text-sm',
                  )}
                >
                  <ChevronLeftIcon aria-hidden className="size-4.5" />
                  {t('All samples')}
                </Link>
                <span className="font-mono text-xs tracking-wider whitespace-nowrap text-pop-on-field-soft uppercase max-sm:text-(length:--pop-type-2xs)">
                  {t('{kind} · {steps}', {
                    kind: t(kindOf(sample.kind).name),
                    steps: sampleMeta(t, sample),
                  })}
                </span>
              </div>
              <h1
                id="sample-title"
                className="pop-display m-0 text-(length:--pop-type-9xl) text-balance max-lg:text-(length:--pop-type-8xl) max-sm:text-(length:--pop-type-6xl) sm:max-lg:col-span-2"
              >
                {withPart(
                  t('{title}, {say}', { title: t(sample.title) }),
                  'say',
                  <Say className="my-[0.08em] -rotate-3 bg-pop-violet text-pop-white">
                    {t('made by AI.')}
                  </Say>,
                )}
              </h1>
              <YouSaid
                you={t('They asked')}
                words={t(sample.request)}
                className="relative z-10 max-w-140 -rotate-1 bg-pop-white shadow-pop-md max-sm:order-4 max-sm:mx-2.5 max-sm:-mt-12 max-sm:-rotate-2 sm:max-lg:col-start-2 sm:max-lg:row-start-3 sm:max-lg:rotate-1 sm:max-lg:self-end"
              />
              <PlaySteps
                className={cn(
                  POP_BUTTON,
                  POP_PRIMARY,
                  'max-sm:order-5 max-sm:w-full sm:max-lg:col-start-2 sm:max-lg:row-start-4 sm:max-lg:self-start sm:max-lg:justify-self-start',
                )}
              >
                <PlayIcon aria-hidden className="size-4 fill-current" />
                {t('Play the {count} steps', { count })}
              </PlaySteps>
            </div>

            {/* The finished picture, whole: its own shape, no taller than the screen allows. */}
            <div
              className="relative justify-self-center max-sm:order-3 max-sm:w-[min(100%,calc(62svh*var(--ratio)))] sm:pop-fit-114 lg:pop-fit-60 max-sm:mt-4 sm:max-lg:col-start-1 sm:max-lg:row-span-2 sm:max-lg:row-start-3 sm:max-lg:self-end"
              style={
                {
                  '--ratio': `${sample.width / sample.height}`,
                } as CSSProperties
              }
            >
              <div className="relative aspect-(--ratio) w-full rotate-[1.5deg] overflow-hidden rounded-pop-lg border-4 border-pop-line bg-pop-white shadow-pop-lg sm:-rotate-[1.5deg] sm:shadow-pop-xl lg:rotate-[2.5deg]">
                <Image
                  src={finalImage(sample)}
                  alt={t('{title}, finished', { title: t(sample.title) })}
                  fill
                  unoptimized
                  loading="eager"
                  fetchPriority="high"
                  className="object-cover"
                />
              </div>
              <CountBadge n={count} words={t('{count} steps')} />
            </div>
          </div>
        </section>

        {/* The tools it called and the layers it added, as recorded. */}
        <div
          aria-hidden
          className="relative h-27.5 overflow-x-clip max-lg:h-25 max-sm:h-21"
        >
          <Tape
            words={toolsOf(sample)}
            big={false}
            star
            className="top-7.5 -rotate-[1.4deg] bg-pop-mint text-pop-ink max-sm:top-5.5 max-sm:-rotate-2"
          />
        </div>

        <SampleSteps sample={sample} />

        <section
          aria-labelledby="sample-more"
          className="border-t-3 border-pop-line"
        >
          <div className="mx-auto grid w-full max-w-(--pop-wrap) grid-cols-1 gap-9 px-8 pt-18 pb-24 max-lg:gap-7 max-lg:pt-16 max-lg:pb-20 max-sm:gap-5 max-sm:px-4 max-sm:pt-12 max-sm:pb-15">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2
                id="sample-more"
                className="pop-display m-0 text-(length:--pop-type-6xl) max-lg:text-(length:--pop-type-5xl) max-sm:text-(length:--pop-type-3xl)"
              >
                {t('More samples')}
              </h2>
              <Link
                href={samples}
                className={cn(
                  POP_BUTTON,
                  POP_SECONDARY,
                  'h-12 px-5 text-(length:--pop-type-sm) shadow-pop-xs hover:shadow-pop-sm max-sm:h-10 max-sm:px-4 max-sm:text-sm',
                )}
              >
                {t('See all {count}', { count: SAMPLES.length })}
              </Link>
            </div>
            <ul className="pop-lane m-0 grid list-none grid-cols-5 items-start gap-8 p-0 max-lg:-mx-8 max-lg:flex max-lg:gap-6.5 max-lg:overflow-x-auto max-lg:px-8 max-lg:pt-1 max-lg:pb-4 max-sm:-mx-4 max-sm:gap-4.5 max-sm:px-4">
              {more.map((each, index) => (
                <li
                  key={each.id}
                  className="flex-none max-lg:w-57.5 max-sm:w-42.5"
                  style={{ rotate: `${tiltOf(index)}deg` }}
                >
                  <SampleCard
                    sample={each}
                    href={localePath(locale, samplePath(each))}
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <SayItEnd t={t} id="sample-end" />
      </main>

      <SiteFooter locale={locale} path={samplePath(sample)} />
    </div>
  );
}
