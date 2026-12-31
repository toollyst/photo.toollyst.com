// A picture put on the photo is a picture of its own: its edges, its
// shading and its cloth are what it came with, not something the layers did
// to the photo (docs/build/items/A-10.md). So it is judged by how it was
// when it was put there, before it was fitted: told off the photo with those
// pictures alone on it.

import {
  BOARD_TOOL,
  groupChain,
  maskNow,
  type PhotoDocument,
  type Step,
} from '@photo/doc';
import { getLayerSpec, layerKindOf } from '@photo/engine';

/**
 * The photo (`before`: without its layers) with the pictures put on it and
 * nothing else; null when none is. One with a mask is not one of them: what
 * it covers was cut to the photo's own shapes, as a new sky's is, and that
 * is judged by the photo.
 */
export function laidPictures(
  document: PhotoDocument,
  before: PhotoDocument,
): PhotoDocument | null {
  const isOpen = (id: string) => {
    const mask = maskNow(document, id);
    return !mask || (mask !== 'brightness' && (mask.off || mask.is === 'none'));
  };
  const isLaid = (step: Step) =>
    step.enabled !== false &&
    !!step.groupId &&
    !!getLayerSpec(layerKindOf(step.toolId) ?? '')?.picture &&
    isOpen(step.id) &&
    groupChain(document.groups, step.groupId).every(isOpen);
  const laid = document.steps.filter(isLaid);
  if (!laid.length) return null;
  const kept = new Set<Step>(laid);
  const groups = new Set(
    laid.flatMap(({ groupId }) => groupChain(document.groups, groupId)),
  );
  for (const step of document.steps) {
    if (step.toolId === BOARD_TOOL && groups.has(step.groupId ?? '')) {
      kept.add(step);
    }
  }
  return {
    ...before,
    steps: document.steps.map((step, i) =>
      kept.has(step) ? step : before.steps[i],
    ),
  };
}
