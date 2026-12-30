// The blemishes on people's faces as a tool: pimples and sores found and
// healed together, moles and freckles told of and left. The edit goes to the
// window as every other edit does.

import { type Tool, tool } from '@photo/director-mcp';
import {
  BLEMISH_SENSITIVITY,
  blemishStroke,
  findBlemishesFlow,
  healBlemishes,
  sortBlemishes,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

export function blemishTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'heal_blemishes',
      title: 'Heal blemishes',
      description:
        'Heals the pimples and sores on the skin of every face found, each from skin near it, on one healing layer. Moles and freckles are the person’s own: they stay, and are told of in `left`, unless `own` is true. Again with other settings, it goes over the same layer. Returns stepId, how many were healed, and `left`: each one’s place (0–1) and size (of the shorter side). Heal one of them, or one that was missed, with retouch kind "spot".',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        sensitivity: z
          .number()
          .min(0)
          .max(100)
          .nullish()
          .describe('0–100: higher heals fainter ones; null for 65.'),
        own: z
          .boolean()
          .nullish()
          .describe('Moles and freckles too: only when the person asks.'),
      }),
      run: async ({ photoId, sensitivity, own }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const found = await findBlemishesFlow(
          photo.document,
          deps.ports(context, photo.id),
        );
        if ('problem' in found) {
          throw new Error(
            'No face was found. Heal skin elsewhere with retouch kind "spot".',
          );
        }
        const { healed, left } = sortBlemishes(found.marks, {
          sensitivity: sensitivity ?? BLEMISH_SENSITIVITY,
          own: own ?? false,
        });
        const strokes = healed.map(blemishStroke);
        return edit(
          context,
          photo.id,
          (now, others) =>
            healBlemishes(now, { strokes, after: found.after }, others),
          (_after, made) => ({
            stepId: made.result,
            healed: healed.length,
            left: left.map(({ x, y, size }) => ({
              at: [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4],
              size: Math.round(size * 1e4) / 1e4,
            })),
          }),
          {
            unchanged: left.length
              ? `Nothing stands out but ${left.length} moles or freckles, which stay; \`own\` heals them.`
              : 'No blemish stands out; a higher sensitivity finds fainter ones.',
          },
        );
      },
    }),
  ];
}
