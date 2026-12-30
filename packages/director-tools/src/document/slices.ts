// Photoshop's slices and Illustrator's assets as a tool: parts of the
// picture saved as files of their own (get_photo's layout lists them),
// saved with export's `format: "slices"`. Edits go to the window as every
// other edit does.

import { type JsonObject, type Tool, tool } from '@photo/director-mcp';
import {
  addSlice,
  canvasSize,
  changeSlice,
  copySlices,
  divideSlices,
  type Edit,
  LEAST_SCREEN_SCALE,
  MOST_SCREEN_SCALE,
  moveSlices,
  removeSlices,
  setSliceScales,
  slicesFromGuides,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

const Box = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});

const Scale = z.object({
  scale: z.number().min(LEAST_SCREEN_SCALE).max(MOST_SCREEN_SCALE),
  suffix: z.string().max(40),
  format: z.enum(['png', 'jpeg', 'webp', 'avif', 'tiff', 'svg']),
});

export function sliceTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'slices',
      title: 'Slices',
      description:
        'Parts saved as files of their own (Photoshop’s slices, Illustrator’s Asset Export); export `format: "slices"` saves them. "add" a `box` (canvas px) or `of` a layer or step (the box around what it draws, from the finished picture; `alone` draws only it, on clear: an asset; with `room` its file is just that large at 1x, the layer in its middle), `name`, `scales` of its own; "change" `id` (id or name); "move" `ids` by `by` px; "copy" `ids`; "divide" the canvas, or box slice `id`, in `columns` × `rows`; "remove" `ids` (all when null); "from_guides" cuts the canvas at the guides; "scales" sets the sizes all save at (`scale`, `suffix` "@2x", `format`, svg as vectors; null: once as PNG). Returns the id, ids or count.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum([
          'add',
          'change',
          'move',
          'copy',
          'divide',
          'remove',
          'from_guides',
          'scales',
        ]),
        id: z.string().nullable(),
        name: z.string().nullable(),
        box: Box.nullable(),
        of: z.string().nullable(),
        alone: z.boolean().nullable(),
        ids: z.array(z.string()).nullable(),
        scales: z.array(Scale).nullable(),
        room: z
          .object({
            width: z.number().min(1),
            height: z.number().min(1),
          })
          .nullable()
          .optional(),
        by: z.object({ x: z.number(), y: z.number() }).nullable().optional(),
        columns: z.number().int().min(1).nullable().optional(),
        rows: z.number().int().min(1).nullable().optional(),
      }),
      run: async (input, context) => {
        const { photo } = photoOf(deps, context, input.photoId);
        const given = <T>(value: T | null | undefined) => value ?? undefined;
        const slice = {
          name: given(input.name),
          box: given(input.box),
          of: given(input.of),
          alone: given(input.alone),
          room: given(input.room),
          scales: given(input.scales),
        };
        return edit(
          context,
          photo.id,
          (now): Edit<unknown> | null => {
            switch (input.action) {
              case 'add':
                if (!input.box && !input.of) {
                  throw new Error('add takes a `box` or `of`.');
                }
                return addSlice(now, slice);
              case 'change':
                if (!input.id) throw new Error('change takes `id`.');
                return changeSlice(now, input.id, slice);
              case 'move':
                if (!input.by) throw new Error('move takes `by`.');
                return moveSlices(now, input.ids ?? [], input.by);
              case 'copy':
                return copySlices(now, input.ids ?? []);
              case 'divide':
                return divideSlices(now, canvasSize(now, photo.frame), {
                  columns: input.columns ?? 1,
                  rows: input.rows ?? 1,
                  within: input.id,
                });
              case 'remove':
                return removeSlices(now, given(input.ids));
              case 'from_guides':
                return slicesFromGuides(now, canvasSize(now, photo.frame));
              case 'scales':
                return setSliceScales(now, input.scales);
            }
          },
          (_after, made): JsonObject =>
            typeof made.result === 'string'
              ? { sliceId: made.result }
              : typeof made.result === 'number'
                ? { count: made.result }
                : Array.isArray(made.result)
                  ? { sliceIds: made.result as string[] }
                  : {},
          {
            unchanged:
              'Nothing changed: no such slice or layer, no guides, or as it was.',
          },
        );
      },
    }),
  ];
}
