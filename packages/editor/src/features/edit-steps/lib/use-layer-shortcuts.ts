import { correctedAs } from '@photo/doc';
import { useEffect } from 'react';

import { BOARD_TOOL, type Photo, usePhotoStore } from '../../../entities/photo';
import { msg } from '../../../shared/i18n';
import { type KeyCommand, keyCommand } from '../../../shared/keymap';
import { isTypingTarget } from '../../../shared/lib/keyboard';

import { pickedOn, selectOne, usePicked } from '../model/picked';

/** `Layer 3` for a photo with two layers already. */
const nextLayerName = (photo: Photo) =>
  `Layer ${Object.values(photo.groups).filter((group) => group.board).length + 1}`;

export type LayerAction =
  | 'delete'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'up'
  | 'down'
  | 'select-up'
  | 'select-down'
  | 'lock';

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
    what: msg('Put on a layer of its own'),
    keys: ['mod+g'],
  },
  ungroup: {
    id: 'layer.ungroup',
    what: msg('Take apart'),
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
};

/** The action of each command. */
const ACTION_OF = new Map(
  (Object.entries(LAYER_KEYS) as [LayerAction, KeyCommand][]).map(
    ([action, command]) => [command.id, action],
  ),
);

/** What is selected, as the layer keys see it. */
function selected(photo: Photo) {
  const { selection } = photo;
  const index =
    selection.kind === 'step'
      ? photo.steps.findIndex((step) => step.id === selection.stepId)
      : -1;
  const step = photo.steps[index];
  // A layer's own step stands for the layer: actions take the whole group.
  // So does a thing for what corrects it alone.
  const groupId =
    selection.kind === 'group'
      ? selection.groupId
      : step?.toolId === BOARD_TOOL
        ? step.groupId
        : ((step && correctedAs(photo, step)) ?? undefined);
  return { selection, index, step, groupId };
}

/**
 * Runs a layer action on the photo's selection. Returns false when it does
 * not apply (nothing selected, nothing to ungroup…), so a key can pass.
 */
export function runLayerAction(photoId: string, action: LayerAction): boolean {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) return false;
  const { selection, index, step, groupId } = selected(photo);
  // Several picked with ⇧- or ⌘-click: they go together.
  const picked = pickedOn(photoId);
  if (
    picked &&
    (action === 'group' || action === 'delete' || action === 'duplicate')
  ) {
    if (action === 'group') {
      store.groupIntoBoard(photoId, picked, nextLayerName(photo));
    } else if (action === 'duplicate') {
      for (const id of picked) {
        store.duplicate(photoId, { kind: 'step', stepId: id });
      }
    } else {
      for (const id of picked) {
        const at = usePhotoStore
          .getState()
          .photos[photoId]?.steps.findIndex((s) => s.id === id);
        if (at !== undefined && at >= 0) store.removeStep(photoId, at);
      }
    }
    usePicked.getState().clear();
    return true;
  }
  switch (action) {
    case 'delete':
      if (groupId) store.removeGroup(photoId, groupId);
      else if (step) store.removeStep(photoId, index);
      else return false;
      return true;
    case 'duplicate':
      if (!groupId && !step) return false;
      store.duplicate(photoId, selection);
      return true;
    case 'group': {
      // A layer goes into a new layer as a layer in it.
      const id = groupId ?? step?.id;
      if (!id) return false;
      store.groupIntoBoard(photoId, [id], nextLayerName(photo));
      return true;
    }
    case 'ungroup': {
      const group = groupId ?? step?.groupId;
      if (!group) return false;
      store.ungroup(photoId, group);
      return true;
    }
    case 'up':
    case 'down': {
      const by = action === 'up' ? 1 : -1;
      // Up the stack is later in the steps.
      const outer = groupId ?? step?.groupId;
      if (outer && (groupId || !step?.groupId)) {
        store.moveGroup(photoId, outer, by);
      } else if (step) {
        store.moveStep(photoId, index, index + by);
      } else return false;
      return true;
    }
    case 'lock':
      if (groupId) store.toggleLock(photoId, { groupId });
      else if (step) store.toggleLock(photoId, { stepId: step.id });
      else return false;
      return true;
    case 'select-up':
    case 'select-down': {
      const by = action === 'select-up' ? 1 : -1;
      const from =
        index >= 0
          ? index
          : groupId
            ? photo.steps.findIndex((s) => s.groupId === groupId)
            : selection.kind === 'source'
              ? -1
              : photo.steps.length;
      const next = photo.steps[from + by];
      selectOne(
        photoId,
        next
          ? { kind: 'step', stepId: next.id }
          : by > 0
            ? { kind: 'output' }
            : { kind: 'source' },
      );
      return true;
    }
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
 * and ⌥[ select the layer above and below, / locks it.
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
