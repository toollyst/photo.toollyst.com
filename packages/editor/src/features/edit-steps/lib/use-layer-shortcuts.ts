import {
  chained,
  duplicateLayers,
  type Edit,
  groupIntoBoard,
  isLayerLocked,
  type LayerNode,
  listedAs,
  lockLayers,
  moveLayersBy,
  nextLayerName,
  removeLayers,
  type Selection,
  ungroup,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import { useEffect } from 'react';

import { type Photo, usePhotoStore } from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { type KeyCommand, keyCommand } from '../../../shared/keymap';
import { isTypingTarget } from '../../../shared/lib/keyboard';
import { listedRows, openedRuns } from '../model/layer-list';
import { pickedOn, selectOne, usePicked } from '../model/picked';
import { bakeLayers, mergeLayers } from './bake-layers';

export type LayerAction =
  | 'delete'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'up'
  | 'down'
  | 'select-up'
  | 'select-down'
  | 'lock'
  | 'merge'
  | 'stamp';

/**
 * Each action's command in the keymap, with Photoshop's keys by default; a
 * menu shows its key with `useKeyLabels()(LAYER_KEYS.up.id)`.
 */
export const LAYER_KEYS: Record<LayerAction, KeyCommand> = {
  delete: {
    id: 'layer.delete',
    what: msg('Delete'),
    keys: ['backspace', 'delete'],
  },
  duplicate: { id: 'layer.duplicate', what: msg('Duplicate'), keys: ['mod+j'] },
  group: {
    id: 'layer.group',
    what: msg('Group layers'),
    keys: ['mod+g'],
  },
  ungroup: {
    id: 'layer.ungroup',
    what: msg('Ungroup layers'),
    keys: ['shift+mod+g'],
  },
  up: { id: 'layer.up', what: msg('Bring forward'), keys: ['mod+]'] },
  down: { id: 'layer.down', what: msg('Send backward'), keys: ['mod+['] },
  'select-up': {
    id: 'layer.select-up',
    what: msg('Select the layer above'),
    keys: ['alt+]'],
  },
  'select-down': {
    id: 'layer.select-down',
    what: msg('Select the layer below'),
    keys: ['alt+['],
  },
  lock: { id: 'layer.lock', what: msg('Lock'), keys: ['/'] },
  merge: { id: 'layer.merge', what: msg('Merge'), keys: ['mod+e'] },
  stamp: {
    id: 'layer.stamp',
    what: msg('Stamp visible'),
    keys: ['alt+shift+mod+e'],
  },
};

/** The action of each command. */
const ACTION_OF = new Map(
  (Object.entries(LAYER_KEYS) as [LayerAction, KeyCommand][]).map(
    ([action, command]) => [command.id, action],
  ),
);

/** The layers an action is for: those picked together, else the one selected. */
export function selectedLayerIds(photo: Photo): string[] {
  const { selection } = photo;
  return (
    pickedOn(photo.id) ??
    (selection.kind === 'step'
      ? [selection.stepId]
      : selection.kind === 'group'
        ? [selection.groupId]
        : [])
  );
}

const nodeSelects = ({ step, group }: LayerNode): Selection | null =>
  step
    ? { kind: 'step', stepId: step.id }
    : group
      ? { kind: 'group', groupId: group.id }
      : null;

/** The next row up (1) or down (-1) of the list from what is selected, as it is folded now. */
function nextRow(photo: Photo, by: 1 | -1): Selection {
  const rows = [
    ...listedRows(photo, openedRuns(photo.id)).flatMap(
      ({ node }) => nodeSelects(node) ?? [],
    ),
    { kind: 'source' } as const,
  ];
  const [id] = selectedLayerIds(photo).slice(-1);
  const at =
    photo.selection.kind === 'source'
      ? rows.length - 1
      : id
        ? rows.findIndex(
            (row) =>
              (row.kind === 'step' &&
                (row.stepId === id ||
                  listedAs(photo, row.stepId) === listedAs(photo, id))) ||
              (row.kind === 'group' && row.groupId === id),
          )
        : -1;
  // Nothing selected is over them all.
  return rows[at - by] ?? (by > 0 ? { kind: 'output' } : { kind: 'source' });
}

/** Says that nothing was done, for the layers are locked; whether they are. */
function refusedLocked(photo: Photo, ids: readonly string[]): boolean {
  if (!ids.length || !ids.every((id) => isLayerLocked(photo, id))) return false;
  toast.add({ type: 'info', title: translate('The layer is locked.') });
  return true;
}

/**
 * Runs a layer action on what is selected on the photo, several layers
 * picked together as one, one undo. Returns false when it does not apply
 * (nothing selected, nothing to ungroup…), so a key can pass.
 */
export function runLayerAction(photoId: string, action: LayerAction): boolean {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) return false;
  if (action === 'select-up' || action === 'select-down') {
    selectOne(photoId, nextRow(photo, action === 'select-up' ? 1 : -1));
    return true;
  }
  if (action === 'stamp') {
    void bakeLayers(photoId, { kind: 'stamp' });
    return true;
  }
  const ids = selectedLayerIds(photo);
  if (!ids.length) return false;
  const edit = (make: (now: Photo) => Edit<unknown> | null) =>
    store.edit(photoId, make);
  switch (action) {
    case 'delete':
      if (refusedLocked(photo, ids)) return true;
      edit((now) => removeLayers(now, ids));
      usePicked.getState().clear();
      return true;
    case 'duplicate': {
      const made = store.edit(photoId, (now) => duplicateLayers(now, ids));
      if (made && made.length > 1) usePicked.getState().pick(photoId, made);
      else usePicked.getState().clear();
      return true;
    }
    case 'group':
      edit((now) =>
        groupIntoBoard(
          now,
          ids.map((id) => listedAs(now, id)),
          nextLayerName(now),
        ),
      );
      usePicked.getState().clear();
      return true;
    case 'ungroup': {
      const groups = [
        ...new Set(
          ids.flatMap((id) => {
            const listed = listedAs(photo, id);
            const step = photo.steps.find((each) => each.id === id);
            return photo.groups[listed] ? [listed] : (step?.groupId ?? []);
          }),
        ),
      ];
      if (!groups.length) return false;
      edit((now) =>
        chained(
          now,
          groups.map((id) => (at) => ungroup(at, id)),
        ),
      );
      usePicked.getState().clear();
      return true;
    }
    case 'up':
    case 'down':
      edit((now) => moveLayersBy(now, ids, action === 'up' ? 1 : -1));
      return true;
    case 'lock':
      edit((now) => lockLayers(now, ids));
      return true;
    case 'merge':
      if (!refusedLocked(photo, ids)) void mergeLayers(photoId, ids);
      return true;
  }
}

/** The action a key press asks for, if any. */
function actionOf(event: KeyboardEvent): LayerAction | null {
  const id = keyCommand(event);
  return (id && ACTION_OF.get(id)) || null;
}

/**
 * The layer keys, on the selected layer; Photoshop's unless the person
 * bound them again: Delete removes it, ⌘J duplicates it, ⌘G puts it on a
 * layer of its own and ⇧⌘G ungroups, ⌘] and ⌘[ move it up and down, ⌥]
 * and ⌥[ select the layer above and below, / locks it, ⌘E merges and
 * ⌥⇧⌘E puts all that shows on a new layer.
 */
export function useLayerShortcuts(photoId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      if (usePhotoStore.getState().activeId !== photoId) return;
      const action = actionOf(event);
      if (action && runLayerAction(photoId, action)) event.preventDefault();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [photoId, enabled]);
}
