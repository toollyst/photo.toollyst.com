// Layer comps as a tool (Photoshop's Layer Comps panel): versions of a
// design in one document, kept by name, brought back at will; get_photo
// lists them, export's "comps" saves the file of each. Edits go to the
// window as every other edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  applyComp,
  changeComp,
  type Edit,
  removeComp,
  saveComp,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId } from './target';

export function compTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'comps',
      title: 'Layer comps',
      description:
        'Layer comps: how the layers are shown, placed and look (colors, settings, effects; not words or pictures), kept by name. "save" one of now; "apply" `id` brings back what it uses; "update" `id` from now; "change" its name, comment or uses; "remove". Returns `id` on "save".',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['save', 'apply', 'update', 'change', 'remove']),
        id: z.string().nullable(),
        name: z.string().nullable(),
        comment: z.string().nullable(),
        uses: z
          .object({
            visibility: z.boolean().optional(),
            position: z.boolean().optional(),
            appearance: z.boolean().optional(),
          })
          .nullable()
          .describe('What it brings back; all when null.'),
      }),
      run: async (input, context) => {
        const { action } = input;
        const id = () => {
          if (!input.id) throw new Error(`${action} takes the comp’s \`id\`.`);
          return input.id;
        };
        const text = {
          ...(input.name ? { name: input.name } : {}),
          ...(input.comment !== null ? { comment: input.comment } : {}),
          ...(input.uses ? { uses: input.uses } : {}),
        };
        return edit(
          context,
          input.photoId,
          (now): Edit<unknown> | null => {
            switch (action) {
              case 'save':
                return saveComp(now, text);
              case 'apply':
                return applyComp(now, id());
              case 'update':
                return changeComp(now, id(), { ...text, update: true });
              case 'change':
                return changeComp(now, id(), text);
              case 'remove':
                return removeComp(now, id());
            }
          },
          (_after, made): JsonObject =>
            action === 'save' && typeof made.result === 'string'
              ? { id: made.result }
              : {},
          {
            unchanged:
              'Nothing changed: no such comp, or the layers are so already.',
          },
        );
      },
    }),
  ];
}
