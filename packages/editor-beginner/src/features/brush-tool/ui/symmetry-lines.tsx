'use client';

import { useT } from '@photo/editor';
import { type Size, symmetryLines } from '@photo/engine';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';

import {
  dragOnStage,
  pictureUnder,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { DrawnLine, OnPicture } from '../../../shared/ui/stage/drawn-line';
import { turned, useSymmetry } from '../model/symmetry';

/** How far its turning knob is from its middle, in CSS px. */
const KNOB = 72;
/** So near the photo's middle (CSS px) it goes there. */
const SNAP = 6;
/** What ⇧ turns it by. */
const EIGHTH = 15;

const WAYS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const move = (x: number, y: number) => useSymmetry.setState({ x, y });

/** What strokes are painted again across, on the photo: its middle is dragged, and it is turned. */
export function SymmetryLines({
  photoId,
  frame,
}: {
  photoId: string;
  frame: Size;
}) {
  const t = useT();
  const symmetry = useSymmetry();
  const finger = useFinger();
  if (symmetry.kind === 'none') return null;
  const { x, y, angle } = symmetry;
  const lines = symmetryLines(symmetry, frame.width, frame.height);

  const onMiddle = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    let press: XY | null = null;
    const shown = pictureUnder(event.currentTarget);
    dragOnStage(event, {
      photoId,
      frame,
      slop: 2,
      move: ({ at, dragged, keys }) => {
        press ??= at;
        if (!dragged) return;
        const px = frame.width / shown.getBoundingClientRect().width;
        // ⇧: only across, or only down.
        const across =
          !keys.shift || Math.abs(at.x - press.x) >= Math.abs(at.y - press.y);
        const to = (value: number, whole: number) =>
          Math.abs(value - whole / 2) < SNAP * px ? 0.5 : value / whole;
        move(
          across ? to(x * frame.width + at.x - press.x, frame.width) : x,
          !keys.shift || !across
            ? to(y * frame.height + at.y - press.y, frame.height)
            : y,
        );
      },
      end: (done) => {
        if (!done) move(x, y);
      },
    });
  };
  const onTurn = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    dragOnStage(event, {
      photoId,
      frame,
      slop: 2,
      move: ({ at, dragged, keys }) => {
        if (!dragged) return;
        const way =
          (Math.atan2(at.y - y * frame.height, at.x - x * frame.width) * 180) /
            Math.PI +
          90;
        useSymmetry.setState({
          angle: turned(
            keys.shift ? Math.round(way / EIGHTH) * EIGHTH : Math.round(way),
          ),
        });
      },
      end: (done) => {
        if (!done) useSymmetry.setState({ angle });
      },
    });
  };
  const byKeys =
    (go: (across: number, down: number) => void) =>
    (event: ReactKeyboardEvent) => {
      const way = WAYS[event.key];
      if (!way) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 10 : 1;
      go(way[0] * step, way[1] * step);
    };

  const hit = finger ? 44 : 28;
  const t0 = ((angle - 90) * Math.PI) / 180;
  const at = (dx = 0, dy = 0): CSSProperties => ({
    left: `calc(${x * 100}% + ${dx}px)`,
    top: `calc(${y * 100}% + ${dy}px)`,
    width: hit,
    height: hit,
  });
  const HANDLE =
    'group absolute grid -translate-1/2 touch-none place-items-center outline-none';
  const DOT =
    'block rounded-full border border-black/30 bg-white shadow-sm group-focus-visible:ring-3 group-focus-visible:ring-brand';
  return (
    <>
      <div
        data-symmetry={symmetry.kind}
        className="pointer-events-none absolute inset-0 overflow-hidden opacity-70"
      >
        <OnPicture frame={frame}>
          {lines.map((line, i) => (
            <DrawnLine
              // biome-ignore lint/suspicious/noArrayIndexKey: a line is its place among them
              key={i}
              d={`M${line.map(([px, py]) => `${px} ${py}`).join('L')}`}
            />
          ))}
        </OnPicture>
      </div>
      <button
        type="button"
        data-symmetry-middle
        aria-label={t('The middle of the symmetry. Arrow keys move it.')}
        style={at()}
        onPointerDown={onMiddle}
        onKeyDown={byKeys((dx, dy) =>
          move(x + dx / frame.width, y + dy / frame.height),
        )}
        className={`${HANDLE} cursor-move`}
      >
        <span aria-hidden="true" className={`${DOT} size-3`} />
      </button>
      <button
        type="button"
        data-symmetry-turn
        aria-label={t('Turn the symmetry. Arrow keys turn it.')}
        style={at(KNOB * Math.cos(t0), KNOB * Math.sin(t0))}
        onPointerDown={onTurn}
        onKeyDown={byKeys((dx, dy) =>
          useSymmetry.setState({ angle: turned(angle + (dx || dy)) }),
        )}
        className={`${HANDLE} cursor-grab active:cursor-grabbing`}
      >
        <span aria-hidden="true" className={`${DOT} size-2.5 bg-brand`} />
      </button>
    </>
  );
}
