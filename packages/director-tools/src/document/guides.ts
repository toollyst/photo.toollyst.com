// Guides, the grid, units and resolution as a tool (Photoshop's View ›
// Guides and Grid, rulers, Image Size without resampling): kept with the
// photo, never drawn into it; get_photo shows them under `layout`. Lengths
// take units ("10mm", "2in", "50%"), at the photo's resolution. Edits go
// to the window as every other edit does.

import { type Tool, tool } from '@photo/director-mcp';
import {
  addGuides,
  addSlants,
  allGuides,
  canvasSize,
  chained,
  type Edit,
  guideAngle,
  guidePlace,
  guidesFromLayers,
  layoutGuides,
  moveGuide,
  type PhotoDocument,
  removeGuides,
  setGlobalLight,
  setGrid,
  setGuide,
  setMeasure,
  setPerspectiveGrid,
  setRulerZero,
} from '@photo/doc';
import { DEFAULT_PPI, parseLength, type Size, UNITS } from '@photo/engine';
import { z } from 'zod';

import type { Editing } from './deps';
import { editHelpers } from './hand-over';
import { PhotoId, photoOf } from './target';

const Point = z.object({ x: z.number(), y: z.number() });

const Length = z
  .union([z.number(), z.string()])
  .describe('Pixels, or with a unit: "10mm", "2in", "50%".');

/** A length in pixels, along a side `of` pixels long (for %), at the photo's resolution. */
function pixels(
  photo: PhotoDocument,
  given: number | string | undefined,
  of: number,
): number | undefined {
  if (given === undefined) return undefined;
  const px = parseLength(given, photo.layout?.ppi ?? DEFAULT_PPI, of);
  if (px === null) throw new Error(`"${given}" is no length.`);
  return px;
}

const middleOf = ({ width, height }: Size) => ({
  x: width / 2,
  y: height / 2,
});

