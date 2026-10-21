// Sky Replacement as a tool: another open photo's sky in place of this
// one's, as layers (doc's replaceSky). The sky model finds where the sky
// is in the window, when it draws. The edit goes to the window as every
// other edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import { replaceSky } from '@photo/doc';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

export function skyTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'replace_sky',
      title: 'Replace sky',
      description:
        'Sky Replacement: the open photo `sky` fills where this photo’s sky is, as a group to change by hand, every part cut by one sky mask (its id `maskId`). `settings`: `shift` moves the edge out (+) or in, `fade` softens it (% of the shorter side); `brightness`, `temperature`, `scale` (%), `flip` the new sky’s; `edge` 0–100 how much the rest’s edge loses the old sky’s color (100); `color` 0–100 how much the rest takes the sky’s color (50); `lighting` 0–100 how strongly the sky’s light lies over it (50), `mode` multiply (darker) or screen. Returns the group, sky and mask ids.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        sky: z.string().min(1).describe('The open photo whose sky goes in.'),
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
            mode: z.enum(['multiply', 'screen']).optional(),
          })
          .strict()
          .nullable()
          .optional()
          .describe('Photoshop’s dialog; each left out as it starts.'),
      }),
      run: async ({ photoId, sky, settings }, context) => {
        const { photo, others } = photoOf(deps, context, photoId);
        if (!others.includes(sky)) {
          throw new Error(
            `There is no other open photo ${sky}. list_photos lists them; open the sky first.`,
          );
        }
        return edit(
          context,
          photo.id,
          (now) => replaceSky(now, { ...settings, sky }),
          (_after, made): JsonObject => made.result as JsonObject,
        );
      },
    }),
  ];
}
