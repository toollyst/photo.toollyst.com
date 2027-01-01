'use client';

import type { LayerLines } from '@photo/doc';
import { cn, useStageView } from '@photo/editor';
import type { Size } from '@photo/engine';

import { pathD } from '../../../shared/lib/path-svg';
import { Drawn, DrawnToScreen } from '../../../shared/ui/stage/drawn';

/** Some layers: `clear`, by themselves, where there is nothing else. */
export const OnlyPicture = ({
  picture,
  clear,
}: {
  picture: ImageBitmap;
  clear: boolean;
}) => (
  <div
    data-only-ground={clear ? 'alone' : 'on'}
    data-seen-by
    className={cn('absolute inset-0 shadow-lg', clear && 'bg-checkerboard')}
  >
    <Drawn picture={picture} />
  </div>
);

/** Layers as lines one pixel of the screen wide, at any zoom, on a plain page. */
export const LinesPicture = ({
  frame,
  lines,
}: {
  frame: Size;
  lines: readonly LayerLines[];
}) => (
  <div data-lines-ground className="absolute inset-0 bg-background shadow-lg">
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full overflow-visible fill-none stroke-foreground"
    >
      {lines.map(({ stepId, path, box }) => (
        <path
          key={stepId}
          data-line-of={stepId}
          d={pathD(path)}
          vectorEffect="non-scaling-stroke"
          className={box ? 'stroke-muted-foreground' : undefined}
        />
      ))}
    </svg>
  </div>
);

/** The pixels of a smaller file: squares where they are larger than the screen's, else made small as the photo is. */
export function PixelsPicture({
  photoId,
  picture,
  width,
}: {
  photoId: string;
  picture: ImageBitmap;
  /** How wide the photo itself is. */
  width: number;
}) {
  const large = useStageView(
    (s) => (s.zooms[photoId] ?? 0) * width >= picture.width,
  );
  return (
    <div
      data-pixels-ground={picture.width}
      data-seen-by
      className="absolute inset-0 bg-checkerboard shadow-lg"
    >
      {large ? (
        <Drawn picture={picture} className="[image-rendering:pixelated]" />
      ) : (
        <DrawnToScreen picture={picture} />
      )}
    </div>
  );
}
