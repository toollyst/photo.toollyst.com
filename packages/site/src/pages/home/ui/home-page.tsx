import { DEFAULT_LOCALE, type Locale, translatorFor } from '@photo/editor/i18n';
import { buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { AiMark } from '@photo/ui-scene';
import { MouseIcon, PlayIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { SAMPLES, sampleById } from '../../../entities/sample';
import { Download } from '../../../shared/ui/download';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SiteHeader } from '../../../shared/ui/site-header';
import { StepList } from '../../../shared/ui/step-list';
import { LayerStory } from '../../../widgets/layer-story';
import { SampleWall } from '../../../widgets/sample-wall';

import { aiModes, homeFaq, homeJsonLd, pairSteps } from '../model/content';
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

/** How the hero's lines arrive on load, one after another (each adds its delay). */
const ARRIVE =
  'animate-in fade-in-0 slide-in-from-bottom-3 duration-700 ease-out fill-mode-both motion-reduce:animate-none';

/**
 * The site's home: the desktop app's page (the design canvas, 901). The
 * first screen is a finished sample beside the hero; scrolling, it comes
 * apart into its layers, each told in turn. Then the two ways in (by hand,
 * by saying it), how an AI connects and questions, and at the end every
 * sample on a wall with the download to come. The web has no editor.
 */
export function HomePage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  const ad = sampleById('product-ad') ?? SAMPLES[0];
  const house = sampleById('dusk-house') ?? SAMPLES[0];
  return (
    // `data-page-text`: the page's titles wrap like its sentences.
    <div data-page-text className="flex w-full flex-1 flex-col font-studio">
      <SiteHeader locale={locale} />

      <main className="grid grid-cols-1 gap-32 sm:gap-44">
        <LayerStory
          sample={house}
          hero={
            <div className="grid content-start justify-items-start gap-6 sm:gap-7">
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
                className="text-[clamp(2.75rem,5.6vw,6rem)] leading-[0.94] font-light tracking-[-0.05em] text-balance"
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
                  'max-w-xl text-muted-foreground text-pretty delay-225 sm:text-lg',
                  ARRIVE,
                )}
              >
                {t(
                  'A photo editor and design app for Mac and Windows, with layers, masks, retouching, type and vectors. Ask an AI, and it builds the same layers you would, so you can open each one and change it.',
                )}
              </p>
              <div
                className={cn(
                  'flex flex-wrap items-center gap-x-4 gap-y-3 delay-300',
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
              <p
                className={cn(
                  'flex items-center gap-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground delay-500 max-sm:hidden motion-reduce:hidden',
                  ARRIVE,
                )}
              >
                <MouseIcon aria-hidden className="size-4" />
                {t('Scroll, and the picture comes apart into its layers')}
              </p>
            </div>
          }
        />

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

        <section id="samples" aria-labelledby="home-start">
          <SampleWall t={t} locale={locale} samples={SAMPLES}>
            <div className="grid justify-items-center gap-7 text-center">
              <span className="font-mono text-xs tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase">
                {t('{count} samples · every step recorded', {
                  count: SAMPLES.length,
                })}
              </span>
              <h2
                id="home-start"
                className="text-[clamp(2.75rem,7.6vw,6.5rem)] leading-[0.95] font-light tracking-[-0.05em] text-balance"
              >
                <span className="block">{t('All made in the app.')}</span>{' '}
                <span className={cn('block pb-[0.1em]', AI_TEXT)}>
                  {t('To be continued.')}
                </span>
              </h2>
              <p className="max-w-xl text-lg text-muted-foreground text-pretty">
                {t(
                  'Every picture here was made in the app by an AI, step by step, and each one opens into its layers. Pick one to replay it. The app is almost ready for Mac and Windows.',
                )}
              </p>
              <Download t={t} size="lg" />
            </div>
          </SampleWall>
        </section>
      </main>

      <SiteFooter locale={locale} path="/" />

      <JsonLd data={homeJsonLd(locale)} />
    </div>
  );
}
