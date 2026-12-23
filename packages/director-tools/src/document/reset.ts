// Settings put back to their layer's defaults by name, as the form's
// resets do for a person: doc's `resetStepValues`, with why when a name
// has no default to go back to.

import {
  boxResets,
  changedValues,
  type Edit,
  isResettable,
  ownValues,
  type PhotoDocument,
  resetStepValues,
  type Step,
} from '@photo/doc';
import { type AnyTool, fieldSpec, type Size } from '@photo/engine';
import { z } from 'zod';

export const Reset = z
  .union([z.literal('all'), z.array(z.string().min(1)).min(1)])
  .nullable()
  .default(null)
  .describe(
    'Fields to put back to their defaults first, by name, or "all" the layer’s own (never its box, blend, area, mask or style, nor what was made: text, strokes, pictures).',
  );

/** The edit that puts `reset` of a step back, and what to say of its box. Throws when a name cannot go back. */
export function resetEdit(
  photo: PhotoDocument,
  step: Step,
  tool: AnyTool,
  reset: 'all' | string[],
  frame?: Size,
): { edit: Edit | null; note?: string } {
  if (reset === 'all') {
    return {
      edit: resetStepValues(
        photo,
        step.id,
        { within: ownValues(tool.id) },
        frame,
      ),
    };
  }
  const problems: string[] = [];
  let note: string | undefined;
  for (const key of reset) {
    if (!Object.hasOwn(tool.fields, key)) {
      problems.push(`- ${key}: ${tool.name} has no such field.`);
    } else if (!isResettable(tool.id, key)) {
      problems.push(
        `- ${key}: what was made or chosen, or what the layer is, has no default to go back to; set it in values.`,
      );
    } else if (
      fieldSpec(tool, key).type === 'transform' &&
      boxResets(photo, step) === 'turn'
    ) {
      if (changedValues(photo, step).get(key) === 'turn') {
        note = `${key}: turned back only; its place and size are where what it holds was made, so they stay.`;
      } else {
        problems.push(
          `- ${key}: its place and size are where what it holds was made, so only a turn goes back, and it is not turned.`,
        );
      }
    }
  }
  if (problems.length) {
    throw new Error(
      `These can’t be reset (help("${tool.id}") shows the fields and defaults):\n${problems.join('\n')}`,
    );
  }
  return {
    edit: resetStepValues(photo, step.id, { keys: reset }, frame),
    note,
  };
}
