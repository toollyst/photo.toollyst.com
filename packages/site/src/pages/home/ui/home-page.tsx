import { Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import type { CSSProperties } from 'react';

import { SAMPLES, type Sample, sampleById } from '../../../entities/sample';
import { Download } from '../../../shared/ui/download';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import {
  Eyebrow,
  POP_BUTTON,
  POP_PRIMARY,
  POP_SECONDARY,
  Say,
  withPart,
  YouSaid,
} from '../../../shared/ui/pop';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SiteHeader } from '../../../shared/ui/site-header';
import { BeforeAfter } from '../../../widgets/before-after';
import { LayerPicker } from '../../../widgets/layer-picker';
import { SampleWall } from '../../../widgets/sample-wall';
import { SheetHand } from '../../../widgets/sheet-hand';
import { StepScrubber } from '../../../widgets/step-scrubber';

import {
  HOME_SAMPLES,
  homeFaq,
  homeJsonLd,
  TAPE_SMALL_WORDS,
  TAPE_WORDS,
} from '../model/content';

/** A section's width and side room, as the bar's. */
const WRAP = 'mx-auto w-full max-w-310 px-8 max-sm:px-4';

/** A section's big line. */
const TITLE =
  'pop-display m-0 text-(length:--pop-type-5xl) text-balance sm:text-(length:--pop-type-6xl) lg:text-(length:--pop-type-title)';

/**
 * A sample's section: its words (name, title, what was asked) and its
 * picture, side by side on a computer; on a tablet the title and the
 * request side by side over the picture; on a phone one after another.
 */
const SPLIT =
  'grid items-center gap-x-14 gap-y-10 max-sm:gap-y-6.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.55fr)]';
const SPLIT_WORDS =
  'grid content-start justify-items-start gap-6 sm:max-lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] sm:max-lg:items-end';

/**
 * A round sticker with a count, its words whole in the page's language
 * ("{count} steps") with the number set big.
 */
function CountBadge({ n, words }: { n: number; words: string }) {
  return (
    <span
      aria-hidden
      className="absolute -top-7.5 -right-4.5 z-10 grid size-26 rotate-10 place-items-center content-center rounded-full border-3 border-pop-line bg-pop-violet text-pop-white shadow-pop-sm max-lg:-top-7 max-lg:-right-2 max-lg:size-22 max-sm:size-19.5"
    >
      <span className="grid justify-items-center font-mono text-(length:--pop-type-3xs) tracking-wider uppercase">
        {withPart(
          words,
          'count',
          <span className="pop-display text-(length:--pop-type-4xl) max-sm:text-(length:--pop-type-3xl)">
            {n}
          </span>,
        )}
      </span>
    </span>
  );
}

