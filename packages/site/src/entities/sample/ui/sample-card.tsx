'use client';

import { Image, Link } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { PlayIcon } from 'lucide-react';
import { type PointerEvent, useEffect, useState } from 'react';

import { sampleMeta } from '../lib/meta';
import { finalImage, stepImage } from '../lib/sample';
import type { Sample } from '../model/types';

/** How long each step shows while a card plays. */
const STEP_MS = 650;

/**
 * A finished sample: its picture in its own shape (so a column of them
 * keeps its place as they load), what was asked, and how long it took.
 * A mouse over it plays the steps from the first and stays on the last;
 * the pictures load on the first hover, the finished one shows until then
 * and again when the mouse leaves. With less motion it does not play.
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
      className="group grid min-w-0 grid-cols-1 gap-3 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span
        onPointerEnter={play}
        onPointerLeave={() => setAt(null)}
        className="relative block overflow-hidden rounded-2xl bg-muted"
        style={{ aspectRatio: `${sample.width} / ${sample.height}` }}
      >
        <Image
          src={finalImage(sample)}
          alt={t(sample.title)}
          fill
          unoptimized
          className="object-cover"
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
                    'bg-muted object-contain',
                    index === shown && loaded.has(index)
                      ? 'opacity-100'
                      : 'opacity-0',
                  )}
                />
              ))
          : null}
        <span className="absolute top-3 right-3 flex h-7 items-center gap-1.5 rounded-full bg-background/80 px-2.5 text-xs whitespace-nowrap opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
          <PlayIcon aria-hidden className="size-3 fill-current" />
          {t('Watch')}
        </span>
        {/* Where the play is: a tick per step. */}
        <span
          aria-hidden
          className="absolute inset-x-3 bottom-3 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:hidden motion-reduce:transition-none"
        >
          {sample.steps.map((step, index) => (
            <span
              key={step.name}
              className={cn(
                'h-1 flex-1 rounded-full backdrop-blur',
                index <= shown ? 'bg-background' : 'bg-background/35',
              )}
            />
          ))}
        </span>
      </span>
      <span className="grid min-w-0 grid-cols-1 gap-1 px-0.5">
        <span className="text-sm [overflow-wrap:anywhere]">
          {t('“{request}”', { request: t(sample.request) })}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {sampleMeta(t, sample)}
        </span>
      </span>
    </Link>
  );
}
