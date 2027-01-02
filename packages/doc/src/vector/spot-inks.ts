import { getLayerSpec, hexOfRgb, layerKindOf, rgbOfHex } from '@photo/engine';

import type { PhotoDocument, Step, Swatch, SwatchInk } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, inGroup } from '../read';
import { type ColorPlace, mapColors } from './colors';
import { followed, swatchesOf, withSwatches } from './swatch-links';

/*
 * Spot colors: swatches printed with an ink of their own (a company's red,
 * gold), not mixed from the press's four. An ink is known by its name, so
 * a swatch at half of it is on the same plate. What follows such a swatch
 * is of that ink; for a file the colors are marked (`markInks`) with ones
 * nothing else has, a level or two beside them, so a writer knows an ink
 * from a color that only looks like it, and what is drawn shows none.
 */

const HEX = /^#[0-9a-f]{6}$/;

const clampTint = (tint: number) =>
  Math.round(Math.min(100, Math.max(1, tint)) * 10) / 10;

/** How an ink looks on paper at its tint. */
export const inkColor = ({ solid, tint }: Pick<SwatchInk, 'solid' | 'tint'>) =>
  hexOfRgb(rgbOfHex(solid).map((v) => 255 - ((255 - v) * tint) / 100));

/** An ink as kept; null when the value isn't one. */
export function inkOf(value: unknown): SwatchInk | null {
  if (typeof value !== 'object' || value === null) return null;
  const { name, solid, tint, cmyk } = value as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (typeof solid !== 'string' || !HEX.test(solid.toLowerCase())) return null;
  const of =
    Array.isArray(cmyk) && cmyk.length === 4 && cmyk.every(Number.isFinite)
      ? (cmyk.map((v: number) =>
          Math.min(100, Math.max(0, v)),
        ) as SwatchInk['cmyk'])
      : undefined;
  return {
    name: name.trim(),
    solid: solid.toLowerCase(),
    tint: clampTint(Number.isFinite(tint) ? (tint as number) : 100),
    ...(of ? { cmyk: of } : {}),
  };
}

/** What of an ink is set: on every swatch of it, but for the tint. */
export type InkChange = Partial<SwatchInk>;

/** An ink for a new swatch: as the photo has it by its name, else the color it is given, whole unless `tint` says. Null without either. */
export function newInk(
  photo: Pick<PhotoDocument, 'library'>,
  change: InkChange,
  { name, color }: { name: string; color?: string },
): SwatchInk | null {
  const called = change.name?.trim() || name;
  const had = photo.library?.swatches?.find(
    ({ ink }) => ink?.name === called,
  )?.ink;
  return inkOf({
    solid: color,
    tint: 100,
    ...had,
    ...change,
    name: called,
  });
}

const inkless = ({ ink: _, ...swatch }: Swatch): Swatch => swatch;

/**
 * A swatch printed with an ink of its own: named as the swatch is unless
 * said, whole unless `tint` says. What is changed of an ink that other
 * swatches are of (its name, its color, what stands for it) is changed on
 * all of them, and reaches what follows them. `null`: mixed from the
 * press's own again. Null when nothing changes.
 */
export function setSwatchInk(
  photo: PhotoDocument,
  id: string,
  change: InkChange | null,
): Edit<true> | null {
  const swatches = swatchesOf(photo);
  const swatch = swatches.find((each) => each.id === id);
  if (!swatch) return null;
  if (!change) {
    if (!swatch.ink) return null;
    return {
      label: 'Mixed color',
      overLocks: true,
      steps: photo.steps,
      selection: photo.selection,
      library: withSwatches(
        photo,
        swatches.map((each) => (each.id === id ? inkless(each) : each)),
      ),
      result: true,
    };
  }
  // Joining an ink there is already, it is as that one is.
  const joined =
    change.name && change.name !== swatch.ink?.name
      ? swatches.find(({ ink }) => ink?.name === change.name?.trim())?.ink
      : undefined;
  const was = swatch.ink ?? {
    name: swatch.name,
    solid: swatch.color,
    tint: 100,
  };
  const ink = inkOf({
    ...was,
    ...(joined && !swatch.ink
      ? { solid: joined.solid, cmyk: joined.cmyk }
      : {}),
    ...change,
  });
  if (!ink) return null;
  const own = swatch.ink?.name;
  const next = swatches.map((each): Swatch => {
    const isIt = each.id === id;
    if (!isIt && (!own || each.ink?.name !== own)) return each;
    const made = { ...ink, tint: isIt ? ink.tint : (each.ink?.tint ?? 100) };
    return { ...each, global: true, ink: made, color: inkColor(made) };
  });
  if (JSON.stringify(next) === JSON.stringify(swatches)) return null;
  return {
    label: swatch.ink ? 'Change ink' : 'Spot color',
    overLocks: true,
    steps: next.reduce(
      (steps, each, i) =>
        each.color === swatches[i].color
          ? steps
          : followed(steps, each.id, swatches[i].color, each.color),
      photo.steps,
    ),
    selection: photo.selection,
    library: withSwatches(photo, next),
    result: true,
  };
}

