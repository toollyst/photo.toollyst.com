'use client';

import { cn, type Translate, useDelayed, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { Spinner } from '@photo/ui/components/spinner';

import {
  type LongLayer,
  stopLongLayer,
  useLongLayer,
} from '../model/tools/long-layer';

const MINUTE = 60;

/** How long is left, in words a person waits by. */
const leftWords = (seconds: number, t: Translate) =>
  seconds < MINUTE
    ? t('under a minute left')
    : seconds < 90 * MINUTE
      ? t('about {count} min left', { count: Math.round(seconds / MINUTE) })
      : t('about {count} h left', { count: Math.round(seconds / 3600) });

/** How much is done: a share where that is what is told, else pieces of all of them. */
const countOf = (done: number, total: number, t: Translate) =>
  total === 100 ? `${done}%` : t('{done} of {total}', { done, total });

/** How far it is and how long is left: a bar's value, not a sentence said at each step. */
function Far({ of: { done, total, left } }: { of: LongLayer }) {
  const t = useT();
  // One thing to do, and nothing told of how far it is.
  if (total === 1) return null;
  const count = countOf(done, total, t);
  const rest = left === undefined ? null : leftWords(left, t);
  return (
    <span
      role="progressbar"
      aria-label={t('How far it is')}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={rest ? `${count}, ${rest}` : count}
      className="grid text-muted-foreground tabular-nums"
    >
      {/* As wide as the most it says, so the numbers move nothing. */}
      <span aria-hidden="true" className="invisible [grid-area:1/1]">
        {countOf(total, total, t)} ·{' '}
        {t('about {count} min left', { count: 88 })}
      </span>
      <span aria-hidden="true" className="[grid-area:1/1]">
        {rest ? `${count} · ${rest}` : count}
      </span>
    </span>
  );
}

/** The same in the group that turned it on, with the way to stop it. */
export function LongLayerNote({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const long = useLongLayer(photoId);
  if (!long || long.proposed) return null;
  return (
    <div
      data-long-layer="group"
      className={cn(
        'flex items-start gap-2 rounded-lg bg-foreground/5 p-2.5 text-xs',
        className,
      )}
    >
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span className="[overflow-wrap:anywhere]">{t(long.message)}</span>
        <Far of={long} />
      </div>
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs pointer-coarse:h-11"
        onClick={() => stopLongLayer(photoId)}
      >
        {t('Stop')}
      </Button>
    </div>
  );
}

/**
 * A layer that takes minutes, over the stage and off the photo at any zoom:
 * what it does, how far it is, and Stop, for as long as it goes on. What an
 * agent proposes stops as it is discarded.
 */
export function LongLayerPill({ photoId }: { photoId: string }) {
  const t = useT();
  const long = useLongLayer(photoId);
  // One that is drawn from what is kept is done at once.
  const slow = useDelayed(!!long);
  if (!long || !slow) return null;
  return (
    <div
      data-long-layer="stage"
      className="flex items-center gap-2 rounded-full bg-glass py-1 pr-1 pl-3 text-xs whitespace-nowrap text-foreground shadow-lg ring-1 ring-border backdrop-blur-xl"
    >
      <Spinner aria-hidden className="size-3.5 motion-reduce:animate-none" />
      <span role="status">{t(long.message)}</span>
      <Far of={long} />
      {long.proposed ? (
        <span className="w-1.5" />
      ) : (
        <Button
          variant="ghost"
          size="sm"
          // As tall as a finger wants, no taller to the eye: it is over the photo's edge on a phone.
          className="relative h-6 rounded-full px-2.5 text-xs after:absolute after:-inset-2.5 after:hidden pointer-coarse:after:block"
          onClick={() => stopLongLayer(photoId)}
        >
          {t('Stop')}
        </Button>
      )}
    </div>
  );
}
