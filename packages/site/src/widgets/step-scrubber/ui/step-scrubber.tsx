'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { PauseIcon, PlayIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { finalImage, type Sample, stepImage } from '../../../entities/sample';

/** How long each step stays while it plays. */
const STEP_MS = 1600;

/**
 * A sample's steps to drag through: the picture after each one, what
 * Claude said and the tool it called. It shows the finished picture until
 * it is touched, then every step's picture lies over it (so dragging never
 * blanks). Play walks through them; with less motion it does not offer to.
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
      else setAt(at + 1);
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, at, last]);

  const play = () => {
    setWoken(true);
    if (playing) setPlaying(false);
    else {
      if (at >= last) setAt(0);
      setPlaying(true);
    }
  };

  return (
    <div
      ref={box}
      className={cn(
        'grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-12',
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
      <div className="grid gap-3 lg:pb-2">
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
              setWoken(true);
              setPlaying(false);
              setAt(Number(event.target.value));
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
        {/* The longest line holds the room, so the page does not move. */}
        <div className="grid">
          {[
            ...sample.steps.map((each) => ({ each, shown: false })),
            {
              each: step,
              shown: true,
            },
          ].map(({ each, shown }) => (
            <p
              key={shown ? 'shown' : each.say}
              aria-hidden={!shown}
              className={cn(
                'col-start-1 row-start-1 grid gap-1.5',
                shown ? 'visible' : 'invisible',
              )}
            >
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium [overflow-wrap:anywhere]">
                  {t(each.name)}
                </span>
                <span className="rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                  {each.tool}
                </span>
              </span>
              <span className="text-muted-foreground text-pretty [overflow-wrap:anywhere]">
                {t(each.say)}
              </span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
