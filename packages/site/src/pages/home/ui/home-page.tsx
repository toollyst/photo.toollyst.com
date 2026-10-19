import { Link } from '@photo/editor/host';
import {
  DEFAULT_LOCALE,
  type Locale,
  localePath,
  translatorFor,
} from '@photo/editor/i18n';
import { DotOrb } from '@photo/ui-scene';
import {
  FolderOpenIcon,
  LayersIcon,
  PlayIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from 'lucide-react';

import { SAMPLES, SampleCard, samplePath } from '../../../entities/sample';
import { siteConfig } from '../../../shared/config/site';
import { Download } from '../../../shared/ui/download';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { SiteFooter } from '../../../shared/ui/site-footer';
import { SITE_LINK, SiteHeader } from '../../../shared/ui/site-header';
import { StepList } from '../../../shared/ui/step-list';

import { appFeatures, homeFaq, homeJsonLd, pairSteps } from '../model/content';

const ICONS = {
  hand: LayersIcon,
  claude: SparklesIcon,
  finder: FolderOpenIcon,
  mac: ShieldCheckIcon,
} as const;

/**
 * The site's home (docs: the design canvas, 901): the Mac app at the top,
 * what Claude made in it (samples to replay), what it does, how Claude pairs
 * with it, questions. The web has no editor.
 */
export function HomePage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  return (
    <div className="flex w-full flex-1 flex-col">
      <SiteHeader t={t}>
        <span className="flex-1 font-medium whitespace-nowrap">
          {siteConfig.name}
        </span>
        <nav
          aria-label={t('Sections')}
          className="flex items-center gap-6 text-sm max-sm:hidden"
        >
          <a href="#samples" className={SITE_LINK}>
            {t('Samples')}
          </a>
          <a href="#app" className={SITE_LINK}>
            {t('The app')}
          </a>
          <a href="#claude" className={SITE_LINK}>
            {t('Pair Claude')}
          </a>
          <a href="#questions" className={SITE_LINK}>
            {t('Questions')}
          </a>
        </nav>
      </SiteHeader>

      <main className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-20 px-4 pb-24 lg:px-8">
        <section
          aria-labelledby="home-title"
          className="flex flex-col items-center gap-4 overflow-x-clip pt-4 text-center"
        >
          <DotOrb state="off" size="min(26rem, 72vw)" />
          <h1
            id="home-title"
            className="text-4xl font-light tracking-[-0.025em] text-balance lg:text-5xl"
          >
            {t('Edit by hand. Or just say it.')}
          </h1>
          <p className="max-w-xl text-base text-muted-foreground">
            {t(
              'Toollyst Photo for Mac has layers, masks, retouching, text and shapes. Pair Claude and it sets the same layers, so you can open every one and change it.',
            )}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <Download t={t} size="lg" />
            <Link
              href={localePath(locale, samplePath(SAMPLES[0]))}
              className="flex h-11 items-center gap-2 rounded-full px-1 text-[15px] whitespace-nowrap text-muted-foreground underline-offset-4 transition-colors outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <PlayIcon aria-hidden className="size-3.5 fill-current" />
              {t('Watch Claude make a poster')}
            </Link>
          </div>
        </section>

        <section
          id="samples"
          aria-labelledby="home-samples"
          className="grid scroll-mt-4 gap-5"
        >
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2
              id="home-samples"
              className="text-2xl font-normal tracking-tight whitespace-nowrap"
            >
              {t('See how it was made')}
            </h2>
            <p className="min-w-0 flex-[1_1_20rem] text-muted-foreground">
              {t(
                'Claude made each of these in the app. Watch every step it took, and every check it ran.',
              )}
            </p>
          </div>
          {/* Columns by the room there is; each card in its picture's shape. */}
          <ul className="columns-[16rem] gap-5">
            {SAMPLES.map((sample) => (
              <li key={sample.id} className="mb-6 break-inside-avoid">
                <SampleCard
                  t={t}
                  sample={sample}
                  href={localePath(locale, samplePath(sample))}
                />
              </li>
            ))}
          </ul>
        </section>

        <section id="app" aria-labelledby="home-app" className="grid gap-5">
          <h2 id="home-app" className="text-2xl font-normal tracking-tight">
            {t('The app')}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(14rem,100%),1fr))] gap-4">
            {appFeatures(t).map((feature) => {
              const Icon = ICONS[feature.id];
              return (
                <li
                  key={feature.id}
                  className="grid min-w-0 grid-cols-1 content-start gap-2 rounded-2xl border bg-card p-5"
                >
                  <Icon className="size-4 text-brand" aria-hidden />
                  <h3 className="text-[15px] font-medium whitespace-nowrap">
                    {feature.title}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {feature.text}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          id="claude"
          aria-labelledby="home-claude"
          className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12"
        >
          <div className="grid content-start gap-3">
            <h2
              id="home-claude"
              className="text-2xl font-normal tracking-tight"
            >
              {t('Pair Claude')}
            </h2>
            <p className="text-muted-foreground">
              {t(
                'Claude Desktop or Claude Code connects to the app on your Mac. You choose what it may do: look only, suggest changes you keep or discard, or make changes.',
              )}
            </p>
          </div>
          <StepList steps={pairSteps(t)} />
        </section>

        <section
          id="questions"
          aria-labelledby="home-questions"
          className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12"
        >
          <h2
            id="home-questions"
            className="text-2xl font-normal tracking-tight"
          >
            {t('Questions')}
          </h2>
          <FaqList items={homeFaq(t)} />
        </section>
      </main>

      <SiteFooter locale={locale} path="/" />

      <JsonLd data={homeJsonLd(locale)} />
    </div>
  );
}
