'use client';

import {
  boxOn,
  cn,
  flatKey,
  isModKey,
  panStage,
  seenWay,
  stageTurn,
  useEscape,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useState,
} from 'react';

import { pictureUnder, type XY } from '../lib/stage/drag-on-stage';

/*
 * The keyboard's cross on the photo, for tools a mouse would press it with:
 * Enter puts it there, the arrows move it, Enter again is a press.
 */

export const ARROWS: Readonly<Record<string, XY | undefined>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
/** With ⇧ it goes so many pixels of the screen a press. */
const FAR = 20;
/** It is kept this far (CSS px) from the stage's edges. */
const EDGE = 24;

/** The middle of a picture's pixel. */
const middleOf = (pixel: number, size: number) =>
  Math.min(size, Math.max(1, Math.floor(pixel) + 1)) - 0.5;

/** The middle of what shows of the photo. */
function middle(own: Element, frame: Size): XY {
  const picture = boxOn(pictureUnder(own));
  const stage = boxOn(own.closest('[data-stage]') ?? own);
  const x =
    (Math.max(picture.left, stage.left) +
      Math.min(picture.right, stage.right)) /
    2;
  const y =
    (Math.max(picture.top, stage.top) +
      Math.min(picture.bottom, stage.bottom)) /
    2;
  return {
    x: middleOf(
      ((x - picture.left) / picture.width) * frame.width,
      frame.width,
    ),
    y: middleOf(
      ((y - picture.top) / picture.height) * frame.height,
      frame.height,
    ),
  };
}

/** The cross for a surface over the photo: where it is, in its pixels, what puts it away, the surface's keys, and itself. */
export function useKeyCross({
  photoId,
  frame,
  onEnter,
  waits = false,
}: {
  photoId: string;
  frame: Size;
  onEnter: (at: XY) => void;
  /** Enter is another's while there is no cross. */
  waits?: boolean;
}): {
  cross: XY | null;
  drop: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  mark: ReactNode;
} {
  const [cross, setCross] = useState<XY | null>(null);
  useEscape('drag', () => {
    if (!cross) return false;
    setCross(null);
    return true;
  });
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const own = event.currentTarget;
    if (event.key === 'Enter') {
      if (!cross && waits) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (cross) onEnter(cross);
      else setCross(middle(own, frame));
      return;
    }
    const by = ARROWS[flatKey(event.key)];
    if (!cross || !by || event.altKey || isModKey(event.nativeEvent)) return;
    event.preventDefault();
    event.stopPropagation();
    const picture = boxOn(pictureUnder(own));
    const scale = picture.width / frame.width;
    const step = Math.max(1, Math.round((event.shiftKey ? FAR : 1) / scale));
    const next = {
      x: middleOf(cross.x + by.x * step, frame.width),
      y: middleOf(cross.y + by.y * step, frame.height),
    };
    setCross(next);
    // It stays on the stage: the photo comes along.
    const stage = boxOn(own.closest('[data-stage]') ?? own);
    const left = picture.left + next.x * scale;
    const top = picture.top + next.y * scale;
    const out = (at: number, from: number, to: number) =>
      at < from + EDGE ? from + EDGE - at : at > to - EDGE ? to - EDGE - at : 0;
    const dx = out(left, stage.left, stage.right);
    const dy = out(top, stage.top, stage.bottom);
    if (!dx && !dy) return;
    const way = seenWay({ x: dx, y: dy }, stageTurn());
    panStage(photoId, way.x, way.y);
  };
  return {
    cross,
    drop: () => setCross(null),
    onKeyDown,
    mark: cross ? <Cross at={cross} frame={frame} /> : null,
  };
}

const ARM = 'absolute bg-white shadow-[0_0_0_1px_black]';

function Cross({ at, frame }: { at: XY; frame: Size }) {
  return (
    <span
      aria-hidden="true"
      data-area-cross
      style={{
        left: `${(at.x / frame.width) * 100}%`,
        top: `${(at.y / frame.height) * 100}%`,
      }}
      className="pointer-events-none absolute size-6 -translate-1/2"
    >
      <span className={cn(ARM, 'top-0 left-2.75 h-2 w-0.5')} />
      <span className={cn(ARM, 'bottom-0 left-2.75 h-2 w-0.5')} />
      <span className={cn(ARM, 'top-2.75 left-0 h-0.5 w-2')} />
      <span className={cn(ARM, 'top-2.75 right-0 h-0.5 w-2')} />
    </span>
  );
}
