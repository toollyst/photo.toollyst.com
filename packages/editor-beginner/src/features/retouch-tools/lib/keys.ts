import { isTypingTarget, type KeyCommand, msg } from '@photo/editor';
import { useEffect, useEffectEvent } from 'react';

import { useBrushKeys as useKeysOfBrush } from '../../../shared/lib/use/use-brush-keys';
import {
  type BrushTool,
  isPaintTool,
  type PaintTool,
  setBrushing,
  useRetouch,
} from '../model/settings';

/** The keys of the retouching tools besides those that take them. */
export const RETOUCH_KEYS = {
  other: {
    id: 'retouch.other',
    what: msg('Copy from another place'),
    keys: ['r'],
  },
} satisfies Record<string, KeyCommand>;

/** Hears the keys of a retouching brush. */
export const useBrushKeys = (tool: BrushTool, short: number) =>
  useKeysOfBrush(tool, short, {
    turn: (turned) => useRetouch.setState({ turned }),
    swap: () => useRetouch.setState(({ back }) => ({ back: !back })),
    ...(isPaintTool(tool)
      ? { soft: sharesOf(tool, 'soft'), strength: sharesOf(tool, 'cover') }
      : {}),
  });

const sharesOf = (tool: PaintTool, of: 'soft' | 'cover') => ({
  get: () => useRetouch.getState().brushes[tool][of],
  set: (value: number) => setBrushing(tool, { [of]: value }),
});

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
