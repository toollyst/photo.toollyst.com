'use client';

import { cn } from '@photo/editor';
import { invertHomography, type Size, squareToQuad } from '@photo/engine';
import { useLayoutEffect, useRef } from 'react';

import { useBox } from '../../../shared/lib/use-box';

/** A bitmap as large as the box it is in; it stays its maker's. */
function Drawn({
  picture,
  className,
  style,
}: {
  picture: ImageBitmap;
  className?: string;
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Before it is painted: no empty canvas is seen.
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    canvas.width = picture.width;
    canvas.height = picture.height;
    try {
      context.drawImage(picture, 0, 0);
    } catch {
      // Closed already: another is on its way.
    }
  }, [picture]);
  return (
    <canvas
      ref={ref}
      className={cn('absolute inset-0 size-full', className)}
      style={style}
    />
  );
}

/** The whole photo under its frame: dark where nothing is drawn of it yet. */
export const WholePicture = ({ picture }: { picture: ImageBitmap | null }) => (
  <div
    data-whole={picture ? 'drawn' : 'coming'}
    className="absolute inset-0 bg-black/75 shadow-lg"
  >
    {picture ? <Drawn picture={picture} /> : null}
  </div>
);

/** The CSS transform that puts `quad` (0–1 of a box) in the corners of a box of this size. */
export function matrixTo(quad: readonly number[], { width, height }: Size) {
  const from = squareToQuad(quad);
  const m = from && invertHomography(from);
  if (!m || !width || !height) return undefined;
  const [a, b, c, d, e, f, g, h, i] = m;
  // From the box's pixels to 0–1, and back; column by column.
  const across = [a, (d * height) / width, 0, g / width];
  const down = [(b * width) / height, e, 0, h / height];
  const at = [c * width, f * height, 0, i];
  return `matrix3d(${[...across, ...down, 0, 0, 1, 0, ...at].join(',')})`;
}

/** What was framed of a picture, as the photo is about to show it. */
export function FramedPicture({
  picture,
  quad,
}: {
  picture: ImageBitmap;
  quad: readonly number[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const size = useBox(box);
  return (
    <div
      ref={box}
      data-framed=""
      className="absolute inset-0 overflow-hidden shadow-lg"
    >
      <Drawn
        picture={picture}
        className="origin-top-left"
        style={{ transform: size ? matrixTo(quad, size) : undefined }}
      />
    </div>
  );
}
