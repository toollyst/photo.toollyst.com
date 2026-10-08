// Mirror, slant, perspective, warp and liquify as tools: the edits of
// @photo/engine-director's distort.ts, chained into one undo per call.

import {
  type JsonObject,
  type Tool,
  type ToolContext,
  type ToolResult,
  tool,
} from '@photo/director';
import {
  LIQUIFY_MODES,
  materialize,
  type Stroke,
  WARP_STYLES,
  warpStyle,
} from '@photo/engine';
import {
  addLayer,
  addLiquifyStrokes,
  distortStep,
  type Edit,
  flipSteps,
  isBendable,
  LIQUIFY_TOOL,
  type PhotoDocument,
  settle,
  skewSteps,
  warpStep,
} from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';
import { z } from 'zod';

import type { DocumentDeps } from './deps';
import { PhotoId, photoOf } from './target';

/** How `writeTools` hands an edit over, and reads back what it added. */
type EditHelpers = {
  edit: <R>(
    context: ToolContext,
    photoId: string | null,
    make: (photo: PhotoDocument, others: string[]) => Edit<R> | null,
    more?: (after: PhotoDocument, made: Edit<R>) => JsonObject,
  ) => Promise<ToolResult>;
  added: (after: PhotoDocument, made: Edit<string>) => JsonObject;
};

/** Several edits one after another, as one: one undo, the last selection. */
function chained(
  photo: PhotoDocument,
  makers: ((now: PhotoDocument) => Edit | null)[],
): Edit | null {
  let now = photo;
  const labels: string[] = [];
  for (const make of makers) {
    const made = make(now);
    if (!made) continue;
    now = settle(now, made);
    labels.push(made.label);
  }
  if (!labels.length) return null;
  return {
    label: labels.join(', '),
    steps: now.steps,
    groups: now.groups,
    selection: now.selection,
    result: undefined,
  };
}

const Ids = z
  .array(z.string().min(1).describe('A stepId or groupId, from get_photo.'))
  .min(1)
  .describe('What to change.');

export function distortTools(
  deps: DocumentDeps,
  { edit, added }: EditHelpers,
): Tool[] {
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
        'Mirrors or slants boxed items, or bends one image or Pixels layer (perspective, warp). Null parts stay; one undo. Units: 0–1 of the photo.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: Ids,
          flip: z
            .enum(['horizontal', 'vertical'])
            .nullable()
            .describe('Mirror them as one.'),
          skew: z
            .array(z.number().min(-80).max(80))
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
                  columns: z.number().int().min(2).max(8).describe('Across.'),
                  rows: z.number().int().min(2).max(8).describe('Down.'),
                  points: z
                    .array(z.number())
                    .describe(
                      'x, y per point, rows from top left, 0–1 of the box.',
                    ),
                })
                .nullable()
                .describe('Points for "mesh".'),
            })
            .nullable()
            .describe('Warp.'),
        })
        .describe('Items and changes.'),
      run: async ({ photoId, ids, flip, skew, corners, warp }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const frame = photo.frame;
        const bendable = (document: PhotoDocument) => {
          const [id] = ids;
          if (ids.length !== 1 || !isBendable(document, id)) {
            throw new Error(
              'Perspective and warp bend one image or Pixels layer: give its stepId alone.',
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
              skew ? skewSteps(now, ids, { x: skew[0], y: skew[1] }) : null,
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
          ]),
        );
      },
    }),
    tool({
      name: 'liquify',
      title: 'Liquify',
      description:
        'Strokes that move the picture under a liquify layer: push drags along, bloat swells, pucker pinches, twirl turns, restore undoes. Returns its stepId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z
            .string()
            .min(1)
            .nullable()
            .describe('Liquify layer to add to; null for a new one on top.'),
          strokes: z
            .array(
              z
                .object({
                  mode: z
                    .enum(LIQUIFY_MODES as [string, ...string[]])
                    .describe('Brush.'),
                  size: z
                    .number()
                    .min(0.1)
                    .max(100)
                    .describe('Width, % of the shorter side.'),
                  strength: z.number().min(1).max(100).describe('How strong.'),
                  points: z
                    .array(z.number())
                    .min(2)
                    .describe('x, y pairs, 0–1; one point is one dab.'),
                })
                .describe('One stroke.'),
            )
            .min(1)
            .max(50)
            .describe('In order.'),
        })
        .describe('Layer and strokes.'),
      run: async ({ photoId, stepId, strokes }, context) => {
        const given: Stroke[] = strokes.map(
          ({ mode, size, strength, points }) => ({
            erase: false,
            mode: mode as Stroke['mode'],
            size,
            strength,
            points: points.slice(0, points.length - (points.length % 2)),
          }),
        );
        return edit(
          context,
          photoId,
          (photo, others) => {
            if (!stepId) {
              return addLayer(
                { ...photo, selection: { kind: 'output' } },
                {
                  toolId: LIQUIFY_TOOL,
                  values: { strokes: given },
                  name: 'Liquify',
                },
                others,
              );
            }
            const made = addLiquifyStrokes(photo, stepId, given);
            if (!made) {
              throw new Error(
                `${stepId} is not a liquify layer. Give null to add one.`,
              );
            }
            return { ...made, result: stepId };
          },
          added,
        );
      },
    }),
  ];
}
