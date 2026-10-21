import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
import { buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { AiMark, DotOrb } from '@photo/ui-scene';
import { PlayIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  SAMPLES,
  type Sample,
  type SampleKind,
  sampleById,
} from '../../../entities/sample';
import { Download } from '../../../shared/ui/download';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SiteHeader } from '../../../shared/ui/site-header';
import { StepList } from '../../../shared/ui/step-list';
import { AppShowcase } from '../../../widgets/app-showcase';
import { BeforeAfter } from '../../../widgets/before-after';
import { SampleStrip } from '../../../widgets/sample-strip';
import { StepScrubber } from '../../../widgets/step-scrubber';

import {
  aiModes,
  homeFaq,
  homeJsonLd,
  pairSteps,
  SHOWCASE,
} from '../model/content';
import { CHAPTER_CSS, Chapter, FeatureCaption } from './chapters';
import { HandPanel, SayPanel } from './ways';

/** The orb's four colours, across the words that are the AI's. */
const AI_TEXT =
  'bg-[linear-gradient(100deg,var(--orb-1),var(--orb-2)_38%,var(--orb-3)_68%,var(--orb-4))] bg-clip-text text-transparent';

/** A section's small name over its title. */
function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
      {children}
    </span>
  );
}

function SectionTitle({
  id,
  eyebrow,
  title,
  text,
}: {
  id: string;
  eyebrow: string;
  title: string;
  text?: string;
}) {
  return (
    <div className="grid max-w-3xl content-start gap-4">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2
        id={id}
        className="text-[clamp(2rem,4.4vw,3.25rem)] leading-[1.05] font-light tracking-[-0.035em] text-balance"
      >
        {title}
      </h2>
      {text ? (
        <p className="max-w-2xl text-lg text-muted-foreground text-pretty">
          {text}
        </p>
      ) : null}
    </div>
  );
}

/** A chapter's samples but its featured one, in the order they were made. */
const othersOf = (kind: SampleKind, featured: Sample) =>
  SAMPLES.filter((sample) => sample.kind === kind && sample !== featured);

/** How the hero's lines arrive on load, one after another (each adds its delay). */
const ARRIVE =
  'animate-in fade-in-0 slide-in-from-bottom-3 duration-700 ease-out fill-mode-both motion-reduce:animate-none';

/**
 * The site's home: the desktop app's page (the design canvas, 901). The
 * app at work at the top (an AI making samples in its window), then the
 * samples in three chapters (photos, design, many photos): they are the
 * page's account of what the app does, each one a recording to replay.
 * Then the two ways in (by hand, by saying it), how an AI connects,
 * questions, and the download to come. The web has no editor.
 */
