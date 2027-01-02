import type { ColorStop } from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps } from '../edits';
import { appearanceOf, editAppearance } from './appearance';
import { colorsOf, mapColors } from './colors';
import { propsOf } from './paths';

/*
 * The colors a gradient runs through as one list, its start and end too,
 * wherever a layer keeps them: the fill of a shape or path, a gradient
 * layer, an outline, or one more fill or outline of an appearance. A hand
 * adds, moves, takes away and turns them round as a list; each keeps the
 * swatch it follows.
 */

/** A color along a gradient: where, 0–100 %, and the swatch it follows. */
export type GradientColor = {
  at: number;
  color: string;
  swatch: string | null;
};

/** Which gradient of a layer: its fill's (a gradient layer's own), its outline's, or that of an entry of its appearance. */
export type GradientIn = { stepId: string; of: 'fill' | 'stroke' | number };

type Keys = { from: string; stops: string; to: string };

const FILL: Keys = { from: 'fill', stops: 'fillStops', to: 'fillEnd' };
const LAYER: Keys = { from: 'from', stops: 'stops', to: 'to' };
const STROKE: Keys = {
  from: 'stroke',
  stops: 'strokeGradientStops',
  to: 'strokeGradientEnd',
};

const keysOf = (step: Step, of: 'fill' | 'stroke'): Keys =>
  of === 'stroke' ? STROKE : step.toolId === 'layer:gradient' ? LAYER : FILL;

/** Where each color of a gradient with `stops` between its ends is kept (`ColorPlace.at`), in the order of the list. */
function placesOf(step: Step, of: GradientIn['of'], stops: number): string[] {
  const between = Array.from({ length: stops }, (_, i) => i);
  if (typeof of === 'number') {
    const at = `appearance.${of}`;
    return [at, ...between.map((i) => `${at}.stops.${i}`), `${at}.end`];
  }
  const { from, stops: key, to } = keysOf(step, of);
  return [from, ...between.map((i) => `${key}.${i}`), to];
}

const byId = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

const stopsOf = (value: unknown): ColorStop[] =>
  Array.isArray(value) ? (value as ColorStop[]) : [];

/**
 * A gradient's colors, first to last: its start at 0, those between as they
 * are kept, its end at 100; and where each is kept. Null when the layer has
 * no such gradient.
 */
export function gradientColors(
  photo: PhotoDocument,
  { stepId, of }: GradientIn,
): (GradientColor & { place: string })[] | null {
  const step = byId(photo, stepId);
  if (!step) return null;
  const stops =
    typeof of === 'number'
      ? appearanceOf(photo, stepId)?.[of]?.stops
      : stopsOf(propsOf(step)?.[keysOf(step, of).stops]);
  if (!stops) return null;
  const kept = new Map(colorsOf(step).map((each) => [each.at, each]));
  const places = placesOf(step, of, stops.length);
  const colors = places.map((place, i) => {
    const { color, swatch } = kept.get(place) ?? {};
    if (color === undefined) return null;
    const at = !i ? 0 : i === places.length - 1 ? 100 : stops[i - 1].at;
    return { at, color, swatch: swatch ?? null, place };
  });
  return colors.every((each) => each !== null) ? colors : null;
}

/** How a gradient's colors are mixed (the engine's `Between`): a fill's and an outline's say so, an appearance's is plain. */
export function gradientBetween(
  photo: PhotoDocument,
  { stepId, of }: GradientIn,
): string {
  const step = byId(photo, stepId);
  if (!step || typeof of === 'number') return 'plain';
  const key =
    of === 'stroke'
      ? 'strokeGradientBetween'
      : keysOf(step, of) === LAYER
        ? 'between'
        : 'fillBetween';
  return String(propsOf(step)?.[key] ?? 'plain');
}

/**
 * A gradient with these colors, its first and last at its ends wherever
 * they say they are. Two at least. Drags of the same gradient close
 * together are one undo.
 */
export function setGradientColors(
  photo: PhotoDocument,
  { stepId, of }: GradientIn,
  colors: readonly GradientColor[],
): Edit | null {
  const step = byId(photo, stepId);
  const [first] = colors;
  const last = colors.at(-1);
  if (!step || !first || !last || colors.length < 2) return null;
  const stops = colors.slice(1, -1).map(
    ({ at, color, swatch }): ColorStop => ({
      at,
      color,
      ...(swatch ? { swatch } : {}),
    }),
  );
  const key = `gradient:${stepId}:${of}`;
  if (typeof of === 'number') {
    const edit = editAppearance(photo, stepId, {
      action: 'change',
      index: of,
      entry: {
        color: first.color,
        swatch: first.swatch ?? '',
        end: last.color,
        endSwatch: last.swatch ?? '',
        stops,
      },
    });
    return edit && { ...edit, key, live: true, result: undefined };
  }
  const keys = keysOf(step, of);
  const edit = editStepProps(photo, stepId, [
    [`layer.${keys.from}`, first.color],
    [`layer.${keys.stops}`, stops],
    [`layer.${keys.to}`, last.color],
  ]);
  if (!edit) return null;
  const swatches = new Map([
    [keys.from, first],
    [keys.to, last],
  ]);
  return {
    ...edit,
    key,
    // The ends follow theirs by the step's links.
    steps: edit.steps.map((each) =>
      each.id === stepId
        ? mapColors(each, ({ at }) => swatches.get(at) ?? null)
        : each,
    ),
  };
}

/** A list of colors with one more at `at`, in the color `color`; and which it is. */
export function withGradientColor<Color extends GradientColor>(
  colors: readonly Color[],
  at: number,
  color: string,
): { colors: (Color | GradientColor)[]; index: number } {
  const place = Math.min(100, Math.max(0, Math.round(at * 10) / 10));
  // Before the first that is further, never past the end.
  const next = colors.findIndex((each, i) => i > 0 && each.at > place);
  const index = next < 0 ? colors.length - 1 : next;
  return {
    colors: [
      ...colors.slice(0, index),
      { at: place, color, swatch: null },
      ...colors.slice(index),
    ],
    index,
  };
}

/** A list of colors without one: taken from an end, the next to it is the end. The same list when only two are left. */
export const withoutGradientColor = (
  colors: readonly GradientColor[],
  index: number,
): GradientColor[] => {
  if (colors.length < 3) return [...colors];
  const left = colors.filter((_, i) => i !== index);
  if (index > 0 && index < colors.length - 1) return left;
  // The nearest to it by place, not by the order they were made in.
  const between = left.slice(index ? 1 : 0, index ? undefined : -1);
  const near = between.reduce((best, each) =>
    (index ? each.at > best.at : each.at < best.at) ? each : best,
  );
  const rest = left.filter((each) => each !== near);
  return index ? [...rest, near] : [near, ...rest];
};

/** The same colors from the other end. */
export const turnedGradient = (
  colors: readonly GradientColor[],
): GradientColor[] =>
  colors
    .map((each) => ({ ...each, at: Math.round((100 - each.at) * 10) / 10 }))
    .reverse();
