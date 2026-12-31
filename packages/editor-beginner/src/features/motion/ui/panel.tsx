'use client';

import { animationOf, timelineOf } from '@photo/doc';
import { cn, type Photo, togglePlaying, useEscape, useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import { LayersIcon, XIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { type MotionMode, toggleMotion, useMotion } from '../model/motion';
import { TOUCH } from './transport';

/** Whether the photo is given a timeline or frames, until it has one of them. */
function ModeSwitch({ mode }: { mode: MotionMode }) {
  const t = useT();
  const words: Record<MotionMode, string> = {
    timeline: t('Timeline'),
    frames: t('Frames'),
  };
  return (
    <fieldset
      aria-label={t('How it moves')}
      className="m-0 flex shrink-0 gap-0.5 rounded-lg border-0 bg-muted p-0.5"
    >
      {(Object.keys(words) as MotionMode[]).map((each) => (
        <button
          key={each}
          type="button"
          aria-pressed={mode === each}
          onClick={() => useMotion.setState({ mode: each })}
          className="h-6 rounded-md px-2 text-xs whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-background aria-pressed:text-foreground pointer-coarse:h-10 pointer-coarse:px-3"
        >
          {words[each]}
        </button>
      ))}
    </fieldset>
  );
}

/** The panel under the photo: its tools in a row, scrolled where they don't fit, over what is worked on. */
export function MotionFrame({
  photo,
  mode,
  tools,
  end,
  className,
  onDelete,
  children,
}: {
  photo: Photo;
  mode: MotionMode;
  tools: ReactNode;
  /** The tools at the row's end, before what every panel has. */
  end?: ReactNode;
  className?: string;
  /** Takes away what is picked in it; false when nothing is. */
  onDelete: () => boolean;
  children: ReactNode;
}) {
  const t = useT();
  const onion = useMotion((s) => s.onion);
  const isNew = !timelineOf(photo) && !animationOf(photo);
  useEscape('form', () => {
    const { keys } = useMotion.getState();
    if (!keys.length) return false;
    useMotion.setState({ keys: [] });
    return true;
  });
  return (
    <section
      aria-label={mode === 'timeline' ? t('Timeline') : t('Frames')}
      data-motion-panel
      className={cn(
        'flex min-h-0 shrink-0 flex-col border-t bg-sidebar font-studio text-foreground',
        className,
      )}
      onKeyDown={(event) => {
        const { target } = event;
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLSelectElement
        ) {
          return;
        }
        if (event.key === ' ') {
          // On a button it is the button's; a keyframe or a frame has none of its own.
          const isPress =
            target instanceof HTMLButtonElement && !('plays' in target.dataset);
          if (isPress) return;
          if (!event.repeat) togglePlaying();
        } else if (event.key === 'Delete' || event.key === 'Backspace') {
          // Never the layer selected, while the keys are on what is here.
          onDelete();
        } else return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div className="flex h-11 shrink-0 items-center border-b px-2 pointer-coarse:h-13">
        <div className="@container flex min-w-0 flex-1 scrollbar-none items-center gap-3 self-stretch overflow-x-auto">
          {isNew ? <ModeSwitch mode={mode} /> : null}
          {tools}
          <span className="flex-1" />
          {end}
        </div>
        <div className="ml-2 flex shrink-0 gap-0.5 border-l pl-2">
          <IconButton
            label={t('See the moments before and after')}
            icon={<LayersIcon />}
            aria-pressed={onion}
            onClick={() => useMotion.setState({ onion: !onion })}
            className={cn('aria-pressed:bg-accent', TOUCH)}
          />
          <IconButton
            label={t('Close')}
            icon={<XIcon />}
            onClick={toggleMotion}
            className={TOUCH}
          />
        </div>
      </div>
      {children}
    </section>
  );
}
