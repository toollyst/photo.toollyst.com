'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { useEffect, useRef, useState } from 'react';

import { type Sample, stepImage } from '../../../entities/sample';

const two = (n: number) => String(n).padStart(2, '0');

/**
 * A sample's steps to drag through (the design canvas, 930): the picture
 * after each one, a track under it with a mark per step and a knob that
 * says which (a slider underneath, so keys and readers move it too). It
 * shows the last step until touched; the others load as it comes near and
 * then lie over it, so dragging never blanks.
 */
export function StepScrubber({
  sample,
  picks,
  className,
}: {
  sample: Sample;
  /** The steps to drag through, by index. */
  picks: readonly number[];
  className?: string;
}) {
  const t = useT();
  const last = picks.length - 1;
  const [at, setAt] = useState(last);
  const [woken, setWoken] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const name = t(sample.steps[picks[at] ?? 0]?.name ?? '');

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

  const along = last > 0 ? (at / last) * 100 : 100;
  return (
    <div ref={box} className={cn('grid min-w-0 gap-6', className)}>
      <div
        className="relative w-full overflow-hidden rounded-[22px] border-4 border-pop-ink bg-pop-white shadow-[10px_10px_0_var(--pop-ink)] sm:shadow-pop-xl"
        style={{ aspectRatio: `${sample.widest} / 1` }}
      >
        <Image
          src={stepImage(sample, picks[last] ?? 0)}
          alt={t(sample.title)}
          fill
          unoptimized
          className="object-cover"
        />
        {woken
          ? picks
              .slice(0, last)
              .map((index, place) => (
                <Image
                  key={index}
                  src={stepImage(sample, index)}
                  alt=""
                  fill
                  unoptimized
                  className={cn(
                    'bg-pop-white object-cover',
                    place === at ? 'opacity-100' : 'opacity-0',
                  )}
                />
              ))
          : null}
        <span className="absolute bottom-3 left-3 inline-flex h-7 items-center rounded-full border-2 border-pop-ink bg-pop-violet px-2.5 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap text-pop-white uppercase">
          {two(at + 1)} / {picks.length} · {name}
        </span>
      </div>
      {/* The track runs under the knob's middle at both ends. */}
      <div className="group/scrub relative h-14">
        <div className="absolute inset-y-0 right-[30px] left-[26px]">
          <div className="absolute top-1/2 -right-[26px] -left-[26px] h-4 -translate-y-1/2 overflow-hidden rounded-full border-3 border-pop-ink bg-pop-white shadow-pop-sm">
            <span
              className="absolute inset-y-0 left-0 border-r-3 border-pop-ink bg-pop-lemon"
              style={{ width: `${along}%` }}
            />
          </div>
          {picks.map((index, place) => (
            <span
              key={index}
              aria-hidden
              className="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-pop-ink"
              style={{ left: `${(place / Math.max(1, last)) * 100}%` }}
            />
          ))}
          <span
            aria-hidden
            className="pop-display absolute top-1/2 grid size-13 -translate-1/2 place-items-center rounded-full border-3 border-pop-ink bg-pop-lemon text-xl tracking-[-0.02em] text-pop-ink shadow-pop-sm transition-[left] duration-150 group-has-[input:focus-visible]/scrub:outline-3 group-has-[input:focus-visible]/scrub:outline-offset-3 group-has-[input:focus-visible]/scrub:outline-pop-white motion-reduce:transition-none"
            style={{ left: `${along}%` }}
          >
            {two(at + 1)}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={at}
          onChange={(event) => {
            setWoken(true);
            setAt(Number(event.target.value));
          }}
          aria-label={t('Steps')}
          aria-valuetext={t('Step {n} of {count}: {name}', {
            n: at + 1,
            count: last + 1,
            name,
          })}
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
        />
      </div>
    </div>
  );
}
