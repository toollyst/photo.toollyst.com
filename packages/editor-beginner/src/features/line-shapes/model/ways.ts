import type { LineToolInput } from '@photo/doc';
import { msg } from '@photo/editor';
import type {
  ArcOptions,
  GridOptions,
  PolarGridOptions,
  SpiralOptions,
} from '@photo/engine';
import { Grid3x3Icon, RadarIcon, ShellIcon, SplineIcon } from 'lucide-react';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import type { WayOf } from '../../../shared/ui/ways';

export const LINE_SHAPES = 'line-shapes';

export type LineShape = LineToolInput['tool'];

type State = {
  way: LineShape;
  arc: Required<ArcOptions>;
  spiral: Required<SpiralOptions>;
  grid: Required<GridOptions>;
  polar: Required<PolarGridOptions>;
};

/** What is drawn and how, for this visit. */
export const useLineShapes = create<State>(() => ({
  way: 'arc',
  arc: { slope: 50, closed: false, alongY: false },
  spiral: { decay: 80, segments: 10, clockwise: false },
  grid: { rows: 3, columns: 3, rowSkew: 0, columnSkew: 0, frame: true },
  polar: { rings: 3, spokes: 8, ringSkew: 0, spokeSkew: 0 },
}));

/** Changes some of one shape's own. */
export function setLineShape<K extends 'arc' | 'spiral' | 'grid' | 'polar'>(
  key: K,
  change: Partial<State[K]>,
) {
  useLineShapes.setState((now) => ({ [key]: { ...now[key], ...change } }));
}

export const LINE_SHAPE_WAYS: readonly WayOf<LineShape>[] = [
  {
    way: 'arc',
    name: msg('Arc line'),
    icon: SplineIcon,
    says: msg('Drag from one end to the other.'),
  },
  {
    way: 'spiral',
    name: msg('Spiral'),
    icon: ShellIcon,
    says: msg('Drag from the middle out.'),
  },
  {
    way: 'grid',
    name: msg('Grid'),
    icon: Grid3x3Icon,
    says: msg('Drag a box. Hold ⇧ for a square, ⌥ from its middle.'),
  },
  {
    way: 'polar-grid',
    name: msg('Round grid'),
    icon: RadarIcon,
    says: msg('Drag a box. Hold ⇧ for a circle, ⌥ from its middle.'),
  },
];

/** What a drag from one place to another (0–1 of the photo) draws. */
export function shapeOf(from: XY, to: XY): LineToolInput {
  const { way, arc, spiral, grid, polar } = useLineShapes.getState();
  if (way === 'arc') return { tool: way, from, to, ...arc };
  if (way === 'spiral') {
    return { tool: way, center: from, start: to, ...spiral };
  }
  const box = {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    width: Math.abs(to.x - from.x),
    height: Math.abs(to.y - from.y),
  };
  return way === 'grid'
    ? { tool: way, box, ...grid }
    : { tool: way, box, ...polar };
}

/** The ends of a drag in the photo's pixels, with ⇧ and ⌥ as they are held. */
export function endsOf(
  from: XY,
  hand: XY,
  { shift, alt }: { shift: boolean; alt: boolean },
): [XY, XY] {
  const { way } = useLineShapes.getState();
  let to = hand;
  if (shift) {
    // As far each way: a square, a circle, a quarter turn.
    const side = Math.max(Math.abs(hand.x - from.x), Math.abs(hand.y - from.y));
    to = {
      x: from.x + Math.sign(hand.x - from.x || 1) * side,
      y: from.y + Math.sign(hand.y - from.y || 1) * side,
    };
  }
  const middle = alt && (way === 'grid' || way === 'polar-grid');
  return [middle ? { x: 2 * from.x - to.x, y: 2 * from.y - to.y } : from, to];
}