export function HomePage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  const ad = sampleById('product-ad') ?? SAMPLES[0];
  const house = sampleById('dusk-house') ?? SAMPLES[0];
  const brand = sampleById('noodle-brand') ?? SAMPLES[0];
  const shop = sampleById('shop-listing') ?? SAMPLES[0];
  const showcase = SHOWCASE.flatMap((id) => sampleById(id) ?? []);
  return (
    // `data-page-text`: the page's titles wrap like its sentences.
    <div data-page-text className="flex w-full flex-1 flex-col font-studio">
      <style>{CHAPTER_CSS}</style>
      <SiteHeader locale={locale} />

      <main className="grid grid-cols-1 gap-32 pb-32 sm:gap-44">
        <section
          aria-labelledby="home-title"
          className="relative isolate overflow-x-clip px-4 pt-10 sm:pt-16 lg:px-8"
        >
          {/* The orb's light behind the window, and the app's dot grid. */}
          <div
            aria-hidden
            className="absolute inset-x-0 top-[22rem] -z-10 h-[52rem] opacity-70 blur-3xl [background:radial-gradient(38%_42%_at_24%_50%,color-mix(in_oklab,var(--orb-1)_55%,transparent),transparent_70%),radial-gradient(36%_40%_at_78%_46%,color-mix(in_oklab,var(--orb-2)_50%,transparent),transparent_70%),radial-gradient(34%_36%_at_54%_80%,color-mix(in_oklab,var(--orb-4)_40%,transparent),transparent_70%),radial-gradient(30%_30%_at_60%_30%,color-mix(in_oklab,var(--orb-3)_40%,transparent),transparent_70%)]"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-[radial-gradient(var(--dot)_1px,transparent_1.2px)] bg-size-[22px_22px] [mask-image:linear-gradient(to_bottom,#000_0%,transparent_38rem)]"
          />
          <div className="mx-auto grid max-w-4xl justify-items-center gap-7 text-center">
            <span
              className={cn(
                'flex h-8 items-center gap-2.5 rounded-full border bg-background/70 px-3.5 text-[13px] whitespace-nowrap backdrop-blur',
                ARRIVE,
              )}
            >
              <AiMark dot={4} />
              {t('Toollyst Photo for Mac and Windows')}
            </span>
            <h1
              id="home-title"
              className="text-[clamp(3rem,8.4vw,7.25rem)] leading-[0.94] font-light tracking-[-0.05em] text-balance"
            >
              <span className={cn('block delay-75', ARRIVE)}>
                {t('Edit by hand.')}
              </span>{' '}
              <span
                className={cn('block pb-[0.1em] delay-150', ARRIVE, AI_TEXT)}
              >
                {t('Or just say it.')}
              </span>
            </h1>
            <p
              className={cn(
                'max-w-2xl text-lg text-muted-foreground text-pretty delay-225 sm:text-xl',
                ARRIVE,
              )}
            >
              {t(
                'A photo editor and design app for Mac and Windows, with layers, masks, retouching, type and vectors. Ask an AI, and it builds the same layers you would, so you can open each one and change it.',
              )}
            </p>
            <div
              className={cn(
                'flex flex-wrap items-center justify-center gap-x-4 gap-y-3 delay-300',
                ARRIVE,
              )}
            >
              <a
                href="#samples"
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'h-11 rounded-full px-5 text-[15px]',
                )}
              >
                <PlayIcon data-icon="inline-start" className="fill-current" />
                {t('Watch the samples')}
              </a>
              <Download t={t} size="lg" variant="outline" />
            </div>
            <p
              className={cn(
                'font-mono text-xs whitespace-nowrap text-muted-foreground delay-375',
                ARRIVE,
              )}
            >
              {t('Free · No ads · Your photos stay on your computer')}
            </p>
          </div>
          <div className="mx-auto mt-16 max-w-6xl sm:mt-20">
            <AppShowcase samples={showcase} />
          </div>
        </section>

        <div
          id="samples"
          className="@container grid scroll-mt-8 grid-cols-1 gap-32 sm:gap-44"
        >
          <Chapter
            id="home-photos"
            name={t('Photos')}
            title={t('Retouch, relight, remove. Just ask.')}
            text={t(
              'Skin, sky, colour and the people who walked into the shot. The AI uses the models on your computer, checks what it did and fixes what it missed.',
            )}
          >
            <div className="site-rise relative grid gap-4 md:block">
              <FeatureCaption t={t} locale={locale} sample={house} />
              <BeforeAfter
                sample={house}
                className="rounded-3xl md:aspect-[16/9]"
              />
            </div>
            <SampleStrip samples={othersOf('photo', house)} />
          </Chapter>

          <Chapter
            id="home-design"
            name={t('Design')}
            title={t('Posters, logos and charts. Vector to the last point.')}
            text={t(
              'Type on a path, shapes, graphs and Image Trace. Every layer stays open to change, and the SVG comes out clean.',
            )}
          >
            <div className="site-rise grid grid-cols-1 gap-6">
              <StepScrubber sample={brand} />
              <FeatureCaption
                t={t}
                locale={locale}
                sample={brand}
                request={false}
              />
            </div>
            <SampleStrip samples={othersOf('design', brand)} />
          </Chapter>

          <Chapter
            id="home-photos-many"
            name={t('Many photos')}
            title={t('One look across every shot.')}
            text={t(
              'Copy a look, match the light, lay them out together. Synced settings, done for you, and still yours to adjust.',
            )}
          >
            <div className="site-rise relative grid gap-4 md:block">
              <FeatureCaption t={t} locale={locale} sample={shop} />
              <BeforeAfter
                sample={shop}
                className="rounded-3xl md:aspect-[16/9]"
              />
            </div>
            <SampleStrip samples={othersOf('photos', shop)} />
          </Chapter>
        </div>

        <section
          id="app"
          aria-labelledby="home-ways"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:px-8"
        >
          <SectionTitle
            id="home-ways"
            eyebrow={t('Two ways in')}
            title={t('Your hands or your words. The same layers.')}
          />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="grid min-w-0 grid-cols-1 content-start gap-8 rounded-3xl border bg-card p-6 sm:p-8">
              <div className="grid gap-2">
                <h3 className="text-2xl font-light tracking-tight whitespace-nowrap">
                  {t('By hand')}
                </h3>
                <p className="text-muted-foreground text-pretty">
                  {t(
                    'Layers, masks, blend modes, retouching, type and shapes, with the keys you know. Every setting is there to open.',
                  )}
                </p>
              </div>
              <HandPanel t={t} sample={ad} />
            </div>
            <div className="grid min-w-0 grid-cols-1 content-start gap-8 rounded-3xl border bg-card p-6 sm:p-8">
              <div className="grid gap-2">
                <h3
                  className={cn(
                    'w-fit text-2xl font-light tracking-tight whitespace-nowrap',
                    AI_TEXT,
                  )}
                >
                  {t('Or just say it')}
                </h3>
                <p className="text-muted-foreground text-pretty">
                  {t(
                    'Tell the AI what you want. It adds the layers you would, checks its work, and you keep what it suggests or throw it away.',
                  )}
                </p>
              </div>
              <SayPanel t={t} sample={ad} />
            </div>
          </div>
        </section>

        <section
          id="ai"
          aria-labelledby="home-ai"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:px-8"
        >
          <SectionTitle
            id="home-ai"
            eyebrow={t('Connect AI')}
            title={t('You decide what the AI may do.')}
            text={t(
              'AI apps connect to the app on your computer over MCP. Change your mind at any time; it applies from the next thing the AI does.',
            )}
          />
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <ul className="grid content-start gap-2">
              {aiModes(t).map((mode) => (
                <li
                  key={mode.name}
                  className="grid gap-1 rounded-2xl border bg-card px-5 py-4"
                >
                  <span className="font-medium whitespace-nowrap">
                    {mode.name}
                  </span>
                  <p className="text-sm text-muted-foreground">{mode.text}</p>
                </li>
              ))}
            </ul>
            <StepList steps={pairSteps(t)} />
          </div>
        </section>

        <section
          id="questions"
          aria-labelledby="home-questions"
          className="mx-auto grid w-full max-w-6xl scroll-mt-8 grid-cols-1 gap-12 px-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:px-8"
        >
          <SectionTitle
            id="home-questions"
            eyebrow={t('Questions')}
            title={t('Before you download')}
          />
          <FaqList items={homeFaq(t)} />
        </section>

        <section
          aria-labelledby="home-start"
          className="relative isolate grid justify-items-center gap-7 overflow-x-clip px-4 text-center"
        >
          <DotOrb state="working" size="min(20rem, 64vw)" />
          <h2
            id="home-start"
            className={cn(
              'pb-[0.1em] text-[clamp(3rem,9vw,7.5rem)] leading-none font-light tracking-[-0.05em]',
              AI_TEXT,
            )}
          >
            {t('To be continued.')}
          </h2>
          <p className="max-w-xl text-lg text-muted-foreground text-pretty">
            {t(
              'The app is almost ready for Mac and Windows. Every sample on this page was made in it, step by step. Wait for it.',
            )}
          </p>
          <Download t={t} size="lg" />
        </section>
      </main>

      <SiteFooter locale={locale} path="/" />

      <JsonLd data={homeJsonLd(locale)} />
    </div>
  );
}
