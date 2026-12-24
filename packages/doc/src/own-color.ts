import type { PhotoDocument } from './document';
import { type Edit, toolName } from './edit';
import { editStepProp, insertStep } from './edits';
import { GRAY_TOOL, ownIndex, ownStep, POINT_COLOR_TOOL } from './own';

/*
 * The photo's own color, by the two things that are more than a value:
 * its Black & white, turned on and off, and the colors picked on it.
 */

/**
 * The photo in black and white, or back in color: its own Black & white,
 * added the first time and only hidden after, so what was set in it is
 * there the next time. What is selected stays. The result is its id.
 */
export function switchGray(
  photo: PhotoDocument,
  others: string[],
): Edit<string> | null {
  const step = ownStep(photo, GRAY_TOOL);
  if (!step) {
    const added = insertStep(
      { ...photo, selection: { kind: 'output' } },
      { toolId: GRAY_TOOL, index: ownIndex(photo, GRAY_TOOL), others },
    );
    return added && { ...added, selection: photo.selection };
  }
  return {
    label: `${step.enabled ? 'Hide' : 'Show'} ${toolName(GRAY_TOOL)}`,
    steps: photo.steps.map((each) =>
      each === step ? { ...each, enabled: !each.enabled } : each,
    ),
    selection: photo.selection,
    result: step.id,
  };
}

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
