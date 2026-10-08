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

/**
 * A face's kept points (`facePoints`) for a face centred at `x`, `y` (0–1),
 * `size` wide: an oval outline, two eyes, lips, a nose, brows and nostrils, as a
 * model finds them.
 */
export function faceAt(x: number, y: number, size = 0.3): number[] {
  const ring = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    count: number,
    start: number,
  ) =>
    Array.from({ length: count }, (_, i) => {
      const t = start + (i / count) * Math.PI * 2;
      return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry];
    }).flat();
  const a = size / 2;
  return [
    ...ring(x, y, a, a * 1.3, 36, -Math.PI / 2),
    ...ring(x - a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.4, a * 0.2, a * 0.08, 16, 0),
    ...ring(x, y + a * 0.65, a * 0.33, a * 0.1, 20, Math.PI),
    x,
    y + a * 0.15,
    ...ring(x - a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, Math.PI),
    ...ring(x + a * 0.4, y - a * 0.6, a * 0.24, a * 0.05, 10, 0),
    ...ring(x, y + a * 0.25, a * 0.12, a * 0.05, 8, Math.PI),
  ].map((n) => Math.round(n * 10000) / 10000);
}
