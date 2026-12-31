import type { LiquifyMode } from '@photo/engine';
import { create } from 'zustand';
import { beginBrushAt } from '../../../shared/model/tools/px-brush';
import { PINS } from '../../../shared/model/tools/three-d';

/*
 * How liquify's brush moves the picture: each way its own softness and
 * strength, the size the same of all. For this visit.
 */

export const LIQUIFY = 'liquify';
export const PLANES = 'planes';
export const FACES = 'faces';
export const BODIES = 'bodies';

/** What the brush does; ⌥ turns some of them the other way. */
export type LiquifyWay = Extract<
  LiquifyMode,
  | 'push'
  | 'restore'
  | 'smooth'
  | 'twirl'
  | 'pucker'
  | 'bloat'
  | 'push-left'
  | 'freeze'
>;

/** How far in the brush's edge fades, and how strong it is, %. */
export type LiquifyBrush = { soft: number; strength: number };

const FIRST: Readonly<Record<LiquifyWay, LiquifyBrush>> = {
  push: { soft: 100, strength: 60 },
  restore: { soft: 80, strength: 40 },
  smooth: { soft: 80, strength: 50 },
  twirl: { soft: 100, strength: 30 },
  pucker: { soft: 100, strength: 10 },
  bloat: { soft: 100, strength: 10 },
  'push-left': { soft: 100, strength: 40 },
  freeze: { soft: 30, strength: 100 },
};

type Settings = {
  way: LiquifyWay;
  brushes: Readonly<Record<LiquifyWay, LiquifyBrush>>;
  /** What is brushed over goes back (X). */
  back: boolean;
  /** ⌥ is held. */
  turned: boolean;
  /** What is at the photo's edges stays on them: of a layer that isn't there yet. */
  pinned: boolean;
  /** What is frozen is covered in its color. */
  marks: boolean;
};

export const useLiquify = create<Settings>(() => ({
  way: 'push',
  brushes: FIRST,
  back: false,
  turned: false,
  pinned: true,
  marks: true,
}));

// A waist or a cheek under it: wider than what mends a spot.
beginBrushAt(LIQUIFY, 0.12);

/** What ⌥ has a brush do for as long as it is held. */
const OTHER: Readonly<Record<LiquifyWay, LiquifyMode>> = {
  push: 'restore',
  restore: 'restore',
  smooth: 'restore',
  twirl: 'untwirl',
  pucker: 'bloat',
  bloat: 'pucker',
  'push-left': 'push-right',
  freeze: 'thaw',
};

/** What a stroke that begins now does: X has it go back whatever it is, ⌥ the other way. */
export const modeNow = ({
  way,
  back,
  turned,
}: Pick<Settings, 'way' | 'back' | 'turned'>): LiquifyMode =>
  back ? (way === 'freeze' ? 'thaw' : 'restore') : turned ? OTHER[way] : way;

/** Whether what a mode does goes on for as long as the brush is held down. */
export const goesOnHeld = (mode: LiquifyMode) =>
  mode === 'twirl' ||
  mode === 'untwirl' ||
  mode === 'pucker' ||
  mode === 'bloat' ||
  mode === 'restore' ||
  mode === 'smooth';

export const setLiquifyBrush = (way: LiquifyWay, set: Partial<LiquifyBrush>) =>
  useLiquify.setState(({ brushes }) => ({
    brushes: { ...brushes, [way]: { ...brushes[way], ...set } },
  }));

export { PINS };
