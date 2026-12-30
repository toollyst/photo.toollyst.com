import { msg } from '@photo/editor';
import { getLayerSpec } from '@photo/engine';
import { EraserIcon, PaintBucketIcon, SplineIcon } from 'lucide-react';
import { create } from 'zustand';

import type { WayOf } from '../../../shared/ui/ways';

/** The tool's id. */
export const BUCKET = 'paint-bucket';

/** What a press paints: the space lines close off, the line between two crossings, or it takes that paint away. */
export type BucketWay = 'space' | 'line' | 'clear';

/** `LivePaintMark.fill`: a fill's style and what that uses, but for its color. */
export type Fill = Record<string, unknown>;

/** A shape's fill as it starts: what a poured one is until it is set. */
export const FILL_DEFAULTS: Fill = Object.fromEntries(
  Object.entries(getLayerSpec('shape')?.props ?? {}).flatMap(([key, spec]) =>
    key.startsWith('fill') ? [[key, spec.default]] : [],
  ),
);

type Bucket = {
  way: BucketWay;
  /** #rrggbb; null: none picked yet, the photo's own first. */
  color: string | null;
  /** What it pours that is more than that color: a gradient or a pattern, as a shape's fill values. */
  fill: Fill | null;
  /** How wide a line is painted, in % of the photo's shorter side. */
  width: number;
  /** The gap closed on lines not painted yet, in % of the shorter side. */
  gap: number;
  /** Whether lines not painted yet stay the layers they are; null: as they need. */
  keep: boolean | null;
};

export const useBucket = create<Bucket>(() => ({
  way: 'space',
  color: null,
  fill: null,
  width: 0.5,
  gap: 0.5,
  keep: null,
}));

export const BUCKET_WAYS: readonly WayOf<BucketWay>[] = [
  {
    way: 'space',
    name: msg('Spaces'),
    icon: PaintBucketIcon,
    says: msg(
      'Press a space the lines close off, or drag across several, and they are painted.',
    ),
  },
  {
    way: 'line',
    name: msg('Lines'),
    icon: SplineIcon,
    says: msg(
      'Press a line, or drag across several, and each is painted from crossing to crossing. A width of 0 hides it.',
    ),
  },
  {
    way: 'clear',
    name: msg('Clear'),
    icon: EraserIcon,
    says: msg('Press a painted space, or drag across several, to empty them.'),
  },
];
