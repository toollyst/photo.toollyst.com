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
import { POP_BUTTON, POP_PRIMARY, POP_SECONDARY } from '../../../shared/ui/pop';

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
    shadow: 'shadow-[7px_7px_0_var(--pop-sky)]',
    hover: 'group-hover:shadow-[12px_12px_0_var(--pop-sky)]',
  },
  {
    kind: 'design',
    name: msg('Design'),
    shadow: 'shadow-[7px_7px_0_var(--pop-tang)]',
    hover: 'group-hover:shadow-[12px_12px_0_var(--pop-tang)]',
  },
  {
    kind: 'photos',
    name: msg('Many photos'),
    shadow: 'shadow-[7px_7px_0_var(--pop-mint)]',
    hover: 'group-hover:shadow-[12px_12px_0_var(--pop-mint)]',
  },
];
const kindOf = (kind: SampleKind) =>
  KINDS.find((each) => each.kind === kind) ?? KINDS[0];

/** The cards' slight tilts, one after another. */
const TILT = [-2, 1.5, -1, 2, -1.5, 1];

/** The cards' columns for each width: two on a phone, three on a tablet, four on a computer. */
const LAYOUTS = [
  { count: 2, className: 'gap-x-3.5 sm:hidden' },
  { count: 3, className: 'gap-x-[26px] max-sm:hidden lg:hidden' },
  { count: 4, className: 'gap-x-8 max-lg:hidden' },
] as const;

type Placed = { sample: Sample; at: number };

/**
 * The samples in columns of about the same height, each to the shortest so
 * far (a picture's height for its width is known, and its title adds about a
 * quarter), so no column ends far above the others.
 */
function columnsOf(samples: readonly Sample[], count: number): Placed[][] {
  const columns: Placed[][] = Array.from({ length: count }, () => []);
  const heights = new Array<number>(count).fill(0);
  samples.forEach((sample, at) => {
    const shortest = heights.indexOf(Math.min(...heights));
    columns[shortest].push({ sample, at });
    heights[shortest] += sample.height / sample.width + 0.25;
  });
  return columns;
}

const FILTER =
  'inline-flex h-11 flex-none cursor-pointer items-center gap-2 rounded-full border-[2.5px] border-pop-ink px-4 text-[15px] font-semibold whitespace-nowrap outline-none transition-shadow duration-150 focus-visible:ring-3 focus-visible:ring-pop-violet/50 motion-reduce:transition-none max-sm:h-[42px] max-sm:px-3.5 max-sm:text-sm';

