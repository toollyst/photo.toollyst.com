import type { CoverOf } from '@photo/editor';
import type {
  Area,
  FormValues,
  LiveBend,
  PixelBox,
  Stroke,
  Told,
} from '@photo/engine';
import { create } from 'zustand';

/*
 * What a tool that moves the picture (liquify, pins, planes) has the photo
 * bent by now, as it says it itself: the stage shows it while a hand is on
 * it, and until the photo is drawn so (`layBend`). Without a hand it is as
 * the photo is, and only got ready for one.
 */

export type Bending = {
  /** The layer that bends it; null: there is none yet. */
  stepId: string | null;
  /** The picture it bends alone; null: all that shows there. */
  layer: string | null;
  /** Only where this is; null: everywhere. */
  within: CoverOf | null;
  /** What its layer does besides, left as it is: these are its values that bend nothing. */
  plain?: FormValues;
  /** Who alone is bent, what is behind them staying; null: all of it. */
  person?: Area | null;
  /** What is laid over it, in the photo's pixels: that isn't bent. */
  over: readonly PixelBox[];
  bend: LiveBend;
  /** Under the hand now, and whether it goes on; null: as the photo is. */
  hand: 'moves' | 'rests' | null;
  /** What is held where it is shows. */
  marks: boolean;
};

export const useBending = create<Readonly<Record<string, Bending | undefined>>>(
  () => ({}),
);

/** What a tool has the photo bent by; null: it is put down. */
export const setBending = (photoId: string, bending: Bending | null) =>
  useBending.setState({ [photoId]: bending ?? undefined });

const ids = new WeakMap<Stroke, number>();
let nextId = 1;

/** A stroke as it is told of to what lays it: by the same number for as long as it is the same one, or goes on (`as`). */
export function told(stroke: Stroke, as?: number): Told {
  const id = as ?? ids.get(stroke) ?? nextId++;
  ids.set(stroke, id);
  return { id, stroke };
}

/** A number for a stroke a hand begins. */
export const newStrokeId = () => nextId++;
