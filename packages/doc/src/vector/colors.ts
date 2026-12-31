import {
  type ColorMesh,
  getLayerSpec,
  layerKindOf,
  layerSchema,
  normalizeProps,
  type PropSet,
  type PropSpec,
  resolveEntry,
  type SetsProp,
  storedEntry,
} from '@photo/engine';

import type { Step } from '../document';

/*
 * Every color a layer has, wherever it is: a value of its own, or one in a
 * list (a gradient's colors, an appearance's fills and outlines, the
 * points of a freeform gradient or a mesh, a text's letters). Each has a
 * place to name it by, and may follow a global swatch: a value's swatch is
 * in the step's `links`, one in a list is kept beside its color, so it
 * stays with it however the list is put in order.
 */

export type ColorPlace = {
  /** `fill`; in a list, where in it: `fillStops.1`, `appearance.0.end`, `mesh.4`. */
  at: string;
  /** `#rrggbb`, or `transparent`. */
  color: string;
  /** The swatch it follows. */
  swatch: string | null;
  /** The layer shows it as it is set now (a gradient's end doesn't on a plain fill). */
  used: boolean;
};

export type ColorKept = { color: string; swatch: string | null };

/** What to keep at a place; what it gave back, or null, leaves it. */
type Change = (place: ColorPlace) => ColorKept | null;

type Item = Record<string, unknown>;
type Links = Readonly<Record<string, string>>;

const isItem = (value: unknown): value is Item =>
  typeof value === 'object' && value !== null;

/** The color at `key` of an item, its swatch at `by`. */
function inItem(
  item: Item,
  key: string,
  by: string,
  at: string,
  used: boolean,
  change: Change,
): Item {
  const color = item[key];
  if (typeof color !== 'string') return item;
  const swatch = item[by];
  const kept = change({
    at,
    color,
    swatch: typeof swatch === 'string' && swatch ? swatch : null,
    used,
  });
  if (!kept) return item;
  const { [by]: _gone, ...rest } = item;
  return {
    ...rest,
    [key]: kept.color,
    ...(kept.swatch ? { [by]: kept.swatch } : {}),
  };
}

/** A list's items, each color of theirs asked about; the same list when none changed. */
function inList(
  value: unknown,
  each: (item: Item, index: number) => Item,
): unknown {
  if (!Array.isArray(value)) return value;
  const next = value.map((item, i) => (isItem(item) ? each(item, i) : item));
  return next.some((item, i) => item !== value[i]) ? next : value;
}

/** A color that is a setting by itself: what it is now, and its swatch among `links`; null as it was. */
function inSetting(
  place: ColorPlace,
  links: Links,
  key: string,
  change: Change,
): { color: string; links: Links } | null {
  const kept = change(place);
  if (!kept) return null;
  if (kept.swatch === place.swatch) return { color: kept.color, links };
  const { [key]: _gone, ...rest } = links;
  return {
    color: kept.color,
    links: kept.swatch ? { ...rest, [key]: kept.swatch } : rest,
  };
}

/** One of a list of things with settings of their own, its colors asked about as a layer's are. */
function inSet(
  spec: SetsProp,
  item: Item,
  index: number,
  under: string,
  used: boolean,
  change: Change,
): Item {
  const { of, values, links: kept = {} } = item as PropSet;
  const props = spec.of[of]?.props;
  if (!props) return item;
  const all: Item = { ...normalizeProps(props, values), [of]: true };
  const next: Item = {};
  let links: Links = kept;
  for (const [key, prop] of Object.entries(props)) {
    const at = `${under}.${index}.${key}`;
    const shown = used && prop.visible?.(all) !== false;
    if (prop.type !== 'color') {
      const made = inValue(prop, all[key], at, shown, change);
      if (made !== all[key]) next[key] = made;
      continue;
    }
    const color = all[key] as string;
    const swatch = links[key] ?? null;
    const made = inSetting(
      { at, color, swatch, used: shown },
      links,
      key,
      change,
    );
    if (made && made.color !== color) next[key] = made.color;
    if (made) links = made.links;
  }
  if (!Object.keys(next).length && links === kept) return item;
  const { links: _old, ...rest } = item;
  return {
    ...rest,
    values: { ...values, ...next },
    ...(Object.keys(links).length ? { links } : {}),
  };
}

