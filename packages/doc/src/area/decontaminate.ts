// Photoshop's Decontaminate Colors (Select and Mask) on a layer: the mask
// value that takes the colors along its soft edge from those fully inside.

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL } from '../read';

/**
 * Sets how much the layer `id` (a step, or a layer's group id for its own
 * step) decontaminates the colors along its mask's soft edge, 0–100. One
 * undo (a slider dragged is one too); null when it has no mask or is so.
 */
export function decontaminateColors(
  photo: PhotoDocument,
  id: string,
  amount: number,
): Edit<string> | null {
  const step = photo.steps.find(
    (each) =>
      each.id === id || (each.groupId === id && each.toolId === BOARD_TOOL),
  );
  if (!step) return null;
  const mask = step.values.mask;
  if (typeof mask !== 'string' || mask === 'none') return null;
  const value = Math.round(Math.max(0, Math.min(100, amount)));
  if ((Number(step.values.maskDecontaminate) || 0) === value) return null;
  return {
    label: 'Decontaminate colors',
    steps: photo.steps.map((each) =>
      each.id === step.id
        ? { ...each, values: { ...each.values, maskDecontaminate: value } }
        : each,
    ),
    selection: photo.selection,
    key: `decontaminate:${step.id}`,
    result: step.id,
  };
}
