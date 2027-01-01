'use client';

import { boxOn, cn, pixelAt, useScreenRatio } from '@photo/editor';
import { useLayoutEffect, useRef } from 'react';

import { useBox } from '../../lib/use/use-box';

/** A bitmap as large as the box it is in; it stays its maker's. */
export function Drawn({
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

/**
 * A bitmap over the box it is in, in the screen's own pixels: made smaller
 * once and well, as the stage's picture is, so what is fine in it (a brick
 * wall, a blind) looks as it does on the photo itself.
 */
export function DrawnToScreen({ picture }: { picture: ImageBitmap }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useBox(ref);
  const ratio = useScreenRatio();
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !size) return;
    // As many as the screen puts it on, from where it begins on the page.
    // Looked at closely it is larger than the bitmap: that many are enough.
    const { left, top, right, bottom } = boxOn(canvas);
    const wide = Math.max(1, pixelAt(right, ratio) - pixelAt(left, ratio));
    const high = Math.max(1, pixelAt(bottom, ratio) - pixelAt(top, ratio));
    canvas.width = Math.min(wide, picture.width);
    canvas.height = Math.min(high, picture.height);
    context.imageSmoothingQuality = 'high';
    try {
      context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    } catch {
      // Closed already: another is on its way.
    }
  }, [picture, size, ratio]);
  return <canvas ref={ref} className="absolute inset-0 size-full" />;
}
