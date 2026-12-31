import type { PathXY } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { INSTANCE_TOOL } from '../layers/instance';
import { addLayer } from '../layers/layers';
import { isStepLocked } from '../read';

/*
 * Two things woven through each other (Illustrator's Intertwine), our own
 * way: a person draws round the part of a layer they want in front, and a
 * live copy of that layer, cut to what they drew, goes on top. Nothing looks
 * for where things cross and nothing decides which is in front of which
 * there: those are the methods of live patents (docs/build/05-release.md,
 * R-14). Any layer may, and every part of it is a layer to open by hand.
 */

/**
 * The part of a layer (`of`: a step's or a layer's id) that is within
 * `around` (a closed line, 0–1 of the picture), shown in front of all there
 * is. It follows the layer. One undo; the new step's id. Null when there is
 * no such layer, it is locked, or the line goes round nothing.
 */
export function partInFront(
  photo: PhotoDocument,
  of: string,
  around: readonly PathXY[],
): Edit<string> | null {
  const step = photo.steps.find(({ id }) => id === of);
  const name = photo.groups[of]?.name ?? (step && getTool(step.toolId)?.name);
  if (!step && !photo.groups[of]) return null;
  if (step && isStepLocked(photo, step)) return null;
  if (around.length < 3) return null;
  const made = addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: INSTANCE_TOOL,
      values: {
        of,
        mask: 'path',
        maskPath: [
          { closed: true, points: around.map(({ x, y }) => ({ x, y })) },
        ],
        maskFeather: 0,
      },
      name: name ?? 'Part in front',
    },
    [],
  );
  return made && { ...made, label: 'Part in front' };
}
