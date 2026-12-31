import { BRUSH_KEYS, isTypingTarget, keyCommand } from '@photo/editor';
import { useEffect, useEffectEvent } from 'react';
import { brushStep, pxBrush, setPxBrush } from '../../model/tools/px-brush';
import { type BrushHand, pxSize, useBrushHand } from './use-brush-hand';

/** Hears the keys of a brush on the picture: its size, whether it takes back (`swap`), ⌥ while it is held (`turn`), and what every brush has (`use-brush-hand.ts`). */
export function useBrushKeys(
  tool: string,
  short: number,
  on: {
    turn: (turned: boolean) => void;
    swap: () => void;
  } & Pick<BrushHand, 'soft' | 'strength'>,
) {
  useBrushHand({
    size: pxSize(tool, short),
    soft: on.soft,
    strength: on.strength,
  });
  const hear = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Alt') on.turn(event.type === 'keydown');
    if (event.type !== 'keydown' || isTypingTarget(event.target)) return;
    const command = keyCommand(event);
    const size = (way: 1 | -1) =>
      setPxBrush(tool, brushStep(pxBrush(tool, short), way));
    if (command === BRUSH_KEYS.smaller.id) size(-1);
    else if (command === BRUSH_KEYS.larger.id) size(1);
    else if (command === BRUSH_KEYS.swap.id) on.swap();
    else return;
    event.preventDefault();
  });
  const letGo = useEffectEvent(() => on.turn(false));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => hear(event);
    const gone = () => letGo();
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', gone);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', gone);
      gone();
    };
  }, []);
}
