'use client';

import { ShieldCheckIcon } from 'lucide-react';

import { PhotoDropzone } from '@/src/features/open-photo';
import { useFeedbackStore } from '@/src/features/send-feedback';
import { AdSlot } from '@/src/shared/ui/ad-slot';
import { Button } from '@/src/shared/ui/shadcn/button';

const STEPS = [
  'Open a photo. Drop it here, paste it, or choose a file.',
  'Add tools in the order you want. Drag them to reorder and the output updates on its own.',
  'Download the output, or any step along the way.',
];

const FAQ = [
  [
    'Are my photos uploaded?',
    'No. Everything runs in your browser, so photos never leave your device.',
  ],
  [
    'Where is my history kept?',
    'Only in this browser, in its private file storage (OPFS), and only if you turn history on. It isn’t synced to other devices, and clearing site data removes it.',
  ],
  [
    'Can I change a step later?',
    'Yes. Select any step to change its settings, bypass it, or drag it to a new position. ⌘Z undoes.',
  ],
  ['Is it free?', 'Yes. Toollyst Photo is supported by ads.'],
] as const;

/** Start tab content: what the app does, a drop target and answers. Rendered into the static HTML. */
export function HomePage() {
  return (
    <article className="mx-auto grid w-full grid-cols-1 max-w-3xl gap-8 px-4 py-8 lg:px-8 lg:py-12">
      <header className="grid grid-cols-1 gap-3">
        <h1 className="font-heading text-3xl font-bold tracking-tight text-balance lg:text-4xl">
          Photo tools that run in your browser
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

      <section aria-labelledby="how-it-works" className="grid gap-3">
        <h2 id="how-it-works" className="font-heading text-lg font-semibold">
          How it works
        </h2>
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {STEPS.map((text, index) => (
            <li
              key={text}
              className="grid content-start gap-2 rounded-2xl border p-4 text-sm"
            >
              <span className="grid size-6 place-items-center rounded-lg bg-muted font-mono text-xs font-semibold">
                {index + 1}
              </span>
              {text}
            </li>
          ))}
        </ol>
      </section>

      <AdSlot zone="content" />

      <section aria-labelledby="questions" className="grid gap-3">
        <h2 id="questions" className="font-heading text-lg font-semibold">
          Questions
        </h2>
        <div className="divide-y border-y">
          {FAQ.map(([question, answer]) => (
            <details key={question} className="group py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                {question}
                <span className="font-mono text-muted-foreground group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-2 max-w-prose text-sm text-muted-foreground">
                {answer}
              </p>
            </details>
          ))}
        </div>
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
    </article>
  );
}
