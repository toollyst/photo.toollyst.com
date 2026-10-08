// Retouching for agents: clone, heal, remove, dodge and burn as a layer
// that keeps its strokes (engine-director's `addRetouch`, `addStrokes`,
// `contentAwareFill`). Like every edit, worked out here and handed to the window.

import {
  EDIT_META,
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director';
import type { FormValues, Stroke } from '@photo/engine';
import {
  type AreaMask,
  addRetouch,
  addStrokes,
  contentAwareFill,
  diffDocuments,
  type Edit,
  type PhotoDocument,
  type RetouchKind,
  sameSteps,
  settle,
} from '@photo/engine-director';
import { z } from 'zod';

import type { DocumentDeps } from './deps';
import { describeDiff } from './describe';
import { PhotoId, photoOf } from './target';

/** What each way to retouch adds: a layer kind and its settings. */
const KINDS: Record<string, { kind: RetouchKind; values?: FormValues }> = {
  clone: { kind: 'clone' },
  heal: { kind: 'heal' },
  spot: { kind: 'heal' },
  remove: { kind: 'inpaint' },
  dodge: { kind: 'dodge', values: { mode: 'dodge' } },
  burn: { kind: 'dodge', values: { mode: 'burn' } },
  desaturate: { kind: 'dodge', values: { mode: 'desaturate' } },
  saturate: { kind: 'dodge', values: { mode: 'saturate' } },
};

/** Soft edges, as a retouching brush has by default. */
const SOFT = 50;

const StrokeInput = z
  .object({
    points: z.array(z.number()).describe('x, y pairs; one pair is a dab.'),
    size: z.number().describe('Diameter, % of the shorter side.'),
    from: z
      .array(z.number())
      .length(2)
      .nullable()
      .describe('clone, heal: x, y the first point copies from.'),
  })
  .describe('A stroke.');

export function retouchTools(deps: DocumentDeps): Tool[] {
  const handOver = async (
    context: ToolContext,
    photoId: string | null,
    make: (photo: PhotoDocument, others: string[]) => Edit<unknown> | null,
    stepOf: (made: Edit<unknown>) => string | null,
  ) => {
    const { photo, others } = photoOf(deps, context, photoId);
    const made = make(photo.document, others);
    const after = made ? settle(photo.document, made) : null;
    if (!made || !after || sameSteps(after, photo.document)) {
      return jsonResult({
        changed: false,
        photoId: photo.id,
        note: 'Nothing changed.',
      });
    }
    const taken = await deps.apply(context, photo.id, made);
    return jsonResult(
      {
        changed: true,
        photoId: photo.id,
        did: made.label,
        proposed: taken === 'proposed',
        stepId: stepOf(made),
        ...describeDiff(after, diffDocuments(photo.document, after)),
      },
      { _meta: { [EDIT_META]: { photoId: photo.id, label: made.label } } },
    );
  };

  return [
    tool({
      name: 'retouch',
      title: 'Retouch',
      description:
        'Retouches as a layer of strokes (0–1 units). clone copies from `from`; heal too, color matched; spot heals from nearby; remove fills `box` or the strokes from around; dodge, burn, desaturate, saturate. Returns its stepId.',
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
            .describe('remove: x, y, width, height.'),
          stepId: z
            .string()
            .nullable()
            .describe('A retouch layer to add to; null for new.'),
        })
        .describe('How and where.'),
      run: async ({ photoId, kind, strokes, box, stepId }, context) => {
        const way = KINDS[kind];
        const given: Stroke[] = (strokes ?? []).map((stroke) => ({
          erase: false,
          size: stroke.size,
          points: stroke.points.slice(0, stroke.points.length & ~1),
          soft: SOFT,
          ...(stroke.from && (kind === 'clone' || kind === 'heal')
            ? { from: { x: stroke.from[0], y: stroke.from[1] } }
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
        if (kind === 'remove' ? !box && !given.length : !given.length) {
          throw new Error(
            kind === 'remove'
              ? 'Give a box or strokes over what to remove.'
              : 'Give at least one stroke.',
          );
        }
        return handOver(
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
              if (kind === 'remove') {
                throw new Error(
                  'A fill’s area is its mask: change it with set_values.',
                );
              }
              return addStrokes(photo, stepId, given);
            }
            // Over everything under it, as an agent means it.
            const target: PhotoDocument = {
              ...photo,
              selection: { kind: 'output' },
            };
            if (kind === 'remove') {
              const area: AreaMask = box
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
              return contentAwareFill(target, area, others);
            }
            return addRetouch(
              target,
              { kind: way.kind, values: way.values, strokes: given },
              others,
            );
          },
          (made) => (typeof made.result === 'string' ? made.result : stepId),
        );
      },
    }),
  ];
}
