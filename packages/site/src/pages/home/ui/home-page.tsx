'use client';

import {
  PhotoDropzone,
  showSamples,
  startTour,
  useAppViewStore,
  useFeedbackStore,
  useFirstVisitTour,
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
import { siteConfig } from '../../../shared/config/site';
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
import { StepList } from '../../../shared/ui/step-list';
import { ToolDirectory } from '../../../widgets/tool-directory';

import { HOME_FAQ, HOME_STEPS } from '../model/content';

// Mirrors the visible steps and questions, so answer engines can quote them.
const jsonLd = jsonLdGraph([
  organizationSchema(),
  websiteSchema(),
  webApplicationSchema({
    name: siteConfig.name,
    description: siteConfig.description,
    path: '/',
  }),
  howToSchema({ name: 'Edit a photo in your browser', steps: HOME_STEPS }),
  faqSchema(HOME_FAQ),
]);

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

  return (
    <article className="mx-auto grid w-full grid-cols-1 max-w-3xl gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          Free photo editor that runs in your browser
        </h1>
        <p className="max-w-prose text-base text-muted-foreground">
          Open a photo, stack tools on it in any order, and download the result.
        </p>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheckIcon className="size-3.5" />
          Runs on your device · No uploads
        </span>
      </header>

      <PhotoDropzone />

      <section
        aria-labelledby="samples"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
      >
        <div className="grid min-w-0 gap-0.5">
          <h2 id="samples" className="font-heading text-base font-semibold">
            See recipes on a sample photo
          </h2>
          <p className="text-sm text-muted-foreground">
            Ready-made results for Instagram, shop listings, email and more.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          data-tour="samples"
          onClick={showSamples}
        >
          <LayoutGridIcon data-icon="inline-start" />
          See samples
        </Button>
      </section>

      <section
        aria-labelledby="mac-app"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
      >
        <div className="grid min-w-0 gap-0.5">
          <h2 id="mac-app" className="font-heading text-base font-semibold">
            Want more? Get the Mac app
          </h2>
          <p className="text-sm text-muted-foreground">
            The full editor with no ads, and Claude editing your photos with
            you.
          </p>
        </div>
        <Link
          href={DESKTOP_PATH}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <LaptopIcon data-icon="inline-start" />
          See the Mac app
        </Link>
      </section>

      <section aria-labelledby="how-it-works" className="grid gap-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="how-it-works" className="font-heading text-lg font-semibold">
            How it works
          </h2>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={tourPro}
          >
            <CompassIcon data-icon="inline-start" />
            Take the tour
          </Button>
        </div>
        <StepList steps={HOME_STEPS} />
      </section>

      <section aria-labelledby="photo-tools" className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="photo-tools" className="font-heading text-lg font-semibold">
            Photo tools
          </h2>
          <Link
            href={TOOLS_PATH}
            className="shrink-0 rounded-sm text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            See all
          </Link>
        </div>
        <ToolDirectory tools={listedTools} />
      </section>

      <section aria-labelledby="questions" className="grid gap-3">
        <h2 id="questions" className="font-heading text-lg font-semibold">
          Questions
        </h2>
        <FaqList items={HOME_FAQ} />
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm">
        <span className="text-muted-foreground">
          Have an idea or found a bug?
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => useFeedbackStore.getState().openFeedback()}
        >
          Send feedback
        </Button>
      </footer>

      <JsonLd data={jsonLd} />
    </article>
  );
}
