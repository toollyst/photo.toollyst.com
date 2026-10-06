'use client';

import {
  PhotoDropzone,
  showSamples,
  startTour,
  useAppViewStore,
  useFeedbackStore,
  useFirstVisitTour,
  useLocale,
  useLocalePath,
  useT,
} from '@photo/editor';
import { Link } from '@photo/editor/host';
import { listedTools } from '@photo/engine-tools';
import { Button, buttonVariants } from '@photo/ui/components/button';
import {
  CompassIcon,
  LaptopIcon,
  LayoutGridIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { siteConfig, siteDescription } from '../../../shared/config/site';
import {
  DESKTOP_PATH,
  faqSchema,
  howToSchema,
  jsonLdGraph,
  organizationSchema,
  TOOLS_PATH,
  webApplicationSchema,
  websiteSchema,
} from '../../../shared/lib/seo';
import { FaqList } from '../../../shared/ui/faq-list';
import { JsonLd } from '../../../shared/ui/json-ld';
import { LocaleLinks } from '../../../shared/ui/locale-links';
import { StepList } from '../../../shared/ui/step-list';
import { ToolDirectory } from '../../../widgets/tool-directory';

import { homeFaq, homeSteps } from '../model/content';

/** Start tab content: what the app does, a drop target and answers. Rendered into the static HTML. */
/** The tour points at Pro's windows. */
const inPro = () => useAppViewStore.getState().view === 'pro';

/** Shows the windows the tour points at, then starts it. */
const tourPro = () => {
  useAppViewStore.getState().setView('pro');
  startTour();
};

export function HomePage() {
  useFirstVisitTour(inPro);
  const t = useT();
  const locale = useLocale();
  const path = useLocalePath();
  const steps = homeSteps(t);
  const faq = homeFaq(t);

  // Mirrors the visible steps and questions, so answer engines can quote them.
  const jsonLd = jsonLdGraph([
    organizationSchema(),
    websiteSchema(locale),
    webApplicationSchema({
      name: siteConfig.name,
      description: siteDescription(locale),
      path: '/',
      locale,
    }),
    howToSchema({ name: t('Edit a photo in your browser'), steps }),
    faqSchema(faq),
  ]);

  return (
    <article className="mx-auto grid w-full grid-cols-1 max-w-3xl gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          {t('Free photo editor that runs in your browser')}
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          {t(
            'Open a photo, stack tools on it in any order, and download the result.',
          )}
        </p>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheckIcon className="size-3.5" />
          {t('Runs on your device · No uploads')}
        </span>
      </header>

      <PhotoDropzone />

      <section
        aria-labelledby="samples"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
      >
        <div className="grid min-w-0 gap-0.5">
          <h2 id="samples" className="font-heading text-base font-semibold">
            {t('See recipes on a sample photo')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'Ready-made results for Instagram, shop listings, email and more.',
            )}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          data-tour="samples"
          onClick={showSamples}
        >
          <LayoutGridIcon data-icon="inline-start" />
          {t('See samples')}
        </Button>
      </section>

      <section
        aria-labelledby="mac-app"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
      >
        <div className="grid min-w-0 gap-0.5">
          <h2 id="mac-app" className="font-heading text-base font-semibold">
            {t('Want more? Get the Mac app')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'The full editor with no ads, and Claude editing your photos with you.',
            )}
          </p>
        </div>
        <Link
          href={path(DESKTOP_PATH)}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <LaptopIcon data-icon="inline-start" />
          {t('See the Mac app')}
        </Link>
      </section>

      <section aria-labelledby="how-it-works" className="grid gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="how-it-works" className="font-heading text-lg font-semibold">
            {t('How it works')}
          </h2>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={tourPro}
          >
            <CompassIcon data-icon="inline-start" />
            {t('Take the tour')}
          </Button>
        </div>
        <StepList steps={steps} />
      </section>

      <section aria-labelledby="photo-tools" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="photo-tools" className="font-heading text-lg font-semibold">
            {t('Photo tools')}
          </h2>
          <Link
            href={path(TOOLS_PATH)}
            className="shrink-0 rounded-sm text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {t('See all')}
          </Link>
        </div>
        <ToolDirectory tools={listedTools} locale={locale} />
      </section>

      <section aria-labelledby="questions" className="grid gap-3">
        <h2 id="questions" className="font-heading text-lg font-semibold">
          {t('Questions')}
        </h2>
        <FaqList items={faq} />
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm">
        <span className="text-muted-foreground">
          {t('Have an idea or found a bug?')}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => useFeedbackStore.getState().openFeedback()}
        >
          {t('Send feedback')}
        </Button>
      </footer>

      <LocaleLinks locale={locale} path="/" />

      <JsonLd data={jsonLd} />
    </article>
  );
}
