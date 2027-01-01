// Retouching for agents: clone, heal, remove, dodge and burn as a hand does
// it (doc's `paintStrokesFlow`, `eraseStrokesFlow`, `layPatch`): on the
// photo under its adjustments, on one picture laid on it, or over all that
// shows. Like every edit, worked out here and handed to the window.

import { type Tool, tool } from '@photo/director-mcp';
import {
  addStrokes,
  type EraseBy,
  eraseShape,
  eraseStrokesFlow,
  fromPhotoOf,
  hasBlankBottom,
  keptSelection,
  layPatch,
  type PaintKind,
  type PatchMode,
  type PhotoDocument,
  type PutDown,
  paintHoles,
  paintStrokesFlow,
  type RetouchAim,
  type RetouchKind,
  type RetouchOn,
  retouchOn,
  takeBackFlow,
} from '@photo/doc';
import {
  type AreaShape,
  type FormValues,
  planeFromCorners,
  type Stroke,
} from '@photo/engine';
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
  dodge: { kind: 'dodge' },
  burn: { kind: 'dodge' },
  desaturate: { kind: 'dodge' },
  saturate: { kind: 'dodge' },
  smudge: { kind: 'rub' },
  blur: { kind: 'rub' },
  sharpen: { kind: 'rub' },
  patch: { kind: 'patch', values: { mode: 'patch' } },
  move: { kind: 'patch', values: { mode: 'move' } },
  extend: { kind: 'patch', values: { mode: 'extend' } },
};

/** The ways that can go along a plane (Vanishing Point). */
const PLANED = new Set(['clone', 'heal', 'patch', 'move', 'extend']);

/** Why nothing can be put where it is meant to go. */
const HELD: Readonly<Record<NonNullable<RetouchOn['held']>, string>> = {
  locked: 'The layer it would go on is locked.',
  hidden: 'The layer it would go on is hidden.',
};

/** What strokes aimed so are on; says why they can't be there. */
export function aimedAt(
  photo: PhotoDocument,
  { aim, blank }: { aim: RetouchAim; blank: boolean },
): RetouchOn {
  const on = retouchOn(photo, { aim, blank });
  if (aim === 'layer' && on.on !== 'layer') {
    throw new Error('Select the picture first (select), or use on: "photo".');
  }
  if (on.held) throw new Error(HELD[on.held]);
  return on;
}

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
  strength: z
    .number()
    .min(1)
    .max(100)
    .nullish()
    .describe('smudge, blur, sharpen: how strongly (50).'),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullish()
    .describe('smudge: starts with this color on the finger.'),
}).describe('A stroke.');

