// Sky Replacement as a tool: another open photo's sky in place of this
// one's, as layers, put where its horizon belongs (doc's skyFlow), and one
// that is in changed or taken out. The sky model finds where the sky is in
// the window. The edit goes to the window as every other edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  changeSky,
  isSkyHeld,
  removeSky,
  type SkyReplacement,
  skyFlow,
  skyOf,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

export function skyTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'replace_sky',
      title: 'Replace sky',
      description:
        'Sky Replacement: the open photo `sky` fills where this photo’s sky is, its own horizon on this one’s, as a group to change by hand, every part cut by one sky mask (its id `maskId`; its picture is the step `pictureId`, to move with `transform`). `settings`: `shift` moves the edge out (+) or in, `fade` softens it (% of the shorter side); `brightness`, `temperature`, `scale` (%), `flip` the new sky’s; `edge` 0–100 how much the rest’s edge loses the old sky’s color (100); `lighting` and `color` 0–100 how far the rest is lit as it would be under the new sky, how bright and of what color (50 each). `mode` multiply (darker) or screen instead lays the sky blurred over the rest at `lighting`, and `color` is how much it takes the sky’s colors. With `groupId`, the sky that is in is changed: `sky` puts another in its place, `settings` alone sets those, `remove` takes it out. Returns the group, sky, mask and picture ids.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        sky: z
          .string()
          .min(1)
          .nullable()
          .optional()
          .describe('The open photo whose sky goes in.'),
        groupId: z
          .string()
          .min(1)
          .nullable()
          .optional()
          .describe(
            'The sky that is in, by any of its layers’ ids, to change.',
          ),
        remove: z.boolean().optional().describe('Takes that sky out.'),
        settings: z
          .object({
            shift: z.number().min(-10).max(10).optional(),
            fade: z.number().min(0).max(25).optional(),
            brightness: z.number().min(-100).max(100).optional(),
            temperature: z.number().min(-100).max(100).optional(),
            scale: z.number().min(100).max(400).optional(),
            flip: z.boolean().optional(),
            edge: z.number().min(0).max(100).optional(),
            color: z.number().min(0).max(100).optional(),
            lighting: z.number().min(0).max(100).optional(),
            mode: z.enum(['relight', 'multiply', 'screen']).optional(),
          })
          .strict()
          .nullable()
          .optional()
          .describe('Each left out as it starts, or as it is.'),
      }),
      run: async (
        { photoId, sky, groupId, remove = false, settings },
        context,
      ) => {
        const { photo, others } = photoOf(deps, context, photoId);
        if (sky && !others.includes(sky)) {
          throw new Error(
            `There is no other open photo ${sky}. list_photos lists them; open the sky first.`,
          );
        }
        const was = groupId ? skyOf(photo.document, groupId) : null;
        if (groupId && !was) {
          throw new Error(
            `${groupId} is no sky put in by replace_sky. get_photo lists the layers.`,
          );
        }
        if (was && isSkyHeld(photo.document, was)) {
          throw new Error(
            'That sky is locked. layer { action: "unlock" } unlocks it; ask the person first if they locked it.',
          );
        }
        if (was && remove) {
          return edit(context, photo.id, (now) => removeSky(now, was.groupId));
        }
        if (was && !sky) {
          const { scale: _scale, mode: _mode, ...values } = settings ?? {};
          return edit(context, photo.id, (now) =>
            changeSky(now, was.groupId, values),
          );
        }
        if (!sky)
          throw new Error('Say `sky`: the open photo whose sky goes in.');
        const asked: SkyReplacement = { ...settings, sky };
        const { make } = preparedOr(
          await skyFlow(
            photo.document,
            asked,
            deps.ports(context, photo.id),
            was?.groupId,
          ),
          () =>
            'No sky was found in this photo: nothing changed. If there is one, select it (select_area) and put the picture on a layer with that mask.',
        );
        return edit(
          context,
          photo.id,
          make,
          (_after, made): JsonObject => made.result as JsonObject,
        );
      },
    }),
  ];
}