export function guideTools(deps: Editing): Tool[] {
  const { edit } = editHelpers(deps);
  return [
    tool({
      name: 'guides',
      title: 'Guides and grid',
      description:
        'Guides (canvas pixels or units) and grid; snapping, units, resolution. "add" `guides`; "layout" columns/rows/gutter/margin; "from_layers" at `ids`’ edges; "move" `ids[0]` to `guides[0].at`; "remove" `ids` (null all); "grid" (null removes); "settings" (and the global light); "zero" sets where the rulers count from (null the top left); "perspective" sets the perspective grid (null removes; reshape `plane` puts layers on it). Returns the layout.',
      scope: 'propose',
      readOnly: false,
      input: z.object({
        photoId: PhotoId,
        action: z.enum([
          'add',
          'layout',
          'from_layers',
          'move',
          'remove',
          'grid',
          'settings',
          'perspective',
          'zero',
        ]),
        zero: z
          .object({ x: Length, y: Length })
          .nullable()
          .optional()
          .describe('Where the rulers and places in numbers count from.'),
        guides: z
          .array(
            z.object({
              axis: z.enum(['x', 'y']),
              at: Length,
              angle: z
                .number()
                .min(-180)
                .max(180)
                .optional()
                .describe(
                  'On a slant: degrees clockwise from level; `at` is then where it crosses the canvas’s middle.',
                ),
            }),
          )
          .nullable()
          .describe(
            '"add" (x upright, y level); "move": [0], its at and angle.',
          ),
        layout: z
          .object({
            columns: z.number().int().min(0).optional(),
            rows: z.number().int().min(0).optional(),
            gutter: Length.optional(),
            margin: Length.optional().describe('All four sides.'),
            clear: z.boolean().optional(),
          })
          .nullable(),
        ids: z
          .array(z.string())
          .nullable()
          .describe('Layers, or guides ("move": the one).'),
        grid: z
          .object({
            every: Length,
            subdivisions: z.number().int().min(1).optional(),
            visible: z.boolean().optional(),
          })
          .nullable(),
        settings: z
          .object({
            snap: z.boolean().optional(),
            units: z.enum(UNITS).optional(),
            ppi: z.number().positive().max(10000).optional(),
            bleed: Length.optional().describe(
              'Past the cut each side (PDF/X trim); 0 none.',
            ),
            light: z
              .object({
                angle: z.number().min(-360).max(360).optional(),
                altitude: z.number().min(0).max(90).optional(),
              })
              .optional()
              .describe(
                'Global light: what effects with Use global light share.',
              ),
          })
          .nullable(),
        perspective: z
          .object({
            points: z
              .union([z.literal(1), z.literal(2), z.literal(3)])
              .optional()
              .describe('Vanishing points; a ready grid when new.'),
            left: Point.optional().describe(
              'Left (one-point: the) vanishing point.',
            ),
            right: Point.optional(),
            vertical: Point.optional().describe(
              'Three-point: where uprights meet.',
            ),
            origin: Point.optional().describe('Near corner on the ground.'),
            cell: z
              .number()
              .positive()
              .optional()
              .describe('Cell, px at the origin.'),
            extent: z.number().positive().optional().describe('Cells shown.'),
            visible: z.boolean().optional(),
          })
          .nullable()
          .describe('Canvas pixels; left out, a part stays.'),
      }),
      run: async (input, context) => {
        const { photo } = photoOf(deps, context, input.photoId);
        const canvas = (now: PhotoDocument): Size =>
          canvasSize(now, photo.frame);
        const side = (size: Size, axis: 'x' | 'y') =>
          axis === 'x' ? size.width : size.height;
        return edit(
          context,
          input.photoId,
          (now): Edit<unknown> | null => {
            const size = canvas(now);
            switch (input.action) {
              case 'add': {
                const given = (input.guides ?? []).map((guide) => ({
                  ...guide,
                  at: pixels(now, guide.at, side(size, guide.axis)) ?? 0,
                }));
                const made: string[] = [];
                const edit = chained(now, [
                  (then) => {
                    const added = addGuides(
                      then,
                      given.filter(({ angle }) => angle === undefined),
                    );
                    made.push(...(added?.result ?? []));
                    return added;
                  },
                  (then) => {
                    const added = addSlants(
                      then,
                      given.flatMap(({ axis, at, angle }) =>
                        angle === undefined
                          ? []
                          : [{ ...middleOf(size), [axis]: at, angle }],
                      ),
                    );
                    made.push(...(added?.result ?? []));
                    return added;
                  },
                ]);
                return edit && { ...edit, result: made };
              }
              case 'layout': {
                const layout = input.layout ?? {};
                const short = Math.min(size.width, size.height);
                const margin = pixels(now, layout.margin, short);
                return layoutGuides(now, size, {
                  columns: layout.columns,
                  rows: layout.rows,
                  gutter: pixels(now, layout.gutter, short),
                  ...(margin !== undefined
                    ? {
                        margin: {
                          top: margin,
                          right: margin,
                          bottom: margin,
                          left: margin,
                        },
                      }
                    : {}),
                  clear: layout.clear,
                });
              }
              case 'from_layers':
                return guidesFromLayers(now, size, input.ids ?? []);
              case 'move': {
                const guide = allGuides(now).find(
                  (each) => each.id === input.ids?.[0],
                );
                const [to] = input.guides ?? [];
                if (!guide || !to) return null;
                const straight =
                  'axis' in guide && (to.angle === undefined ? guide : null);
                if (straight) {
                  return moveGuide(
                    now,
                    guide.id,
                    pixels(now, to.at, side(size, straight.axis)) ??
                      straight.at,
                  );
                }
                const { through } = guidePlace(guide, size);
                const at = pixels(now, to.at, side(size, to.axis));
                return setGuide(
                  now,
                  guide.id,
                  at === undefined
                    ? through
                    : { ...middleOf(size), [to.axis]: at },
                  to.angle ?? guideAngle(guide),
                );
              }
              case 'remove':
                return removeGuides(now, input.ids);
              case 'grid':
                return setGrid(
                  now,
                  input.grid
                    ? {
                        every:
                          pixels(
                            now,
                            input.grid.every,
                            Math.min(size.width, size.height),
                          ) ?? 0,
                        subdivisions: input.grid.subdivisions ?? 1,
                        visible: input.grid.visible,
                      }
                    : null,
                );
              case 'settings': {
                const { bleed, light, ...rest } = input.settings ?? {};
                // A length in units is read at the resolution set with it.
                const at = rest.ppi
                  ? { ...now, layout: { ...now.layout, ppi: rest.ppi } }
                  : now;
                const measured = setMeasure(now, {
                  ...rest,
                  bleed: pixels(at, bleed, Math.min(size.width, size.height)),
                });
                if (!light) return measured;
                // The light on top, in the same edit.
                const lit = setGlobalLight(
                  measured ? { ...now, layout: measured.layout } : now,
                  light,
                );
                return lit ?? measured;
              }
              case 'zero':
                return setRulerZero(
                  now,
                  input.zero
                    ? {
                        x: pixels(now, input.zero.x, size.width) ?? 0,
                        y: pixels(now, input.zero.y, size.height) ?? 0,
                      }
                    : null,
                );
              case 'perspective':
                return setPerspectiveGrid(now, input.perspective, size);
            }
          },
          (after) => ({ layout: after.layout ?? {} }),
          { unchanged: 'Nothing changed: set so already, or nothing there.' },
        );
      },
    }),
  ];
}
