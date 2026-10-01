'use client';

import {
  PhotoDropzone,
  showSamples,
  startTour,
  useAppViewStore,
  useFirstVisitTour,
} from '@photo/editor';
import { useAgents } from '@photo/editor-assistant';
import { Button } from '@photo/ui/components/button';
import {
  CompassIcon,
  LayoutGridIcon,
  PlugZapIcon,
  ShieldCheckIcon,
} from 'lucide-react';

/** The tour points at Pro's windows. */
const inPro = () => useAppViewStore.getState().view === 'pro';

const tourPro = () => {
  useAppViewStore.getState().setView('pro');
  startTour();
};

/** One row of the start page: what it is, and its button. */
function Row({
  id,
  title,
  text,
  children,
}: {
  id: string;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3"
    >
      <div className="grid min-w-0 gap-0.5">
        <h2 id={id} className="font-heading text-base font-semibold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {text}
        </p>
      </div>
      {children}
    </section>
  );
}

/**
 * The Start tab of the desktop app: open photos, the samples, the tour and
 * Connections. The web's Start is its site's page; the app has no site.
 */
export function DesktopStart() {
  useFirstVisitTour(inPro);
  return (
    <article className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-6 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance">
          Toollyst Photo
        </h1>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success/10 px-3 py-1 text-xs font-semibold text-success">
          <ShieldCheckIcon className="size-3.5" />
          Runs on your computer · No uploads
        </span>
      </header>
      <PhotoDropzone />
      <Row
        id="samples"
        title="See recipes on a sample photo"
        text="Ready-made results for Instagram, shop listings, email and more."
      >
        <Button
          variant="outline"
          size="sm"
          data-tour="samples"
          onClick={showSamples}
        >
          <LayoutGridIcon data-icon="inline-start" />
          See samples
        </Button>
      </Row>
      <Row
        id="agents"
        title="Edit with an AI agent"
        text="Claude Code or Claude Desktop can look at your photos and propose edits."
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => useAgents.getState().setOpen(true)}
        >
          <PlugZapIcon data-icon="inline-start" />
          Connections
        </Button>
      </Row>
      <Row id="tour" title="New here?" text="A short tour of the windows.">
        <Button variant="outline" size="sm" onClick={tourPro}>
          <CompassIcon data-icon="inline-start" />
          Take the tour
        </Button>
      </Row>
    </article>
  );
}
