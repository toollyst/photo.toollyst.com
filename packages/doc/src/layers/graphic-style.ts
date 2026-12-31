import {
  getLayerSpec,
  layerKindOf,
  layerSchema,
  NOISE_FILL_KEYS,
  PATTERN_FILL_KEYS,
  type PropSchema,
  RADIAL_FILL_KEYS,
  STYLE_PROPS,
} from '@photo/engine';
import type {
  DocumentLibrary,
  NamedStyle,
  PhotoDocument,
  Step,
} from '../document';
import type { Edit } from '../edit';
import { maskStepOf } from '../mask/clip';
import { isStepLocked } from '../read';

/*
 * Illustrator's graphic styles: a look kept by name (fills and strokes,
 * the Appearance stack, vector effects, opacity and blend, a layer's
 * style) put on shapes, paths, text and layers, which then follow it:
 * redefined, what still is the style's on them changes too; what was set
 * by hand since stays. A layer takes the part of the look it has (text
 * its color from the fill). One undo each.
 */

/** The settings a look is made of, wherever a layer has them. */
export const GRAPHIC_KEYS: readonly string[] = [
  'fillStyle',
  'fill',
  'fillEnd',
  'fillStops',
  'fillAngle',
  ...RADIAL_FILL_KEYS,
  ...NOISE_FILL_KEYS,
  ...PATTERN_FILL_KEYS,
  'strokeWidth',
  'stroke',
  'dash',
  'dash1',
  'gap1',
  'dash2',
  'gap2',
  'dash3',
  'gap3',
  'dashAlign',
  'cap',
  'join',
  'miterLimit',
  'strokeAlign',
  'widthProfile',
  'widthPoints',
  'arrowStart',
  'arrowEnd',
  'arrowSize',
  'arrowEndSize',
  'outline',
  'outlineWidth',
  'shadow',
  'appearance',
  'effects',
  'opacity',
  'blend',
  ...Object.keys(STYLE_PROPS),
];

const GRAPHIC = new Set(GRAPHIC_KEYS);

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A layer's own name for a look's setting: text's color is the fill. */
const ALIASES: Record<string, Record<string, string>> = {
  text: { color: 'fill' },
};

/** The look's settings a step has, each as the look calls it: [its key, the look's key]. */
export function lookKeys(step: Step): [string, string][] {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : undefined;
  if (!kind || !spec) return [];
  const schema: PropSchema = layerSchema(spec);
  const aliases = ALIASES[kind] ?? {};
  return Object.keys(schema).flatMap((key): [string, string][] =>
    GRAPHIC.has(key) ? [[key, key]] : aliases[key] ? [[key, aliases[key]]] : [],
  );
}

/** A step's schema: its layer's settings with their defaults. */
function schemaOf(step: Step): PropSchema {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : undefined;
  return spec ? layerSchema(spec) : {};
}

/**
 * What a step's look is: each of the look's settings it has set other than
 * its default (left out, a setting is its default wherever it is put).
 */
function lookOf(step: Step): Record<string, unknown> {
  const schema = schemaOf(step);
  return Object.fromEntries(
    lookKeys(step).flatMap(([own, key]) => {
      const value = step.values[own];
      return value === undefined || same(value, schema[own]?.default)
        ? []
        : [[key, structuredClone(value)]];
    }),
  );
}

/** A look's value of a setting, on a step: what it says, else the step's default. */
const valueIn = (
  style: Record<string, unknown>,
  key: string,
  own: string,
  schema: PropSchema,
) => (key in style ? style[key] : schema[own]?.default);

/** The step that holds a look: the step, or a layer's (board's) own. */
function holder(photo: PhotoDocument, id: string): Step | null {
  const step = photo.steps.find((each) => each.id === id);
  if (step) return lookKeys(step).length ? step : null;
  if (!photo.groups[id]?.board) return null;
  return maskStepOf(photo, id);
}

/** Whether a layer (a step, or a layer by group id) can take a graphic style. */
export const takesGraphicStyle = (photo: PhotoDocument, id: string) =>
  holder(photo, id) !== null;

/** The document's graphic styles, in order. */
export const graphicStylesOf = (
  photo: Pick<PhotoDocument, 'library'>,
): NamedStyle<Record<string, unknown>>[] => photo.library?.graphicStyles ?? [];

/** The library with the graphic styles given. */
const withStyles = (
  photo: PhotoDocument,
  styles: NamedStyle<Record<string, unknown>>[],
): DocumentLibrary => {
  const { graphicStyles: _old, ...rest } = photo.library ?? {};
  return styles.length ? { ...rest, graphicStyles: styles } : rest;
};

/**
 * A graphic style made from a layer's look (a step, or a layer by its
 * group id), or one redefined (`id`): the layers that follow it change
 * where they still are as it was. The style's id.
 */
