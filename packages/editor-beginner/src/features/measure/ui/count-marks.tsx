'use client';

import type { CountGroup } from '@photo/doc';
import type { Photo } from '@photo/editor';
import type { Size } from '@photo/engine';
import { memo } from 'react';

/** The marks counted on the photo, whatever tool is in hand: each group in its color, as large on the screen at any zoom. */
export function CountMarks({ photo, frame }: { photo: Photo; frame: Size }) {
  const counts = photo.layout?.counts;
  if (!counts?.length) return null;
  return (
    <div
      aria-hidden="true"
      data-counts={counts.reduce((all, { points }) => all + points.length, 0)}
      className="pointer-events-none absolute inset-0"
    >
      {counts.map((group) =>
        group.visible && group.points.length ? (
          <Marks
            key={group.id}
            group={group}
            width={frame.width}
            height={frame.height}
          />
        ) : null,
      )}
    </div>
  );
}

/** Thousands of them follow no drag of anything else. */
const Marks = memo(function Marks({
  group: { points, color, marker, label },
  width,
  height,
}: {
  group: CountGroup;
  width: number;
  height: number;
}) {
  return (
    <>
      {points.map(({ x, y }, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a mark is its number
          key={i}
          data-count-mark={i + 1}
          className="absolute size-0"
          style={{
            left: `${(x / width) * 100}%`,
            top: `${(y / height) * 100}%`,
            color,
          }}
        >
          <span
            className="absolute -translate-1/2 rounded-full bg-current ring-1 ring-white"
            style={{ width: marker * 2, height: marker * 2 }}
          />
          <span
            className="stage-upright absolute bottom-0 left-1 leading-none font-medium whitespace-nowrap [paint-order:stroke] [-webkit-text-stroke:3px_white]"
            style={{ fontSize: label }}
          >
            {i + 1}
          </span>
        </span>
      ))}
    </>
  );
});
