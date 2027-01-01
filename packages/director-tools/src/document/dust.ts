// The dust on a camera's sensor as a tool: found and healed together. The
// edit goes to the window as every other edit does.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { dustFlow, isFlowProblem } from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

export function dustTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'dust',
      title: 'Dust',
      description:
        'Finds the dust that lay on the camera’s sensor (soft round specks in a sky or on a wall) and heals it together on one healing layer, as Lightroom’s Dust removal. Birds and things are left. Again with another sensitivity, it goes over the same layer. Copied to other photos (copy_to_all_photos, `only` retouch), it is looked for in each of them when the person pastes it; call this on each to be sure. Returns stepId and how many were healed. Heal one that was missed with `retouch` kind "spot".',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        sensitivity: z
          .number()
          .min(0)
          .max(100)
          .nullish()
          .describe('0–100: higher heals fainter specks; null for 50.'),
      }),
      run: async ({ photoId, sensitivity }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const flow = await dustFlow(
          photo.document,
          deps.ports(context, photo.id),
          sensitivity ?? undefined,
        );
        if (isFlowProblem(flow)) {
          return jsonResult({
            photoId: photo.id,
            changed: false,
            note: 'No dust stands out; a higher sensitivity finds fainter specks.',
          });
        }
        return edit(
          context,
          photo.id,
          (now, others) => flow.make(now, others),
          (_after, { result }) => ({
            stepId: result.stepId,
            healed: result.healed,
          }),
          { unchanged: 'The same specks are healed already.' },
        );
      },
    }),
  ];
}
