import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { editStepProps, toggleGroup } from '../edits';

/** What an outline's brush draws layers as: its artwork, and a pattern's other tiles. */
export const BRUSH_ART = [
  'brushArt',
  'brushStartTile',
  'brushEndTile',
  'brushOuterCorner',
  'brushInnerCorner',
] as const;
export type BrushArtKey = (typeof BRUSH_ART)[number];

/**
 * Gives an outline's brush a layer (`id`, a board's) to draw, and hides it
 * where it was: it is on the line now. Null takes it off, and shows it
 * again. One undo.
 */
export function layBrushArt(
  photo: PhotoDocument,
  stepId: string,
  key: BrushArtKey,
  id: string | null,
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step) return null;
  const was = String(step.values[key] ?? '');
  if (was === (id ?? '')) return null;
  const others = BRUSH_ART.filter((each) => each !== key).map((each) =>
    String(step.values[each] ?? ''),
  );
  const show = (now: PhotoDocument, group: string, shown: boolean) => {
    const found = now.groups[group];
    return found?.board && found.enabled !== shown && !others.includes(group)
      ? toggleGroup(now, group)
      : null;
  };
  const edit = chained(photo, [
    (now) => editStepProps(now, stepId, [[`layer.${key}`, id ?? '']]),
    (now) => (was ? show(now, was, true) : null),
    (now) => (id ? show(now, id, false) : null),
  ]);
  return (
    edit && {
      ...edit,
      label: id ? 'Put on the line' : 'Take off the line',
      selection: photo.selection,
    }
  );
}
