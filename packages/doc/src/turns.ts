import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { editStepProps, insertStep } from './edits';
import { ownStep } from './own-steps';
import { TURN_TOOL } from './photo-side';
import { type TurnBy, turnedBy, turnOf } from './turn';

/** What undo calls each. */
const LABELS: Record<TurnBy, string> = {
  left: 'Rotate left',
  right: 'Rotate right',
  'flip-horizontal': 'Flip horizontally',
  'flip-vertical': 'Flip vertically',
};

/**
 * Turns or mirrors the photo as it is seen (`turnedBy`), as one edit: its
 * own Rotate and flip, added when it has none, shown when it was hidden.
 * What is selected stays so.
 */
export function turnPhoto(
  photo: PhotoDocument,
  by: TurnBy,
  others: string[] = [],
): Edit<string> | null {
  const label = LABELS[by];
  const { selection } = photo;
  const next = turnedBy(turnOf(photo), by);
  const own = ownStep(photo, TURN_TOOL);
  if (!own) {
    const added = insertStep(photo, {
      toolId: TURN_TOOL,
      index: 0,
      values: next,
      others,
    });
    return added && { ...added, label, selection };
  }
  const set = editStepProps(
    photo,
    own.id,
    Object.entries(next).map(([key, value]) => [`layer.${key}`, value]),
  );
  // Hidden with these values already: showing it is the turn.
  const steps = (set?.steps ?? photo.steps).map((step) =>
    step.id === own.id && !step.enabled ? { ...step, enabled: true } : step,
  );
  return { label, steps, selection, result: own.id };
}
