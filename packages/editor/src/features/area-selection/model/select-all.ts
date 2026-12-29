import type { Rect } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import { behindModal, isTypingTarget } from '../../../shared/lib/keyboard';
import { heldTool, toolOf } from '../../../shared/tools';
import { selectArea } from '../lib/area';

const ALL: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** Selects the whole photo; false when it is already, and nothing else is selected. */
export function selectEverything(photoId: string): boolean {
  const area = usePhotoStore.getState().photos[photoId]?.area;
  const [part, more] = area?.parts ?? [];
  const already =
    !more &&
    !area?.invert &&
    !area?.feather &&
    !area?.modify?.length &&
    part?.shape.kind === 'rect' &&
    (['x', 'y', 'width', 'height'] as const).every(
      (side) =>
        part.shape.kind === 'rect' && part.shape.rect[side] === ALL[side],
    );
  return !already && selectArea(photoId, { kind: 'rect', rect: ALL });
}

/**
 * Select all, as the app's Edit menu asks it: the text of the field the
 * keyboard is in, else the whole of the open photo. Asked again for the
 * same press (its key, which the window answers too), it changes nothing.
 */
export function selectAllHere() {
  const field = document.activeElement;
  if (
    field instanceof HTMLInputElement ||
    field instanceof HTMLTextAreaElement
  ) {
    if (isTypingTarget(field)) return field.select();
  } else if (field && isTypingTarget(field)) {
    document.getSelection()?.selectAllChildren(field);
    return;
  }
  const { activeId } = usePhotoStore.getState();
  if (behindModal()) return;
  if (!activeId) {
    onHome?.();
    return;
  }
  const tool = toolOf(heldTool(activeId));
  const own = tool?.kind === 'held' ? tool.selectAll : undefined;
  (own ?? selectEverything)(activeId);
}

/** What Select All does while no photo is open: Home's photos. */
let onHome: (() => void) | null = null;

/** Sets it; returns a function that stops it. */
export function handleSelectAllOnHome(handler: () => void) {
  onHome = handler;
  return () => {
    if (onHome === handler) onHome = null;
  };
}
