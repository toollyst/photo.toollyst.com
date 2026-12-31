import {
  getLayerSpec,
  type HarmonyRule,
  harmonyColors,
  layerKindOf,
  layerSchema,
} from '@photo/engine';
import type { DocumentLibrary, PhotoDocument, Step, Swatch } from '../document';
import type { Edit } from '../edit';
import { styleText } from '../text/text-style';
import { colorsOf, mapColors } from './colors';

/*
 * Swatches, as Illustrator keeps them: colors by name in the document. A
 * layer's color, or a text's letters, set from a global swatch follow it:
 * the swatch changed, they change too, all as one undo. A value someone
 * changed by hand since is theirs: it no longer follows (the link goes).
 */

const swatchesOf = (photo: PhotoDocument) => photo.library?.swatches ?? [];

const withSwatches = (
  photo: PhotoDocument,
  swatches: Swatch[],
): DocumentLibrary => ({ ...photo.library, swatches });

/** The color values a layer has, by name: what a swatch can be put on. */
export function colorKeys(step: Step): string[] {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : null;
  if (!spec) return [];
  return Object.entries(layerSchema(spec))
    .filter(([, prop]) => prop.type === 'color')
    .map(([key]) => key);
}

/** A new swatch; its id. */
export function addSwatch(
  photo: PhotoDocument,
  swatch: { name: string; color: string; global?: boolean; group?: string },
): Edit<string> | null {
  if (!swatch.color) return null;
  const id = crypto.randomUUID();
  return {
    label: 'Add swatch',
    steps: photo.steps,
    selection: photo.selection,
    library: withSwatches(photo, [
      ...swatchesOf(photo),
      {
        id,
        name: swatch.name || swatch.color,
        color: swatch.color,
        global: swatch.global === true,
        ...(swatch.group ? { group: swatch.group } : {}),
      },
    ]),
    result: id,
  };
}

/**
 * Swatches from a file (Adobe Swatch Exchange, Photoshop swatches), after
 * those the photo has, as one undo; one it has already (the same name and
 * color) is not added twice. The result is the new ones' ids; null when
 * all are there.
 */
export function addSwatches(
  photo: PhotoDocument,
  swatches: readonly {
    name: string;
    color: string;
    global?: boolean;
    group?: string;
  }[],
): Edit<string[]> | null {
  const kept = [...swatchesOf(photo)];
  const ids: string[] = [];
  for (const swatch of swatches) {
    const color = swatch.color.toLowerCase();
    const name = swatch.name || color;
    if (
      !/^#[0-9a-f]{6}$/.test(color) ||
      kept.some((each) => each.name === name && each.color === color)
    ) {
      continue;
    }
    const id = crypto.randomUUID();
    ids.push(id);
    kept.push({
      id,
      name,
      color,
      global: swatch.global === true,
      ...(swatch.group ? { group: swatch.group } : {}),
    });
  }
  if (!ids.length) return null;
  return {
    label: 'Add swatches',
    steps: photo.steps,
    selection: photo.selection,
    library: withSwatches(photo, kept),
    result: ids,
  };
}

/**
 * The steps with what follows swatch `id` given its new color (or let go
 * when `color` is null), wherever in a layer it is: colors still its old
 * one change, those changed by hand since stop following.
 */
