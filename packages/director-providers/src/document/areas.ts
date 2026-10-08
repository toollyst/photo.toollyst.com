// Area selections and clipping masks as tools (docs/desktop-strategy.md F2):
// selecting part of the picture (marquee, lasso, subject, magic wand, a
// layer's shape), changing the selection, and using it (a mask, a fill, a
// cut, a copy); clipping layers by another. Each works an edit out from the
// photo as the calls before it left it and hands it to the window, as every
// edit does; pixels the window draws (a mask, a cut) come first.

import {
  EDIT_META,
  type JsonObject,
  jsonResult,
  type Tool,
  type ToolContext,
  type ToolResult,
  tool,
} from '@photo/director';
import type { AreaShape } from '@photo/engine';
import {
  type AreaTools,
  areaFillFor,
  areaMaskFor,
  BITMAP_TOOL,
  clearArea,
  clipSourceId,
  clipTo,
  copyArea,
  copyPlan,
  diffDocuments,
  type Edit,
  eraseInArea,
  erasePlan,
  featherArea,
  fillArea,
  invertArea,
  maskWithArea,
  type PhotoDocument,
  releaseClip,
  sameArea,
  sameSteps,
  selectArea,
  settle,
} from '@photo/engine-director';
import { z } from 'zod';

import type { DocumentDeps, PhotoView } from './deps';
import { describeArea, describeDiff } from './describe';
import { PhotoId, photoOf } from './target';

const Ids = (what: string) =>
  z
    .array(z.string().min(1).describe('A stepId or groupId, from get_photo.'))
    .min(1)
    .describe(what);

/** A shape from select_area's flat input; throws saying what is missing. */
function shapeOf(input: {
  kind: string;
  xy: number[] | null;
  tolerance: number | null;
  contiguous: boolean | null;
  layerId: string | null;
}): AreaShape {
  const xy = (least: number): number[] => {
    if (input.xy && input.xy.length >= least) return input.xy;
    throw new Error(`A ${input.kind} selection needs xy (${least}+ numbers).`);
  };
  const from = input.layerId ? { from: input.layerId } : {};
  switch (input.kind) {
    case 'all':
      return { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } };
    case 'rect':
    case 'ellipse': {
      const [x, y, width, height] = xy(4);
      return { kind: input.kind, rect: { x, y, width, height } };
    }
    case 'lasso': {
      const flat = xy(6);
      const points = [];
      for (let i = 0; i + 1 < flat.length; i += 2) {
        points.push({ x: flat[i], y: flat[i + 1] });
      }
      return { kind: 'lasso', path: [{ closed: true, points }] };
    }
    case 'subject':
      return { kind: 'subject', ...from };
    case 'color': {
      const [x, y] = xy(2);
      return {
        kind: 'color',
        x,
        y,
        tolerance: input.tolerance ?? 32,
        contiguous: input.contiguous ?? true,
        ...from,
      };
    }
    default:
      if (!input.layerId) throw new Error('A layer selection needs layerId.');
      return { kind: 'layer', id: input.layerId };
  }
}

/** A Pixels step by its id, or the one on a layer given by its group id. */
function pixelsStep(photo: PhotoDocument, id: string): string {
  const on = photo.steps.filter(
    (step) =>
      step.toolId === BITMAP_TOOL && (step.id === id || step.groupId === id),
  );
  if (on.length !== 1) {
    throw new Error(
      `${id} is not a Pixels layer: delete works on pixels. Rasterize it first (layer, action "rasterize").`,
    );
  }
  return on[0].id;
}

