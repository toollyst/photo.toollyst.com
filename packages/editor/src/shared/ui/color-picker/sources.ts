import { createContext, useContext, useSyncExternalStore } from 'react';

/** A color kept by name, to pick again; what follows it (`global`) changes with it. */
export type ColorSwatch = {
  id: string;
  name: string;
  color: string;
  global: boolean;
};

/** Where the color being picked is: the layer, and which of its colors (`fill`, `fillStops.1`). */
export type ColorPlaceOf = { stepId: string; at: string };

/** Which color the controls under it are for: one in a list adds where in it. */
export const ColorPlaceContext = createContext<ColorPlaceOf | null>(null);

/** What a picker offers besides any color, given by the screen it is on. */
export type ColorSources = {
  /** The photo's own colors, most used first. */
  photo: readonly string[];
  swatches: readonly ColorSwatch[];
  /** Picks a color off the photo; null where there is none to press. */
  drop: ((onPick: (color: string) => void) => void) | null;
  /** Keeps a color as a swatch. */
  keep: ((color: string) => void) | null;
  /** Opens them all, to name, change and take away. */
  manage?: () => void;
  /** The swatch a color follows now (`useFollowed`); `subscribe` hears when that may be another. */
  subscribe: (heard: () => void) => () => void;
  followed: (place: ColorPlaceOf) => string | null;
  /** Puts a swatch there, to follow it when it is global. */
  put: (place: ColorPlaceOf, swatchId: string) => void;
};

export const ColorSourcesContext = createContext<ColorSources | null>(null);

const never = () => () => {};

/** The swatch the color of a place follows: heard of by what draws that color alone, not by every color there is. */
export function useFollowed(place: ColorPlaceOf | null | undefined) {
  const sources = useContext(ColorSourcesContext);
  const now = () => (place && sources?.followed(place)) || null;
  return useSyncExternalStore(sources?.subscribe ?? never, now, now);
}
