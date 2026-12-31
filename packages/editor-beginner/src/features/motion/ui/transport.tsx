'use client';

import {
  cn,
  loopTimeline,
  seekTimeline,
  togglePlaying,
  usePlayer,
  useT,
} from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import { PauseIcon, PlayIcon, Repeat2Icon, SkipBackIcon } from 'lucide-react';

import { clock } from '../lib/snap';

/** A finger's size. */
export const TOUCH = 'pointer-coarse:size-11';

/** Play, from the start, over and over; and where it is. */
export function Transport({ duration }: { duration: number }) {
  const t = useT();
  const isPlaying = usePlayer((s) => s.isPlaying);
  const loops = usePlayer((s) => s.loops);
  const time = usePlayer((s) => s.time);
  const waiting = usePlayer((s) => s.waiting);
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <IconButton
        label={t('To the start')}
        icon={<SkipBackIcon />}
        onClick={() => seekTimeline(0)}
        className={cn('max-sm:hidden', TOUCH)}
      />
      <IconButton
        label={isPlaying ? t('Pause') : t('Play')}
        icon={isPlaying ? <PauseIcon /> : <PlayIcon />}
        onClick={togglePlaying}
        className={cn('text-foreground', TOUCH)}
      />
      <IconButton
        label={t('Over and over')}
        icon={<Repeat2Icon />}
        aria-pressed={loops}
        onClick={() => loopTimeline(!loops)}
        className={cn('aria-pressed:bg-accent max-sm:hidden', TOUCH)}
      />
      <span className="ml-1 font-mono text-2xs whitespace-nowrap text-muted-foreground tabular-nums">
        <span className="text-foreground">{clock(time)}</span> /{' '}
        {clock(duration)}
      </span>
      {waiting ? (
        <span
          role="status"
          className="ml-2 text-2xs whitespace-nowrap text-muted-foreground tabular-nums"
        >
          {t('Getting ready {done} of {total}', waiting)}
        </span>
      ) : null}
    </div>
  );
}
