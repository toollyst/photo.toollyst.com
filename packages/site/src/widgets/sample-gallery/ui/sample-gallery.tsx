'use client';

import { Image, Link } from '@photo/editor/host';
import { type Locale, localePath, msg, useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { DicesIcon, PlayIcon } from 'lucide-react';
import { type CSSProperties, useState } from 'react';

import {
  finalImage,
  type Sample,
  type SampleKind,
  samplePath,
} from '../../../entities/sample';
import { usePictureStack } from '../../../shared/lib/picture-stack';
import {
  POP_BUTTON,
  POP_PRIMARY,
  POP_SECONDARY,
  withPart,
} from '../../../shared/ui/pop';

/** The kinds to show, each with its name and its cards' shadow. */
const KINDS: readonly {
  kind: SampleKind;
  name: string;
  shadow: string;
  hover: string;
}[] = [
  {
    kind: 'photo',
    name: msg('Photos'),
    shadow: 'shadow-pop-up pop-cast-sky',
    hover: 'group-hover:shadow-pop-xl group-hover:pop-cast-sky',
  },
  {
    kind: 'design',
    name: msg('Design'),
    shadow: 'shadow-pop-up pop-cast-tang',
    hover: 'group-hover:shadow-pop-xl group-hover:pop-cast-tang',
  },
  {
    kind: 'photos',
    name: msg('Many photos'),
    shadow: 'shadow-pop-up pop-cast-mint',
    hover: 'group-hover:shadow-pop-xl group-hover:pop-cast-mint',
  },
];
const kindOf = (kind: SampleKind) =>
  KINDS.find((each) => each.kind === kind) ?? KINDS[0];

/** The cards' slight tilts, one after another. */
const TILT = [-2, 1.5, -1, 2, -1.5, 1];

const FILTER =
  'inline-flex h-11 flex-none cursor-pointer items-center gap-2 rounded-full border-3 border-pop-line px-4 text-(length:--pop-type-sm) font-semibold whitespace-nowrap outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-pop-violet/50 motion-reduce:transition-none max-sm:h-10.5 max-sm:px-3.5 max-sm:text-sm';

/**
 * Every sample to pick from (the design canvas, 940): one shown big to
 * replay (another at random with Surprise me, only when asked, so the page
 * is the same as its HTML until then), the kinds to show, and the cards,
 * each tilted a little with its kind's colour behind it, a way to its
 * replay, in two, three or four columns by width (one list, so a reader
 * meets each card once). The big one stays until the next has been drawn.
 * The filters sit in the first screen on a computer and over the cards on a
 * tablet or a phone; Surprise me beside the title on a tablet and beside
 * Replay on a phone.
 */
export function SampleGallery({
  samples,
  locale,
  first,
}: {
  samples: readonly Sample[];
  locale: Locale;
  /** The sample shown big at first. */
  first: string;
}) {
  const t = useT();
  const [kind, setKind] = useState<SampleKind | 'all'>('all');
  const [start] = useState(() =>
    Math.max(
      0,
      samples.findIndex((sample) => sample.id === first),
    ),
  );
  const [featured, setFeatured] = useState(start);
  // Every big picture asked for stays in the page, so going back to one
  // never waits for it again.
  const [asked, setAsked] = useState<readonly number[]>([start]);
  if (!asked.includes(featured)) setAsked([...asked, featured]);
  const stack = usePictureStack({ first: start, want: featured, along: -1 });
  const big = samples[stack.shown] ?? samples[0];
  const shown =
    kind === 'all' ? samples : samples.filter((each) => each.kind === kind);
  // Said to a reader once a pick of Surprise me is on screen.
  const [surprised, setSurprised] = useState(false);
  const surprise = () => {
    setSurprised(true);
    setFeatured(
      (featured + 1 + Math.floor(Math.random() * (samples.length - 1))) %
        samples.length,
    );
  };
  const replay = big ? localePath(locale, samplePath(big)) : '#';

  const filters = (className?: string) => (
    <fieldset
      aria-label={t('Show')}
      className={cn(
        'm-0 flex min-w-0 flex-wrap gap-2.5 border-0 p-0',
        className,
      )}
    >
      {[{ kind: 'all' as const, name: msg('All') }, ...KINDS].map((each) => {
        const on = kind === each.kind;
        const count =
          each.kind === 'all'
            ? samples.length
            : samples.filter((sample) => sample.kind === each.kind).length;
        return (
          <button
            key={each.kind}
            type="button"
            aria-pressed={on}
            onClick={() => setKind(each.kind)}
            className={cn(
              FILTER,
              on
                ? 'bg-pop-violet text-pop-white shadow-pop-xs'
                : 'bg-pop-white text-pop-ink hover:shadow-pop-xs',
            )}
          >
            {t(each.name)}
            <span
              className={cn(
                'font-mono text-(length:--pop-type-2xs)',
                !on && 'opacity-75',
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
  const surpriseButton = (className?: string) => (
    <button
      type="button"
      onClick={surprise}
      className={cn(
        POP_BUTTON,
        POP_SECONDARY,
        'h-13 px-5.5 text-base',
        className,
      )}
    >
      <DicesIcon aria-hidden className="size-5" />
      {t('Surprise me')}
    </button>
  );

  const card = (sample: Sample, at: number) => {
    const look = kindOf(sample.kind);
    return (
      <li
        key={sample.id}
        className="mb-11 list-none break-inside-avoid max-lg:mb-9 max-sm:mb-6.5"
        style={{ rotate: `${TILT[at % TILT.length]}deg` }}
      >
        <Link
          href={localePath(locale, samplePath(sample))}
          aria-label={t('{title}, {count} steps', {
            title: t(sample.title),
            count: sample.steps.length,
          })}
          className="group block rounded-pop-lg outline-none focus-visible:ring-3 focus-visible:ring-pop-violet/50"
        >
          <span
            className={cn(
              'relative block overflow-hidden rounded-pop-lg border-3 border-pop-line bg-pop-white transition-shadow duration-200 motion-reduce:transition-none max-sm:rounded-2xl',
              look.shadow,
              look.hover,
            )}
            style={{
              aspectRatio: `${sample.width} / ${sample.height}`,
            }}
          >
            <Image
              src={finalImage(sample)}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
            <span
              aria-hidden
              className="absolute top-3 left-3 inline-flex h-7 items-center rounded-full border-2 border-pop-line bg-pop-white px-2.5 font-mono text-(length:--pop-type-2xs) tracking-wider whitespace-nowrap text-pop-ink uppercase max-sm:top-2 max-sm:left-2 max-sm:h-6 max-sm:px-2 max-sm:text-(length:--pop-type-3xs)"
            >
              {t('{count} steps', { count: sample.steps.length })}
            </span>
            <span
              aria-hidden
              className="absolute right-3 bottom-3 grid size-13 place-items-center rounded-full border-3 border-pop-line bg-pop-lemon text-pop-ink opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none max-sm:hidden"
            >
              <PlayIcon className="size-4.5 fill-current" />
            </span>
          </span>
          <span className="pop-display block px-1 pt-3.5 text-(length:--pop-type-xl) leading-none tracking-tight [overflow-wrap:anywhere] max-lg:text-xl max-sm:px-0.5 max-sm:pt-2.5 max-sm:text-base">
            {t(sample.title)}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <>
      <section
        aria-labelledby="samples-title"
        className="relative overflow-hidden border-b-3 border-pop-line bg-pop-field-lemon text-pop-on-field"
      >
        <div
          aria-hidden
          className="pop-dots absolute -bottom-55 -left-40 size-140 rounded-full opacity-14 max-sm:top-30 max-sm:-right-45 max-sm:left-auto max-sm:size-105"
        />
        <div className="relative mx-auto grid w-full max-w-310 grid-cols-1 gap-x-16 gap-y-11 px-8 pt-8 pb-22 max-lg:pt-6 max-lg:pb-18 max-sm:gap-y-5 max-sm:px-4 max-sm:pt-4.5 max-sm:pb-11 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
          <div className="grid content-start justify-items-start gap-6.5 max-sm:gap-5 sm:max-lg:flex sm:max-lg:flex-wrap sm:max-lg:items-end sm:max-lg:justify-between sm:max-lg:gap-6">
            <div className="grid justify-items-start gap-6.5 max-lg:gap-5.5 max-sm:gap-5">
              <span className="inline-flex h-8.5 -rotate-2 items-center rounded-full border-2 border-pop-line bg-pop-white px-3.5 font-mono text-(length:--pop-type-xs) tracking-wider whitespace-nowrap text-pop-ink uppercase shadow-pop-xs max-lg:h-8 max-lg:text-xs max-sm:h-7.5 max-sm:px-3 max-sm:text-(length:--pop-type-2xs)">
                {t('Every step recorded')}
              </span>
              <h1
                id="samples-title"
                className="pop-display relative m-0 pr-[0.62em] text-(length:--pop-type-giant) max-lg:text-(length:--pop-type-10xl) max-sm:text-(length:--pop-type-8xl)"
              >
                {t('Samples')}
                <span
                  aria-hidden
                  className="absolute top-[-0.28em] right-0 inline-grid size-[1.45em] -rotate-12 place-items-center rounded-full border-3 border-pop-line bg-pop-violet text-[0.4em] tracking-tighter text-pop-white shadow-pop-sm"
                >
                  {samples.length}
                </span>
              </h1>
              <p className="m-0 text-(length:--pop-type-lg) text-pop-on-field-soft max-lg:text-lg max-sm:-mt-1 max-sm:text-(length:--pop-type-md)">
                {t('Made in the app by an AI. Pick one to replay it.')}
              </p>
              {filters('max-lg:hidden')}
              {surpriseButton('max-lg:hidden')}
            </div>
            {surpriseButton('rotate-3 max-sm:hidden lg:hidden')}
          </div>

          <figure className="relative m-0 min-w-0 max-sm:mt-4.5 max-sm:grid max-sm:gap-4.5">
            <p aria-live="polite" className="sr-only">
              {surprised && big
                ? t('Now showing {title}', { title: t(big.title) })
                : ''}
            </p>
            <div className="relative aspect-5/4 rotate-[2.5deg] overflow-hidden rounded-3xl border-4 border-pop-line bg-pop-white shadow-pop-xl max-lg:aspect-video max-lg:-rotate-[1.2deg] max-sm:aspect-4/5 max-sm:rotate-[1.5deg] max-sm:shadow-pop-lg">
              {asked.map((at) => {
                const each = samples[at];
                return each ? (
                  <Image
                    key={each.id}
                    src={finalImage(each)}
                    alt={at === stack.shown ? t(each.title) : ''}
                    fill
                    unoptimized
                    {...stack.picture(at)}
                    className={cn(
                      'object-cover',
                      at === stack.shown ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                ) : null;
              })}
            </div>
            <span
              aria-hidden
              className="absolute -top-5.5 -right-4 grid size-25 rotate-10 place-items-center content-center rounded-full border-3 border-pop-line bg-pop-violet text-pop-white shadow-pop-sm max-sm:-top-6.5 max-sm:-right-2 max-sm:size-20"
            >
              <span className="grid justify-items-center font-mono text-(length:--pop-type-3xs) tracking-wider uppercase">
                {withPart(
                  t('{count} steps'),
                  'count',
                  <span className="pop-display text-(length:--pop-type-4xl) max-sm:text-(length:--pop-type-3xl)">
                    {big?.steps.length}
                  </span>,
                )}
              </span>
            </span>
            <figcaption className="absolute -bottom-5.5 -left-3.5 max-w-19/25 -rotate-3 rounded-pop-md border-3 border-pop-line bg-pop-white px-4.5 py-3 text-pop-ink shadow-pop-md max-lg:-bottom-6.5 max-lg:-left-2.5 max-lg:max-w-33/50 max-sm:relative max-sm:inset-auto max-sm:z-10 max-sm:-mt-13.5 max-sm:mr-3 max-sm:-ml-1 max-sm:max-w-none max-sm:-rotate-2">
              <span className="block font-mono text-(length:--pop-type-2xs) tracking-wider text-pop-ink-soft uppercase">
                {big ? t(kindOf(big.kind).name) : null}
              </span>
              <span className="pop-display text-(length:--pop-type-2xl) leading-none tracking-tight [overflow-wrap:anywhere]">
                {big ? t(big.title) : null}
              </span>
            </figcaption>
            <Link
              href={replay}
              className={cn(
                POP_BUTTON,
                POP_PRIMARY,
                'absolute right-4.5 -bottom-6 h-13 px-5.5 text-base max-lg:right-4 max-lg:-bottom-6.5 max-sm:hidden',
              )}
            >
              <PlayIcon aria-hidden className="size-4 fill-current" />
              {t('Replay')}
            </Link>
            <div className="grid grid-cols-2 gap-3 sm:hidden">
              <Link
                href={replay}
                className={cn(
                  POP_BUTTON,
                  POP_PRIMARY,
                  'h-13 px-4 text-(length:--pop-type-sm)',
                )}
              >
                <PlayIcon aria-hidden className="size-4 fill-current" />
                {t('Replay')}
              </Link>
              {surpriseButton('h-13 px-4 text-(length:--pop-type-sm)')}
            </div>
          </figure>
        </div>
      </section>

      {/* Every title on a tape. */}
      <div
        aria-hidden
        className="relative h-30 overflow-x-clip max-lg:h-28 max-sm:h-23"
      >
        <div
          data-bleed
          className="absolute -inset-x-10 top-7.5 -rotate-[1.6deg] overflow-hidden border-y-3 border-pop-line bg-pop-mint text-pop-ink max-sm:top-6.5 max-sm:-rotate-2"
        >
          <div className="pop-tape" style={{ '--run': '60s' } as CSSProperties}>
            {[...samples, ...samples].map((sample, at) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: the titles repeat
                key={at}
                className="pop-display flex items-center gap-5.5 px-2.75 py-3 text-(length:--pop-type-2xl) whitespace-nowrap max-lg:text-(length:--pop-type-2xl) max-sm:gap-4.5 max-sm:px-2.25 max-sm:py-2.5 max-sm:text-(length:--pop-type-xl)"
              >
                {t(sample.title)}
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="size-5 fill-pop-ink max-sm:size-4"
                >
                  <path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" />
                </svg>
              </span>
            ))}
          </div>
        </div>
      </div>

      <section
        aria-label={t('{count} samples', { count: shown.length })}
        className="mx-auto w-full max-w-310 px-8 pt-14 pb-18 max-lg:pt-8 max-lg:pb-16 max-sm:px-4 max-sm:pt-6 max-sm:pb-12"
      >
        {filters(
          'mb-9 lg:hidden pop-lane max-sm:-mx-4 max-sm:mb-4.5 max-sm:flex-nowrap max-sm:gap-2 max-sm:overflow-x-auto max-sm:px-4 max-sm:pt-1 max-sm:pb-3',
        )}
        <ul className="m-0 columns-4 gap-x-8 p-0 max-lg:columns-3 max-lg:gap-x-6.5 max-sm:columns-2 max-sm:gap-x-3.5">
          {shown.map(card)}
        </ul>
      </section>
    </>
  );
}
