'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { AiMark } from '@photo/ui-scene';
import { CheckIcon, PauseIcon, PlayIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { finalImage, type Sample, stepImage } from '../../../entities/sample';

/** How long each step stays while it plays. */
const STEP_MS = 1800;
/** When what the AI did shows, after it has said it. */
const ANSWER_MS = 450;

/** A message as it comes into the chat, when the chat has just grown. */
const RISE =
  'animate-in fade-in-0 slide-in-from-bottom-3 duration-300 fill-mode-both motion-reduce:animate-none';

/**
 * A sample's steps to drag through: the picture after each one beside the
 * conversation that made it, rising like a chat: the person's request on
 * the right, then on the left, as the AI's own turns, what it said for
 * each step and what it did (the step, the tool it called). It shows the
 * finished picture until touched, then every step's picture lies over it
 * (so dragging never blanks). Play walks through them; with less motion
 * it does not offer to.
 */
export function StepScrubber({
  sample,
  className,
}: {
  sample: Sample;
  className?: string;
}) {
  const t = useT();
  const last = sample.steps.length - 1;
  const [at, setAt] = useState(last);
  const [woken, setWoken] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Whether the chat just grew by a step: only then does its newest rise.
  const [grew, setGrew] = useState(false);
  const step = sample.steps[at];
  const box = useRef<HTMLDivElement>(null);

  // The steps' pictures load as it comes near, not with the page.
  useEffect(() => {
    const node = box.current;
    if (!node || woken) return;
    const near = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setWoken(true);
      },
      { rootMargin: '400px' },
    );
    near.observe(node);
    return () => near.disconnect();
  }, [woken]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (at >= last) setPlaying(false);
      else {
        setGrew(true);
        setAt(at + 1);
      }
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, at, last]);

  const play = () => {
    setWoken(true);
    if (playing) setPlaying(false);
    else {
      if (at >= last) {
        setGrew(true);
        setAt(0);
      }
      setPlaying(true);
    }
  };

  return (
    <div
      ref={box}
      className={cn(
        'grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12',
        className,
      )}
    >
      <div
        className="relative w-full overflow-hidden rounded-3xl bg-muted"
        style={{ aspectRatio: `${sample.widest} / 1` }}
      >
        <Image
          src={finalImage(sample)}
          alt={t(sample.title)}
          fill
          unoptimized
          className="object-contain"
        />
        {woken
          ? sample.steps
              .slice(0, last)
              .map((each, index) => (
                <Image
                  key={each.name}
                  src={stepImage(sample, index)}
                  alt=""
                  fill
                  unoptimized
                  className={cn(
                    'bg-muted object-contain',
                    index === at ? 'opacity-100' : 'opacity-0',
                  )}
                />
              ))
          : null}
      </div>
      <div className="grid min-w-0 grid-rows-[minmax(0,1fr)_auto] gap-4 max-lg:h-[28rem]">
        {/* The chat holds no height of its own: the picture sets the row's,
            and the newest messages sit at the bottom, the oldest going up
            and out of sight. */}
        <div className="relative min-h-0">
          <ol
            aria-label={t('Conversation')}
            className="absolute inset-0 flex flex-col justify-end gap-3 overflow-hidden text-[15px] [mask-image:linear-gradient(to_bottom,transparent,#000_4rem)]"
          >
            <li className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 [overflow-wrap:anywhere]">
              {t(sample.request)}
            </li>
            {sample.steps.slice(0, at + 1).map((each, index) => {
              const rise = grew && index === at;
              return (
                <li key={each.name} className="flex items-start gap-2.5">
                  <span className={cn('mt-2.5 shrink-0', rise && RISE)}>
                    <AiMark dot={3} />
                  </span>
                  <div className="grid max-w-[88%] min-w-0 justify-items-start gap-1.5">
                    <p
                      className={cn(
                        'rounded-2xl rounded-tl-md border bg-card px-3.5 py-2.5 text-pretty [overflow-wrap:anywhere]',
                        rise && RISE,
                      )}
                    >
                      {t(each.say)}
                    </p>
                    <p
                      className={cn(
                        'flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-sm text-muted-foreground',
                        rise && RISE,
                      )}
                      style={
                        rise ? { animationDelay: `${ANSWER_MS}ms` } : undefined
                      }
                    >
                      <CheckIcon
                        aria-hidden
                        className="size-3.5 shrink-0 text-success"
                      />
                      <span className="text-foreground [overflow-wrap:anywhere]">
                        {t(each.name)}
                      </span>
                      <span className="rounded-md border px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap">
                        {each.tool}
                      </span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={play}
            aria-label={playing ? t('Pause') : t('Play the steps')}
            className="grid size-9 shrink-0 place-items-center rounded-full border bg-background outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:hidden"
          >
            {playing ? (
              <PauseIcon aria-hidden className="size-3.5 fill-current" />
            ) : (
              <PlayIcon aria-hidden className="size-3.5 fill-current" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={last}
            value={at}
            onChange={(event) => {
              const next = Number(event.target.value);
              setWoken(true);
              setPlaying(false);
              setGrew(next > at);
              setAt(next);
            }}
            aria-label={t('Steps')}
            aria-valuetext={t('Step {n} of {count}: {name}', {
              n: at + 1,
              count: last + 1,
              name: t(step.name),
            })}
            className="h-9 min-w-0 flex-1 cursor-pointer accent-brand"
          />
          <span className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
            {t('{n} / {count}', { n: at + 1, count: last + 1 })}
          </span>
        </div>
      </div>
    </div>
  );
}
