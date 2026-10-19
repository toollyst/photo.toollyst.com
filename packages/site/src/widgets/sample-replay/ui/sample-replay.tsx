'use client';

import { Image, Link } from '@photo/editor/host';
import { useLocalePath, useT } from '@photo/editor/i18n';
import { buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { CheckIcon, PauseIcon, PlayIcon } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { type Sample, stepImage } from '../../../entities/sample';

/** How long each step stays before the next, while playing. */
const STEP_MS = 3200;
/** The steps shown with the one being said: the two before it. */
const RECENT = 3;

/**
 * A sample played back step by step (the design canvas, 902): the picture
 * after each step, what Claude said and the tool it called, and every step
 * in a list to jump to. The pictures are drawn already; nothing runs here.
 */
export function SampleReplay({
  sample,
  aside,
}: {
  sample: Sample;
  /** What the list of steps sits beside: the page's title and words. */
  aside: ReactNode;
}) {
  const t = useT();
  const path = useLocalePath();
  const steps = sample.steps;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLElement>(null);

  // Plays on its own unless the reader asked for less motion; after mount,
  // so the static page and the first render agree.
  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      setPlaying(true);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(
      () => setIndex((at) => (at + 1) % steps.length),
      STEP_MS,
    );
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  const pick = (at: number, show = false) => {
    setIndex(at);
    setPlaying(false);
    if (show)
      player.current?.scrollIntoView({
        block: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      });
  };

  const step = steps[index];
  const recent = steps
    .slice(Math.max(0, index - RECENT + 1), index + 1)
    .map((done, at, shown) => ({
      done,
      key: index - shown.length + 1 + at,
      current: at === shown.length - 1,
    }));

  return (
    <div className="grid grid-cols-1 gap-16">
      <section
        ref={player}
        aria-label={t('Replay')}
        className="@container relative grid scroll-mt-4 grid-cols-1 gap-6 overflow-hidden rounded-3xl border bg-muted/30 px-4 pt-8 pb-4 sm:px-6"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_oklab,var(--foreground)_9%,transparent)_1px,transparent_1.2px)] bg-size-[22px_22px]"
        />
        {/* Every step's picture, loaded, one shown: changing steps never blanks.
            The stage fits the widest, each picture fits the stage. */}
        <div
          className="relative w-full"
          style={{
            height: `min(60svh, 38rem, calc(100cqw / ${sample.widest}))`,
          }}
        >
          {steps.map((shown, at) => (
            <Image
              key={shown.name + String(at)}
              src={stepImage(sample, at)}
              alt={
                at === index
                  ? t('Step {n}: {name}', { n: at + 1, name: t(shown.name) })
                  : ''
              }
              fill
              unoptimized
              className={cn(
                'object-contain transition-opacity duration-300 motion-reduce:transition-none',
                at === index ? 'opacity-100' : 'opacity-0',
              )}
            />
          ))}
        </div>

        <div className="relative mx-auto grid w-full max-w-2xl grid-cols-1 justify-items-center gap-3 text-center">
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {t('The request: {request}', { request: t(sample.request) })}
          </p>
          {/* As tall as the longest step's words, so nothing below moves. */}
          <div className="grid w-full grid-cols-1">
            {steps.map((sizer, at) => (
              <p
                key={sizer.name + String(at)}
                aria-hidden
                className="invisible col-start-1 row-start-1 text-lg font-light sm:text-xl tracking-[-0.012em] text-balance [overflow-wrap:anywhere]"
              >
                {t(sizer.say)}
              </p>
            ))}
            <p
              aria-live="polite"
              className="col-start-1 row-start-1 text-lg font-light sm:text-xl tracking-[-0.012em] text-balance [overflow-wrap:anywhere]"
            >
              {t(step.say)}
            </p>
          </div>
          <ul className="flex h-21 flex-col items-center justify-end gap-1.5 text-sm">
            {recent.map(({ done, key, current }) => (
              <li
                key={key}
                className={cn(
                  'flex h-6 items-center gap-2.5 whitespace-nowrap',
                  current ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                <CheckIcon aria-hidden className="size-3.5 text-success" />
                {t(done.name)}
                <span className="font-mono text-xs text-muted-foreground max-sm:hidden">
                  {done.tool}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm whitespace-nowrap text-muted-foreground">
            {t('Step {n} of {count}', { n: index + 1, count: steps.length })}
          </span>
          <fieldset
            aria-label={t('Replay controls')}
            className="m-0 flex h-9 min-w-0 items-center gap-0.5 rounded-lg border bg-background/60 py-0 pr-2 pl-0.5"
          >
            <button
              type="button"
              onClick={() => setPlaying(!playing)}
              aria-label={playing ? t('Pause') : t('Play')}
              title={playing ? t('Pause') : t('Play')}
              className="grid size-7.5 place-items-center rounded-md outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {playing ? (
                <PauseIcon aria-hidden className="size-3.5 fill-current" />
              ) : (
                <PlayIcon aria-hidden className="size-3.5 fill-current" />
              )}
            </button>
            {steps.map((mark, at) => (
              <button
                key={mark.name + String(at)}
                type="button"
                onClick={() => pick(at)}
                aria-label={t(mark.name)}
                title={t(mark.name)}
                aria-current={at === index ? 'step' : undefined}
                className="grid h-7.5 w-4.5 place-items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span
                  className={cn(
                    'h-1.5 rounded-full transition-[width] motion-reduce:transition-none',
                    at === index ? 'w-4' : 'w-1.5',
                    at <= index ? 'bg-brand' : 'bg-foreground/20',
                  )}
                />
              </button>
            ))}
          </fieldset>
          <Link
            href={`${path('/')}#app`}
            className={cn(buttonVariants({ size: 'sm' }), 'whitespace-nowrap')}
          >
            {t('Make one in the Mac app')}
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-12">
        <div className="grid content-start gap-3">{aside}</div>
        <ol className="grid grid-cols-1">
          {steps.map((item, at) => (
            <li key={item.name + String(at)} className="border-b">
              <button
                type="button"
                onClick={() => pick(at, true)}
                aria-current={at === index ? 'step' : undefined}
                className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-baseline gap-3.5 rounded-md py-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span
                  className={cn(
                    'font-mono text-xs',
                    at === index ? 'text-brand' : 'text-muted-foreground',
                  )}
                >
                  {String(at + 1).padStart(2, '0')}
                </span>
                <span className="grid min-w-0 grid-cols-1 gap-1">
                  <span className="whitespace-nowrap">{t(item.name)}</span>
                  <span className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
                    {t(item.say)}
                  </span>
                </span>
                <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground max-sm:hidden">
                  {item.tool}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
