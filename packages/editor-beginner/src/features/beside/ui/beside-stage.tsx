'use client';

import { cn, type Photo, usePhotoStore, useT } from '@photo/editor';
import { type CSSProperties, useEffect, useRef } from 'react';

import { goTogether } from '../../../shared/lib/stage/go-together';
import { LookedAt } from '../../../shared/ui/stage/looked-at';
import { BESIDE, LEAST, SAME, shareBeside, useBeside } from '../model/beside';
import { BesideBar } from './beside-bar';

/** One press of an arrow on the line between the two. */
const STEP = 0.02;

/** The line between the two, dragged or moved by the arrows; a double click halves the room. */
function Divider({ across }: { across: boolean }) {
  const t = useT();
  const share = useBeside((s) => s.share);
  const line = useRef<HTMLDivElement>(null);
  const shareAt = (event: React.PointerEvent) => {
    const room = line.current?.parentElement?.getBoundingClientRect();
    if (!room) return;
    shareBeside(
      across
        ? (event.clientX - room.left) / room.width
        : (event.clientY - room.top) / room.height,
    );
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a separator that is moved is a widget, not an <hr>
    <div
      ref={line}
      role="separator"
      tabIndex={0}
      aria-label={t('Room for the photo beside')}
      aria-orientation={across ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(share * 100)}
      aria-valuemin={LEAST * 100}
      aria-valuemax={(1 - LEAST) * 100}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          shareAt(event);
        }
      }}
      onDoubleClick={() => shareBeside(0.5)}
      onKeyDown={(event) => {
        const by = {
          ArrowRight: across ? 1 : 0,
          ArrowLeft: across ? -1 : 0,
          ArrowDown: across ? 0 : 1,
          ArrowUp: across ? 0 : -1,
        }[event.key];
        if (!by) return;
        event.preventDefault();
        event.stopPropagation();
        shareBeside(share + by * STEP);
      }}
      className={cn(
        'relative z-20 shrink-0 touch-none bg-border outline-none after:absolute after:bg-brand after:opacity-0 after:transition-opacity hover:after:opacity-60 focus-visible:after:opacity-100 active:after:opacity-100 motion-reduce:after:transition-none',
        // A hand's room past the line itself.
        'before:absolute',
        across
          ? 'w-px cursor-ew-resize before:-inset-x-1 before:inset-y-0 after:inset-y-0 after:-left-px after:w-0.5 pointer-coarse:before:-inset-x-5'
          : 'h-px cursor-ns-resize before:-inset-y-1 before:inset-x-0 after:inset-x-0 after:-top-px after:h-0.5 pointer-coarse:before:-inset-y-5',
      )}
    />
  );
}

/**
 * A second view before the photo worked on (`photo`): to its left, or over it
 * where the room is narrow. Only looked at: a press moves it. Its room under
 * the picture is the other's (`style`), so two alike are as large.
 */
export function BesideStage({
  photo,
  across,
  className,
  style,
}: {
  photo: Photo;
  across: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const t = useT();
  const of = useBeside((s) => s.of);
  const linked = useBeside((s) => s.linked);
  const share = useBeside((s) => s.share);
  const id = of === SAME ? photo.id : of;
  const shown = usePhotoStore((s) => (id ? s.photos[id] : undefined));
  const there = !!shown;
  useEffect(
    () => (linked && there ? goTogether(photo.id, BESIDE) : undefined),
    [linked, there, photo.id],
  );
  if (!shown) return null;
  return (
    <>
      <section
        aria-label={t('The photo beside')}
        data-beside={of === SAME ? SAME : shown.id}
        className={cn(
          'relative flex min-h-0 min-w-0 shrink-0 flex-col',
          across
            ? 'max-w-[calc(100%-27rem)] min-w-60'
            : 'max-h-[calc(100%-18rem)] min-h-40',
        )}
        // Half each, the line between them out of both.
        style={{ flexBasis: `calc(${share * 100}% - 0.5px)` }}
      >
        <LookedAt
          photoId={shown.id}
          view={BESIDE}
          className={className}
          style={style}
        />
        <div className="absolute inset-x-2 top-2 z-10 flex justify-center">
          <BesideBar photoId={photo.id} />
        </div>
      </section>
      <Divider across={across} />
    </>
  );
}
