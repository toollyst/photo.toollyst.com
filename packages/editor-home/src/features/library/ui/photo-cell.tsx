'use client';

import {
  cn,
  formatBytes,
  useKeyLabels,
  useRedrawn,
  useT,
  useWorkThumb,
  whenText,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Spinner } from '@photo/ui/components/spinner';
import {
  CheckIcon,
  CopyIcon,
  FlagIcon,
  FlagOffIcon,
  ImageIcon,
  StarIcon,
} from 'lucide-react';
import type { MouseEvent, PointerEvent } from 'react';
import { memo, useRef } from 'react';

import { LABELS, STAR_WORDS } from '../../../shared/lib/words';
import { startPhotoDrag } from '../lib/use-photo-drag';
import {
  expandPicked,
  openPicked,
  showing,
  useOpening,
} from '../model/actions';
import { pickTo, togglePick, useLibrary } from '../model/library';
import { usePainter } from '../model/painter';
import type { ShownPhoto } from '../model/shown';

/** Held this long, a finger picks a photo rather than opening it. */
const HOLD_MS = 400;
/** A finger that goes further than this scrolls. */
const STILL = 10;

/** A finger's press on a photo: held, it picks it; the click it ends with then opens nothing. */
function useFingerHold(id: string) {
  const press = useRef<{
    timer: ReturnType<typeof setTimeout>;
    x: number;
    y: number;
    at: number;
  } | null>(null);
  const held = useRef(false);
  const hold = () => {
    held.current = true;
    togglePick(id);
  };
  const end = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  return {
    held,
    handlers: {
      onPointerDown: (event: PointerEvent) => {
        held.current = false;
        if (event.pointerType !== 'touch') return;
        press.current = {
          timer: setTimeout(hold, HOLD_MS),
          x: event.clientX,
          y: event.clientY,
          at: event.timeStamp,
        };
      },
      onPointerMove: (event: PointerEvent) => {
        const from = press.current;
        if (!from) return;
        const { clientX: x, clientY: y } = event;
        if (Math.hypot(x - from.x, y - from.y) > STILL) end();
      },
      onPointerUp: (event: PointerEvent) => {
        const from = press.current;
        end();
        // Let go before a busy window came to it: held all the same.
        if (from && !held.current && event.timeStamp - from.at >= HOLD_MS) {
          hold();
        }
      },
      onPointerCancel: end,
    },
  };
}

/** What a person said of a photo, over its corner: its flag, stars and label. */
function Marks({ info }: Pick<ShownPhoto, 'info'>) {
  if (!info.flag && !info.rating && !info.label) return null;
  return (
    <span
      aria-hidden
      data-marks
      className="absolute bottom-1.5 left-1.5 flex h-5 items-center gap-1 rounded-full bg-black/55 px-1.5 text-white"
    >
      {info.flag === 'pick' ? (
        <FlagIcon className="size-3 fill-current" />
      ) : info.flag === 'reject' ? (
        <FlagOffIcon className="size-3" />
      ) : null}
      {info.rating ? (
        <span className="flex items-center gap-0.5 text-2xs leading-none tabular-nums">
          <StarIcon className="size-3 fill-current" />
          {info.rating}
        </span>
      ) : null}
      {info.label ? (
        <span
          className={cn('size-2 rounded-full', LABELS[info.label].className)}
        />
      ) : null}
    </span>
  );
}

/**
 * One of Home's photos: the picture whole, what was said of it on its
 * corner, its name and when over it as the mouse or the keys are on it (a finger
 * can't be: always there). A
 * press opens it; with ⌘ or ⇧, by its check, or once others are picked, a
 * press picks it. It asks the library itself whether it is picked, so
 * picking one draws that one.
 */
