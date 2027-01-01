'use client';

import { stageTurn, useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import {
  type ReactNode,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { meanOf, REACH } from '../../lib/mean-color';
import { DrawnLine } from './drawn-line';

/** Pixels across it, each this many CSS px. */
const ACROSS = 11;
const ZOOM = 10;
const SIDE = ACROSS * ZOOM;
/** Under the picture, its color in numbers. */
const WORDS = 26;
/** From the pointer: a mouse's is in the way of nothing, a finger hides what is under it. */
const FROM_MOUSE = 18;
const FROM_FINGER = 44;
/** Kept from the window's edges. */
const EDGE = 8;

export type LoupeAt = {
  /** The place on the picture, 0–1. */
  x: number;
  y: number;
  /** The pointer, on the screen. */
  left: number;
  top: number;
  finger: boolean;
};

/** Where on the screen it stands: beside a mouse, over a finger, or beside it at the window's top. */
export function loupePlace(
  { left, top, finger }: Pick<LoupeAt, 'left' | 'top' | 'finger'>,
  window: { width: number; height: number },
): { left: number; top: number } {
  const height = SIDE + WORDS;
  const beside = (from: number) =>
    left + from + SIDE + EDGE <= window.width
      ? left + from
      : left - from - SIDE;
  if (!finger) {
    return {
      left: beside(FROM_MOUSE),
      top:
        top + FROM_MOUSE + height + EDGE <= window.height
          ? top + FROM_MOUSE
          : top - FROM_MOUSE - height,
    };
  }
  const over = top - FROM_FINGER - height;
  if (over >= EDGE) {
    return {
      left: Math.min(
        window.width - SIDE - EDGE,
        Math.max(EDGE, left - SIDE / 2),
      ),
      top: over,
    };
  }
  return { left: beside(FROM_FINGER), top: EDGE };
}

/** What is being drawn there: a path in pixels of a picture `frame` big. */
export type LoupeLine = { d: string; frame: Size };

const HALF = (ACROSS - 1) / 2;

/** The photo's own pixels round a place, large, over everything; `under` them, what they say. */
function Glass({
  picture,
  x,
  y,
  at,
  mark,
  under,
  onDrawn,
}: {
  picture: ImageBitmap;
  /** The pixel in the middle. */
  x: number;
  y: number;
  at: LoupeAt;
  /** What marks it. */
  mark: ReactNode;
  under?: ReactNode;
  /** Told once the pixels round it are drawn. */
  onDrawn?: (context: CanvasRenderingContext2D) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The way the photo is seen, to the nearest quarter: its square stays full.
  const { turn, flipped } = stageTurn();
  const quarter = Math.round(turn / 90) * 90;
  const drawn = useEffectEvent((context: CanvasRenderingContext2D) =>
    onDrawn?.(context),
  );

  // Over everything: the stage it stands in clips and moves what is inside.
  useLayoutEffect(() => box.current?.showPopover(), []);

  // Before it is painted: nothing else shows in it first.
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d', {
      willReadFrequently: true,
    });
    if (!context) return;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, ACROSS, ACROSS);
    context.drawImage(picture, HALF - x, HALF - y);
    drawn(context);
  }, [picture, x, y]);

  return (
    <div
      ref={box}
      popover="manual"
      data-loupe
      style={{
        ...loupePlace(at, { width: innerWidth, height: innerHeight }),
        width: SIDE,
      }}
      className="pointer-events-none fixed inset-auto m-0 overflow-hidden rounded-xl border-0 bg-popover p-0 text-popover-foreground shadow-lg ring-1 ring-border"
    >
      <div
        className="relative bg-checkerboard"
        style={{ rotate: `${quarter}deg`, scale: flipped ? '-1 1' : undefined }}
      >
        <canvas
          ref={canvas}
          width={ACROSS}
          height={ACROSS}
          style={{ width: SIDE, height: SIDE }}
          className="block [image-rendering:pixelated]"
        />
        {mark}
      </div>
      {under}
    </div>
  );
}

/** A square round the pixels in the middle, so many each way. */
const Square = ({ reach }: { reach: number }) => (
  <span
    aria-hidden
    style={{ inset: (ACROSS / 2 - reach - 0.5) * ZOOM }}
    className="absolute rounded-xs shadow-[0_0_0_1px_black] ring-1 ring-white ring-inset"
  />
);

/**
 * The photo's own pixels round a place, large, and their color in numbers
 * (the mean of those in the square), so whether it is gray can be read.
 */
export function Loupe({ picture, at }: { picture: ImageBitmap; at: LoupeAt }) {
  const t = useT();
  const [color, setColor] = useState<readonly number[] | null>(null);
  return (
    <Glass
      picture={picture}
      x={Math.min(picture.width - 1, Math.floor(at.x * picture.width))}
      y={Math.min(picture.height - 1, Math.floor(at.y * picture.height))}
      at={at}
      mark={<Square reach={REACH} />}
      under={
        <p
          style={{ height: WORDS }}
          className="m-0 flex items-center justify-center gap-2 font-mono text-2xs tabular-nums"
        >
          {color ? color.join(' ') : t('Nothing here')}
        </p>
      }
      onDrawn={(context) => {
        const side = 2 * REACH + 1;
        const { data } = context.getImageData(
          HALF - REACH,
          HALF - REACH,
          side,
          side,
        );
        setColor(meanOf(data));
      }}
    />
  );
}

/**
 * The same over a finger that draws: the pixel under it marked, and the
 * line it draws there. Past the photo's edge there are no pixels.
 */
export function LineLoupe({
  picture,
  at,
  middle,
  line: { d, frame },
}: {
  picture: ImageBitmap;
  at: LoupeAt;
  /** The place in the picture's own pixels, and how many of them one of the frame's is, where it is another picture than the frame's. */
  middle?: { x: number; y: number; scale: number };
  line: LoupeLine;
}) {
  const x = Math.floor(middle?.x ?? at.x * picture.width);
  const y = Math.floor(middle?.y ?? at.y * picture.height);
  const scale = middle?.scale ?? picture.width / frame.width;
  // Where the line is drawn: the frame's place, that large.
  const left = middle ? Math.floor(at.x * frame.width * scale) : x;
  const top = middle ? Math.floor(at.y * frame.height * scale) : y;
  return (
    <Glass
      picture={picture}
      x={x}
      y={y}
      at={at}
      mark={
        <>
          <svg
            aria-hidden="true"
            data-loupe-pixel={`${x} ${y}`}
            viewBox={`${left - HALF} ${top - HALF} ${ACROSS} ${ACROSS}`}
            className="absolute inset-0 size-full"
          >
            <g
              transform={`scale(${scale} ${middle ? scale : picture.height / frame.height})`}
            >
              <DrawnLine d={d} />
            </g>
          </svg>
          <Square reach={0} />
        </>
      }
    />
  );
}
