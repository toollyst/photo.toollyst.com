import {
  BRUSH_KEYS,
  isTypingTarget,
  type KeyCommand,
  keyCommand,
  msg,
} from '@photo/editor';
import { useEffect, useEffectEvent } from 'react';

import { brushStep, pxBrush, setPxBrush } from '../../../shared/model/px-brush';
import { type BrushTool, useRetouch } from '../model/settings';

/** The keys of the retouching tools besides those that take them. */
export const RETOUCH_KEYS = {
  other: {
    id: 'retouch.other',
    what: msg('Copy from another place'),
    keys: ['r'],
  },
} satisfies Record<string, KeyCommand>;

/** Hears the keys of a brush: its size, whether it takes back, and ⌥ while it is held. */
export function useBrushKeys(tool: BrushTool, short: number) {
  useEffect(() => {
    const tell = (turned: boolean) => {
      if (useRetouch.getState().turned !== turned) {
        useRetouch.setState({ turned });
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Alt') tell(event.type === 'keydown');
      if (event.type !== 'keydown' || isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      const size = (way: 1 | -1) =>
        setPxBrush(tool, brushStep(pxBrush(tool, short), way));
      if (command === BRUSH_KEYS.smaller.id) size(-1);
      else if (command === BRUSH_KEYS.larger.id) size(1);
      else if (command === BRUSH_KEYS.swap.id) {
        useRetouch.setState(({ back }) => ({ back: !back }));
      } else return;
      event.preventDefault();
    };
    const letGo = () => tell(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, [tool, short]);
}

/** Hears the keys of the marks on the photo before the layers do: `heard` says whether one was theirs. */
export function useMarkKeys(
  on: boolean,
  heard: (event: KeyboardEvent) => boolean,
) {
  const hear = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTypingTarget(event.target)) return;
    if (!heard(event)) return;
    event.preventDefault();
    event.stopPropagation();
  });
  useEffect(() => {
    if (!on) return;
    const onKey = (event: KeyboardEvent) => hear(event);
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [on]);
}
