'use client';

import { fitSide, paintStrokes, type Size, type Stroke } from '@photo/engine';
import { useEffect, useLayoutEffect, useRef } from 'react';

/** The side, in px, strokes are drawn at while they are painted: the screen's, no more. */
const SIDE = 2048;

/** One canvas to draw a stroke's picture on, kept while the brush is in hand. */
type Desk = { width: number; height: number; one: OffscreenCanvas };

/** Lays `picture` on `context` where a stroke goes, as soft as it is. */
function lay(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  desk: Desk,
  stroke: Stroke,
  picture: ImageBitmap | null,
) {
  const one = desk.one.getContext('2d');
  if (!one || !picture) return;
  const { width, height } = desk;
  one.globalCompositeOperation = 'source-over';
  one.clearRect(0, 0, width, height);
  paintStrokes(
    one,
    [{ ...stroke, erase: false, color: undefined }],
    width,
    height,
  );
  one.globalCompositeOperation = 'source-in';
  one.imageSmoothingQuality = 'high';
  one.drawImage(picture, 0, 0, width, height);
  context.drawImage(desk.one, 0, 0);
}

/**
 * Strokes as they will be on the photo, before it is drawn with them: the
 * photo as it was where they paint, what is under the layer where they take
 * back. `live`: the one under the hand.
 */
export function PaintedStrokes({
  strokes,
  live,
  was,
  under,
  image,
}: {
  strokes: readonly Stroke[];
  live: Stroke | null;
  was: ImageBitmap | null;
  under: ImageBitmap | null;
  image: Size;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const desk = useRef<Desk | null>(null);
  /** Those before the one under the hand, drawn once. */
  const laid = useRef<{ canvas: OffscreenCanvas; of: unknown[] } | null>(null);
  const { width, height } = fitSide(image, SIDE);
  const empty = !strokes.length && !live;
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (empty) return;
    if (desk.current?.width !== width || desk.current.height !== height) {
      desk.current = { width, height, one: new OffscreenCanvas(width, height) };
      laid.current = null;
    }
    const pictureOf = (stroke: Stroke) => (stroke.erase ? under : was);
    const of = [was, under, ...strokes];
    if (
      laid.current?.of.length !== of.length ||
      laid.current.of.some((each, i) => each !== of[i])
    ) {
      const all = laid.current?.canvas ?? new OffscreenCanvas(width, height);
      const on = all.getContext('2d');
      if (!on) return;
      on.clearRect(0, 0, width, height);
      for (const each of strokes) {
        lay(on, desk.current, each, pictureOf(each));
      }
      laid.current = { canvas: all, of };
    }
    context.drawImage(laid.current.canvas, 0, 0);
    if (live) lay(context, desk.current, live, pictureOf(live));
  }, [strokes, live, was, under, width, height, empty]);
  useEffect(
    () => () => {
      desk.current = null;
      laid.current = null;
    },
    [],
  );
  return (
    <canvas
      ref={canvas}
      data-painted-back={empty ? undefined : strokes.length + (live ? 1 : 0)}
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}
