'use client';

import { depthFocusOf, isDepthBlur } from '@photo/doc';
import {
  isStepOn,
  layerFrame,
  type Photo,
  useBlurDepth,
  useHeldTool,
} from '@photo/editor';
import type { Stroke } from '@photo/engine';
import { useEffect } from 'react';

import { useDepthView } from '../../../shared/model/stage/depth-view';
import { paint, usePainted } from '../../../shared/model/tools/painted';

const NONE: Stroke[] = [];

/**
 * The depths of the blur by depth that is selected, read for its tools and
 * its range, and painted over the photo while they are looked at. Nothing
 * of its own on the page: the stage paints (`PaintedArea`).
 */
export function DepthOver({ photo }: { photo: Photo }) {
  const { selection } = photo;
  const picked =
    selection.kind === 'step'
      ? photo.steps.find(({ id }) => id === selection.stepId)
      : undefined;
  const step =
    picked && isDepthBlur(picked) && isStepOn(photo, picked) ? picked : null;
  const depth = useBlurDepth(photo, step);
  const stepId = step?.id ?? null;
  useEffect(() => {
    useDepthView.setState({ of: stepId ? { stepId, depth } : null });
  }, [stepId, depth]);
  useEffect(() => () => useDepthView.setState({ of: null }), []);

  const { on, held, picked: pick } = useDepthView();
  const tool = useHeldTool(photo.id);
  const shown =
    !!step && (on === step.id || held !== null || pick?.stepId === step.id);
  const { kept, span } = depth;
  const values = step && (held ?? depthFocusOf(step));
  const strokes = (step?.values.focusStrokes ?? NONE) as Stroke[];
  const { width, height } = layerFrame(photo);
  const what =
    shown && kept && values
      ? JSON.stringify([kept.id, values, span, strokes, width, height, tool])
      : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: painted as any of what it says changes
  useEffect(() => {
    if (!what || !kept || !values) return;
    const now = {
      photoId: photo.id,
      answer: kept,
      what: { kind: 'focus', ...values, span, strokes } as const,
      size: { width, height },
    };
    paint(now);
    return () => {
      // Another tool may paint its own by now.
      if (usePainted.getState().now === now) paint(null);
    };
  }, [photo.id, what]);
  return null;
}
