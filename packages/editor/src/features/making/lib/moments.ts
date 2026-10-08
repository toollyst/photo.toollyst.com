import type { Making } from '@photo/engine-director';

/**
 * The moment a layer came in: the first whose document has the step, or one
 * of the group's steps. -1 when no moment has it.
 */
export function momentOf(
  making: Making,
  target: { stepId?: string; groupId?: string },
) {
  return making.steps.findIndex(({ document }) =>
    target.stepId
      ? document.steps.some((step) => step.id === target.stepId)
      : !!target.groupId && !!document.groups[target.groupId],
  );
}