export function defineGraphicStyle(
  photo: PhotoDocument,
  given: {
    from?: string;
    /** The look itself, for a style redefined by no layer (the library's). */
    style?: Record<string, unknown>;
    id?: string | null;
    name?: string | null;
  },
): Edit<string> | null {
  const source = given.from ? holder(photo, given.from) : null;
  if (!source && !(given.style && given.id)) return null;
  const styles = graphicStylesOf(photo);
  const old = given.id ? styles.find((each) => each.id === given.id) : null;
  if (given.id && !old) return null;
  const id = old?.id ?? crypto.randomUUID();
  const made = {
    id,
    name:
      given.name?.trim() || old?.name || `Graphic style ${styles.length + 1}`,
    style: source ? lookOf(source) : graphicLook(given.style),
    ...(old?.from ? { from: old.from } : {}),
  };
  if (old && same(old, made)) return null;
  const steps = old
    ? photo.steps.map((step) => {
        if (step.graphicStyle !== id) return step;
        const schema = schemaOf(step);
        const values = { ...step.values };
        for (const [own, key] of lookKeys(step)) {
          // As the style had it: follows; set otherwise: an override.
          const was = valueIn(old.style, key, own, schema);
          if (same(values[own] ?? schema[own]?.default, was)) {
            values[own] = structuredClone(
              valueIn(made.style, key, own, schema),
            );
          }
        }
        return { ...step, values };
      })
    : photo.steps.map((step) =>
        step.id === source?.id ? { ...step, graphicStyle: id } : step,
      );
  return {
    label: old ? `Redefine ${made.name}` : 'New graphic style',
    overLocks: true,
    steps,
    selection: photo.selection,
    library: withStyles(
      photo,
      old
        ? styles.map((each) => (each.id === id ? made : each))
        : [...styles, made],
    ),
    result: id,
  };
}

/**
 * A graphic style put on layers (steps, or layers by group id), which
 * then follow it: the whole look is the style's (what it doesn't say, the
 * layer's default); with `merge`, only what it says, and nothing follows
 * it (Illustrator's merge). Locked ones are left. The layers changed.
 */
export function applyGraphicStyle(
  photo: PhotoDocument,
  ids: readonly string[],
  styleId: string,
  { merge = false }: { merge?: boolean } = {},
): Edit<string[]> | null {
  const named = graphicStylesOf(photo).find((each) => each.id === styleId);
  if (!named) return null;
  const targets = new Map<string, Step>();
  for (const id of ids) {
    const step = holder(photo, id);
    if (step && !isStepLocked(photo, step)) targets.set(step.id, step);
  }
  if (!targets.size) return null;
  const steps = photo.steps.map((step) => {
    if (!targets.has(step.id)) return step;
    const schema = schemaOf(step);
    const values = { ...step.values };
    for (const [own, key] of lookKeys(step)) {
      if (merge && !(key in named.style)) continue;
      values[own] = structuredClone(valueIn(named.style, key, own, schema));
    }
    const next: Step = { ...step, values };
    if (merge) delete next.graphicStyle;
    else next.graphicStyle = styleId;
    return next;
  });
  if (same(steps, photo.steps)) return null;
  return {
    label: `Apply ${named.name}`,
    steps,
    selection: photo.selection,
    result: [...targets.keys()],
  };
}

/**
 * Layers no longer following their graphic style (Illustrator's Break
 * Link): their look stays as it is. Null when none followed one.
 */
export function unlinkGraphicStyle(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit<string[]> | null {
  const held = new Set(
    ids.flatMap((id) => {
      const step = holder(photo, id);
      return step?.graphicStyle ? [step.id] : [];
    }),
  );
  if (!held.size) return null;
  return {
    label: 'Break link to graphic style',
    steps: photo.steps.map((step) => {
      if (!held.has(step.id)) return step;
      const { graphicStyle: _gone, ...rest } = step;
      return rest;
    }),
    selection: photo.selection,
    result: [...held],
  };
}

/** Whether a layer that follows a graphic style looks otherwise now: what the style can be made anew from. */
export function strayedFromStyle(photo: PhotoDocument, id: string): boolean {
  const step = holder(photo, id);
  const named = graphicStylesOf(photo).find(
    (each) => each.id === step?.graphicStyle,
  );
  return !!step && !!named && !same(sorted(lookOf(step)), sorted(named.style));
}

/** A look's settings by name: told apart by what they say, not in which order. */
const sorted = (style: Record<string, unknown>) =>
  Object.entries(style).sort(([a], [b]) => (a < b ? -1 : 1));

/** A graphic style taken away, or renamed: its layers keep their look. */
export function changeGraphicStyle(
  photo: PhotoDocument,
  id: string,
  change: { name: string } | null,
): Edit<true> | null {
  const styles = graphicStylesOf(photo);
  const old = styles.find((each) => each.id === id);
  if (!old) return null;
  if (change) {
    const name = change.name.trim();
    if (!name || name === old.name) return null;
    return {
      label: 'Rename graphic style',
      steps: photo.steps,
      selection: photo.selection,
      library: withStyles(
        photo,
        styles.map((each) => (each.id === id ? { ...each, name } : each)),
      ),
      result: true,
    };
  }
  return {
    label: 'Delete graphic style',
    steps: photo.steps.map((step) => {
      if (step.graphicStyle !== id) return step;
      const { graphicStyle: _gone, ...rest } = step;
      return rest;
    }),
    selection: photo.selection,
    library: withStyles(
      photo,
      styles.filter((each) => each.id !== id),
    ),
    result: true,
  };
}

/** A look as kept: only its settings. */
export const graphicLook = (style: unknown): Record<string, unknown> =>
  style && typeof style === 'object' && !Array.isArray(style)
    ? Object.fromEntries(
        Object.entries(style).filter(([key]) => GRAPHIC.has(key)),
      )
    : {};
