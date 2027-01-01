'use client';

import {
  appConfig,
  cn,
  editedText,
  FeedbackButton,
  goHome,
  SettingsButton,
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
  /** On the right, before how fresh the edit is: the view. */
  view?: ReactNode;
  /** After it: Export. */
  actions?: ReactNode;
  /** Before Feedback and Settings: finding anything by its name. */
  find?: ReactNode;
  /** At the very end: the column's own button. */
  end?: ReactNode;
  /**
   * No room for how fresh the edit is (a narrow window with the view here):
   * the name's tooltip says it.
   */
  tight?: boolean;
  className?: string;
};

/**
 * The editor's top bar: the studio's name (back Home), the photo's name in
 * the middle, how fresh the last edit is, Export, Send feedback and
 * Settings. The name is whole: centred while the sides leave room, else
 * between them, wrapped, and scrolled (a thin scrollbar says so) when it
 * outgrows the bar. Taller for a finger; on a phone, only the studio's
 * mark (so too in a narrow window), Export and the icons (the photo's name is over the photo).
 */
export function TopBar({
  photoId,
  inset,
  view,
  actions,
  find,
  end,
  tight = false,
  className,
}: TopBarProps) {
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
        // Two sides as wide as they need, sharing the rest evenly, so the
        // name between them is centred whenever it can be.
        'grid h-12 shrink-0 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-3.5 border-b pointer-coarse:h-13 bg-sidebar pr-3.5 pl-[calc(var(--top-bar-inset,0px)+16px)] font-studio text-(length:--text-ui)',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => void goHome()}
        title={t('Home')}
        // A finger's size where the mark alone leads Home (a phone).
        className="flex shrink-0 items-center gap-[9px] justify-self-start rounded-md font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center"
      >
        <AiMark />
        {/* On a phone and in a narrow window the mark alone shows; it is still named the studio. */}
        <span className="max-md:sr-only">{appConfig.name}</span>
      </button>
      {/* A name people give wraps anywhere and is never cut. */}
      <h1
        title={tight ? [photo?.name, edited].join(' · ') : photo?.name}
        className="m-0 max-h-full min-w-0 overflow-y-auto text-center leading-snug font-normal [overflow-wrap:anywhere] scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent max-sm:hidden"
      >
        {photo?.name}
      </h1>
      <div className="col-start-3 flex items-center justify-end gap-3.5 self-stretch max-sm:gap-2 max-[400px]:gap-1">
        {view}
        {tight ? null : (
          <span className="min-w-[17ch] text-right whitespace-nowrap text-muted-foreground max-sm:hidden">
            {edited}
          </span>
        )}
        {actions}
        {/*
         * Feedback and Settings at the bar's very end: quiet icons past a
         * divider, so Export stays the one button that stands out.
         */}
        <Separator orientation="vertical" className="my-3.5" />
        <div className="-mx-1 flex gap-0.5">
          {find}
          {/* No room for it on the narrowest phones: it is in Settings › About, and found by its name. */}
          <FeedbackButton className="max-[400px]:hidden size-8 rounded-lg text-muted-foreground pointer-coarse:size-11" />
          <SettingsButton className="size-8 rounded-lg text-muted-foreground pointer-coarse:size-11" />
          {end}
        </div>
      </div>
    </header>
  );
}
