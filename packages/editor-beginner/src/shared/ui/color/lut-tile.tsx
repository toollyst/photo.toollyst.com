'use client';

import { cn, smallLutOf } from '@photo/editor';
import { applyLut, tableOfSmallLut } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { inTurn } from '../../lib/one-by-one';

/**
 * The photo in small as a kept LUT makes it, at full strength, or as it is
 * (`table` null). Painted when its turn comes, from the LUT's small table;
 * what it showed stays until then.
 */
export function LutTile({
  picture,
  table,
  className,
}: {
  /** The photo's own picture that comes into the LUT. */
  picture: ImageData | null;
  table: string | null;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!picture) return;
    return inTurn(async () => {
      const small = table ? await smallLutOf(table) : null;
      const drawn = canvas.current;
      if (!drawn || (table && !small)) return;
      const pixels = new ImageData(
        new Uint8ClampedArray(picture.data),
        picture.width,
        picture.height,
      );
      if (small) applyLut(pixels.data, tableOfSmallLut(small));
      if (drawn.width !== pixels.width || drawn.height !== pixels.height) {
        drawn.width = pixels.width;
        drawn.height = pixels.height;
      }
      drawn.getContext('2d')?.putImageData(pixels, 0, 0);
      drawn.dataset.painted = '';
    });
  }, [picture, table]);
  return (
    <canvas
      ref={canvas}
      width={1}
      height={1}
      className={cn('block size-full bg-muted object-cover', className)}
    />
  );
}
