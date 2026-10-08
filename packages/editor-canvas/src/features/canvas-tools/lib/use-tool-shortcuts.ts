import { isModKey, isTypingTarget } from '@photo/editor';
import { useEffect } from 'react';

import { type CanvasTool, useCanvasTools } from '../model/tools';
import { useCanvasView } from '../model/view';

const KEYS: Record<string, CanvasTool | 'shape'> = {
  v: 'move',
  t: 'text',
  b: 'brush',
  e: 'eraser',
  p: 'pen',
  u: 'shape',
  h: 'hand',
  z: 'zoom',
};

/** V, T, B, E, P, U, H and Z pick a tool, as in Photoshop; Escape goes back to Move; ⌘R toggles the rulers. */
export function useToolShortcuts(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      // ⌘R shows or hides the rulers, as in Photoshop.
      if (
        isModKey(event) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'r'
      ) {
        event.preventDefault();
        useCanvasView.getState().toggleRulers();
        return;
      }
      if (isModKey(event) || event.altKey) return;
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
