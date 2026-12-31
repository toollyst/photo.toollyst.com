import type { Size } from '@photo/engine';
import { settleOn } from '../canvas/reframe';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { runsModel } from '../jobs';
import { type OwnValue, resetOwnValues, startOver } from '../photo/own-values';
import { changeSky, type SkyValues } from '../photo/sky-in';
import { groupChain, ownStepOf } from '../read';
import { resetStepValues } from '../reset';

/*
 * Values put back to where they start, by a button, and the photo without
 * them, looked at while their name is held down: one function says what is
 * put back, so what is seen is what the button would make.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** What is put back to where it starts. */
export type Reset =
  /** Values of the photo's own layers; `over`: their layers go with them (`startOver`). */
  | { values: readonly OwnValue[]; over?: boolean }
  /** Settings of one layer (`resetStepValues`). */
  | { stepId: string; what: Parameters<typeof resetStepValues>[2] }
  /** Values of a sky that was put in, by its group: where each starts. */
  | { sky: string; values: Partial<SkyValues> };

/** The edit a reset button makes; null when all of it is where it starts. */
export function resetEdit(
  photo: PhotoDocument,
  reset: Reset,
  frame?: Size,
): Edit | null {
  if ('stepId' in reset) {
    return resetStepValues(photo, reset.stepId, reset.what, frame);
  }
  if ('sky' in reset) return changeSky(photo, reset.sky, reset.values);
  return (reset.over ? startOver : resetOwnValues)(photo, reset.values);
}

/**
 * The first step that would run a model again (or work of seconds) for what
 * `after` changes under it, or on the layer it masks; null when none would.
 * Not the changed step itself: what its own model looks at is the same.
 */
export function modelOver(before: Steps, after: Steps): Step | null {
  const at = after.steps.findIndex((step, i) => step !== before.steps[i]);
  if (at < 0) return null;
  const layers = groupChain(after.groups, after.steps[at].groupId).flatMap(
    (id) => ownStepOf(after, id) ?? [],
  );
  return (
    [...layers, ...after.steps.slice(at + 1)].find((step) =>
      runsModel(after, step),
    ) ?? null
  );
}

/** The photo as it would be without what a reset puts back; or the layer over it whose model would have to look again; null when nothing of it is set. */
export function pictureWithout(
  photo: PhotoDocument,
  reset: Reset,
  { source, frame }: { source: Size; frame?: Size },
): { document: Steps } | { model: Step } | null {
  const edit = resetEdit(photo, reset, frame);
  if (!edit) return null;
  const { steps, groups } = settleOn(photo, edit, source);
  const document = { steps, groups };
  const model = modelOver(photo, document);
  return model ? { model } : { document };
}