/** A swatch of the same ink at another tint, after it; its id. Null when it isn't of an ink, or there is one. */
export function addInkTint(
  photo: PhotoDocument,
  id: string,
  tint: number,
): Edit<string> | null {
  const swatches = swatchesOf(photo);
  const at = swatches.findIndex((each) => each.id === id);
  const ink = swatches[at]?.ink;
  if (!ink) return null;
  const made = { ...ink, tint: clampTint(tint) };
  if (
    swatches.some(
      (each) => each.ink?.name === ink.name && each.ink.tint === made.tint,
    )
  ) {
    return null;
  }
  const added: Swatch = {
    id: crypto.randomUUID(),
    name: `${ink.name} ${made.tint}%`,
    color: inkColor(made),
    global: true,
    ink: made,
    ...(swatches[at].group ? { group: swatches[at].group } : {}),
  };
  return {
    label: 'Add tint',
    steps: photo.steps,
    selection: photo.selection,
    library: withSwatches(photo, [
      ...swatches.slice(0, at + 1),
      added,
      ...swatches.slice(at + 1),
    ]),
    result: added.id,
  };
}

/** The inks of their own a document has, each once, whole. */
export function inksOf(photo: Pick<PhotoDocument, 'library'>): SwatchInk[] {
  const inks = new Map<string, SwatchInk>();
  for (const { ink } of photo.library?.swatches ?? []) {
    if (ink && !inks.has(ink.name)) inks.set(ink.name, { ...ink, tint: 100 });
  }
  return [...inks.values()];
}

/** Whether a step is one of these, or on a layer that is. */
const isOn = (
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step,
  ids: readonly string[],
) => ids.some((id) => id === step.id || inGroup(photo, step, id));

/** Whether the inks of all these layers lie over what is under them. */
export function isOverprinted(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  ids: readonly string[],
): boolean {
  const on = photo.steps.filter((step) => isOn(photo, step, ids));
  return on.length > 0 && on.every(({ overprint }) => overprint);
}

/** Lays the inks of layers (steps, or whole layers by their group) over what is under them, or leaves that out again; null when they are so. */
export function setOverprint(
  photo: PhotoDocument,
  ids: readonly string[],
  on: boolean,
): Edit | null {
  let changed = false;
  const steps = photo.steps.map((step) => {
    if (!isOn(photo, step, ids) || (step.overprint === true) === on)
      return step;
    changed = true;
    const { overprint: _, ...rest } = step;
    return on ? { ...rest, overprint: true as const } : rest;
  });
  if (!changed) return null;
  return {
    label: on ? 'Overprint' : 'Knock out',
    steps,
    selection: photo.selection,
    result: undefined,
  };
}

/** What a marked color is: which of `inks`, how much of it (0–1), and whether it is laid over what is under it. */
export type InkMark = { ink: number; tint: number; over?: true };

export type InkMarks = {
  /** The steps with what is of an ink in its mark. */
  steps: Step[];
  /** The inks those are, in the order of the swatches; the press's own black last, when plain black is laid over what is under it. */
  inks: (SwatchInk & { black?: true })[];
  /** By the color that marks it, `#rrggbb`. */
  marks: Record<string, InkMark>;
  /** The steps laid over what is under them that show nothing but inks. */
  over: string[];
};

/** A step whose gradients go from one amount of ink to the next evenly: how far apart the eye sees colors says nothing of an ink. */
function byAmount(step: Step): Step {
  const even = Object.keys(step.values).filter(
    (key) => key.endsWith('Between') && step.values[key] !== 'plain',
  );
  return even.length
    ? {
        ...step,
        values: {
          ...step.values,
          ...Object.fromEntries(even.map((key) => [key, 'plain'])),
        },
      }
    : step;
}

/** Whether a step draws its colors, so they are ink on paper: not one that changes what is under it by them (a gradient map). */
function drawsColors(step: Step): boolean {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : null;
  return !!spec && !!(spec.vector || spec.content || spec.overlay);
}

const BLACK = '#000000';
/** The press's own black as an ink: what PDF calls its plate. */
const BLACK_INK = {
  name: 'Black',
  solid: BLACK,
  tint: 100,
  cmyk: [0, 0, 0, 100],
  black: true,
} satisfies InkMarks['inks'][number];

