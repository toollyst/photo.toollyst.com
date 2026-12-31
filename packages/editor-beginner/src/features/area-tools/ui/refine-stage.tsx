'use client';

import {
  handOnEdge,
  isTypingTarget,
  keyCommand,
  strokeEdge,
  strokeOnEdge,
  type ToolStageProps,
  useAimedAt,
} from '@photo/editor';
import type { EdgeStroke } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { useFrame } from '../../../shared/lib/use/use-frame';
import {
  nextEdgeLook,
  REFINE_TOOL,
  showBefore,
} from '../../../shared/model/tools/edge-look';
import { REFINE_KEYS, strokeDoes, useRefineBrush } from '../model/refine';
import { BrushSurface, useAltHeld } from './brush-surface';

/**
 * The brush that refines the edge of what is selected: a stroke finds the
 * edge under it again, adds or takes away, and shows as it is painted. One
 * stroke is one undo. The keys of the brush, the views and the edge before
 * refining are the tool's too.
 */
export function RefineStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const frame = useFrame(photoId);
  const stroke = useRef<EdgeStroke | null>(null);
  const selected = !!useAimedAt(photoId)?.area;
  const { brush, turned } = useRefineBrush();
  const does = strokeDoes(brush, turned);

  // ⌥ turns the brush round, whatever is under the pointer.
  useAltHeld((alt) => {
    if (useRefineBrush.getState().turned !== alt) {
      useRefineBrush.setState({ turned: alt });
    }
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Whichever of its keys comes up first, it is let go of.
      if (event.type === 'keyup') return showBefore(false);
      if (isTypingTarget(event.target)) return;
      const command = keyCommand(event);
      if (command === REFINE_KEYS.before.id) {
        event.preventDefault();
        showBefore(true);
      } else if (command === REFINE_KEYS.look.id) {
        event.preventDefault();
        nextEdgeLook();
      }
    };
    const letGo = () => showBefore(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', letGo);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', letGo);
      letGo();
    };
  }, []);

  return (
    <BrushSurface
      photoId={photoId}
      frame={frame}
      tool={REFINE_TOOL}
      sign={does === 'add' ? '+' : does === 'take' ? '−' : ''}
      name={does}
      on={selected}
      strokes={{
        begin: (alt) => {
          stroke.current = {
            brush: strokeDoes(useRefineBrush.getState().brush, alt),
            size: 0,
            points: [],
          };
          handOnEdge(photoId);
        },
        go: (points, size) => {
          if (!stroke.current) return;
          stroke.current = { ...stroke.current, points, size };
          strokeOnEdge({ photoId, stroke: stroke.current });
        },
        end: (done) => {
          // The edit first: the stroke goes on showing as the edge's own.
          if (done && stroke.current) strokeEdge(photoId, stroke.current);
          stroke.current = null;
          strokeOnEdge(null);
          handOnEdge(null);
        },
      }}
    />
  );
}
