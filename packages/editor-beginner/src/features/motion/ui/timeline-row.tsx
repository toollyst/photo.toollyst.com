'use client';

import {
  clipSpan,
  type KeyRef,
  keyMoments,
  moveClips,
  moveKeys,
  setTrack,
  trimClip,
} from '@photo/doc';
import { cn, follow, type Photo, seekTimeline, useT } from '@photo/editor';
import { VIEW_TRACK } from '@photo/engine';
import type { KeyboardEvent, PointerEvent } from 'react';

import { clock, snapped, snappedBy } from '../lib/snap';
import {
  editMotion,
  isPicked,
  type MotionRow,
  useMotion,
} from '../model/motion';
import { ClipPicture, type Seen } from './clip-picture';

/** An arrow moves by a frame; with ⇧ by ten. */
const stepOf = (event: KeyboardEvent, fps: number) => {
  const way =
    event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  return (way * (event.shiftKey ? 10 : 1)) / fps;
};

/** The times things on the timeline stick to: the ends of the other clips, the playhead, the seconds. */
export type Stick = (except: readonly string[]) => number[];

/**
 * A layer on the timeline: its clip as a bar, moved whole or by an end,
 * with how it fades at both, and a mark for each moment it has keys at.
 */
export function TimelineRow({
  photo,
  row,
  name,
  ids,
  isSelected,
  scale,
  duration,
  fps,
  stick,
  seen,
  onSelect,
}: {
  photo: Photo;
  row: MotionRow;
  name: string;
  /** What moves with it: all that is selected, when it is one of them. */
  ids: readonly string[];
  isSelected: boolean;
  /** Pixels a second. */
  scale: number;
  duration: number;
  fps: number;
  stick: Stick;
  seen: Seen;
  /** `adds`: to what is selected, ⇧ or ⌘ held. */
  onSelect: (adds?: boolean) => void;
}) {
  const t = useT();
  const picked = useMotion((s) => s.keys);
  const { id, track, start, end, clip } = row;
  const isView = id === VIEW_TRACK;
  const marks = keyMoments(track);
  const moveClip = (event: PointerEvent) => {
    const all = ids.includes(id) ? ids : [id];
    const from = event.clientX;
    const times = stick(all);
    const was = clipSpan(photo, all[0]).start;
    if (event.button !== 0) return;
    event.stopPropagation();
    const adds = event.shiftKey || event.metaKey || event.ctrlKey;
    follow(event, {
      slop: 3,
      of: [],
      live: true,
      move: (at) => {
        const by = snappedBy(
          (at.clientX - from) / scale,
          [start, end],
          times,
          scale,
          fps,
        );
        editMotion(photo.id, (now) =>
          moveClips(now, all, was + by - clipSpan(now, all[0]).start),
        );
      },
      end: (_done, wasMoved) => {
        if (!wasMoved) onSelect(adds);
      },
    });
  };
  const pull = (edge: 'start' | 'end') => (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const from = event.clientX;
    const was = edge === 'start' ? start : end;
    const times = stick([id]);
    follow(event, {
      slop: 2,
      of: [],
      live: true,
      move: (at) => {
        const to = snapped(
          was + (at.clientX - from) / scale,
          times,
          scale,
          fps,
        );
        editMotion(photo.id, (now) => trimClip(now, id, edge, to));
      },
    });
  };
  const fade = (edge: 'in' | 'out') => (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const from = event.clientX;
    const was = (edge === 'in' ? track?.fadeIn : track?.fadeOut) ?? 0;
    follow(event, {
      slop: 2,
      of: [],
      live: true,
      move: (at) => {
        const by = (at.clientX - from) / scale;
        const to = Math.max(
          0,
          Math.min(end - start, was + (edge === 'in' ? by : -by)),
        );
        const seconds = Math.round(to * 100) / 100 || null;
        editMotion(photo.id, (now) =>
          setTrack(now, id, {
            [edge === 'in' ? 'fadeIn' : 'fadeOut']: seconds,
          }),
        );
      },
    });
  };
  const moveMark = (refs: KeyRef[], at: number) => (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const adds = event.shiftKey || event.metaKey || event.ctrlKey;
    const mine = isPicked(picked, refs);
    let keys: readonly KeyRef[] = mine
      ? picked
      : adds
        ? [...picked, ...refs]
        : refs;
    useMotion.setState({ keys });
    const from = event.clientX;
    const times = [...stick([]), start, end];
    let done = 0;
    follow(event, {
      slop: 3,
      of: [],
      live: true,
      move: (pointer) => {
        const by = snappedBy(
          (pointer.clientX - from) / scale,
          [at],
          times,
          scale,
          fps,
        );
        const step = by - done;
        const moving = keys;
        editMotion(photo.id, (now) => {
          const edit = moveKeys(now, moving, step);
          if (!edit) return null;
          const gone = Math.min(...moving.map((key) => key.t));
          const most = duration - Math.max(...moving.map((key) => key.t));
          const taken = Math.max(-gone, Math.min(most, step));
          keys = moving.map((key) => ({
            ...key,
            t: Math.round((key.t + taken) * 1000) / 1000,
          }));
          done += taken;
          return edit;
        });
        useMotion.setState({ keys });
      },
      end: (_done, wasMoved) => {
        if (wasMoved) return;
        seekTimeline(at);
        if (adds && mine) {
          useMotion.setState({
            keys: picked.filter((key) => !refs.some((ref) => ref === key)),
          });
        }
      },
    });
  };

  const long = (end - start) * scale;
  const HANDLE =
    'absolute top-0 h-full w-2 cursor-ew-resize pointer-coarse:w-4';
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: it holds the marks, which are buttons */}
      <div
        role="button"
        tabIndex={0}
        aria-label={t('{name}, from {start} to {end}', {
          name,
          start: clock(start),
          end: clock(end),
        })}
        aria-pressed={isSelected}
        data-clip={id}
        title={clip ? name : undefined}
        onPointerDown={isView ? undefined : moveClip}
        onClick={isView ? () => onSelect() : undefined}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') onSelect();
          else {
            const by = stepOf(event, fps);
            if (!by || isView) return;
            // ⌥ pulls its end.
            editMotion(photo.id, (now) =>
              event.altKey
                ? trimClip(now, id, 'end', end + by)
                : moveClips(now, ids.includes(id) ? ids : [id], by),
            );
          }
          event.preventDefault();
          event.stopPropagation();
        }}
        className={cn(
          'absolute top-1 bottom-1 touch-none overflow-hidden rounded-md border outline-none select-none focus-visible:ring-2 focus-visible:ring-ring',
          isView
            ? 'border-dashed border-border bg-muted'
            : 'cursor-grab border-brand/50 bg-brand/20 active:cursor-grabbing',
          clip && 'bg-muted text-brand',
          isSelected && !isView && !clip && 'border-brand bg-brand/35',
          isSelected && clip && 'z-10 border-brand ring-1 ring-brand',
        )}
        style={{ left: start * scale, width: Math.max(4, long) }}
      >
        {clip ? (
          <ClipPicture clip={clip} track={track} scale={scale} seen={seen} />
        ) : null}
        {/* How much of it shows, from end to end. */}
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${Math.max(1, long)} 10`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full fill-background/60"
        >
          <path
            d={`M0 0H${(track?.fadeIn ?? 0) * scale}L0 10Z M${long} 0H${
              long - (track?.fadeOut ?? 0) * scale
            }L${long} 10Z`}
          />
        </svg>
        {isView ? null : (
          <>
            <span
              data-edge="start"
              onPointerDown={pull('start')}
              className={cn(HANDLE, 'left-0')}
            />
            <span
              data-edge="end"
              onPointerDown={pull('end')}
              className={cn(HANDLE, 'right-0')}
            />
          </>
        )}
        {isSelected && long > 40 ? (
          <>
            <span
              data-fade="in"
              title={t('Fade in')}
              onPointerDown={fade('in')}
              className="absolute top-0 size-2.5 -translate-x-1/2 cursor-ew-resize rounded-full border border-brand bg-background pointer-coarse:size-4"
              style={{ left: Math.max(10, (track?.fadeIn ?? 0) * scale) }}
            />
            <span
              data-fade="out"
              title={t('Fade out')}
              onPointerDown={fade('out')}
              className="absolute top-0 size-2.5 translate-x-1/2 cursor-ew-resize rounded-full border border-brand bg-background pointer-coarse:size-4"
              style={{ right: Math.max(10, (track?.fadeOut ?? 0) * scale) }}
            />
          </>
        ) : null}
      </div>
      {marks.map(({ t: at, keys, ease }) => (
        <button
          key={at}
          type="button"
          data-key-mark={at}
          data-plays
          aria-label={t('Keyframe at {time}', { time: clock(at) })}
          aria-pressed={isPicked(picked, keys)}
          onPointerDown={moveMark(keys, at)}
          onKeyDown={(event) => {
            const by = stepOf(event, fps);
            if (!by) return;
            event.preventDefault();
            event.stopPropagation();
            editMotion(photo.id, (now) => moveKeys(now, keys, by));
            useMotion.setState({
              keys: keys.map((key) => ({
                ...key,
                t: Math.round((key.t + by) * 1000) / 1000,
              })),
            });
          }}
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) {
              useMotion.setState({ keys });
            }
          }}
          className="group/key absolute top-1/2 grid size-4 -translate-1/2 touch-none place-items-center outline-none pointer-coarse:size-8"
          style={{ left: at * scale }}
        >
          <span
            className={cn(
              'size-2.5 border border-background bg-foreground group-focus-visible/key:ring-2 group-focus-visible/key:ring-ring group-aria-pressed/key:bg-brand',
              ease === 'hold' ? 'rounded-none' : 'rotate-45',
              ease === 'smooth' && 'rounded-[3px]',
            )}
          />
        </button>
      ))}
    </>
  );
}