export const PhotoCell = memo(function PhotoCell({
  photo,
  space,
}: {
  photo: ShownPhoto;
  /** The bytes it takes, when the photos go by them. */
  space?: number;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const { id, name, info, stack } = photo;
  const picture = useWorkThumb(id, photo.picture);
  const isPicked = useLibrary((s) => s.picked.has(id));
  const picking = useLibrary((s) => s.picked.size > 0);
  const isAt = useLibrary((s) => (s.at ?? s.first) === id);
  const byMap = useLibrary((s) => s.place.kind === 'map');
  const busy = useOpening((s) => s.id === id);
  const isPainted = usePainter((s) => s.stroke.has(id));
  const isRedrawn = useRedrawn((s) => s.ids.has(id));
  const { held, handlers } = useFingerHold(id);

  const when = whenText(photo.updatedAt, t);
  const caption =
    space !== undefined
      ? formatBytes(space)
      : photo.editedBy
        ? t('Edited with {agent} · {when}', { agent: photo.editedBy, when })
        : when;
  const said = [
    t('{name}, {when}', { name, when: caption }),
    info.rating ? t(STAR_WORDS[info.rating]) : null,
    info.flag === 'pick'
      ? t('Picked')
      : info.flag === 'reject'
        ? t('Rejected')
        : null,
    info.label ? t(LABELS[info.label].word) : null,
  ].filter(Boolean);

  const press = (event: MouseEvent) => {
    if (held.current) {
      held.current = false;
      return;
    }
    if (event.shiftKey) pickTo(id, showing.ids);
    else if (event.metaKey || event.ctrlKey || picking) togglePick(id);
    else void openPicked([id]);
  };

  return (
    <div
      data-photo={id}
      className="group/photo relative size-full overflow-hidden rounded-lg bg-card [container-type:size]"
    >
      <button
        type="button"
        data-photo-press
        aria-label={said.join(', ')}
        aria-pressed={picking ? isPicked : undefined}
        aria-busy={busy}
        tabIndex={isAt ? 0 : -1}
        onClick={press}
        onFocus={() => {
          if (useLibrary.getState().at !== id) useLibrary.setState({ at: id });
        }}
        {...handlers}
        // By the map it is pulled onto it instead.
        draggable={!byMap}
        onDragStart={(event) => startPhotoDrag(event, id)}
        className="absolute inset-0 rounded-[inherit] text-left outline-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset"
      >
        {picture ? (
          <Image
            src={picture}
            alt=""
            fill
            unoptimized
            className={cn(
              'object-cover transition-opacity motion-reduce:transition-none',
              info.flag === 'reject' && 'opacity-35',
            )}
          />
        ) : photo.picture === null ? (
          <span className="absolute inset-0 grid place-items-center text-faint">
            <ImageIcon aria-hidden className="size-6" />
          </span>
        ) : null}
        <span
          aria-hidden
          className={cn(
            'absolute inset-x-0 bottom-0 flex max-h-full flex-col gap-0.5 overflow-y-auto bg-linear-to-t from-black/75 to-transparent px-2.5 pt-8 pb-2 text-white opacity-0 scrollbar-thin scrollbar-thumb-white/40 scrollbar-track-transparent transition-opacity group-hover/photo:opacity-100 group-has-focus-visible/photo:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none [@container(max-height:99px)]:hidden [@container(max-width:89px)]:hidden',
            // The marks keep their corner.
            (info.flag || info.rating || info.label) && 'pb-8',
            space !== undefined && 'opacity-100',
          )}
        >
          <span className="text-xs [overflow-wrap:anywhere]">{name}</span>
          <span className="text-2xs text-white/75 [overflow-wrap:anywhere]">
            {caption}
          </span>
        </span>
        {isPicked ? (
          <span
            aria-hidden
            data-picked
            className="absolute inset-0 rounded-[inherit] bg-brand/20 ring-[3px] ring-brand ring-inset"
          />
        ) : null}
        {isPainted ? (
          <span
            aria-hidden
            data-painted
            className="absolute inset-0 rounded-[inherit] ring-[3px] ring-foreground ring-inset"
          />
        ) : null}
        <Marks info={info} />
        {isRedrawn && !busy ? (
          // Its edits are on it; the picture of them is on its way.
          <Spinner
            data-redrawn
            className="absolute right-1.5 bottom-1.5 size-4 rounded-full bg-black/55 p-0.5 text-white"
          />
        ) : null}
        {busy ? (
          <span className="absolute inset-0 grid place-items-center bg-black/40 text-white">
            <Spinner className="size-5" />
          </span>
        ) : null}
      </button>
      {/* biome-ignore lint/a11y/useSemanticElements: ⇧ makes a range of it, which an input's change doesn't tell */}
      <button
        type="button"
        role="checkbox"
        aria-checked={isPicked}
        aria-label={t('Select {name}', { name })}
        tabIndex={-1}
        onClick={(event) => {
          if (event.shiftKey) pickTo(id, showing.ids);
          else togglePick(id);
        }}
        className={cn(
          'absolute top-0 left-0 grid size-9 place-items-center opacity-0 outline-none group-hover/photo:opacity-100 focus-visible:opacity-100 pointer-coarse:hidden',
          picking && 'opacity-100 pointer-coarse:grid pointer-coarse:size-11',
        )}
      >
        <span
          className={cn(
            'grid size-5 place-items-center rounded-full border-[1.5px] border-white bg-black/35 text-transparent shadow-sm',
            isPicked && 'border-brand bg-brand text-brand-foreground',
          )}
        >
          <CheckIcon aria-hidden className="size-3.5" />
        </span>
      </button>
      {stack && (stack.top || !stack.open) ? (
        <button
          type="button"
          tabIndex={-1}
          aria-expanded={!!stack.open}
          aria-label={
            stack.open
              ? t('Close the stack of {count}', { count: stack.count })
              : t('Open the stack of {count}', { count: stack.count })
          }
          title={keyOf('library.expand')}
          onClick={() => void expandPicked([id])}
          className="absolute top-1.5 right-1.5 flex h-6 items-center gap-1 rounded-full bg-black/55 px-2 text-2xs text-white tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9 pointer-coarse:px-3"
        >
          <CopyIcon aria-hidden className="size-3" />
          {stack.count}
        </button>
      ) : null}
    </div>
  );
});
