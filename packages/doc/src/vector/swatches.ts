import {
  getLayerSpec,
  type HarmonyRule,
  harmonyColors,
  layerKindOf,
  layerSchema,
} from '@photo/engine';
import type { PhotoDocument, Step, Swatch, SwatchInk } from '../document';
import type { Edit } from '../edit';
import { styleText } from '../text/text-style';
import { colorsOf, mapColors } from './colors';
import { type InkChange, inkColor, newInk, setSwatchInk } from './spot-inks';
import { followed, swatchesOf, withSwatches } from './swatch-links';

/*
 * Swatches, as Illustrator keeps them: colors by name in the document. A
 * layer's color, or a text's letters, set from a global swatch follow it:
 * the swatch changed, they change too, all as one undo. A value someone
 * changed by hand since is theirs: it no longer follows (the link goes).
 */

/** The color values a layer has, by name: what a swatch can be put on. */
export function colorKeys(step: Step): string[] {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : null;
  if (!spec) return [];
  return Object.entries(layerSchema(spec))
    .filter(([, prop]) => prop.type === 'color')
    .map(([key]) => key);
}

/** A new swatch; its id. With `ink`, one of that ink: as the ink is when the photo has it, else `color` whole. */
export function addSwatch(
  photo: PhotoDocument,
  swatch: {
    name: string;
    color?: string;
    global?: boolean;
    group?: string;
    ink?: InkChange;
  },
): Edit<string> | null {
  const ink = swatch.ink && newInk(photo, swatch.ink, swatch);
  if (ink === null) return null;
  const color = ink ? inkColor(ink) : swatch.color;
  if (!color) return null;
  const id = crypto.randomUUID();
  return {
    label: 'Add swatch',
    steps: photo.steps,
    selection: photo.selection,
    library: withSwatches(photo, [
      ...swatchesOf(photo),
      {
        id,
        name:
          swatch.name ||
          (ink
            ? ink.tint < 100
              ? `${ink.name} ${ink.tint}%`
              : ink.name
            : color),
        color,
        global: swatch.global === true || !!ink,
        ...(ink ? { ink } : {}),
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
    spot?: Pick<SwatchInk, 'cmyk'>;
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
      ...(swatch.spot
        ? { ink: { name, solid: color, tint: 100, ...swatch.spot } }
        : {}),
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

/** Two changes as one: what either does, when one does anything. */
function both(
  photo: PhotoDocument,
  first: (photo: PhotoDocument) => Edit<true> | null,
  then: (photo: PhotoDocument) => Edit<true> | null,
): Edit<true> | null {
  const made = first(photo);
  const now = made
    ? { ...photo, steps: made.steps, library: made.library ?? photo.library }
    : photo;
  return then(now) ?? made;
}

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
    /** The ink of its own it is printed with; null: the press's four. */
    ink?: InkChange | null;
  },
): Edit<true> | null {
  const swatches = swatchesOf(photo);
  const swatch = swatches.find((each) => each.id === id);
  if (!swatch) return null;
  // An ink's color is the ink's, on every swatch of it.
  const ink =
    change.ink !== undefined || !swatch.ink || change.global === false
      ? change.ink
      : change.color && { solid: change.color };
  if (ink !== undefined && ink !== '') {
    const { ink: _ink, color, ...rest } = change;
    return both(
      photo,
      (now) =>
        setSwatchInk(now, id, ink && color ? { solid: color, ...ink } : ink),
      (now) => changeSwatch(now, id, ink || !color ? rest : { ...rest, color }),
    );
  }
  const { group: _, ...ungrouped } = swatch;
  const { ink: _ink, ...inkless } = change.group === '' ? ungrouped : swatch;
  const next: Swatch = {
    ...(change.global === false
      ? inkless
      : { ...inkless, ...(_ink ? { ink: _ink } : {}) }),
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
