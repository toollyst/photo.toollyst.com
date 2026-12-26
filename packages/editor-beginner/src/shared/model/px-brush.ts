import { create } from 'zustand';

/*
 * The size of a brush in the photo's own pixels, 1 to 5,000 as Photoshop's:
 * each tool's own, for this visit. What paints on a selection, not on a
 * layer, whose brush is a share of the photo.
 */

export const PX_BRUSH = { min: 1, max: 5000 } as const;

const useSizes = create<Record<string, number>>(() => ({}));

/** What a brush is at first, as a share of the photo's shorter side: wider, a stroke along hair in the dark is in its shade too. */
const FIRST = 0.03;
/** The same of the tools that begin with another. */
const firsts = new Map<string, number>();

/** Has a tool's brush begin as another share of the photo's shorter side. */
export const beginBrushAt = (tool: string, share: number) =>
  firsts.set(tool, share);

/** A tool's brush on a photo so many pixels on its shorter side. */
const sizeOf = (tool: string, set: number | undefined, short: number) =>
  set ??
  Math.min(
    PX_BRUSH.max,
    Math.max(PX_BRUSH.min, Math.round(short * (firsts.get(tool) ?? FIRST))),
  );

export const pxBrush = (tool: string, short: number) =>
  sizeOf(tool, useSizes.getState()[tool], short);

/** `pxBrush` while rendering. */
export const usePxBrush = (tool: string, short: number) =>
  sizeOf(
    tool,
    useSizes((s) => s[tool]),
    short,
  );

export const setPxBrush = (tool: string, size: number) =>
  useSizes.setState({
    [tool]: Math.min(PX_BRUSH.max, Math.max(PX_BRUSH.min, Math.round(size))),
  });

/** A size a key's press larger (`way` 1) or smaller (−1): by more, the larger it is. */
export function brushStep(size: number, way: 1 | -1): number {
  // Going down from a round size it goes by what is under it.
  const from = way > 0 ? size : size - 1;
  const by =
    from < 10
      ? 1
      : from < 50
        ? 5
        : from < 100
          ? 10
          : from < 500
            ? 50
            : from < 1000
              ? 100
              : 500;
  return way > 0
    ? (Math.floor(size / by) + 1) * by
    : Math.max(PX_BRUSH.min, (Math.ceil(size / by) - 1) * by);
}

const SPAN = Math.log(PX_BRUSH.max / PX_BRUSH.min);
/** Where a size stands on its slider, 0–1: each step to the right is a share more. */
export const brushToSlider = (size: number) =>
  Math.log(Math.max(PX_BRUSH.min, size) / PX_BRUSH.min) / SPAN;
export const brushFromSlider = (at: number) =>
  Math.round(PX_BRUSH.min * Math.exp(at * SPAN));
