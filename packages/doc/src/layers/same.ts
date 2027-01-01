import {
  layerKindOf,
  materialize,
  NOISE_FILL_KEYS,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { BOARD_TOOL, isStepLocked, isStepOn } from '../read';
import { outlineOf } from '../vector/paths';
import { INSTANCE_TOOL } from './instance';

/*
 * Illustrator's Select › Same, and Global Edit (the same shape, any size):
 * the things on a photo alike in one way. A reading only; the editor picks
 * them, and an edit of them all is any edit of several.
 */

/** What makes them the same, as Illustrator's Select › Same names it. */
export const SAME_BY = [
  'fill',
  'stroke',
  'stroke-weight',
  'fill-stroke',
  'opacity',
  'blend',
  'appearance',
  'graphic-style',
  'kind',
  'shape',
  'instance',
  'font',
  'font-size',
] as const;
export type SameBy = (typeof SAME_BY)[number];

/** A step's settings, every one, defaults filled in. */
function propsOf(step: Step): Record<string, unknown> | null {
  const tool = getTool(step.toolId);
  const [layer] = tool ? materialize(tool, step) : [];
  return (layer?.props as Record<string, unknown> | undefined) ?? null;
}

const FILL_KEYS = [
  'fillStyle',
  'fill',
  'fillEnd',
  'fillStops',
  'fillBetween',
  ...NOISE_FILL_KEYS,
];

/** A step's fill: a text's color, or a shape's or path's fill. */
function fillOf(step: Step, props: Record<string, unknown>) {
  if (step.toolId === 'layer:text') return props.color;
  if (!('fill' in props) || props.shape === 'line') return undefined;
  return props.fillStyle === 'solid' || props.fillStyle === undefined
    ? props.fill
    : FILL_KEYS.map((key) => props[key]);
}

/** A step's stroke color, none when it has no stroke. */
function strokeOf(step: Step, props: Record<string, unknown>) {
  const text = step.toolId === 'layer:text';
  const width = Number(text ? props.outlineWidth : props.strokeWidth);
  if (!(width > 0)) return undefined;
  return text ? props.outline : props.stroke;
}

/** A step's stroke weight, none when it has no stroke. */
function weightOf(step: Step, props: Record<string, unknown>) {
  const width = Number(
    step.toolId === 'layer:text' ? props.outlineWidth : props.strokeWidth,
  );
  return width > 0 ? width : undefined;
}

const UNIT = { width: 1, height: 1 };

/** The key a step has for `by`; undefined when it has none (then nothing is the same as it). */
function keyOf(step: Step, by: SameBy): unknown {
  const props = propsOf(step);
  if (!props) return undefined;
  switch (by) {
    case 'fill':
      return fillOf(step, props);
    case 'stroke':
      return strokeOf(step, props);
    case 'stroke-weight':
      return weightOf(step, props);
    case 'fill-stroke': {
      const fill = fillOf(step, props);
      const stroke = strokeOf(step, props);
      return fill === undefined && stroke === undefined
        ? undefined
        : [fill ?? null, stroke ?? null, weightOf(step, props) ?? null];
    }
    case 'opacity':
      return props.opacity;
    case 'blend':
      return props.blend;
    case 'appearance':
      return [
        fillOf(step, props) ?? null,
        strokeOf(step, props) ?? null,
        weightOf(step, props) ?? null,
        props.opacity,
        props.blend,
        props.appearance ?? null,
        props.effects ?? null,
      ];
    case 'graphic-style':
      return step.graphicStyle;
    case 'kind':
      return layerKindOf(step.toolId) ?? undefined;
    case 'shape': {
      // The outline in its box: the same at any size, as Global Edit finds it.
      const outline = outlineOf(step, UNIT);
      return outline ? [step.toolId, outline.path] : undefined;
    }
    case 'instance':
      return step.toolId === INSTANCE_TOOL ? props.of : undefined;
    case 'font':
      return step.toolId === 'layer:text'
        ? [props.font, props.mix ?? '', props.weight, props.italic === true]
        : undefined;
    case 'font-size':
      return step.toolId === 'layer:text' ? props.size : undefined;
  }
}

/**
 * Illustrator's Select › Same: the shown, unlocked things on the photo
 * that are like the step `id` by `by`, it among them, bottom first. Empty
 * when it has nothing to be alike in (a shape without a stroke for
 * `stroke`, a shape for `font`).
 */
export function sameAs(photo: PhotoDocument, id: string, by: SameBy): string[] {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) return [];
  const key = keyOf(step, by);
  if (key === undefined) return [];
  const wanted = stableStringify(key);
  return photo.steps
    .filter(
      (each) =>
        each.toolId !== BOARD_TOOL &&
        (each.id === id ||
          (isStepOn(photo, each) &&
            !isStepLocked(photo, each) &&
            stableStringify(keyOf(each, by) ?? null) === wanted)),
    )
    .map((each) => each.id);
}