export function areaTools(deps: DocumentDeps): Tool[] {
  /** Works an edit out and hands it over, saying what changed and the area after. */
  const edit = async <R>(
    context: ToolContext,
    photoId: string | null,
    make: (photo: PhotoDocument) => Edit<R> | null,
    more: (made: Edit<R>) => JsonObject = () => ({}),
  ): Promise<ToolResult> => {
    const { photo } = photoOf(deps, context, photoId);
    const made = make(photo.document);
    const after = made ? settle(photo.document, made) : null;
    if (
      !made ||
      !after ||
      (sameSteps(after, photo.document) && sameArea(after, photo.document))
    ) {
      return jsonResult({
        changed: false,
        photoId: photo.id,
        note: 'Nothing changed: the photo already is that way.',
      });
    }
    const taken = await deps.apply(context, photo.id, made);
    return jsonResult(
      {
        changed: true,
        photoId: photo.id,
        did: made.label,
        proposed: taken === 'proposed',
        ...more(made),
        area: after.area ? describeArea(after.area) : null,
        ...describeDiff(after, diffDocuments(photo.document, after)),
      },
      { _meta: { [EDIT_META]: { photoId: photo.id, label: made.label } } },
    );
  };

  /** What using the selection needs from the window. */
  const toolsFor = (context: ToolContext, photo: PhotoView): AreaTools => ({
    combine: (op, outlines) => deps.combinePaths(context, op, outlines),
    frame: photo.frame,
    maskAsset: (job) => deps.areaMask(context, photo.id, job),
  });

  const nothing = (): never => {
    throw new Error(
      'Nothing is selected, or nothing is left of it: select_area first.',
    );
  };

  return [
    tool({
      name: 'select_area',
      title: 'Select part of the picture',
      description:
        'Selects an area, as the marquee, lasso, Select Subject and magic wand do, to use with `selection`. Positions are 0–1 of the picture. Returns the selection.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          kind: z
            .enum([
              'rect',
              'ellipse',
              'lasso',
              'subject',
              'color',
              'layer',
              'all',
            ])
            .describe(
              'color: pixels like the one at xy. layer: where layerId draws.',
            ),
          how: z
            .enum(['replace', 'add', 'subtract', 'intersect'])
            .describe('With what is selected already.'),
          xy: z
            .array(z.number())
            .min(2)
            .nullable()
            .describe(
              'rect, ellipse: [x, y, w, h]. lasso: [x1, y1, x2, y2, …]. color: [x, y].',
            ),
          tolerance: z
            .number()
            .min(0)
            .max(255)
            .nullable()
            .describe('color: 0–255; null for 32.'),
          contiguous: z
            .boolean()
            .nullable()
            .describe('color: joined to the point only; null for true.'),
          layerId: z
            .string()
            .min(1)
            .nullable()
            .describe('layer: whose shape. subject, color: look at it alone.'),
        })
        .describe('The shape, and how it combines.'),
      run: async ({ photoId, how, ...input }, context) =>
        edit(context, photoId, (photo) =>
          selectArea(photo, shapeOf(input), how),
        ),
    }),
    tool({
      name: 'selection',
      title: 'Change or use the selection',
      description:
        'feather (amount), invert, deselect; mask: the mask of layers (ids); fill: a color on a new layer (a path when outlines); delete: from a Pixels layer (ids); copy: to a new Pixels layer, from what shows or one layer (ids).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          action: z
            .enum([
              'feather',
              'invert',
              'deselect',
              'mask',
              'fill',
              'delete',
              'copy',
            ])
            .describe('What to do.'),
          ids: Ids('The layers; one for delete and copy.').nullable(),
          amount: z
            .number()
            .min(0)
            .max(50)
            .nullable()
            .describe('feather: % of the short side.'),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/)
            .nullable()
            .describe('fill: #rrggbb.'),
        })
        .describe('The action, and what it needs.'),
      run: async ({ photoId, action, ids, amount, color }, context) => {
        const { photo, others } = photoOf(deps, context, photoId);
        const document = photo.document;
        switch (action) {
          case 'feather':
            return edit(context, photo.id, (now) =>
              featherArea(now, amount ?? nothing()),
            );
          case 'invert':
            return edit(context, photo.id, invertArea);
          case 'deselect':
            return edit(context, photo.id, clearArea);
          case 'mask': {
            if (!ids) throw new Error('Give the layers to mask (ids).');
            const mask =
              (await areaMaskFor(document, toolsFor(context, photo))) ??
              nothing();
            return edit(
              context,
              photo.id,
              (now) => maskWithArea(now, { ids, mask }),
              (made) => ({ masked: made.result }),
            );
          }
          case 'fill': {
            if (!color) throw new Error('Give the color to fill with.');
            const fill =
              (await areaFillFor(document, toolsFor(context, photo))) ??
              nothing();
            return edit(
              context,
              photo.id,
              (now) => fillArea(now, { color, mask: fill }, others),
              (made) => ({ stepId: made.result }),
            );
          }
          case 'delete': {
            const [id] = ids ?? [];
            if (!id) throw new Error('Give the Pixels layer (ids: one).');
            const stepId = pixelsStep(document, id);
            const plan = erasePlan(document, stepId) ?? nothing();
            const baked = await deps.bake(context, photo.id, plan);
            return edit(context, photo.id, (now) =>
              eraseInArea(now, { stepId, plan, baked }),
            );
          }
          case 'copy': {
            const from = ids?.[0];
            const plan = copyPlan(document, from) ?? nothing();
            const baked = await deps.bake(context, photo.id, plan);
            if (!baked) {
              throw new Error('Nothing shows inside the selection to copy.');
            }
            return edit(
              context,
              photo.id,
              (now) => copyArea(now, { from, baked }),
              (made) => ({ stepId: made.result }),
            );
          }
        }
      },
    }),
    tool({
      name: 'clip',
      title: 'Clip layers by another',
      description:
        'Clipping mask: layers (ids) show only where `by` draws, e.g. a photo inside text. by null releases them (or what they clip).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          ids: Ids('The layers.'),
          by: z
            .string()
            .min(1)
            .nullable()
            .describe('stepId or groupId to clip by; null releases.'),
          hide: z
            .boolean()
            .nullable()
            .describe('Hide `by` so it only clips; null for no.'),
        })
        .describe('What to clip, by what.'),
      run: async ({ photoId, ids, by, hide }, context) =>
        edit(
          context,
          photoId,
          (photo) => {
            if (!by) return releaseClip(photo, ids);
            if (!clipSourceId(photo, by)) {
              throw new Error(
                `The photo has no step or layer ${by}. get_photo shows them.`,
              );
            }
            return clipTo(photo, { ids, by, hide: hide ?? false });
          },
          (made) => ({ steps: made.result }),
        ),
    }),
  ];
}
