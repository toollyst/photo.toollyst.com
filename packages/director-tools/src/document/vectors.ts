// Vectors as tools: combining shapes, a path's points, Image Trace, and
// SVG drawings brought in as layers (through open_image). Text into shapes
// is `layer`'s to_path (layer.ts).
// Edits go to the window as every other edit does; opening an SVG as a new
// photo is done at once.

import {
  jsonResult,
  type Tool,
  type ToolContext,
  tool,
} from '@photo/director-mcp';
import {
  combineFlow,
  type Edit,
  editPathPoints,
  importSvgLayers,
  isFlowProblem,
  joinPaths,
  type PathPointEdit,
  type PhotoDocument,
  pathStepOf,
  traceFlow,
} from '@photo/doc';
import {
  MAX_TRACE_COLORS,
  MIN_TRACE_COLORS,
  PATH_OPS,
  type PathEnd,
  readSvg,
  TRACE_PRESETS,
} from '@photo/engine';
import { z } from 'zod';

import type { Editing, PhotoOpening, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';
import { PhotoId, photoOf } from './target';

/** Which end of an open subpath `point` is: its first or its last. */
function endOf(count: number | undefined, point: number): PathEnd | null {
  if (!count) return null;
  if (point === 0) return 'start';
  return point === count - 1 ? 'end' : null;
}

/** The point an action needs; 0 for the ones that need none. */
function needPointIf(action: string, point: number | null): number {
  if (
    ['add_point', 'delete_point', 'cut', 'smooth', 'corner'].includes(action)
  ) {
    if (point === null) throw new Error(`${action} needs the point.`);
    return point;
  }
  return 0;
}

/**
 * SVG markup brought in as layers, as opening an .svg does (open_image):
 * a new photo, made at once, or onto `photoId` as an edit.
 */
export async function bringSvg(
  deps: Editing & Pick<PhotoOpening, 'openSvg' | 'svgAssets'>,
  context: ToolContext,
  svg: { name: string; text: string; photoId: string | null },
) {
  const drawing = readSvg(svg.text);
  if (svg.photoId === null) {
    const opened = await deps.openSvg(context, svg);
    return jsonResult({
      photoId: opened.photoId,
      layerIds: opened.layerIds,
      skipped: opened.skipped,
    });
  }
  const { photo } = photoOf(deps, context, svg.photoId);
  const hrefs = drawing.groups.flatMap((group) =>
    group.items.flatMap((item) => (item.type === 'image' ? [item.href] : [])),
  );
  const assets = hrefs.length ? await deps.svgAssets(context, hrefs) : {};
  const name = svg.name.replace(/\.svg$/i, '').trim() || 'Drawing';
  return editHelpers(deps).edit(
    context,
    photo.id,
    (document) => {
      const made = importSvgLayers(document, drawing, {
        frame: photo.frame,
        name,
        assets,
      });
      if (made) return made;
      throw new Error(
        `Nothing in it could come in${drawing.skipped.length ? `: ${drawing.skipped.join(', ')}` : ''}.`,
      );
    },
    (_after, made) => ({
      layerIds: made.result.layerIds,
      skipped: drawing.skipped,
    }),
  );
}

export function vectorTools(deps: Editing & WindowPorts): Tool[] {
  const { edit, added } = editHelpers(deps);
  return [
    tool({
      name: 'combine_shapes',
      title: 'Combine shapes',
      description:
        'Makes one path of two or more filled shapes and paths, as Illustrator’s Pathfinder: "unite" joins them, "subtract" takes the ones in front away from the bottom one, "intersect" keeps where all overlap, "exclude" keeps where only one is. The path takes the bottom one’s place and style; the others go. A layer’s groupId stands for what is on it; lines, hidden and locked ones are left out. Returns the path’s stepId.',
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
            .min(2)
            .describe('The shapes and paths to combine.'),
          op: z.enum(PATH_OPS).describe('How to combine them.'),
        })
        .describe('The shapes, and how to combine them.'),
      run: async ({ photoId, ids, op }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const flow = await combineFlow(
          photo.document,
          ids,
          op,
          deps.ports(context, photo.id),
        );
        if (isFlowProblem(flow) && flow.problem === 'empty') {
          return jsonResult({
            changed: false,
            photoId: photo.id,
            note: 'Nothing would be left, so nothing changed.',
          });
        }
        const ready = preparedOr(
          flow,
          (problem) =>
            `Combining takes two or more filled shapes or paths that are shown and not locked; ${problem.problem === 'too-few' ? problem.count : 0} of these are.`,
        );
        return edit(context, photo.id, ready.make, added);
      },
    }),
    tool({
      name: 'trace',
      title: 'Image Trace',
      description:
        'Traces the photo as it shows, or one layer alone (from), into filled vector paths on a new layer on top, as Illustrator’s Image Trace: logo (flat art, few colors), sketch (black lines and ink), photo (a poster of flat color regions). Each color is one path (or a few); a white ground is a path too, remove it if not wanted. The tracer loads once (under 1 MB). Returns the new layerId and each path’s stepId and fill.',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          preset: z.enum(TRACE_PRESETS).describe('What the picture is.'),
          colors: z
            .number()
            .int()
            .min(MIN_TRACE_COLORS)
            .max(MAX_TRACE_COLORS)
            .nullable()
            .describe(
              'The most colors; null for 6 (logo) or 16 (photo). Not for sketch.',
            ),
          from: z
            .string()
            .min(1)
            .nullable()
            .describe(
              'A stepId or layer groupId traced alone; null for what shows.',
            ),
        })
        .describe('What to trace, and how.'),
      run: async ({ photoId, preset, colors, from }, context) => {
        const { photo } = photoOf(deps, context, photoId);
        const ready = preparedOr(
          await traceFlow(
            photo.document,
            {
              preset,
              ...(colors === null ? {} : { colors }),
              ...(from === null ? {} : { from }),
            },
            deps.ports(context, photo.id),
          ),
          (problem) =>
            problem.problem === 'too-detailed'
              ? `Too detailed: ${problem.points} points. Use fewer colors, or the logo preset.`
              : problem.problem === 'nothing'
                ? `There is no layer ${from}.`
                : 'Nothing was traced: the picture is empty there.',
        );
        return edit(context, photo.id, ready.make, (after, made) => ({
          layerId: made.result.layerId,
          // Which path is which color, e.g. to remove a white ground.
          paths: made.result.stepIds.map((stepId) => ({
            stepId,
            fill: String(
              after.steps.find((step) => step.id === stepId)?.values.fill,
            ),
          })),
        }));
      },
    }),
    tool({
      name: 'edit_path',
      title: 'Edit path points',
      description:
        'A path layer’s points (get_photo with its stepId lists them): add_point, delete_point, cut there, join an open end to `with`’s, reverse, close, open; smooth a point (its handles in one line) or make it a corner (no handles).',
      scope: 'propose',
      readOnly: false,
      input: z
        .object({
          photoId: PhotoId,
          stepId: z.string().min(1).describe('A path layer.'),
          action: z
            .enum([
              'add_point',
              'delete_point',
              'cut',
              'join',
              'reverse',
              'close',
              'open',
              'smooth',
              'corner',
            ])
            .describe('What to do.'),
          subpath: z
            .number()
            .min(0)
            .nullable()
            .describe('From 0; null: 0 (reverse: all).'),
          point: z
            .number()
            .min(0)
            .nullable()
            .describe('From 0; add_point 1.5: halfway from 1 to 2.'),
          with: z
            .object({
              stepId: z.string().min(1).describe('A path layer.'),
              subpath: z.number().min(0).describe('Subpath.'),
              point: z.number().min(0).describe('Open end.'),
            })
            .nullable()
            .describe('join: the other.'),
        })
        .describe('The path.'),
      run: async (
        { photoId, stepId, action, subpath, point, with: other },
        context,
      ) => {
        const { frame } = photoOf(deps, context, photoId).photo;
        const s = Math.floor(subpath ?? 0);
        const needPoint = () => {
          if (point === null) throw new Error(`${action} needs the point.`);
          return point;
        };
        const make = (document: PhotoDocument): Edit<string> | null => {
          const found = pathStepOf(document, stepId);
          if (!found) {
            throw new Error(
              `${stepId} is not a path layer. get_photo shows the steps.`,
            );
          }
          if (action !== 'join') {
            const at = needPointIf(action, point);
            const change: PathPointEdit =
              action === 'add_point'
                ? {
                    action,
                    subpath: s,
                    segment: Math.floor(at),
                    t: at - Math.floor(at) || 0.5,
                  }
                : action === 'delete_point' ||
                    action === 'cut' ||
                    action === 'smooth' ||
                    action === 'corner'
                  ? { action, subpath: s, point: Math.floor(at) }
                  : action === 'reverse'
                    ? { action, subpath: subpath === null ? null : s }
                    : { action, subpath: s };
            return editPathPoints(document, stepId, change);
          }
          const otherPath = other && pathStepOf(document, other.stepId);
          const end = endOf(found.path[s]?.points.length, needPoint());
          const otherEnd =
            other &&
            endOf(
              otherPath?.path[Math.floor(other.subpath)]?.points.length,
              other.point,
            );
          if (!end || !other || !otherEnd) {
            throw new Error(
              'join takes two open ends: point 0 or the last point of each subpath.',
            );
          }
          return joinPaths(
            document,
            { stepId, subpath: s, end },
            {
              stepId: other.stepId,
              subpath: Math.floor(other.subpath),
              end: otherEnd,
            },
            frame,
          );
        };
        return edit(context, photoId, make, () => ({ stepId }), {
          unchanged:
            'Nothing changed: there is no such point, or nothing would be left.',
        });
      },
    }),
  ];
}