/** Colors near one, the nearest first. */
function* beside(color: string): Generator<string> {
  const rgb = rgbOfHex(color);
  for (let far = 0; far < 8; far++) {
    for (let r = -far; r <= far; r++) {
      for (let g = -far; g <= far; g++) {
        for (let b = -far; b <= far; b++) {
          if (Math.max(Math.abs(r), Math.abs(g), Math.abs(b)) !== far) continue;
          const near = [rgb[0] + r, rgb[1] + g, rgb[2] + b];
          if (near.every((v) => v >= 0 && v <= 255)) yield hexOfRgb(near);
        }
      }
    }
  }
}

/**
 * The document's steps with every color that is of an ink in a mark of its
 * own; null when none is. A color changed by hand since it was given is no
 * longer the swatch's. Plain black is one too where the color settings lay
 * it over what is under it (`overprintBlack`).
 */
export function markInks(
  photo: Pick<PhotoDocument, 'steps' | 'library' | 'layout'>,
): InkMarks | null {
  const swatches = new Map(
    (photo.library?.swatches ?? []).flatMap((each) =>
      each.ink ? [[each.id, each] as const] : [],
    ),
  );
  const black = photo.layout?.color?.overprintBlack === true;
  if (!swatches.size && !black) return null;
  /** The ink a place is of. */
  const inkAt = (
    step: Step,
    { color, swatch, used }: ColorPlace,
  ): InkMarks['inks'][number] | null => {
    const own = swatch ? swatches.get(swatch) : undefined;
    if (own?.ink && color === own.color) return own.ink;
    return black && used && color === BLACK && step.toolId !== BOARD_TOOL
      ? BLACK_INK
      : null;
  };
  const taken = new Set<string>();
  const names = new Set<string>();
  const drawn = new Set(
    photo.steps.filter(
      (each) => each.toolId === BOARD_TOOL || drawsColors(each),
    ),
  );
  for (const step of photo.steps) {
    mapColors(step, (place) => {
      const ink = drawn.has(step) ? inkAt(step, place) : null;
      if (ink) names.add(ink.name);
      else taken.add(place.color.toLowerCase());
      return null;
    });
  }
  if (!names.size) return null;
  const inks: InkMarks['inks'] = [...inksOf(photo), BLACK_INK].filter(
    ({ name }, i, all) =>
      names.has(name) && all.findIndex((each) => each.name === name) === i,
  );
  const marks: Record<string, InkMark> = {};
  const named = new Map<string, string>();
  const markOf = (
    ink: InkMarks['inks'][number],
    color: string,
    over: boolean,
  ) => {
    const key = `${ink.name}\n${ink.tint}\n${over}`;
    const had = named.get(key);
    if (had) return had;
    for (const near of beside(color)) {
      if (taken.has(near) || marks[near]) continue;
      marks[near] = {
        ink: inks.findIndex(({ name }) => name === ink.name),
        tint: ink.tint / 100,
        ...(over ? { over } : {}),
      };
      named.set(key, near);
      return near;
    }
    return color;
  };
  const over: string[] = [];
  const steps = photo.steps.map((step) => {
    if (!drawn.has(step)) return step;
    let isAll = true;
    let isInk = false;
    const marked = mapColors(step, (place) => {
      const { color, swatch, used } = place;
      const ink = inkAt(step, place);
      const isOver = step.overprint === true || ink?.black === true;
      if (used && color !== 'transparent' && !(ink && isOver)) isAll = false;
      if (ink) isInk = true;
      return ink && { color: markOf(ink, color, isOver), swatch };
    });
    // Its mark may be the color it has.
    if (!isInk) return step;
    if (isAll) over.push(step.id);
    return byAmount(marked);
  });
  return { steps, inks, marks, over };
}

/**
 * The photo as the press's own four print it: what is of an ink white, what
 * is laid over others not there. Null when nothing is of an ink. Plain
 * black is one of the four's.
 */
export function withoutInks(photo: PhotoDocument): PhotoDocument | null {
  const marked = markInks(withoutBlack(photo));
  if (!marked) return null;
  const { marks, over } = marked;
  return {
    ...photo,
    steps: marked.steps.map((step) => {
      const white = mapColors(step, ({ color, swatch }) =>
        marks[color] ? { color: '#ffffff', swatch } : null,
      );
      if (white === step) return step;
      if (over.includes(step.id)) {
        return { ...white, values: { ...white.values, opacity: 0 } };
      }
      return step.overprint
        ? { ...white, values: { ...white.values, blend: 'multiply' } }
        : white;
    }),
  };
}

/** The photo with its plain black printed as any color is. */
export function withoutBlack<P extends Pick<PhotoDocument, 'layout'>>(
  photo: P,
): P {
  const { layout } = photo;
  if (!layout?.color?.overprintBlack) return photo;
  const { overprintBlack: _, ...color } = layout.color;
  return { ...photo, layout: { ...layout, color } };
}
