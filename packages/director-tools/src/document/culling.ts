// Lightroom's assisted culling as a tool: the photos read on the device for
// closed eyes and soft focus, and which to set aside. Nothing is kept or
// changed: set_metadata flags the rejects. And the photos kept twice.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { cullPhotos } from '@photo/doc';
import { z } from 'zod';

import type { Library } from './deps';

export function cullingTools(deps: Library): Tool[] {
  return [
    tool({
      name: 'cull',
      title: 'Assisted culling',
      description:
        'Lightroom’s assisted culling: reads photos (workIds; null: every one in the library) on this device for closed eyes (the face model, downloaded once) and soft focus (at the eyes, else across the photo), and says which to keep and which to set aside, with why and how blurred (σ px at 1280; over 2 is soft). copies: the same picture in more than one file instead, smaller or packed again too (a burst’s shots aren’t), each group the one worth keeping first. Flag the rejects with set_metadata {flag: "reject"}.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          workIds: z
            .array(z.string().min(1))
            .nullable()
            .describe('Photos (work ids, list_recent); null: all.'),
          eyes: z
            .boolean()
            .nullable()
            .describe('Look for closed eyes (default true).'),
          focus: z
            .boolean()
            .nullable()
            .describe('Look for soft focus (default true).'),
          copies: z
            .boolean()
            .nullable()
            .optional()
            .describe('Look for photos kept twice, and nothing else.'),
        })
        .describe('Which photos, and what to look for.'),
      run: async ({ workIds, eyes, focus, copies }, context) => {
        if (copies) {
          const found = await deps.findDuplicates(context, workIds);
          const { groups, read, failed } = found;
          return jsonResult({
            copies: groups,
            read,
            ...(failed.length ? { failed } : {}),
          });
        }
        const rules = { eyes: eyes ?? true, focus: focus ?? true };
        const { readings, failed } = await deps.readForCulling(
          context,
          workIds,
          rules.eyes,
        );
        const { keep, reject } = cullPhotos(readings, rules);
        return jsonResult({
          keep,
          reject: reject.map((verdict) => ({
            workId: verdict.id,
            reasons: verdict.reasons,
            faces: verdict.faces,
            ...(verdict.blur === null ? {} : { blur: verdict.blur }),
          })),
          ...(failed.length ? { failed } : {}),
        });
      },
    }),
  ];
}
