import {
  type CharacterStyle,
  editRequest,
  type Size,
  sameData,
  styleAt,
  type TextRun,
} from '@photo/engine';

import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { PLACE } from './layers/locks';
import { stepLayers } from './step-layers';
import { setLetterSize, styleLetters } from './text/text-style';

/*
 * The values of several layers at once: what an edit changed of one of
 * them is changed of the others too, each keeping what is its own (where it
 * is, its words, its outline, the pictures on it). Whatever set it, a
 * slider or a font put on once it came, so every part of the column works
 * on several as it does on one.
 */

const TEXT_TOOL = 'layer:text';

/** What each layer has of its own. */
const ITS_OWN = new Set([
  'text',
  'runs',
  'path',
  'areaPath',
  'strokes',
  'photos',
  'asset',
  'of',
  'data',
  'instances',
  'warpMesh',
]);

/** Settings of letters, by their name among the layer's values or its runs'. */
const LETTERS: readonly (keyof CharacterStyle)[] = [
  'font',
  'mix',
  'weight',
  'italic',
  'color',
  'letterSpacing',
  'uppercase',
  'smallCaps',
  'ligatures',
  'figures',
  'alternates',
  'variations',
  'underline',
  'strikethrough',
  'script',
  'baselineShift',
  'horizontalScale',
  'verticalScale',
];

type Props = Record<string, unknown>;
const propsOf = (step: Step): Props | null =>
  (stepLayers(step)?.[0]?.props as Props | undefined) ?? null;

/** How all of a text's letters are set; undefined for a setting not the same on all. */
function lettersOf(props: Props): Record<string, unknown> {
  const runs = Array.isArray(props.runs) ? (props.runs as TextRun[]) : [];
  const length = Array.from(String(props.text ?? '')).length;
  const edges = [0, ...runs.flatMap(({ start, end }) => [start, end])].filter(
    (at) => at < length,
  );
  return Object.fromEntries(
    LETTERS.map((key) => {
      const at = (index: number) => styleAt(runs, index)[key] ?? props[key];
      const first = at(0);
      return [key, edges.every((edge) => at(edge) === first) ? first : MIXED];
    }),
  );
}
const MIXED = Symbol('mixed');

/** The keys of values that `step` has and the others of `peers` have too, but not the same. */
export function mixedKeys(step: Step, peers: readonly Step[]): string[] {
  const own = propsOf(step);
  if (!own) return [];
  const others = peers.map(propsOf);
  const letters = step.toolId === TEXT_TOOL ? lettersOf(own) : null;
  return Object.keys(own).filter((key) => {
    if (ITS_OWN.has(key) || PLACE.has(key)) return false;
    return others.some((props) => {
      if (!props || !(key in props)) return false;
      if (letters && key in letters && peers.length) {
        return (
          letters[key] === MIXED ||
          !sameData(letters[key], lettersOf(props)[key])
        );
      }
      return !sameData(own[key], props[key]);
    });
  });
}

/**
 * An edit that changed values of `lead` alone, those changed the same way
 * on the layers of `ids` that have them: one undo. As it is when it did
 * anything else too, or none of them takes it.
 */
export function spreadOver<Result>(
  photo: PhotoDocument,
  edit: Edit<Result> | null,
  lead: string,
  ids: readonly string[],
  frame: Size,
): Edit<Result> | null {
  if (!edit || edit.steps.length !== photo.steps.length) return edit;
  let at = -1;
  for (const [i, step] of edit.steps.entries()) {
    if (step === photo.steps[i]) continue;
    if (step.id !== lead || photo.steps[i].id !== lead) return edit;
    at = i;
  }
  if (at < 0) return edit;
  const [was, now] = [propsOf(photo.steps[at]), propsOf(edit.steps[at])];
  if (!was || !now) return edit;
  const isText = edit.steps[at].toolId === TEXT_TOOL;
  const [before, after] = isText ? [lettersOf(was), lettersOf(now)] : [{}, {}];
  const letters = Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) =>
        value !== MIXED &&
        !sameData(value, (before as Props)[key]) &&
        // Its words alone are another.
        (sameData(was.text, now.text) || !sameData(was[key], now[key])),
    ),
  );
  const values = Object.keys(now).filter(
    (key) =>
      !ITS_OWN.has(key) &&
      !PLACE.has(key) &&
      !(key in after) &&
      !(isText && key === 'size') &&
      !sameData(was[key], now[key]),
  );
  const px =
    isText && was.size !== now.size
      ? (Number(now.size) * Math.min(frame.width, frame.height)) / 100
      : null;
  if (!values.length && px === null && !Object.keys(letters).length) {
    return edit;
  }
  const others = new Set(ids);
  others.delete(lead);
  let steps = edit.steps.map((step) => {
    const own = others.has(step.id) ? propsOf(step) : null;
    const taken = own ? values.filter((key) => key in own) : [];
    return withValues(
      step,
      taken.map((key) => [key, now[key]]),
    );
  });
  if (isText) {
    for (const id of others) {
      const doc = { ...photo, steps };
      const set = Object.keys(letters).length
        ? styleLetters(doc, id, null, letters, frame)
        : null;
      if (set) steps = set.steps;
      const sized =
        px === null ? null : setLetterSize({ ...photo, steps }, id, px, frame);
      if (sized) steps = sized.steps;
    }
  }
  return { ...edit, steps };
}

