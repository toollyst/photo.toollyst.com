import { msg } from '@photo/editor';
import {
  EraserIcon,
  LinkIcon,
  type LucideIcon,
  MagnetIcon,
  PaintBucketIcon,
  PencilLineIcon,
  ShapesIcon,
  WavesIcon,
} from 'lucide-react';
import { create } from 'zustand';

import { beginBrushAt } from '../../../shared/model/px-brush';

/** The tools' ids. */
export const PENCIL = 'pencil';
export const PATH_ERASER = 'path-eraser';

/** What a line drawn with the pencil becomes: itself, the shape it means, a shape as thick as it, or a line on the edge near it. */
export type PencilWay = 'line' | 'shape' | 'blob' | 'edge';
/** What the eraser does where it goes: takes away, smooths, or joins two ends. */
export type EraserWay = 'erase' | 'smooth' | 'join';

type Hand = {
  pencil: PencilWay;
  eraser: EraserWay;
  /** How much smoother than the hand a line is, 0–100. */
  smooth: number;
  /** A shape painted joins those of its color it touches. */
  merge: boolean;
  /** How far an edge draws the line, % of the photo's shorter side. */
  reach: number;
};

/** How lines are drawn by hand and mended, for this visit. */
export const useHandPaths = create<Hand>(() => ({
  pencil: 'line',
  eraser: 'erase',
  smooth: 30,
  merge: true,
  reach: 1.5,
}));

export const setHandPaths = (change: Partial<Hand>) =>
  useHandPaths.setState(change);

/** One of a tool's ways: its name, and what it does in a sentence. */
export type WayOf<W> = { way: W; name: string; icon: LucideIcon; says: string };

export const PENCIL_WAYS: readonly WayOf<PencilWay>[] = [
  {
    way: 'line',
    name: msg('Line'),
    icon: PencilLineIcon,
    says: msg('What you draw becomes a smooth line whose points can be moved.'),
  },
  {
    way: 'shape',
    name: msg('Into a shape'),
    icon: ShapesIcon,
    says: msg(
      'A rough box, circle, triangle or line becomes a true one. Scribble over shapes to join them, or in one to take it away.',
    ),
  },
  {
    way: 'blob',
    name: msg('Filled stroke'),
    icon: PaintBucketIcon,
    says: msg(
      'What you paint becomes a filled shape, one with those of the same color it touches.',
    ),
  },
  {
    way: 'edge',
    name: msg('Along an edge'),
    icon: MagnetIcon,
    says: msg('Draw near an edge in the photo, and the line lies on it.'),
  },
];

export const ERASER_WAYS: readonly WayOf<EraserWay>[] = [
  {
    way: 'erase',
    name: msg('Erase'),
    icon: EraserIcon,
    says: msg('Takes a piece out of filled shapes, and cuts lines.'),
  },
  {
    way: 'smooth',
    name: msg('Smooth'),
    icon: WavesIcon,
    says: msg('Rub over a line to smooth it there.'),
  },
  {
    way: 'join',
    name: msg('Join the ends'),
    icon: LinkIcon,
    says: msg('Rub over the gap between two ends to join them.'),
  },
];

beginBrushAt(PENCIL, 0.02);
beginBrushAt(PATH_ERASER, 0.03);
