import type { Photo } from '@photo/editor';
import type { ComponentType } from 'react';

/**
 * One way to fill what is selected (a color, a pattern, what is round it, a
 * model), picked at the top of Fill. Registering it is all it takes: its
 * name is in the list, its values stand under it, and Apply does `fill`.
 */
export type FillWay<Value = unknown> = {
  id: string;
  /** In English (`msg('Color')`). */
  name: string;
  /** Its values as Fill opens; `kept`: what was kept of them on this device (`keep`). */
  start: (photo: Photo, kept: unknown) => Value;
  Values: ComponentType<{
    photo: Photo;
    value: Value;
    onChange: (value: Value) => void;
  }>;
  /** What of its values is there again the next time, on another photo too. */
  keep?: (value: Value) => unknown;
  /** Fills what is selected; whether it did, which it says for itself. */
  fill: (photo: Photo, value: Value) => Promise<boolean>;
};

let registered: readonly FillWay[] = [];

/** One way, its values known by it. */
export const fillWay = <Value>(way: FillWay<Value>): FillWay =>
  way as unknown as FillWay;

/** Sets the ways, in the order they are listed. */
export function registerFillWays(ways: readonly FillWay[]) {
  registered = ways;
}

export const fillWays = (): readonly FillWay[] => registered;
