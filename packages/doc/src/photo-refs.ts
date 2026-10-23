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
    let values = step.values;
    for (const key of photoKeys(step)) {
      const value = values[key];
      if (!Array.isArray(value) || !value.some((id) => id in to)) continue;
      values = {
        ...values,
        [key]: value.map((id) => (typeof id === 'string' && to[id]) || id),
      };
    }
    if (values === step.values) return step;
    changed = true;
    return { ...step, values };
  });
  return changed ? { ...document, steps } : document;
}
