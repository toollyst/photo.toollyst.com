'use client';

import { layerFrame, type Photo } from '@photo/editor';

import { useSeenAs } from '../../../shared/model/stage/seen-as';
import { insideOf } from '../model/inside';

/** Over what will be cut off: the stage itself, as if it was. */
export function InsideCover({ photo }: { photo: Photo }) {
  const on = useSeenAs((s) => s.inside);
  const inside = on ? insideOf(photo) : null;
  if (!inside) return null;
  const { width, height } = layerFrame(photo);
  const pages = inside
    .map(
      (page) =>
        `M${page.x} ${page.y}h${page.width}v${page.height}h${-page.width}z`,
    )
    .join('');
  return (
    <svg
      aria-hidden="true"
      data-inside-cover
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 size-full overflow-visible fill-background"
    >
      <path
        fillRule="evenodd"
        d={`M${-width} ${-height}h${3 * width}v${3 * height}h${-3 * width}z${pages}`}
      />
    </svg>
  );
}