/** A step with values of its layer set; the very same when it has them so. */
function withValues(step: Step, values: [key: string, value: unknown][]): Step {
  const tool = values.length ? getTool(step.toolId) : undefined;
  const own = tool && propsOf(step);
  if (!tool || !own) return step;
  let next = step;
  for (const [key, value] of values) {
    if (sameData(own[key], value)) continue;
    next = { ...next, ...editRequest(tool, next, `layer.${key}`, value) };
  }
  return next;
}

/** What has a color to fill with or draw its line with, for several of any kinds. */
export type Painting = 'fill' | 'line' | 'width';

const isLineOnly = (props: Props) => props.shape === 'line';

/** The value of a step that is its fill's color, its line's, or how wide that is: a text's are its letters'. */
export function paintingKey(step: Step, of: Painting): string | null {
  const props = propsOf(step);
  if (!props) return null;
  const text = step.toolId === TEXT_TOOL;
  const key = {
    fill: text || step.toolId === 'layer:fill' ? 'color' : 'fill',
    line: text ? 'outline' : 'stroke',
    width: text ? 'outlineWidth' : 'strokeWidth',
  }[of];
  if (!(key in props) || (of === 'fill' && isLineOnly(props))) return null;
  return key;
}

/** What several layers are filled or drawn with: the one they all have, or `mixed`; null when none has any. */
export function paintingOf(
  photo: PhotoDocument,
  ids: readonly string[],
  of: Painting,
): { value: unknown; mixed: boolean; count: number } | null {
  const all = photo.steps.flatMap((step) => {
    const key = ids.includes(step.id) ? paintingKey(step, of) : null;
    return key ? [propsOf(step)?.[key]] : [];
  });
  return all.length
    ? {
        value: all[0],
        mixed: all.some((value) => !sameData(value, all[0])),
        count: all.length,
      }
    : null;
}

/** Fills several layers with one color, or draws their lines with it or so wide: each that can be; one undo. */
export function paintLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  of: Painting,
  value: string | number,
  frame: Size,
): Edit | null {
  const wanted = new Set(ids);
  let steps = photo.steps.map((step) => {
    const key = wanted.has(step.id) ? paintingKey(step, of) : null;
    if (!key || (step.toolId === TEXT_TOOL && of === 'fill')) return step;
    return withValues(step, [
      [key, value],
      // A color it can be seen in: not under a gradient.
      ...(of === 'fill' && propsOf(step)?.fillStyle
        ? [['fillStyle', 'solid'] as [string, unknown]]
        : []),
    ]);
  });
  if (of === 'fill') {
    for (const { id, toolId } of photo.steps) {
      if (toolId !== TEXT_TOOL || !wanted.has(id)) continue;
      const color = String(value);
      const set = styleLetters({ ...photo, steps }, id, null, { color }, frame);
      if (set) steps = set.steps;
    }
  }
  if (steps.every((step, i) => step === photo.steps[i])) return null;
  return {
    label:
      of === 'fill'
        ? 'Fill color'
        : of === 'line'
          ? 'Line color'
          : 'Line width',
    steps,
    selection: photo.selection,
    key: `paint:${of}:${ids.join()}`,
    live: true,
    result: undefined,
  };
}
