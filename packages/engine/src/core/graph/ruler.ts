import { fromPixels, type Unit } from './units';

/*
 * The marks of a ruler along one side of a picture, at any zoom and in any
 * unit: numbered ones with room between them, and shorter ones that cut
 * those evenly. Pure.
 */

export type RulerTick = {
  /** Where on the screen, in the pixels `scale` is in. */
  at: number;
  /** What it says, in the unit. */
  value: number;
  /** Numbered, or half way between two that are, or neither. */
  size: 'numbered' | 'half' | 'small';
};

export type RulerSide = {
  unit: Unit;
  /** Pixels an inch, for lengths on paper. */
  ppi?: number;
  /** The side's own length in the picture's pixels, for percent. */
  length: number;
  /** Screen pixels to a pixel of the picture. */
  scale: number;
  /** Where the picture's edge is on the screen. */
  offset: number;
  /** The picture's pixel that is 0; its edge when none. */
  zero?: number;
  /** The part of the screen the ruler is on. */
  from: number;
  to: number;
};

/** Fewest screen pixels between two numbers, and between any two marks. */
const NUMBERED = 56;
const SMALL = 5;

/** Into how many a numbered step is cut, the finest first: an inch by halves, the rest by tens. */
const HALVES = [16, 8, 4, 2];
const tensOf = (base: number) => (base === 2 ? [10, 4, 2] : [10, 5, 2]);

type Step = { value: number; cuts: readonly number[] };

/** Numbered steps from the smallest: 1, 2 and 5 by every power of ten; an inch in halves down to a sixteenth. */
function* stepsOf(unit: Unit): Generator<Step> {
  // A pixel is never cut.
  for (let power = unit === 'px' ? 0 : -4; ; power++) {
    if (unit === 'in' && power === 0) {
      for (const part of HALVES) yield { value: 1 / part, cuts: HALVES };
    }
    for (const base of [1, 2, 5]) {
      const value = base * 10 ** power;
      const halved = unit === 'in' && value >= 1 / 16 && value < 1;
      if (!halved) {
        yield {
          value,
          cuts: unit === 'in' && value === 1 ? HALVES : tensOf(base),
        };
      }
    }
  }
}

/** Screen pixels to one of the unit; null where it can't be told. */
function screenOf({ unit, ppi, length, scale }: RulerSide): number | null {
  const one = fromPixels(1, unit, ppi, length);
  return one ? scale / one : null;
}

/** The step a side is numbered by at its zoom, and into how many it is cut there. */
export function rulerStep(
  side: RulerSide,
): { value: number; cuts: number } | null {
  const screen = screenOf(side);
  if (!screen || !Number.isFinite(screen) || screen <= 0) return null;
  for (const { value, cuts } of stepsOf(side.unit)) {
    const room = value * screen;
    if (room < NUMBERED) continue;
    const fits = cuts.find(
      (each) =>
        room / each >= SMALL &&
        (side.unit !== 'px' || Number.isInteger(value / each)),
    );
    return { value, cuts: fits ?? 1 };
  }
  return null;
}

/** The marks between `from` and `to`, each worked out from its own number, so none is off by the ones before it. */
export function rulerTicks(side: RulerSide): RulerTick[] {
  const step = rulerStep(side);
  const screen = screenOf(side);
  if (!step || !screen) return [];
  const { value, cuts } = step;
  const start = side.offset + (side.zero ?? 0) * side.scale;
  const small = (value * screen) / cuts;
  const ticks: RulerTick[] = [];
  const last = Math.floor((side.to - start) / small + 1e-9);
  for (let i = Math.ceil((side.from - start) / small - 1e-9); i <= last; i++) {
    ticks.push({
      at: start + i * small,
      // By tens a division says it whole where a product would not.
      value: tidy((i * value) / cuts),
      size:
        i % cuts === 0 ? 'numbered' : (2 * i) % cuts === 0 ? 'half' : 'small',
    });
  }
  return ticks;
}

/** A sum of floats said as what it is: 0.3, not 0.30000000000000004. */
const tidy = (value: number) => Number(value.toPrecision(12)) + 0;
