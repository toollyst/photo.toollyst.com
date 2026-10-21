'use client';

import { Image, Link } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { ArrowUpRightIcon } from 'lucide-react';
import { type PointerEvent, useEffect, useState } from 'react';

import { sampleMeta } from '../lib/meta';
import { finalImage, stepImage } from '../lib/sample';
import type { Sample } from '../model/types';

/** How long each step shows while a card plays. */
const STEP_MS = 900;

/**
 * A finished sample: its picture in its own shape (so a row of them keeps
 * its place as they load), its name and how long it took; what was asked is
 * on its replay. A mouse over it lifts it and plays the steps from the first,
 * each fading into the next with its name on the picture, and stays on the
 * last; the pictures load on the first hover, the finished one shows until
 * then and again when the mouse leaves. With less motion it does not play.
 */
export function SampleCard({ sample, href }: { sample: Sample; href: string }) {
  const t = useT();
  const last = sample.steps.length - 1;
  const [at, setAt] = useState<number | null>(null);
  const [woken, setWoken] = useState(false);
  // The steps whose pictures have come: one shows only once it has, so
  // playing never blanks, and the play waits for it.
  const [loaded, setLoaded] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    if (at === null || at >= last || !loaded.has(at)) return;
    const timer = setTimeout(() => setAt(at + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [at, last, loaded]);

  const play = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setWoken(true);
    setAt(0);
  };

  const shown = at ?? last;
  return (
    <Link
      href={href}
      onPointerEnter={play}
      onPointerLeave={() => setAt(null)}
      className="group grid min-w-0 grid-cols-1 gap-3.5 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span
        className="relative block overflow-hidden rounded-2xl bg-muted shadow-[0_1px_2px_rgb(0_0_0/6%)] ring-1 ring-foreground/5 transition-[translate,box-shadow] duration-500 ease-out group-hover:-translate-y-1 group-hover:shadow-[0_24px_48px_-20px_rgb(0_0_0/35%)] motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
        style={{ aspectRatio: `${sample.width} / ${sample.height}` }}
      >
        <Image
          src={finalImage(sample)}
          alt=""
          fill
          unoptimized
          className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
        {/* Every step over the finished one, once woken: playing never blanks. */}
        {woken
          ? sample.steps
              .slice(0, last)
              .map((step, index) => (
                <Image
                  key={step.name}
                  src={stepImage(sample, index)}
                  alt=""
                  fill
                  unoptimized
                  onLoad={() => setLoaded((had) => new Set(had).add(index))}
                  className={cn(
                    'bg-muted object-contain transition-opacity duration-500',
                    index === shown && loaded.has(index)
                      ? 'opacity-100'
                      : 'opacity-0',
                  )}
                />
              ))
          : null}
        {/* While it plays: which step, by name, over a shade so it reads. */}
        <span
          aria-hidden
          className={cn(
            'absolute inset-x-0 bottom-0 grid gap-2.5 bg-linear-to-t from-black/70 via-black/30 to-transparent px-3.5 pt-10 pb-3.5 text-white transition-opacity duration-300 pointer-coarse:hidden motion-reduce:transition-none',
            at === null ? 'opacity-0' : 'opacity-100',
          )}
        >
          <span className="flex items-baseline gap-2 text-[13px] leading-tight">
            <span className="font-mono text-[11px] whitespace-nowrap text-white/70">
              {shown + 1}/{last + 1}
            </span>
            <span className="[overflow-wrap:anywhere]">
              {t(sample.steps[shown].name)}
            </span>
          </span>
          <span className="flex gap-1">
            {sample.steps.map((step, index) => (
              <span
                key={step.name}
                data-tick={index <= shown ? 'lit' : 'dim'}
                className={cn(
                  'h-0.5 flex-1 rounded-full transition-colors duration-300',
                  index <= shown ? 'bg-white' : 'bg-white/30',
                )}
              />
            ))}
          </span>
        </span>
      </span>
      <span className="flex min-w-0 items-start justify-between gap-3 px-0.5">
        <span className="grid min-w-0 gap-1">
          <span className="text-[15px] leading-snug [overflow-wrap:anywhere]">
            {t(sample.title)}
          </span>
          <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
            {sampleMeta(t, sample)}
          </span>
        </span>
        <ArrowUpRightIcon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-[translate,color] duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground motion-reduce:transition-none"
        />
      </span>
    </Link>
  );
}
