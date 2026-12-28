// The Count tool and Straighten as tools: numbered marks kept over the
// picture (get_photo's layout lists them), and the photo turned: along a
// line, by what shows in it, or a quarter. The Ruler's readings are check's `measure`. Edits go to the window
// as every other edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  addCountGroup,
  addCounts,
  changeCountGroup,
  clearCounts,
  type Edit,
  foundBy,
  levelBy,
  type PhotoDocument,
  removeCount,
  setPerspective,
  straightenAlong,
  turnOf,
  turnPhoto,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, StraightLines } from './deps';
import { editHelpers } from './hand-over';
import { TOLD, whyNot } from './straight';
import { PhotoId, photoOf } from './target';

const Point = z.object({ x: z.number(), y: z.number() });

/** What each of these asks to be found for the photo's own Lens correction. */
const STANDS = { auto: 'auto', upright: 'vertical', full: 'full' } as const;

export function measureTools(deps: Editing & StraightLines): Tool[] {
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
        points: z.array(Point).nullable(),
        number: z.number().int().min(1).nullable(),
        name: z.string().nullable(),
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
        'Makes the photo level, stands its walls up, or turns it, as it is seen. Along a line: `from`–`to` (0–1 of the picture as it shows) made level, or upright when nearer upright (Straighten Layer: Rotate and flip’s Straighten, up to 45°). Or `by`: "level" finds how far the photo leans by its own horizon and edges and turns it back; "auto", "upright" and "full" straighten its perspective by what is built in it, as its own Lens correction’s `rotate`, `vertical`, `horizontal`, sliders to change after: "upright" stands its walls up, "full" also lays level the wall it faces, "auto" as much of that as leaves 70% of the photo; "left" and "right" a quarter turn; "flip-horizontal" and "flip-vertical" a mirror. Where the photo doesn’t say, nothing changes and the note tells why and what to give. Returns the turn in degrees.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        from: Point.nullable().optional(),
        to: Point.nullable().optional(),
        by: z
          .enum([
            'level',
            'auto',
            'upright',
            'full',
            'left',
            'right',
            'flip-horizontal',
            'flip-vertical',
          ])
          .nullable()
          .optional(),
      }),
      run: async ({ photoId, from, to, by }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        if (!by === !(from && to)) {
          throw new Error('Say a line (`from` and `to`), or `by`.');
        }
        const turned = (after: PhotoDocument): JsonObject => ({
          turned: Math.round((turnOf(after).angle - was.angle) * 100) / 100,
        });
        const was = turnOf(photo.document);
        if (from && to) {
          return edit(
            context,
            photo.id,
            (now, others) =>
              straightenAlong(now, from, to, photo.frame, others),
            turned,
            { unchanged: 'Nothing changed: the line is level already.' },
          );
        }
        if (by === 'level') {
          const said = await deps.level(context, photo.id);
          return edit(
            context,
            photo.id,
            (now, others) =>
              'found' in said ? levelBy(now, said.found, others) : null,
            turned,
            {
              unchanged:
                'found' in said
                  ? 'Nothing changed: the photo is level already.'
                  : `Nothing changed: ${whyNot(said.problem, 'level')}`,
            },
          );
        }
        if (by === 'auto' || by === 'upright' || by === 'full') {
          const said = await deps.perspective(context, photo.id, STANDS[by]);
          const found = 'found' in said ? said.found : null;
          const why =
            'found' in said
              ? said.found.said && TOLD[said.found.said]
              : whyNot(said.problem, STANDS[by]);
          return edit(
            context,
            photo.id,
            (now, others) =>
              found?.changes
                ? foundBy(setPerspective(now, found.perspective, others), {
                    find: 'perspective',
                    by: STANDS[by],
                  })
                : null,
            (): JsonObject => (why ? { note: why } : {}),
            { unchanged: `Nothing changed: ${why}` },
          );
        }
        return edit(context, photo.id, (now, others) =>
          by ? turnPhoto(now, by, others) : null,
        );
      },
    }),
  ];
}