/**
 * Every sample to pick from (the design canvas, 940): one shown big to
 * replay (another at random with Surprise me, only when asked, so the page
 * is the same as its HTML until then), the kinds to show, and the cards,
 * each tilted a little with its kind's colour behind it, a way to its
 * replay. The filters sit in the first screen on a computer and over the
 * cards on a tablet or a phone; Surprise me beside the title on a tablet
 * and beside Replay on a phone.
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
  const [featured, setFeatured] = useState(() =>
    Math.max(
      0,
      samples.findIndex((sample) => sample.id === first),
    ),
  );
  const big = samples[featured] ?? samples[0];
  const shown =
    kind === 'all' ? samples : samples.filter((each) => each.kind === kind);
  const surprise = () =>
    setFeatured(
      (featured + 1 + Math.floor(Math.random() * (samples.length - 1))) %
        samples.length,
    );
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
            <span className="font-mono text-[11px] opacity-75">{count}</span>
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
        'h-[52px] px-[22px] text-base',
        className,
      )}
    >
      <DicesIcon aria-hidden className="size-5" />
      {t('Surprise me')}
    </button>
  );

  const card = ({ sample, at }: Placed) => {
    const look = kindOf(sample.kind);
    return (
      <li
        key={sample.id}
        className="list-none"
        style={{ rotate: `${TILT[at % TILT.length]}deg` }}
      >
        <Link
          href={localePath(locale, samplePath(sample))}
          aria-label={t('{title}, {count} steps', {
            title: t(sample.title),
            count: sample.steps.length,
          })}
          className="group block rounded-[20px] outline-none focus-visible:ring-3 focus-visible:ring-pop-violet/50"
        >
          <span
            className={cn(
              'relative block overflow-hidden rounded-[20px] border-3 border-pop-ink bg-pop-white transition-shadow duration-200 motion-reduce:transition-none max-sm:rounded-2xl',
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
              className="absolute top-3 left-3 inline-flex h-7 items-center rounded-full border-2 border-pop-ink bg-pop-white px-2.5 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap text-pop-ink uppercase max-sm:top-2 max-sm:left-2 max-sm:h-6 max-sm:px-2 max-sm:text-[10px]"
            >
              {t('{count} steps', { count: sample.steps.length })}
            </span>
            <span
              aria-hidden
              className="absolute right-3 bottom-3 grid size-[52px] place-items-center rounded-full border-3 border-pop-ink bg-pop-lemon text-pop-ink opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none max-sm:hidden"
            >
              <PlayIcon className="size-[18px] fill-current" />
            </span>
          </span>
          <span className="pop-display block px-1 pt-3.5 text-[24px] leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] max-lg:text-xl max-sm:px-0.5 max-sm:pt-2.5 max-sm:text-base">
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
        className="relative overflow-hidden border-b-3 border-pop-ink bg-pop-field-lemon text-pop-on-field"
      >
        <div
          aria-hidden
          className="pop-dots absolute -bottom-[220px] -left-40 size-[560px] rounded-full opacity-14 max-sm:top-[120px] max-sm:-right-[180px] max-sm:left-auto max-sm:size-[420px]"
        />
        <div className="relative mx-auto grid w-full max-w-[1240px] gap-x-16 gap-y-11 px-8 pt-8 pb-[88px] max-lg:pt-6 max-lg:pb-[72px] max-sm:gap-y-5 max-sm:px-4 max-sm:pt-4.5 max-sm:pb-11 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center">
          <div className="grid content-start justify-items-start gap-[26px] max-sm:gap-5 sm:max-lg:flex sm:max-lg:items-end sm:max-lg:justify-between sm:max-lg:gap-6">
            <div className="grid justify-items-start gap-[26px] max-lg:gap-[22px] max-sm:gap-5">
              <span className="inline-flex h-[34px] -rotate-2 items-center rounded-full border-2 border-pop-ink bg-pop-white px-3.5 font-mono text-[13px] tracking-[0.06em] whitespace-nowrap text-pop-ink uppercase shadow-pop-xs max-lg:h-8 max-lg:text-xs max-sm:h-[30px] max-sm:px-3 max-sm:text-[11px]">
                {t('Every step recorded')}
              </span>
              <h1
                id="samples-title"
                className="pop-display relative m-0 pr-[0.62em] text-[clamp(62px,10vw,140px)] max-lg:text-[112px] max-sm:text-[80px]"
              >
                {t('Samples')}
                <span className="absolute top-[-0.28em] right-0 inline-grid size-[1.45em] -rotate-12 place-items-center rounded-full border-3 border-pop-ink bg-pop-violet text-[0.4em] tracking-[-0.04em] text-pop-white shadow-pop-sm">
                  {samples.length}
                </span>
              </h1>
              <p className="m-0 text-[19px] text-pop-on-field-soft max-lg:text-lg max-sm:-mt-1 max-sm:text-[17px]">
                {t('Made in the app by an AI. Pick one to replay it.')}
              </p>
              {filters('max-lg:hidden')}
              {surpriseButton('max-lg:hidden')}
            </div>
            {surpriseButton('rotate-3 max-sm:hidden lg:hidden')}
          </div>

          <figure className="relative m-0 min-w-0 max-sm:mt-[18px] max-sm:grid max-sm:gap-[18px]">
            <div className="relative aspect-[5/4] rotate-[2.5deg] overflow-hidden rounded-3xl border-4 border-pop-ink bg-pop-white shadow-pop-xl max-lg:aspect-video max-lg:-rotate-[1.2deg] max-sm:aspect-[4/5] max-sm:rotate-[1.5deg] max-sm:shadow-[10px_10px_0_var(--pop-ink)]">
              {big ? (
                <Image
                  key={big.id}
                  src={finalImage(big)}
                  alt={t(big.title)}
                  fill
                  unoptimized
                  loading="eager"
                  fetchPriority="high"
                  className="object-cover"
                />
              ) : null}
            </div>
            <span
              aria-hidden
              className="absolute -top-[22px] -right-4 grid size-[100px] rotate-10 place-items-center content-center rounded-full border-3 border-pop-ink bg-pop-violet text-pop-white shadow-pop-sm max-sm:-top-[26px] max-sm:-right-2 max-sm:size-20"
            >
              <span className="pop-display text-[38px] leading-[0.9] max-sm:text-[32px]">
                {big?.steps.length}
              </span>
              <span className="font-mono text-[10px] tracking-[0.06em] uppercase max-sm:text-[9px]">
                {t('steps')}
              </span>
            </span>
            <figcaption className="absolute -bottom-[22px] -left-3.5 max-w-[76%] -rotate-3 rounded-[18px] border-3 border-pop-ink bg-pop-white px-[18px] py-3 text-pop-ink shadow-pop-md max-lg:-bottom-[26px] max-lg:-left-2.5 max-lg:max-w-[66%] max-sm:relative max-sm:inset-auto max-sm:z-10 max-sm:-mt-[54px] max-sm:mr-3 max-sm:-ml-1 max-sm:max-w-none max-sm:-rotate-2">
              <span className="block font-mono text-[11px] tracking-[0.06em] text-pop-soft uppercase">
                {big ? t(kindOf(big.kind).name) : null}
              </span>
              <span className="pop-display text-[28px] leading-none tracking-[-0.02em] [overflow-wrap:anywhere] max-lg:text-[30px] max-sm:text-[26px]">
                {big ? t(big.title) : null}
              </span>
            </figcaption>
            <Link
              href={replay}
              className={cn(
                POP_BUTTON,
                POP_PRIMARY,
                'absolute right-[18px] -bottom-6 h-[52px] px-[22px] text-base max-lg:right-4 max-lg:-bottom-[26px] max-sm:hidden',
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
                  'h-[52px] px-4 text-[15px]',
                )}
              >
                <PlayIcon aria-hidden className="size-4 fill-current" />
                {t('Replay')}
              </Link>
              {surpriseButton('h-[52px] px-4 text-[15px]')}
            </div>
          </figure>
        </div>
      </section>

      {/* Every title on a tape. */}
      <div
        aria-hidden
        className="relative h-[120px] overflow-x-clip max-lg:h-[112px] max-sm:h-[92px]"
      >
        <div className="absolute -inset-x-10 top-[30px] -rotate-[1.6deg] overflow-hidden border-y-3 border-pop-ink bg-pop-mint text-pop-ink max-sm:top-[26px] max-sm:-rotate-2">
          <div className="pop-tape" style={{ '--run': '60s' } as CSSProperties}>
            {[...samples, ...samples].map((sample, at) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: the titles repeat
                key={at}
                className="pop-display flex items-center gap-[22px] px-[11px] py-3 text-[26px] whitespace-nowrap max-lg:text-[28px] max-sm:gap-[18px] max-sm:px-[9px] max-sm:py-2.5 max-sm:text-[22px]"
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
        className="mx-auto w-full max-w-[1240px] px-8 pt-14 pb-[72px] max-lg:pt-8 max-lg:pb-16 max-sm:px-4 max-sm:pt-6 max-sm:pb-12"
      >
        {filters(
          'mb-9 lg:hidden pop-lane max-sm:-mx-4 max-sm:mb-[18px] max-sm:flex-nowrap max-sm:gap-2 max-sm:overflow-x-auto max-sm:px-4 max-sm:pt-1 max-sm:pb-3',
        )}
        {LAYOUTS.map((layout) => (
          <div
            key={layout.count}
            className={cn('grid items-start', layout.className)}
            style={{
              gridTemplateColumns: `repeat(${layout.count}, minmax(0, 1fr))`,
            }}
          >
            {columnsOf(shown, layout.count).map((column, place) => (
              <ul
                // biome-ignore lint/suspicious/noArrayIndexKey: a column is its place
                key={place}
                className="m-0 grid gap-11 p-0 max-lg:gap-9 max-sm:gap-[26px]"
              >
                {column.map(card)}
              </ul>
            ))}
          </div>
        ))}
      </section>
    </>
  );
}
