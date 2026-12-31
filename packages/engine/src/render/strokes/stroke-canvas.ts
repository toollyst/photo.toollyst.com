import { createCanvas } from '../canvas';
import { drawnSoFar, keepDrawn } from './stroke-cache';

/*
 * Worker only. The 8-bit engine's strokes kept (`stroke-cache.ts`): a
 * canvas that starts as what the longest run of a layer's strokes drew,
 * put down exactly (a bitmap drawn on a clear canvas at its own size is
 * its pixels), and what the canvas holds once the rest are drawn, kept
 * for the next stroke.
 */

/** What an 8-bit drawing keeps: its pixels, and what its strokes carry on to the next (a mixer brush's paint). */
type KeptCanvas<S> = { bitmap: ImageBitmap; state: S };

/** A canvas to draw a layer's strokes on, with those already drawn on it. */
export type ResumedCanvas<S> = {
  canvas: OffscreenCanvas;
  context: OffscreenCanvasRenderingContext2D;
  /** How many strokes are drawn on it already. */
  done: number;
  /** What those strokes carried on; null when none are drawn. */
  state: S | null;
  /** `done` when it came from a kept drawing, null when it is clear. */
  from: number | null;
};

/**
 * A clear `width` × `height` canvas with the longest run of strokes (by
 * their `strokeKeys`) already drawn put on it.
 */
export function resumedCanvas<S>(
  keys: readonly string[],
  width: number,
  height: number,
): ResumedCanvas<S> {
  const [canvas, context] = createCanvas(width, height);
  const found = drawnSoFar<KeptCanvas<S>>(keys);
  if (!found) return { canvas, context, done: 0, state: null, from: null };
  // Drawn at once: a kept bitmap is let go only from a task of its own.
  context.drawImage(found.value.bitmap, 0, 0);
  return {
    canvas,
    context,
    done: found.done,
    state: found.value.state,
    from: found.done,
  };
}

/**
 * Keeps what `canvas` holds, all the strokes of `keys` drawn (from `from`
 * on: `ResumedCanvas.from`), with what they carry on.
 */
export async function keepCanvas<S>(
  keys: readonly string[],
  from: number | null,
  canvas: OffscreenCanvas,
  state: S,
) {
  if (keys.length < 2 || from === keys.length - 1) return;
  const bitmap = await createImageBitmap(canvas);
  keepDrawn<KeptCanvas<S>>(
    keys,
    from,
    { bitmap, state },
    bitmap.width * bitmap.height * 4,
    (kept) => kept.bitmap.close(),
  );
}
