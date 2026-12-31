import type { FormValues } from '@photo/engine';

import type { PhotoDocument } from '../document';
import { type Edit, toolName } from '../edit';
import { editStepProp, insertStep } from '../edits';
import { isStepOn } from '../read';
import { GRAY_TOOL, ownIndex, ownStep, POINT_COLOR_TOOL } from './own';

/*
 * The photo's own layers that are more than their values: those turned on
 * and off by a button (Black & white, AI noise reduction), and the colors
 * picked on it.
 */

/**
 * The photo's own layer of a kind turned on or off by its button: added the
 * first time, with `values`, and only hidden after, so what was set in it
 * is there the next time. What is selected stays. The result is its id.
 */
export function switchOwn(
  photo: PhotoDocument,
  toolId: string,
  { others, values }: { others: string[]; values?: FormValues },
): Edit<string> | null {
  const step = ownStep(photo, toolId);
  if (!step) {
    const added = insertStep(
      { ...photo, selection: { kind: 'output' } },
      { toolId, index: ownIndex(photo, toolId), values, others },
    );
    return added && { ...added, selection: photo.selection };
  }
  return {
    label: `${step.enabled ? 'Hide' : 'Show'} ${toolName(toolId)}`,
    steps: photo.steps.map((each) =>
      each === step ? { ...each, enabled: !each.enabled } : each,
    ),
    selection: photo.selection,
    result: step.id,
  };
}

/**
 * Every layer of a kind that is on turned off, one undo: the way out of one
 * that takes long. What was set in them stays. Null when none is on.
 */
export function turnOffAll(photo: PhotoDocument, toolId: string): Edit | null {
  const on = photo.steps.filter(
    (step) => step.toolId === toolId && isStepOn(photo, step),
  );
  if (!on.length) return null;
  return {
    label: `Hide ${toolName(toolId)}`,
    steps: photo.steps.map((step) =>
      on.includes(step) ? { ...step, enabled: false } : step,
    ),
    selection: photo.selection,
    result: undefined,
  };
}

/** The photo in black and white, or back in color. */
export const switchGray = (photo: PhotoDocument, others: string[]) =>
  switchOwn(photo, GRAY_TOOL, { others });

/**
 * A color picked on the photo: `into` the Point color it is picked again
 * for, all it is set to kept, or a new one after those there are. What is
 * selected stays. The result is its id.
 */
export function pickPointColor(
  photo: PhotoDocument,
  color: string,
  { into, others }: { into?: string; others: string[] },
): Edit<string> | null {
  if (into === undefined) {
    const added = insertStep(
      { ...photo, selection: { kind: 'output' } },
      {
        toolId: POINT_COLOR_TOOL,
        index: ownIndex(photo, POINT_COLOR_TOOL),
        values: { color },
        others,
      },
    );
    return added && { ...added, selection: photo.selection };
  }
  const edit = editStepProp(photo, into, 'layer.color', color, {
    separate: true,
  });
  return edit && { ...edit, live: undefined, result: into };
}
