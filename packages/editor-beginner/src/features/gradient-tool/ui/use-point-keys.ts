import { isModKey, isTypingTarget } from '@photo/editor';
import { useEffect, useEffectEvent } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { ARROWS } from '../../../shared/ui/key-cross';
import { pickPoints } from '../model/picked';

const OWN_ARROWS =
  '[role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]';

/** `,` and `.` go from point to point, the arrows move those picked by a pixel (⇧ ten), and ⌫ takes them away. */
export function usePointKeys({
  stepId,
  count,
  picked,
  onMove,
  onRemove,
}: {
  stepId: string;
  count: number;
  picked: readonly number[];
  onMove: (by: XY) => void;
  onRemove?: () => void;
}) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || isModKey(event) || isTypingTarget(event.target)) return;
    const { key, target, shiftKey } = event;
    const by = ARROWS[key];
    if ((key === ',' || key === '.') && count) {
      const way = key === '.' ? 1 : -1;
      const from = picked.at(-1) ?? (way > 0 ? -1 : 0);
      pickPoints(stepId, [(from + way + count) % count]);
    } else if (!picked.length) {
      return;
    } else if ((key === 'Delete' || key === 'Backspace') && onRemove) {
      if (!event.repeat) onRemove();
    } else if (
      by &&
      !(target instanceof Element && target.closest(OWN_ARROWS))
    ) {
      const step = shiftKey ? 10 : 1;
      onMove({ x: by.x * step, y: by.y * step });
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  useEffect(() => {
    const heard = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', heard, true);
    return () => window.removeEventListener('keydown', heard, true);
  }, []);
}
