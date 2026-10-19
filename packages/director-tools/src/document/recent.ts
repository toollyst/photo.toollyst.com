// The works the person edited before (Home's Recent), to find one and open
// it again (design 07b: "Claude finds yesterday's photo and opens it"). A
// work is the photo's settings kept on this device, never a copy of it:
// opening one finds the photo where it is, or the app asks the person.

import { jsonResult, type Tool, tool } from '@photo/director-mcp';
import { z } from 'zod';

import type { RecentWorks } from './deps';

const day = (at: number) => new Date(at).toISOString().slice(0, 10);

export function recentTools(deps: RecentWorks): Tool[] {
  return [
    tool({
      name: 'list_recent',
      title: 'List recent works',
      description:
        'The photos and canvases the person edited before, newest first, as Home’s Recent shows them: workId, name, the day it was last edited (YYYY-MM-DD, and today’s), its size, the agent that edited it last if any, and whether it is open. To find "yesterday’s photo" or one by name, then open_recent.',
      scope: 'read',
      readOnly: true,
      input: z
        .object({
          name: z
            .string()
            .min(1)
            .max(80)
            .nullable()
            .describe('Only works whose name has these words; null for all.'),
          limit: z
            .number()
            .int()
            .min(1)
            .max(50)
            .nullable()
            .describe('At most this many, newest first; null for 20.'),
        })
        .describe('What to list.'),
      run: async ({ name, limit }, context) => {
        const words = (name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
        const works = (await deps.recentWorks(context)).filter((work) =>
          words.every((word) => work.name.toLowerCase().includes(word)),
        );
        return jsonResult({
          today: day(Date.now()),
          works: works.slice(0, limit ?? 20).map((work) => ({
            workId: work.id,
            name: work.name,
            edited: day(work.editedAt),
            width: work.width,
            height: work.height,
            ...(work.photo === 'canvas' ? { canvas: true } : {}),
            ...(work.editedBy ? { editedBy: work.editedBy } : {}),
            ...(work.open ? { open: true } : {}),
          })),
          ...(works.length > (limit ?? 20) ? { more: works.length } : {}),
        });
      },
    }),
    tool({
      name: 'open_recent',
      title: 'Open a recent work',
      description:
        'Opens a work from list_recent with its layers, and makes it the photo being edited; its photoId is the workId. When this device can’t find the photo any more (moved, or never kept, as for a pasted picture), the app asks the person to pick it again and this says so: wait for them, then list_photos.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({ workId: z.string().min(1).describe('From list_recent.') })
        .describe('Which work.'),
      run: async ({ workId }, context) => {
        const opened = await deps.openRecent(context, workId);
        return jsonResult(
          'photoId' in opened
            ? { photoId: opened.photoId }
            : { photoId: null, waiting: opened.waiting },
        );
      },
    }),
  ];
}
