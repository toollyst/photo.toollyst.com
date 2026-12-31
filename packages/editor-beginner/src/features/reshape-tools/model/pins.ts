import {
  type PlacedPin,
  pinStroke,
  placedPins,
  roundOfPin,
  type Step,
} from '@photo/doc';
import {
  type PuppetMode,
  puppetSource,
  type Size,
  type Stroke,
} from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * The pins of a puppet warp as a hand has them: put where they are pressed,
 * dragged, turned round, taken out.
 */

/** Which pin is picked, by photo: what the keys and the options are about. */
export const usePickedPin = create<
  Readonly<Record<string, number | undefined>>
>(() => ({}));

export const pickPin = (photoId: string, index: number | null) =>
  usePickedPin.setState({ [photoId]: index ?? undefined });

/** How pins are to bend the picture: of a layer, or of one to come. */
export type PinsHow = { mode: PuppetMode; reach: number };

export const usePinsHow = create<PinsHow>(() => ({ mode: 'normal', reach: 1 }));

export const pinsHowOf = (step: Step | null, first: PinsHow): PinsHow => {
  const { mode, reach } = step?.values ?? {};
  return {
    mode:
      mode === 'rigid' || mode === 'normal' || mode === 'distort'
        ? mode
        : first.mode,
    reach: typeof reach === 'number' ? reach : step ? 1 : first.reach,
  };
};

export const pinsIn = (step: Step | null, frame: Size): PlacedPin[] =>
  Array.isArray(step?.values.pins)
    ? placedPins(step.values.pins as Stroke[], frame)
    : [];

export const strokesOfPins = (
  pins: readonly PlacedPin[],
  frame: Size,
): Stroke[] => pins.map((pin) => pinStroke(pin, frame));

/** The pins with one more at `at` (0–1): it holds what shows there now. */
export function withPin(
  pins: readonly PlacedPin[],
  at: XY,
  frame: Size,
  how: PinsHow,
): PlacedPin[] {
  const from = puppetSource(strokesOfPins(pins, frame), frame, how, at);
  const still = Math.hypot(from.x - at.x, from.y - at.y) < 1e-6;
  return [...pins, { from: still ? at : from, to: at, turn: 0 }];
}

export const pinMoved = (
  pins: readonly PlacedPin[],
  index: number,
  change: Partial<PlacedPin>,
): PlacedPin[] =>
  pins.map((pin, i) => (i === index ? { ...pin, ...change } : pin));

/** The pins with one turned to so many degrees: what is round it goes along, as far as toward the pin next to it. */
export const pinTurned = (
  pins: readonly PlacedPin[],
  index: number,
  degrees: number,
  frame: Size,
): PlacedPin[] =>
  pinMoved(pins, index, {
    turn: shortTurn(degrees),
    round: roundOfPin(pins, index, frame),
  });

/** Degrees as a hand turns a pin: the short way round. */
export const shortTurn = (degrees: number) =>
  ((((degrees + 180) % 360) + 360) % 360) - 180;
