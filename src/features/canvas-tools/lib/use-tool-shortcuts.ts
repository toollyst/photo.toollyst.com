import { useEffect } from 'react';
import { isModKey, isTypingTarget } from '@/src/shared/lib/keyboard';

import { type CanvasTool, useCanvasTools } from '../model/tools';

const KEYS: Record<string, CanvasTool | 'shape'> = {
  v: 'move',
  t: 'text',
  b: 'brush',
  e: 'eraser',
  u: 'shape',
};

/** V, T, B, E and U pick a tool, as in Photoshop; Escape goes back to Move. */
export function useToolShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isModKey(event) || event.altKey || isTypingTarget(event.target)) {
        return;
      }
      const { setTool, shape, tool } = useCanvasTools.getState();
      if (event.key === 'Escape' && tool !== 'move') {
        setTool('move');
        return;
      }
      const picked = KEYS[event.key.toLowerCase()];
      if (!picked) return;
      event.preventDefault();
      setTool(picked === 'shape' ? shape : picked);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
