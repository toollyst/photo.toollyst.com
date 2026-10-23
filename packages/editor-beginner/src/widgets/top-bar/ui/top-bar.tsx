'use client';

import {
  appConfig,
  cn,
  editedText,
  FeedbackButton,
  goHome,
  SettingsButton,
  shortenMiddle,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Separator } from '@photo/ui/components/separator';
import { AiMark } from '@photo/ui-scene';
import { type ReactNode, useEffect, useState } from 'react';

/** "Edited just now", "Edited 3 days ago": how fresh the last change is. */
function useEditedLabel(updatedAt: number | undefined): string {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return updatedAt ? editedText(updatedAt, t, now) : '';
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
 * the very middle, how fresh the last edit is, Export, Send feedback and
 * Settings. Taller for a finger; on a phone, only the studio's mark, Export
 * and the icons (the photo's name is over the photo).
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
        'relative flex h-12 shrink-0 items-center gap-3.5 border-b pointer-coarse:h-13 bg-sidebar pr-3.5 pl-[calc(var(--top-bar-inset,0px)+16px)] font-studio text-[13px]',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => void goHome()}
        title={t('Home')}
        // A finger's size where the mark alone leads Home (a phone).
        className="flex shrink-0 items-center gap-[9px] rounded-md font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center"
      >
        <AiMark />
        <span className="max-sm:hidden">{appConfig.name}</span>
      </button>
      <span className="flex-1" />
      {/*
       * Exactly centered on the bar, whatever is on either side. One line
       * that can't grow: a long name loses its middle, never its ends.
       */}
      <h1
        title={photo?.name}
        className="pointer-events-none absolute inset-y-0 left-1/2 flex -translate-x-1/2 items-center font-normal whitespace-nowrap max-sm:hidden"
      >
        {photo ? shortenMiddle(photo.name, 36) : null}
      </h1>
      <span className="min-w-[17ch] text-right whitespace-nowrap text-muted-foreground max-sm:hidden">
        {edited}
      </span>
      {actions}
      {/*
       * Feedback and Settings at the bar's very end: quiet icons past a
       * divider, so Export stays the one button that stands out.
       */}
      <Separator orientation="vertical" className="my-3.5" />
      <div className="-mx-1 flex gap-0.5">
        <FeedbackButton className="size-8 rounded-[10px] text-muted-foreground pointer-coarse:size-11" />
        <SettingsButton className="size-8 rounded-[10px] text-muted-foreground pointer-coarse:size-11" />
      </div>
    </header>
  );
}
