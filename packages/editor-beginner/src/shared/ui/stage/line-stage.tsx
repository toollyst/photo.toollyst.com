'use client';

import {
  boxOn,
  flatAt,
  flatKey,
  follow,
  useFinger,
  useShownPicture,
  useT,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import { type ComponentProps, useRef, useState } from 'react';

import { useBox } from '../../lib/use/use-box';
import { useWholes } from '../../model/stage/whole';
import { DrawnLine, OnPicture } from './drawn-line';
import { LineLoupe, type LoupeAt } from './loupe';

export type XY = { x: number; y: number };
/** A line on the photo by its two ends, 0–1. */
export type Ends = { a: XY; b: XY };

/** How far a press goes before it is a drag, in CSS px. */
const SLOP = 3;
/** A line shorter than this (a share of the photo's longer side) is a slip. */
const SHORT = 0.02;

type End = { line: number; end: 'a' | 'b' };

const inside = ({ x, y }: XY): XY => ({
  x: Math.min(1, Math.max(0, x)),
  y: Math.min(1, Math.max(0, y)),
});

/** A line's way as a path in the picture's pixels. */
const pathOf = (path: readonly XY[], { width, height }: Size) =>
  `M${path.map(({ x, y }) => `${x * width} ${y * height}`).join('L')}`;

/**
 * Lines drawn on the photo by their two ends: dragged from one to the
 * other, or one pressed and then the other. An end is dragged again,
 * picked by a press and put where the next one is, or moved by the arrows;
 * Delete takes its line away. A finger has what it hides shown large.
 */
export function LineStage({
  photoId,
  image,
  lines,
  names,
  runs = ({ a, b }) => [a, b],
  seen,
  onUnder,
  onDraw,
  onMove,
  onRemove,
}: {
  photoId: string;
  image: Size;
  lines: readonly Ends[];
  /** What each is called, to say which an end is of. */
  names: readonly string[];
  /** The way one runs between its ends, where it isn't straight. */
  runs?: (line: Ends) => readonly XY[];
  /** What a finger hides, where that isn't the photo as it shows (told by `onUnder`). */
  seen?: Pick<ComponentProps<typeof LineLoupe>, 'picture' | 'middle'> | null;
  onUnder?: (at: XY | null) => void;
  /** A new one was drawn. */
  onDraw: (line: Ends) => void;
  /** An end was put elsewhere; `key`: by the arrows, those one after another one undo. */
  onMove: (index: number, line: Ends, key?: string) => void;
  onRemove: (index: number) => void;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const box = useBox(root);
  const finger = useFinger();
  /** What is under the hand: a new line, or one whose end is dragged. */
  const [held, setHeld] = useState<{ line: number | null; ends: Ends } | null>(
    null,
  );
  /** The first end of a new one was pressed: the next press is the other. */
  const [first, setFirst] = useState<XY | null>(null);
  const [picked, setPicked] = useState<End | null>(null);
  const [under, setUnder] = useState<LoupeAt | null>(null);
  const [fingered, setFingered] = useState(false);
  const whole = useWholes((s) =>
    s.whole?.photoId === photoId ? s.whole.picture : null,
  );
  const shown = useShownPicture(
    photoId,
    fingered && !whole && seen === undefined,
  );
  const picture = seen === undefined ? (whole ?? shown) : seen?.picture;

  const placeAt = (event: { clientX: number; clientY: number }): XY => {
    const bounds = root.current && boxOn(root.current);
    if (!bounds) return { x: 0, y: 0 };
    return inside({
      x: (flatAt(event).x - bounds.left) / bounds.width,
      y: (flatAt(event).y - bounds.top) / bounds.height,
    });
  };
  const isShort = ({ a, b }: Ends) => {
    const long = Math.max(image.width, image.height);
    return (
      Math.hypot((b.x - a.x) * image.width, (b.y - a.y) * image.height) <
      SHORT * long
    );
  };
  const look = (event: PointerEvent, at: XY) => {
    setUnder({ ...at, left: event.clientX, top: event.clientY, finger: true });
    onUnder?.(at);
  };
  const lookAway = () => {
    setUnder(null);
    onUnder?.(null);
  };

  /** A press on the photo: a new line, or where the end picked goes. */
  const onPress = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const from = placeAt(event);
    if (picked) {
      const line = lines[picked.line];
      setPicked(null);
      if (line) onMove(picked.line, { ...line, [picked.end]: from });
      return;
    }
    const touch = event.pointerType !== 'mouse';
    if (touch) setFingered(true);
    let ends: Ends | null = first && { a: first, b: from };
    follow(event, {
      of: [],
      slop: SLOP,
      move: (e) => {
        const at = placeAt(e);
        ends = { a: first ?? from, b: at };
        setHeld({ line: null, ends });
        if (touch) look(e, at);
      },
      end: (finished, went) => {
        setHeld(null);
        lookAway();
        if (!finished) return;
        if (!went && !first) {
          setFirst(from);
          return;
        }
        setFirst(null);
        if (ends && !isShort(ends)) onDraw(ends);
      },
    });
  };

  const onEnd = (end: End) => (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    const line = lines[end.line];
    const was = line[end.end];
    const press = placeAt(event);
    const touch = event.pointerType !== 'mouse';
    if (touch) setFingered(true);
    setFirst(null);
    let ends = line;
    follow(event, {
      of: [],
      slop: SLOP,
      move: (e) => {
        const at = placeAt(e);
        const to = inside({
          x: was.x + at.x - press.x,
          y: was.y + at.y - press.y,
        });
        ends = { ...line, [end.end]: to };
        setHeld({ line: end.line, ends });
        if (touch) look(e, to);
      },
      end: (finished, went) => {
        setHeld(null);
        lookAway();
        if (!finished) return;
        if (!went) setPicked(end);
        else if (!isShort(ends)) onMove(end.line, ends);
      },
    });
  };

  const onKeyDown = (end: End) => (event: React.KeyboardEvent) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      setPicked(null);
      onRemove(end.line);
      return;
    }
    const way = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[flatKey(event.key)];
    if (!way || !box) return;
    event.preventDefault();
    // A pixel of the screen, or one of the photo when that is larger.
    const step = event.shiftKey ? 10 : 1;
    const line = lines[end.line];
    const at = line[end.end];
    const ends = {
      ...line,
      [end.end]: inside({
        x: at.x + way[0] * step * Math.max(1 / box.width, 1 / image.width),
        y: at.y + way[1] * step * Math.max(1 / box.height, 1 / image.height),
      }),
    };
    if (!isShort(ends)) {
      onMove(end.line, ends, `line ${end.line} ${end.end}`);
    }
  };

  const drawn = lines.map((line, index) =>
    held?.line === index ? held.ends : line,
  );
  if (held && held.line === null) drawn.push(held.ends);
  const ends = lines.flatMap((_, line): End[] => [
    { line, end: 'a' },
    { line, end: 'b' },
  ]);
  const hit = finger ? 44 : 28;
  return (
    <div
      ref={root}
      data-line-stage=""
      data-lines={lines.length}
      className="absolute inset-0 touch-none select-none"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 cursor-crosshair"
        onPointerDown={onPress}
      />
      <OnPicture frame={image}>
        {drawn.map((line, index) => (
          <DrawnLine
            // biome-ignore lint/suspicious/noArrayIndexKey: a line is its place among them
            key={index}
            d={pathOf(runs(line), image)}
          />
        ))}
      </OnPicture>
      {first ? (
        <span
          aria-hidden="true"
          data-first-end=""
          style={{ left: `${first.x * 100}%`, top: `${first.y * 100}%` }}
          className="pointer-events-none absolute size-3 -translate-1/2 rounded-full border border-black/30 bg-brand shadow-sm"
        />
      ) : null}
      {ends.map((at) => {
        const { line: index, end } = at;
        const { x, y } = drawn[index][end];
        const on = picked?.line === index && picked.end === end;
        return (
          <button
            key={`${index} ${end}`}
            type="button"
            data-line-end={`${index} ${end}`}
            aria-pressed={on}
            aria-label={t(
              end === 'a'
                ? '{name}, its start. Arrow keys move it, Delete removes the line.'
                : '{name}, its end. Arrow keys move it, Delete removes the line.',
              { name: names[index] ?? '' },
            )}
            onPointerDown={onEnd(at)}
            onKeyDown={onKeyDown(at)}
            onClick={(event) => {
              // Pressed by a key: picked, as a press picks it.
              if (event.detail === 0) setPicked(at);
            }}
            style={{
              left: `${x * 100}%`,
              top: `${y * 100}%`,
              width: hit,
              height: hit,
            }}
            className="group absolute grid -translate-1/2 cursor-move place-items-center outline-none"
          >
            <span
              aria-hidden="true"
              className="block size-3 rounded-full border border-black/30 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand group-aria-pressed:bg-brand"
            />
          </button>
        );
      })}
      {under && picture && held ? (
        <LineLoupe
          picture={picture}
          at={under}
          middle={seen?.middle}
          line={{ d: pathOf(runs(held.ends), image), frame: image }}
        />
      ) : null}
    </div>
  );
}
