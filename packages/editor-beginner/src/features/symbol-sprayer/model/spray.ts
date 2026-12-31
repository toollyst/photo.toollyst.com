import { msg } from '@photo/editor';
import type { SymbolismTool } from '@photo/engine';
import {
  EraserIcon,
  MaximizeIcon,
  MoveIcon,
  PaintbrushIcon,
  RotateCwIcon,
  ShrinkIcon,
  SprayCanIcon,
  SunDimIcon,
} from 'lucide-react';
import { create } from 'zustand';

import { beginBrushAt } from '../../../shared/model/tools/px-brush';
import type { WayOf } from '../../../shared/ui/ways';

/** The tool's id. */
export const SPRAYER = 'symbol-sprayer';

/** A stroke lays copies, or changes those under it. */
export type SprayWay = 'spray' | SymbolismTool;

type Spray = {
  way: SprayWay;
  /** Copies per brush's width of stroke, 1–10. */
  density: number;
  /** A copy's size, % of its original's. */
  scale: number;
  /** How much sizes and turns differ: %, and degrees either way. */
  sizeVary: number;
  turnVary: number;
  /** Turned the way the stroke goes. */
  along: boolean;
  /** How much a stroke changes, 1–10. */
  strength: number;
  color: string;
};

export const useSpray = create<Spray>(() => ({
  way: 'spray',
  density: 3,
  scale: 100,
  sizeVary: 30,
  turnVary: 20,
  along: false,
  strength: 5,
  color: '#ff8800',
}));

export const setSpray = (change: Partial<Spray>) => useSpray.setState(change);

// Wide enough for a few copies side by side.
beginBrushAt(SPRAYER, 0.25);

export const SPRAY_WAYS: readonly WayOf<SprayWay>[] = [
  {
    way: 'spray',
    name: msg('Spray'),
    icon: SprayCanIcon,
    says: msg('Drag to lay copies along the way.'),
  },
  {
    way: 'shift',
    name: msg('Push'),
    icon: MoveIcon,
    says: msg('Drag to push the copies along.'),
  },
  {
    way: 'scrunch',
    name: msg('Gather'),
    icon: ShrinkIcon,
    says: msg('Drag to pull the copies together. With ⌥ they spread.'),
  },
  {
    way: 'size',
    name: msg('Resize'),
    icon: MaximizeIcon,
    says: msg('Drag to make the copies larger. With ⌥ smaller.'),
  },
  {
    way: 'spin',
    name: msg('Turn'),
    icon: RotateCwIcon,
    says: msg('Drag to turn the copies the way the hand goes.'),
  },
  {
    way: 'stain',
    name: msg('Tint'),
    icon: PaintbrushIcon,
    says: msg('Drag to tint the copies. With ⌥ the tint goes.'),
  },
  {
    way: 'screen',
    name: msg('Fade'),
    icon: SunDimIcon,
    says: msg('Drag to make the copies see-through. With ⌥ they come back.'),
  },
  {
    way: 'remove',
    name: msg('Remove'),
    icon: EraserIcon,
    says: msg('Drag over copies to take them away.'),
  },
];