export function retouchTools(deps: Editing & WindowPorts): Tool[] {
  const { edit } = editHelpers(deps);

  return [
    tool({
      name: 'retouch',
      title: 'Retouch',
      description:
        'Retouches as a layer of strokes (0–1 units), under the photo’s adjustments unless `on` says else; the next ones go on the same layer. clone copies from `from` (of `fromPhoto`, another open photo, if given); heal too, color matched; spot heals from nearby; remove erases `box` or the strokes with the remove model (downloaded once); fill fills them from the texture around; patch covers them with the picture `by` away, move moves what is in them `by` (filling where it was), extend copies it (`put`: larger, turned, its light); dodge, burn, desaturate, saturate; smudge drags what is under the brush along, blur and sharpen rub there. Returns its stepId.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          kind: z
            .enum(Object.keys(KINDS) as [string, ...string[]])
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
          put: z
            .object({
              width: z.number().min(-1000).max(1000).optional(),
              height: z.number().min(-1000).max(1000).optional(),
              angle: z.number().min(-360).max(360).optional(),
              light: z.number().min(0).max(100).optional(),
              fringe: z.number().min(0).max(100).optional(),
              fill: z.enum(['model', 'texture']).optional(),
              margin: z.number().min(0).max(100).optional(),
            })
            .nullish()
            .describe(
              'move, extend: how it is put down: larger (%, − flips), turned (° clockwise), how far its light goes to what is round it (left out: 0 for a thing found, 100 for an outline drawn round it), how much of the old background its soft edge loses (100 for a thing found); move: what fills where it was (model: the remove model) and how much more round it, % of the short side (1.2). set_values changes them after (byX, scaleX, turn, match, maskDecontaminate, fill, spare); it is filled once.',
            ),
          stepId: z
            .string()
            .nullable()
            .describe('A retouch layer to add to; null: where it belongs.'),
          on: z
            .enum(['photo', 'layer', 'top'])
            .nullish()
            .describe(
              'photo (default); layer: the picture selected alone; top: over all that shows (default with no photo).',
            ),
          back: z
            .boolean()
            .nullish()
            .describe('Take back what this kind did there instead.'),
          fromPhoto: z
            .string()
            .nullish()
            .describe(
              'clone, heal: another open photo to copy from; `from` is 0–1 of that one. It stays as it was copied, cropped there after or not.',
            ),
          plane: z
            .array(z.number())
            .length(8)
            .nullable()
            .optional()
            .describe(
              'clone, heal, patch, move, extend: Vanishing Point, a plane what is copied or moved goes along (a wall, a floor), growing nearer: corners x, y from the top left, clockwise.',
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
          put,
          stepId,
          fromPhoto,
          plane,
          on: aimed,
          back,
        },
        context,
      ) => {
        const way = KINDS[kind];
        const patching = way.kind === 'patch';
        const area = way.kind === 'inpaint' || patching;
        const toned = way.kind === 'dodge' && !back;
        const copies = !back && (kind === 'clone' || kind === 'heal');
        const given: Stroke[] = (strokes ?? []).map((stroke) => ({
          erase: false,
          size: stroke.size,
          points: stroke.points.slice(0, stroke.points.length & ~1),
          soft: SOFT,
          ...(toned ? { tone: kind as Stroke['tone'] } : {}),
          ...(way.kind === 'rub'
            ? {
                rub: kind as Stroke['rub'],
                strength: stroke.strength ?? 50,
                ...(kind === 'smudge' && stroke.color
                  ? { color: stroke.color }
                  : {}),
              }
            : {}),
          ...(stroke.from && copies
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
        if (copies && given.some((stroke) => !stroke.from)) {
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
        if (fromPhoto && !copies) {
          throw new Error('fromPhoto is for clone and heal.');
        }
        if (fromPhoto && plane) {
          throw new Error('plane is of this photo: it has no fromPhoto.');
        }
        if (fromPhoto && stepId) {
          throw new Error(
            'A layer copies from one photo: leave stepId out, and the strokes go on the layer that copies from fromPhoto, or on a new one.',
          );
        }
        const lifts = kind === 'move' || kind === 'extend';
        if (put && !lifts) throw new Error('put is for move and extend.');
        if (
          patching &&
          !back &&
          !stepId &&
          (!by || (!by[0] && !by[1])) &&
          !(put?.width || put?.height || put?.angle)
        ) {
          throw new Error(`${kind} needs "by": how far, as dx, dy.`);
        }
        const { photo: view } = photoOf(deps, context, photoId);
        const { frame } = view;
        const other =
          fromPhoto && fromPhoto !== view.id
            ? photoOf(deps, context, fromPhoto).photo
            : null;
        const ports = deps.ports(context, view.id);
        if ((!area || back) && !given.length) {
          throw new Error('Give at least one stroke.');
        }

        if (stepId) {
          return edit(
            context,
            photoId,
            (photo) => {
              const step = photo.steps.find((each) => each.id === stepId);
              if (step?.toolId !== `layer:${way.kind}`) {
                throw new Error(
                  `${stepId} is not a ${way.kind} layer of this photo. get_photo shows its layers.`,
                );
              }
              if (!area) {
                return addStrokes(
                  photo,
                  stepId,
                  back
                    ? given.map((stroke) => ({ ...stroke, erase: true }))
                    : given,
                );
              }
              if (box || !given.length) {
                throw new Error(
                  'Give strokes: what a layer fills is made larger by them, or smaller with back.',
                );
              }
              return paintHoles(photo, stepId, {
                strokes: given,
                margin: 'brush',
                back: !!back,
              });
            },
            () => ({ stepId }),
            { unchanged: 'Nothing changed.' },
          );
        }

        const blank = await hasBlankBottom(view.document, ports);
        const aim: RetouchAim = aimed ?? 'photo';
        const at = (photo: PhotoDocument) => aimedAt(photo, { aim, blank });
        const on = at(view.document);

        if (back) {
          const [stroke, ...more] = given;
          if (more.length) throw new Error('Take back one stroke at a time.');
          const ready = preparedOr(
            await takeBackFlow(
              view.document,
              { kind: way.kind as PaintKind | 'inpaint' | 'patch', stroke, on },
              ports,
            ),
            () => 'Nothing of that kind is painted there.',
          );
          return edit(context, view.id, ready.make, (_after, made) => ({
            stepId: made.result[0] ?? null,
          }));
        }

        if (!area) {
          const ready = preparedOr(
            await paintStrokesFlow(
              view.document,
              {
                kind: way.kind as PaintKind,
                strokes: given,
                on: at,
                plane: edges ?? undefined,
                from: other
                  ? fromPhotoOf(other.document, {
                      id: other.id,
                      source: other,
                      frame: other.frame,
                    })
                  : undefined,
              },
              ports,
            ),
            () =>
              'No place near it fits to copy from. Use remove, or heal with "from".',
          );
          return edit(context, view.id, ready.make, (_after, made) => {
            const { stepIds, skipped } = made.result;
            return {
              stepId: stepIds.at(-1) ?? null,
              ...(stepIds.length > 1 ? { stepIds } : {}),
              ...(skipped.length
                ? { skipped, why: 'No place near those fits to copy from.' }
                : {}),
            };
          });
        }

        // `by` in % of the shorter side, as the layer keeps it.
        const short = Math.min(frame.width, frame.height) || 1;
        const offset = (by || put) && {
          x: ((by?.[0] ?? 0) * frame.width * 100) / short,
          y: ((by?.[1] ?? 0) * frame.height * 100) / short,
        };
        const fill = (way.values?.fill ?? 'model') as EraseBy;
        if (!patching && !box && given.length) {
          const ready = preparedOr(
            await eraseStrokesFlow(
              view.document,
              { strokes: given, margin: 'brush', on, fill },
              ports,
            ),
            ({ problem }) =>
              problem === 'too-wide'
                ? 'That is more than half of the picture: erase less at once.'
                : 'Nothing changed.',
          );
          return edit(context, view.id, ready.make, (_after, made) => ({
            stepId: made.result.at(-1) ?? null,
          }));
        }
        const shape = box
          ? rectOf(box)
          : given.length
            ? painted(given)
            : await selected(view.document, ports);
        if (!shape) {
          throw new Error('Give a box or strokes, or select the area first.');
        }
        const seen = { frame };
        return edit(
          context,
          view.id,
          (photo, others) =>
            patching && offset
              ? layPatch(
                  photo,
                  {
                    shape,
                    by: offset,
                    on: at(photo),
                    mode: way.values?.mode as PatchMode,
                    plane: edges ?? undefined,
                    as: {
                      ...(box || given.length ? {} : cleaned(photo)),
                      ...(put ? putDown(put) : {}),
                    },
                  },
                  seen,
                  others,
                )
              : eraseShape(photo, { shape, on: at(photo), fill }, seen, others),
          (_after, made) => ({ stepId: made.result }),
          { unchanged: 'Nothing changed.' },
        );
      },
    }),
  ];
}

type Put = {
  width?: number;
  height?: number;
  angle?: number;
  light?: number;
  fringe?: number;
  fill?: EraseBy;
  margin?: number;
};

/** What is said of how something is put down, as the layer has it; what isn't, left out. */
const putDown = ({
  width: scaleX,
  height: scaleY,
  angle: turn,
  light: match,
  fringe: maskDecontaminate,
  fill,
  margin: spare,
}: Put): Partial<PutDown> =>
  Object.fromEntries(
    Object.entries({
      scaleX,
      scaleY,
      turn,
      match,
      maskDecontaminate,
      fill,
      spare,
    }).filter(([, value]) => value !== undefined),
  );

/** What the edge of what is selected loses of its old color goes with it, moved. */
const cleaned = ({ area }: PhotoDocument): Partial<PutDown> =>
  area?.decontaminate ? { maskDecontaminate: area.decontaminate } : {};

const rectOf = ([x, y, width, height]: number[]): AreaShape => ({
  kind: 'rect',
  rect: { x, y, width, height },
});

const painted = (strokes: readonly Stroke[]): AreaShape => ({
  kind: 'paint',
  strokes: strokes.map(({ size, points }) => ({ erase: false, size, points })),
});

/** What is selected, as a mask keeps it. */
async function selected(
  photo: PhotoDocument,
  ports: Parameters<typeof keptSelection>[1],
): Promise<AreaShape | null> {
  const kept = await keptSelection(photo, ports);
  return kept && { kind: 'area', area: kept.area };
}
