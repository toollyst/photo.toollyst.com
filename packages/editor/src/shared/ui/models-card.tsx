'use client';

import { Button } from '@photo/ui/components/button';
import { Progress } from '@photo/ui/components/progress';
import type { ReactNode } from 'react';

import { useT } from '../i18n';
import { formatBytes } from '../lib/format';
import { cn } from '../lib/utils';
import { getModels, stopModels, useModelsNeed } from '../models';

const BUTTON = 'h-7 px-2.5 text-xs pointer-coarse:h-11';

/** A few words and what can be done, on their own ground under what was pressed. */
export function Card({
  words,
  children,
  className,
  ...props
}: {
  words: string;
  children: ReactNode;
  className?: string;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <div
      {...props}
      className={cn(
        'grid grid-cols-1 gap-2 rounded-lg bg-foreground/5 p-2.5 text-xs',
        className,
      )}
    >
      <p role="status" className="m-0 [overflow-wrap:anywhere]">
        {words}
      </p>
      {children}
    </div>
  );
}

/**
 * Models that are not on this device: what they are for, and how large,
 * before anything is downloaded; then how far they are, and Stop; then
 * nothing, once they are there. What failed says why.
 */
export function ModelsCard({
  items,
  words,
  action,
  without,
  onGet = () => void getModels(items),
  onStop,
  onClose,
  className,
}: {
  items: readonly string[];
  /** What they are for; `{size}` is theirs. */
  words: string;
  /** What Download says, when it does more. */
  action?: string;
  /** What does it with no model, beside Download. */
  without?: { name: string; onPress: () => void };
  onGet?: () => void;
  onStop?: () => void;
  onClose?: () => void;
  className?: string;
}) {
  const t = useT();
  const need = useModelsNeed(items);
  if (need.state === 'here' || need.state === 'asking') return null;
  // The number and its unit never part.
  const size = formatBytes(need.bytes).replace(' ', '\u00a0');
  const said =
    need.state === 'failed'
      ? need.unkept
        ? t('It came, but this device could not keep it. Its disk may be full.')
        : t('It couldn’t be downloaded. Check the connection and try again.')
      : t(words, { size });
  const count = (received: string) =>
    t('{received} of {total}', { received, total: size });
  return (
    <Card data-models-card={need.state} words={said} className={className}>
      {need.state === 'getting' ? (
        <div className="flex items-center gap-2.5">
          <div className="grid min-w-0 flex-1 gap-1.5">
            <Progress
              value={Math.floor(
                (need.received / Math.max(1, need.bytes)) * 100,
              )}
              aria-label={t('Downloading')}
              className="[&_[data-slot=progress-track]]:h-1"
            />
            <span className="grid font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
              {/* As wide as it gets: under 1 MB is written longer than some totals. */}
              {[size, '1024 KB'].map((widest) => (
                <span
                  key={widest}
                  aria-hidden="true"
                  className="invisible [grid-area:1/1]"
                >
                  {count(widest)}
                </span>
              ))}
              <span className="[grid-area:1/1]">
                {count(formatBytes(need.received))}
              </span>
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            className={BUTTON}
            onClick={() => {
              stopModels(items);
              onStop?.();
            }}
          >
            {t('Stop')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" className={BUTTON} onClick={onGet}>
            {need.state === 'failed'
              ? t('Try again')
              : (action ?? t('Download'))}
          </Button>
          {without ? (
            <Button
              variant="outline"
              size="sm"
              className={BUTTON}
              onClick={without.onPress}
            >
              {without.name}
            </Button>
          ) : null}
          {onClose ? (
            <Button
              variant="ghost"
              size="sm"
              className={BUTTON}
              onClick={onClose}
            >
              {t('Close')}
            </Button>
          ) : null}
        </div>
      )}
    </Card>
  );
}

/** What failed, with the way to try it again, and to leave it. */
export function FailedCard({
  words,
  onAgain,
  onClose,
  className,
}: {
  words: string;
  onAgain: () => void;
  onClose?: () => void;
  className?: string;
}) {
  const t = useT();
  return (
    <Card data-failed-card="" words={words} className={className}>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" className={BUTTON} onClick={onAgain}>
          {t('Try again')}
        </Button>
        {onClose ? (
          <Button
            variant="ghost"
            size="sm"
            className={BUTTON}
            onClick={onClose}
          >
            {t('Close')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
