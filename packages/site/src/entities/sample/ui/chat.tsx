'use client';

import { useT } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { AiMark } from '@photo/ui-scene';
import { CheckIcon, MessageSquareTextIcon } from 'lucide-react';
import type { CSSProperties } from 'react';

import type { Sample, SampleStep } from '../model/types';

/**
 * What the person asked for, said first and kept in sight, so the steps
 * read as the way to it.
 */
export function RequestCard({
  sample,
  className,
}: {
  sample: Sample;
  className?: string;
}) {
  const t = useT();
  return (
    <figure className={cn('m-0 grid min-w-0 gap-1.5', className)}>
      <figcaption className="flex items-center gap-1.5 text-xs font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase">
        <MessageSquareTextIcon aria-hidden className="size-3.5 shrink-0" />
        {t('The request')}
      </figcaption>
      <blockquote className="m-0 text-pretty [overflow-wrap:anywhere]">
        {t('“{request}”', { request: t(sample.request) })}
      </blockquote>
    </figure>
  );
}

/** What the person asked, on their side of the chat. */
export function RequestBubble({ sample }: { sample: Sample }) {
  const t = useT();
  return (
    <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 [overflow-wrap:anywhere]">
      {t(sample.request)}
    </p>
  );
}

/**
 * One of the AI's turns, on its side: what it said, then what it did (the
 * step, the tool it called).
 */
export function AiTurn({
  step,
  className,
  said,
  did,
}: {
  step: SampleStep;
  className?: string;
  /** How what it said comes in (an animation), and then what it did. */
  said?: { className?: string; style?: CSSProperties };
  did?: { className?: string; style?: CSSProperties };
}) {
  const t = useT();
  return (
    <span className={cn('flex items-start gap-2.5 text-left', className)}>
      <span className={cn('mt-2.5 shrink-0', said?.className)}>
        <AiMark dot={3} />
      </span>
      <span className="grid max-w-[88%] min-w-0 justify-items-start gap-1.5">
        <span
          className={cn(
            'rounded-2xl rounded-tl-md border bg-card px-3.5 py-2.5 text-pretty [overflow-wrap:anywhere]',
            said?.className,
          )}
          style={said?.style}
        >
          {t(step.say)}
        </span>
        <span
          className={cn(
            'flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-sm text-muted-foreground',
            did?.className,
          )}
          style={did?.style}
        >
          <CheckIcon aria-hidden className="size-3.5 shrink-0 text-success" />
          <span className="text-foreground [overflow-wrap:anywhere]">
            {t(step.name)}
          </span>
          <span className="rounded-md border px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap">
            {step.tool}
          </span>
        </span>
      </span>
    </span>
  );
}
