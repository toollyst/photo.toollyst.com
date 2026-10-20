// The Count tool and Straighten as tools: numbered marks kept over the
// picture (get_photo's layout lists them), and the canvas turned along a
// line. The Ruler's readings are check's `measure`. Edits go to the window
// as every other edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  addCountGroup,
  addCounts,
  changeCountGroup,
  clearCounts,
  type Edit,
  removeCount,
  straightenAlong,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

const Point = z.object({ x: z.number(), y: z.number() });

export function measureTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'count',
      title: 'Count',
      description:
        'The Count tool: numbered marks over the picture, never drawn in it. "add" `points` (canvas pixels) to `group` (id or name; the last, or a new one); "remove" number `number`; "clear" a group (or all); "group" makes one (`name`, `color`); "change" a group (`name`, `color`, `visible`, `marker`, `label` px) or `remove` it. Returns the numbers given.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum(['add', 'remove', 'clear', 'group', 'change']),
        group: z.string().nullable(),
        points: z.array(Point).max(1000).nullable(),
        number: z.number().int().min(1).nullable(),
        name: z.string().max(80).nullable(),
        color: z.string().nullable(),
        visible: z.boolean().nullable(),
        marker: z.number().nullable(),
        label: z.number().nullable(),
        remove: z.boolean().nullable(),
      }),
      run: async (input, context) => {
        const given = <T>(value: T | null) =>
          value === null ? undefined : value;
        return edit(
          context,
          input.photoId,
          (now): Edit<unknown> | null => {
            switch (input.action) {
              case 'add':
                if (!input.points?.length)
                  throw new Error('add takes `points`.');
                return addCounts(now, input.points, given(input.group));
              case 'remove':
                if (!input.group || !input.number) {
                  throw new Error('remove takes `group` and `number`.');
                }
                return removeCount(now, input.group, input.number);
              case 'clear':
                return clearCounts(now, given(input.group));
              case 'group':
                return addCountGroup(now, {
                  name: given(input.name),
                  color: given(input.color),
                });
              case 'change':
                if (!input.group) throw new Error('change takes `group`.');
                return changeCountGroup(now, input.group, {
                  name: given(input.name),
                  color: given(input.color),
                  visible: given(input.visible),
                  marker: given(input.marker),
                  label: given(input.label),
                  remove: given(input.remove),
                });
            }
          },
          (_after, made): JsonObject =>
            typeof made.result === 'string'
              ? { group: made.result }
              : made.result && typeof made.result === 'object'
                ? (made.result as JsonObject)
                : {},
          { unchanged: 'Nothing changed: no such group or number.' },
        );
      },
    }),
    tool({
      name: 'straighten',
      title: 'Straighten',
      description:
        'Straighten Layer for the canvas: turns it (its Rotate and flip step’s Straighten, up to 45°) so the line `from`–`to` (0–1 of the picture as it shows) is level, or upright when nearer upright. Returns the turn in degrees.',
      scope: 'propose',
      readOnly: false,
      input: z.object({ photoId: PhotoId, from: Point, to: Point }),
      run: async ({ photoId, from, to }, context) => {
        const { photo, others } = photoOf(deps, context, photoId);
        return edit(
          context,
          photo.id,
          (now) => straightenAlong(now, from, to, photo.frame, others),
          (_after, made): JsonObject => ({ turned: made.result as number }),
          { unchanged: 'Nothing changed: the line is level already.' },
        );
      },
    }),
  ];
}
