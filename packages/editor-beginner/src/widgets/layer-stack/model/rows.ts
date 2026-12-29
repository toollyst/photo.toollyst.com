import { showLayers } from '@photo/doc';
import {
  foldRows,
  type ListedLayer,
  type Photo,
  type Selection,
  selectOne,
  usePhotoStore,
  usePicked,
} from '@photo/editor';

import { type StackRow, selectedIds } from '../lib/stack-rows';

/** Hides or shows layers: all of them hidden while any shows. */
export const toggleShown = (photoId: string, ids: readonly string[]) =>
  usePhotoStore.getState().edit(photoId, (now) => showLayers(now, ids));

/** Picks a row: its layer, alone. */
export function chooseRow(photo: Photo, row: Pick<StackRow, 'select'>) {
  if (row.select) selectOne(photo.id, row.select);
}

/** What the list acts on from a row: all that is picked together when it is one of them, else it alone. */
export function actsOn(row: StackRow, picked: readonly string[] | null) {
  return picked && row.selected ? [...picked] : row.ids;
}

/** The row ⇧ goes on from, by photo: the last one pressed without it. */
const anchors = new Map<string, string>();
export const startFrom = (photoId: string, key: string) =>
  anchors.set(photoId, key);

const stepOf = ({ node }: ListedLayer): string[] =>
  node.gathers
    ? node.inside.flatMap(({ step }) => step?.id ?? [])
    : [node.step?.id ?? node.id];

const oneOf = (id: string, photo: Photo): Selection =>
  photo.groups[id]
    ? { kind: 'group', groupId: id }
    : { kind: 'step', stepId: id };

/** Picks these together; one of them alone is what is selected. */
function pickAll(photo: Photo, ids: string[]) {
  const [last] = ids.slice(-1);
  if (!last) return;
  if (ids.length === 1) return selectOne(photo.id, oneOf(last, photo));
  usePhotoStore.getState().select(photo.id, oneOf(last, photo));
  usePicked.getState().pick(photo.id, ids);
}

/** ⌘ with a row: it with what is picked, or no more. */
export function addRow(
  photo: Photo,
  row: StackRow,
  picked: readonly string[] | null,
) {
  if (!row.ids.length) return;
  startFrom(photo.id, row.key);
  const now = [...selectedIds(photo, picked)].filter(
    (id) => id !== 'source' && id !== 'output',
  );
  const { node } = row;
  const own = new Set([...row.ids, node?.id, node?.step?.id, node?.thing?.id]);
  const others = now.filter((id) => !own.has(id));
  pickAll(photo, row.selected ? others : [...others, ...row.ids]);
}

/** ⇧ with a row: all from the last one pressed to it. */
export function pickTo(
  photo: Photo,
  rows: readonly ListedLayer[],
  row: StackRow,
) {
  const to = rows.findIndex(({ node }) => node.id === row.key);
  if (to < 0) return;
  const ids = selectedIds(photo, null);
  const anchor = anchors.get(photo.id);
  const found = rows.findIndex(({ node }) => node.id === anchor);
  const from =
    found >= 0
      ? found
      : rows.findIndex(
          ({ node }) => ids.has(node.id) || ids.has(node.step?.id ?? ''),
        );
  const [first, last] = [
    Math.min(from < 0 ? to : from, to),
    Math.max(from, to),
  ];
  pickAll(photo, [...new Set(rows.slice(first, last + 1).flatMap(stepOf))]);
}

/** Picks all of these rows. */
export const pickRows = (photo: Photo, rows: readonly ListedLayer[]) =>
  pickAll(photo, [...new Set(rows.flatMap(stepOf))]);

/** Opens a row, or folds it; `all`: what is in it too. */
export const toggleRow = (photoId: string, row: StackRow, all: boolean) =>
  row.node && foldRows(photoId, [row.node], !!row.open, all);
