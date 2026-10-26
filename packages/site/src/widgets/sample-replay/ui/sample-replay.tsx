'use client';

import { Image, Link } from '@photo/editor/host';
import { useLocalePath, useT } from '@photo/editor/i18n';
import { buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { useEffect, useRef, useState } from 'react';

import {
  AiTurn,
  finalImage,
  RequestBubble,
  type Sample,
  stepImage,
} from '../../../entities/sample';
import { usePictureStack } from '../../../shared/lib/picture-stack';

/**
 * A sample told as you scroll (the design canvas, 902): the conversation
 * that made it runs down the page, the person's request then each of the
 * AI's turns (what it said, what it did), and the picture beside it stays
 * in place and shows the step being read, the one crossing the middle of
 * the window (by the request, the finished picture: what it was for).
 * Any turn can be clicked to bring it there. The finished picture is the
 * first screen's and comes first; each step's a little before it is read.
 */
export function SampleReplay({ sample }: { sample: Sample }) {
  const t = useT();
  const path = useLocalePath();
  const steps = sample.steps;
  // Before the first step comes up, what was asked for and what came of it.
  const [index, setIndex] = useState(-1);
  const story = useRef<HTMLOListElement>(null);
  // The steps' pictures, then the finished one (the first screen's).
  const result = steps.length;
  const stack = usePictureStack({
    first: result,
    want: index < 0 ? result : index,
    along: index,
  });
  const shown = stack.shown;

  useEffect(() => {
    const list = story.current;
    if (!list) return;
    const middle = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting)
            setIndex(Number((entry.target as HTMLElement).dataset.step));
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    for (const turn of list.querySelectorAll('[data-step]'))
      middle.observe(turn);
    return () => middle.disconnect();
  }, []);

  const bring = (at: number) => {
    const turn = story.current?.querySelector(`[data-step="${at}"]`);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    turn?.scrollIntoView({
      block: 'center',
      behavior: still ? 'auto' : 'smooth',
    });
  };

  return (
    <section
      aria-label={t('Replay')}
      className="grid grid-cols-1 gap-x-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]"
    >
      {/* The picture holds its place while the conversation goes by: beside
          it on a wide page, over it on a narrow one. */}
      <div className="sticky top-0 z-10 self-start bg-background py-3 lg:top-6 lg:bg-transparent lg:py-0">
        <div className="relative overflow-hidden rounded-3xl border bg-muted/30">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_oklab,var(--foreground)_9%,transparent)_1px,transparent_1.2px)] bg-size-[22px_22px]"
          />
          <div className="relative h-[38svh] w-full lg:h-[min(calc(100svh-7rem),44rem)]">
            <Image
              src={finalImage(sample)}
              alt={shown === result ? t(sample.title) : ''}
              fill
              unoptimized
              {...stack.picture(result)}
              className={cn(
                'object-contain p-4 transition-opacity duration-300 motion-reduce:transition-none',
                shown === result ? 'opacity-100' : 'opacity-0',
              )}
            />
            {steps.map((step, at) =>
              stack.asks(at) ? (
                <Image
                  key={step.name + String(at)}
                  src={stepImage(sample, at)}
                  alt={
                    at === shown
                      ? t('Step {n}: {name}', { n: at + 1, name: t(step.name) })
                      : ''
                  }
                  fill
                  unoptimized
                  {...stack.picture(at)}
                  className={cn(
                    'object-contain p-4 transition-opacity duration-300 motion-reduce:transition-none',
                    at === shown ? 'opacity-100' : 'opacity-0',
                  )}
                />
              ) : null,
            )}
          </div>
          <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-full border bg-background/80 px-3 py-1.5 text-sm backdrop-blur">
            <span className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {index < 0
                ? t('The result')
                : t('{n} / {count}', { n: index + 1, count: steps.length })}
            </span>
            <span className="flex flex-1 gap-1" aria-hidden>
              {steps.map((mark, at) => (
                <span
                  key={mark.name + String(at)}
                  className={cn(
                    'h-1 flex-1 rounded-full',
                    at <= index || index < 0 ? 'bg-brand' : 'bg-foreground/15',
                  )}
                />
              ))}
            </span>
          </div>
        </div>
      </div>

      {/* Room under the last turn only for the picture beside it to stay put
          while that turn crosses the middle: the page goes on below. */}
      <ol
        ref={story}
        aria-label={t('Conversation')}
        className="grid content-start gap-10 pt-6 pb-16 text-[15px] lg:pt-[20svh] lg:pb-[max(4rem,calc(50svh-16rem))]"
      >
        <li data-step={-1}>
          <RequestBubble sample={sample} />
        </li>
        {steps.map((step, at) => (
          <li key={step.name + String(at)} data-step={at}>
            <button
              type="button"
              onClick={() => bring(at)}
              aria-current={at === index ? 'step' : undefined}
              className={cn(
                'w-full rounded-xl p-1.5 outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none',
                at === index ? 'opacity-100' : 'opacity-35 hover:opacity-70',
              )}
            >
              <AiTurn step={step} />
            </button>
          </li>
        ))}
        <li>
          <Link
            href={`${path('/')}#app`}
            className={cn(buttonVariants(), 'whitespace-nowrap')}
          >
            {t('Make one in the app')}
          </Link>
        </li>
      </ol>
    </section>
  );
}
