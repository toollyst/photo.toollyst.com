import { msg } from '@photo/editor';
import {
  BringToFrontIcon,
  SliceIcon,
  SquareMinusIcon,
  SquaresUniteIcon,
} from 'lucide-react';
import { create } from 'zustand';

import type { WayOf } from '../../../shared/ui/ways';

/** The tool's id. */
export const BUILDER = 'shape-builder';

/** What the hand does to the shapes it goes over: the person says which, never where it went. */
export type BuildWay = 'join' | 'take' | 'cut' | 'front';

export const useBuildWay = create<{ way: BuildWay }>(() => ({ way: 'join' }));

export const BUILD_WAYS: readonly WayOf<BuildWay>[] = [
  {
    way: 'join',
    name: msg('Join parts'),
    icon: SquaresUniteIcon,
    says: msg(
      'Drag across the parts that overlapping shapes make, and they become one. Hold ⌥ to take away.',
    ),
  },
  {
    way: 'take',
    name: msg('Take away'),
    icon: SquareMinusIcon,
    says: msg(
      'Press a part, or drag across several, and they go. Hold ⌥ to join.',
    ),
  },
  {
    way: 'cut',
    name: msg('Cut'),
    icon: SliceIcon,
    says: msg(
      'Draw a line across shapes, and each comes apart along it. Hold ⇧ for a straight cut.',
    ),
  },
  {
    way: 'front',
    name: msg('Part in front'),
    icon: BringToFrontIcon,
    says: msg(
      'Select a layer, then draw round the part of it to show in front of everything. That is how two rings are linked.',
    ),
  },
];

/** The way with ⌥ held: joining and taking away are each other's. */
export const wayWith = (way: BuildWay, alt: boolean): BuildWay =>
  !alt ? way : way === 'join' ? 'take' : way === 'take' ? 'join' : way;
