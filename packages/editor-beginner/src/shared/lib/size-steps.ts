import { RESIZE_TOOL, UPSCALE_TOOL } from '@photo/doc';
import { type NotDrawn, useNotDrawn, usePhotoStore } from '@photo/editor';

/** The photo framed round its subject (Center subject). */
export const FRAMING_TOOL = 'layer:framing';

/** The canvas steps added here that no layer row stands for. */
const ROWLESS: readonly string[] = [UPSCALE_TOOL, RESIZE_TOOL, FRAMING_TOOL];

/**
 * The photo's sizes and its framing that couldn't be drawn (their model
 * didn't load, they came out too large), which no row of the layers says.
 */
export function useSizesNotDrawn(photoId: string): NotDrawn[] {
  const steps = usePhotoStore((s) => s.photos[photoId]?.steps);
  return useNotDrawn(photoId).filter(
    (each) =>
      each.photoId === photoId &&
      steps?.some(
        (step) => step.id === each.stepId && ROWLESS.includes(step.toolId),
      ),
  );
}
