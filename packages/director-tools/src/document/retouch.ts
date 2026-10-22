// Retouching for agents: clone, heal, remove, dodge and burn as a layer
// that keeps its strokes (doc's `addRetouch`, `addStrokes`,
// `contentAwareFill`). Like every edit, worked out here and handed to the window.

import { type Tool, tool } from '@photo/director-mcp';
import {
  type AreaMask,
  addRetouch,
  addStrokes,
  areaRetouchFlow,
  contentAwareFill,
  generativeFillFlow,
  type PatchMode,
  type PhotoDocument,
  patchArea,
  type RetouchKind,
} from '@photo/doc';
import { type FormValues, planeFromCorners, type Stroke } from '@photo/engine';
import { z } from 'zod';

import { strokeInput } from '../schema';
import type { Editing, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

/** What each way to retouch adds: a layer kind and its settings. */
const KINDS: Record<string, { kind: RetouchKind; values?: FormValues }> = {
  clone: { kind: 'clone' },
  heal: { kind: 'heal' },
  spot: { kind: 'heal' },
  remove: { kind: 'inpaint', values: { fill: 'model' } },
  fill: { kind: 'inpaint', values: { fill: 'texture' } },
  dodge: { kind: 'dodge', values: { mode: 'dodge' } },
  burn: { kind: 'dodge', values: { mode: 'burn' } },
  desaturate: { kind: 'dodge', values: { mode: 'desaturate' } },
  saturate: { kind: 'dodge', values: { mode: 'saturate' } },
  patch: { kind: 'patch', values: { mode: 'patch' } },
  move: { kind: 'patch', values: { mode: 'move' } },
  extend: { kind: 'patch', values: { mode: 'extend' } },
};

/** The ways that can go along a plane (Vanishing Point). */
const PLANED = new Set(['clone', 'heal', 'patch', 'move', 'extend']);

/** Soft edges, as a retouching brush has by default. */
const SOFT = 50;

const StrokeInput = strokeInput({
  from: z
    .array(z.number())
    .length(2)
    .nullable()
    .describe('clone, heal: x, y the first point copies from.'),
  fromTransform: z
    .object({
      width: z.number().min(-1000).max(1000).optional(),
      height: z.number().min(-1000).max(1000).optional(),
      angle: z.number().min(-360).max(360).optional(),
    })
    .nullish()
    .describe(
      'clone, heal: the source scaled (%, − flips) and turned (° clockwise).',
    ),
}).describe('A stroke.');

export function retouchTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);

  return [
    tool({
      name: 'retouch',
      title: 'Retouch',
      description:
        "Retouches as a layer of strokes (0–1 units). clone copies from `from`; heal too, color matched; spot heals from nearby; remove erases `box` or the strokes with the remove model (downloaded once); fill fills them from the texture around; patch covers them with the picture `by` away, move moves what is in them `by` (filling where it was), extend copies it; dodge, burn, desaturate, saturate. generate: Generative Fill, the selection (or, with none, the canvas) made from `prompt` by the device's generate model (desktop app; manage_model downloads it) as a Generated layer of `count` variations; with stepId of one, more; set_values variant shows another (Generate Background: select the subject, invert, generate). Returns its stepId.",
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          kind: z
            .enum(['generate', ...Object.keys(KINDS)])
            .describe('What to do.'),
          strokes: z.array(StrokeInput).nullable().describe('Strokes.'),
          box: z
            .array(z.number())
            .length(4)
            .nullable()
            .describe(
              'remove, fill, patch, move, extend: x, y, width, height; with no box or strokes, the selection.',
            ),
          by: z
            .array(z.number())
            .length(2)
            .nullable()
            .describe('patch, move, extend: dx, dy (0–1 of the picture).'),
          stepId: z
            .string()
            .nullable()
            .describe('A retouch layer to add to; null for new.'),
          plane: z
            .array(z.number())
            .length(8)
            .nullable()
            .optional()
            .describe(
              'clone, heal, patch, move, extend: Vanishing Point, a plane what is copied or moved goes along (a wall, a floor), growing nearer: corners x, y from the top left, clockwise.',
            ),
          prompt: z
            .string()
            .max(1000)
            .nullish()
            .describe('generate: what to make, in words.'),
          count: z
            .number()
            .int()
            .min(1)
            .max(4)
            .nullish()
            .describe('generate: variations (1).'),
          references: z
            .array(z.string())
            .max(4)
            .nullish()
            .describe(
              'generate: open photos whose look and content it follows (Reference Image); not kept, give them again for more.',
            ),
        })
        .describe('How and where.'),
      run: async (
        {
          photoId,
          kind,
          strokes,
          box,
          by,
          stepId,
          plane,
          prompt,
          count,
          references,
        },
        context,
      ) => {
        if (kind === 'generate') {
          const { photo: view, others } = photoOf(deps, context, photoId);
          const missing = (references ?? []).find(
            (id) => id !== view.id && !others.includes(id),
          );
          if (missing) {
            throw new Error(
              `${missing} is not an open photo: open_image it, then give its id.`,
            );
          }
          const ready = preparedOr(
            await generativeFillFlow(
              view.document,
              {
                prompt: prompt ?? '',
                count: count ?? 1,
                seed: Math.floor(Math.random() * 2 ** 31),
                stepId: stepId ?? undefined,
                references: references ?? undefined,
              },
              deps.ports(context, view.id),
            ),
            ({ problem }) =>
              problem === 'no-generator'
                ? 'Generating runs in the desktop app only.'
                : problem === 'no-model'
                  ? 'The generate model is not on this device: manage_model download "generate" (about 5 GB) first.'
                  : stepId
                    ? `${stepId} is not a generated layer of this photo.`
                    : 'The selection is empty.',
          );
          return edit(context, view.id, ready.make, (_after, made) => ({
            stepId: made.result,
          }));
        }
        const way = KINDS[kind];
        const given: Stroke[] = (strokes ?? []).map((stroke) => ({
          erase: false,
          size: stroke.size,
          points: stroke.points.slice(0, stroke.points.length & ~1),
          soft: SOFT,
          ...(stroke.from && (kind === 'clone' || kind === 'heal')
            ? {
                from: { x: stroke.from[0], y: stroke.from[1] },
                ...(stroke.fromTransform
                  ? {
                      fromTransform: {
                        width: stroke.fromTransform.width ?? 100,
                        height: stroke.fromTransform.height ?? 100,
                        angle: stroke.fromTransform.angle ?? 0,
                      },
                    }
                  : {}),
              }
            : {}),
        }));
        if (
          (kind === 'clone' || kind === 'heal') &&
          given.some((stroke) => !stroke.from)
        ) {
          throw new Error(
            `Every ${kind} stroke needs "from", the point it copies from. spot heals without one.`,
          );
        }
        const edges = plane && planeFromCorners(plane);
        if (plane && !PLANED.has(kind)) {
          throw new Error('plane is for clone, heal, patch, move and extend.');
        }
        if (plane && stepId) {
          throw new Error(
            'plane is for a new layer; set planeTop and planeBottom with set_values.',
          );
        }
        if (plane && !edges) {
          throw new Error(
            'plane needs four corners that bulge out on every side, clockwise from the top left.',
          );
        }
        const patching = way.kind === 'patch';
        const area = way.kind === 'inpaint' || patching;
        if (patching && (!by || (!by[0] && !by[1]))) {
          throw new Error(`${kind} needs "by": how far, as dx, dy.`);
        }
        // `by` in % of the shorter side, as the layer keeps it.
        const { photo: view } = photoOf(deps, context, photoId);
        const { frame } = view;
        const short = Math.min(frame.width, frame.height) || 1;
        const offset = by && {
          x: (by[0] * frame.width * 100) / short,
          y: (by[1] * frame.height * 100) / short,
        };
        if (!area && !given.length) {
          throw new Error('Give at least one stroke.');
        }
        // No box or strokes: the selection (Edit › Content-Aware Fill).
        if (area && !box && !given.length && !stepId) {
          const ready = preparedOr(
            await areaRetouchFlow(
              view.document,
              patching && offset
                ? {
                    kind: 'patch',
                    mode: way.values?.mode as PatchMode,
                    by: offset,
                    plane: edges ?? undefined,
                  }
                : { kind: 'fill', fill: way.values?.fill as 'model' },
              deps.ports(context, view.id),
            ),
            () => 'Give a box or strokes, or select the area first.',
          );
          // Over everything under it, as below.
          const make = (photo: PhotoDocument, others: string[]) =>
            ready.make({ ...photo, selection: { kind: 'output' } }, others);
          return edit(context, view.id, make, (_after, made) => ({
            stepId: made.result,
          }));
        }
        return edit(
          context,
          photoId,
          (photo, others) => {
            if (stepId) {
              const step = photo.steps.find((each) => each.id === stepId);
              if (step?.toolId !== `layer:${way.kind}`) {
                throw new Error(
                  `${stepId} is not a ${way.kind} layer of this photo. get_photo shows its layers.`,
                );
              }
              if (area) {
                throw new Error(
                  'Its area is its mask: change it with set_values.',
                );
              }
              return addStrokes(photo, stepId, given);
            }
            // Over everything under it, as an agent means it.
            const target: PhotoDocument = {
              ...photo,
              selection: { kind: 'output' },
            };
            if (area) {
              const mask: AreaMask = box
                ? {
                    kind: 'rect',
                    rect: {
                      x: box[0],
                      y: box[1],
                      width: box[2],
                      height: box[3],
                    },
                    feather: 0,
                    invert: false,
                  }
                : { kind: 'brush', strokes: given, feather: 0, invert: false };
              if (patching && offset) {
                return patchArea(
                  target,
                  mask,
                  {
                    mode: way.values?.mode as PatchMode,
                    by: offset,
                    plane: edges ?? undefined,
                  },
                  others,
                );
              }
              return contentAwareFill(target, mask, others, way.values);
            }
            const values = edges
              ? {
                  ...way.values,
                  planeTop: edges.top,
                  planeBottom: edges.bottom,
                }
              : way.values;
            return addRetouch(
              target,
              { kind: way.kind, values, strokes: given },
              others,
            );
          },
          (_after, made) => ({
            stepId: typeof made.result === 'string' ? made.result : stepId,
          }),
          { unchanged: 'Nothing changed.' },
        );
      },
    }),
  ];
}
