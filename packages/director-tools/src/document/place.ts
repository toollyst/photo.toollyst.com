// Where boxed items sit: lining them up, moving, scaling and turning them
// together, and arranging them (grid, circle, row, column, centered).

import { type Tool, tool } from '@photo/director-mcp';
import {
  type Arrangement,
  alignSteps,
  arrangeSteps,
  autoAlignFlow,
  autoBlendFlow,
  placedBounds,
  putOnPath,
  releaseFromPath,
  toWholePixels,
  transformEach,
  transformSteps,
} from '@photo/doc';
import { z } from 'zod';

import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { Ids, PhotoId, photoOf, pictureAspectIn } from './target';

export function placeTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'align',
      title: 'Align or distribute',
      description:
        'Lines up items that sit in a box (text placed anywhere, shapes, images, fills), as Align does in Illustrator: one item to the canvas, two or more to the box around them all, or `to` the canvas, an artboard or a key item (it stays). It goes by what shows, turned or slanted too, and moves a layer with all on it as one item. "left", "center", "right" line up sideways; "top", "middle", "bottom" up and down; "distribute-horizontal" and "distribute-vertical" space three or more evenly (`spacing`: exactly that many px apart, two or more); "distribute-left" … "distribute-bottom" put those edges evenly apart. Text in a fixed spot (bottom right …) does not move. "content" (Auto-Align Layers): images, Pixels or layers of one scene moved and bent onto the bottom one (or `to`) by what they show (returns stepIds); "blend-stack" and "blend-panorama" (Auto-Blend Layers) mask each so every part shows from the one sharpest there, or furthest inside (returns stepIds).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(
              z
                .string()
                .min(1)
                .describe('A stepId or groupId, from get_photo.'),
            )
            .min(1)
            .describe('What to line up.'),
          how: z
            .enum([
              'left',
              'center',
              'right',
              'top',
              'middle',
              'bottom',
              'distribute-horizontal',
              'distribute-vertical',
              'distribute-left',
              'distribute-centers',
              'distribute-right',
              'distribute-top',
              'distribute-middles',
              'distribute-bottom',
              'content',
              'blend-stack',
              'blend-panorama',
            ])
            .describe('Which way.'),
          to: z
            .string()
            .min(1)
            .nullable()
            .optional()
            .describe(
              '"canvas", "artboard" (the one they are on), an artboard’s name, or the id of a key item; null: each other.',
            ),
          spacing: z
            .number()
            .min(0)
            .nullable()
            .optional()
            .describe('Px between them when distributing room; null: even.'),
        })
        .describe('The items, and how to line them up.'),
      run: async ({ photoId, ids, how, to, spacing }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        if (how === 'content') {
          const flow = await autoAlignFlow(
            photo.document,
            ids,
            deps.ports(context, photo.id),
            to && to !== 'canvas' ? { reference: to } : {},
          );
          const ready = preparedOr(
            flow,
            () =>
              'Auto-align takes two or more images, Pixels or layers, shown and not locked.',
          );
          return edit(
            context,
            photo.id,
            ready.make,
            (_after, made) => ({
              stepIds: made.result,
            }),
            {
              unchanged:
                'Nothing moved: they line up already, or are not one scene.',
            },
          );
        }
        if (how === 'blend-stack' || how === 'blend-panorama') {
          const flow = await autoBlendFlow(
            photo.document,
            ids,
            deps.ports(context, photo.id),
            { method: how === 'blend-stack' ? 'stack' : 'panorama' },
          );
          const ready = preparedOr(
            flow,
            () =>
              'Auto-blend takes two or more images, Pixels or layers, shown and not locked.',
          );
          return edit(context, photo.id, ready.make, (_after, made) => ({
            stepIds: made.result,
          }));
        }
        const across = how === 'distribute-horizontal';
        return edit(context, photoId, (document) =>
          alignSteps(document, ids, how, {
            to: to ?? 'selection',
            frame: photo.frame,
            pictureAspect: pictureAspectIn(deps.photos(context).photos),
            ...(spacing != null
              ? { spacing: spacing / (across ? photo.width : photo.height) }
              : {}),
          }),
        );
      },
    }),
    tool({
      name: 'transform',
      title: 'Move, scale or turn together',
      description:
        'Moves, scales or turns items in a box (as align takes them) as one, about the box around them all: one undo. Units are 0–1 of the photo.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: z
            .array(z.string().min(1).describe('A stepId or groupId.'))
            .min(1)
            .describe('What to change.'),
          to: z
            .array(z.number())
            .length(4)
            .nullable()
            .describe(
              'New box around them: [x, y, width, height]; null to keep.',
            ),
          by: z
            .array(z.number())
            .length(2)
            .nullable()
            .describe('Move by [x, y]; null for not.'),
          scale: z
            .number()
            .positive()
            .nullable()
            .describe('Size factor about the middle; null for 1.'),
          rotate: z
            .number()
            .nullable()
            .describe('Degrees clockwise; null for 0.'),
          each: z
            .object({
              scale: z
                .array(z.number())
                .length(2)
                .nullable()
                .describe('[x, y] in %; null for 100.'),
              move: z
                .array(z.number())
                .length(2)
                .nullable()
                .describe('[x, y], 0–1; null for none.'),
              rotate: z.number().nullable().describe('Degrees; null for 0.'),
              flip: z
                .enum(['x', 'y', 'both'])
                .nullable()
                .describe('Mirror across (x) or up and down (y).'),
              origin: z
                .array(z.number().min(0).max(1))
                .length(2)
                .nullable()
                .describe('The point inside each box, 0–1; null: its middle.'),
              random: z
                .boolean()
                .describe('Each between none and the amounts, by seed.'),
              seed: z.number().int().nullable().describe('null for 1.'),
            })
            .nullable()
            .optional()
            .describe(
              'Transform Each instead: every item about its own point (to, by, scale, rotate unused).',
            ),
          pixels: z
            .boolean()
            .optional()
            .describe(
              'true: only puts their edges on whole pixels, sharp in a small file (the rest unused).',
            ),
        })
        .describe('The items, and where they go.'),
      run: async (
        { photoId, ids, to, by, scale, rotate, each, pixels },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const size = { width: photo.width, height: photo.height };
        if (pixels) {
          return edit(context, photoId, (document) =>
            toWholePixels(
              document,
              ids,
              size,
              pictureAspectIn(deps.photos(context).photos),
            ),
          );
        }
        if (each) {
          return edit(context, photoId, (document) =>
            transformEach(
              document,
              ids,
              {
                scaleX: each.scale?.[0],
                scaleY: each.scale?.[1],
                moveX: each.move?.[0],
                moveY: each.move?.[1],
                rotate: each.rotate ?? undefined,
                flipX: each.flip === 'x' || each.flip === 'both',
                flipY: each.flip === 'y' || each.flip === 'both',
                origin: each.origin
                  ? [each.origin[0], each.origin[1]]
                  : undefined,
                random: each.random,
                seed: each.seed ?? undefined,
              },
              size,
            ),
          );
        }
        return edit(context, photoId, (document) => {
          const from = placedBounds(document, ids, size);
          if (!from) return null;
          const k = scale ?? 1;
          const [x, y, width, height] = to ?? [
            from.x + (from.width * (1 - k)) / 2,
            from.y + (from.height * (1 - k)) / 2,
            from.width * k,
            from.height * k,
          ];
          return transformSteps(document, ids, {
            from,
            to: {
              x: x + (by?.[0] ?? 0),
              y: y + (by?.[1] ?? 0),
              width: Math.max(width, 0.001),
              height: Math.max(height, 0.001),
            },
            rotation: rotate ?? 0,
            size,
          });
        });
      },
    }),
    tool({
      name: 'arrange',
      title: 'Arrange several',
      description:
        'Lays boxed items out at once, each id one item (a layer’s groupId moves what is on it): "grid", "row" or "column" in the order given, "circle" evenly round (first at the top, clockwise), "center" together as they sit. Each keeps its shape, shrunk only to fit. "path" (Illustrator’s Objects on Path): evenly along the path layer `path`, kept there as it or they change (start: % along; turn: with the path; align start/end: top/bottom edge on it); "release" frees them. Units: 0–1 of the photo. One undo.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: Ids('The items, in order.'),
          how: z
            .enum([
              'grid',
              'row',
              'column',
              'circle',
              'center',
              'path',
              'release',
            ])
            .describe('The layout.'),
          within: z
            .array(z.number())
            .length(4)
            .nullable()
            .describe('[x, y, width, height] to lay out in; null: the canvas.'),
          gap: z
            .number()
            .min(0)
            .max(0.5)
            .nullable()
            .describe('Room between, share of the shorter side; null: 0.02.'),
          columns: z
            .number()
            .int()
            .min(1)
            .nullable()
            .describe('grid: columns; null: as square as it goes.'),
          align: z
            .enum(['start', 'center', 'end'])
            .nullable()
            .describe('row, column: across the line; null: center.'),
          radius: z
            .number()
            .min(0)
            .max(1)
            .nullable()
            .describe(
              'circle: share of the shorter side; null: as large as fits.',
            ),
          start: z
            .number()
            .nullable()
            .describe('circle: degrees of the first, 0 at the top; null: 0.'),
          turn: z
            .boolean()
            .nullable()
            .describe('circle: turn each to face out; null: no.'),
          path: z
            .string()
            .min(1)
            .nullish()
            .describe('path: the path (or shape) layer’s stepId.'),
        })
        .describe('The items, and how to lay them out.'),
      run: async (
        {
          photoId,
          ids,
          how,
          within,
          gap,
          columns,
          align,
          radius,
          start,
          turn,
          path,
        },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        if (how === 'release') {
          return edit(
            context,
            photo.id,
            (document) => releaseFromPath(document, ids[0]),
            undefined,
            { unchanged: `${ids[0]} is on no path.` },
          );
        }
        if (how === 'path') {
          if (!path) throw new Error('Give the path layer’s stepId (path).');
          return edit(
            context,
            photo.id,
            (document) =>
              putOnPath(
                document,
                {
                  ids,
                  path,
                  ...(start != null ? { start } : {}),
                  ...(turn != null ? { rotate: turn } : {}),
                  ...(align
                    ? {
                        align:
                          align === 'start'
                            ? ('top' as const)
                            : align === 'end'
                              ? ('bottom' as const)
                              : ('center' as const),
                      }
                    : {}),
                },
                photo.frame,
              ),
            undefined,
            {
              unchanged:
                'Nothing went on it: give items with a box, unlocked, and a path or shape with a length.',
            },
          );
        }
        const arrangement: Arrangement =
          how === 'grid'
            ? { kind: how, columns: columns ?? undefined }
            : how === 'row' || how === 'column'
              ? { kind: how, align: align ?? undefined }
              : how === 'circle'
                ? {
                    kind: how,
                    radius: radius ?? undefined,
                    start: start ?? undefined,
                    turn: turn ?? undefined,
                  }
                : { kind: how };
        return edit(context, photo.id, (document) =>
          arrangeSteps(document, ids, arrangement, {
            within: within
              ? {
                  x: within[0],
                  y: within[1],
                  width: within[2],
                  height: within[3],
                }
              : undefined,
            gap: gap ?? undefined,
            size: photo.frame,
            pictureAspect: pictureAspectIn(deps.photos(context).photos),
          }),
        );
      },
    }),
  ];
}