/** A tape of words that drifts across the page. */
function Tape({
  words,
  big,
  className,
}: {
  words: readonly string[];
  big: boolean;
  className?: string;
}) {
  return (
    <div
      data-bleed
      className={cn(
        'absolute -inset-x-10 overflow-hidden border-y-3 border-pop-line',
        className,
      )}
    >
      <div
        className={cn('pop-tape', !big && 'pop-tape-back')}
        style={{ '--run': big ? '38s' : '44s' } as CSSProperties}
      >
        {[...words, ...words].map((word, at) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: the words repeat
            key={at}
            className={cn(
              'flex items-center whitespace-nowrap',
              big
                ? 'pop-display gap-7 px-3.5 py-4 text-(length:--pop-type-4xl) max-lg:gap-5.5 max-lg:px-2.5 max-lg:py-3 max-lg:text-(length:--pop-type-3xl) max-sm:gap-4.5 max-sm:py-2.5 max-sm:text-(length:--pop-type-2xl)'
                : 'gap-5.5 px-3 py-3.5 font-mono text-(length:--pop-type-md) tracking-wider uppercase max-lg:text-(length:--pop-type-sm)',
            )}
          >
            {word}
            {big ? (
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                className="size-6.5 fill-pop-ink max-lg:size-5.5 max-sm:size-4.5"
              >
                <path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" />
              </svg>
            ) : (
              <span className="size-2.25 rounded-full bg-pop-lemon" />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The first screen's two tapes, crossing (one on a phone). */
function Tapes({ t }: { t: Translate }) {
  return (
    <div
      aria-hidden
      className="relative h-52.5 overflow-x-clip max-lg:h-42.5 max-sm:h-28"
    >
      <Tape
        words={TAPE_WORDS.map((word) => t(word))}
        big
        className="top-10 -rotate-[2.4deg] bg-pop-mint text-pop-ink max-lg:top-7.5 max-sm:-rotate-3"
      />
      <Tape
        words={TAPE_SMALL_WORDS.map((word) => t(word))}
        big={false}
        className="top-26 rotate-[1.6deg] bg-pop-violet text-pop-white max-lg:top-22 max-sm:hidden"
      />
    </div>
  );
}

/** The sample by id, or the first one. */
const sampleOf = (id: string): Sample => sampleById(id) ?? SAMPLES[0];

/** How many photos a sheet of several holds, side by side. */
const photosIn = (sample: Sample) =>
  Math.max(1, Math.round(sample.width / sample.height));

/**
 * The site's home: the desktop app's page in the pop look (the design
 * canvas, 930). On a lemon field, "Just say it." beside an album cover that
 * builds itself layer by layer; tapes of what the app does; then a photo,
 * a design and several photos, each a sample with its request (a serum
 * bottle made the ad, a brand built step by step, three shots matched); questions;
 * and at the end every sample on a wall with the download to come. Each
 * section fits a screen; a tablet and a phone get their own arrangement,
 * not the computer's squeezed. The web has no editor.
 */
export function HomePage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  const album = sampleOf(HOME_SAMPLES.album.id);
  const ad = sampleOf(HOME_SAMPLES.ad.id);
  const brand = sampleOf(HOME_SAMPLES.brand.id);
  const shop = sampleOf(HOME_SAMPLES.shop.id);
  const samples = localePath(locale, '/samples');
  return (
    // `data-page-text`: the page's titles wrap like its sentences.
    <div
      data-page-text
      className="flex w-full flex-1 flex-col bg-pop-paper font-studio text-(length:--pop-type-md) leading-normal text-pop-text"
    >
      <div className="bg-pop-field-lemon text-pop-on-field">
        <SiteHeader locale={locale} />
      </div>

      <main className="grid grid-cols-1">
        <Hero t={t} album={album} samples={samples} />

        <Tapes t={t} />

        <section
          id="what"
          aria-labelledby="home-photo"
          className={cn(
            WRAP,
            SPLIT,
            'scroll-mt-8 pt-20 pb-14 max-lg:pt-12 max-lg:pb-16 max-sm:pt-10',
          )}
        >
          <div className={SPLIT_WORDS}>
            <h2
              id="home-photo"
              className={cn(
                TITLE,
                'max-sm:text-(length:--pop-type-5xl) sm:max-lg:text-(length:--pop-type-5xl)',
              )}
            >
              {withPart(
                t('Light the room. {say}'),
                'say',
                <Say className="mt-[0.1em] -rotate-2 bg-pop-mint text-pop-ink">
                  {t('Keep the bottle.')}
                </Say>,
              )}
            </h2>
            <YouSaid
              you={t('You')}
              words={t(HOME_SAMPLES.ad.asked)}
              className="-rotate-2 bg-pop-lemon"
            />
          </div>
          <div className="relative">
            <CountBadge n={ad.steps.length} words={t('{count} steps')} />
            <BeforeAfter
              sample={ad}
              className="rounded-pop-lg border-4 border-pop-line shadow-pop-xl pop-cast-tang max-sm:shadow-pop-lg"
            />
          </div>
        </section>

        <div className="pop-violet-field mt-10 border-y-3 border-pop-line text-pop-white lg:mt-30">
          <section
            id="design"
            aria-labelledby="home-design"
            className={cn(
              WRAP,
              SPLIT,
              'py-18 max-lg:pt-16 max-lg:pb-15 max-sm:py-14',
            )}
          >
            <div className={SPLIT_WORDS}>
              <div className="grid justify-items-start gap-4">
                <Eyebrow className="text-pop-on-violet-soft">
                  {t('Design')}
                </Eyebrow>
                <h2 id="home-design" className={TITLE}>
                  {withPart(
                    t('Posters, logos and charts. {say}'),
                    'say',
                    <Say className="mt-[0.12em] -rotate-2 bg-pop-lemon text-pop-ink">
                      {t('Vector to the last point.')}
                    </Say>,
                  )}
                </h2>
              </div>
              <YouSaid
                you={t('You')}
                words={t(HOME_SAMPLES.brand.asked)}
                className="-rotate-2 bg-pop-white"
              />
            </div>
            <StepScrubber sample={brand} picks={HOME_SAMPLES.brand.picks} />
          </section>
        </div>

        <div className="border-b-3 border-pop-line bg-pop-field-tang text-pop-on-field">
          <section
            id="many"
            aria-labelledby="home-many"
            className={cn(
              WRAP,
              SPLIT,
              'py-18 max-lg:pt-16 max-lg:pb-18 max-sm:py-14',
            )}
          >
            <div className={SPLIT_WORDS}>
              <div className="grid justify-items-start gap-4">
                <Eyebrow className="text-pop-on-field-soft">
                  {t('Many photos')}
                </Eyebrow>
                <h2
                  id="home-many"
                  className={cn(
                    TITLE,
                    'sm:max-lg:text-(length:--pop-type-6xl)',
                  )}
                >
                  {withPart(
                    t('One look {say}'),
                    'say',
                    <Say className="mt-[0.12em] -rotate-2 bg-pop-white text-pop-ink">
                      {t('across every shot.')}
                    </Say>,
                  )}
                </h2>
              </div>
              <YouSaid
                you={t('You')}
                words={t(HOME_SAMPLES.shop.asked)}
                className="-rotate-2 bg-pop-lemon"
              />
            </div>
            {/* A row of photos is too thin on a phone: there they are a hand of cards. */}
            <div className="relative max-sm:hidden">
              <CountBadge
                n={photosIn(shop)}
                words={t('{count} photos', undefined, 'badge')}
              />
              <BeforeAfter
                sample={shop}
                sheets
                className="rounded-pop-lg border-4 border-pop-line shadow-pop-xl"
              />
            </div>
            <SheetHand sample={shop} className="mt-3 sm:hidden" />
          </section>
        </div>

        <section
          id="questions"
          aria-labelledby="home-questions"
          className={cn(
            WRAP,
            'grid scroll-mt-8 gap-x-16 gap-y-7 pt-28 pb-10 max-lg:pt-22 max-lg:pb-6 max-sm:gap-y-5.5 max-sm:pt-18 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]',
          )}
        >
          <div className="grid content-start gap-3.5 sm:max-lg:flex sm:max-lg:items-end sm:max-lg:justify-between sm:max-lg:gap-5">
            <Eyebrow className="text-pop-soft sm:max-lg:order-last">
              {t('Questions')}
            </Eyebrow>
            <h2
              id="home-questions"
              className="pop-display m-0 text-(length:--pop-type-5xl) text-balance sm:text-(length:--pop-type-7xl) lg:text-(length:--pop-type-title)"
            >
              {t('Before you download')}
            </h2>
          </div>
          <FaqList items={homeFaq(t)} />
        </section>

        {/* Clipped at its own box: the wall's rows run far past the window, and unclipped the browser counts their pictures as near and loads them all at once. */}
        <section
          aria-labelledby="home-start"
          className="mt-18 overflow-x-clip sm:mt-24 lg:mt-30"
        >
          <SampleWall t={t} locale={locale} samples={SAMPLES}>
            <div className="grid max-w-215 -rotate-[1.5deg] justify-items-center gap-6 rounded-pop-xl border-4 border-pop-line bg-pop-lemon px-11 pt-12 pb-14 text-center text-pop-ink shadow-pop-2xl pop-cast-violet max-lg:max-w-160 max-lg:px-9 max-lg:pt-11 max-lg:pb-12 max-sm:-rotate-1 max-sm:gap-5 max-sm:px-4.5 max-sm:pt-8.5 max-sm:pb-7.5 max-sm:shadow-pop-lg">
              <span className="font-mono text-(length:--pop-type-xs) tracking-wider whitespace-nowrap uppercase max-sm:text-(length:--pop-type-2xs)">
                {t('{count} samples · every step recorded', {
                  count: SAMPLES.length,
                })}
              </span>
              <h2
                id="home-start"
                className="pop-display m-0 grid justify-items-center gap-[0.18em] text-(length:--pop-type-5xl) sm:text-(length:--pop-type-7xl) lg:text-(length:--pop-type-end)"
              >
                {withPart(
                  t('All made in the app. {say}'),
                  'say',
                  <Say className="-rotate-3 bg-pop-violet text-pop-white">
                    {t('To be continued.')}
                  </Say>,
                )}
              </h2>
              <p className="m-0 mt-2 max-w-140 text-lg text-pretty max-sm:text-base">
                {t(
                  'Every picture here was made in the app by an AI, step by step, and each one opens into its layers. Pick one to replay it. The app is almost ready for Mac and Windows.',
                )}
              </p>
              <div className="flex flex-wrap justify-center gap-3.5 max-sm:grid max-sm:w-full max-sm:gap-3">
                <Download
                  t={t}
                  size="lg"
                  className={cn(
                    POP_BUTTON,
                    'bg-pop-ink text-pop-night-text shadow-pop-md pop-cast-violet disabled:border-pop-violet disabled:opacity-100 max-sm:w-full max-sm:text-(length:--pop-type-sm)',
                  )}
                />
                <Link
                  href={samples}
                  className={cn(POP_BUTTON, POP_SECONDARY, 'max-sm:w-full')}
                >
                  {t('See the samples')}
                </Link>
              </div>
            </div>
          </SampleWall>
        </section>
      </main>

      <SiteFooter locale={locale} path="/" />

      <JsonLd data={homeJsonLd(locale)} />
    </div>
  );
}

/**
 * The first screen (the design canvas, 930): what it is and "Just say it.",
 * the words and the two buttons, an album cover building itself and its
 * layers. Areas move with the width: one column on a phone (the cover
 * right under the title, the layers a lane under it), two on a tablet (the
 * layers a strip across), three on a computer.
 */
function Hero({
  t,
  album,
  samples,
}: {
  t: Translate;
  album: Sample;
  samples: string;
}) {
  return (
    <section
      id="app"
      aria-labelledby="home-title"
      className="relative overflow-hidden border-b-3 border-pop-line bg-pop-field-lemon text-pop-on-field"
    >
      <HeroArt />
      <div
        className={cn(
          WRAP,
          'relative grid grid-cols-1 gap-y-6 pt-6 pb-16 [grid-template-areas:"title"_"figure"_"layers"_"words"] max-sm:pt-4.5 max-sm:pb-10',
          'sm:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] sm:gap-x-8 sm:gap-y-9 sm:pb-13 sm:[grid-template-areas:"title_figure"_"words_figure"_"layers_layers"]',
          'lg:grid-cols-[minmax(0,1fr)_minmax(0,0.58fr)_minmax(0,0.46fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,0.56fr)_minmax(0,0.5fr)] lg:items-center lg:gap-x-6 lg:gap-y-7 lg:pb-16 lg:[grid-template-areas:"title_figure_layers"_"words_figure_layers"]',
        )}
      >
        <h1
          id="home-title"
          className="pop-display m-0 grid self-end justify-items-start text-(length:--pop-type-9xl) leading-pop-tight [grid-area:title] sm:text-(length:--pop-type-10xl) lg:pr-8 lg:text-(length:--pop-type-hero)"
        >
          <span className="mb-5.5 flex h-7.5 w-max max-w-full -rotate-2 items-center rounded-full border-2 border-pop-line bg-pop-white px-3 font-mono text-(length:--pop-type-2xs) leading-none font-medium tracking-wider text-pop-ink uppercase shadow-pop-xs sm:mb-6.5 sm:h-8 sm:text-xs lg:mb-7 lg:h-8.5 lg:px-3.5 lg:text-(length:--pop-type-xs)">
            {t('Free photo editor for Mac and Windows')}
          </span>
          {withPart(
            t('Just {say}'),
            'say',
            <Say className="mt-[0.06em] -rotate-4 bg-pop-violet text-pop-white">
              {t('say it.')}
            </Say>,
          )}
        </h1>
        <div className="grid content-start justify-items-start gap-7 [grid-area:words] lg:pr-8">
          <p className="m-0 max-w-135 text-lg text-pop-on-field-soft text-pretty max-sm:text-(length:--pop-type-md) sm:max-lg:text-(length:--pop-type-md)">
            {t(
              'A photo editor and design app with layers, masks, retouching, type and vectors. Ask an AI, and it builds the same layers you would, so you can open each one and change it.',
            )}
          </p>
          <div className="flex flex-wrap gap-3.5 max-sm:grid max-sm:w-full max-sm:gap-3 sm:max-lg:grid sm:max-lg:justify-items-start sm:max-lg:gap-3">
            <Download
              t={t}
              size="lg"
              className={cn(
                POP_BUTTON,
                POP_PRIMARY,
                'disabled:opacity-100 max-sm:w-full lg:px-5.5 lg:text-base',
              )}
            />
            <Link
              href={samples}
              className={cn(
                POP_BUTTON,
                POP_SECONDARY,
                'max-sm:w-full lg:px-5.5 lg:text-base',
              )}
            >
              {t('See the samples')}
            </Link>
          </div>
        </div>
        <LayerPicker
          sample={album}
          picks={HOME_SAMPLES.album.picks}
          asked={HOME_SAMPLES.album.asked}
          figureClassName="[grid-area:figure] max-sm:mt-1"
          layersClassName="[grid-area:layers]"
        />
      </div>
    </section>
  );
}

/** Pop art behind the first screen: halftone dots, a white sun, a star that wobbles. */
function HeroArt() {
  return (
    <>
      <div
        aria-hidden
        className="pop-dots absolute -right-35 -top-5 size-150 rounded-full opacity-16 max-lg:-right-37.5 max-lg:size-140 max-sm:top-75 max-sm:-right-42.5 max-sm:size-105"
      />
      <div
        aria-hidden
        className="absolute top-25 right-11/50 size-75 rounded-full border-3 border-pop-line bg-pop-white max-lg:hidden"
      />
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        className="pop-wob absolute top-12.5 left-47/100 size-23 max-lg:top-37.5 max-lg:left-82.5 max-lg:size-20 max-sm:top-37.5 max-sm:right-5.5 max-sm:left-auto max-sm:size-16.5"
      >
        <path
          d="M50 2l9 27 28-9-17 24 26 14-29 4 4 29-21-20-21 20 4-29-29-4 26-14-17-24 28 9z"
          className="fill-pop-white stroke-pop-ink"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
}
