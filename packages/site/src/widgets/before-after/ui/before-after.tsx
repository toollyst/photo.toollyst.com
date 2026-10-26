'use client';

import { Image } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ChevronsLeftRightIcon } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { compareImages, type Sample } from '../../../entities/sample';

/** Where the handle rests, and the sweep it makes once to show it moves. */
const REST = 52;
const SWEEP = [REST, 30, 72, REST];
const SWEEP_MS = 2400;

/** A side's name, a pill at the bottom. */
const TAG =
  'pointer-events-none absolute bottom-3.5 inline-flex h-8 items-center rounded-full border-2 border-pop-line px-3 font-mono text-(length:--pop-type-2xs) tracking-wider whitespace-nowrap uppercase';

/** Ease in and out, 0–1. */
const ease = (x: number) => (1 - Math.cos(Math.PI * x)) / 2;

/**
 * A sample before and after: the photo as it was opened under the finished
 * one (of several photos, one of them; with `sheets`, all of them side by
 * side), a handle between them to drag (a slider underneath, so keys and
 * readers move it too). Its own steps show whole, in the sample's shape;
 * its own pair of one photo fills the frame the page gives it. The first time most of it is in view the handle
 * sweeps once to each side and back, unless it was touched first or motion
 * is reduced. The page gives it its frame (`className`: a sticker's line
 * and shadow, another shape).
 */
export function BeforeAfter({
  sample,
  sheets = false,
  className,
}: {
  sample: Sample;
  /** The first and finished pictures, though it has its own pair of one photo. */
  sheets?: boolean;
  className?: string;
}) {
  const t = useT();
  const [split, setSplit] = useState(REST);
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const sweep = (start: number) => (now: number) => {
      if (touched.current) return;
      const along = Math.min(1, (now - start) / SWEEP_MS) * (SWEEP.length - 1);
      const leg = Math.min(SWEEP.length - 2, Math.floor(along));
      const from = SWEEP[leg];
      setSplit(from + (SWEEP[leg + 1] - from) * ease(along - leg));
      if (along < SWEEP.length - 1) frame = requestAnimationFrame(sweep(start));
    };
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        frame = requestAnimationFrame((now) => sweep(now)(now));
      },
      { threshold: 0.6 },
    );
    seen.observe(element);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  const { before, after } = compareImages(sample, sheets);
  const steps = sheets || !sample.compare;
  return (
    <div
      ref={box}
      onPointerDown={() => {
        touched.current = true;
      }}
      className={cn(
        'group/compare relative w-full overflow-hidden bg-pop-white',
        steps ? 'aspect-(--ratio)' : 'aspect-[4/3] md:aspect-[16/10]',
        className,
      )}
      style={
        steps
          ? ({
              '--ratio': `${sample.width} / ${sample.height}`,
            } as CSSProperties)
          : undefined
      }
    >
      <Image
        src={after}
        alt={t('{title}, after', { title: t(sample.title) })}
        fill
        unoptimized
        className="object-cover object-[50%_38%]"
      />
      <div
        className="absolute inset-0"
        style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
      >
        <Image
          src={before}
          alt={t('{title}, before', { title: t(sample.title) })}
          fill
          unoptimized
          className="object-cover object-[50%_38%]"
        />
      </div>
      <span className={cn(TAG, 'left-3.5 bg-pop-white text-pop-ink')}>
        {t('Before')}
      </span>
      <span className={cn(TAG, 'right-3.5 bg-pop-violet text-pop-white')}>
        {t('After')}
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-pop-ink"
        style={{ left: `${split}%` }}
      >
        <span className="absolute top-1/2 left-1/2 grid size-14 -translate-1/2 place-items-center rounded-full border-3 border-pop-line bg-pop-lemon text-pop-ink shadow-pop-sm group-has-[input:focus-visible]/compare:outline-3 group-has-[input:focus-visible]/compare:outline-offset-3 group-has-[input:focus-visible]/compare:outline-pop-violet max-sm:size-12">
          <ChevronsLeftRightIcon aria-hidden className="size-5" />
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(event) => {
          touched.current = true;
          setSplit(Number(event.target.value));
        }}
        aria-label={t('Before and after')}
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
