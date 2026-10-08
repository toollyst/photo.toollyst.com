import type { FormValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { addLayer, type Edit, type PhotoDocument, settle } from '../src';

/** A photo with nothing done to it. */
export const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

/** The document an edit leaves, settled as the editor's store does. Throws when there is nothing to do. */
export function after<R>(photo: PhotoDocument, edit: Edit<R> | null) {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
}

/**
 * A manual layer (`layer:<kind>`) added with nothing selected, so it goes
 * on top on a layer of its own; `onSelected`, where the selection puts it.
 * The layer is named `name`, else for its tool. The document after, and
 * the new step's id.
 */
export function layered(
  photo: PhotoDocument,
  toolId: string,
  {
    values,
    name = getTool(toolId)?.name ?? toolId,
    onSelected = false,
  }: { values?: FormValues; name?: string; onSelected?: boolean } = {},
): { photo: PhotoDocument; id: string } {
  const from: PhotoDocument = onSelected
    ? photo
    : { ...photo, selection: { kind: 'output' } };
  const edit = addLayer(from, { toolId, values, name }, []);
  if (!edit) throw new Error('nothing to do');
  return { photo: settle(photo, edit), id: edit.result };
}

/** `layered`'s document alone. */
export const add = (...args: Parameters<typeof layered>) =>
  layered(...args).photo;

/** The tools of the photo's steps, in order. */
export const tools = (photo: PhotoDocument) =>
  photo.steps.map((step) => step.toolId);
