import type { FillMargin } from '@photo/doc';
import { settings } from '@photo/editor/platform';
import type { RubMode, Stroke, ToneMode, ToneRange } from '@photo/engine';
import { create } from 'zustand';

import type { Brushing } from '../../../shared/lib/stage/hand-stroke';
import { usePaint } from '../../../shared/model/tools/paint';

/*
 * How the retouching brushes paint: each its own softness and strength, the
 * rest shared. For this visit, but for how Erase fills, which stays with
 * the person.
 */

export const ERASE = 'erase';
export const HEAL = 'heal';
export const CLONE = 'clone';
export const PATCH = 'patch';
export const DODGE = 'dodge';
export const RUB = 'rub';
export const RED_EYE = 'red-eye';
export const BLEMISHES = 'blemishes';
export const DUST = 'dust';

/** The tools whose strokes paint the picture. */
export type PaintTool = typeof HEAL | typeof CLONE | typeof DODGE | typeof RUB;
/** Those of them that copy from a place. */
export type CopyTool = typeof HEAL | typeof CLONE;
export type BrushTool = PaintTool | typeof ERASE | typeof PATCH;

export const isPaintTool = (id: string): id is PaintTool =>
  isCopyTool(id) || id === DODGE || id === RUB;

export const isCopyTool = (id: string): id is CopyTool =>
  id === HEAL || id === CLONE;

const FIRST: Readonly<Record<PaintTool, Brushing>> = {
  [HEAL]: { soft: 20, cover: 100, flow: 100 },
  [CLONE]: { soft: 50, cover: 100, flow: 100 },
  // Photoshop's 50 % is known to be too much on a photo.
  [DODGE]: { soft: 100, cover: 15, flow: 100 },
  // Its strength is how hard it rubs.
  [RUB]: { soft: 50, cover: 50, flow: 100 },
};

type Settings = {
  /** What the brush's lines change: the stroke picked, or the next ones. */
  scope: 'this' | 'next';
  brushes: Readonly<Record<PaintTool, Brushing>>;
  /** What is painted is taken back. */
  back: boolean;
  /** ⌥ is held: it means something else for as long. */
  turned: boolean;
  /** The next stroke copies from as far away as the last. */
  aligned: boolean;
  /** What a stroke would copy shows in the brush. */
  peeks: boolean;
  /** Earlier strokes are marked. */
  dots: boolean;
  tone: ToneMode;
  range: ToneRange;
  rub: RubMode;
  /** Smudging begins with the brush's color on the finger. */
  inks: boolean;
  /** How far past a stroke Erase fills. */
  margin: FillMargin;
  /** What is erased was: marked. */
  holes: boolean;
  /** The photo's dust and specks alone show, in black and white, and how faint a one does, 0–100. */
  spots: boolean;
  sensitivity: number;
};

export const useRetouch = create<Settings>(() => ({
  scope: 'next',
  brushes: FIRST,
  back: false,
  turned: false,
  aligned: true,
  peeks: true,
  dots: true,
  tone: 'dodge',
  range: 'midtones',
  rub: 'smudge',
  inks: false,
  margin: 'brush',
  holes: false,
  spots: false,
  sensitivity: 50,
}));

/** A tool newly in hand paints: taking back is chosen again. */
export const startPainting = () =>
  useRetouch.setState({ back: false, scope: 'next' });

export const setBrushing = (tool: PaintTool, set: Partial<Brushing>) =>
  useRetouch.setState(({ brushes }) => ({
    brushes: { ...brushes, [tool]: { ...brushes[tool], ...set } },
  }));

const GATHERS = 'toollyst:erase-gathers';

const kept = () => {
  try {
    return settings().get(GATHERS) === 'true';
  } catch {
    return false;
  }
};

/** Erase waits for Done, however many strokes it takes, instead of filling as the hand rests. */
export const useGathers = create<{ gathers: boolean | null }>(() => ({
  gathers: null,
}));

/** The same outside of a screen being drawn. */
export const gathers = (): boolean => {
  const { gathers: now } = useGathers.getState();
  if (now !== null) return now;
  const was = kept();
  useGathers.setState({ gathers: was });
  return was;
};

export function setGathers(next: boolean) {
  useGathers.setState({ gathers: next });
  try {
    settings().set(GATHERS, String(next));
  } catch {
    // For this visit, then.
  }
}

/** The mode ⌥ turns the brush to for as long as it is held. */
const OTHER: Readonly<Record<ToneMode, ToneMode>> = {
  dodge: 'burn',
  burn: 'dodge',
  saturate: 'desaturate',
  desaturate: 'saturate',
};

export const toneNow = (tone: ToneMode, turned: boolean): ToneMode =>
  turned ? OTHER[tone] : tone;

/** How a stroke rubs; ⌥ held, blurring sharpens and the other way round, and smudging is with a color or without. */
export function rubNow(
  { rub, inks }: Pick<Settings, 'rub' | 'inks'>,
  turned: boolean,
): Pick<Stroke, 'rub' | 'color'> {
  if (rub === 'smudge') {
    const { color } = usePaint.getState();
    return { rub, ...(inks !== turned ? { color } : {}) };
  }
  if (!turned) return { rub };
  return { rub: rub === 'blur' ? 'sharpen' : 'blur' };
}

/** Whether a stroke of a tool takes back: X, or ⌥ where that means so. */
export const takesBack = (
  tool: BrushTool,
  { back, turned }: Pick<Settings, 'back' | 'turned'>,
): boolean => back !== (turned && (tool === ERASE || tool === PATCH));