/** The colors in a value that isn't one itself. */
function inValue(
  spec: PropSpec | { type: 'stops' },
  value: unknown,
  key: string,
  used: boolean,
  change: Change,
): unknown {
  switch (spec.type) {
    case 'stops':
    case 'colorPoints':
    case 'runs':
    case 'paints':
      return inList(value, (item, i) =>
        inItem(item, 'color', 'swatch', `${key}.${i}`, used, change),
      );
    case 'appearance':
      return inList(value, (stored, i) => {
        // Kept without what is as by default: its color may be left out.
        const entry = resolveEntry(stored);
        if (!entry) return stored;
        const at = `${key}.${i}`;
        const shown = used && !entry.hidden;
        const graded = shown && entry.paint !== 'color';
        let next: Item = entry;
        next = inItem(next, 'color', 'swatch', at, shown, change);
        next = inItem(next, 'end', 'endSwatch', `${at}.end`, graded, change);
        const stops = inValue(
          { type: 'stops' },
          entry.stops,
          `${at}.stops`,
          graded,
          change,
        );
        if (stops !== entry.stops) next = { ...next, stops };
        if (next === entry) return stored;
        const made = resolveEntry(next);
        return made ? storedEntry(made) : stored;
      });
    case 'sets':
      return inList(value, (item, i) =>
        inSet(spec, item, i, key, used, change),
      );
    case 'colorMesh': {
      if (!isItem(value)) return value;
      const mesh = value as ColorMesh;
      const colors = [...mesh.colors];
      const swatches = colors.map((_, i) => mesh.swatches?.[i] ?? null);
      let changed = false;
      colors.forEach((color, i) => {
        const swatch = swatches[i];
        const kept = change({ at: `${key}.${i}`, color, swatch, used });
        if (!kept || (kept.color === color && kept.swatch === swatch)) return;
        changed = true;
        colors[i] = kept.color;
        swatches[i] = kept.swatch;
      });
      return changed ? { ...mesh, colors, swatches } : value;
    }
    default:
      return value;
  }
}

/**
 * The step with each color it has as `change` says; the same step when it
 * says nothing. Those it has never been given are asked about too, as they
 * are by default.
 */
export function mapColors(step: Step, change: Change): Step {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : null;
  if (!spec) return step;
  const schema = layerSchema(spec);
  const full: Item = {};
  for (const [key, prop] of Object.entries(schema)) {
    full[key] = step.values[key] ?? prop.default;
  }
  const values: Item = {};
  const linked = step.links ?? {};
  let links = linked;
  for (const [key, prop] of Object.entries(schema)) {
    const used = prop.visible?.(full) !== false;
    const value = full[key];
    if (prop.type !== 'color') {
      const next = inValue(prop, value, key, used, change);
      if (next !== value) values[key] = next;
      continue;
    }
    if (typeof value !== 'string') continue;
    const swatch = links[key] ?? null;
    const kept = inSetting(
      { at: key, color: value, swatch, used },
      links,
      key,
      change,
    );
    if (!kept) continue;
    if (kept.color !== value) values[key] = kept.color;
    links = kept.links;
  }
  if (!Object.keys(values).length && links === linked) return step;
  const next: Step = { ...step, values: { ...step.values, ...values } };
  if (Object.keys(links).length) next.links = links;
  else delete next.links;
  return next;
}

/** Every color of a step, in the order its settings are in. */
export function colorsOf(step: Step): ColorPlace[] {
  const places: ColorPlace[] = [];
  mapColors(step, (place) => {
    places.push(place);
    return null;
  });
  return places;
}
