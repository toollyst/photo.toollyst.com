// Mirror, slant, perspective, warp and liquify as tools: the edits of
// @photo/doc's distort.ts, chained into one undo per call.

import { type Tool, type ToolContext, tool } from '@photo/director-mcp';
import {
  addLiquifyStrokes,
  attachToPlane,
  chained,
  distortStep,
  flipSteps,
  hasBlankBottom,
  isBendable,
  MOCKUP_STRENGTH,
  makeMockup,
  type PhotoDocument,
  paintStrokesFlow,
  puppetWarp,
  releasePerspective,
  skewSteps,
  straightenWarp,
  warpStep,
} from '@photo/doc';
import {
  LIQUIFY_MODES,
  MAX_SKEW,
  materialize,
  PERSPECTIVE_PLANES,
  type Stroke,
  WARP_STYLES,
  warpStyle,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import { strokeInput } from '../schema';
import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { aimedAt } from './retouch';
import { Ids, PhotoId, photoOf } from './target';

export function distortTools(deps: Editing & WindowPorts): Tool[] {
  const { edit, added } = editHelpers(deps);
  /** Width over height of the picture an image layer places, when known. */
  const pictureAspect = (
    context: ToolContext,
    document: PhotoDocument,
    stepId: string,
  ) => {
    const step = document.steps.find((each) => each.id === stepId);
    const found = step ? getTool(step.toolId) : undefined;
    const [first] = found && step ? materialize(found, step) : [];
    const source = (first?.props.photos as string[] | undefined)?.[0];
    if (!source) return undefined;
    const view = deps.photos(context).photos.find((each) => each.id === source);
    return view ? view.frame.width / view.frame.height : undefined;
  };

  return [
    tool({
      name: 'reshape',
      title: 'Flip, skew, perspective or warp',
      description:
        'Mirrors or slants boxed items, or bends one image, Pixels layer or whole layer (perspective, warp; a layer bends as a smart object), or puts items on the perspective grid (`plane`; guides sets the grid), or bends shapes and paths with puppet pins as one (`pins`; they stay vector). Null parts stay; one undo. Units: 0–1 of the photo.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: Ids('What to change.'),
          flip: z
            .enum(['horizontal', 'vertical'])
            .nullable()
            .describe('Mirror them as one.'),
          skew: z
            .array(z.number().min(-MAX_SKEW).max(MAX_SKEW))
            .length(2)
            .nullable()
            .describe('Slant each, [x°, y°]; [0, 0] is none.'),
          corners: z
            .array(z.number())
            .nullable()
            .describe(
              'Perspective: 4 corners [x, y, …] from top left, clockwise; [] is none.',
            ),
          warp: z
            .object({
              style: z
                .enum([...WARP_STYLES, 'mesh', 'none'])
                .describe('"mesh" uses mesh; "none" removes.'),
              bend: z
                .number()
                .min(-100)
                .max(100)
                .nullable()
                .describe('Style amount; null for 50.'),
              mesh: z
                .object({
                  columns: z.number().int().min(2).describe('Across.'),
                  rows: z.number().int().min(2).describe('Down.'),
                  points: z
                    .array(z.number())
                    .describe(
                      'x, y per point, rows from top left, 0–1 of the unwarped box.',
                    ),
                })
                .nullable()
                .describe('Points for "mesh".'),
            })
            .nullable()
            .describe('Warp.'),
          plane: z
            .object({
              on: z
                .enum([...PERSPECTIVE_PLANES, 'off'])
                .describe('"off" takes them off the grid.'),
              x: z.number().describe('Cells across, rightward.'),
              y: z.number().describe('Cells up (floor: away).'),
              width: z
                .number()
                .positive()
                .nullable()
                .describe('Cells; null keeps its size.'),
              height: z
                .number()
                .positive()
                .nullable()
                .describe('Cells; null keeps its shape.'),
              depth: z.number().nullable().describe('Slides the plane, cells.'),
            })
            .nullable()
            .describe(
              'Each on a plane of the perspective grid, its bottom left at x, y: drawn in perspective, still editable (pictures, shapes, paths, text).',
            ),
          pins: z
            .object({
              pins: z
                .array(
                  z.object({
                    from: z
                      .array(z.number())
                      .length(2)
                      .describe('Where it is put, [x, y].'),
                    to: z
                      .array(z.number())
                      .length(2)
                      .describe('Where it goes; = from holds.'),
                  }),
                )
                .describe('[] takes the pins off.'),
              mode: z
                .enum(['rigid', 'normal', 'distort'])
                .nullable()
                .describe('null: rigid.'),
            })
            .nullable()
            .optional()
            .describe(
              'Illustrator’s Puppet Warp on the shapes and paths (or layers of them) in ids: pins, some moved, the rest bending round those that hold.',
            ),
          straighten: z
            .enum(['vertical', 'horizontal', 'both'])
            .nullish()
            .describe(
              'A perspective warp layer (its id alone): its warped edges within 20° of upright or level made so.',
            ),
          mockup: z
            .object({
              strength: z
                .number()
                .min(0)
                .max(100)
                .nullish()
                .describe(
                  `How far its folds move the art; null: ${MOCKUP_STRENGTH}.`,
                ),
            })
            .nullish()
            .describe(
              'With corners and one layer’s id: a mockup. Its art (as drawn) goes onto those corners, multiplied with what is under it and bent by its folds (a Displace over it); returns layerId of the layer holding it.',
            ),
        })
        .describe('Items and changes.'),
      run: async (
        {
          photoId,
          ids,
          flip,
          skew,
          corners,
          warp,
          plane,
          pins,
          straighten,
          mockup,
        },
        context,
      ) => {
        const { photo } = photoOf(deps, context, photoId);
        const frame = photo.frame;
        if (mockup) {
          if (ids.length !== 1 || corners?.length !== 8) {
            throw new Error(
              'A mockup takes one layer’s id and corners: 8 numbers (4 points).',
            );
          }
          return edit(
            context,
            photo.id,
            (document) => {
              const made = makeMockup(
                document,
                ids[0],
                corners,
                frame,
                mockup.strength ?? MOCKUP_STRENGTH,
              );
              if (!made) {
                throw new Error(
                  'No mockup: it takes a layer (not locked, not moved already) that draws something, and corners that bulge out on every side.',
                );
              }
              return made;
            },
            (_, made) => ({ layerId: made.result }),
          );
        }
        if (straighten) {
          return edit(context, photo.id, (document) => {
            const made = straightenWarp(
              document,
              ids[0] ?? '',
              straighten,
              frame.width / frame.height,
            );
            const step = document.steps.find((each) => each.id === ids[0]);
            if (ids.length !== 1 || step?.toolId !== 'layer:perspective-warp') {
              throw new Error(
                'Straighten takes a perspective warp layer’s id alone.',
              );
            }
            return made;
          });
        }
        const bendable = (document: PhotoDocument) => {
          const [id] = ids;
          if (ids.length !== 1 || !isBendable(document, id)) {
            throw new Error(
              'Perspective and warp bend one image, Pixels layer or layer: give its id alone.',
            );
          }
          return id;
        };
        if (corners && corners.length !== 0 && corners.length !== 8) {
          throw new Error(
            'corners takes 8 numbers (4 points), or [] to take them off.',
          );
        }
        if (warp?.style === 'mesh' && !warp.mesh) {
          throw new Error('A "mesh" warp needs `mesh`.');
        }
        return edit(context, photo.id, (document) =>
          chained(document, [
            (now) => (flip ? flipSteps(now, ids, flip, frame) : null),
            (now) =>
              skew
                ? skewSteps(now, ids, { x: skew[0], y: skew[1] }, frame)
                : null,
            (now) => {
              if (!corners) return null;
              const id = bendable(now);
              const made = distortStep(
                now,
                id,
                corners.length ? corners : null,
                frame,
                pictureAspect(context, now, id),
              );
              if (!made && corners.length) {
                throw new Error(
                  'Those corners do not make a shape that bulges out on every side (no crossing, no dent).',
                );
              }
              return made;
            },
            (now) => {
              if (!warp) return null;
              const id = bendable(now);
              const mesh =
                warp.style === 'none'
                  ? null
                  : warp.style === 'mesh'
                    ? warp.mesh
                    : warpStyle(warp.style, warp.bend ?? 50);
              if (mesh && mesh.points.length !== mesh.columns * mesh.rows * 2) {
                throw new Error(
                  `The mesh has ${mesh.columns} × ${mesh.rows} points: give ${mesh.columns * mesh.rows * 2} numbers.`,
                );
              }
              return warpStep(
                now,
                id,
                mesh,
                frame,
                pictureAspect(context, now, id),
              );
            },
            (now) => {
              if (!pins) return null;
              const made = puppetWarp(
                now,
                ids,
                pins.pins.length
                  ? pins.pins.map(({ from, to }) => ({
                      from: [from[0], from[1]],
                      to: [to[0], to[1]],
                    }))
                  : null,
                frame,
                pins.mode ?? 'rigid',
              );
              if (!made && pins.pins.length) {
                throw new Error(
                  'Puppet pins bend shapes and paths: none of those ids is one.',
                );
              }
              return made;
            },
            (now) => {
              if (!plane) return null;
              if (plane.on === 'off')
                return releasePerspective(now, ids, frame);
              if (!now.layout?.perspective) {
                throw new Error(
                  'There is no perspective grid: set one with guides "perspective".',
                );
              }
              const { on, x, y, width, height, depth } = plane;
              const made = attachToPlane(
                now,
                ids.map((id) => ({
                  id,
                  plane: on,
                  x,
                  y,
                  ...(width ? { width } : {}),
                  ...(height ? { height } : {}),
                  ...(depth ? { depth } : {}),
                })),
                frame,
                (source) => {
                  const view = deps
                    .photos(context)
                    .photos.find((each) => each.id === source);
                  return view ? view.frame.width / view.frame.height : 0;
                },
              );
              if (!made) {
                throw new Error(
                  'None of them could go there: boxed pictures, shapes, paths or text in lines, in front of the viewer.',
                );
              }
              return made;
            },
          ]),
        );
      },
    }),
    tool({
      name: 'liquify',
      title: 'Liquify',
      description:
        'Strokes that move the picture, under the photo’s adjustments unless `on` says else: push drags along, push-left and push-right to that side of the stroke, bloat swells, pucker pinches, twirl turns clockwise and untwirl the other way (the same point again and again goes on), smooth evens out, restore undoes; freeze holds a place still for the strokes after it, thaw lets go, invert swaps the two. The next ones go on the same layer (its amount, pinned: set_values). Returns its stepId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'Liquify layer to add to; null for the one there, or a new one.',
            ),
          on: z
            .enum(['photo', 'layer', 'top'])
            .nullish()
            .describe(
              'photo (default): under its adjustments; layer: the selected picture alone; top: all that shows.',
            ),
          strokes: z
            .array(
              strokeInput({
                mode: z
                  .enum(LIQUIFY_MODES as [string, ...string[]])
                  .describe('Brush.'),
                strength: z.number().min(1).max(100).describe('How strong.'),
                soft: z
                  .number()
                  .min(1)
                  .max(100)
                  .nullish()
                  .describe('How far in its edge fades, %: 100.'),
              }).describe('One stroke.'),
            )
            .min(1)
            .describe('In order.'),
        })
        .describe('Layer and strokes.'),
      run: async ({ photoId, stepId, strokes, on: aimed }, context) => {
        const given: Stroke[] = strokes.map(
          ({ mode, size, strength, soft, points }) => ({
            erase: false,
            mode: mode as Stroke['mode'],
            size,
            strength,
            ...(soft ? { soft } : {}),
            points: points.slice(0, points.length - (points.length % 2)),
          }),
        );
        if (stepId) {
          return edit(
            context,
            photoId,
            (photo) => {
              const made = addLiquifyStrokes(photo, stepId, given);
              if (!made) {
                throw new Error(
                  `${stepId} is not a liquify layer. Give null for the one there, or a new one.`,
                );
              }
              return { ...made, result: stepId };
            },
            added,
          );
        }
        const { photo: view } = photoOf(deps, context, photoId);
        const ports = deps.ports(context, view.id);
        const blank = await hasBlankBottom(view.document, ports);
        const ready = preparedOr(
          await paintStrokesFlow(
            view.document,
            {
              kind: 'liquify',
              strokes: given,
              on: (photo) => aimedAt(photo, { aim: aimed ?? 'photo', blank }),
            },
            ports,
          ),
          () => 'Nothing changed.',
        );
        return edit(context, view.id, ready.make, (_after, made) => ({
          stepId: made.result.stepIds.at(-1) ?? null,
        }));
      },
    }),
  ];
}
