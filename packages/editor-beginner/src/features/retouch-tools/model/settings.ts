import type { FillMargin } from '@photo/doc';
import { settings } from '@photo/editor/platform';
import type { ToneMode, ToneRange } from '@photo/engine';
import { create } from 'zustand';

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

/** The tools whose strokes paint the picture. */
export type PaintTool = typeof HEAL | typeof CLONE | typeof DODGE;
export type BrushTool = PaintTool | typeof ERASE | typeof PATCH;

export const isPaintTool = (id: string): id is PaintTool =>
  id === HEAL || id === CLONE || id === DODGE;

/** How a brush paints, %. */
export type Brushing = { soft: number; cover: number; flow: number };

const FIRST: Readonly<Record<PaintTool, Brushing>> = {
  [HEAL]: { soft: 20, cover: 100, flow: 100 },
  [CLONE]: { soft: 50, cover: 100, flow: 100 },
  // Photoshop's 50 % is known to be too much on a photo.
  [DODGE]: { soft: 100, cover: 15, flow: 100 },
};

type Settings = {
  /** What the brush's lines change: the stroke picked, or the next ones. */
  scope: 'this' | 'next';
  brushes: Readonly<Record<PaintTool, Brushing>>;
  /** What a pen's pressure changes. */
  pen: { size: boolean; cover: boolean };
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
  /** Only what is selected is painted on. */
  inside: boolean;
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
  pen: { size: true, cover: false },
  back: false,
  turned: false,
  aligned: true,
  peeks: true,
  dots: true,
  tone: 'dodge',
  range: 'midtones',
  inside: true,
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

/** Whether a stroke of a tool takes back: X, or ⌥ where that means so. */
export const takesBack = (
  tool: BrushTool,
  { back, turned }: Pick<Settings, 'back' | 'turned'>,
): boolean => back !== (turned && (tool === ERASE || tool === PATCH));
