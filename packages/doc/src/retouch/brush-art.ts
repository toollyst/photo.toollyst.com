import { designsOf } from '@photo/engine';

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
 * Gives a layer what it draws other layers by (`set`, its props), and hides
 * those it draws now where they were: they are on it now. The ones it let
 * go of show again. One undo.
 */
function laid(
  photo: PhotoDocument,
  stepId: string,
  set: [prop: string, value: string],
  was: readonly string[],
  now: readonly string[],
): Edit | null {
  const show = (doc: PhotoDocument, group: string, shown: boolean) => {
    const found = doc.groups[group];
    return found?.board && found.enabled !== shown
      ? toggleGroup(doc, group)
      : null;
  };
  const each = (ids: readonly string[], but: readonly string[]) =>
    [...new Set(ids)].filter((id) => id && !but.includes(id));
  const edit = chained(photo, [
    (doc) => editStepProps(doc, stepId, [[`layer.${set[0]}`, set[1]]]),
    ...each(was, now).map((id) => (doc: PhotoDocument) => show(doc, id, true)),
    ...each(now, was).map((id) => (doc: PhotoDocument) => show(doc, id, false)),
  ]);
  return edit && { ...edit, selection: photo.selection };
}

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
  const was = BRUSH_ART.map((each) => String(step.values[each] ?? ''));
  const now = BRUSH_ART.map((each, i) => (each === key ? (id ?? '') : was[i]));
  if (String(step.values[key] ?? '') === (id ?? '')) return null;
  const edit = laid(photo, stepId, [key, id ?? ''], was, now);
  return (
    edit && { ...edit, label: id ? 'Put on the line' : 'Take off the line' }
  );
}

/**
 * Makes a graph's columns of layers (Illustrator's Graph Column design):
 * `ids`, one for all its series, or one for each (empty: a plain column).
 * They hide where they were; those it no longer draws show again. One undo.
 */
export function layGraphDesign(
  photo: PhotoDocument,
  stepId: string,
  ids: readonly string[],
): Edit | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (step?.toolId !== 'layer:graph') return null;
  const was = designsOf(step.values.design);
  const text = ids.some((id) => id) ? ids.join(';') : '';
  if (String(step.values.design ?? '') === text) return null;
  const edit = laid(photo, stepId, ['design', text], was, ids);
  return (
    edit && {
      ...edit,
      label: text ? 'Fill columns with a picture' : 'Plain columns',
    }
  );
}
