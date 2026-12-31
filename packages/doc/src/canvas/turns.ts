import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { TURN_TOOL } from '../photo/photo-side';
import { setCanvasStep } from './crop';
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
  const next = turnedBy(turnOf(photo), by);
  return setCanvasStep(photo, TURN_TOOL, next, label, others);
}
