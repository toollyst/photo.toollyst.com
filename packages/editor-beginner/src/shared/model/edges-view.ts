import { SHARPEN_TOOL, type Step } from '@photo/doc';
import { type Photo, useStageView } from '@photo/editor';
import type { EdgesView } from '@photo/engine';
import { create } from 'zustand';

import { useClipping } from './clipping';
import { ownLayer, selectedLayer } from './layer-values';

/*
 * The edges a sharpening keeps to (its Masking), shown black and white in
 * the photo's place: while ⌥ is held in a drag of it (`clipping.ts`), or by
 * its button, which a finger and the keyboard have. The screen's, never an
 * edit.
 */

/** Whose: a layer selected (its step), or the photo's own. */
export type EdgesOf = { photoId: string; laid: string | null };

/** What the button turned on. */
export const useEdgesShown = create<{ of: EdgesOf | null }>(() => ({
  of: null,
}));

export const sameEdges = (a: EdgesOf | null, b: EdgesOf) =>
  a?.photoId === b.photoId && a.laid === b.laid;

/** Those of the photo to show now, and the step whose picture they are of; null when none are to be. */
export function useEdgesView(
  photo: Photo,
): { step: string; view: EdgesView } | null {
  const alone = useClipping((s) =>
    s.alone?.photoId === photo.id && s.alone.view === 'edges' ? s.alone : null,
  );
  const pressed = useEdgesShown((s) =>
    s.of?.photoId === photo.id ? s.of : null,
  );
  const seen = useStageView((s) => s.seen[photo.id] ?? null);
  const of = alone ? { laid: alone.laid ?? null } : pressed;
  if (!of) return null;
  const step: Step | undefined = of.laid
    ? photo.steps.find(({ id }) => id === of.laid)
    : undefined;
  if (of.laid && !step) return null;
  const { into, values } = step
    ? selectedLayer(photo, step)
    : ownLayer(photo, SHARPEN_TOOL);
  return {
    step: into,
    view: {
      edges: 'sharpen',
      masking: Number(values.masking),
      radius: Number(values.radius),
      ...(seen ? { seen } : {}),
    },
  };
}
