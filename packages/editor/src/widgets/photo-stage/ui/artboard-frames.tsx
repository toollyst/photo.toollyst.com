'use client';

import type { Artboard, Size } from '@photo/engine';

/**
 * The design's pages over the picture, each with its name, as Illustrator
 * draws its artboards. `frame` is the picture in pixels, as the pages are.
 * Nothing here is pressed: what is on the pages stays pickable.
 */
export function ArtboardFrames({
  boards,
  frame,
}: {
  boards: readonly Artboard[];
  frame: Size;
}) {
  const share = (value: number, of: number) => `${(value / of) * 100}%`;
  return (
    <div
      aria-hidden="true"
      data-artboards={boards.length}
      className="pointer-events-none absolute inset-0"
    >
      {boards.map((board, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: pages are kept in order
          key={i}
          className="absolute border border-foreground/50 border-dashed"
          style={{
            left: share(board.x, frame.width),
            top: share(board.y, frame.height),
            width: share(board.width, frame.width),
            height: share(board.height, frame.height),
          }}
        >
          <span className="absolute top-1.5 left-1.5 max-w-[calc(100%-0.75rem)] rounded-md bg-foreground/85 px-1.5 font-mono text-[11px] text-background [overflow-wrap:anywhere]">
            {board.name}
          </span>
        </span>
      ))}
    </div>
  );
}
