'use client';

import { Image, Link } from '@photo/editor/host';
import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { PlayIcon } from 'lucide-react';
import { type PointerEvent, useState } from 'react';

import { sampleMeta } from '../lib/meta';
import { finalImage, stepImage } from '../lib/sample';
import type { Sample } from '../model/types';

/**
 * A finished sample: its picture in its own shape (so a column of them
 * keeps its place as they load), what was asked, and how long it took.
 * A mouse over it scrubs through the steps (left is the first, right the
 * last); the pictures load on the first hover, the finished one shows
 * until then and again when the mouse leaves.
 */
export function SampleCard({ sample, href }: { sample: Sample; href: string }) {
  const t = useT();
  const last = sample.steps.length - 1;
  const [at, setAt] = useState<number | null>(null);
  const [woken, setWoken] = useState(false);

  const scrub = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    setWoken(true);
    setAt(Math.max(0, Math.min(last, Math.floor(share * (last + 1)))));
  };

  const shown = at ?? last;
  return (
    <Link
      href={href}
      className="group grid min-w-0 grid-cols-1 gap-3 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span
        onPointerMove={scrub}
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
        {/* Every step over the finished one, once woken: scrubbing never blanks. */}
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
                  className={cn(
                    'bg-muted object-contain',
                    index === shown ? 'opacity-100' : 'opacity-0',
                  )}
                />
              ))
          : null}
        <span className="absolute top-3 right-3 flex h-7 items-center gap-1.5 rounded-full bg-background/80 px-2.5 text-xs whitespace-nowrap opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
          <PlayIcon aria-hidden className="size-3 fill-current" />
          {t('Watch')}
        </span>
        {/* Where the scrub is: a tick per step. */}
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
