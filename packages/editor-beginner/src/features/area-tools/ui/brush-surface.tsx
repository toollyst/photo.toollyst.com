'use client';

import { BRUSH_KEYS, isTypingTarget, keyCommand } from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  dragOnStage,
  keysOf,
  type Moved,
} from '../../../shared/lib/stage/drag-on-stage';
import { strokeEnd, strokeEnded } from '../../../shared/lib/stage/stroke-ends';
import {
  type BrushHand,
  pxSize,
  useBrushHand,
} from '../../../shared/lib/use/use-brush-hand';
import {
  brushStep,
  pxBrush,
  setPxBrush,
  usePxBrush,
} from '../../../shared/model/tools/px-brush';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import type { XY } from '../lib/box';
import { KeysHeld } from '../lib/keys';
import { AreaSurface, type Hover } from './area-surface';

/** A hand moves this far on the screen, in CSS px, for a point of its way. */
const GAP = 0.75;
/** To where a pixel of the largest photo is told in a hundredth. */
const share = (value: number) => Math.round(value * 1e7) / 1e7;

/** What a brush's strokes do, as they are painted. */
export type Strokes = {
  /** One begins; `alt`: with ⌥ held. */
  begin: (alt: boolean) => void;
  /** It went on: all its points, 0–1 (x, y pairs), and how wide its brush is, in % of the shorter side. */
  go: (points: number[], size: number) => void;
  /** Let go of; not `done`: called off. */
  end: (done: boolean) => void;
  /** Where the brush is with no stroke under way, in the picture's pixels; null: nowhere. */
  over?: (at: XY | null) => void;
};

/** A round brush drawn over the photo, as wide as it paints; `sign`: what it does. */
export function useBrushRing(frame: Size, size: number, sign: string) {
  const ring = useRef<HTMLSpanElement>(null);
  /** Puts it where the brush is; null: nowhere. */
  const put = (at: XY | null) => {
    const element = ring.current;
    if (!element) return;
    element.style.opacity = at ? '1' : '0';
    if (!at) return;
    element.style.left = `${(100 * at.x) / frame.width}%`;
    element.style.top = `${(100 * at.y) / frame.height}%`;
  };
  const drawn = (name: string) => (
    <span
      ref={ring}
      aria-hidden="true"
      data-edge-brush={name}
      style={{
        opacity: 0,
        width: `${(100 * size) / frame.width}%`,
        height: `${(100 * size) / frame.height}%`,
      }}
      className="pointer-events-none absolute grid -translate-1/2 place-items-center rounded-full border border-white shadow-[0_0_0_1px_black]"
    >
      <span className="font-mono text-2xs leading-none text-white [text-shadow:0_0_2px_black]">
        {sign}
      </span>
    </span>
  );
  return { put, drawn };
}

/** The keys that make a tool's brush smaller and larger. */
export function useBrushSizeKeys(tool: string, short: number, on = true) {
  useEffect(() => {
    if (!on) return;
    const onKey = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      const way =
        command === BRUSH_KEYS.smaller.id
          ? -1
          : command === BRUSH_KEYS.larger.id
            ? 1
            : 0;
      if (!way) return;
      setPxBrush(tool, brushStep(pxBrush(tool, short), way));
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, short, on]);
}

/** Tells whether ⌥ is held, whatever is under the pointer; false as it goes. */
export function useAltHeld(tell: (alt: boolean) => void) {
  const said = useEffectEvent(tell);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Alt') said(event.type === 'keydown');
    };
    const letGo = () => said(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, []);
}

/** The points of a stroke as a hand goes, those nearer than `gap` pixels to the last left out. */
export class Way {
  readonly points: XY[] = [];

  /** On through these; false when it stayed where it was. */
  on(points: readonly XY[], gap: number): boolean {
    let added = false;
    for (const point of points) {
      const last = this.points.at(-1);
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < gap) {
        continue;
      }
      this.points.push(point);
      added = true;
    }
    return added;
  }

  shares({ width, height }: Size): number[] {
    return this.points.flatMap(({ x, y }) => [
      share(x / width),
      share(y / height),
    ]);
  }
}

