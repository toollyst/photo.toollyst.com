import type { PaintedEdge } from '../../render/protocol';

/** The bytes of what an edge is refined on and what is painted on it, to be handed over. */
export const paintedBuffers = ({ first, tiles }: PaintedEdge) => [
  ...(first ? [first.buffer] : []),
  ...[...tiles.values()].flatMap(({ held, over, back, times }) => [
    held.buffer,
    over.buffer,
    back.buffer,
    times.buffer,
  ]),
];
