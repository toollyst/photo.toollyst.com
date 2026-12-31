import type { Stroke } from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { jobOf } from '../jobs';
import { addLayer } from '../layers/layers';
import { zoneSpans } from '../read';
import { BITMAP_TOOL } from './bake';

/*
 * Photoshop's History Brush: paint back the picture as it was at a state
 * (a snapshot; by default the photo as it was opened). Here it is a Pixels
 * layer on top holding that state's picture, drawn on today's canvas, with
 * a brush mask: it shows only where it is painted, more strokes paint more,
 * an erasing stroke takes some back, and hiding it shows the picture now.
 */

/** A state to paint from: a snapshot's layers, or none for the photo as opened. */
export type HistoryState = Pick<PhotoDocument, 'steps' | 'groups'> | null;

/** The state's layers on the photo's canvas as it is now. */
export function statePicture(
  photo: PhotoDocument,
  from: HistoryState,
): PhotoDocument {
  const [start, end] = zoneSpans(photo).canvas;
  const canvas = photo.steps.slice(start, end);
  if (!from) return { ...photo, steps: canvas, groups: {} };
  const [first, last] = zoneSpans(from).layer;
  return {
    ...photo,
    steps: [...canvas, ...from.steps.slice(first, last)],
    groups: from.groups,
  };
}

/**
 * The History Brush: `strokes` (0–1) painting back `from`'s picture, as a
 * Pixels layer on top with a brush mask. The window draws the state's
 * picture (`bake`). The new step is the result.
 */
export async function historyBrushFlow(
  photo: PhotoDocument,
  { from, strokes }: { from: HistoryState; strokes: Stroke[] },
  ports: Pick<PhotoPorts, 'bake'>,
): Promise<Flow<string>> {
  if (!strokes.length) return { problem: 'nothing' };
  const state = statePicture(photo, from);
  const [, end] = zoneSpans(state).layer;
  const baked = await ports.bake({
    under: state.steps.slice(0, end).map((step) => jobOf(state, step)),
    draw: [],
    clear: false,
  });
  if (!baked) return { problem: 'empty' };
  // The state drawn on the canvas as it was (`statePicture`).
  return guarded(
    photo,
    {},
    (now, others): Edit<string> | null => {
      const added = addLayer(
        { ...now, selection: { kind: 'output' } },
        {
          toolId: BITMAP_TOOL,
          values: {
            asset: baked.assetId,
            placement: baked.placement,
            mask: 'brush',
            maskStrokes: strokes,
          },
          name: 'History brush',
        },
        others,
      );
      return added && { ...added, label: 'History Brush' };
    },
    [baked.assetId],
  );
}