/** What a finger covers is shown beside it, the brush's round on it. */
export function showBrushUnder(now: Moved, brush: number, frame: Size) {
  const { at } = now;
  const reach = brush / 2;
  const d = `M${at.x - reach} ${at.y}a${reach} ${reach} 0 1 0 ${2 * reach} 0a${reach} ${reach} 0 1 0 ${-2 * reach} 0Z`;
  showUnder({ ...now, dragged: true, space: false }, d, frame);
}

/** The gap between two points of a way, in pixels of a picture `wide` CSS px on the screen. */
export const gapOf = (picture: Element, frame: Size) =>
  (GAP * frame.width) / picture.getBoundingClientRect().width;

/**
 * What a round brush paints on over the photo: its ring, its size by the
 * keys, a finger's loupe, the keyboard's cross. One stroke at a time, told
 * as it goes; put down in the middle of one, it is called off.
 */
export function BrushSurface({
  photoId,
  frame,
  tool,
  sign,
  name,
  on = true,
  busy = false,
  soft,
  strokes,
  children,
}: {
  photoId: string;
  frame: Size;
  /** Whose brush: its size is its own. */
  tool: string;
  /** What a stroke does, in the ring, and by a name of its own. */
  sign: string;
  name: string;
  /** It paints at all now. */
  on?: boolean;
  /** What it goes by isn't there yet. */
  busy?: boolean;
  /** How soft its edge is, where that is its own. */
  soft?: BrushHand['soft'];
  strokes: Strokes;
  children?: ReactNode;
}) {
  const [keys] = useState(() => new KeysHeld());
  const short = Math.min(frame.width, frame.height);
  const size = usePxBrush(tool, short);
  const way = useRef<{ way: Way; px: number } | null>(null);
  const { put, drawn } = useBrushRing(frame, size, sign);
  useBrushSizeKeys(tool, short);
  useBrushHand({ size: pxSize(tool, short), soft }, on);

  const go = (points: readonly XY[], gap: number) => {
    const now = way.current;
    if (!now?.way.on(points, gap)) return;
    strokes.go(now.way.shares(frame), (100 * now.px) / short);
  };
  const begin = (at: XY, alt: boolean, joins = false) => {
    way.current = { way: new Way(), px: pxBrush(tool, short) };
    strokes.begin(alt);
    const from = joins ? strokeEnd(tool, photoId) : null;
    go(from ? [from, at] : [at], 0);
  };
  const end = (done: boolean) => {
    if (!way.current) return;
    const last = way.current.way.points.at(-1);
    if (done && last) strokeEnded(tool, photoId, last);
    way.current = null;
    strokes.end(done);
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    if (!on) return;
    const finger = event.pointerType === 'touch';
    const { alt, shift } = keysOf(event);
    const picture =
      event.currentTarget.closest('[data-photo-shown]') ?? event.currentTarget;
    let begun = false;
    dragOnStage(event, {
      photoId,
      frame,
      slop: 0,
      move: (now) => {
        if (!begun) {
          begun = true;
          begin(now.at, alt, shift);
        }
        // ⇧ held from the press on goes straight.
        go(now.trail.length ? now.trail : [now.at], gapOf(picture, frame));
        put(now.at);
        if (finger) showBrushUnder(now, pxBrush(tool, short), frame);
      },
      end: (done) => {
        fingerGone();
        end(done);
        if (finger) put(null);
      },
    });
  };

  const onHover = (now: Hover | null) => {
    // The keyboard's cross paints as it goes.
    if (way.current && now && !now.client) go([now.at], 0.01);
    put(now?.at ?? null);
    if (!way.current) strokes.over?.(now?.at ?? null);
  };
  /** Enter with the cross: a stroke begins there, and ends with the next. */
  const onEnter = (at: XY) => {
    if (!on) return;
    if (way.current) end(true);
    else begin(at, false);
  };

  const callOff = useEffectEvent(() => end(false));
  useLayoutEffect(() => () => callOff(), []);

  return (
    <AreaSurface
      photoId={photoId}
      frame={frame}
      keys={keys}
      paints
      cursor={on ? (busy ? 'progress' : 'none') : 'not-allowed'}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
    >
      {children}
      {drawn(name)}
    </AreaSurface>
  );
}
