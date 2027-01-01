import type { DocumentLibrary, PhotoDocument, Step, Swatch } from '../document';
import { mapColors } from './colors';

/* A document's swatches, and the colors on its layers that follow one. */

export const swatchesOf = (photo: PhotoDocument) =>
  photo.library?.swatches ?? [];

export const withSwatches = (
  photo: PhotoDocument,
  swatches: Swatch[],
): DocumentLibrary => ({ ...photo.library, swatches });

/**
 * The steps with what follows swatch `id` given its new color (or let go
 * when `color` is null), wherever in a layer it is: colors still its old
 * one change, those changed by hand since stop following.
 */
export const followed = (
  steps: Step[],
  id: string,
  old: string,
  color: string | null,
): Step[] =>
  steps.map((step) =>
    mapColors(step, (place) => {
      if (place.swatch !== id) return null;
      return color !== null && place.color === old
        ? { color, swatch: id }
        : { color: place.color, swatch: null };
    }),
  );
