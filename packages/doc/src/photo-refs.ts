import { getLayerSpec, layerKindOf, layerSchema } from '@photo/engine';

import type { PhotoDocument, Step } from './document';

/*
 * The other photos a document's layers read (an image placed from another
 * photo, a collage's, a PDF's pages, a stack's …), hidden layers' too: what
 * a project file carries with it, and what it points at again once those
 * photos open under new ids.
 */

/** The settings of a step's layer that name other photos. */
function photoKeys(step: Step): string[] {
  const kind = layerKindOf(step.toolId);
  const spec = kind ? getLayerSpec(kind) : undefined;
  if (!spec) return [];
  return Object.entries(layerSchema(spec))
    .filter(([, prop]) => prop.type === 'photos')
    .map(([key]) => key);
}

const idsIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string' && !!id)
    : [];

/** Every other photo the steps read, hidden ones' too, once each. */
export const photosRead = (steps: readonly Step[]): string[] => [
  ...new Set(
    steps.flatMap((step) =>
      photoKeys(step).flatMap((key) => idsIn(step.values[key])),
    ),
  ),
];

/**
 * Layers that are nothing without the very photo they name: what Match
 * color takes its colors from, and what strokes were copied from.
 */
const HOLD: ReadonlySet<string> = new Set([
  'layer:match',
  'layer:clone',
  'layer:heal',
]);

/** The photos those layers read, hidden ones' too, once each: opened with the work, and kept while it is open. */
export const photosHeld = (steps: readonly Step[]): string[] =>
  photosRead(steps.filter(({ toolId }) => HOLD.has(toolId)));

/**
 * The step reading the photos `to` names in place of those it reads (by
 * id); the same step when none changes.
 */
export function retargetStep(
  step: Step,
  to: Readonly<Record<string, string>>,
): Step {
  let values = step.values;
  for (const key of photoKeys(step)) {
    const value = values[key];
    if (!Array.isArray(value) || !value.some((id) => id in to)) continue;
    values = {
      ...values,
      [key]: value.map((id) => (typeof id === 'string' && to[id]) || id),
    };
  }
  return values === step.values ? step : { ...step, values };
}

/**
 * The document with its layers reading the photos `to` names in place of
 * those they read (by id); the others as they were. The same document when
 * none changes.
 */
export function retargetPhotos(
  document: PhotoDocument,
  to: Readonly<Record<string, string>>,
): PhotoDocument {
  let changed = false;
  const steps = document.steps.map((step) => {
    const next = retargetStep(step, to);
    if (next !== step) changed = true;
    return next;
  });
  return changed ? { ...document, steps } : document;
}

/**
 * `value` (a document, its snapshots) naming the assets `to` names in place
 * of those it names, wherever it holds them (a layer's pixels, a font file,
 * a selection's, a style's picture). An asset's id is a random UUID, so a
 * string equal to one is that asset. The same value when none changes.
 */
export function retargetAssets<T>(
  value: T,
  to: Readonly<Record<string, string>>,
): T {
  const walk = (each: unknown): unknown => {
    if (typeof each === 'string')
      return Object.hasOwn(to, each) ? to[each] : each;
    if (Array.isArray(each)) {
      const next = each.map(walk);
      return next.some((item, i) => item !== each[i]) ? next : each;
    }
    if (each && typeof each === 'object' && !(each instanceof Blob)) {
      let changed = false;
      const next: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(each)) {
        next[key] = walk(item);
        if (next[key] !== item) changed = true;
      }
      return changed ? next : each;
    }
    return each;
  };
  return walk(value) as T;
}
