import { msg } from '@photo/editor';
import type { Symmetry, SymmetryKind } from '@photo/engine';
import { create } from 'zustand';

import { useSeenAs } from '../../../shared/model/stage/seen-as';

/*
 * What the brush paints is painted again across this: the same on every
 * photo, for this visit. A stroke keeps the one it was painted with.
 */

type Chosen = Symmetry & { kind: SymmetryKind };

export const FIRST_SYMMETRY: Chosen = {
  kind: 'none',
  x: 0.5,
  y: 0.5,
  angle: 0,
  segments: 6,
  size: 0.5,
};

export const useSymmetry = create<Chosen>(() => FIRST_SYMMETRY);

/** What the next stroke is painted across; null for nothing. On a photo seen repeated, every one round it. */
export const symmetryNow = (): Symmetry | null => {
  const { kind, x, y, angle, segments, size } = useSymmetry.getState();
  if (kind !== 'none') return { kind, x, y, angle, segments, size };
  return useSeenAs.getState().tiled
    ? { ...FIRST_SYMMETRY, kind: 'tile' }
    : null;
};

export const SYMMETRY_NAMES: Readonly<Record<SymmetryKind, string>> = {
  none: msg('Off'),
  vertical: msg('Left and right'),
  horizontal: msg('Top and bottom'),
  dual: msg('All four corners'),
  diagonal: msg('Across a diagonal'),
  wavy: msg('Across a wave'),
  circle: msg('Across a circle'),
  spiral: msg('Across a spiral'),
  parallel: msg('Between two lines'),
  radial: msg('Round a point'),
  mandala: msg('Mandala'),
};

export const hasSegments = (kind: SymmetryKind) =>
  kind === 'radial' || kind === 'mandala';
export const hasSize = (kind: SymmetryKind) =>
  kind === 'wavy' ||
  kind === 'circle' ||
  kind === 'spiral' ||
  kind === 'parallel';

/** A turn within half of one each way, as it is kept. */
export const turned = (degrees: number) =>
  Math.round((((((degrees + 180) % 360) + 360) % 360) - 180) * 10) / 10;
