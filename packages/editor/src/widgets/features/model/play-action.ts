import { playAction } from '@photo/doc';

import { savedAction } from '../../../features/actions';
import { editWorks } from '../../../features/works';

/**
 * Photoshop's Batch: a kept action (by id or name) played on many photos,
 * open ones as an edit each (one undo), works in Recent that aren't open
 * changed at once (no undo). What played on each, and the ids that are no
 * photo.
 */
export async function playActionOn(idOrName: string, ids: readonly string[]) {
  const action = await savedAction(idOrName);
  if (!action) throw new Error(`There is no action ${idOrName}.`);
  return editWorks(ids, (document) => playAction(document, action));
}
