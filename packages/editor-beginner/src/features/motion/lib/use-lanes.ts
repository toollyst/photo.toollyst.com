import { useTools } from '@photo/editor';
import { useState } from 'react';

import { type Lane, type MotionRow, motionLanes } from '../model/motion';

/** The lines of the timeline; while something is dragged each clip stays on the one it is on, and goes to another once it is let go. */
export function useLanes(rows: readonly MotionRow[]): readonly Lane[] {
  const isDragging = useTools((s) => s.following);
  const fresh = motionLanes(rows);
  const idsOf = (lanes: readonly Lane[]) =>
    lanes.map(({ key, rows: own }) => ({ key, ids: own.map(({ id }) => id) }));
  const [held, setHeld] = useState(() => idsOf(fresh));
  if (!isDragging) {
    const now = idsOf(fresh);
    if (JSON.stringify(now) !== JSON.stringify(held)) setHeld(now);
    return fresh;
  }
  const byId = new Map(rows.map((row) => [row.id, row]));
  const lanes = held.map(({ key, ids }) => ({
    key,
    rows: ids.flatMap((id) => byId.get(id) ?? []),
  }));
  const count = lanes.reduce((sum, lane) => sum + lane.rows.length, 0);
  return count === rows.length
    ? lanes.filter((lane) => lane.rows.length)
    : fresh;
}
