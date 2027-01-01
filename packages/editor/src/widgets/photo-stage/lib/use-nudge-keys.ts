import { transformSteps } from '@photo/doc';
import type { Placement } from '@photo/engine';
import { useEffect } from 'react';
import { type Photo, usePhotoStore } from '../../../entities/photo';
import { isModKey, isTypingTarget } from '../../../shared/lib/keyboard';
import { flatKey } from '../../../shared/lib/stage-turn';

import type { StageEdit } from './use-stage-edit';

/**
 * Arrow keys nudge the selected box a pixel, Shift ten, as in Photoshop;
 * several picked move together. Off while `enabled` is false.
 */
export function useNudgeKeys(photo: Photo, edit: StageEdit, enabled: boolean) {
  const { node, handles, group, shownFrame } = edit;
  const nudgeStep = node.kind === 'step' ? node.step.id : null;
  const nudgeFrame = node.kind === 'step' ? node.frame : null;
  useEffect(() => {
    if (!enabled) return;
    // Several together: all of them move.
    const single =
      !group && nudgeStep && handles?.type === 'transform' ? handles : null;
    if (!group && !single) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const move = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[flatKey(event.key)];
      if (
        !move ||
        event.defaultPrevented ||
        event.altKey ||
        isModKey(event) ||
        isTypingTarget(event.target) ||
        (event.target instanceof Element &&
          event.target.closest(
            '[aria-roledescription], [role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]',
          ))
      ) {
        return;
      }
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      if (group) {
        const { width, height } = shownFrame;
        if (!width || !height) return;
        const unit = { x: 0, y: 0, width: 1, height: 1 };
        usePhotoStore.getState().edit(photo.id, (now) =>
          transformSteps(now, group.ids, {
            from: unit,
            to: {
              ...unit,
              x: (move[0] * step) / width,
              y: (move[1] * step) / height,
            },
          }),
        );
        return;
      }
      const size = nudgeFrame;
      if (!single || !nudgeStep || !size?.width || !size.height) return;
      const placement = single.value as Placement;
      const next = {
        ...placement,
        x: placement.x + (move[0] * step) / size.width,
        y: placement.y + (move[1] * step) / size.height,
      };
      const store = usePhotoStore.getState();
      if (single.anchored) {
        store.editStepProps(photo.id, nudgeStep, [
          [single.anchored.path, single.anchored.free],
          [single.path, next],
        ]);
      } else {
        store.editStepProp(photo.id, nudgeStep, single.path, next);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });
}
