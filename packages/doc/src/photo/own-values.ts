import { defaultValues, sameData } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps } from '../edits';
import { RAW_TOOL } from '../read';
import { ownValues } from '../reset';
import { stepLayers } from '../step-layers';
import { heldOwn, isSwitched, ownStep, ownStepsOf } from './own';

/*
 * The photo's own values, as its develop panel has them: read where each
 * is, and several put back at once, on as many layers as they are, as one
 * undo.
 */

/** One value of the photo's own layer of a kind. */
export type OwnValue = { toolId: string; key: string; value: unknown };

/** The value the photo's own layer of a kind has; undefined while there is none. */
export const ownValue = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  toolId: string,
  key: string,
): unknown => {
  const step = ownStep(photo, toolId);
  return step && stepLayers(step)?.[0].props[key];
};

/**
 * Sets values the photo's own layers have, each layer's at once; those of
 * a kind it has no layer of, and those that are so already, are left out.
 */
function withOwnValues(
  photo: PhotoDocument,
  values: readonly OwnValue[],
): PhotoDocument {
  let now = photo;
  for (const toolId of new Set(values.map((each) => each.toolId))) {
    const step = ownStep(now, toolId);
    const edits = values
      .filter((each) => each.toolId === toolId)
      .filter(({ key, value }) => !sameData(ownValue(now, toolId, key), value))
      .map(({ key, value }): [string, unknown] => [`layer.${key}`, value]);
    const made = step && editStepProps(now, step.id, edits);
    if (made) now = { ...now, steps: made.steps };
  }
  return now;
}

const reset = (photo: PhotoDocument, steps: Step[]): Edit | null =>
  steps === photo.steps
    ? null
    : { label: 'Reset', steps, selection: photo.selection, result: undefined };

/**
 * Puts values of the photo's own layers back to the starts given, as one
 * undo of its own; the layers stay. Null when they all are there.
 */
export const resetOwnValues = (
  photo: PhotoDocument,
  values: readonly OwnValue[],
): Edit | null => reset(photo, withOwnValues(photo, values).steps);

/**
 * The photo's own layers of these values back as if never touched, one
 * undo: each goes (every picked color), but Camera RAW, whose camera data the photo is drawn
 * from, and one with another of its kind over it, which would become the
 * photo's: those stay with their values at the start.
 */
export function startOver(
  photo: PhotoDocument,
  values: readonly OwnValue[],
): Edit | null {
  let now = photo;
  for (const toolId of new Set(values.map((each) => each.toolId))) {
    const own = ownStepsOf(now, toolId);
    if (!own.length) continue;
    const without = now.steps.filter((each) => !own.includes(each));
    if (toolId !== RAW_TOOL && !ownStep({ ...now, steps: without }, toolId)) {
      now = { ...now, steps: without };
      continue;
    }
    const given = values.filter((each) => each.toolId === toolId);
    const tool = getTool(toolId);
    const defaults = tool ? defaultValues(tool) : {};
    const rest =
      toolId === RAW_TOOL
        ? []
        : ownValues(toolId)
            .filter((key) => !given.some((each) => each.key === key))
            .map((key) => ({ toolId, key, value: defaults[key] }));
    now = withOwnValues(now, [...given, ...rest]);
  }
  const edit = reset(photo, now.steps);
  if (!edit) return null;
  const { selection } = photo;
  const gone =
    selection.kind === 'step' &&
    !edit.steps.some((step) => step.id === selection.stepId);
  return gone ? { ...edit, selection: { kind: 'source' } } : edit;
}

/**
 * Shows and unlocks the photo's own layers of `toolIds`, one undo; null
 * when nothing held one. One that is off by its own button stays off.
 */
export function releaseOwn(
  photo: PhotoDocument,
  toolIds: readonly string[],
): Edit | null {
  const held = new Set(heldOwn(photo, toolIds).map(({ stepId }) => stepId));
  if (!held.size) return null;
  return {
    label: 'Turn back on',
    steps: photo.steps.map((step) => {
      if (!held.has(step.id)) return step;
      const { locked: _locked, ...rest } = step;
      return isSwitched(step.toolId) ? rest : { ...rest, enabled: true };
    }),
    selection: photo.selection,
    result: undefined,
  };
}
