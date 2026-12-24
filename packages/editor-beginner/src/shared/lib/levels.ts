import { clipRange } from '@photo/engine';

/*
 * Where the handles of Levels stand and how far each goes: the one rule for
 * dragging them, typing their numbers and the arrow keys. Pure.
 */

export type Levels = {
  black: number;
  white: number;
  gamma: number;
  outputBlack: number;
  outputWhite: number;
};
export type LevelKey = keyof Levels;

/** The least and most of each, as its layer takes them. */
export const LEVEL_ENDS: Record<LevelKey, readonly [number, number]> = {
  black: [0, 250],
  white: [5, 255],
  gamma: [0.1, 9.99],
  outputBlack: [0, 255],
  outputWhite: [0, 255],
};

/** The white point as the engine counts it: always over the black one. */
export const whiteOf = ({ black, white }: Pick<Levels, 'black' | 'white'>) =>
  Math.max(black + 1, white);

/**
 * How far one may go beside the others as they are: black and white stop a
 * level apart, or the picture would be two tones with the handles saying
 * otherwise. The output's pass each other, as Photoshop's do.
 */
export function levelEnds(levels: Levels, key: LevelKey): [number, number] {
  const [least, most] = LEVEL_ENDS[key];
  if (key === 'black') return [least, Math.min(most, whiteOf(levels) - 1)];
  if (key === 'white') return [Math.max(least, levels.black + 1), most];
  return [least, most];
}

/** `to`, or as near as the others let it come. */
export function withinLevels(levels: Levels, key: LevelKey, to: number) {
  const [least, most] = levelEnds(levels, key);
  const steps = key === 'gamma' ? 100 : 1;
  return Math.min(most, Math.max(least, Math.round(to * steps) / steps));
}

/** The level that becomes middle gray: what the midtones' handle stands over. */
export function midtonesAt(levels: Levels): number {
  const { black, gamma } = levels;
  return black + (whiteOf(levels) - black) * 0.5 ** gamma;
}

/** The midtones that make a level middle gray: the handle dragged there. */
export function gammaAt(levels: Levels, level: number): number {
  const { black } = levels;
  const along = (level - black) / (whiteOf(levels) - black);
  const [least, most] = LEVEL_ENDS.gamma;
  if (along <= 0) return most;
  if (along >= 1) return least;
  return withinLevels(levels, 'gamma', Math.log(along) / Math.log(0.5));
}

/** Percent of the pixels Auto leaves past each end, as Photoshop's Auto Contrast does. */
const PAST = 0.5;

/** The black and white points found from a picture's levels, by brightness. */
export function autoLevels(
  luma: ArrayLike<number>,
  shown: number,
): Pick<Levels, 'black' | 'white'> {
  const [low, high] = clipRange(luma, shown, PAST);
  const black = Math.min(low, LEVEL_ENDS.black[1]);
  return { black, white: Math.max(high, LEVEL_ENDS.white[0], black + 1) };
}
