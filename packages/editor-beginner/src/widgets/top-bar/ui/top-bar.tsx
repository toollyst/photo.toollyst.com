'use client';

import { AiMark } from '@photo/ai-scene';
import {
  appConfig,
  cn,
  FeedbackButton,
  shortenMiddle,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Separator } from '@photo/ui/components/separator';
import { type ReactNode, useEffect, useState } from 'react';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** "Edited just now", "Edited 5 minutes ago": how fresh the last change is. */
function useEditedLabel(updatedAt: number | undefined): string {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!updatedAt) return '';
  const ago = Math.max(0, now - updatedAt);
  if (ago < MINUTE) return t('Edited just now');
  if (ago < HOUR) {
    const minutes = Math.floor(ago / MINUTE);
    return minutes === 1
      ? t('Edited 1 minute ago')
      : t('Edited {count} minutes ago', { count: minutes });
  }
  const hours = Math.floor(ago / HOUR);
  return hours === 1
    ? t('Edited 1 hour ago')
    : t('Edited {count} hours ago', { count: hours });
}

type TopBarProps = {
  photoId: string;
  /**
   * Room on the left for the window's own buttons (the desktop app's
   * traffic lights), in CSS px. Also read from `--top-bar-inset`.
   */
  inset?: number;
  /** On the right, after how fresh the edit is: Export. */
  actions?: ReactNode;
  className?: string;
};

/**
 * The editor's top bar: the studio's name (back Home), the photo's name in
 * the very middle, how fresh the last edit is, and Export.
 */
export function TopBar({ photoId, inset, actions, className }: TopBarProps) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const edited = useEditedLabel(photo?.updatedAt);

  return (
    <header
      style={
        inset === undefined
          ? undefined
          : ({ '--top-bar-inset': `${inset}px` } as React.CSSProperties)
      }
      className={cn(
        'relative flex h-12 shrink-0 items-center gap-3.5 border-b bg-sidebar pr-3.5 pl-[calc(var(--top-bar-inset,0px)+16px)] font-studio text-[13px]',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => usePhotoStore.getState().showStart()}
        title={t('Home')}
        className="flex shrink-0 items-center gap-[9px] rounded-md font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AiMark />
        {appConfig.name}
      </button>
      <span className="flex-1" />
      {/*
       * Exactly centered on the bar, whatever is on either side. One line
       * that can't grow: a long name loses its middle, never its ends.
       */}
      <h1
        title={photo?.name}
        className="pointer-events-none absolute inset-y-0 left-1/2 flex -translate-x-1/2 items-center font-normal whitespace-nowrap"
      >
        {photo ? shortenMiddle(photo.name, 36) : null}
      </h1>
      <span className="min-w-[17ch] text-right whitespace-nowrap text-muted-foreground">
        {edited}
      </span>
      {actions}
      {/*
       * Feedback at the bar's very end: a quiet icon past a divider, so
       * Export stays the one button that stands out.
       */}
      <Separator orientation="vertical" className="my-3.5" />
      <FeedbackButton className="-mx-1 size-8 rounded-[10px] text-muted-foreground" />
    </header>
  );
}
