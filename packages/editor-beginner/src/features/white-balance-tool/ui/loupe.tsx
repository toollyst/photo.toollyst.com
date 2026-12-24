'use client';

import { useT } from '@photo/editor';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Pixels across it, each this many CSS px. */
const ACROSS = 11;
const ZOOM = 10;
const SIDE = ACROSS * ZOOM;
/** The pixels read round the middle, each way: what the dropper takes. */
const REACH = 2;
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

/**
 * The photo's own pixels round a place, large, and their color in numbers
 * (the mean of those in the square), so whether it is gray can be read.
 */
export function Loupe({ picture, at }: { picture: ImageBitmap; at: LoupeAt }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState<readonly number[] | null>(null);
  const x = Math.min(picture.width - 1, Math.floor(at.x * picture.width));
  const y = Math.min(picture.height - 1, Math.floor(at.y * picture.height));

  // Over everything: the stage it stands in clips and moves what is inside.
  useLayoutEffect(() => box.current?.showPopover(), []);

  useEffect(() => {
    const context = canvas.current?.getContext('2d', {
      willReadFrequently: true,
    });
    if (!context) return;
    const half = (ACROSS - 1) / 2;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, ACROSS, ACROSS);
    context.drawImage(picture, half - x, half - y);
    const side = 2 * REACH + 1;
    const { data } = context.getImageData(
      half - REACH,
      half - REACH,
      side,
      side,
    );
    const sum = [0, 0, 0];
    let weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3] / 255;
      for (let c = 0; c < 3; c++) sum[c] += data[i + c] * alpha;
      weight += alpha;
    }
    setColor(weight ? sum.map((v) => Math.round(v / weight)) : null);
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
      <div className="relative bg-checkerboard">
        <canvas
          ref={canvas}
          width={ACROSS}
          height={ACROSS}
          style={{ width: SIDE, height: SIDE }}
          className="block [image-rendering:pixelated]"
        />
        <span
          aria-hidden
          style={{ inset: (ACROSS / 2 - REACH - 0.5) * ZOOM }}
          className="absolute rounded-xs shadow-[0_0_0_1px_black] ring-1 ring-white ring-inset"
        />
      </div>
      <p
        style={{ height: WORDS }}
        className="m-0 flex items-center justify-center gap-2 font-mono text-2xs tabular-nums"
      >
        {color ? color.join(' ') : t('Nothing here')}
      </p>
    </div>
  );
}
