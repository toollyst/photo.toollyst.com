import type { Curve, CurveChannel, ParametricCurve } from '@photo/engine';
import { parametricTable } from '@photo/engine';
import { create } from 'zustand';

import type { Splits } from '../../lib/splits';

/** Picking a tone of the photo on its curve: the tool's id. Its button is with the curve. */
export const CURVE_PICK = 'curve-pick';
export const CURVE_LAYER = 'layer:curve';

/** What the curve shows: a channel's points, or the four ranges of tones. */
export type CurveView = CurveChannel | 'ranges';

/**
 * What the column's curve shows, and the point picked on it, by the hand
 * there or on the photo; `mark`: the tone the pointer is over there, 0–1.
 */
export const useCurveView = create<{
  view: CurveView;
  active: number | null;
  mark: number | null;
}>(() => ({ view: 'rgb', active: null, mark: null }));

export const showCurve = (view: CurveView) =>
  useCurveView.setState({ view, active: null, mark: null });

/** The channel whose points are looked at: with the ranges shown, all of them. */
export const channelOf = (view: CurveView): CurveChannel =>
  view === 'ranges' ? 'rgb' : view;

/** The curve layer's values. */
export type CurveValues = {
  curve: Curve;
  free: boolean;
  highlights: number;
  lights: number;
  darks: number;
  shadows: number;
  splitShadows: number;
  splitMidtones: number;
  splitHighlights: number;
};

export const splitsOf = (values: CurveValues): Splits => [
  values.splitShadows,
  values.splitMidtones,
  values.splitHighlights,
];

/** What the four ranges make of every level, 0–255 to 0–255, as the engine has it. */
export const rangesTable = (values: CurveValues): Uint8ClampedArray =>
  parametricTable({
    ...values,
    splits: splitsOf(values),
  } satisfies ParametricCurve);
