'use client';

import { samplesOf } from '@photo/doc';
import type { Photo } from '@photo/editor';
import type { Size } from '@photo/engine';

/** The samples pinned on the photo, whatever tool is in hand, as large on the screen at any zoom. */
export function SampleMarks({ photo, frame }: { photo: Photo; frame: Size }) {
  const { points } = samplesOf(photo);
  if (!points.length) return null;
  return (
    <div
      aria-hidden="true"
      data-color-samples={points.length}
      className="pointer-events-none absolute inset-0"
    >
      {points.map(({ id, x, y }, i) => (
        <span
          key={id}
          data-color-sample={i + 1}
          className="absolute size-0"
          style={{
            left: `${(x / frame.width) * 100}%`,
            top: `${(y / frame.height) * 100}%`,
          }}
        >
          <span className="absolute size-3 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.7),inset_0_0_0_1px_rgb(0_0_0/0.5)]" />
          <span className="absolute top-1.5 left-1.5 rounded-sm bg-black/70 px-1 font-mono text-2xs leading-3.5 text-white tabular-nums">
            {i + 1}
          </span>
        </span>
      ))}
    </div>
  );
}
