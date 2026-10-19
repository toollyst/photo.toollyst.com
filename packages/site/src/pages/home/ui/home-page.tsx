import {
  DEFAULT_LOCALE,
  type Locale,
  type Translate,
  translatorFor,
} from '@photo/editor/i18n';
import { Button, buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { DotOrb } from '@photo/ui-scene';
import {
  FolderOpenIcon,
  LaptopIcon,
  LayersIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from 'lucide-react';

import { siteConfig } from '../../../shared/config/site';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { LocaleLinks } from '../../../shared/ui/locale-links';
import { StepList } from '../../../shared/ui/step-list';

import { appFeatures, homeFaq, homeJsonLd, pairSteps } from '../model/content';

const ICONS = {
  hand: LayersIcon,
  claude: SparklesIcon,
  finder: FolderOpenIcon,
  mac: ShieldCheckIcon,
} as const;

const NAV_LINK =
  'rounded-sm whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40';

/** The download, or that it is coming when there is no release yet. */
function Download({ t, size }: { t: Translate; size?: 'sm' | 'lg' }) {
  const url = siteConfig.desktopDownload.mac;
  const big = size === 'lg' && 'h-11 rounded-full px-5 text-[15px]';
  return url ? (
    <a href={url} className={cn(buttonVariants({ size }), big)}>
      <LaptopIcon data-icon="inline-start" />
      {t('Download for Mac')}
    </a>
  ) : (
    <Button disabled size={size} className={cn(big || undefined)}>
      <LaptopIcon data-icon="inline-start" />
      {t('Coming soon for Mac')}
    </Button>
  );
}

/**
 * The site's home (docs: the design canvas, 901): the Mac app at the top,
 * what it does, how Claude pairs with it, questions. The web has no editor.
 */
export function HomePage({ locale = DEFAULT_LOCALE }: { locale?: Locale }) {
  const t = translatorFor(locale);
  return (
    <div className="flex w-full flex-1 flex-col">
      <header className="flex h-15 items-center gap-6 px-4 lg:px-10">
        <span className="flex-1 font-medium whitespace-nowrap">
          {siteConfig.name}
        </span>
        <nav
          aria-label={t('Sections')}
          className="flex items-center gap-6 text-sm max-sm:hidden"
        >
          <a href="#app" className={NAV_LINK}>
            {t('The app')}
          </a>
          <a href="#claude" className={NAV_LINK}>
            {t('Pair Claude')}
          </a>
          <a href="#questions" className={NAV_LINK}>
            {t('Questions')}
          </a>
        </nav>
        <Download t={t} size="sm" />
      </header>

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
          <div className="mt-2">
            <Download t={t} size="lg" />
          </div>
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

      <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-4 py-6 text-sm text-muted-foreground lg:px-10">
        <span className="flex-1 whitespace-nowrap">{siteConfig.name}</span>
        <LocaleLinks locale={locale} path="/" />
      </footer>

      <JsonLd data={homeJsonLd(locale)} />
    </div>
  );
}