const followed = (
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

/**
 * A swatch renamed, recolored, or made global or not. A global swatch's
 * new color goes to everything following it; one made not global lets go
 * of them. Null when there is no such swatch or nothing changes.
 */
export function changeSwatch(
  photo: PhotoDocument,
  id: string,
  change: {
    name?: string;
    color?: string;
    global?: boolean;
    /** Its color group; "" takes it out of one. */
    group?: string;
  },
): Edit<true> | null {
  const swatches = swatchesOf(photo);
  const swatch = swatches.find((each) => each.id === id);
  if (!swatch) return null;
  const { group: _, ...ungrouped } = swatch;
  const next: Swatch = {
    ...(change.group === '' ? ungrouped : swatch),
    ...(change.name ? { name: change.name } : {}),
    ...(change.color ? { color: change.color } : {}),
    ...(change.global !== undefined ? { global: change.global } : {}),
    ...(change.group ? { group: change.group } : {}),
  };
  if (JSON.stringify(next) === JSON.stringify(swatch)) return null;
  const steps = !next.global
    ? swatch.global
      ? followed(photo.steps, id, swatch.color, null)
      : photo.steps
    : next.color !== swatch.color
      ? followed(photo.steps, id, swatch.color, next.color)
      : photo.steps;
  return {
    label: 'Change swatch',
    overLocks: true,
    steps,
    selection: photo.selection,
    library: withSwatches(
      photo,
      swatches.map((each) => (each.id === id ? next : each)),
    ),
    result: true,
  };
}

/** A swatch taken away: what followed it keeps its color, no longer following. */
export function removeSwatch(
  photo: PhotoDocument,
  id: string,
): Edit<true> | null {
  const swatches = swatchesOf(photo);
  const swatch = swatches.find((each) => each.id === id);
  if (!swatch) return null;
  return {
    label: 'Delete swatch',
    overLocks: true,
    steps: followed(photo.steps, id, swatch.color, null),
    selection: photo.selection,
    library: withSwatches(
      photo,
      swatches.filter((each) => each.id !== id),
    ),
    result: true,
  };
}

/**
 * A swatch's color on layers' color `key` (their first color value, their
 * fill or text color, when null; one in a list by where it is there:
 * `fillStops.1`, `appearance.0.end`, `mesh.4`), following it when it is
 * global. The ids changed; null when none has such a color.
 */
export function applySwatch(
  photo: PhotoDocument,
  ids: readonly string[],
  swatchId: string,
  key: string | null = null,
): Edit<string[]> | null {
  const swatch = swatchesOf(photo).find((each) => each.id === swatchId);
  if (!swatch) return null;
  const changed: string[] = [];
  const steps = photo.steps.map((step) => {
    if (!ids.includes(step.id)) return step;
    const keys = key === null ? colorKeys(step) : [];
    const own =
      key ?? ['fill', 'color'].find((each) => keys.includes(each)) ?? keys[0];
    if (!colorsOf(step).some(({ at }) => at === own)) return step;
    changed.push(step.id);
    return mapColors(step, ({ at }) =>
      at === own
        ? { color: swatch.color, swatch: swatch.global ? swatch.id : null }
        : null,
    );
  });
  if (!changed.length) return null;
  return {
    label: `Apply ${swatch.name}`,
    steps,
    selection: photo.selection,
    result: changed,
  };
}

/** A swatch's color on letters of a text, following it when it is global. */
export function applySwatchToText(
  photo: PhotoDocument,
  stepId: string,
  ranges: { start: number; end: number }[],
  swatchId: string,
): Edit<true> | null {
  const swatch = swatchesOf(photo).find((each) => each.id === swatchId);
  if (!swatch) return null;
  return styleText(photo, stepId, ranges, {
    color: swatch.color,
    swatch: swatch.global ? swatch.id : null,
  });
}

/** What a harmony rule's group is called, by the rule. */
const RULE_NAMES: Record<HarmonyRule, string> = {
  analogous: 'Analogous',
  monochromatic: 'Monochromatic',
  triad: 'Triad',
  complementary: 'Complementary',
  'split-complementary': 'Split complementary',
  square: 'Square',
  compound: 'Compound',
  shades: 'Shades',
};

/**
 * A color group of the colors a harmony rule makes from `base` (#rrggbb),
 * as Illustrator's Color Guide and Adobe Color make them: five swatches in
 * a group named for the rule and the base (or `name`), one undo. The
 * result is their ids; null for a color that isn't one.
 */
export function addHarmony(
  photo: PhotoDocument,
  base: string,
  rule: HarmonyRule,
  name?: string | null,
): Edit<string[]> | null {
  const color = base.toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(color)) return null;
  const group = name || `${RULE_NAMES[rule]} ${color}`;
  const made = addSwatches(
    photo,
    harmonyColors(color, rule).map((each, i) => ({
      name: `${group} ${i + 1}`,
      color: each,
      group,
    })),
  );
  return made && { ...made, label: 'Add color group' };
}
